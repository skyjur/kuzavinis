/** Extract grammatical labels from the original dictionary's annotated HTML.
 * Do not infer word classes or import UniMorph analyses. Each label is an
 * article-level occurrence, not necessarily a property of the headword.
 */
const excludedSourceGlosses=new Set(['et ceteri','scilicet']);
export function extractSourceGrammar(article){
 const labels=new Set();
 // The canonical dictionary uses quoted title attributes on <a> abbreviation
 // annotations, with a Latin term followed by a Lithuanian gloss.
 const titles=/<a\b[^>]*\btitle\s*=\s*(?:'([^']*)'|"([^"]*)")[^>]*>/gi;
 for(const match of article.matchAll(titles)){
  const title=match[1]??match[2];
  const split=title.indexOf(' – ');if(split<0)continue;
  const label=title.slice(0,split).trim();
  if(label&&!excludedSourceGlosses.has(label))labels.add(label);
 }
 return [...labels];
}
export function createSourceGrammarIndex(articles){
 const byLabel=new Map();
 for(let id=0;id<articles.length;id++){
  for(const label of extractSourceGrammar(articles[id])){
   if(!byLabel.has(label))byLabel.set(label,[]);
   byLabel.get(label).push(id);
  }
 }
 return {
  categories:[...byLabel].sort(([a],[b])=>a.localeCompare(b,'en')).map(([label,ids])=>({label,count:ids.length})),
  ids:label=>byLabel.get(label)||[]
 };
}
