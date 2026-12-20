const APP_VERSION = "v0.1.0";
/** Kuzavinis search engine; no DOM, network, or external dependencies. */

const MAX_QUERY_LENGTH = 128;
const MIN_FRAGMENT_LENGTH = 3;
const RANK = {
  exact: 0,
  reference: 1,
  morphology: 2,
  chain: 3,
  prefix: 4,
  fragment: 5,
  partialReference: 6,
};

function norm(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ji/g, 'i')
    .replace(/j/g, 'i')
    .replace(/\s+/gu, ' ');
}

function cleanQuery(value) {
  const trimmed = String(value).trim();
  return trimmed.replace(/^[\s"'“”„‘’«»([{.,;:!?]+|[\s"'“”„‘’«»\])}.,;:!?]+$/gu, '') || trimmed;
}

function compareSearchKeys(left, right) {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

/** Find the first sorted headword that is not less than the query. */
function findPrefixStart(headwords, query) {
  let start = 0;
  let end = headwords.length;

  while (start < end) {
    const middle = (start + end) >> 1;
    if (headwords[middle] < query) {
      start = middle + 1;
    } else {
      end = middle;
    }
  }

  return start;
}

function buildSearchIndex(data) {
  const { keys, forms, features, refs, aliases } = data;
  const idsByNormalizedKey = new Map();
  const idByKey = new Map(keys.map((key, id) => [key, id]));

  for (let id = 0; id < keys.length; id++) {
    const normalizedKey = norm(keys[id]);
    if (!idsByNormalizedKey.has(normalizedKey)) {
      idsByNormalizedKey.set(normalizedKey, []);
    }
    idsByNormalizedKey.get(normalizedKey).push(id);
  }

  return {
    keys,
    forms,
    features,
    refs,
    aliasIds: new Set(aliases),
    idsByNormalizedKey,
    idByKey,
    headwords: [...idsByNormalizedKey.keys()].sort(compareSearchKeys),
  };
}

// Canonical reference tuples: [targetId, grammar, tags, display, sense, context].
function getSearchLinks(index, id) {
  return index.refs[id] || [];
}

/**
 * Collect evidence by original article ID. A stronger kind replaces a weaker
 * kind, but all distinct reasons, flags and morphological features are kept.
 */
function addSearchMatch(index, matches, id, kind, reason, flags = 0, featureIds = []) {
  if (!Number.isInteger(id) || id < 0 || id >= index.keys.length) {
    return;
  }

  let match = matches.get(id);
  if (!match) {
    match = {
      id,
      key: index.keys[id],
      kind,
      flags: 0,
      features: [],
      reasons: [],
      alias: index.aliasIds.has(id),
    };
    matches.set(id, match);
  }

  if (RANK[kind] < RANK[match.kind]) {
    match.kind = kind;
  }
  match.flags |= flags;

  for (const featureId of featureIds) {
    const feature = index.features[featureId];
    if (feature && !match.features.includes(feature)) {
      match.features.push(feature);
    }
  }

  if (
    reason.type &&
    !match.reasons.some((existing) => JSON.stringify(existing) === JSON.stringify(reason))
  ) {
    match.reasons.push(reason);
  }
}

function collectDirectMatches(index, matches, rawQuery, normalizedQuery, exactIds) {
  for (const id of exactIds) {
    addSearchMatch(index, matches, id, 'exact', {
      type: 'headword',
      rawExact: index.keys[id] === rawQuery,
    });
  }

  for (const [id, flags, ...featureIds] of index.forms[normalizedQuery] || []) {
    addSearchMatch(
      index,
      matches,
      id,
      'morphology',
      { type: 'form', matched: normalizedQuery },
      flags,
      featureIds,
    );
  }
}

function collectOriginalReferences(index, matches, exactIds) {
  for (const sourceId of exactIds) {
    for (const link of getSearchLinks(index, sourceId)) {
      const [targetId, grammar, tags, display, sense, context] = link;

      // Lexical links are search candidates only from reference-only entries.
      if (grammar || index.aliasIds.has(sourceId)) {
        addSearchMatch(index, matches, targetId, 'reference', {
          type: 'reference',
          from: sourceId,
          grammar: !!grammar,
          tags,
          display,
          sense,
          context,
        });
      }
    }
  }
}

function hasSingleReferenceTarget(links) {
  return new Set(links.map(([targetId]) => targetId)).size === 1;
}

function selectChainLinks(index, match) {
  const links = getSearchLinks(index, match.id);
  if (
    index.aliasIds.has(match.id) &&
    hasSingleReferenceTarget(links) &&
    links.every(([, , , , sense]) => !sense)
  ) {
    return links;
  }

  // Follow a participle only when the independent morphology analysis agrees
  // and the original source points to a single, unambiguous participial target.
  const participialLinks = links.filter(
    ([, grammar, tags, , sense]) => grammar && tags.includes('participium') && !sense,
  );
  const isParticiple = match.features.some((feature) => feature.startsWith('V.PTCP;'));
  if (isParticiple && hasSingleReferenceTarget(participialLinks)) {
    return participialLinks;
  }

  return [];
}

function collectReferenceChains(index, matches) {
  // Snapshot the initial matches: targets added here must not trigger recursion.
  for (const match of [...matches.values()]) {
    const incoming = match.reasons.filter((reason) => reason.type === 'reference');
    if (incoming.some((reason) => reason.sense)) {
      continue;
    }

    for (const link of selectChainLinks(index, match)) {
      const [targetId, grammar, tags, display, sense, context] = link;
      if (targetId === match.id || incoming.some((reason) => reason.from === targetId)) {
        continue;
      }

      addSearchMatch(index, matches, targetId, 'chain', {
        type: 'chain',
        via: match.id,
        grammar: !!grammar,
        tags,
        display,
        sense,
        context,
      });
    }
  }
}

function collectPrefixMatches(index, matches, query) {
  const { headwords, idsByNormalizedKey } = index;
  const start = findPrefixStart(headwords, query);

  for (let position = start; position < headwords.length; position++) {
    const headword = headwords[position];
    if (!headword.startsWith(query)) {
      break;
    }
    if (headword === query) {
      continue;
    }
    for (const id of idsByNormalizedKey.get(headword)) {
      addSearchMatch(index, matches, id, 'prefix', { type: 'prefix', matched: headword });
    }
  }
}

function collectFragmentMatches(index, matches, query) {
  for (const headword of index.headwords) {
    if (headword === query || headword.startsWith(query) || !headword.includes(query)) {
      continue;
    }
    for (const id of index.idsByNormalizedKey.get(headword)) {
      addSearchMatch(index, matches, id, 'fragment', { type: 'fragment', matched: headword });
    }
  }
}

function collectPartialReferences(index, matches) {
  // Expand original grammar links once, without overriding existing evidence.
  const partialMatches = [...matches.values()].filter(
    (match) => match.kind === 'prefix' || match.kind === 'fragment',
  );
  const existingIds = new Set(matches.keys());

  for (const match of partialMatches) {
    for (const link of getSearchLinks(index, match.id)) {
      const [targetId, grammar, tags, display, sense, context] = link;
      if (!grammar || !tags?.length || targetId === match.id || existingIds.has(targetId)) {
        continue;
      }

      addSearchMatch(index, matches, targetId, 'partialReference', {
        type: 'partialReference',
        from: match.id,
        matchKind: match.kind,
        grammar: true,
        tags,
        display,
        sense,
        context,
      });
    }
  }
}

function morphologyEvidenceRank(match) {
  // Evidence from both sources is preferred, then UniMorph, then headings.
  switch (match.flags) {
    case 3:
      return 0;
    case 2:
      return 1;
    case 1:
      return 2;
    default:
      return 3;
  }
}

function sortSearchMatches(matches, rawQuery, allowedIds) {
  const collator = new Intl.Collator('lt', { sensitivity: 'base' });
  const visibleMatches = [...matches.values()].filter(
    (match) => !allowedIds || allowedIds.has(match.id),
  );

  return visibleMatches.sort((left, right) => {
    const rankDifference = RANK[left.kind] - RANK[right.kind];
    if (rankDifference !== 0) {
      return rankDifference;
    }

    if (left.kind === 'exact') {
      const exactDifference = Number(right.key === rawQuery) - Number(left.key === rawQuery);
      if (exactDifference !== 0) {
        return exactDifference;
      }
    }

    if (left.kind === 'morphology') {
      const evidenceDifference = morphologyEvidenceRank(left) - morphologyEvidenceRank(right);
      if (evidenceDifference !== 0) {
        return evidenceDifference;
      }
    }

    return collator.compare(left.key, right.key) || compareSearchKeys(left.key, right.key);
  });
}

function isReferenceOnlyMatch(match) {
  return (
    ['reference', 'chain', 'partialReference'].includes(match.kind) &&
    !match.reasons.some((reason) => reason.type === 'form' || reason.type === 'headword')
  );
}

/** Hide only redundant unambiguous redirects, never independent evidence. */
function compactSearchMatches(index, matches, sortedMatches) {
  const hiddenIds = new Set();

  for (const match of sortedMatches) {
    if (hiddenIds.has(match.id)) {
      continue;
    }

    let id = match.id;
    const visited = new Set([id]);

    while (index.aliasIds.has(id)) {
      const links = getSearchLinks(index, id);
      if (!hasSingleReferenceTarget(links) || links.some(([, , , , sense]) => sense)) {
        break;
      }

      const targetId = links[0][0];
      if (visited.has(targetId)) {
        break;
      }
      visited.add(targetId);

      const candidate = matches.get(targetId);
      if (!candidate || RANK[candidate.kind] < RANK[match.kind]) {
        break;
      }
      if (isReferenceOnlyMatch(candidate)) {
        hiddenIds.add(targetId);
      }

      id = targetId;
    }
  }

  return sortedMatches.filter((match) => !hiddenIds.has(match.id));
}

function summarizeSearchMatches(rawQuery, normalizedQuery, matches, limit) {
  const counts = {};
  for (const match of matches) {
    counts[match.kind] = (counts[match.kind] || 0) + 1;
  }

  return {
    query: rawQuery,
    normalized: normalizedQuery,
    results: matches.slice(0, limit),
    counts,
    total: matches.length,
    truncated: matches.length > limit,
  };
}

function searchDictionaryIndex(
  index,
  input,
  { limit = 50, compact = false, allowedIds = null } = {},
) {
  const rawQuery = cleanQuery(input);
  const normalizedQuery = norm(rawQuery);

  if (!normalizedQuery || normalizedQuery.length > MAX_QUERY_LENGTH) {
    return summarizeSearchMatches(rawQuery, normalizedQuery, [], 0);
  }

  const matches = new Map();
  const exactIds = index.idsByNormalizedKey.get(normalizedQuery) || [];

  collectDirectMatches(index, matches, rawQuery, normalizedQuery, exactIds);
  collectOriginalReferences(index, matches, exactIds);
  collectReferenceChains(index, matches);
  collectPrefixMatches(index, matches, normalizedQuery);

  if (normalizedQuery.length >= MIN_FRAGMENT_LENGTH) {
    collectFragmentMatches(index, matches, normalizedQuery);
    collectPartialReferences(index, matches);
  }

  let sortedMatches = sortSearchMatches(matches, rawQuery, allowedIds);
  if (compact) {
    sortedMatches = compactSearchMatches(index, matches, sortedMatches);
  }

  return summarizeSearchMatches(rawQuery, normalizedQuery, sortedMatches, limit);
}

/** Prepare an index once and expose the existing search and reference API. */
function createSearch(data) {
  const index = buildSearchIndex(data);

  return {
    search: (input, options) => searchDictionaryIndex(index, input, options),
    lookupRef: (target) =>
      index.idByKey.get(target) ?? index.idsByNormalizedKey.get(norm(target))?.[0] ?? null,
    links: (id) => getSearchLinks(index, id),
    isAlias: (id) => index.aliasIds.has(id),
    keys: data.keys,
    articles: data.articles,
  };
}

/** DOM-free history state machine. Browser integration is in ui.js. */
const copy=s=>({...s});
class Navigation {
 constructor(initial){this.states=[copy(initial)];this.index=0;}
 get current(){return copy(this.states[this.index]);}
 get canBack(){return this.index>0;}
 get canForward(){return this.index<this.states.length-1;}
 update(patch){this.states[this.index]={...this.states[this.index],...patch};return this.current;}
 push(state){
  const cur=this.current;
  if(['query','entryId','sense','panel','indexPrefix','grammarTag'].every(k=>cur[k]===state[k]))return false;
  this.states.splice(this.index+1);this.states.push(copy(state));this.index++;return true;
 }
 goTo(i){if(!Number.isInteger(i)||i<0||i>=this.states.length)return null;this.index=i;return this.current;}
 back(){return this.goTo(this.index-1);}
 forward(){return this.goTo(this.index+1);}
}

/** Latin grammatical presentation; no changes to source annotations or search data. */
const LATIN_FEATURES={
 N:'nomen substantivum',ADJ:'nomen adiectivum',PROPN:'nomen proprium',
 V:'verbum','V.PTCP':'participium','V.MSDR':'gerundium',ADV:'adverbium',PRON:'pronomen',
 ADP:'praepositio',CONJ:'coniunctio',INTJ:'interiectio',PART:'particula',NUM:'numerale',
 NOM:'nominativus',GEN:'genetivus',DAT:'dativus',ACC:'accusativus',ABL:'ablativus',VOC:'vocativus',LOC:'locativus',
 SG:'singularis',PL:'pluralis',MASC:'masculinum',FEM:'femininum',NEUT:'neutrum',
 PRS:'praesens',PST:'praeteritum',FUT:'futurum',IND:'indicativus',SBJV:'coniunctivus',IMP:'imperativus',
 ACT:'activum',PASS:'passivum',PRF:'perfectum',PFV:'perfectum',IPFV:'imperfectum',NFIN:'infinitivus',
 '1':'persona prima','2':'persona secunda','3':'persona tertia'
};
// Labels stored in the canonical preview index are Lithuanian. Translate these
// at render time, retaining a distinction between POS, gender and verb subtype.
const LATIN_PREVIEW={
 'daiktav.':'nomen substantivum','būdv.':'nomen adiectivum','vyr. g.':'masculinum',
 'mot. g.':'femininum','bev. g.':'neutrum','tranz. veiksmaž.':'verbum transitivum',
 'intranz. veiksmaž.':'verbum intransitivum','dep. veiksmaž.':'verbum deponens',
 'veiksmaž.':'verbum','dalyv.':'participium','reikiamybės dalyv.':'gerundivum',
 'bendratis':'infinitivus','priev.':'adverbium','priel.':'praepositio','jungt.':'coniunctio',
 'įvard.':'pronomen','jaust.':'interiectio','dalelytė':'particula','skaitv.':'numerale'
};
function formatLatinFeature(feature){
 const parts=feature.split(';'),has=x=>parts.includes(x),skip=new Set();
 const combinedTense=has('PST')?(has('PRF')?'plusquamperfectum':has('PFV')?'perfectum':has('IPFV')?'imperfectum':null):has('FUT')&&has('PRF')?'futurum exactum':null;
 const tenseCode=has('PST')?'PST':'FUT';
 if(combinedTense)for(const x of ['PRF','PFV','IPFV'])if(has(x))skip.add(x);
 const nominal=has('V.PTCP')||has('V.MSDR')||has('NFIN');
 if(nominal)skip.add('V');
 if(has('V.MSDR')&&has('LGSPEC1'))skip.add('LGSPEC1');
 return parts.filter(x=>!skip.has(x)).map(x=>{
  if(x===tenseCode&&combinedTense)return combinedTense;
  if(x==='V.MSDR'&&has('LGSPEC1'))return 'supinum';
  if(x==='V.PTCP'&&has('PASS')&&has('FUT'))return 'gerundivum';
  return x.split('+').map(y=>LATIN_FEATURES[y]||y).join(' / ');
 }).join(' · ');
}
const formatLatinReference=tags=>(tags||[]).join(' · ');
const formatLatinPreview=record=>LATIN_PREVIEW[record.label]||LATIN_FEATURES[record.pos]||record.label;

/** Browsable original headwords, independent of morphological search normalization. */
function alphabetKey(word){
 return word.normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}]/gu,'').toUpperCase();
}
function createAlphabetIndex(keys,limit=100,ids=null,splitRoot=true){
 const sorted=(ids??keys.map((_,id)=>id)).map(id=>({id,letters:alphabetKey(keys[id])})).sort((a,b)=>a.letters<b.letters?-1:a.letters>b.letters?1:a.id-b.id);
 function browse(prefix=''){
  const matches=sorted.filter(x=>x.letters.startsWith(prefix));
  const groups=new Map(),entries=[];
  const split=(splitRoot&&prefix==='')||matches.length>limit;
  for(const entry of matches){
   const next=Array.from(entry.letters.slice(prefix.length))[0];
   if(split&&next){
    const child=prefix+next;groups.set(child,(groups.get(child)||0)+1);
   }else entries.push(entry.id);
  }
  return {prefix,total:matches.length,groups:[...groups].map(([prefix,count])=>({prefix,count})),entries};
 }
 return {browse};
}

