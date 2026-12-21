import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createAlphabetIndex, alphabetKey} from '../src/features/indexes/alphabet.mjs';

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
  assert.equal(page.total,page.entries.length+page.groups.reduce((n,x)=>n+x.count,0));
  for(const id of page.entries){assert.ok(!visited.has(id));assert.ok(alphabetKey(keys[id]).startsWith(prefix));visited.add(id);}
  for(const child of page.groups){assert.equal(index.browse(child.prefix).total,child.count);walk(child.prefix);}
 };
 walk('');assert.equal(visited.size,34119);
});
test('large groups refine, short headwords stay visible, small groups list words',()=>{
 const index=createAlphabetIndex(keys);
 assert.equal(index.browse('A').total,3841);
 assert.equal(index.browse('AB').total,243);
 assert.equal(index.browse('AB').entries.length,2);
 assert.equal(index.browse('ABS').total,74);
 assert.equal(index.browse('ABS').groups.length,0);
 assert.equal(index.browse('ABS').entries.length,74);
 assert.ok(!index.browse('A').groups.some(x=>x.prefix==='AA'));
});
