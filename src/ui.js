function startApp(data,resources,boot) {
'use strict';
const $=id=>document.getElementById(id);
// The index is usable immediately; the article array is filled independently.
let dictionaryState='loading',articleShown=null;
let loadAttempt=null;
const engine=createSearch(data), keys=data.keys, aliasSet=new Set(data.aliases);
const $input=$('query'), $results=$('results'), $pane=$('articlePane'), $article=$('article'), $workspace=$('workspace');
const idMap=new Map(keys.map((k,i)=>[k,i]));
const GROUPS={exact:'Tikslūs atitikmenys',reference:'Žodyno nuorodos',morphology:'Morfologiniai atitikmenys',chain:'Susiję per nuorodas',prefix:'Žodžio pradžia',fragment:'Žodžio dalis',fuzzy:'Panašios formos'};
const LABEL={N:'daiktavardis',ADJ:'būdvardis',PROPN:'tikrinis vardas',V:'veiksmažodis','V.PTCP':'dalyvis','V.MSDR':'veiksmažodinis daiktavardis',NOM:'vardininkas',GEN:'kilmininkas',DAT:'naudininkas',ACC:'galininkas',ABL:'abliatyvas',VOC:'šauksmininkas',LOC:'vietininkas',SG:'vienaskaita',PL:'daugiskaita',MASC:'vyr. g.',FEM:'mot. g.',NEUT:'bev. g.',PRS:'esamasis l.',PST:'būtasis l.',FUT:'būsimasis l.',IND:'tiesioginė n.',SBJV:'tariamoji n.',IMP:'liepiamoji n.',ACT:'veikiamoji r.',PASS:'neveikiamoji r.',PRF:'atliktinis',IPFV:'neatliktinis',PFV:'atliktinis',NFIN:'neasmenuojama forma','1':'1 asm.','2':'2 asm.','3':'3 asm.'};
const GRAM={participium:'dalyvis',perfectum:'atliktinis laikas',infinitivus:'bendratis',praesens:'esamasis laikas',accusativus:'galininkas',ablativus:'abliatyvas',dativus:'naudininkas',genetivus:'kilmininkas',comparativus:'aukštesnysis laipsnis',superlativus:'aukščiausiasis laipsnis',imperativus:'liepiamoji nuosaka',futurum:'būsimasis laikas',imperfectum:'neatliktinis būtasis laikas',nominativus:'vardininkas',vocativus:'šauksmininkas',gerundium:'gerundijus',gerundivum:'reikiamybės dalyvis',supinum:'supinas',pluralis:'daugiskaita',singularis:'vienaskaita',masculinum:'vyriškoji giminė',femininum:'moteriškoji giminė',neutrum:'bevardė giminė',passivum:'neveikiamoji rūšis'};
const ft=f=>f.split(';').map(x=>x.split('+').map(y=>LABEL[y]||y).join(' / ')).join(' · ');
const gt=tags=>(tags||[]).map(t=>GRAM[t]||t).join(' · ');
const button=(text,cls,fn)=>{const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=text;if(fn)b.addEventListener('click',fn);return b;};
const el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x;};
const mobile=()=>matchMedia('(max-width:820px)').matches;
const mkState=(query='',entryId=null,sense=0,panel='results',listScroll=0,articleScroll=0,limit=60)=>({query,entryId,sense,panel,listScroll,articleScroll,limit});
let initial=mkState();
try{const p=new URLSearchParams(location.hash.slice(1));const q=p.get('q')||'';const k=p.get('entry');const n=idMap.get(k);initial=mkState(q,n??null,Number(p.get('sense'))||0,n===undefined?'results':'article');}catch{}
if(boot.changed)initial=mkState(boot.query||'');
const nav=new Navigation(initial),sessionId=Date.now().toString(36)+Math.random().toString(36).slice(2);
let browserSync=true, pendingNav=false, draft=initial.query, result=null, resultLimit=60, searchTimer, toastTimer, scrollFrame=0;
let cacheKey='',cacheResult=null;
function getSearch(q,limit=resultLimit){const k=q+'\0'+limit;if(k!==cacheKey){cacheKey=k;cacheResult=engine.search(q,{limit});}return cacheResult;}
const hashFor=s=>{let p=new URLSearchParams();if(s.query)p.set('q',s.query);if(s.entryId!==null)p.set('entry',keys[s.entryId]);if(s.sense)p.set('sense',String(s.sense));return '#'+p.toString();};
try{history.scrollRestoration='manual';history.replaceState({zodynas:sessionId,index:0},'',hashFor(initial));}catch{browserSync=false;}
function capture(){
 const s=nav.current,showingArticle=$workspace.classList.contains('show-article');
 nav.update({listScroll:s.query===draft&&(!mobile()||!showingArticle)?$results.scrollTop:s.listScroll,articleScroll:!mobile()||showingArticle?$pane.scrollTop:s.articleScroll,limit:s.query===draft?resultLimit:s.limit});
}
function push(s){if(nav.push(s)&&browserSync){try{history.pushState({zodynas:sessionId,index:nav.index},'',hashFor(s));}catch{browserSync=false;}}}
function updateButtons(){
 const showingArticle=$workspace.classList.contains('show-article');
 $('back').disabled=!nav.canBack&&!showingArticle;$('forward').disabled=!nav.canForward;
}
function setView(showArticle){
 $workspace.classList.toggle('show-article',showArticle);
 $workspace.classList.toggle('home',!showArticle&&!draft.trim());
 updateButtons();
}
function updateSearchControls(){
 $('clear').hidden=!draft;
 $('keyHint').hidden=!!draft||dictionaryState!=='ready';
}
// Mobile browsers may resize only the visual viewport when the keyboard opens.
// Keep the flex dock within the visible area without blocking pinch zoom.
function syncVisualViewport(){
 const vv=window.visualViewport;
 if(!vv)return;
 const app=$('app');
 if(mobile()&&Math.abs(vv.scale-1)<.01){
  app.style.setProperty('--viewport-height',Math.round(vv.height)+'px');
  app.style.setProperty('--viewport-top',Math.round(vv.offsetTop)+'px');
 }else{
  app.style.removeProperty('--viewport-height');app.style.removeProperty('--viewport-top');
 }
}
if(window.visualViewport){
 window.visualViewport.addEventListener('resize',syncVisualViewport);
 window.visualViewport.addEventListener('scroll',syncVisualViewport);
 window.addEventListener('resize',syncVisualViewport);
 syncVisualViewport();
}
// Responsive shell and resizer. Only one input, one result list and one article
// exist at any viewport width. Sidebar preference is layout-only.
const sidebarHandle=$('sidebarResize'),navControls=$('navControls'),appRoot=$('app');
const WIDTH_STORE='zodynas-v1.sidebar-width';
let preferredWidth=null,appliedWidth=360,drag=null,wasMobile=null;
try{const raw=localStorage.getItem(WIDTH_STORE);if(raw!==null&&Number.isFinite(Number(raw))&&Number(raw)>0)preferredWidth=Number(raw);}catch{}
const sidebarBounds=()=>({min:250,max:Math.max(250,Math.min(640,innerWidth-368))});
function applySidebarWidth(){
 const {min,max}=sidebarBounds();
 const defaultWidth=Math.max(300,Math.min(420,Math.round(innerWidth*.29)));
 appliedWidth=Math.max(min,Math.min(max,Math.round(preferredWidth??defaultWidth)));
 appRoot.style.setProperty('--sidebar-width',appliedWidth+'px');
 sidebarHandle.setAttribute('aria-valuemin',String(min));
 sidebarHandle.setAttribute('aria-valuemax',String(max));
 sidebarHandle.setAttribute('aria-valuenow',String(appliedWidth));
 sidebarHandle.setAttribute('aria-valuetext',appliedWidth+' px');
}
function saveSidebarWidth(){
 try{if(preferredWidth===null)localStorage.removeItem(WIDTH_STORE);else localStorage.setItem(WIDTH_STORE,String(preferredWidth));}catch{}
}
function setSidebarWidth(value,save=false){
 const {min,max}=sidebarBounds();
 preferredWidth=Math.max(min,Math.min(max,Math.round(value)));
 applySidebarWidth();if(save)saveSidebarWidth();
}
function finishDrag(e){
 if(!drag||(e&&e.pointerId!==drag.id))return;
 const id=drag.id;drag=null;$workspace.classList.remove('resizing');saveSidebarWidth();
 if(sidebarHandle.hasPointerCapture?.(id))sidebarHandle.releasePointerCapture(id);
}
sidebarHandle.addEventListener('pointerdown',e=>{
 if(mobile()||e.button!==0)return;
 e.preventDefault();drag={id:e.pointerId,x:e.clientX,width:appliedWidth};
 $workspace.classList.add('resizing');sidebarHandle.setPointerCapture?.(e.pointerId);
});
sidebarHandle.addEventListener('pointermove',e=>{
 if(drag&&e.pointerId===drag.id)setSidebarWidth(drag.width+e.clientX-drag.x);
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])sidebarHandle.addEventListener(event,finishDrag);
sidebarHandle.addEventListener('keydown',e=>{
 if(mobile())return;
 const shift=e.shiftKey?48:24;
 const bounds=sidebarBounds();
 let target={ArrowLeft:appliedWidth-shift,ArrowRight:appliedWidth+shift,Home:bounds.min,End:bounds.max}[e.key];
 if(target===undefined)return;e.preventDefault();setSidebarWidth(target,true);
});
sidebarHandle.addEventListener('dblclick',()=>{preferredWidth=null;applySidebarWidth();saveSidebarWidth();});
function syncLayout(){
 const small=mobile();
 if(small!==wasMobile){
  // Match visual order to tab order: the back button is rightmost only on mobile.
  const order=small?['historyBtn','forward','back']:['back','forward','historyBtn'];
  navControls.replaceChildren(...order.map($));
  if(small)finishDrag();
  wasMobile=small;
 }
 if(!small)applySidebarWidth();
}
window.addEventListener('resize',syncLayout);
syncLayout();
function direction(delta){
 if(pendingNav||!(delta<0?nav.canBack:nav.canForward))return;
 capture();clearTimeout(searchTimer);
 if(browserSync){pendingNav=true;history.go(delta);setTimeout(()=>{if(pendingNav){pendingNav=false;browserSync=false;if(delta<0)nav.back();else nav.forward();renderState();}},450);}
 else{if(delta<0)nav.back();else nav.forward();renderState();}
}
window.addEventListener('popstate',e=>{if(e.state?.zodynas===sessionId){pendingNav=false;clearTimeout(searchTimer);if(nav.goTo(e.state.index))renderState();}else if(browserSync){pendingNav=false;}});
function notify(text){const t=$('toast');t.textContent=text;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,1800);}
let recent=[];const STORE='zodynas-v1.recent';let storage=true;
try{let raw=localStorage.getItem(STORE);if(raw)recent=JSON.parse(raw).filter(x=>x&&idMap.has(x.key)&&typeof x.time==='number').slice(0,100);}catch{storage=false;}
function persist(){try{localStorage.setItem(STORE,JSON.stringify(recent));}catch{storage=false;}}
function remember(id){let key=keys[id];recent=[{key,time:Date.now()},...recent.filter(x=>x.key!==key)].slice(0,100);persist();}
function commitSearch(q){capture();if(q!==nav.current.query){push(mkState(q,null,0,'results',0,0,resultLimit));return true;}return false;}
function openEntry(id,{sense=0,fromSearch=false,query=draft}={}){
 if(!Number.isInteger(id)||!keys[id])return;
 clearTimeout(searchTimer);
 if(fromSearch){if(!commitSearch(query))capture();}else capture();
 let cur=nav.current;
 push(mkState(cur.query,id,sense,'article',cur.listScroll,0,cur.limit||60));
 remember(id);if(mobile())$input.blur?.();renderState({focusEntry:true,scrollSense:!!sense});
}
function selectExample(q){$input.value=q;draft=q;resultLimit=60;commitSearch(q);renderState();$input.focus();}
function showResults(){
 capture();
 const prev=nav.states[nav.index-1];
 if(prev&&prev.query===draft&&prev.panel==='results'){direction(-1);return;}
 push(mkState(draft,null,0,'results',nav.current.listScroll,0,resultLimit));renderState();
}
const sources=r=>r.flags===3?'Kuzavinis + UniMorph':r.flags===2?'UniMorph':r.flags===1?'Kuzavinis':'';
function resultMeta(r){
 if(r.kind==='exact'&&r.alias){const tg=[...new Set(engine.links(r.id).map(l=>keys[l[0]]))];return tg.length?'Nuoroda → '+tg.join(', '):'Nuoroda';}
 if(r.kind==='reference'){let ref=r.reasons.find(x=>x.type==='reference');return (ref?keys[ref.from]+' → '+r.key:'')+(ref?.tags?.length?' · '+gt(ref.tags):'');}
 if(r.kind==='chain'){let chain=r.reasons.find(x=>x.type==='chain');return chain?'per '+keys[chain.via]+(chain.tags.length?' · '+gt(chain.tags):''):'';}
 if(r.kind==='fuzzy'){let f=r.reasons.find(x=>x.type==='fuzzy');return f?'Galbūt „'+f.matched+'“'+(r.features.length?' · '+ft(r.features[0]):''):'';}
 if(r.features.length)return ft(r.features[0])+(r.features.length>1?' · +'+(r.features.length-1):'');
 if(r.kind==='morphology')return 'Forma iš Kuzavinio indekso';
 return '';
}
__RESULT_PREVIEW__
function renderResults({keepScroll=false}={}){
 const old=$results.scrollTop;
 updateSearchControls();
 result=getSearch(draft);
 $results.replaceChildren();$('resultCount').textContent=draft?(result.total+' '+(result.total===1?'atitikmuo':'atitikmenų')):'';
 if(!draft.trim())return;
 if(!result.total){$results.append(el('div','empty-copy','Atitikmenų nerasta. Patikrinkite rašybą arba ieškokite trumpesnės žodžio dalies.'));return;}
 let group='';
 for(const r of result.results){
  if(group!==r.kind){group=r.kind;$results.append(el('div','group-label',GROUPS[group]));}
  const b=button('','result',()=>openEntry(r.id,{fromSearch:true}));b.dataset.entryId=String(r.id);b.dataset.kind=r.kind;
  if(nav.current.entryId===r.id){b.classList.add('selected');b.setAttribute('aria-current','true');}
  const title=el('div','result-title');title.append(el('span','word',r.key));
  let src=r.kind==='reference'?'Nuoroda':r.kind==='chain'?'Susiję':r.kind==='exact'?'':sources(r);
  if(src)title.append(el('span','source-pill',src));b.append(title);
  const rendered=renderResultPreview(b,r);const meta=resultMeta(r);if(meta&&(!rendered||r.kind==='fuzzy'||(r.kind==='morphology'&&!r.features.length&&!displayPrefix(r))))b.append(el('div','result-meta',meta));$results.append(b);
 }
 if(result.truncated)$results.append(button('Rodyti daugiau ('+(result.total-result.results.length)+')','more',()=>{resultLimit+=80;renderResults({keepScroll:true});if(nav.current.query===draft)nav.update({limit:resultLimit});}));
 if(keepScroll)$results.scrollTop=old;
}
function safeArticle(id){
 const doc=new DOMParser().parseFromString(engine.articles[id],'text/html');
 const frag=document.createDocumentFragment();
 function clone(n,parent){
  if(n.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(n.nodeValue));return;}
  if(n.nodeType!==Node.ELEMENT_NODE)return;
  const tag=n.tagName.toLowerCase();
  if(['script','style','iframe','object','img','svg','link','meta','audio','video'].includes(tag))return;
  let out;
  if(tag==='a'){
   const href=n.getAttribute('href')||'',title=n.getAttribute('title')||'';
   if(href.startsWith('bword://')||/^bword:\/\//i.test(href)){
    let target=href.slice(8);try{target=decodeURIComponent(target);}catch{}
    let targetId=engine.lookupRef(target);
    if(targetId!==null){out=document.createElement('a');out.href='#entry='+encodeURIComponent(keys[targetId]);out.dataset.target=String(targetId);const s=/^\s*(\d+)\.\s/.exec(n.textContent);if(s)out.dataset.sense=s[1];}
    else out=document.createElement('span');
   }else if(title){out=document.createElement('a');out.className='abbr';out.title=title;out.dataset.abbr=title;out.tabIndex=0;out.setAttribute('role','button');out.setAttribute('aria-label',n.textContent+' — '+title);}
   else out=document.createElement('span');
  }else if(['b','i','br','strong','em','acronym'].includes(tag)){out=document.createElement(tag==='acronym'?'abbr':tag);if(tag==='acronym'&&n.title)out.title=n.title;}
  else{for(const child of n.childNodes)clone(child,parent);return;}
  for(const child of n.childNodes)clone(child,out);parent.append(out);
 }
 for(const n of doc.body.childNodes)clone(n,frag);
 return frag;
}
function renderArticle(s){
 articleShown={...s};
 $article.replaceChildren();if(s.entryId===null){
  if(s.query.trim()){$article.append(el('div','empty-article','Pasirinkite žodį'));return;}
  const wrap=el('div','welcome'),inner=el('div','welcome-inner');
  const faculty=el('a','faculty-credit');faculty.href='https://www.flf.vu.lt/';faculty.target='_blank';faculty.rel='noopener noreferrer';faculty.title='Žodyno skaitmeninio leidimo šaltinis';const logo=el('img','faculty-logo');logo.src='assets/flf-logo.svg';logo.alt='Vilniaus universitetas – Filologijos fakultetas';logo.width=900;logo.height=400;faculty.append(logo);inner.append(faculty);
  inner.append(el('h1','','Kazimieras Kuzavinis'),el('div','welcome-dates','1927–2006'),el('div','welcome-subtitle','Lotynų–lietuvių kalbų žodynas'),el('p','','Lietuvių kalbininkas, klasikinę filologiją baigęs Vilniaus universitete 1952 m. Dėstė Vilniaus pedagoginiame universitete. Jo lotynų–lietuvių kalbų žodynas pirmą kartą išleistas 1996 m., antrą – 2007 m.'));
  const source=el('div','bio-source','Biografija: ');
  const vu=el('a','','VU');vu.href='https://www.thesaurus.flf.vu.lt/tezauras/pagalba/kuzavinis_2007';vu.target='_blank';vu.rel='noopener noreferrer';
  const vle=el('a','','VLE');vle.href='https://www.vle.lt/straipsnis/kazimieras-kuzavinis/';vle.target='_blank';vle.rel='noopener noreferrer';
  source.append(vu,document.createTextNode(' · '),vle);const install=button('Įdiegti programėlę','welcome-install');install.setAttribute('aria-haspopup','dialog');inner.append(source,install,button('© Autorių teisės ir licencijos','welcome-about',()=>$('aboutDialog').showModal()),el('div','student-credit','Neoficiali VU studento programėlė'));
  wrap.append(inner);$article.append(wrap);return;
 }
 const id=s.entryId,k=keys[id], reading=el('div','reading'),bar=el('div','entry-top');

 let tools=el('div','entry-tools');const copy=button('','smallbtn copy-word',async()=>{try{await navigator.clipboard.writeText(k);notify('Žodis nukopijuotas');}catch{let t=document.createElement('textarea');t.value=k;document.body.append(t);t.select();let ok=false;try{ok=document.execCommand('copy');}catch{}t.remove();notify(ok?'Žodis nukopijuotas':'Nepavyko nukopijuoti');}});copy.title='Kopijuoti žodį';copy.setAttribute('aria-label','Kopijuoti žodį');copy.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';tools.append(copy);bar.append(tools);
 const h=el('h1','entry-title',k);h.tabIndex=-1;h.id='entryHeading';bar.replaceChildren(h,tools);reading.append(bar);
 const r=result?.results.find(x=>x.id===id)||((result?.truncated&&s.query)?getSearch(s.query,result.total).results.find(x=>x.id===id):null)||null;
 if(s.sense||r&&(r.kind!=='exact'||r.features.length||r.alias)){
  let block=el('div','analysis-info');
  block.append(el('div','analysis-title',s.sense?'Nuoroda į '+s.sense+'-ąją reikšmę':GROUPS[r.kind]));
  if(r){
   let texts=[];if(r.kind==='fuzzy')texts.push('Galima forma: '+r.reasons.find(x=>x.type==='fuzzy')?.matched);
   else if(r.kind!=='exact')texts.push('Paieška: '+s.query+' → '+k);
   if(r.flags)texts.push('Šaltinis: '+sources(r)+(r.flags===1?' (antraščių ir nuorodų indeksas)':''));
   for(let v of r.reasons){
    if(v.type==='reference')texts.push('Žodyno nuoroda: '+keys[v.from]+' → '+k+(v.tags.length?' ('+gt(v.tags)+')':''));
    if(v.type==='chain')texts.push('Per '+keys[v.via]+' → '+k+(v.tags.length?' ('+gt(v.tags)+')':''));
   }
   if(texts.length)for(let text of [...new Set(texts)])block.append(el('div','analysis-text',text));
   if(r.features.length){let f=el('div','analysis-features');for(let v of r.features){let t=el('span','tag',ft(v));t.title=v;f.append(t);}block.append(f);}
  }
  reading.append(block);
 }
 if(dictionaryState==='ready'){
  const body=el('div','article-body');body.append(safeArticle(id));reading.append(body);
 }else{
  const waiting=el('div','article-wait');waiting.setAttribute('role','status');
  if(dictionaryState==='loading'){waiting.append(el('span','data-spinner'),el('span','','Įkeliamas žodyno straipsnis…'));}
  else{waiting.append(el('span','','Žodyno straipsnių įkelti nepavyko.'),button('Bandyti dar kartą','smallbtn',loadDictionary));}
  reading.append(waiting);
 }
 let links=engine.links(id);if(links.length){
  const footer=el('section','ref-footer');footer.append(el('h3','','Susijusios žodyno nuorodos'));
  const seen=new Set();for(let l of links){let sig=l[0]+':'+l[4];if(seen.has(sig))continue;seen.add(sig);const b=button(l[3]||keys[l[0]],'',()=>openEntry(l[0],{sense:l[4]}));b.title=l[2].length?gt(l[2]):'Žodyno nuoroda';footer.append(b);}reading.append(footer);
 }
 $article.append(reading);
}
function scrollToSense(s){
 if(!s.sense)return;
 const target=[...$article.querySelectorAll('.article-body b')].find(x=>new RegExp('^\\s*'+s.sense+'\\.\\s*\\p{L}','u').test(x.textContent));
 if(target)$pane.scrollTop=target.getBoundingClientRect().top-$pane.getBoundingClientRect().top+$pane.scrollTop-20;
}
function renderState({focusEntry=false,scrollSense=false}={}){
 const s=nav.current;draft=s.query;$input.value=draft;resultLimit=s.limit||60;
 setView(s.panel==='article'&&s.entryId!==null);
 hideAbbr();renderResults();renderArticle(s);updateButtons();
 requestAnimationFrame(()=>{$results.scrollTop=s.listScroll||0;$pane.scrollTop=s.articleScroll||0;if(scrollSense)scrollToSense(s);if(focusEntry&&mobile())$('entryHeading')?.focus({preventScroll:true});});
}
function renderDraft(){
 setView(false);
 renderResults();
 // The selected article remains available on desktop during a new search.
 // Mobile's result view hides it instead of discarding it.
 if(draft.trim()&&nav.current.entryId!==null&&$('entryHeading'))return;
 renderArticle({...nav.current,entryId:null,query:draft});
}
function liveSearch(){
 if($workspace.classList.contains('show-article'))capture();
 draft=$input.value;resultLimit=60;
 setView(false);
 updateSearchControls();
 clearTimeout(searchTimer);
 // The empty state is immediate, including deletion with the mobile keyboard.
 if(!draft.trim()){
  capture();push(mkState());renderState();return;
 }
 searchTimer=setTimeout(renderDraft,80);
}
$input.addEventListener('input',liveSearch);
$input.addEventListener('focus',()=>{
 if(mobile()&&$workspace.classList.contains('show-article')){
  capture();renderDraft();
 }
});
$('clear').addEventListener('click',()=>{
 clearTimeout(searchTimer);capture();push(mkState());renderState();$input.focus();
});
$('searchForm').addEventListener('submit',e=>{
 e.preventDefault();clearTimeout(searchTimer);draft=$input.value;renderResults();
 if(result.results.length)openEntry(result.results[0].id,{fromSearch:true});
 else{commitSearch(draft);renderState();}
});
function backAction(){
 $input.blur?.();
 if(nav.canBack)direction(-1);
 else if($workspace.classList.contains('show-article'))showResults();
}
$('back').addEventListener('click',backAction);$('forward').addEventListener('click',()=>{$input.blur?.();direction(1);});
$article.addEventListener('click',e=>{let link=e.target.closest('a[data-target]');if(link){e.preventDefault();openEntry(Number(link.dataset.target),{sense:Number(link.dataset.sense)||0});return;}let a=e.target.closest('a[data-abbr]');if(a){e.preventDefault();showAbbr(a);}});
$article.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('a[data-abbr]')){e.preventDefault();showAbbr(e.target);}});
function showAbbr(a){const pop=$('abbrPop');pop.textContent=a.dataset.abbr;pop.classList.add('open');let r=a.getBoundingClientRect();pop.style.left=Math.max(8,Math.min(r.left,innerWidth-pop.offsetWidth-8))+'px';let y=r.bottom+8;if(y+pop.offsetHeight>innerHeight-8)y=Math.max(8,r.top-pop.offsetHeight-8);pop.style.top=y+'px';}
function hideAbbr(){$('abbrPop').classList.remove('open');}
document.addEventListener('click',e=>{if(!e.target.closest('[data-abbr]')&&!e.target.closest('#abbrPop'))hideAbbr();});
const dialog=$('historyDialog');function renderHistory(){let list=$('historyList');list.replaceChildren();if(!recent.length)list.append(el('p','','Istorija tuščia.'));for(let v of recent){let b=button(v.key,'history-row',()=>{dialog.close();draft=v.key;openEntry(idMap.get(v.key),{fromSearch:true,query:v.key});});b.append(el('span','',new Date(v.time).toLocaleDateString('lt-LT')));list.append(b);}$('clearHistory').disabled=!recent.length;}
$('historyBtn').addEventListener('click',()=>{renderHistory();dialog.showModal();});
$('historyClose').addEventListener('click',()=>dialog.close());$('clearHistory').addEventListener('click',()=>{recent=[];persist();renderHistory();if(!draft)renderResults();});
for(let d of [dialog])d.addEventListener('click',e=>{if(e.target===d){let r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$input.focus();$input.select();}else if(e.altKey&&e.key==='ArrowLeft'){e.preventDefault();backAction();}else if(e.altKey&&e.key==='ArrowRight'){e.preventDefault();direction(1);}else if(e.key==='Escape')hideAbbr();});
for(let sc of [$pane,$results])sc.addEventListener('scroll',()=>{hideAbbr();if(!scrollFrame)scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;if(!pendingNav)capture();});},{passive:true});
function refreshArticle(){
 if(articleShown?.entryId==null)return;
 const state={...articleShown};
 const scroll=$pane.scrollTop;
 renderArticle(state);
 if(dictionaryState==='ready')requestAnimationFrame(()=>{if(articleShown?.entryId===state.entryId){$pane.scrollTop=scroll;if(state.sense)scrollToSense(state);}});
}
function loadDictionary(){
 if(loadAttempt||dictionaryState==='ready')return loadAttempt;
 dictionaryState='loading';resources.status('dictionary');refreshArticle();
 loadAttempt=resources.loadDictionary().then(articles=>{
  // The engine retains the same array object, so fill it in place.
  for(let i=0;i<articles.length;i++)data.articles[i]=articles[i];
  dictionaryState='ready';resources.status('ready');refreshArticle();
 }).catch(error=>{console.warn('Dictionary loading failed:',error);dictionaryState='error';resources.status('dictionary-error',loadDictionary);refreshArticle();}).finally(()=>{loadAttempt=null;});
 return loadAttempt;
}
renderState();
if(boot.submit&&draft.trim()&&result.results.length)openEntry(result.results[0].id,{fromSearch:true});
loadDictionary();
return {loadDictionary};
}
