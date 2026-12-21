/** Latin grammatical presentation; no changes to source annotations or search data. */
import type { GrammarLabel } from '../search/search.ts';

const LATIN_FEATURES: Partial<Record<string, string>>={
 N:'nomen substantivum',ADJ:'nomen adiectivum',PROPN:'nomen proprium',
 V:'verbum','V.PTCP':'participium','V.MSDR':'gerundium',ADV:'adverbium',PRON:'pronomen',
 ADP:'praepositio',CONJ:'coniunctio',INTJ:'interiectio',PART:'particula',NUM:'numerale',
 NOM:'nominativus',GEN:'genetivus',DAT:'dativus',ACC:'accusativus',ABL:'ablativus',VOC:'vocativus',LOC:'locativus',
 SG:'singularis',PL:'pluralis',MASC:'masculinum',FEM:'femininum',NEUT:'neutrum',
 PRS:'praesens',PST:'praeteritum',FUT:'futurum',IMPF:'imperfectum',PLUP:'plusquamperfectum',FUTP:'futurum exactum',
 GERUNDIVE:'gerundivum',SUPINE:'supinum',NONFIN:'forma non finita',POSITIVE:'positivus',COMPARATIVE:'comparativus',SUPERLATIVE:'superlativus',IND:'indicativus',SBJV:'coniunctivus',IMP:'imperativus',
 ACT:'activum',PASS:'passivum',PRF:'perfectum',PFV:'perfectum',IPFV:'imperfectum',NFIN:'infinitivus',
 '1':'persona prima','2':'persona secunda','3':'persona tertia'
};
// Labels stored in the canonical preview index are Lithuanian. Translate these
// at render time, retaining a distinction between POS, gender and verb subtype.
const LATIN_PREVIEW: Partial<Record<string, string>>={
 'daiktav.':'nomen substantivum','būdv.':'nomen adiectivum','vyr. g.':'masculinum',
 'mot. g.':'femininum','bev. g.':'neutrum','tranz. veiksmaž.':'verbum transitivum',
 'intranz. veiksmaž.':'verbum intransitivum','dep. veiksmaž.':'verbum deponens',
 'veiksmaž.':'verbum','dalyv.':'participium','reikiamybės dalyv.':'gerundivum',
 'bendratis':'infinitivus','priev.':'adverbium','priel.':'praepositio','jungt.':'coniunctio',
 'įvard.':'pronomen','jaust.':'interiectio','dalelytė':'particula','skaitv.':'numerale'
};
export function formatLatinFeature(feature: string){
 const parts=feature.split(';'),has=(x: string)=>parts.includes(x),skip=new Set<string>();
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
export const formatLatinReference=(tags?: string[] | null)=>(tags||[]).join(' · ');
export const formatLatinPreview=(record: GrammarLabel)=>LATIN_PREVIEW[record.label]||LATIN_FEATURES[record.pos]||record.label;


/** Omit lexical POS and unambiguous gender already displayed by the base.
 * Keep specific form types, inflection details and ambiguous readings intact.
 */
export function formatLatinMatchedFeature(feature: string, baseGrammar: readonly GrammarLabel[]) {
  const full = formatLatinFeature(feature);
  const pos = feature.split(';')[0];
  const generic = LATIN_FEATURES[pos];
  const [first, ...details] = full.split(' · ');
  const lexicalPos = [
    'N',
    'ADJ',
    'PROPN',
    'V',
    'ADV',
    'PRON',
    'ADP',
    'CONJ',
    'INTJ',
    'PART',
    'NUM',
  ];
  if (
    !lexicalPos.includes(pos) ||
    !generic ||
    first !== generic ||
    !baseGrammar.length ||
    !baseGrammar.every((label) => label.pos === pos)
  ) {
    return full;
  }
  const baseLabels = baseGrammar.map(formatLatinPreview);
  const baseCoversPos = baseLabels.some(
    (text) => text === generic || text.startsWith(generic + ' '),
  );
  if (!baseCoversPos) return full;
  const genders = [
    ...new Set(baseLabels.filter((text) => ['masculinum', 'femininum', 'neutrum'].includes(text))),
  ];
  // A single lexical gender is shared; alternatives or combined form genders
  // are meaningful distinctions and must remain visible.
  return details.filter((detail) => genders.length !== 1 || detail !== genders[0]).join(' · ');
}

/** Standard Latin abbreviations, grouped by grammatical category and display order. */
const COMPACT_CATEGORIES: readonly Record<string, string>[] = [
  {
    'nomen substantivum': 'subst.',
    'nomen adiectivum': 'adj.',
    'nomen proprium': 'nom. propr.',
    verbum: 'v.',
    'verbum transitivum': 'v. tr.',
    'verbum intransitivum': 'v. intr.',
    'verbum deponens': 'v. dep.',
    participium: 'part.',
    gerundium: 'ger.',
    gerundivum: 'gerundiv.',
    supinum: 'supin.',
    infinitivus: 'inf.',
    'forma non finita': 'non fin.',
    adverbium: 'adv.',
    pronomen: 'pron.',
    praepositio: 'praep.',
    coniunctio: 'coniunct.',
    interiectio: 'interj.',
    particula: 'partic.',
    numerale: 'num.',
  },
  { indicativus: 'ind.', coniunctivus: 'coni.', imperativus: 'imp.' },
  {
    praesens: 'praes.',
    imperfectum: 'imperf.',
    perfectum: 'perf.',
    plusquamperfectum: 'plusq.',
    futurum: 'fut.',
    'futurum exactum': 'fut. ex.',
    praeteritum: 'praet.',
  },
  { activum: 'act.', passivum: 'pass.' },
  {
    nominativus: 'nom.',
    genetivus: 'gen.',
    genitivus: 'gen.',
    dativus: 'dat.',
    accusativus: 'acc.',
    ablativus: 'abl.',
    vocativus: 'voc.',
    locativus: 'loc.',
  },
  { 'persona prima': '1', 'persona secunda': '2', 'persona tertia': '3' },
  { singularis: 'sg.', pluralis: 'pl.' },
  { masculinum: 'm.', femininum: 'f.', neutrum: 'n.' },
  { positivus: 'pos.', comparativus: 'comp.', superlativus: 'superl.' },
];

function compactCategory(label: string): number {
  return COMPACT_CATEGORIES.findIndex((category) =>
    Object.prototype.hasOwnProperty.call(category, label),
  );
}

function compactReading(label: string): string[] {
  return label
    .split(' · ')
    .filter(Boolean)
    .map((part) =>
      part
        .split(' / ')
        .map((term) => {
          const category = compactCategory(term);
          return category < 0 ? term : COMPACT_CATEGORIES[category][term];
        })
        .join('/'),
    );
}

export function formatCompactLatinLabel(label: string): string {
  return compactReading(label).join(' ');
}

/** Group only readings identical in every other category. This cannot create
 * unattested case/number/gender combinations, even with multiple ambiguous dimensions.
 */
export function formatCompactLatinReadings(readings: readonly string[]): string {
  const unique = [...new Set(readings.filter(Boolean))];
  let rows = unique.map((reading) => {
    const parts = reading.split(' · ');
    const slots = COMPACT_CATEGORIES.map(() => '');
    const other: string[] = [];
    for (const part of parts) {
      const categories = part.split(' / ').map(compactCategory);
      const category = categories[0];
      if (category >= 0 && categories.every((value) => value === category) && !slots[category]) {
        slots[category] = compactReading(part)[0];
      } else {
        other.push(formatCompactLatinLabel(part));
      }
    }
    return [...slots, other.join(' ')];
  });

  // Prefer grouping cases first, then other dimensions. Empty slots are not
  // alternatives: a missing feature must not be conflated with a specified one.
  const order = [4, 7, 5, 6, 1, 2, 3, 8];
  for (const dimension of order) {
    const groups = new Map<string, string[]>();
    for (const row of rows) {
      const key = JSON.stringify(
        row.map((part, index) => (index === dimension && part ? '*' : part)),
      );
      const previous = groups.get(key);
      if (previous && row[dimension]) {
        previous[dimension] = [
          ...new Set((previous[dimension] + '/' + row[dimension]).split('/')),
        ].join('/');
      } else if (!previous) {
        groups.set(key, [...row]);
      }
    }
    rows = [...groups.values()];
  }
  return [...new Set(rows.map((row) => row.filter(Boolean).join(' ')))].join('; ');
}
