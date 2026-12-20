const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync(require('node:path').join(__dirname,'../docs/sw.js'),'utf8');
const handlers={},storage=new Map();let offline=false,failPut=false,network=0,html='initial shell',claimed=false,skipped=false;
const newCache=()=>{const m=new Map();return {add:async r=>{m.set(r.url,await fetch(r))},match:async k=>m.get(k)?.clone(),put:async(k,v)=>{if(failPut)throw Error('quota');m.set(k,v.clone())}}};
const caches={open:async k=>{if(!storage.has(k))storage.set(k,newCache());return storage.get(k)},keys:async()=>[...storage.keys()],delete:async k=>storage.delete(k)};
const fetch=async()=>{network++;if(offline)throw Error('offline');return new Response(html)};
const self={location:{href:'https://example.test/kuzavinis/sw.js'},addEventListener:(k,fn)=>handlers[k]=fn,skipWaiting:async()=>{skipped=true},clients:{claim:async()=>{claimed=true}}};
vm.runInNewContext(script,{self,caches,fetch,URL,Request,Response});
async function lifecycle(k){let job;handlers[k]({waitUntil:p=>job=p});await job;}
async function navigate(url,mode='navigate'){let job;handlers.fetch({request:{mode,method:'GET',url},respondWith:p=>job=p});return job?await job:undefined;}
(async()=>{await caches.open('kuzavinis-data-v1');await caches.open('kuzavinis-shell-old');await lifecycle('install');await lifecycle('activate');assert.ok(skipped&&claimed);assert.ok(storage.has('kuzavinis-data-v1'));assert.ok(!storage.has('kuzavinis-shell-old'));html='updated shell';assert.equal(await (await navigate('https://example.test/kuzavinis/')).text(),'updated shell');offline=true;assert.equal(await (await navigate('https://example.test/kuzavinis/index.html')).text(),'updated shell');assert.equal(await navigate('https://example.test/kuzavinis/data/dictionary.json.gz','cors'),undefined);offline=false;failPut=true;html='online shell despite quota';assert.equal(await(await navigate('https://example.test/kuzavinis/')).text(),html);console.log('PASS service worker install, activation, online update, offline shell and quota fallback (simulated)');})().catch(e=>{console.error(e);process.exit(1)});
