import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {extractSourceGrammar,createSourceGrammarIndex} from '../src/source-grammar.mjs';
import {createAlphabetIndex} from '../src/alphabet.mjs';

const manifest=JSON.parse(readFileSync(new URL('../src/asset-manifest.json',import.meta.url)));
const articles=JSON.parse(gunzipSync(readFileSync(new URL('../src/'+manifest.dictionary.path,import.meta.url))));
const {keys}=JSON.parse(gunzipSync(readFileSync(new URL('../src/'+manifest.index.path,import.meta.url))));
const index=createSourceGrammarIndex(articles);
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
 const ids=index.ids('perfectum'),browse=createAlphabetIndex(keys,100,ids,false);
 assert.equal(browse.browse('').total,ids.length);
 assert.ok(browse.browse('').groups.length>0);
 const small=createAlphabetIndex(keys,100,index.ids('indicativus'),false).browse('');
 assert.equal(small.total,2);assert.equal(small.groups.length,0);assert.equal(small.entries.length,2);
});
