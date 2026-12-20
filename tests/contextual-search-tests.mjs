import test from 'node:test';
import assert from 'node:assert/strict';
import {createSearch} from '../src/search.mjs';
test('scope retains morphological matches and filters before limit',()=>{
 const e=createSearch({keys:['fui','sum','summus'],forms:{fui:[[1,3]]},features:[],refs:{0:[[1,true,['perfectum'],'sum',0,'']]},aliases:[0],articles:[]});
 const r=e.search('fui',{allowedIds:new Set([1]),limit:1,compact:true});
 assert.equal(r.total,1);assert.equal(r.results[0].key,'sum');
 assert.equal(e.search('fui',{allowedIds:new Set()}).total,0);
});
