const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const script=fs.readFileSync(require('node:path').join(__dirname,'../docs/pwa-install.js'),'utf8');
class Node {
 constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this.className='';this.value='';this.attrs={};this.classList={add:c=>this.className+=' '+c};}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(k,f){(this.handlers[k]??=[]).push(f);}
 async fire(k,event={}){await Promise.all((this.handlers[k]||[]).map(f=>f({target:this,preventDefault(){},...event})));}
 showModal(){this.open=true;}
 close(){this.open=false;}
 closest(s){return s===this.selector?this:null;}
 find(f){if(f(this))return this;for(const c of this.children){const found=c.find(f);if(found)return found;}}
}
const ios={userAgent:'Mozilla/5.0 (iPhone) Version/26.0 Mobile Safari/604.1',platform:'iPhone',language:'lt-LT'};
const android={userAgent:'Mozilla/5.0 (Linux; Android 15) Chrome/133.0 Mobile Safari/537.36',platform:'Linux armv8l',languages:['en-US']};
function harness(nav=android,standalone=false){
 const doc=new Node('document');doc.body=new Node('body');doc.append(doc.body);doc.createElement=t=>new Node(t);
 const win=new Node('window'),ctx={document:doc,window:win,navigator:nav,matchMedia:()=>({matches:standalone})};
 const module=vm.runInNewContext(script+'\nPwaInstall;',ctx);
 return {doc,win,module,find:id=>doc.find(n=>n.id===id),cls:c=>doc.find(n=>n.className.split(' ').includes(c))};
}
test('detects operating system, browser, language and appropriate guide',()=>{
 const {module}=harness();
 const cases=[
  [ios,'ios','safari','lt','ios'],
  [{...ios,userAgent:'iPhone CriOS/133 Mobile Safari/604.1'},'ios','chrome','lt','iosChrome'],
  [{userAgent:'Macintosh Version/18.0 Safari/605.1',platform:'MacIntel',maxTouchPoints:5},'ios','safari','en','ios'],
  [android,'android','chrome','en','android'],
  [{...android,userAgent:'Android 15 Firefox/130'},'android','firefox','en','firefoxAndroid'],
  [{...android,userAgent:'Android Chrome/130 SamsungBrowser/25'},'android','samsung','en','samsung'],
  [{...android,userAgent:'Android Chrome/130 Instagram'},'android','embedded','en','embedded'],
  [{platform:'Win32',userAgent:'Windows Chrome/130 Edg/130',languages:['fr-FR','lt-LT']},'windows','edge','lt','edge'],
  [{platform:'Win32',userAgent:'Windows Firefox/150',language:'fr-FR'},'windows','firefox','en','firefoxWindows'],
  [{platform:'MacIntel',userAgent:'Macintosh Version/26.0 Safari/605.1'},'macos','safari','en','mac'],
  [{platform:'Linux x86_64',userAgent:'CrOS Chrome/130'},'chromeos','chrome','en','chrome'],
  [{userAgent:'unknown',language:'ja-JP'},'unknown','unknown','en','other']
 ];
 for(const [nav,os,browser,locale,guide] of cases){const result=module.detectEnvironment(nav);assert.equal(result.os,os);assert.equal(result.browser,browser);assert.equal(result.locale,locale);assert.equal(result.guide,guide);}
});
test('three selectors default to detected environment and change text and schematic',async()=>{
 const h=harness(ios),controller=h.module.init(),os=h.find('pwa-help-os'),browser=h.find('pwa-help-browser'),language=h.find('pwa-help-language');
 assert.equal(os.value,'ios');assert.equal(browser.value,'safari');assert.equal(language.value,'lt');
 controller.open();assert.equal(h.cls('pwa-help').open,true);assert.match(h.cls('pwa-visual-menu').textContent,/Pridėti/);
 os.value='android';await os.fire('change');assert.equal(browser.value,'chrome');
 browser.value='firefox';await browser.fire('change');language.value='en';await language.fire('change');
 assert.equal(h.cls('pwa-help').attrs.lang,'en');assert.equal(os.value,'android');assert.equal(browser.value,'firefox');
 assert.match(h.cls('pwa-visual-menu').textContent,/Install/);assert.match(h.cls('pwa-help-body').find(n=>n.tagName==='ol').children[0].textContent,/Firefox/);
 assert.equal(h.module.init(),controller);
});
test('native prompt only shown for detected device and consumed on dismissal',async()=>{
 const h=harness(),controller=h.module.init(),native=h.cls('pwa-native');
 const trigger=new Node('button');trigger.selector='[data-pwa-install]';await h.doc.fire('click',{target:trigger});assert.equal(h.cls('pwa-help').open,true);assert.equal(native.hidden,true);
 let prevented=false,prompts=0;await h.win.fire('beforeinstallprompt',{preventDefault(){prevented=true},prompt:async()=>{prompts++},userChoice:Promise.resolve({outcome:'dismissed'})});
 assert.ok(prevented);assert.equal(native.hidden,false);
 const os=h.find('pwa-help-os');os.value='ios';await os.fire('change');assert.equal(native.hidden,true);
 os.value='android';await os.fire('change');assert.equal(native.hidden,false);
 await native.fire('click');assert.equal(prompts,1);assert.equal(native.hidden,true);assert.equal(h.cls('pwa-help').open,true);
 await h.win.fire('appinstalled');assert.equal(controller.isInstalled(),true);assert.equal(h.cls('pwa-help').open,false);assert.match(h.doc.body.className,/pwa-installed/);
});
test('installed mode suppresses help',()=>{const h=harness(ios,true),controller=h.module.init();controller.open();assert.equal(controller.isInstalled(),true);assert.ok(!h.cls('pwa-help').open);});
