/** Index original dictionary annotations, not UniMorph analyses. Exact tags
 * describe article-level occurrences; noun filters use source-derived previews
 * of headings and senses, confirmed against their original annotations.
 */
import type { ArticlePreview } from '../search/search.ts';

interface GrammarCategory {
  label: string;
  gloss: string | undefined;
  count: number;
}
export interface GrammarNode {
  key: string;
  label: string;
  gloss?: string;
  count?: number;
  parent?: string;
  children?: string[];
}

const excludedSourceGlosses=new Set(['et ceteri','scilicet']);
function sourceGrammarDetails(article: string){
 const labels=new Map<string, string>();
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
export function extractSourceGrammar(article: string){return [...sourceGrammarDetails(article).keys()];}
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
export function createSourceGrammarIndex(articles: string[],previews: ArticlePreview[]=[]){
 const byLabel=new Map<string, number[]>(),glosses=new Map<string, string>();
 const nouns=new Map<string, number[]>([['all',[]],['masculinum',[]],['femininum',[]],['neutrum',[]]]);
 const genders=[['masculinum','vyr. g.'],['femininum','mot. g.'],['neutrum','bev. g.']];
 for(let id=0;id<articles.length;id++){
  const tags=sourceGrammarDetails(articles[id]);
  for(const [label,gloss] of tags){
   const ids=byLabel.get(label);
   if(ids)ids.push(id);else byLabel.set(label,[id]);
   glosses.set(label,gloss);
  }
  const grammar=previews[id]?.grammar||[];
  if(grammar.some(g=>g.pos==='N'&&g.label==='daiktav.')&&
     (tags.has('substantivum')||genders.some(([tag])=>tags.has(tag)))){
   nouns.get('all')?.push(id);
   for(const [tag,abbr] of genders){
    if(tags.has(tag)&&grammar.some(g=>g.pos==='N'&&g.label===abbr))nouns.get(tag)?.push(id);
   }
  }
 }
 const categories=[...byLabel].sort(([a],[b])=>a.localeCompare(b,'en')).map(([label,ids])=>({label,gloss:glosses.get(label),count:ids.length}));
 const nodes=new Map<string, GrammarNode>(),members=new Map(byLabel);
 const root: GrammarNode & {children: string[]}={key:'',label:'Gramatinis indeksas',children:[]};nodes.set('',root);
 function addGroup(id: string,label: string,gloss: string,children: (GrammarCategory & { key: string })[]){
  if(!children.length)return;
  const key='@group:'+id,ids=[...new Set<number>(children.flatMap(child=>members.get(child.key)||[]))].sort((a,b)=>a-b);
  const group={key,label,gloss,count:ids.length,parent:'',children:children.map(child=>child.key)};
  nodes.set(key,group);members.set(key,ids);root.children.push(key);
  for(const child of children)nodes.set(child.key,{...child,parent:key});
 }
 const nounChildren=[...nouns].filter(([,ids])=>ids.length).map(([label,ids])=>{
  const key='@noun:'+label;members.set(key,ids);
  return {key,label:label==='all'?'Omnia':label,gloss:label==='all'?'visi daiktavardžiai':glosses.get(label),count:ids.length};
 });
 addGroup('nouns','Substantiva','daiktavardžiai',nounChildren);
 const assigned=new Set<string>();
 for(const [id,label,gloss,list] of sourceGrammarGroups){
  const wanted=list.split(' ').map(t=>t.replace(/_/g,' '));
  const children=id==='other'?categories.filter(c=>!assigned.has(c.label)):
     wanted.map(tag=>categories.find(c=>c.label===tag)).filter(c=>c!==undefined);
  for(const child of children)assigned.add(child.label);
  addGroup(id,label,gloss,children.map(c=>({...c,key:c.label})));
 }
 return {categories,node:(key: string)=>nodes.get(key),ids:(key: string)=>members.get(key)||[]};
}
