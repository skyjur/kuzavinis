import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createAlphabetIndex, alphabetKey} from '../src/features/indexes/alphabet.ts';

const manifest=JSON.parse(readFileSync(new URL('../src/asset-manifest.json',import.meta.url)));
const {keys}=JSON.parse(gunzipSync(readFileSync(new URL('../src/'+manifest.index.path,import.meta.url))));
test('original Latin initials, accents, numbers and J stay distinct',()=>{
 assert.equal(alphabetKey('2. āb'),'AB');
 assert.equal(alphabetKey('jūs'),'JUS');
});
test('all original entries represented once; every group count is exact',()=>{
 const index=createAlphabetIndex(keys),visited=new Set();
 const walk=prefix=>{
  const page=index.browse(prefix);
  const groupTotal=page.groups.reduce((n,x)=>n+x.count,0);
  if(prefix===''){
   assert.equal(page.entries.length,0);
   assert.equal(groupTotal,page.total);
  }else{
   assert.equal(page.entries.length,page.total);
   for(const id of page.entries){assert.ok(alphabetKey(keys[id]).startsWith(prefix));}
   const exact=page.entries.filter(id=>alphabetKey(keys[id])===prefix);
   if(page.total>10){
    assert.ok(page.groups.length>0);
    assert.equal(exact.length+groupTotal,page.total);
    for(const id of exact){assert.ok(!visited.has(id));visited.add(id);}
   }else{
    assert.equal(page.groups.length,0);
    for(const id of page.entries){assert.ok(!visited.has(id));visited.add(id);}
   }
  }
  for(const child of page.groups){assert.equal(index.browse(child.prefix).total,child.count);walk(child.prefix);}
 };
 walk('');assert.equal(visited.size,34119);
});
test('root hides entries; subpages show all matching entries and refine groups above 10',()=>{
 const index=createAlphabetIndex(keys);
 assert.equal(index.browse('').entries.length,0);
 assert.ok(index.browse('').groups.length>0);
 assert.equal(index.browse('A').total,3841);
 assert.equal(index.browse('A').entries.length,3841);
 assert.ok(index.browse('A').groups.length>0);
 assert.equal(index.browse('AB').total,243);
 assert.equal(index.browse('AB').entries.length,243);
 assert.ok(index.browse('AB').groups.length>0);
 assert.equal(index.browse('ABS').total,74);
 assert.equal(index.browse('ABS').entries.length,74);
 assert.ok(index.browse('ABS').groups.length>0);
 assert.ok(!index.browse('A').groups.some(x=>x.prefix==='AA'));
 const small=index.browse('ABSCI');
 assert.ok(small.total>0&&small.total<=10);
 assert.equal(small.groups.length,0);
 assert.equal(small.entries.length,small.total);
});