/** Index original dictionary annotations, not UniMorph analyses. Exact tags
 * describe article-level occurrences; noun filters use source-derived previews
 * of headings and senses, confirmed against their original annotations.
 */
const excludedSourceGlosses=new Set(['et ceteri','scilicet']);
function sourceGrammarDetails(article){
 const labels=new Map();
 const titles=/<a\b[^>]*\btitle\s*=\s*(?:'([^']*)'|"([^"]*)")[^>]*>/gi;
 for(const match of article.matchAll(titles)){
  const title=match[1]??match[2];
  const split=title.indexOf(' – ');if(split<0)continue;
  const label=title.slice(0,split).trim();
  const gloss=title.slice(split+3).trim().replace(/\s+/g,' ').toLocaleLowerCase('lt');
  if(label&&!excludedSourceGlosses.has(label))labels.set(label,gloss);
 }
 return labels;
}
function extractSourceGrammar(article){return [...sourceGrammarDetails(article).keys()];}
const sourceGrammarGroups=[
 ['verbs','Verba','veiksmažodžiai','verbum verbum_transitivum verbum_intransitivum deponens impersonale passivum'],
 ['adjectives','Adjectiva','būdvardžiai ir laipsniai','adjectivum comparativus superlativus'],
 ['verbal','Formae verbales','veiksmažodžių formos','participium infinitivus gerundivum'],
 ['tense','Tempora et modi','laikai ir nuosakos','praesens imperfectum futurum perfectum plusquamperfectum futurum_II indicativus conjunctivus imperativus'],
 ['cases','Casus','linksniai','nominativus genetivus dativus accusativus ablativus vocativus'],
 ['gender','Genus et numerus','giminės ir skaičiai (visos kalbos dalys)','masculinum femininum neutrum singularis pluralis'],
 ['parts','Aliae partes orationis','kitos kalbos dalys','adverbium pronomen numerale praepositio conjunctio interjectio particula'],
 ['other','Aliae notae','kitos gramatinės žymos','']
];
function createSourceGrammarIndex(articles,previews=[]){
 const byLabel=new Map(),glosses=new Map();
 const nouns=new Map([['all',[]],['masculinum',[]],['femininum',[]],['neutrum',[]]]);
 const genders=[['masculinum','vyr. g.'],['femininum','mot. g.'],['neutrum','bev. g.']];
 for(let id=0;id<articles.length;id++){
  const tags=sourceGrammarDetails(articles[id]);
  for(const [label,gloss] of tags){
   if(!byLabel.has(label))byLabel.set(label,[]);
   byLabel.get(label).push(id);glosses.set(label,gloss);
  }
  const grammar=previews[id]?.grammar||[];
  if(grammar.some(g=>g.pos==='N'&&g.label==='daiktav.')&&
     (tags.has('substantivum')||genders.some(([tag])=>tags.has(tag)))){
   nouns.get('all').push(id);
   for(const [tag,abbr] of genders){
    if(tags.has(tag)&&grammar.some(g=>g.pos==='N'&&g.label===abbr))nouns.get(tag).push(id);
   }
  }
 }
 const categories=[...byLabel].sort(([a],[b])=>a.localeCompare(b,'en')).map(([label,ids])=>({label,gloss:glosses.get(label),count:ids.length}));
 const nodes=new Map(),members=new Map(byLabel);
 const root={key:'',label:'Gramatinis indeksas',children:[]};nodes.set('',root);
 function addGroup(id,label,gloss,children){
  if(!children.length)return;
  const key='@group:'+id,ids=[...new Set(children.flatMap(child=>members.get(child.key)||[]))].sort((a,b)=>a-b);
  const group={key,label,gloss,count:ids.length,parent:'',children:children.map(child=>child.key)};
  nodes.set(key,group);members.set(key,ids);root.children.push(key);
  for(const child of children)nodes.set(child.key,{...child,parent:key});
 }
 const nounChildren=[...nouns].filter(([,ids])=>ids.length).map(([label,ids])=>{
  const key='@noun:'+label;members.set(key,ids);
  return {key,label:label==='all'?'Omnia':label,gloss:label==='all'?'visi daiktavardžiai':glosses.get(label),count:ids.length};
 });
 addGroup('nouns','Substantiva','daiktavardžiai',nounChildren);
 const assigned=new Set();
 for(const [id,label,gloss,list] of sourceGrammarGroups){
  const wanted=list.split(' ').map(t=>t.replace(/_/g,' '));
  const children=id==='other'?categories.filter(c=>!assigned.has(c.label)):
     wanted.map(tag=>categories.find(c=>c.label===tag)).filter(Boolean);
  for(const child of children)assigned.add(child.label);
  addGroup(id,label,gloss,children.map(c=>({...c,key:c.label})));
 }
 return {categories,node:key=>nodes.get(key),ids:key=>members.get(key)||[]};
}

/* PWA installation help — MIT (Kuzavinis contributors).
 * Standalone classic script; call PwaInstall.init() once after <body> exists.
 */
