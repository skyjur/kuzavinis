/** Test the actual v1c3 generated HTML script with a DOM harness and real gzip / crypto. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const web=path.resolve(__dirname,'../docs');const full=fs.readFileSync(path.join(web,'index.html'),'utf8');const code=full.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const assets=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../src/asset-manifest.json'),'utf8'));const original=path.resolve(__dirname,'../app_v1c2/runtime-data.json');const source=fs.existsSync(original)?JSON.parse(fs.readFileSync(original,'utf8')):null;
class N{
 constructor(tag='',value=''){this.tagName=tag.toUpperCase();this.nodeType=tag?1:3;this.nodeValue=value;this.children=[];this.parent=null;this.attrs={};this.dataset={};this.style={setProperty(k,v){this[k]=String(v)},removeProperty(k){delete this[k]}};this.listeners={};this.className='';this.scrollTop=0;this.hidden=false;this.disabled=false;this.value='';this.offsetWidth=120;this.offsetHeight=50;this.classList={add:(...c)=>{this.className=[...new Set([...this.className.split(' ').filter(Boolean),...c])].join(' ')},remove:(...c)=>{this.className=this.className.split(' ').filter(x=>!c.includes(x)).join(' ')},contains:c=>this.className.split(' ').includes(c),toggle:(c,v)=>{if(v===undefined)v=!this.classList.contains(c);v?this.classList.add(c):this.classList.remove(c);return v}};}
 get childNodes(){return this.children;}get textContent(){return this.nodeType===3?this.nodeValue:this.children.map(x=>x.textContent).join('');}
 set textContent(x){this.children=[];if(this.nodeType===3)this.nodeValue=String(x);else this.append(new N('',String(x)));}
 set innerHTML(x){this.textContent=x;}
 append(...nodes){for(let n of nodes){if(typeof n==='string')n=new N('',n);if(n.tagName==='#FRAGMENT'){this.append(...n.children);continue;}if(n.parent)n.parent.children=n.parent.children.filter(x=>x!==n);n.parent=this;this.children.push(n);}}
 replaceChildren(...n){for(const x of this.children)x.parent=null;this.children=[];this.append(...n);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
 setAttribute(k,v){this.attrs[k]=String(v);if(k==='id')this.id=v;}
 getAttribute(k){return this.attrs[k]??null;}
 addEventListener(e,fn){(this.listeners[e]??=[]).push(fn);}
 removeEventListener(e,fn){this.listeners[e]=(this.listeners[e]||[]).filter(f=>f!==fn);}
 dispatch(e){e.target??=this;e.preventDefault??=()=>{};for(let fn of [...(this.listeners[e.type]||[])])fn(e);if(this.parent)this.parent.dispatch(e);}
 click(){if(!this.disabled)this.dispatch({type:'click',target:this});}
 focus(){this.dispatch({type:'focus',target:this});}select(){}
 showModal(){this.open=true;}close(){this.open=false;}
 getBoundingClientRect(){return {top:0,bottom:50,left:0,right:120};}
 matches(s){if(s.startsWith('.'))return this.classList.contains(s.slice(1));if(s.startsWith('#'))return this.id===s.slice(1);const match=s.match(/^(\w+)?\[data-([\w-]+)\]$/);if(match)return (!match[1]||this.tagName.toLowerCase()===match[1])&&this.dataset[match[2]]!==undefined;return this.tagName.toLowerCase()===s;}
 closest(s){for(let n=this;n;n=n.parent)if(n.matches(s))return n;return null;}
 querySelectorAll(s){let [a,b]=s.split(' ');let out=[];for(let n of this.children){if(!b?n.matches(a):n.matches(b)&&n.parent?.closest(a))out.push(n);out.push(...n.querySelectorAll(s));}return out;}
}
class DOMParser {
 parseFromString(raw){
  const body=new N('body'),stack=[body];
  for(let m of raw.matchAll(/<([^>]+)>|([^<]+)/g)){
   if(m[2]!==undefined){stack.at(-1).append(new N('',m[2].replace(/&nbsp;/g,' ').replace(/&amp;/g,'&')));continue;}
   const t=m[1].trim();if(t[0]==='/'){const tag=t.slice(1).toUpperCase();const i=stack.findLastIndex(x=>x.tagName===tag);if(i>0)stack.splice(i);continue;}
   const tag=t.match(/^\w+/)?.[0];if(!tag)continue;const n=new N(tag);
   for(let a of t.matchAll(/(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))n.setAttribute(a[1].toLowerCase(),a[2]??a[3]);
   stack.at(-1).append(n);if(tag.toLowerCase()!=='br'&&!t.endsWith('/'))stack.push(n);
  }
  return {body};
 }
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function gate(){let release;const promise=new Promise(r=>release=r);return {promise,release};}
const wait=async(test,label,timeout=6000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(test())return;await sleep(20);}throw Error('Timed out: '+label);};
function makeCache(){const store=new Map();let writes=0,reads=0;return {store,get writes(){return writes},get reads(){return reads},api:{open:async()=>({match:async k=>{reads++;return store.get(k)?.clone()},put:async(k,v)=>{writes++;store.set(k,v.clone())},delete:async k=>store.delete(k)})}};}
function harness({mobile=false,deepLink='',cache=makeCache(),indexGate=null,dictGate=null,failIndex=0,failDict=0,offline=false}={}){
 const body=new N('body'),root=new N('html');root.append(body);const ids={};
 for(let m of full.slice(0,full.indexOf('<script>')).matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)){const x=new N(m[1]);x.id=m[2];body.append(x);ids[x.id]=x;}
 const doc={body,createElement:t=>new N(t),createTextNode:t=>new N('',t),createDocumentFragment:()=>new N('#fragment'),getElementById:id=>root.querySelectorAll('#'+id)[0]||null,addEventListener:(e,fn)=>root.addEventListener(e,fn),removeEventListener:(e,fn)=>root.removeEventListener(e,fn),execCommand:()=>true};
 const winListeners={},loc={hash:deepLink,href:'https://example.test/kuzavinis/'+deepLink,protocol:'https:'},hist={states:[null],i:0,replaceState(s,_,h){this.states[this.i]=s;loc.hash=h;},pushState(s,_,h){this.states.splice(this.i+1);this.states.push(s);this.i++;loc.hash=h;},go(d){this.i+=d;setTimeout(()=>{for(let fn of winListeners.popstate||[])fn({state:this.states[this.i]});},0)}};
 const requests=[],warnings=[],ls=new Map();
 const fetch=async url=>{requests.push(url);const isIndex=url.includes('search-index');if(offline)throw Error('Offline');if(isIndex){if(indexGate)await indexGate.promise;if(failIndex-- >0)return new Response('missing',{status:503});}else{if(dictGate)await dictGate.promise;if(failDict-- >0)return new Response('missing',{status:503});}return new Response(fs.readFileSync(path.join(web,'data',new URL(url).pathname.split('/').pop())));};
 const ctx={document:doc,window:{addEventListener:(k,fn)=>(winListeners[k]??=[]).push(fn)},Node:{TEXT_NODE:3,ELEMENT_NODE:1},DOMParser,history:hist,location:loc,matchMedia:()=>({matches:mobile}),localStorage:{getItem:k=>ls.get(k)||null,setItem:(k,v)=>ls.set(k,v),removeItem:k=>ls.delete(k)},navigator:{clipboard:{writeText:async()=>{}}},innerWidth:mobile?390:1440,innerHeight:900,URLSearchParams,URL,console:{warn:(...x)=>warnings.push(x),error:console.error},setTimeout,clearTimeout,requestAnimationFrame:fn=>setTimeout(fn,0),fetch,caches:cache.api,crypto,Response,Blob,TextDecoder,Uint8Array,DecompressionStream};
 vm.runInNewContext(code,ctx,{filename:'v1c3 hosted bundle'});
 const type=q=>{ids.query.value=q;ids.query.dispatch({type:'input'});};
 const row=k=>ids.results.querySelectorAll('.result').find(x=>x.querySelectorAll('.word')[0]?.textContent===k);
 const heading=()=>doc.getElementById('entryHeading')?.textContent;
 const stage=()=>ids.dataStatus.dataset.stage;
 return {ids,doc,requests,warnings,cache,type,row,heading,stage};
}
(async()=>{
 let cache=makeCache();
 for(const mobile of [false,true]){
  const ig=gate(),dg=gate(),c=makeCache();const h=harness({mobile,indexGate:ig,dictGate:dg,cache:c});const {ids}=h;
  ids.bootAbout.click();assert.equal(ids.aboutDialog.open,true);ids.aboutClose.click();assert.equal(ids.aboutDialog.open,false);
  h.type('abditum');assert.equal(h.stage(),'index');assert.equal(ids.clear.hidden,false);assert.equal(ids.query.value,'abditum');await wait(()=>h.requests.length===1,"index request");assert.match(h.requests[0],/search-index/);
  ig.release();await wait(()=>h.stage()==='dictionary'&&h.row('abditus'),'index results before articles');await wait(()=>h.requests.length===2,'second request');
  assert.match(h.requests[1],/dictionary/);assert.match(h.row('abditus').textContent,/nuošalus.*pašalinti/);assert.match(h.row('abditus').textContent,/participium.*perfectum/);assert.doesNotMatch(h.row('abditus').querySelectorAll('.result-path')[0].textContent,/atlikt|dalyv\./);assert.match(h.row('abditus').querySelectorAll('.result-path')[0].textContent,/abditum.*abditus.*abdo/);assert.equal(ids.dataStatus.hidden,false);
  h.row('abditus').click();assert.equal(h.heading(),'abditus');assert.match(ids.article.textContent,/Įkeliamas žodyno straipsnis/);assert.equal(ids.article.querySelectorAll('.article-body').length,0);
  // Navigation while loading must not render a stale article on completion.
  const ref=ids.article.querySelectorAll('.ref-footer')[0].querySelectorAll('button').find(x=>x.textContent.includes('abdo'));assert.ok(ref);ref.click();assert.equal(h.heading(),'abdo');
  dg.release();await wait(()=>h.stage()==='ready','dictionary ready');assert.equal(h.heading(),'abdo');assert.equal(ids.article.querySelectorAll('.article-body').length,1);assert.equal(ids.article.querySelectorAll('.analysis-info').length,0);assert.equal(ids.article.querySelectorAll('.entry-title').length,0);assert.equal(h.doc.getElementById('entryHeading').className,'sr-only');assert.equal(ids.article.querySelectorAll('.copy-word').length,1);assert.equal(ids.dataStatus.hidden,true);assert.equal(c.writes,2);
  ids.back.click();await wait(()=>h.heading()==='abditus','back while previously loading');assert.match(ids.article.textContent,/nuošalus/);ids.forward.click();await wait(()=>h.heading()==='abdo','forward');
  h.type('sum');await wait(()=>h.row('sum'),'sum result');h.row('sum').click();assert.equal(ids.article.querySelectorAll('.article-body')[0].querySelectorAll('b')[0].textContent,'sum, esse, fuī');assert.equal(ids.article.querySelectorAll('.analysis-info').length,0);h.type('fui');await wait(()=>h.row('assum')?.dataset.kind==='partialReference','partial reference target');const partial=h.row('assum');assert.equal(partial.dataset.kind,'partialReference');assert.match(partial.textContent,/affui.*perfectum.*assum/);assert.match(partial.textContent,/Nuoroda/);assert.match(h.row('obsum').textContent,/obfui.*obsum.*offui.*obsum/);partial.click();assert.equal(h.heading(),'assum');assert.match(ids.article.querySelectorAll('.article-body')[0].textContent,/assum, adesse, affuī/);h.type('fui');await wait(()=>h.row('fui'),'alias result');h.row('fui').click();
  assert.equal(h.heading(),'fui');assert.equal(ids.article.querySelectorAll('.primary-article')[0].querySelectorAll('b')[0].textContent,'fuī');
  const inline=ids.article.querySelectorAll('.inline-reference');assert.equal(inline.length,1);assert.equal(inline[0].querySelectorAll('b')[0].textContent,'sum, esse, fuī');assert.equal(ids.article.querySelectorAll('.ref-footer').length,0);
  assert.ok(ids.article.querySelectorAll('.primary-article')[0].querySelectorAll('a').some(a=>a.dataset.target===inline[0].dataset.referenceTarget));
  h.type('amavi');await wait(()=>h.row('amo'),'morphology after loading');assert.equal(ids.query.value,'amavi');
  assert.equal(h.row('amo').querySelectorAll('.source-pill').length,0);
  h.type('puellārum');await wait(()=>h.row('puella')?.dataset.kind==='morphology','UniMorph form');
  assert.equal(h.row('puella').querySelectorAll('.source-pill').length,0);assert.match(h.row('puella').textContent,/genetivus.*pluralis/);
  h.type('amvai');await wait(()=>h.row('amo')?.dataset.kind==='fuzzy','fuzzy form');assert.match(ids.results.textContent,/Panašios formos/);assert.match(h.row('amo').textContent,/amavi/);assert.doesNotMatch(h.row('amo').textContent,/Galbūt|UniMorph|Kuzavinis/);
  h.type('puellra');await wait(()=>h.row('puella')?.dataset.kind==='fuzzy','fuzzy headword');assert.doesNotMatch(h.row('puella').querySelectorAll('.result-meta').map(x=>x.textContent).join(' '),/Galbūt|„puella“/);

  ids.clear.click();assert.equal(ids.workspace.classList.contains('home'),true);assert.equal(ids.clear.hidden,true);
  const home=ids.article.querySelectorAll('.welcome-inner')[0];assert.match(home.querySelectorAll('.welcome-version')[0].textContent,/^v1c\d+$/);assert.equal(home.querySelectorAll('h1')[0].textContent,'Lotynų–lietuvių kalbų žodynas');assert.match(home.textContent,/Kazimieras Kuzavinis.*2-asis leidimas · 2007 m\./);assert.doesNotMatch(home.textContent,/34 119 originalių straipsnių|Ieškokite lotyniškų žodžių|gramatinių formų/);assert.match(home.textContent,/be interneto/);assert.doesNotMatch(home.textContent,/Biografija|1927–2006|Lietuvių kalbininkas/);assert.equal(home.querySelectorAll('.welcome-install').length,1);assert.match(home.querySelectorAll('.faculty-credit')[0].href,/lotynu-lietuviu-kalbu-zodynas/);
  const licenseButton=ids.article.querySelectorAll('.welcome-about')[0];assert.match(licenseButton.textContent,/Autorių teisės ir licencijos/);licenseButton.click();assert.equal(ids.aboutDialog.open,true);ids.aboutClose.click();assert.equal(ids.aboutDialog.open,false);
  home.querySelectorAll('.welcome-alphabet')[0].click();assert.equal(ids.workspace.classList.contains('home'),false);
  const alphabetGroup=p=>ids.results.querySelectorAll('.alphabet-group').find(x=>x.dataset.prefix===p);
  alphabetGroup('A').click();assert.ok(alphabetGroup('AB'));assert.match(ids.results.textContent,/3841|3.841|3 841/);
  alphabetGroup('AB').click();assert.ok(alphabetGroup('ABS'));assert.equal(ids.results.querySelectorAll('.index-entry').length,2);
  alphabetGroup('ABS').click();assert.ok(ids.workspace.classList.contains('index-book'));const words=ids.results.querySelectorAll('.index-entry');assert.equal(words.length,74);assert.equal(ids.results.querySelectorAll('.index-more').length,0);assert.ok(words[0].querySelectorAll('b').length);assert.ok(words[0].textContent.length>3);const bookRef=words.flatMap(w=>w.querySelectorAll('a')).find(x=>x.dataset.target!==undefined&&x.textContent==='abscindo');assert.ok(bookRef);ids.results.scrollTop=180;bookRef.click();assert.equal(h.heading(),'abscindo');
  ids.back.click();await wait(()=>ids.results.querySelectorAll('.index-entry').length===74&&!ids.workspace.classList.contains('show-article'),'index return');await wait(()=>ids.results.scrollTop===180,'index scroll restoration');
  ids.results.querySelectorAll('.alphabet-up')[0].click();assert.ok(alphabetGroup('ABS'));
  ids.results.querySelectorAll('.alphabet-link').find(x=>x.textContent==='A').click();assert.ok(alphabetGroup('AB'));
  ids.results.querySelectorAll('.alphabet-link').find(x=>x.textContent==='Indeksas').click();assert.ok(alphabetGroup('A'));
  h.type('amo');await wait(()=>h.row('amo'),'search from index');h.row('amo').click();assert.equal(h.heading(),'amo');ids.back.click();await wait(()=>h.row('amo')&&!ids.workspace.classList.contains('show-article'),'search return');ids.back.click();await wait(()=>alphabetGroup('A'),'return to index after search');
  ids.results.querySelectorAll('.alphabet-link').find(x=>x.textContent==='Pradžia').click();ids.article.querySelectorAll('.welcome-alphabet').find(x=>x.textContent==='Gramatinis indeksas').click();
  const grammarCategory=label=>ids.results.querySelectorAll('.grammar-category').find(x=>x.dataset.grammarTag===label);
  assert.equal(ids.results.querySelectorAll('.grammar-category').length,9);assert.match(grammarCategory('@group:nouns').textContent,/daiktavardžiai/);grammarCategory('@group:nouns').click();assert.equal(ids.results.querySelectorAll('.grammar-category').length,4);assert.match(grammarCategory('@noun:femininum').textContent,/moteriškoji giminė/);grammarCategory('@noun:femininum').click();assert.ok(alphabetGroup('A'));ids.results.querySelectorAll('.alphabet-up')[0].click();assert.ok(grammarCategory('@noun:all'));ids.results.querySelectorAll('.alphabet-up')[0].click();grammarCategory('@group:tense').click();assert.match(grammarCategory('perfectum').textContent,/būtasis atliktinis laikas/);grammarCategory('perfectum').click();assert.ok(alphabetGroup('A'));alphabetGroup('A').click();assert.ok(alphabetGroup('AB'));ids.results.querySelectorAll('.alphabet-up')[0].click();assert.ok(alphabetGroup('A'));ids.results.querySelectorAll('.alphabet-up')[0].click();assert.ok(grammarCategory('indicativus'));grammarCategory('indicativus').click();const grammarWords=ids.results.querySelectorAll('.index-entry');assert.equal(grammarWords.length,2);assert.ok(grammarWords.every(w=>w.querySelectorAll('b').length&&w.textContent.length>5));const label=grammarWords.flatMap(w=>w.querySelectorAll('a')).find(a=>a.dataset.abbr?.includes('indicativus'));assert.ok(label);label.click();assert.match(ids.abbrPop.textContent,/indicativus/);ids.results.querySelectorAll('.alphabet-up')[0].click();assert.ok(grammarCategory('indicativus'));
  console.log('PASS',mobile?'mobile':'desktop','alphabet and source grammar indexes, breadcrumbs, parent, article return and search');cache=c;
 }
 const cached=harness({cache,offline:true,deepLink:'#entry=amo'});await wait(()=>cached.stage()==='ready','cache offline visit');assert.deepEqual(cached.requests,[]);assert.equal(cached.heading(),'amo');assert.match(cached.ids.article.textContent,/myl/);console.log('PASS offline second visit, no asset requests, direct entry');
 const alphabetOffline=harness({cache,offline:true,deepLink:'#index=ABS'});await wait(()=>alphabetOffline.stage()==='ready','offline index');assert.deepEqual(alphabetOffline.requests,[]);assert.equal(alphabetOffline.ids.results.querySelectorAll('.index-entry').length,74);alphabetOffline.ids.results.querySelectorAll('.alphabet-up')[0].click();assert.ok(alphabetOffline.ids.results.querySelectorAll('.alphabet-group').some(x=>x.dataset.prefix==='ABS'));console.log('PASS offline alphabetical index');
 const grammarOffline=harness({cache,offline:true,deepLink:'#grammar=accusativus&index='});await wait(()=>grammarOffline.stage()==='ready','offline grammar index');assert.deepEqual(grammarOffline.requests,[]);assert.equal(grammarOffline.ids.results.querySelectorAll('.index-entry').length,70);assert.equal(grammarOffline.ids.results.querySelectorAll('.index-more').length,0);console.log('PASS offline original grammar index');
 const aliasOffline=harness({cache,offline:true,deepLink:'#entry=esse'});await wait(()=>aliasOffline.stage()==='ready','offline alias');
 assert.deepEqual(aliasOffline.requests,[]);const targets=aliasOffline.ids.article.querySelectorAll('.inline-reference');assert.equal(targets.length,2);assert.equal(targets[0].querySelectorAll('b')[0].textContent,'sum, esse, fuī');assert.match(targets[1].querySelectorAll('.referenced-sense')[0].textContent,/^2\. ed/);
 const chainOffline=harness({cache,offline:true,deepLink:'#entry=bulba'});await wait(()=>chainOffline.stage()==='ready','offline chain');assert.equal(chainOffline.ids.article.querySelectorAll('.inline-reference').length,1);assert.match(chainOffline.ids.article.querySelectorAll('.inline-reference')[0].textContent,/vulva/);
 console.log('PASS reference-only pages expand direct articles offline, preserve explicit senses and stop after one hop');
 const fail=harness({failIndex:1,failDict:1});fail.type('amo');await wait(()=>fail.stage()==='index-error','index error');assert.equal(fail.ids.dataStatus.disabled,false);fail.ids.dataStatus.click();await wait(()=>fail.stage()==='dictionary-error','dictionary error');assert.ok(fail.row('amo'));fail.row('amo').click();assert.match(fail.ids.article.textContent,/nepavyko/);const retry=fail.ids.article.querySelectorAll('.smallbtn').find(x=>x.textContent==='Bandyti dar kartą');assert.ok(retry);retry.click();await wait(()=>fail.stage()==='ready','retried dictionary');assert.match(fail.ids.article.textContent,/myl/);assert.equal(fail.requests.length,4);console.log('PASS independent index and dictionary retry, results survive article failure');
 const corrupt=makeCache();const key='https://example.test/kuzavinis/'+assets.index.path;corrupt.store.set(key,new Response('corrupt'));const restored=harness({cache:corrupt});await wait(()=>restored.stage()==='ready','corrupt cache recovery');assert.equal(restored.requests.length,2);assert.equal(restored.warnings.length,1);console.log('PASS corrupted cached index is replaced');
 assert.match(full.slice(0,full.indexOf('<script>')), /<h1>Lotynų–lietuvių kalbų žodynas<\/h1>/);assert.doesNotMatch(full,/Biografijos šaltiniai|Lietuvių kalbininkas|1927–2006|34 119 originalių straipsnių|Ieškokite lotyniškų žodžių/);
 const version=fs.readFileSync(path.resolve(__dirname,'../src/build_web.py'),'utf8').match(/^APP_VERSION='([^']+)'/m)[1];assert.ok(full.includes('<div class="welcome-version">'+version+'</div>'));const legal=full.match(/<dialog id="aboutDialog"[\s\S]*?<\/dialog>/)[0];assert.doesNotMatch(legal,/v1c\d+|Programėlės versija|34 119|Paieškos indeksas|naršyklės podėlyje|Istorija saugoma|Automatiškai išplėstos formos/);for(const notice of ['Skaitmeninis leidimas © Vilniaus universitetas','MIT licencija','CC BY-SA 3.0','VU logotipas','Copyright (c) 2026'])assert.ok(legal.includes(notice));assert.ok(fs.readFileSync(path.join(web,'sw.js'),'utf8').includes('kuzavinis-shell-'+version));assert.ok(!full.includes('__APP_VERSION__'));
 assert.ok(full.includes('Copyright (c) 2026 ZodynasApp contributors (now Kuzavinis contributors)'));assert.ok(full.includes('<title>Kuzavinis ·'));const manifest=JSON.parse(fs.readFileSync(path.join(web,'manifest.webmanifest'),'utf8'));assert.equal(manifest.short_name,'Kuzavinis');assert.match(manifest.name,/^Kuzavinis/);assert.equal(manifest.id,'./');assert.ok(!full.includes('__MIT_LICENSE__'));assert.equal(fs.readFileSync(path.join(web,'LICENSE'),'utf8'),fs.readFileSync(path.resolve(__dirname,'../LICENSE'),'utf8'));console.log('PASS MIT notice embedded and distributed');
 const {gunzipSync}=require('node:zlib');const loadedIndex=JSON.parse(gunzipSync(fs.readFileSync(path.join(web,assets.index.path))));const loadedArticles=JSON.parse(gunzipSync(fs.readFileSync(path.join(web,assets.dictionary.path))));assert.equal(loadedArticles.length,34119);if(source)assert.deepEqual({...loadedIndex,articles:loadedArticles},source);assert.equal(loadedIndex.keys.length,34119);assert.equal(full.includes('"articles":['),false);console.log('PASS lossless data split, 34,119 originals, no embedded dictionary');
})().catch(error=>{console.error(error);process.exit(1)});
