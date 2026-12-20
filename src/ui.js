function startApp(data,resources,boot) {
'use strict';
const $=id=>document.getElementById(id);
// The index is usable immediately; the article array is filled independently.
let dictionaryState='loading',articleShown=null;
let loadAttempt=null;
const engine=createSearch(data), keys=data.keys, aliasSet=new Set(data.aliases);
const $input=$('query'), $results=$('results'), $pane=$('articlePane'), $article=$('article'), $workspace=$('workspace');
const idMap=new Map(keys.map((k,i)=>[k,i]));
const GROUPS={exact:'Tikslūs atitikmenys',reference:'Žodyno nuorodos',morphology:'Morfologiniai atitikmenys',chain:'Susiję per nuorodas',prefix:'Žodžio pradžia',fragment:'Žodžio dalis',partialReference:'Gramatinės nuorodos iš dalinių atitikmenų',fuzzy:'Panašios formos'};
const ft=formatLatinFeature, gt=formatLatinReference;
const button=(text,cls,fn)=>{const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=text;if(fn)b.addEventListener('click',fn);return b;};
const el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x;};
const mobile=()=>matchMedia('(max-width:820px)').matches;
const mkState=(query='',entryId=null,sense=0,panel='results',listScroll=0,articleScroll=0,limit=60,indexPrefix=null,grammarTag=null)=>({query,entryId,sense,panel,listScroll,articleScroll,limit,indexPrefix,grammarTag});
let initial=mkState(),alphabet=null,sourceGrammar=null;
const grammarAlphabet=new Map();
const getSourceGrammar=()=>sourceGrammar??=createSourceGrammarIndex(data.articles,data.previews);
function getGrammarAlphabet(tag){if(!grammarAlphabet.has(tag))grammarAlphabet.set(tag,createAlphabetIndex(keys,100,getSourceGrammar().ids(tag),false));return grammarAlphabet.get(tag);}
const getAlphabet=()=>alphabet??=createAlphabetIndex(keys);
try{const p=new URLSearchParams(location.hash.slice(1));const q=p.get('q')||'';const k=p.get('entry');const n=idMap.get(k);const grammarTag=p.has('grammar')?p.get('grammar'):null;const prefix=p.has('index')?alphabetKey(p.get('index')):grammarTag!==null?'':null;initial=mkState(q,n??null,Number(p.get('sense'))||0,n===undefined?'results':'article',0,0,60,prefix!==null&&(grammarTag!==null||prefix===''||getAlphabet().browse(prefix).total)?prefix:null,grammarTag);}catch{}
if(boot.changed)initial=mkState(boot.query||'');
const nav=new Navigation(initial),sessionId=Date.now().toString(36)+Math.random().toString(36).slice(2);
let browserSync=true, pendingNav=false, draft=initial.query, result=null, resultLimit=60, searchTimer, toastTimer, scrollFrame=0;
let cacheKey='',cacheResult=null;
const scopeCache=new Map();
function searchScope(s=nav.current){return s.indexPrefix==='@saved'?{prefix:null,tag:null}:{prefix:s.indexPrefix,tag:s.grammarTag};}
function scopeLabel(s=nav.current){const {prefix,tag}=searchScope(s);return [tag!==null?(dictionaryState==='ready'?getSourceGrammar().node(tag)?.label||'Gramatinis indeksas':'Gramatinis indeksas'):null,prefix||null].filter(Boolean).join(' › ');}
function getSearch(q,limit=resultLimit){const {prefix,tag}=searchScope();const scope=JSON.stringify([prefix,tag,dictionaryState]);const k=JSON.stringify([q,limit,scope]);if(k!==cacheKey){let allowedIds=null;if(prefix||tag!==null){if(!scopeCache.has(scope)){const ids=tag!==null?(dictionaryState==='ready'?getSourceGrammar().ids(tag):[]):keys.map((_,i)=>i);scopeCache.set(scope,new Set(Array.from(ids).filter(id=>!prefix||alphabetKey(keys[id]).startsWith(prefix))));}allowedIds=scopeCache.get(scope);}cacheKey=k;cacheResult=engine.search(q,{limit,compact:true,allowedIds});}return cacheResult;}
function scopeState(q=''){const {prefix,tag}=searchScope();return mkState(q,null,0,'results',0,0,resultLimit,prefix,tag);}
function renderScope(){let bar=$('searchScope');if(!bar){bar=el('div','search-scope');bar.id='searchScope';$('searchForm').after(bar);}const label=scopeLabel();bar.hidden=!label;bar.replaceChildren();if(label){bar.append(el('span','','Paieškos kontekstas: '+label),button('×','smallbtn',()=>{capture();clearTimeout(searchTimer);push(mkState(draft));renderState();}));}$input.placeholder=label?'Ieškoti: '+label:'Ieškoti žodžio';}