const PwaInstall = (() => {
 const copy = {
  en: {
   title:'Install app', close:'Close', install:'Install now in this browser', os:'Operating system', browser:'Browser', language:'Language', otherOS:'Other / unknown', otherBrowser:'Other / unknown',
   intro:'Install this website for easy access from your home screen or app launcher.',
   fallback:'If the installation option is missing, open this page in a supported browser. Menu names may vary by version and language.',
   visual:'Illustrated guide',
   platforms:{
    android:['Android · Chrome','Open the browser menu (⋮).','Choose Add to home screen, then Install if offered.','Confirm installation.'],
    firefoxAndroid:['Android · Firefox','Open the Firefox menu (⋮).','Choose Install or Add to Home Screen, if offered.','Confirm the home screen addition.'],
    samsung:['Android · Samsung Internet','Open the browser menu (☰).','Choose Add page to → Home screen, or Install if offered.','Confirm the addition.'],
    androidOther:['Android · Other browsers','Open the browser menu and look for Install app or Add to Home screen.','If neither is available, open this page in Chrome.'],
    iosChrome:['iPhone / iPad · Chrome','Tap Share next to the address bar.','Choose Add to Home Screen, if offered.','Confirm with Add. If unavailable, open this page in Safari.'],
    iosOther:['iPhone / iPad · Other browsers','Open Share or your browser menu.','Look for Add to Home Screen.','If unavailable, open this page in Safari and use Share → Add to Home Screen.'],
    firefoxWindows:['Windows · Firefox','Look for the web app icon in the address bar.','Select the option to add the site as an app, if available.','If unavailable, use Chrome or Edge.'],
    embedded:['In-app browser','Open the browser menu and choose Open in browser, if available.','Use Safari on iPhone/iPad or Chrome on Android, then follow that browser’s installation instructions.'],
    ios:['iPhone / iPad · Safari','Open this page in Safari and tap Share.','Choose Add to Home Screen.','If offered, enable Open as Web App, then tap Add.'],
    chrome:['Computer · Chrome','Open the browser menu (⋮).','Choose Cast, save, and share → Install page as app (or the install icon in the address bar).','Confirm installation.'],
    edge:['Computer · Edge','Open the browser menu (…).','Choose Apps → Install this site as an app, or use the install icon in the address bar.','Confirm installation.'],
    mac:['Mac · Safari','Open the website in Safari.','Choose Share → Add to Dock (if available).','Confirm with Add.'],
    other:['Other browsers','Look for Install app or Add to Home screen in the browser menu.','If not available, try Chrome, Edge or Safari on a supported device.']
   }
  },
  lt: {
   title:'Įdiegti programėlę', close:'Uždaryti', install:'Įdiegti šioje naršyklėje', os:'Operacinė sistema', browser:'Naršyklė', language:'Kalba', otherOS:'Kita / nežinoma', otherBrowser:'Kita / nežinoma',
   intro:'Įdiekite svetainę kaip programėlę, kad galėtumėte ją lengvai atverti iš pradžios ekrano.',
   fallback:'Jei diegimo parinkties nėra, atverkite šį puslapį palaikomoje naršyklėje. Meniu pavadinimai gali skirtis pagal versiją ir kalbą.',
   visual:'Vaizdinė instrukcija',
   platforms:{
    android:['Android · Chrome','Atverkite naršyklės meniu (⋮).','Pasirinkite „Pridėti prie pagrindinio ekrano“, tada „Įdiegti“, jei siūloma.','Patvirtinkite diegimą.'],
    firefoxAndroid:['Android · Firefox','Atverkite „Firefox“ meniu (⋮).','Pasirinkite „Įdiegti“ arba „Pridėti prie pradžios ekrano“, jei siūloma.','Patvirtinkite pridėjimą.'],
    samsung:['Android · Samsung Internet','Atverkite naršyklės meniu (☰).','Pasirinkite „Add page to“ → „Home screen“ arba „Įdiegti“, jei siūloma.','Patvirtinkite pridėjimą.'],
    androidOther:['Android · Kitos naršyklės','Naršyklės meniu ieškokite „Įdiegti programą“ arba „Pridėti prie pradžios ekrano“.','Jei parinkčių nėra, atverkite puslapį „Chrome“.'],
    iosChrome:['iPhone / iPad · Chrome','Bakstelėkite „Bendrinti“ prie adreso juostos.','Pasirinkite „Pridėti prie pradžios ekrano“, jei siūloma.','Patvirtinkite pasirinkę „Pridėti“. Jei parinkties nėra, atverkite puslapį „Safari“.'],
    iosOther:['iPhone / iPad · Kitos naršyklės','Atverkite bendrinimo arba naršyklės meniu.','Ieškokite „Pridėti prie pradžios ekrano“.','Jei parinkties nėra, atverkite puslapį „Safari“ ir rinkitės „Bendrinti“ → „Pridėti prie pradžios ekrano“.'],
    firefoxWindows:['Windows · Firefox','Adreso juostoje ieškokite internetinės programėlės piktogramos.','Pasirinkite pridėti svetainę kaip programėlę, jei ši parinktis yra.','Jei parinkties nėra, naudokite „Chrome“ arba „Edge“.'],
    embedded:['Programėlės vidinė naršyklė','Naršyklės meniu pasirinkite „Atverti naršyklėje“, jei siūloma.','iPhone / iPad naudokite „Safari“, o Android – „Chrome“ ir vykdykite tos naršyklės diegimo nurodymus.'],
    ios:['iPhone / iPad · Safari','Atverkite puslapį „Safari“ ir bakstelėkite „Bendrinti“.','Pasirinkite „Pridėti prie pradžios ekrano“.','Jei siūloma, įjunkite „Open as Web App“ ir bakstelėkite „Pridėti“.'],
    chrome:['Kompiuteris · Chrome','Atverkite naršyklės meniu (⋮).','Pasirinkite „Cast, save, and share“ → „Install page as app“ arba diegimo piktogramą adreso juostoje.','Patvirtinkite diegimą.'],
    edge:['Kompiuteris · Edge','Atverkite naršyklės meniu (…).','Pasirinkite „Apps“ → „Install this site as an app“ arba diegimo piktogramą adreso juostoje.','Patvirtinkite diegimą.'],
    mac:['Mac · Safari','Atverkite svetainę „Safari“.','Pasirinkite „Bendrinti“ → „Add to Dock“, jei ši parinktis yra.','Patvirtinkite pasirinkę „Add“.'],
    other:['Kitos naršyklės','Naršyklės meniu ieškokite „Įdiegti programą“ arba „Pridėti prie pradžios ekrano“.','Jei tokios parinkties nėra, išbandykite „Chrome“, „Edge“ arba „Safari“ palaikomame įrenginyje.']
   }
  }
 };
 function detectEnvironment(nav = navigator) {
  const ua = nav.userAgent || '', platform = nav.userAgentData?.platform || nav.platform || '';
  const brands=(nav.userAgentData?.brands || []).map(x=>x.brand).join(' ');
  const os = /iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(platform) && nav.maxTouchPoints > 1) ? 'ios'
   : /Android/i.test(ua+' '+platform) ? 'android' : /CrOS|Chrome OS/i.test(ua+' '+platform) ? 'chromeos'
   : /Win/i.test(platform) || /Windows/i.test(ua) ? 'windows' : /Mac/i.test(platform+' '+ua) ? 'macos'
   : /Linux/i.test(platform+' '+ua) ? 'linux' : 'unknown';
  const browser = /FBAN|FBAV|Instagram|MicroMessenger|Line\/|; wv\)|WebView/i.test(ua) ? 'embedded'
   : /Edg(?:A|iOS)?\//i.test(ua) || /Microsoft Edge/i.test(brands) ? 'edge'
   : /SamsungBrowser/i.test(ua) ? 'samsung'
   : /Firefox|FxiOS/i.test(ua) ? 'firefox' : /OPR\/|OPiOS/i.test(ua) ? 'opera'
   : /Chrome\/|CriOS/i.test(ua) || /Google Chrome/i.test(brands) ? 'chrome'
   : /Safari\//i.test(ua) && /Version\//i.test(ua) ? 'safari'
   : /Chromium/i.test(ua+' '+brands) ? 'chromium' : 'unknown';
  const language = (nav.languages?.[0] || nav.language || 'en').toLowerCase();
  const locale = [...(nav.languages || []),nav.language || 'en'].map(x=>x.toLowerCase().split(/[-_]/)[0]).find(x=>copy[x]) || 'en';
  return {os,browser,language,locale,guide:guideFor(os,browser)};
 }
 function guideFor(os,browser) {
  let guide='other';
  if(browser==='embedded')guide='embedded';
  else if(os==='ios')guide=browser==='safari'?'ios':browser==='chrome'?'iosChrome':'iosOther';
  else if(os==='android')guide=({chrome:'android',firefox:'firefoxAndroid',samsung:'samsung'})[browser] || 'androidOther';
  else if(browser==='edge')guide='edge';
  else if(browser==='chrome'||browser==='chromium')guide='chrome';
  else if(os==='macos'&&browser==='safari')guide='mac';
  else if(os==='windows'&&browser==='firefox')guide='firefoxWindows';
  return guide;
 }
 const css = `
 .pwa-help{box-sizing:border-box;width:min(460px,calc(100% - 32px));max-height:85vh;overflow:auto;padding:0;border:1px solid var(--pwa-border,var(--line,#8885));border-radius:16px;background:var(--pwa-surface,var(--surface,Canvas));color:var(--pwa-text,var(--ink,CanvasText));font:inherit;box-shadow:0 12px 48px #0003}
 .pwa-help::backdrop{background:#0007}
 .pwa-help-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 20px;border-bottom:1px solid var(--pwa-border,var(--line,#8885))}
 .pwa-help h2{margin:0;font-size:1.15rem;line-height:1.3}
 .pwa-help-body{padding:18px 20px}
 .pwa-help p{margin:0 0 16px;line-height:1.5}
 .pwa-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:12px}.pwa-fields>div:last-child{grid-column:1/-1}
 .pwa-help label{display:block;font-weight:600;margin-bottom:6px}
 .pwa-help select{box-sizing:border-box;width:100%;padding:10px;border:1px solid var(--pwa-border,var(--line,#8888));border-radius:8px;font:inherit;background:var(--pwa-surface,var(--surface,Canvas));color:inherit}
 .pwa-visual{margin:16px 0;padding:14px;border:1px solid var(--pwa-border,var(--line,#8885));border-radius:11px;background:var(--pwa-surface,var(--surface,Canvas))}
 .pwa-visual-device{max-width:290px;margin:auto;border:2px solid currentColor;border-radius:12px;padding:8px;opacity:.94}
 .pwa-visual-phone{max-width:190px;border-radius:18px;padding:9px 7px}
 .pwa-visual-bar{display:flex;align-items:center;gap:6px;border-radius:6px;padding:4px;background:var(--pwa-border,var(--line,#8883))}
 .pwa-visual-address{height:8px;flex:1;background:currentColor;opacity:.22;border-radius:5px}
 .pwa-visual-action{min-width:32px;text-align:center;border:2px solid var(--pwa-accent,var(--accent,#456baf));color:var(--pwa-accent,var(--accent,#456baf));border-radius:7px;line-height:30px;font-weight:700;font-size:20px}
 .pwa-visual-arrow{text-align:center;color:var(--pwa-accent,var(--accent,#456baf));font-size:21px;line-height:1.3}
 .pwa-visual-menu{padding:9px 8px;border:2px solid var(--pwa-accent,var(--accent,#456baf));border-radius:7px;text-align:center;line-height:1.35;font-size:.85rem;font-weight:600;overflow-wrap:anywhere}
 .pwa-help ol{padding-left:24px;margin:18px 0;line-height:1.5}
 .pwa-help li+li{margin-top:8px}
 .pwa-help .pwa-note{font-size:.875rem;color:var(--pwa-muted,var(--muted,inherit));margin-bottom:0}
 .pwa-help button{cursor:pointer;font:inherit;color:inherit;background:transparent;border:1px solid var(--pwa-border,var(--line,#8888));border-radius:8px;min-height:44px;padding:8px 14px}
 .pwa-help button:focus-visible,.pwa-help select:focus-visible{outline:2px solid var(--pwa-accent,var(--accent,#456baf));outline-offset:3px}
 .pwa-help .pwa-close{font-size:1.25rem;min-width:44px;padding:0}
 .pwa-help .pwa-native{width:100%;font-weight:650;margin-bottom:18px;background:var(--pwa-accent,var(--accent,#456baf));color:var(--pwa-accent-text,var(--surface,#fff));border:0}
 .pwa-help [hidden]{display:none!important}
 .pwa-installed [data-pwa-install]{display:none!important}
 @media(display-mode:standalone){[data-pwa-install]{display:none!important}}
 `;
 let api;
 function init({locale='auto',triggerSelector='[data-pwa-install]'}={}) {
  if(api) return api;
  const environment=detectEnvironment();
  let t=copy[locale] || copy[environment.locale];
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
  const style=node('style','',css);
  const dialog=node('dialog','pwa-help');dialog.setAttribute('aria-labelledby','pwa-help-title');dialog.setAttribute('lang',t===copy.lt?'lt':'en');
  const head=node('div','pwa-help-head'),title=node('h2','',t.title);title.id='pwa-help-title';
  const close=node('button','pwa-close','×');close.type='button';close.setAttribute('aria-label',t.close);head.append(title,close);
  const body=node('div','pwa-help-body'),intro=node('p','',t.intro),native=node('button','pwa-native',t.install);
  native.type='button';native.hidden=true;
  const fields=node('div','pwa-fields');
  const field=(id)=>{
   const wrap=node('div'),label=node('label'),select=node('select');
   select.id=id;label.setAttribute('for',id);wrap.append(label,select);fields.append(wrap);return {label,select};
  };
  const osField=field('pwa-help-os'),browserField=field('pwa-help-browser'),languageField=field('pwa-help-language');
  const osSelect=osField.select,browserSelect=browserField.select,languageSelect=languageField.select;
  const osNames={ios:'iOS / iPadOS',android:'Android',windows:'Windows',macos:'macOS',linux:'Linux',chromeos:'ChromeOS',unknown:''};
  const browserNames={chrome:'Chrome',edge:'Edge',safari:'Safari',firefox:'Firefox',samsung:'Samsung Internet',opera:'Opera',chromium:'Chromium',embedded:'In-app browser',unknown:''};
  const choices={
   ios:['safari','chrome','edge','firefox','opera','embedded','unknown'],
   android:['chrome','samsung','firefox','edge','opera','chromium','embedded','unknown'],
   windows:['edge','chrome','firefox','opera','chromium','embedded','unknown'],
   macos:['safari','chrome','edge','firefox','opera','chromium','embedded','unknown'],
   linux:['chrome','firefox','edge','opera','chromium','embedded','unknown'],
   chromeos:['chrome','chromium','firefox','edge','opera','embedded','unknown'],
   unknown:Object.keys(browserNames)
  };
  const options=(select,items,value)=>{
   select.replaceChildren(...items.map(([key,name])=>{const option=node('option','',name);option.value=key;return option;}));
   select.value=value;
  };
  options(languageSelect,[['en','English'],['lt','Lietuvių']],t===copy.lt?'lt':'en');
  const steps=node('ol'),note=node('p','pwa-note',t.fallback);
  const visual=node('div','pwa-visual');visual.setAttribute('role','img');
  body.append(intro,native,fields,visual,steps,note);dialog.append(head,body);document.body.append(style,dialog);
  function setOS(value){options(osSelect,Object.entries(osNames).map(([k,v])=>[k,v||t.otherOS]),value);}
  function setBrowsers(value){
   const valid=choices[osSelect.value]||choices.unknown;
   options(browserSelect,valid.map(k=>[k,k==='embedded'?(t===copy.lt?'Vidinė naršyklė':'In-app browser'):browserNames[k]||t.otherBrowser]),valid.includes(value)?value:valid[0]);
  }
  let deferred=null,busy=false,installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  function refresh(){native.hidden=installed||!deferred||osSelect.value!==environment.os||browserSelect.value!==environment.browser;native.disabled=busy;}
  function render(){
   const key=guideFor(osSelect.value,browserSelect.value), lines=t.platforms[key];
   steps.replaceChildren(...lines.slice(1).map(s=>node('li','',s)));
   const mobile=osSelect.value==='android'||osSelect.value==='ios';
   const device=node('div','pwa-visual-device'+(mobile?' pwa-visual-phone':''));
   const bar=node('div','pwa-visual-bar'),address=node('span','pwa-visual-address');
   const icon=key.startsWith('ios')||key==='mac'?'↑':key==='samsung'?'☰':key==='edge'?'…':key==='firefoxWindows'?'⊕':'⋮';
   const action=node('span','pwa-visual-action',icon);
   const arrow=node('div','pwa-visual-arrow','↓');
   const actions = (t===copy.lt ? {
    android:'Įdiegti / Pridėti prie ekrano',firefoxAndroid:'Įdiegti / Pridėti prie ekrano',samsung:'Add page to → Home screen',
    androidOther:'Įdiegti / Pridėti prie ekrano',ios:'Pridėti prie pradžios ekrano',iosChrome:'Pridėti prie pradžios ekrano',iosOther:'Pridėti prie pradžios ekrano',
    chrome:'Install page as app',edge:'Apps → Install this site as an app',mac:'Add to Dock',firefoxWindows:'Pridėti kaip programėlę',embedded:'Atverti naršyklėje',other:'Įdiegti programą'
   } : {
    android:'Install / Add to home screen',firefoxAndroid:'Install / Add to Home Screen',samsung:'Add page to → Home screen',
    androidOther:'Install / Add to home screen',ios:'Add to Home Screen',iosChrome:'Add to Home Screen',iosOther:'Add to Home Screen',
    chrome:'Install page as app',edge:'Apps → Install this site as an app',mac:'Add to Dock',firefoxWindows:'Add as a web app',embedded:'Open in browser',other:'Install app'
   });
   const menu=node('div','pwa-visual-menu',actions[key]);
   bar.append(address,action);device.append(bar,arrow,menu);visual.replaceChildren(device);
   visual.setAttribute('aria-label',t.visual+': '+lines[1]+' '+(lines[2]||''));
  }
  function updateLanguage(){
   t=copy[languageSelect.value]||copy.en;
   dialog.setAttribute('lang',languageSelect.value);
   title.textContent=t.title;close.setAttribute('aria-label',t.close);intro.textContent=t.intro;
   native.textContent=t.install;note.textContent=t.fallback;
   osField.label.textContent=t.os;browserField.label.textContent=t.browser;languageField.label.textContent=t.language;
   const os=osSelect.value,browser=browserSelect.value;
   setOS(os);setBrowsers(browser);render();refresh();
  }
  setOS(environment.os);setBrowsers(environment.browser);
  osSelect.addEventListener('change',()=>{setBrowsers(browserSelect.value);render();refresh();});
  browserSelect.addEventListener('change',()=>{render();refresh();});
  languageSelect.addEventListener('change',updateLanguage);updateLanguage();
  function markInstalled(){installed=true;deferred=null;document.body.classList.add('pwa-installed');refresh();if(dialog.open)dialog.close();}
  if(installed)markInstalled();
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();if(!installed){deferred=event;refresh();}});
  window.addEventListener('appinstalled',markInstalled);
  function open(){if(installed||dialog.open)return;refresh();dialog.showModal();}
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  native.addEventListener('click',async()=>{
   if(!deferred||busy||installed)return;
   const event=deferred;deferred=null;busy=true;refresh();
   try{
    // Browser prompts must start directly from this user gesture.
    await event.prompt();const choice=await event.userChoice;
    if(choice?.outcome==='accepted'&&dialog.open)dialog.close();
   }catch(error){ /* Keep manual instructions visible on failure. */ }
   finally{busy=false;refresh();}
  });
  document.addEventListener('click',event=>{if(event.target.closest?.(triggerSelector)){event.preventDefault();open();}});
  api=Object.freeze({open,isInstalled:()=>installed,environment:Object.freeze(environment)});
  return api;
 }
 return Object.freeze({init,detectEnvironment});
})();

