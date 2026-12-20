// Presentation only. Dictionary paths and meanings are precomputed in Python.
const POS_COLOR={V:'verb','V.PTCP':'verb','V.MSDR':'verb',N:'noun',PROPN:'noun',ADJ:'adjective',ADV:'adverb',PRON:'pronoun',ADP:'other',CONJ:'other',INTJ:'other',PART:'other',NUM:'other',OTHER:'other'};
const SHORT={N:'daiktav.',ADJ:'būdv.',PROPN:'tikr. vardas',V:'veiksmaž.','V.PTCP':'dalyv.','V.MSDR':'veiksm. daiktav.',NOM:'vard.',GEN:'kilm.',DAT:'naud.',ACC:'gal.',ABL:'abl.',VOC:'šauksm.',LOC:'viet.',SG:'vns.',PL:'dgs.',MASC:'vyr. g.',FEM:'mot. g.',NEUT:'bev. g.',PRS:'esam. l.',PST:'būt. l.',FUT:'būsim. l.',IND:'tiesiog.',SBJV:'tariam.',IMP:'liep.',ACT:'veik.',PASS:'neveik.',PRF:'atlikt.',IPFV:'neatlikt.',PFV:'atlikt.',NFIN:'neasmen.',PRON:'įvard.',ADV:'priev.',1:'1 asm.',2:'2 asm.',3:'3 asm.'};
const REF_SHORT={participium:'dalyv.',perfectum:'atlikt. l.',infinitivus:'bendratis',praesens:'esam. l.',accusativus:'gal.',ablativus:'abl.',dativus:'naud.',genetivus:'kilm.',comparativus:'aukšt. l.',superlativus:'aukšč. l.',imperativus:'liep. n.',futurum:'būsim. l.',imperfectum:'neatlikt. būt. l.',nominativus:'vard.',vocativus:'šauksm.',gerundium:'gerundijus',gerundivum:'reikiamybės dalyv.',supinum:'supinas',pluralis:'dgs.',singularis:'vns.',masculinum:'vyr. g.',femininum:'mot. g.',neutrum:'bev. g.',passivum:'neveik.'};
const featureShort=f=>f.split(';').map(x=>x.split('+').map(y=>SHORT[y]||y).join(' / ')).join(' · ');
function grammarLabel(text,pos,full){const span=el('span','grammar-tag pos-'+(POS_COLOR[pos]||'other'),text);if(full)span.title=full;return span;}
function appendGrammar(parent,labels){for(const x of labels||[])parent.append(grammarLabel(x.label,x.pos));}
function refGrammar(tags,node){
 if(!tags?.length)return null;
 const pos=tags.includes('participium')?'V.PTCP':tags.some(t=>['perfectum','praesens','infinitivus','imperativus','futurum','imperfectum','gerundium','gerundivum','supinum'].includes(t))?'V':node?.grammar?.[0]?.pos;
 return grammarLabel(tags.map(t=>REF_SHORT[t]||t).join(' · '),pos,gt(tags));
}
function featureLabel(features){
 if(!features?.length)return null;
 const first=features[0],text=featureShort(first)+(features.length>1?' · +'+(features.length-1):'');
 return grammarLabel(text,first.split(';')[0],features.map(ft).join('\n'));
}
function scopedPreview(r){
 const reasons=r.reasons.filter(x=>x.type==='reference'||x.type==='chain');
 // Only narrow to a numbered homograph if every incoming reference agrees.
 const nums=[...new Set(reasons.map(x=>x.sense||0))];
 const n=(r.kind==='reference'||r.kind==='chain')&&nums.length===1?nums[0]:0;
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
