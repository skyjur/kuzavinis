/** Browsable original headwords, independent of morphological search normalization. */
export function alphabetKey(word){
 return word.normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}]/gu,'').toUpperCase();
}
export function createAlphabetIndex(keys,limit=100){
 const sorted=keys.map((key,id)=>({id,letters:alphabetKey(key)})).sort((a,b)=>a.letters<b.letters?-1:a.letters>b.letters?1:a.id-b.id);
 function browse(prefix=''){
  const matches=sorted.filter(x=>x.letters.startsWith(prefix));
  const groups=new Map(),entries=[];
  const split=prefix===''||matches.length>limit;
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