function startApp(data,resources,boot) {
'use strict';
const $=id=>document.getElementById(id);
// The index is usable immediately; the article array is filled independently.
let dictionaryState='loading',articleShown=null;
let loadAttempt=null;
const engine=createSearch(data), keys=data.keys, aliasSet=new Set(data.aliases);
const $input=$('query'), $results=$('results'), $pane=$('articlePane'), $article=$('article'), $workspace=$('workspace');
const idMap=new Map(keys.map((k,i)=>[k,i]));
const GROUPS={exact:'Tikslūs atitikmenys',reference:'Žodyno nuorodos',morphology:'Morfologiniai atitikmenys',chain:'Susiję per nuorodas',prefix:'Žodžio pradžia',fragment:'Žodžio dalis',partialReference:'Gramatinės nuorodos iš dalinių atitikmenų'};
const ft=formatLatinFeature, gt=formatLatinReference;
const button=(text,cls,fn)=>{const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=text;if(fn)b.addEventListener('click',fn);return b;};
const el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x;};
const mobile=()=>matchMedia('(max-width:820px)').matches;
const mkState=(query='',entryId=null,sense=0,panel='results',listScroll=0,articleScroll=0,limit=60,indexPrefix=null,grammarTag=null)=>({query,entryId,sense,panel,listScroll,articleScroll,limit,indexPrefix,grammarTag});
let initial=mkState(),alphabet=null,sourceGrammar=null;
const grammarAlphabet=new Map();
const getSourceGrammar=()=>sourceGrammar??=createSourceGrammarIndex(data.articles,data.previews);
function getGrammarAlphabet(tag){if(!grammarAlphabet.has(tag))grammarAlphabet.set(tag,createAlphabetIndex(keys,100,getSourceGrammar().ids(tag),false));return grammarAlphabet.get(tag);}
const getAlphabet=()=>alphabet??=createAlphabetIndex(keys);
try{const p=new URLSearchParams(location.hash.slice(1));const q=p.get('q')||'';const k=p.get('entry');const n=idMap.get(k);const grammarTag=p.has('grammar')?p.get('grammar'):null;const prefix=p.has('index')?alphabetKey(p.get('index')):grammarTag!==null?'':null;initial=mkState(q,n??null,Number(p.get('sense'))||0,n===undefined?'results':'article',0,0,60,prefix!==null&&(grammarTag!==null||prefix===''||getAlphabet().browse(prefix).total)?prefix:null,grammarTag);}catch{}
if(boot.changed)initial=mkState(boot.query||'');
const nav=new Navigation(initial),sessionId=Date.now().toString(36)+Math.random().toString(36).slice(2);
let browserSync=true, pendingNav=false, draft=initial.query, result=null, resultLimit=60, searchTimer, toastTimer, scrollFrame=0;
let cacheKey='',cacheResult=null;
const scopeCache=new Map();
function searchScope(s=nav.current){return s.indexPrefix==='@saved'?{prefix:null,tag:null}:{prefix:s.indexPrefix,tag:s.grammarTag};}
function scopeLabel(s=nav.current){const {prefix,tag}=searchScope(s);return [tag!==null?(dictionaryState==='ready'?getSourceGrammar().node(tag)?.label||'Gramatinis indeksas':'Gramatinis indeksas'):null,prefix||null].filter(Boolean).join(' › ');}
function getSearch(q,limit=resultLimit){const {prefix,tag}=searchScope();const scope=JSON.stringify([prefix,tag,dictionaryState]);const k=JSON.stringify([q,limit,scope]);if(k!==cacheKey){let allowedIds=null;if(prefix||tag!==null){if(!scopeCache.has(scope)){const ids=tag!==null?(dictionaryState==='ready'?getSourceGrammar().ids(tag):[]):keys.map((_,i)=>i);scopeCache.set(scope,new Set(Array.from(ids).filter(id=>!prefix||alphabetKey(keys[id]).startsWith(prefix))));}allowedIds=scopeCache.get(scope);}cacheKey=k;cacheResult=engine.search(q,{limit,compact:true,allowedIds});}return cacheResult;}
function scopeState(q=''){const {prefix,tag}=searchScope();return mkState(q,null,0,'results',0,0,resultLimit,prefix,tag);}
function renderScope(){let bar=$('searchScope');if(!bar){bar=el('div','search-scope');bar.id='searchScope';$('searchForm').after(bar);}const label=scopeLabel();bar.hidden=!label;bar.replaceChildren();if(label){bar.append(el('span','','Paieškos kontekstas: '+label),button('×','smallbtn',()=>{capture();clearTimeout(searchTimer);push(mkState(draft));renderState();}));}$input.placeholder=label?'Ieškoti: '+label:'Ieškoti žodžio';}

