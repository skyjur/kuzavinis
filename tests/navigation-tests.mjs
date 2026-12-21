import test from 'node:test';
import assert from 'node:assert/strict';
import {Navigation} from '../src/features/navigation/navigation.ts';
const state=(query='',entryId=null,sense=0,panel='results')=>({query,entryId,sense,panel,listScroll:0,articleScroll:0});
test('initial empty history',()=>{let n=new Navigation(state());assert.equal(n.canBack,false);assert.equal(n.canForward,false);assert.equal(n.back(),null);});
test('query, article, link then back and forward',()=>{let n=new Navigation(state());n.push(state('fui'));n.push(state('fui',12,0,'article'));n.push(state('fui',99,0,'article'));assert.equal(n.back().entryId,12);assert.equal(n.back().query,'fui');assert.equal(n.current.entryId,null);assert.equal(n.forward().entryId,12);assert.equal(n.forward().entryId,99);assert.equal(n.forward(),null);});
test('new visit truncates forward branch',()=>{let n=new Navigation(state());n.push(state('amo',1));n.push(state('fui',2));n.back();n.push(state('rex',3));assert.equal(n.canForward,false);assert.equal(n.current.query,'rex');});
test('scroll position restored independently per article',()=>{let n=new Navigation(state('esse',1));n.update({listScroll:231,articleScroll:420});n.push(state('esse',2));n.update({articleScroll:60});assert.equal(n.back().articleScroll,420);assert.equal(n.current.listScroll,231);assert.equal(n.forward().articleScroll,60);});
test('same snapshot not duplicated',()=>{let n=new Navigation(state('amo',1));assert.equal(n.push(state('amo',1)),false);assert.equal(n.canBack,false);assert.equal(n.push(state('amo',1,2)),true);});
test('snapshot copies are isolated',()=>{let n=new Navigation(state('ami',1));let s=n.current;s.query='wrong';assert.equal(n.current.query,'ami');});
test('back/forward can jump to browser history index',()=>{let n=new Navigation(state());n.push(state('amo',1));n.push(state('fui',2));assert.equal(n.goTo(0).query,'');assert.equal(n.goTo(2).entryId,2);assert.equal(n.goTo(99),null);});

test('index levels and article selections are distinct history states',()=>{let n=new Navigation({...state(),indexPrefix:null});assert.ok(n.push({...state(),indexPrefix:''}));assert.ok(n.push({...state(),indexPrefix:'A'}));assert.ok(n.push({...state(),indexPrefix:'AB'}));n.update({listScroll:200});n.push({...state('',2,0,'article'),indexPrefix:'AB'});assert.equal(n.back().indexPrefix,'AB');assert.equal(n.current.listScroll,200);assert.equal(n.back().indexPrefix,'A');assert.equal(n.forward().indexPrefix,'AB');});

test('two homonyms in one article are distinct history states',()=>{const n=new Navigation({...state('liber',1,0,'article'),homonym:'1'});assert.ok(n.push({...state('liber',1,0,'article'),homonym:'2'}));assert.equal(n.back().homonym,'1');assert.equal(n.forward().homonym,'2');});
