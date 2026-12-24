/** Browsable original headwords, independent of morphological search normalization. */
export function alphabetKey(word: string){
 return word.normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}]/gu,'').toUpperCase();
}
export const ALPHABET_GROUP_LIMIT = 10;
export const INDEX_PAGE_SIZE = 50;
export function createAlphabetIndex(keys: string[],limit=ALPHABET_GROUP_LIMIT,ids: number[] | null=null,splitRoot=true){
 const sorted=(ids??keys.map((_,id)=>id)).map(id=>({id,letters:alphabetKey(keys[id])})).sort((a,b)=>a.letters<b.letters?-1:a.letters>b.letters?1:a.id-b.id);
 function browse(prefix=''){
  const matches=sorted.filter(x=>x.letters.startsWith(prefix));
  const groups=new Map<string, number>();
  const showEntries=!(splitRoot&&prefix==='');
  const split=(splitRoot&&prefix==='')||matches.length>limit;
  const entries=showEntries?matches.map(x=>x.id):[];
  if(split){
   for(const entry of matches){
    const next=Array.from(entry.letters.slice(prefix.length))[0];
    if(next){
     const child=prefix+next;groups.set(child,(groups.get(child)||0)+1);
    }
   }
  }
  return {prefix,total:matches.length,groups:[...groups].map(([prefix,count])=>({prefix,count})),entries};
 }
 return {browse};
}