const hashFor=s=>{let p=new URLSearchParams();if(s.query)p.set('q',s.query);if(s.indexPrefix!==null&&s.indexPrefix!=='@saved')p.set('index',s.indexPrefix);if(s.grammarTag!==null)p.set('grammar',s.grammarTag);if(s.entryId!==null)p.set('entry',keys[s.entryId]);if(s.sense)p.set('sense',String(s.sense));return '#'+p.toString();};
try{history.scrollRestoration='manual';history.replaceState({zodynas:sessionId,index:0},'',hashFor(initial));}catch{browserSync=false;}
function capture(){
 const s=nav.current,showingArticle=$workspace.classList.contains('show-article');
 nav.update({listScroll:s.query===draft&&(!showingArticle||(!mobile()&&s.indexPrefix===null))?$results.scrollTop:s.listScroll,articleScroll:!mobile()||showingArticle?$pane.scrollTop:s.articleScroll,limit:s.query===draft?resultLimit:s.limit});
}
function push(s){if(nav.push(s)&&browserSync){try{history.pushState({zodynas:sessionId,index:nav.index},'',hashFor(s));}catch{browserSync=false;}}}
function updateButtons(){
 const showingArticle=$workspace.classList.contains('show-article');
 $('back').disabled=!nav.canBack&&!showingArticle;$('forward').disabled=!nav.canForward;
}
function setView(showArticle){
 $workspace.classList.toggle('show-article',showArticle);
 $workspace.classList.toggle('index-book',!draft.trim()&&nav.current.indexPrefix!==null);
 $workspace.classList.toggle('home',!showArticle&&!draft.trim()&&nav.current.indexPrefix===null);
 updateButtons();
}
function updateSearchControls(){
 renderScope();
 $('clear').hidden=!draft;
 $('keyHint').hidden=!!draft||dictionaryState!=='ready';
}
// Mobile browsers may resize only the visual viewport when the keyboard opens.
// Keep the flex dock within the visible area without blocking pinch zoom.
function syncVisualViewport(){
 const vv=window.visualViewport;
 if(!vv)return;
 const app=$('app');
 if(mobile()&&Math.abs(vv.scale-1)<.01){
  app.style.setProperty('--viewport-height',Math.round(vv.height)+'px');
  app.style.setProperty('--viewport-top',Math.round(vv.offsetTop)+'px');
 }else{
  app.style.removeProperty('--viewport-height');app.style.removeProperty('--viewport-top');
 }
}
if(window.visualViewport){
 window.visualViewport.addEventListener('resize',syncVisualViewport);
 window.visualViewport.addEventListener('scroll',syncVisualViewport);
 window.addEventListener('resize',syncVisualViewport);
 syncVisualViewport();
}
// Responsive shell and resizer. Only one input, one result list and one article
// exist at any viewport width. Sidebar preference is layout-only.
const sidebarHandle=$('sidebarResize'),navControls=$('navControls'),appRoot=$('app');
const WIDTH_STORE='zodynas-v1.sidebar-width';
let preferredWidth=null,appliedWidth=360,drag=null,wasMobile=null;
try{const raw=localStorage.getItem(WIDTH_STORE);if(raw!==null&&Number.isFinite(Number(raw))&&Number(raw)>0)preferredWidth=Number(raw);}catch{}
const sidebarBounds=()=>({min:250,max:Math.max(250,Math.min(640,innerWidth-368))});
function applySidebarWidth(){
 const {min,max}=sidebarBounds();
 const defaultWidth=Math.max(300,Math.min(420,Math.round(innerWidth*.29)));
 appliedWidth=Math.max(min,Math.min(max,Math.round(preferredWidth??defaultWidth)));
 appRoot.style.setProperty('--sidebar-width',appliedWidth+'px');
 sidebarHandle.setAttribute('aria-valuemin',String(min));
 sidebarHandle.setAttribute('aria-valuemax',String(max));
 sidebarHandle.setAttribute('aria-valuenow',String(appliedWidth));
 sidebarHandle.setAttribute('aria-valuetext',appliedWidth+' px');
}
function saveSidebarWidth(){
 try{if(preferredWidth===null)localStorage.removeItem(WIDTH_STORE);else localStorage.setItem(WIDTH_STORE,String(preferredWidth));}catch{}
}
function setSidebarWidth(value,save=false){
 const {min,max}=sidebarBounds();
 preferredWidth=Math.max(min,Math.min(max,Math.round(value)));
 applySidebarWidth();if(save)saveSidebarWidth();
}
function finishDrag(e){
 if(!drag||(e&&e.pointerId!==drag.id))return;
 const id=drag.id;drag=null;$workspace.classList.remove('resizing');saveSidebarWidth();
 if(sidebarHandle.hasPointerCapture?.(id))sidebarHandle.releasePointerCapture(id);
}
sidebarHandle.addEventListener('pointerdown',e=>{
 if(mobile()||e.button!==0)return;
 e.preventDefault();drag={id:e.pointerId,x:e.clientX,width:appliedWidth};
 $workspace.classList.add('resizing');sidebarHandle.setPointerCapture?.(e.pointerId);
});
sidebarHandle.addEventListener('pointermove',e=>{
 if(drag&&e.pointerId===drag.id)setSidebarWidth(drag.width+e.clientX-drag.x);
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])sidebarHandle.addEventListener(event,finishDrag);
sidebarHandle.addEventListener('keydown',e=>{
 if(mobile())return;
 const shift=e.shiftKey?48:24;
 const bounds=sidebarBounds();
 let target={ArrowLeft:appliedWidth-shift,ArrowRight:appliedWidth+shift,Home:bounds.min,End:bounds.max}[e.key];
 if(target===undefined)return;e.preventDefault();setSidebarWidth(target,true);
});
sidebarHandle.addEventListener('dblclick',()=>{preferredWidth=null;applySidebarWidth();saveSidebarWidth();});
function syncLayout(){
 const small=mobile();
 if(small!==wasMobile){
  // Match visual order to tab order: the back button is rightmost only on mobile.
  const order=small?['historyBtn','forward','back']:['back','forward','historyBtn'];
  navControls.replaceChildren(...order.map($));
  if(small)finishDrag();
  wasMobile=small;
 }
 if(!small)applySidebarWidth();
}
window.addEventListener('resize',syncLayout);
syncLayout();
function direction(delta){
 if(pendingNav||!(delta<0?nav.canBack:nav.canForward))return;
 capture();clearTimeout(searchTimer);
 if(browserSync){pendingNav=true;history.go(delta);setTimeout(()=>{if(pendingNav){pendingNav=false;browserSync=false;if(delta<0)nav.back();else nav.forward();renderState();}},450);}
 else{if(delta<0)nav.back();else nav.forward();renderState();}
}
window.addEventListener('popstate',e=>{if(e.state?.zodynas===sessionId){pendingNav=false;clearTimeout(searchTimer);if(nav.goTo(e.state.index))renderState();}else if(browserSync){pendingNav=false;}});
function notify(text){const t=$('toast');t.textContent=text;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,1800);}
let recent=[];const STORE='zodynas-v1.recent';let storage=true;
try{let raw=localStorage.getItem(STORE);if(raw)recent=JSON.parse(raw).filter(x=>x&&idMap.has(x.key)&&typeof x.time==='number').slice(0,100);}catch{storage=false;}
function persist(){try{localStorage.setItem(STORE,JSON.stringify(recent));}catch{storage=false;}}
function remember(id){let key=keys[id];recent=[{key,time:Date.now()},...recent.filter(x=>x.key!==key)].slice(0,100);persist();}

