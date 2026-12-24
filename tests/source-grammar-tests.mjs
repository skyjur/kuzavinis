import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {extractSourceGrammar,createSourceGrammarIndex} from '../src/features/indexes/source-grammar.ts';
import {createAlphabetIndex} from '../src/features/indexes/alphabet.ts';

const manifest=JSON.parse(readFileSync(new URL('../src/asset-manifest.json',import.meta.url)));
const articles=JSON.parse(gunzipSync(readFileSync(new URL('../src/'+manifest.dictionary.path,import.meta.url))));
const {keys,previews}=JSON.parse(gunzipSync(readFileSync(new URL('../src/'+manifest.index.path,import.meta.url))));
const index=createSourceGrammarIndex(articles,previews);
test('extract only original grammatical abbreviations, deduplicate within article',()=>{
 assert.deepEqual(extractSourceGrammar(`<a title='perfectum – būtasis atliktinis laikas'>perf.</a><A TITLE="perfectum – būtasis atliktinis laikas">perf.</A><a title='et ceteri – ir kiti'>etc.</a><a title='M. Tullius Cicero; I a.'>C</a><a href='bword://abdo'>abdo</a>`),['perfectum']);
 assert.deepEqual(extractSourceGrammar(articles[keys.indexOf('abditus')]),['participium','perfectum','adjectivum']);
});
test('all observed source labels are indexed with exact article membership',()=>{
 assert.equal(index.categories.length,56);
 assert.equal(index.ids('adjectivum').length,7753);
 assert.equal(index.ids('perfectum').length,2296);
 assert.equal(new Set(index.categories.flatMap(c=>index.ids(c.label))).size,32454);
 for(const {label,count} of index.categories){const ids=index.ids(label);assert.equal(ids.length,count);assert.equal(new Set(ids).size,count);assert.ok(ids.every(id=>extractSourceGrammar(articles[id]).includes(label)));}
 assert.equal(index.ids('nomen substantivum').length,0);
 assert.ok(index.ids('substantivum').length>0);
});
test('large category alphabet filters use only tagged articles, small categories list immediately',()=>{
 const ids=index.ids('perfectum'),browse=createAlphabetIndex(keys,undefined,ids,false);
 assert.equal(browse.browse('').total,ids.length);
 assert.equal(browse.browse('').entries.length,ids.length);
 assert.ok(browse.browse('').groups.length>0);
 const small=createAlphabetIndex(keys,undefined,index.ids('indicativus'),false).browse('');
 assert.equal(small.total,2);assert.equal(small.groups.length,0);assert.equal(small.entries.length,2);
});

test('group hierarchy preserves all original labels and source glosses',()=>{
 const groups=index.node('').children.map(index.node);
 const leaves=groups.flatMap(g=>g.children.map(index.node));
 assert.equal(groups.length,9);
 assert.deepEqual(leaves.filter(n=>!n.key.startsWith('@')).map(n=>n.key).sort(),index.categories.map(n=>n.label).sort());
 assert.equal(index.node('perfectum').gloss,'būtasis atliktinis laikas');
 assert.equal(index.node('superlativus').gloss,'aukščiausiasis laipsnis');
 assert.equal(index.node('perfectum').parent,'@group:tense');
 for(const g of groups)assert.equal(g.count,new Set(g.children.flatMap(index.ids)).size);
});
test('noun group includes source noun readings, not all mentions of grammatical gender',()=>{
 const n=index.node('@group:nouns');
 assert.deepEqual(n.children,['@noun:all','@noun:masculinum','@noun:femininum','@noun:neutrum']);
 assert.equal(index.ids('@noun:all').length,16295);
 const all=new Set(index.ids('@noun:all'));
 for(const g of ['masculinum','femininum','neutrum']){
  const ids=index.ids('@noun:'+g);
  assert.ok(ids.length>1000&&ids.length<index.ids(g).length);
  assert.ok(ids.every(id=>all.has(id)&&extractSourceGrammar(articles[id]).includes(g)));
 }
 assert.ok(index.ids('@noun:femininum').includes(keys.indexOf('puella')));
 assert.ok(index.ids('@noun:masculinum').includes(keys.indexOf('rex')));
 assert.ok(!all.has(keys.indexOf('abditus')));
 assert.ok(!all.has(keys.indexOf('amo')));
});
