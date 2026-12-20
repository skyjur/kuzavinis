// Versioned assets: the lightweight search index always completes first.
const DATA_ASSETS=__ASSETS__;
const DATA_CACHE='kuzavinis-data-v1';
const sha256=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
async function readAsset(asset,validate){
 const url=new URL(asset.path,location.href).href;
 let cache=null;
 try{if('caches' in globalThis)cache=await caches.open(DATA_CACHE);}catch(error){console.warn('Data cache not available:',error);}
 async function decode(bytes){
  // Some servers transparently decode Content-Encoding: gzip. Accept raw JSON
  // only if its independently known size and hash match too.
  let raw=bytes;
  if(bytes.byteLength===asset.compressedBytes&&await sha256(bytes)===asset.compressedSha){
   if(typeof DecompressionStream!=='function')throw new Error('Naršyklė nepalaiko gzip išskleidimo.');
   raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  if(raw.byteLength!==asset.rawBytes||await sha256(raw)!==asset.rawSha)throw new Error('Žodyno duomenys pažeisti.');
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
  if(!validate(value))throw new Error('Nesutampa žodyno duomenų versijos.');
  return value;
 }
 if(cache){
  try{const response=await cache.match(url);if(response)return await decode(await response.arrayBuffer());}
  catch(error){console.warn('Invalid cached data; will download again:',error);try{await cache.delete(url);}catch{}}
 }
 const response=await fetch(url,{cache:'no-cache'});
 if(!response.ok)throw new Error('Nepavyko atsisiųsti žodyno duomenų ('+response.status+').');
 const bytes=await response.arrayBuffer(),value=await decode(bytes);
 if(cache)try{await cache.put(url,new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}));}catch(error){console.warn('Data cache write failed:',error);}
 return value;
}
// The event is delivered by supporting browsers when native installation is available.
// Keep the manual help button available even on browsers without this event.
let deferredInstallPrompt=null, installInProgress=false;
function initPwaInstall(){
 const dialog=document.getElementById('installDialog');
 const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 if(standalone())document.body.classList.add('pwa-installed');
 window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  deferredInstallPrompt=event;
 });
 window.addEventListener('appinstalled',()=>{
  deferredInstallPrompt=null;
  document.body.classList.add('pwa-installed');
  if(dialog.open)dialog.close();
 });
 document.getElementById('bootInstall').addEventListener('click',requestPwaInstall);
 document.getElementById('installClose').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
}
async function requestPwaInstall(){
 if(installInProgress)return;
 const dialog=document.getElementById('installDialog');
 if(!deferredInstallPrompt){if(!dialog.open)dialog.showModal();return;}
 const event=deferredInstallPrompt;
 deferredInstallPrompt=null;installInProgress=true;
 try{
  // Invoke prompt directly from the click handler, before any asynchronous work.
  await event.prompt();
  await event.userChoice;
 }catch(error){if(!dialog.open)dialog.showModal();}
 finally{installInProgress=false;}
}
function bootstrap(){
 const $=id=>document.getElementById(id),input=$('query'),form=$('searchForm'),clear=$('clear'),indicator=$('dataStatus'),announcement=$('loadAnnouncement'),workspace=$('workspace'),results=$('results');
 initPwaInstall();
 const about=$('aboutDialog');
 $('bootAbout').addEventListener('click',()=>about.showModal());
 $('aboutClose').addEventListener('click',()=>about.close());
 about.addEventListener('click',e=>{if(e.target===about){const r=about.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)about.close();}});
 const boot={changed:false,query:'',submit:false};let booting=false,retry=null;
 const messages={index:'Įkeliamas paieškos indeksas',dictionary:'Atsiunčiami žodyno straipsniai',ready:'Žodynas paruoštas','index-error':'Nepavyko įkelti paieškos indekso. Bandyti dar kartą.','dictionary-error':'Nepavyko atsisiųsti straipsnių. Bandyti dar kartą.'};
 function status(state,tryAgain){
  retry=tryAgain||null;indicator.hidden=state==='ready';indicator.disabled=!retry;indicator.dataset.error=String(!!retry);indicator.dataset.stage=state;
  indicator.setAttribute('aria-label',messages[state]);indicator.title=messages[state];announcement.textContent=messages[state];
  indicator.replaceChildren();if(retry)indicator.textContent='!';else if(state!=='ready'){const spinner=document.createElement('span');spinner.className='data-spinner';spinner.setAttribute('aria-hidden','true');indicator.append(spinner);}
  if(state==='ready')$('keyHint').hidden=!!input.value;
 }
 indicator.addEventListener('click',()=>retry?.());
 function paintBoot(error=false){
  const query=input.value;clear.hidden=!query;workspace.classList.toggle('home',!query.trim());
  const note=$('bootNote');if(note)note.textContent=error?'Nepavyko įkelti paieškos indekso.':'Įkeliamas paieškos indeksas…';
  results.replaceChildren();if(query.trim()){
   const message=document.createElement('div');message.className='empty-copy';message.textContent=error?'Nepavyko įkelti paieškos indekso.':'Įkeliamas paieškos indeksas…';results.append(message);
   if(error){const b=document.createElement('button');b.type='button';b.className='more';b.textContent='Bandyti dar kartą';b.addEventListener('click',start);results.append(b);}
  }
 }
 const onInput=()=>{boot.changed=true;boot.query=input.value;boot.submit=false;paintBoot(indicator.dataset.stage==='index-error');};
 const onSubmit=e=>{e.preventDefault();boot.changed=true;boot.query=input.value;boot.submit=!!boot.query.trim();paintBoot(indicator.dataset.stage==='index-error');};
 const onClear=()=>{input.value='';onInput();input.focus();};
 const onShortcut=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();input.focus();input.select();}};
 input.addEventListener('input',onInput);form.addEventListener('submit',onSubmit);clear.addEventListener('click',onClear);document.addEventListener('keydown',onShortcut);
 try{input.value=new URLSearchParams(location.hash.slice(1)).get('q')||'';}catch{}
 paintBoot();
 async function start(){
  if(booting)return;booting=true;status('index');paintBoot();
  let data;
  try{data=await readAsset(DATA_ASSETS.index,x=>x.schemaVersion===2&&Array.isArray(x.keys)&&x.keys.length===DATA_ASSETS.entryCount&&Array.isArray(x.previews)&&x.previews.length===x.keys.length&&!!x.forms&&Array.isArray(x.features)&&!!x.refs&&Array.isArray(x.aliases));}
  catch(error){console.warn('Index loading failed:',error);booting=false;status('index-error',start);paintBoot(true);return;}
  input.removeEventListener('input',onInput);form.removeEventListener('submit',onSubmit);clear.removeEventListener('click',onClear);document.removeEventListener('keydown',onShortcut);
  $('historyBtn').disabled=false;data.articles=[];status('dictionary');
  startApp(data,{status,loadDictionary:()=>readAsset(DATA_ASSETS.dictionary,x=>Array.isArray(x)&&x.length===data.keys.length&&x.every(a=>typeof a==='string'))},boot);
 }
 start();
 // The service worker caches the application shell for offline reloads. Data
 // caching remains independent; a failure to register does not block search.
 if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('Offline shell unavailable:',error));
}
bootstrap();