const LIST_STORE='zodynas-v1.word-lists';
let wordLists=[];
try{const raw=JSON.parse(localStorage.getItem(LIST_STORE)||'[]');if(Array.isArray(raw))wordLists=raw.filter(x=>x&&typeof x.name==='string'&&Array.isArray(x.words)).map(x=>({name:x.name,words:[...new Set(x.words.filter(k=>idMap.has(k)))]}));}catch{}
const sortedWords=list=>[...list.words].sort((a,b)=>a.localeCompare(b,'lt',{sensitivity:'base'})||a.localeCompare(b,'lt'));
function saveLists(){try{localStorage.setItem(LIST_STORE,JSON.stringify(wordLists));}catch{notify('Nepavyko išsaugoti įrenginyje');}}
function nameList(list=null){const name=prompt(list?'Naujas sąrašo pavadinimas':'Sąrašo pavadinimas',list?.name||'');if(!name?.trim())return null;if(list){list.name=name.trim();}else{list={name:name.trim(),words:[]};wordLists.push(list);}saveLists();return list;}
function listDialog(title,fill){const d=el('dialog','word-list-dialog');const head=el('div','word-list-head');head.append(el('h2','',title),button('×','smallbtn',()=>d.close()));const body=el('div','word-list-body');d.append(head,body);document.body.append(d);d.addEventListener('close',()=>d.remove());d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});fill(body,d);d.showModal();return d;}
function bookmarkIcon(b,k){const saved=wordLists.some(l=>l.words.includes(k));b.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="'+(saved?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4z"/></svg>';b.setAttribute('aria-label','Išsaugoti žodį');b.title='Išsaugoti žodį';}
function makeBookmark(k,onClose){const b=button('','smallbtn',()=>chooseLists(k,b,onClose));bookmarkIcon(b,k);return b;}
function chooseLists(k,b,onClose){const dialog=listDialog('Išsaugoti: '+k,(body)=>{function draw(){body.replaceChildren();for(const list of wordLists){const label=el('label','word-list-choice');const input=el('input');input.type='checkbox';input.checked=list.words.includes(k);input.addEventListener('change',()=>{list.words=input.checked?[...new Set([...list.words,k])]:list.words.filter(w=>w!==k);saveLists();bookmarkIcon(b,k);});label.append(input,document.createTextNode(list.name));body.append(label);}body.append(button('+ Naujas sąrašas','smallbtn',()=>{const list=nameList();if(list){list.words.push(k);saveLists();bookmarkIcon(b,k);draw();}}));}draw();});if(onClose)dialog.addEventListener('close',onClose);}
async function printList(list){if(!list.words.length){notify('Sąrašas tuščias');return;}if(dictionaryState!=='ready')await loadDictionary();if(dictionaryState!=='ready'){notify('Žodyno straipsniai neįkelti');return;}document.getElementById('wordListPrint')?.remove();const page=el('div','word-list-print');page.id='wordListPrint';const columns=el('div','word-list-columns');columns.append(el('h1','',list.name));for(const k of sortedWords(list)){const article=el('article','');article.append(safeArticle(idMap.get(k)));columns.append(article);}page.append(columns);document.body.append(page);window.addEventListener('afterprint',()=>page.remove(),{once:true});window.print();}
function viewList(list){
 activeWordList=list;draft='';$input.value='';capture();push(mkState('',null,0,'results',0,0,60,'@saved'));renderState();
}
let activeWordList=null;
function renderSavedList(){
 const list=activeWordList;if(!list||!wordLists.includes(list)){ $results.append(button('Pradžia','alphabet-link',()=>{push(mkState());renderState();}));return;}
 const toolbar=el('div','alphabet-toolbar'),head=el('div','word-list-head');
 toolbar.append(button('Pradžia','alphabet-link',()=>{capture();push(mkState());renderState();}));
 const actions=el('div','word-list-actions');for(const [label,title,fn] of [['Spausdinti','Spausdinti',()=>printList(list)],['Pervadinti','Pervadinti',()=>{if(nameList(list))renderResults({keepScroll:true});}],['Ištrinti','Ištrinti',()=>{if(confirm('Ištrinti sąrašą „'+list.name+'“?')){wordLists=wordLists.filter(x=>x!==list);saveLists();activeWordList=null;push(mkState());renderState();}}]]){if(actions.childNodes.length)actions.append(el('span','word-list-separator','·'));const b=button(label,'word-list-action',fn);b.title=title;b.setAttribute('aria-label',title);actions.append(b);}head.classList.add('saved-list-heading');head.append(el('h2','',list.name),actions);toolbar.append(head);$results.append(toolbar);
 $('resultCount').textContent=list.words.length+' įrašų';
 if(dictionaryState!=='ready'){if(dictionaryState==='error')$results.append(button('Bandyti dar kartą','more',loadDictionary));else $results.append(el('div','empty-copy','Įkeliami žodyno straipsniai…'));return;}
 for(const k of sortedWords(list)){const id=idMap.get(k),article=el('article','index-entry article-body');article.dataset.entryId=String(id);article.setAttribute('aria-label',k);article.append(safeArticle(id));const save=makeBookmark(k,()=>renderResults({keepScroll:true}));save.classList.add('saved-remove');article.classList.add('saved-entry');article.prepend(save);$results.append(article);}
 if(!list.words.length)$results.append(el('div','empty-copy','Sąrašas tuščias'));
}
function renderWordLists(){const section=el('section','word-lists');if(!wordLists.length){section.hidden=true;return section;}const links=el('div','word-list-home-links');for(const list of wordLists){const link=el('a','word-list-home-link',list.name);link.href='#';link.addEventListener('click',e=>{e.preventDefault();viewList(list);});links.append(link);}section.append(links);return section;}

function commitSearch(q){capture();if(q!==nav.current.query||nav.current.indexPrefix==='@saved'){push(scopeState(q));return true;}return false;}
function openEntry(id,{sense=0,fromSearch=false,query=draft}={}){
 if(!Number.isInteger(id)||!keys[id])return;
 clearTimeout(searchTimer);
 if(fromSearch){if(!commitSearch(query))capture();}else capture();
 let cur=nav.current;
 push(mkState(cur.query,id,sense,'article',cur.listScroll,0,cur.limit||60,cur.indexPrefix,cur.grammarTag));
 remember(id);if(mobile())$input.blur?.();renderState({focusEntry:true,scrollSense:!!sense});
}
function selectExample(q){$input.value=q;draft=q;resultLimit=60;commitSearch(q);renderState();$input.focus();}
function showResults(){
 capture();
 const prev=nav.states[nav.index-1];
 if(prev&&prev.query===draft&&prev.indexPrefix===nav.current.indexPrefix&&prev.grammarTag===nav.current.grammarTag&&prev.panel==='results'){direction(-1);return;}
 push(mkState(draft,null,0,'results',nav.current.listScroll,0,resultLimit,nav.current.indexPrefix,nav.current.grammarTag));renderState();
}
function resultMeta(r){
 if(r.kind==='exact'&&r.alias){const tg=[...new Set(engine.links(r.id).map(l=>keys[l[0]]))];return tg.length?'Nuoroda → '+tg.join(', '):'Nuoroda';}
 if(r.kind==='reference'||r.kind==='partialReference'){let ref=r.reasons.find(x=>x.type===r.kind);return (ref?keys[ref.from]+' → '+r.key:'')+(ref?.tags?.length?' · '+gt(ref.tags):'');}
 if(r.kind==='chain'){let chain=r.reasons.find(x=>x.type==='chain');return chain?'per '+keys[chain.via]+(chain.tags.length?' · '+gt(chain.tags):''):'';}
 if(r.features.length)return ft(r.features[0])+(r.features.length>1?' · +'+(r.features.length-1):'');
 return '';
}
// Presentation only. Dictionary paths and meanings are precomputed in Python.
const POS_COLOR={V:'verb','V.PTCP':'verb','V.MSDR':'verb',N:'noun',PROPN:'noun',ADJ:'adjective',ADV:'adverb',PRON:'pronoun',ADP:'other',CONJ:'other',INTJ:'other',PART:'other',NUM:'other',OTHER:'other'};
function grammarLabel(text,pos,full){const span=el('span','grammar-tag pos-'+(POS_COLOR[pos]||'other'),text);if(full)span.title=full;return span;}
function appendGrammar(parent,labels){for(const x of labels||[])parent.append(grammarLabel(formatLatinPreview(x),x.pos));}
function refGrammar(tags,node){
 if(!tags?.length)return null;
 const pos=tags.includes('participium')?'V.PTCP':tags.some(t=>['perfectum','praesens','infinitivus','imperativus','futurum','imperfectum','gerundium','gerundivum','supinum'].includes(t))?'V':node?.grammar?.[0]?.pos;
 return grammarLabel(gt(tags),pos);
}
function featureLabel(features){
 if(!features?.length)return null;
 const first=features[0],text=ft(first)+(features.length>1?' · +'+(features.length-1):'');
 return grammarLabel(text,first.split(';')[0],features.map(ft).join('\n'));
}
function scopedPreview(r){
 const reasons=r.reasons.filter(x=>x.type==='reference'||x.type==='chain'||x.type==='partialReference');
 // Only narrow to a numbered homograph if every incoming reference agrees.
 const nums=[...new Set(reasons.map(x=>x.sense||0))];
 const n=(r.kind==='reference'||r.kind==='chain'||r.kind==='partialReference')&&nums.length===1?nums[0]:0;
 return {row:(n&&data.scopedPreviews?.[r.id]?.[n])||data.previews?.[r.id],number:n};
}
function previewLine(parent,meaning,label=''){
 if(!meaning)return;
 const line=el('div','result-preview',label?label+': '+meaning:meaning);
 line.title=line.textContent;parent.append(line);
}
const STATUS={missing_target:'Nuorodos žodžio žodyne nėra',ambiguous_target:'Neaiški nuoroda',no_definition:'Trumpas vertimas nerastas',missing_scope:'Nerasta nurodyta reikšmė',cycle:'Ciklinė nuoroda',depth_limit:'Nuorodų grandinė per ilga'};
function renderPath(parent,nodes,steps,prefix=null){
 const row=el('div','result-path');
 if(prefix){
  row.append(el('span','path-word',prefix.word));
  if(prefix.features?.length)row.append(featureLabel(prefix.features));
  else if(prefix.tags?.length)row.append(refGrammar(prefix.tags,prefix));
  if(prefix.via){row.append(el('span','path-arrow','→'),el('span','path-word',prefix.via));if(prefix.viaTags?.length)row.append(refGrammar(prefix.viaTags));}
  row.append(el('span','path-arrow','→'));
 }
 for(let i=0;i<nodes.length;i++){
  if(i)row.append(el('span','path-arrow','→'));
  const n=nodes[i],step=steps[i];
  row.append(el('span','path-word',n.label));
  if(step?.tags?.length)row.append(refGrammar(step.tags,n));
  else appendGrammar(row,n.grammar);
 }
 parent.append(row);
}
function displayPrefix(r){
 if(r.kind==='morphology'){
  const ch=r.reasons.find(x=>x.type==='chain'&&norm(keys[x.via])!==norm(draft));
  if(ch&&!r.features.length){
   // A separately verified morphology result plus an explicit intermediate link.
   const via=ch.via,other=result.results.find(x=>x.id===via);
   return {word:draft,features:other?.features||[],via:keys[via],viaTags:ch.tags};
  }
  if(norm(draft)!==norm(r.key))return {word:draft,features:r.features};
 }
 if(r.kind==='reference'){
  const ref=r.reasons.find(x=>x.type==='reference');if(ref)return {word:keys[ref.from],tags:ref.tags};
 }
 if(r.kind==='chain'){
  const ch=r.reasons.find(x=>x.type==='chain');
  if(ch){const source=result.results.find(x=>x.id===ch.via);const ref=source?.reasons.find(x=>x.type==='reference');return ref?{word:keys[ref.from],tags:ref.tags,via:keys[ch.via],viaTags:ch.tags}:{word:keys[ch.via],tags:ch.tags};}
 }
 return null;
}
function renderResultPreview(parent,r){
 const {row,number}=scopedPreview(r);
 if(!row)return false;
 const prefix=displayPrefix(r);
 const node={key:r.key,label:number?number+'. '+r.key:r.key,grammar:row.grammar};
 // One target may be reached from multiple partially matched headwords.
 // Show each documented source path, without claiming an exact match for the query.
 if(r.kind==='partialReference'){
  for(const reason of r.reasons.filter(x=>x.type==='partialReference')){
   const target={...node,label:reason.sense?reason.sense+'. '+r.key:r.key,grammar:[]};
   renderPath(parent,[target],[],{word:keys[reason.from],tags:reason.tags});
  }
  previewLine(parent,row.own);
  for(const branch of row.branches){
   renderPath(parent,branch.path,branch.steps);
   previewLine(parent,branch.meaning);
   for(const x of branch.intermediate)previewLine(parent,x.meaning,x.label);
   if(branch.status!=='resolved')parent.append(el('div','result-status',STATUS[branch.status]||'Trumpas vertimas nerastas'));
  }
  return true;
 }
 if(row.own){
  if(prefix&&!row.branches.length)renderPath(parent,[node],[],prefix);
  else if(row.grammar.length||r.features.length){const g=el('div','result-grammar');if(r.features.length&&!row.branches.length)g.append(featureLabel(r.features));appendGrammar(g,row.grammar);parent.append(g);}
  previewLine(parent,row.own);
 }
 for(const branch of row.branches){
  renderPath(parent,branch.path,branch.steps,prefix);
  previewLine(parent,branch.meaning);
  for(const x of branch.intermediate)previewLine(parent,x.meaning,x.label);
  if(branch.status!=='resolved')parent.append(el('div','result-status',STATUS[branch.status]||'Trumpas vertimas nerastas'));
 }
 if(!row.own&&!row.branches.length){
  if(prefix)renderPath(parent,[node],[],prefix);
  else if(row.grammar.length){const g=el('div','result-grammar');appendGrammar(g,row.grammar);parent.append(g);}
 }
 return true;
}

function openAlphabet(prefix=''){
 capture();clearTimeout(searchTimer);$input.blur?.();
 push(mkState('',null,0,'results',0,0,60,prefix));renderState();
}
function openGrammar(tag='',prefix=''){
 capture();clearTimeout(searchTimer);$input.blur?.();
 push(mkState('',null,0,'results',0,0,60,prefix,tag));renderState();
}
function renderIndexToolbar(prefix,tag,info){
 const toolbar=el('div','alphabet-toolbar'),crumb=el('nav','alphabet-crumb');crumb.setAttribute('aria-label','Indekso kelias');
 const addSeparator=()=>crumb.append(el('span','alphabet-sep','›'));
 const here=label=>{const node=el('span','alphabet-current',label);node.setAttribute('aria-current','page');crumb.append(node);};
 const openLevel=part=>tag===null?openAlphabet(part):openGrammar(tag,part);
 crumb.append(button('Pradžia','alphabet-link',()=>{capture();push(mkState());renderState();}));addSeparator();
 if(tag!==null){
  const trail=[];
  if(dictionaryState==='ready'){let node=getSourceGrammar().node(tag);while(node&&node.key){trail.unshift(node);node=getSourceGrammar().node(node.parent);}}
  if(!trail.length&&!tag)here('Gramatinis indeksas');
  else{
   crumb.append(button('Gramatinis indeksas','alphabet-link',()=>openGrammar()));
   for(const [i,node] of trail.entries()){addSeparator();if(i===trail.length-1&&!prefix)here(node.label);else crumb.append(button(node.label,'alphabet-link',()=>openGrammar(node.key)));}
  }
 }else if(prefix)crumb.append(button('Indeksas','alphabet-link',()=>openAlphabet('')));
 else here('Indeksas');
 for(let i=1;i<=prefix.length;i++){
  const part=prefix.slice(0,i);addSeparator();
  if(i===prefix.length)here(part);else crumb.append(button(part,'alphabet-link',()=>openLevel(part)));
 }
 toolbar.append(crumb);
 if(prefix||tag){const up=button('↑ Aukštyn','smallbtn alphabet-up',()=>prefix?openLevel(prefix.slice(0,-1)):openGrammar(dictionaryState==='ready'?(getSourceGrammar().node(tag)?.parent||''):''));up.setAttribute('aria-label','Grįžti į aukštesnį indekso lygį');toolbar.append(up);}
 if(info)toolbar.append(el('div','alphabet-count',info.total.toLocaleString('lt-LT')+' įrašų'));
 $results.append(toolbar);
}
function renderIndexEntries(info,openLevel){
 // Keep the hierarchy available even before full articles finish downloading.
 if(info.entries.length){
  if(dictionaryState==='ready'){
   for(const id of info.entries){
    const article=el('article','index-entry article-body');article.dataset.entryId=String(id);article.setAttribute('aria-label',keys[id]);const bookmark=makeBookmark(keys[id]);bookmark.classList.add('saved-remove');article.classList.add('saved-entry');article.append(bookmark,safeArticle(id));$results.append(article);
   }
  }else if(dictionaryState==='error')$results.append(button('Bandyti dar kartą','more',loadDictionary));
  else $results.append(el('div','empty-copy','Įkeliami žodyno straipsniai…'));
 }
 if(info.groups.length){
  const grid=el('div','alphabet-grid');
  for(const group of info.groups){const b=button('','alphabet-group',()=>openLevel(group.prefix));b.dataset.prefix=group.prefix;b.setAttribute('aria-label',group.prefix+', '+group.count+' įrašų');b.append(el('span','alphabet-prefix',group.prefix),el('span','alphabet-count',String(group.count)));grid.append(b);}
  $results.append(grid);
 }
 $('resultCount').textContent=info.total+' įrašų';
}
function renderAlphabet(prefix){
 const info=getAlphabet().browse(prefix);
 renderIndexToolbar(prefix,null,info);renderIndexEntries(info,openAlphabet);
}
function renderGrammar(tag,prefix){
 if(dictionaryState!=='ready'){
  renderIndexToolbar(prefix,tag,null);
  if(dictionaryState==='error')$results.append(button('Bandyti dar kartą','more',loadDictionary));
  else $results.append(el('div','empty-copy','Įkeliami žodyno straipsniai…'));
  return;
 }
 const index=getSourceGrammar(),node=index.node(tag);
 if(node?.children){
  renderIndexToolbar('',tag,null);
  if(!tag)$results.append(el('div','grammar-intro','Gramatinės žymos iš originalių žodyno straipsnių.'));
  if(tag==='@group:nouns')$results.append(el('div','grammar-intro','Daiktavardžių grupės pagal originalių antraščių ir reikšmių gramatinę informaciją.'));
  for(const key of node.children){
   const item=index.node(key);
   const b=button('','result grammar-category',()=>openGrammar(key));b.dataset.grammarTag=key;
   const title=el('div','result-title'),labels=el('div','grammar-labels');
   labels.append(el('span','word',item.label),el('span','grammar-gloss',item.gloss));
   title.append(labels,el('span','alphabet-count',item.count.toLocaleString('lt-LT')));b.append(title);$results.append(b);
  }
  $('resultCount').textContent='';
 }else{
  const info=getGrammarAlphabet(tag).browse(prefix);renderIndexToolbar(prefix,tag,info);
  renderIndexEntries(info,part=>openGrammar(tag,part));
 }
}
function renderResults({keepScroll=false}={}){
 const old=$results.scrollTop;
 updateSearchControls();
 result=getSearch(draft);
 $results.replaceChildren();$('resultCount').textContent=draft?(result.total+' '+(result.total===1?'atitikmuo':'atitikmenų')):'';
 if(!draft.trim()){if(!$workspace.classList.contains('show-article')){if(nav.current.indexPrefix==='@saved')renderSavedList();else if(nav.current.grammarTag!==null)renderGrammar(nav.current.grammarTag,nav.current.indexPrefix);else if(nav.current.indexPrefix!==null)renderAlphabet(nav.current.indexPrefix);}if(keepScroll)$results.scrollTop=old;return;}
 if(!result.total){$results.append(el('div','empty-copy','Atitikmenų nerasta. Patikrinkite rašybą arba ieškokite trumpesnės žodžio dalies.'));return;}
 let group='';
 for(const r of result.results){
  if(group!==r.kind){group=r.kind;$results.append(el('div','group-label',GROUPS[group]));}
  const b=button('','result',()=>openEntry(r.id,{fromSearch:true}));b.dataset.entryId=String(r.id);b.dataset.kind=r.kind;
  if(nav.current.entryId===r.id){b.classList.add('selected');b.setAttribute('aria-current','true');}
  const title=el('div','result-title');title.append(el('span','word',r.key));
  b.append(title);
  const rendered=renderResultPreview(b,r);const meta=resultMeta(r);if(meta&&(!rendered||(r.kind==='morphology'&&!r.features.length&&!displayPrefix(r))))b.append(el('div','result-meta',meta));$results.append(b);
 }
 if(result.truncated)$results.append(button('Rodyti daugiau ('+(result.total-result.results.length)+')','more',()=>{resultLimit+=80;renderResults({keepScroll:true});if(nav.current.query===draft)nav.update({limit:resultLimit});}));
 if(keepScroll)$results.scrollTop=old;
}
function safeArticle(id){
 const doc=new DOMParser().parseFromString(engine.articles[id],'text/html');
 const frag=document.createDocumentFragment();
 function clone(n,parent){
  if(n.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(n.nodeValue));return;}
  if(n.nodeType!==Node.ELEMENT_NODE)return;
  const tag=n.tagName.toLowerCase();
  if(['script','style','iframe','object','img','svg','link','meta','audio','video'].includes(tag))return;
  let out;
  if(tag==='a'){
   const href=n.getAttribute('href')||'',title=n.getAttribute('title')||'';
   if(href.startsWith('bword://')||/^bword:\/\//i.test(href)){
    let target=href.slice(8);try{target=decodeURIComponent(target);}catch{}
    let targetId=engine.lookupRef(target);
    if(targetId!==null){out=document.createElement('a');out.href='#entry='+encodeURIComponent(keys[targetId]);out.dataset.target=String(targetId);const s=/^\s*(\d+)\.\s/.exec(n.textContent);if(s)out.dataset.sense=s[1];}
    else out=document.createElement('span');
   }else if(title){out=document.createElement('a');out.className='abbr';out.title=title;out.dataset.abbr=title;out.tabIndex=0;out.setAttribute('role','button');out.setAttribute('aria-label',n.textContent+' — '+title);}
   else out=document.createElement('span');
  }else if(['b','i','br','strong','em','acronym'].includes(tag)){out=document.createElement(tag==='acronym'?'abbr':tag);if(tag==='acronym'&&n.title)out.title=n.title;}
  else{for(const child of n.childNodes)clone(child,parent);return;}
  for(const child of n.childNodes)clone(child,out);parent.append(out);
 }
 for(const n of doc.body.childNodes)clone(n,frag);
 return frag;
}
function renderArticle(s){
 articleShown={...s};
 $article.replaceChildren();if(s.entryId===null){
  if(s.query.trim()||s.indexPrefix!==null){$article.append(el('div','empty-article','Pasirinkite žodį'));return;}
  const wrap=el('div','welcome'),inner=el('div','welcome-inner');
  const faculty=el('a','faculty-credit');faculty.href='https://www.flf.vu.lt/institutai/arksi/struktura/kfk/lotynu-lietuviu-kalbu-zodynas';faculty.target='_blank';faculty.rel='noopener noreferrer';faculty.title='Originalus žodynas';const logo=el('img','faculty-logo');logo.src='assets/flf-logo.svg';logo.alt='Vilniaus universitetas – Filologijos fakultetas';logo.width=900;logo.height=400;faculty.append(logo);
  inner.append(faculty,el('h1','','Lotynų–lietuvių kalbų žodynas'),el('div','welcome-author','Kazimieras Kuzavinis'),el('div','welcome-edition','2-asis leidimas · 2007 m.'));
  inner.append(button('Abėcėlinis indeksas','welcome-alphabet',()=>openAlphabet('')),button('Gramatinis indeksas','welcome-alphabet',()=>openGrammar()),renderWordLists(),el('p','','Atsisiuntus visus žodyno duomenis, galima naudotis ir be interneto, jei naršyklė juos išsaugo.'));
  const install=button('Įdiegti programėlę','welcome-install');install.setAttribute('aria-haspopup','dialog');inner.append(install);
  const source=el('div','welcome-source');
  const about=button('© Autorių teisės ir licencijos','welcome-about',()=>$('aboutDialog').showModal());about.setAttribute('aria-haspopup','dialog');
  const credit=el('div','student-credit');credit.append('Neoficiali VU studento programėlė · ',el('span','project-name','Kuzavinis'),' · ',el('span','welcome-version',APP_VERSION));
  source.append(credit,about);inner.append(source);
  wrap.append(inner);$article.append(wrap);return;
 }
 const id=s.entryId,k=keys[id], reading=el('div','reading');
 if(s.query.trim()){
  const crumb=el('nav','alphabet-crumb search-crumb');crumb.setAttribute('aria-label','Paieškos kelias');
  const current=el('span','alphabet-current',k);current.setAttribute('aria-current','page');
  const queryLink=button('','alphabet-link search-query-link',()=>showResults());queryLink.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>';queryLink.append(document.createTextNode('„'+s.query+'“'));queryLink.setAttribute('aria-label','Paieškos rezultatai: '+s.query);
  crumb.append(button('Pradžia','alphabet-link',()=>{capture();clearTimeout(searchTimer);push(mkState());renderState();}),el('span','alphabet-sep','›'),queryLink,el('span','alphabet-sep','›'),current);
  reading.append(crumb);
 }

 const tools=el('div','entry-tools');tools.append(makeBookmark(k));
 // Keep a visually hidden heading for accessible focus and article navigation.
 const h=el('h1','sr-only',k);h.tabIndex=-1;h.id='entryHeading';reading.append(h,tools);
 const links=engine.links(id),inlineTargets=new Set();
 if(dictionaryState==='ready'){
  const body=el('div','article-body primary-article');body.append(safeArticle(id));reading.append(body);
  // Expand reference-only articles in reading order, once per target.
  // Stop at substantive articles and prevent cycles.
  const visited=new Set([id]);
  function expandReferences(source){
   if(!engine.isAlias(source))return;
   const targets=new Map();
   for(const link of engine.links(source)){
    const target=link[0];
    if(visited.has(target)||typeof data.articles[target]!=='string')continue;
    if(!targets.has(target))targets.set(target,new Set());
    if(link[4])targets.get(target).add(link[4]);
   }
   for(const [target,senses] of targets){
    if(visited.has(target))continue;
    visited.add(target);
    const section=el('section','article-body inline-reference');
    section.dataset.referenceTarget=String(target);
    section.setAttribute('aria-label','Žodyno nuoroda: '+keys[target]);
    const bookmark=makeBookmark(keys[target]);bookmark.classList.add('inline-bookmark');section.append(bookmark,safeArticle(target));
    for(const b of section.querySelectorAll('b')){
     const match=/^\s*(\d+)\.\s*\p{L}/u.exec(b.textContent);
     if(match&&senses.has(Number(match[1])))b.classList.add('referenced-sense');
    }
    reading.append(section);inlineTargets.add(target);
    expandReferences(target);
   }
  }
  expandReferences(id);
 }else{
  const waiting=el('div','article-wait');waiting.setAttribute('role','status');
  if(dictionaryState==='loading'){waiting.append(el('span','data-spinner'),el('span','','Įkeliamas žodyno straipsnis…'));}
  else{waiting.append(el('span','','Žodyno straipsnių įkelti nepavyko.'),button('Bandyti dar kartą','smallbtn',loadDictionary));}
  reading.append(waiting);
 }
 const remainingLinks=links.filter(l=>!inlineTargets.has(l[0]));if(remainingLinks.length){
  const footer=el('section','ref-footer');footer.append(el('h3','','Susijusios žodyno nuorodos'));
  const seen=new Set();for(let l of remainingLinks){let sig=l[0]+':'+l[4];if(seen.has(sig))continue;seen.add(sig);const b=button(l[3]||keys[l[0]],'',()=>openEntry(l[0],{sense:l[4]}));b.title=l[2].length?gt(l[2]):'Žodyno nuoroda';footer.append(b);}reading.append(footer);
 }
 $article.append(reading);
}
function scrollToSense(s){
 if(!s.sense)return;
 const target=[...$article.querySelectorAll('.primary-article b')].find(x=>new RegExp('^\\s*'+s.sense+'\\.\\s*\\p{L}','u').test(x.textContent));
 if(target)$pane.scrollTop=target.getBoundingClientRect().top-$pane.getBoundingClientRect().top+$pane.scrollTop-20;
}
function renderState({focusEntry=false,scrollSense=false}={}){
 const s=nav.current;draft=s.query;$input.value=draft;resultLimit=s.limit||60;
 setView(s.panel==='article'&&s.entryId!==null);
 hideAbbr();renderResults();renderArticle(s);updateButtons();
 requestAnimationFrame(()=>{$results.scrollTop=s.listScroll||0;$pane.scrollTop=s.articleScroll||0;if(scrollSense)scrollToSense(s);if(focusEntry&&mobile())$('entryHeading')?.focus({preventScroll:true});});
}
function renderDraft(){
 setView(false);
 renderResults();
 // The selected article remains available on desktop during a new search.
 // Mobile's result view hides it instead of discarding it.
 if(draft.trim()&&nav.current.entryId!==null&&$('entryHeading'))return;
 renderArticle({...nav.current,entryId:null,query:draft});
}
function liveSearch(){
 if($workspace.classList.contains('show-article'))capture();
 draft=$input.value;resultLimit=60;
 setView(false);
 updateSearchControls();
 clearTimeout(searchTimer);
 // The empty state is immediate, including deletion with the mobile keyboard.
 if(!draft.trim()){
  capture();push(scopeState());renderState();return;
 }
 searchTimer=setTimeout(renderDraft,80);
}
$input.addEventListener('input',liveSearch);
$input.addEventListener('focus',()=>{
 if(mobile()&&$workspace.classList.contains('show-article')){
  capture();renderDraft();
 }
});
$('clear').addEventListener('click',()=>{
 clearTimeout(searchTimer);capture();push(scopeState());renderState();$input.focus();
});
$('searchForm').addEventListener('submit',e=>{
 e.preventDefault();clearTimeout(searchTimer);draft=$input.value;if(!draft.trim()&&nav.current.indexPrefix!==null)return;renderResults();
 if(result.results.length)openEntry(result.results[0].id,{fromSearch:true});
 else{commitSearch(draft);renderState();}
});
function backAction(){
 $input.blur?.();
 if(nav.canBack)direction(-1);
 else if($workspace.classList.contains('show-article'))showResults();
}
$('back').addEventListener('click',backAction);$('forward').addEventListener('click',()=>{$input.blur?.();direction(1);});
for(const surface of [$article,$results])surface.addEventListener('click',e=>{let link=e.target.closest('a[data-target]');if(link){e.preventDefault();openEntry(Number(link.dataset.target),{sense:Number(link.dataset.sense)||0});return;}let a=e.target.closest('a[data-abbr]');if(a){e.preventDefault();showAbbr(a);}});
for(const surface of [$article,$results])surface.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('a[data-abbr]')){e.preventDefault();showAbbr(e.target);}});
function showAbbr(a){const pop=$('abbrPop');pop.textContent=a.dataset.abbr;pop.classList.add('open');let r=a.getBoundingClientRect();pop.style.left=Math.max(8,Math.min(r.left,innerWidth-pop.offsetWidth-8))+'px';let y=r.bottom+8;if(y+pop.offsetHeight>innerHeight-8)y=Math.max(8,r.top-pop.offsetHeight-8);pop.style.top=y+'px';}
function hideAbbr(){$('abbrPop').classList.remove('open');}
document.addEventListener('click',e=>{if(!e.target.closest('[data-abbr]')&&!e.target.closest('#abbrPop'))hideAbbr();});
const dialog=$('historyDialog');function renderHistory(){let list=$('historyList');list.replaceChildren();if(!recent.length)list.append(el('p','','Istorija tuščia.'));for(let v of recent){let b=button(v.key,'history-row',()=>{dialog.close();draft=v.key;openEntry(idMap.get(v.key),{fromSearch:true,query:v.key});});b.append(el('span','',new Date(v.time).toLocaleDateString('lt-LT')));list.append(b);}$('clearHistory').disabled=!recent.length;}
$('historyBtn').addEventListener('click',()=>{renderHistory();dialog.showModal();});
$('historyClose').addEventListener('click',()=>dialog.close());$('clearHistory').addEventListener('click',()=>{recent=[];persist();renderHistory();if(!draft)renderResults();});
for(let d of [dialog])d.addEventListener('click',e=>{if(e.target===d){let r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$input.focus();$input.select();}else if(e.altKey&&e.key==='ArrowLeft'){e.preventDefault();backAction();}else if(e.altKey&&e.key==='ArrowRight'){e.preventDefault();direction(1);}else if(e.key==='Escape')hideAbbr();});
for(let sc of [$pane,$results])sc.addEventListener('scroll',()=>{hideAbbr();if(!scrollFrame)scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;if(!pendingNav)capture();});},{passive:true});
function refreshArticle(){
 if(articleShown?.entryId==null)return;
 const state={...articleShown};
 const scroll=$pane.scrollTop;
 renderArticle(state);
 if(dictionaryState==='ready')requestAnimationFrame(()=>{if(articleShown?.entryId===state.entryId){$pane.scrollTop=scroll;if(state.sense)scrollToSense(state);}});
}
function loadDictionary(){
 if(loadAttempt||dictionaryState==='ready')return loadAttempt;
 dictionaryState='loading';resources.status('dictionary');refreshArticle();if(nav.current.indexPrefix!==null)renderResults({keepScroll:true});
 loadAttempt=resources.loadDictionary().then(articles=>{
  // The engine retains the same array object, so fill it in place.
  for(let i=0;i<articles.length;i++)data.articles[i]=articles[i];
  dictionaryState='ready';resources.status('ready');refreshArticle();if(nav.current.indexPrefix!==null&&!draft.trim())renderResults({keepScroll:true});
 }).catch(error=>{console.warn('Dictionary loading failed:',error);dictionaryState='error';resources.status('dictionary-error',loadDictionary);refreshArticle();if(nav.current.indexPrefix!==null&&!draft.trim())renderResults({keepScroll:true});}).finally(()=>{loadAttempt=null;});
 return loadAttempt;
}
renderState();
if(boot.submit&&draft.trim()&&result.results.length)openEntry(result.results[0].id,{fromSearch:true});
loadDictionary();
return {loadDictionary};
}