const hashFor=s=>{let p=new URLSearchParams();if(s.query)p.set('q',s.query);if(s.indexPrefix!==null&&s.indexPrefix!=='@saved')p.set('index',s.indexPrefix);if(s.grammarTag!==null)p.set('grammar',s.grammarTag);if(s.entryId!==null)p.set('entry',keys[s.entryId]);if(s.sense)p.set('sense',String(s.sense));return '#'+p.toString();};
try{history.scrollRestoration='manual';history.replaceState({zodynas:sessionId,index:0},'',hashFor(initial));}catch{browserSync=false;}
function capture(){
 const s=nav.current,showingArticle=$workspace.classList.contains('show-article');
 nav.update({listScroll:s.query===draft&&(!showingArticle||(!mobile()&&s.indexPrefix===null))?$results.scrollTop:s.listScroll,articleScroll:!mobile()||showingArticle?$pane.scrollTop:s.articleScroll,limit:s.query===draft?resultLimit:s.limit});
}
function push(s){if(nav.push(s)&&browserSync){try{history.pushState({zodynas:sessionId,index:nav.index},'',hashFor(s));}catch{browserSync=false;}}}
function updateButtons(){
 const showingArticle=$workspace.classList.contains('show-article');
 $('back').disabled=!nav.canBack&&!showingArticle;$('forward').disabled=!nav.canForward;
}
function setView(showArticle){
 $workspace.classList.toggle('show-article',showArticle);
 $workspace.classList.toggle('index-book',!draft.trim()&&nav.current.indexPrefix!==null);
 $workspace.classList.toggle('home',!showArticle&&!draft.trim()&&nav.current.indexPrefix===null);
 updateButtons();
}
function updateSearchControls(){
 renderScope();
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

const LIST_STORE='zodynas-v1.word-lists';
let wordLists=[];
try{const raw=JSON.parse(localStorage.getItem(LIST_STORE)||'[]');if(Array.isArray(raw))wordLists=raw.filter(x=>x&&typeof x.name==='string'&&Array.isArray(x.words)).map(x=>({name:x.name,words:[...new Set(x.words.filter(k=>idMap.has(k)))]}));}catch{}
const sortedWords=list=>[...list.words].sort((a,b)=>a.localeCompare(b,'lt',{sensitivity:'base'})||a.localeCompare(b,'lt'));
function saveLists(){try{localStorage.setItem(LIST_STORE,JSON.stringify(wordLists));}catch{notify('Nepavyko išsaugoti įrenginyje');}}
function nameList(list=null){const name=prompt(list?'Naujas sąrašo pavadinimas':'Sąrašo pavadinimas',list?.name||'');if(!name?.trim())return null;if(list){list.name=name.trim();}else{list={name:name.trim(),words:[]};wordLists.push(list);}saveLists();return list;}
function listDialog(title,fill){const d=el('dialog','word-list-dialog');const head=el('div','word-list-head');head.append(el('h2','',title),button('×','smallbtn',()=>d.close()));const body=el('div','word-list-body');d.append(head,body);document.body.append(d);d.addEventListener('close',()=>d.remove());d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});fill(body,d);d.showModal();return d;}
function bookmarkIcon(b,k){const saved=wordLists.some(l=>l.words.includes(k));b.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="'+(saved?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4z"/></svg>';b.setAttribute('aria-label','Išsaugoti žodį');b.title='Išsaugoti žodį';}
function makeBookmark(k,onClose){const b=button('','smallbtn',()=>chooseLists(k,b,onClose));bookmarkIcon(b,k);return b;}
function chooseLists(k,b,onClose){const dialog=listDialog('Išsaugoti: '+k,(body)=>{function draw(){body.replaceChildren();for(const list of wordLists){const label=el('label','word-list-choice');const input=el('input');input.type='checkbox';input.checked=list.words.includes(k);input.addEventListener('change',()=>{list.words=input.checked?[...new Set([...list.words,k])]:list.words.filter(w=>w!==k);saveLists();bookmarkIcon(b,k);});label.append(input,document.createTextNode(list.name));body.append(label);}body.append(button('+ Naujas sąrašas','smallbtn',()=>{const list=nameList();if(list){list.words.push(k);saveLists();bookmarkIcon(b,k);draw();}}));}draw();});if(onClose)dialog.addEventListener('close',onClose);}
async function printList(list){if(!list.words.length){notify('Sąrašas tuščias');return;}if(dictionaryState!=='ready')await loadDictionary();if(dictionaryState!=='ready'){notify('Žodyno straipsniai neįkelti');return;}document.getElementById('wordListPrint')?.remove();const page=el('div','word-list-print');page.id='wordListPrint';const columns=el('div','word-list-columns');columns.append(el('h1','',list.name));for(const k of sortedWords(list)){const article=el('article','');article.append(safeArticle(idMap.get(k)));columns.append(article);}page.append(columns);document.body.append(page);window.addEventListener('afterprint',()=>page.remove(),{once:true});window.print();}
function viewList(list){
 activeWordList=list;draft='';$input.value='';capture();push(mkState('',null,0,'results',0,0,60,'@saved'));renderState();
}
let activeWordList=null;
function renderSavedList(){
 const list=activeWordList;if(!list||!wordLists.includes(list)){ $results.append(button('Pradžia','alphabet-link',()=>{push(mkState());renderState();}));return;}
 const toolbar=el('div','alphabet-toolbar'),head=el('div','word-list-head');
 toolbar.append(button('Pradžia','alphabet-link',()=>{capture();push(mkState());renderState();}));
 const actions=el('div','word-list-actions');for(const [label,title,fn] of [['Spausdinti','Spausdinti',()=>printList(list)],['Pervadinti','Pervadinti',()=>{if(nameList(list))renderResults({keepScroll:true});}],['Ištrinti','Ištrinti',()=>{if(confirm('Ištrinti sąrašą „'+list.name+'“?')){wordLists=wordLists.filter(x=>x!==list);saveLists();activeWordList=null;push(mkState());renderState();}}]]){if(actions.childNodes.length)actions.append(el('span','word-list-separator','·'));const b=button(label,'word-list-action',fn);b.title=title;b.setAttribute('aria-label',title);actions.append(b);}head.classList.add('saved-list-heading');head.append(el('h2','',list.name),actions);toolbar.append(head);$results.append(toolbar);
 $('resultCount').textContent=list.words.length+' įrašų';
 if(dictionaryState!=='ready'){if(dictionaryState==='error')$results.append(button('Bandyti dar kartą','more',loadDictionary));else $results.append(el('div','empty-copy','Įkeliami žodyno straipsniai…'));return;}
 for(const k of sortedWords(list)){const id=idMap.get(k),article=el('article','index-entry article-body');article.dataset.entryId=String(id);article.setAttribute('aria-label',k);article.append(safeArticle(id));const save=makeBookmark(k,()=>renderResults({keepScroll:true}));save.classList.add('saved-remove');article.classList.add('saved-entry');article.prepend(save);$results.append(article);}
 if(!list.words.length)$results.append(el('div','empty-copy','Sąrašas tuščias'));
}
function renderWordLists(){const section=el('section','word-lists');if(!wordLists.length){section.hidden=true;return section;}const links=el('div','word-list-home-links');for(const list of wordLists){const link=el('a','word-list-home-link',list.name);link.href='#';link.addEventListener('click',e=>{e.preventDefault();viewList(list);});links.append(link);}section.append(links);return section;}

function commitSearch(q){capture();if(q!==nav.current.query||nav.current.indexPrefix==='@saved'){push(scopeState(q));return true;}return false;}
function openEntry(id,{sense=0,fromSearch=false,query=draft}={}){
 if(!Number.isInteger(id)||!keys[id])return;
 clearTimeout(searchTimer);
 if(fromSearch){if(!commitSearch(query))capture();}else capture();
 let cur=nav.current;
 push(mkState(cur.query,id,sense,'article',cur.listScroll,0,cur.limit||60,cur.indexPrefix,cur.grammarTag));
 remember(id);if(mobile())$input.blur?.();renderState({focusEntry:true,scrollSense:!!sense});
}
function selectExample(q){$input.value=q;draft=q;resultLimit=60;commitSearch(q);renderState();$input.focus();}
function showResults(){
 capture();
 const prev=nav.states[nav.index-1];
 if(prev&&prev.query===draft&&prev.indexPrefix===nav.current.indexPrefix&&prev.grammarTag===nav.current.grammarTag&&prev.panel==='results'){direction(-1);return;}
 push(mkState(draft,null,0,'results',nav.current.listScroll,0,resultLimit,nav.current.indexPrefix,nav.current.grammarTag));renderState();
}
function resultMeta(r){
 if(r.kind==='exact'&&r.alias){const tg=[...new Set(engine.links(r.id).map(l=>keys[l[0]]))];return tg.length?'Nuoroda → '+tg.join(', '):'Nuoroda';}
 if(r.kind==='reference'||r.kind==='partialReference'){let ref=r.reasons.find(x=>x.type===r.kind);return (ref?keys[ref.from]+' → '+r.key:'')+(ref?.tags?.length?' · '+gt(ref.tags):'');}
 if(r.kind==='chain'){let chain=r.reasons.find(x=>x.type==='chain');return chain?'per '+keys[chain.via]+(chain.tags.length?' · '+gt(chain.tags):''):'';}
 if(r.kind==='fuzzy'){const f=r.reasons.find(x=>x.type==='fuzzy');return [f&&norm(f.matched)!==norm(r.key)?'„'+f.matched+'“':'',r.features.length?ft(r.features[0]):''].filter(Boolean).join(' · ');}
 if(r.features.length)return ft(r.features[0])+(r.features.length>1?' · +'+(r.features.length-1):'');
 return '';
}
__RESULT_PREVIEW__
function openAlphabet(prefix=''){
 capture();clearTimeout(searchTimer);$input.blur?.();
 push(mkState('',null,0,'results',0,0,60,prefix));renderState();
}
function openGrammar(tag='',prefix=''){
 capture();clearTimeout(searchTimer);$input.blur?.();
 push(mkState('',null,0,'results',0,0,60,prefix,tag));renderState();
}
function renderIndexToolbar(prefix,tag,info){
 const toolbar=el('div','alphabet-toolbar'),crumb=el('nav','alphabet-crumb');crumb.setAttribute('aria-label','Indekso kelias');
 const addSeparator=()=>crumb.append(el('span','alphabet-sep','›'));
 const here=label=>{const node=el('span','alphabet-current',label);node.setAttribute('aria-current','page');crumb.append(node);};
 const openLevel=part=>tag===null?openAlphabet(part):openGrammar(tag,part);
 crumb.append(button('Pradžia','alphabet-link',()=>{capture();push(mkState());renderState();}));addSeparator();
 if(tag!==null){
  const trail=[];
  if(dictionaryState==='ready'){let node=getSourceGrammar().node(tag);while(node&&node.key){trail.unshift(node);node=getSourceGrammar().node(node.parent);}}
  if(!trail.length&&!tag)here('Gramatinis indeksas');
  else{
   crumb.append(button('Gramatinis indeksas','alphabet-link',()=>openGrammar()));
   for(const [i,node] of trail.entries()){addSeparator();if(i===trail.length-1&&!prefix)here(node.label);else crumb.append(button(node.label,'alphabet-link',()=>openGrammar(node.key)));}
  }
 }else if(prefix)crumb.append(button('Indeksas','alphabet-link',()=>openAlphabet('')));
 else here('Indeksas');
 for(let i=1;i<=prefix.length;i++){
  const part=prefix.slice(0,i);addSeparator();
  if(i===prefix.length)here(part);else crumb.append(button(part,'alphabet-link',()=>openLevel(part)));
 }
 toolbar.append(crumb);
 if(prefix||tag){const up=button('↑ Aukštyn','smallbtn alphabet-up',()=>prefix?openLevel(prefix.slice(0,-1)):openGrammar(dictionaryState==='ready'?(getSourceGrammar().node(tag)?.parent||''):''));up.setAttribute('aria-label','Grįžti į aukštesnį indekso lygį');toolbar.append(up);}
 if(info)toolbar.append(el('div','alphabet-count',info.total.toLocaleString('lt-LT')+' įrašų'));
 $results.append(toolbar);
}
function renderIndexEntries(info,openLevel){
 // Keep the hierarchy available even before full articles finish downloading.
 if(info.entries.length){
  if(dictionaryState==='ready'){
   for(const id of info.entries){
    const article=el('article','index-entry article-body');article.dataset.entryId=String(id);article.setAttribute('aria-label',keys[id]);const bookmark=makeBookmark(keys[id]);bookmark.classList.add('saved-remove');article.classList.add('saved-entry');article.append(bookmark,safeArticle(id));$results.append(article);
   }
  }else if(dictionaryState==='error')$results.append(button('Bandyti dar kartą','more',loadDictionary));
  else $results.append(el('div','empty-copy','Įkeliami žodyno straipsniai…'));
 }
 if(info.groups.length){
  const grid=el('div','alphabet-grid');
  for(const group of info.groups){const b=button('','alphabet-group',()=>openLevel(group.prefix));b.dataset.prefix=group.prefix;b.setAttribute('aria-label',group.prefix+', '+group.count+' įrašų');b.append(el('span','alphabet-prefix',group.prefix),el('span','alphabet-count',String(group.count)));grid.append(b);}
  $results.append(grid);
 }
 $('resultCount').textContent=info.total+' įrašų';
}
function renderAlphabet(prefix){
 const info=getAlphabet().browse(prefix);
 renderIndexToolbar(prefix,null,info);renderIndexEntries(info,openAlphabet);
}
function renderGrammar(tag,prefix){
 if(dictionaryState!=='ready'){
  renderIndexToolbar(prefix,tag,null);
  if(dictionaryState==='error')$results.append(button('Bandyti dar kartą','more',loadDictionary));
  else $results.append(el('div','empty-copy','Įkeliami žodyno straipsniai…'));
  return;
 }
 const index=getSourceGrammar(),node=index.node(tag);
 if(node?.children){
  renderIndexToolbar('',tag,null);
  if(!tag)$results.append(el('div','grammar-intro','Gramatinės žymos iš originalių žodyno straipsnių.'));
  if(tag==='@group:nouns')$results.append(el('div','grammar-intro','Daiktavardžių grupės pagal originalių antraščių ir reikšmių gramatinę informaciją.'));
  for(const key of node.children){
   const item=index.node(key);
   const b=button('','result grammar-category',()=>openGrammar(key));b.dataset.grammarTag=key;
   const title=el('div','result-title'),labels=el('div','grammar-labels');
   labels.append(el('span','word',item.label),el('span','grammar-gloss',item.gloss));
   title.append(labels,el('span','alphabet-count',item.count.toLocaleString('lt-LT')));b.append(title);$results.append(b);
  }
  $('resultCount').textContent='';
 }else{
  const info=getGrammarAlphabet(tag).browse(prefix);renderIndexToolbar(prefix,tag,info);
  renderIndexEntries(info,part=>openGrammar(tag,part));
 }
}
function renderResults({keepScroll=false}={}){
 const old=$results.scrollTop;
 updateSearchControls();
 result=getSearch(draft);
 $results.replaceChildren();$('resultCount').textContent=draft?(result.total+' '+(result.total===1?'atitikmuo':'atitikmenų')):'';
 if(!draft.trim()){if(!$workspace.classList.contains('show-article')){if(nav.current.indexPrefix==='@saved')renderSavedList();else if(nav.current.grammarTag!==null)renderGrammar(nav.current.grammarTag,nav.current.indexPrefix);else if(nav.current.indexPrefix!==null)renderAlphabet(nav.current.indexPrefix);}if(keepScroll)$results.scrollTop=old;return;}
 if(!result.total){$results.append(el('div','empty-copy','Atitikmenų nerasta. Patikrinkite rašybą arba ieškokite trumpesnės žodžio dalies.'));return;}
 let group='';
 for(const r of result.results){
  if(group!==r.kind){group=r.kind;$results.append(el('div','group-label',GROUPS[group]));}
  const b=button('','result',()=>openEntry(r.id,{fromSearch:true}));b.dataset.entryId=String(r.id);b.dataset.kind=r.kind;
  if(nav.current.entryId===r.id){b.classList.add('selected');b.setAttribute('aria-current','true');}
  const title=el('div','result-title');title.append(el('span','word',r.key));
  b.append(title);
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
  if(s.query.trim()||s.indexPrefix!==null){$article.append(el('div','empty-article','Pasirinkite žodį'));return;}
  const wrap=el('div','welcome'),inner=el('div','welcome-inner');
  const faculty=el('a','faculty-credit');faculty.href='https://www.flf.vu.lt/institutai/arksi/struktura/kfk/lotynu-lietuviu-kalbu-zodynas';faculty.target='_blank';faculty.rel='noopener noreferrer';faculty.title='Originalus žodynas';const logo=el('img','faculty-logo');logo.src='assets/flf-logo.svg';logo.alt='Vilniaus universitetas – Filologijos fakultetas';logo.width=900;logo.height=400;faculty.append(logo);
  inner.append(faculty,el('h1','','Lotynų–lietuvių kalbų žodynas'),el('div','welcome-author','Kazimieras Kuzavinis'),el('div','welcome-edition','2-asis leidimas · 2007 m.'));
  inner.append(button('Abėcėlinis indeksas','welcome-alphabet',()=>openAlphabet('')),button('Gramatinis indeksas','welcome-alphabet',()=>openGrammar()),renderWordLists(),el('p','','Atsisiuntus visus žodyno duomenis, galima naudotis ir be interneto, jei naršyklė juos išsaugo.'));
  const install=button('Įdiegti programėlę','welcome-install');install.setAttribute('aria-haspopup','dialog');inner.append(install);
  const source=el('div','welcome-source');
  const about=button('© Autorių teisės ir licencijos','welcome-about',()=>$('aboutDialog').showModal());about.setAttribute('aria-haspopup','dialog');
  const credit=el('div','student-credit');credit.append('Neoficiali VU studento programėlė · ',el('span','project-name','Kuzavinis'),' · ',el('span','welcome-version','__APP_VERSION__'));
  source.append(credit,about);inner.append(source);
  wrap.append(inner);$article.append(wrap);return;
 }
 const id=s.entryId,k=keys[id], reading=el('div','reading');
 if(s.query.trim()){
  const crumb=el('nav','alphabet-crumb search-crumb');crumb.setAttribute('aria-label','Paieškos kelias');
  const current=el('span','alphabet-current',k);current.setAttribute('aria-current','page');
  const queryLink=button('','alphabet-link search-query-link',()=>showResults());queryLink.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>';queryLink.append(document.createTextNode('„'+s.query+'“'));queryLink.setAttribute('aria-label','Paieškos rezultatai: '+s.query);
  crumb.append(button('Pradžia','alphabet-link',()=>{capture();clearTimeout(searchTimer);push(mkState());renderState();}),el('span','alphabet-sep','›'),queryLink,el('span','alphabet-sep','›'),current);
  reading.append(crumb);
 }

 const tools=el('div','entry-tools');tools.append(makeBookmark(k));
 // Keep a visually hidden heading for accessible focus and article navigation.
 const h=el('h1','sr-only',k);h.tabIndex=-1;h.id='entryHeading';reading.append(h,tools);
 const links=engine.links(id),inlineTargets=new Set();
 if(dictionaryState==='ready'){
  const body=el('div','article-body primary-article');body.append(safeArticle(id));reading.append(body);
  // Expand reference-only articles in reading order, once per target.
  // Stop at substantive articles and prevent cycles.
  const visited=new Set([id]);
  function expandReferences(source){
   if(!engine.isAlias(source))return;
   const targets=new Map();
   for(const link of engine.links(source)){
    const target=link[0];
    if(visited.has(target)||typeof data.articles[target]!=='string')continue;
    if(!targets.has(target))targets.set(target,new Set());
    if(link[4])targets.get(target).add(link[4]);
   }
   for(const [target,senses] of targets){
    if(visited.has(target))continue;
    visited.add(target);
    const section=el('section','article-body inline-reference');
    section.dataset.referenceTarget=String(target);
    section.setAttribute('aria-label','Žodyno nuoroda: '+keys[target]);
    const bookmark=makeBookmark(keys[target]);bookmark.classList.add('inline-bookmark');section.append(bookmark,safeArticle(target));
    for(const b of section.querySelectorAll('b')){
     const match=/^\s*(\d+)\.\s*\p{L}/u.exec(b.textContent);
     if(match&&senses.has(Number(match[1])))b.classList.add('referenced-sense');
    }
    reading.append(section);inlineTargets.add(target);
    expandReferences(target);
   }
  }
  expandReferences(id);
 }else{
  const waiting=el('div','article-wait');waiting.setAttribute('role','status');
  if(dictionaryState==='loading'){waiting.append(el('span','data-spinner'),el('span','','Įkeliamas žodyno straipsnis…'));}
  else{waiting.append(el('span','','Žodyno straipsnių įkelti nepavyko.'),button('Bandyti dar kartą','smallbtn',loadDictionary));}
  reading.append(waiting);
 }
 const remainingLinks=links.filter(l=>!inlineTargets.has(l[0]));if(remainingLinks.length){
  const footer=el('section','ref-footer');footer.append(el('h3','','Susijusios žodyno nuorodos'));
  const seen=new Set();for(let l of remainingLinks){let sig=l[0]+':'+l[4];if(seen.has(sig))continue;seen.add(sig);const b=button(l[3]||keys[l[0]],'',()=>openEntry(l[0],{sense:l[4]}));b.title=l[2].length?gt(l[2]):'Žodyno nuoroda';footer.append(b);}reading.append(footer);
 }
 $article.append(reading);
}
function scrollToSense(s){
 if(!s.sense)return;
 const target=[...$article.querySelectorAll('.primary-article b')].find(x=>new RegExp('^\\s*'+s.sense+'\\.\\s*\\p{L}','u').test(x.textContent));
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
  capture();push(scopeState());renderState();return;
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
 clearTimeout(searchTimer);capture();push(scopeState());renderState();$input.focus();
});
$('searchForm').addEventListener('submit',e=>{
 e.preventDefault();clearTimeout(searchTimer);draft=$input.value;if(!draft.trim()&&nav.current.indexPrefix!==null)return;renderResults();
 if(result.results.length)openEntry(result.results[0].id,{fromSearch:true});
 else{commitSearch(draft);renderState();}
});
function backAction(){
 $input.blur?.();
 if(nav.canBack)direction(-1);
 else if($workspace.classList.contains('show-article'))showResults();
}
$('back').addEventListener('click',backAction);$('forward').addEventListener('click',()=>{$input.blur?.();direction(1);});
for(const surface of [$article,$results])surface.addEventListener('click',e=>{let link=e.target.closest('a[data-target]');if(link){e.preventDefault();openEntry(Number(link.dataset.target),{sense:Number(link.dataset.sense)||0});return;}let a=e.target.closest('a[data-abbr]');if(a){e.preventDefault();showAbbr(a);}});
for(const surface of [$article,$results])surface.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('a[data-abbr]')){e.preventDefault();showAbbr(e.target);}});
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
 dictionaryState='loading';resources.status('dictionary');refreshArticle();if(nav.current.indexPrefix!==null)renderResults({keepScroll:true});
 loadAttempt=resources.loadDictionary().then(articles=>{
  // The engine retains the same array object, so fill it in place.
  for(let i=0;i<articles.length;i++)data.articles[i]=articles[i];
  dictionaryState='ready';resources.status('ready');refreshArticle();if(nav.current.indexPrefix!==null&&!draft.trim())renderResults({keepScroll:true});
 }).catch(error=>{console.warn('Dictionary loading failed:',error);dictionaryState='error';resources.status('dictionary-error',loadDictionary);refreshArticle();if(nav.current.indexPrefix!==null&&!draft.trim())renderResults({keepScroll:true});}).finally(()=>{loadAttempt=null;});
 return loadAttempt;
}
renderState();
if(boot.submit&&draft.trim()&&result.results.length)openEntry(result.results[0].id,{fromSearch:true});
loadDictionary();
return {loadDictionary};
}