// Versioned assets: the lightweight search index always completes first.
const DATA_ASSETS={"entryCount":34119,"index":{"path":"data/search-index-v1c3-d052c8369d41.json.gz","rawBytes":11737029,"rawSha":"37e6f3d87c7998016e13b00c5ddbaaea8870deed269aebfec903991f7dc8e625","compressedBytes":1829236,"compressedSha":"d052c8369d414a2562f2758c6310746e8b34e7bbb1d1f7845dc96c5c7f9d5b2a"},"dictionary":{"path":"data/dictionary-v1c3-8aa63da8a8ae.json.gz","rawBytes":14042254,"rawSha":"5a96ac1c4b4a50128e53cf294434947bf8234e2570eb1e8009a70f7c8c8c479f","compressedBytes":2287503,"compressedSha":"8aa63da8a8ae9b9d380fafa84719b676fb178ec17b720d666233018d4b6ce111"}};
const DATA_CACHE='kuzavinis-data-v1';
const sha256=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
async function readAsset(asset,validate){
 const url=new URL(asset.path,location.href).href;
 let cache=null;
 try{if('caches' in globalThis)cache=await caches.open(DATA_CACHE);}catch(error){console.warn('Data cache not available:',error);}
 async function decode(bytes){
  // Some servers transparently decode Content-Encoding: gzip. Accept raw JSON
  // only if its independently known size and hash match too.
  let raw=bytes;
  if(bytes.byteLength===asset.compressedBytes&&await sha256(bytes)===asset.compressedSha){
   if(typeof DecompressionStream!=='function')throw new Error('Naršyklė nepalaiko gzip išskleidimo.');
   raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  if(raw.byteLength!==asset.rawBytes||await sha256(raw)!==asset.rawSha)throw new Error('Žodyno duomenys pažeisti.');
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
  if(!validate(value))throw new Error('Nesutampa žodyno duomenų versijos.');
  return value;
 }
 if(cache){
  try{const response=await cache.match(url);if(response)return await decode(await response.arrayBuffer());}
  catch(error){console.warn('Invalid cached data; will download again:',error);try{await cache.delete(url);}catch{}}
 }
 const response=await fetch(url,{cache:'no-cache'});
 if(!response.ok)throw new Error('Nepavyko atsisiųsti žodyno duomenų ('+response.status+').');
 const bytes=await response.arrayBuffer(),value=await decode(bytes);
 if(cache)try{await cache.put(url,new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}));}catch(error){console.warn('Data cache write failed:',error);}
 return value;
}
function bootstrap(){
 const $=id=>document.getElementById(id),input=$('query'),form=$('searchForm'),clear=$('clear'),indicator=$('dataStatus'),announcement=$('loadAnnouncement'),workspace=$('workspace'),results=$('results');
 PwaInstall.init({triggerSelector:'.welcome-install'});
 const about=$('aboutDialog');
 $('bootAbout').addEventListener('click',()=>about.showModal());
 $('aboutClose').addEventListener('click',()=>about.close());
 about.addEventListener('click',e=>{if(e.target===about){const r=about.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)about.close();}});
 const boot={changed:false,query:'',submit:false};let booting=false,retry=null;
 const messages={index:'Įkeliamas paieškos indeksas',dictionary:'Atsiunčiami žodyno straipsniai',ready:'Žodynas paruoštas','index-error':'Nepavyko įkelti paieškos indekso. Bandyti dar kartą.','dictionary-error':'Nepavyko atsisiųsti straipsnių. Bandyti dar kartą.'};
 function status(state,tryAgain){
  retry=tryAgain||null;indicator.hidden=state==='ready';indicator.disabled=!retry;indicator.dataset.error=String(!!retry);indicator.dataset.stage=state;
  indicator.setAttribute('aria-label',messages[state]);indicator.title=messages[state];announcement.textContent=messages[state];
  indicator.replaceChildren();if(retry)indicator.textContent='!';else if(state!=='ready'){const spinner=document.createElement('span');spinner.className='data-spinner';spinner.setAttribute('aria-hidden','true');indicator.append(spinner);}
  if(state==='ready')$('keyHint').hidden=!!input.value;
 }
 indicator.addEventListener('click',()=>retry?.());
 function paintBoot(error=false){
  const query=input.value;clear.hidden=!query;workspace.classList.toggle('home',!query.trim());
  const note=$('bootNote');if(note)note.textContent=error?'Nepavyko įkelti paieškos indekso.':'Įkeliamas paieškos indeksas…';
  results.replaceChildren();if(query.trim()){
   const message=document.createElement('div');message.className='empty-copy';message.textContent=error?'Nepavyko įkelti paieškos indekso.':'Įkeliamas paieškos indeksas…';results.append(message);
   if(error){const b=document.createElement('button');b.type='button';b.className='more';b.textContent='Bandyti dar kartą';b.addEventListener('click',start);results.append(b);}
  }
 }
 const onInput=()=>{boot.changed=true;boot.query=input.value;boot.submit=false;paintBoot(indicator.dataset.stage==='index-error');};
 const onSubmit=e=>{e.preventDefault();boot.changed=true;boot.query=input.value;boot.submit=!!boot.query.trim();paintBoot(indicator.dataset.stage==='index-error');};
 const onClear=()=>{input.value='';onInput();input.focus();};
 const onShortcut=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();input.focus();input.select();}};
 input.addEventListener('input',onInput);form.addEventListener('submit',onSubmit);clear.addEventListener('click',onClear);document.addEventListener('keydown',onShortcut);
 try{input.value=new URLSearchParams(location.hash.slice(1)).get('q')||'';}catch{}
 paintBoot();
 async function start(){
  if(booting)return;booting=true;status('index');paintBoot();
  let data;
  try{data=await readAsset(DATA_ASSETS.index,x=>x.schemaVersion===2&&Array.isArray(x.keys)&&x.keys.length===DATA_ASSETS.entryCount&&Array.isArray(x.previews)&&x.previews.length===x.keys.length&&!!x.forms&&Array.isArray(x.features)&&!!x.refs&&Array.isArray(x.aliases));}
  catch(error){console.warn('Index loading failed:',error);booting=false;status('index-error',start);paintBoot(true);return;}
  input.removeEventListener('input',onInput);form.removeEventListener('submit',onSubmit);clear.removeEventListener('click',onClear);document.removeEventListener('keydown',onShortcut);
  $('historyBtn').disabled=false;data.articles=[];status('dictionary');
  startApp(data,{status,loadDictionary:()=>readAsset(DATA_ASSETS.dictionary,x=>Array.isArray(x)&&x.length===data.keys.length&&x.every(a=>typeof a==='string'))},boot);
 }
 start();
 // The service worker caches the application shell for offline reloads. Data
 // caching remains independent; a failure to register does not block search.
 if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('Offline shell unavailable:',error));
}
bootstrap();
