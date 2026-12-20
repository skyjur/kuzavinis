/* PWA installation help — MIT (Kuzavinis contributors).
 * Standalone compatibility adapter; build generates docs/pwa-install.js.
 */
const PwaInstall = (() => {
 __PWA_GUIDE__;
 let api;
 function init({locale='auto',triggerSelector='[data-pwa-install]'}={}) {
  if(api) return api;
  const environment=detectEnvironment();
  let t=copy[locale] || copy[environment.locale];
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
  const style=node('style','',css);
  const dialog=node('dialog','pwa-help');dialog.setAttribute('aria-labelledby','pwa-help-title');dialog.setAttribute('lang',t===copy.lt?'lt':'en');
  const head=node('div','pwa-help-head'),title=node('h2','',t.title);title.id='pwa-help-title';
  const close=node('button','pwa-close','×');close.type='button';close.setAttribute('aria-label',t.close);head.append(title,close);
  const body=node('div','pwa-help-body'),intro=node('p','',t.intro),native=node('button','pwa-native',t.install);
  native.type='button';native.hidden=true;
  const fields=node('div','pwa-fields');
  const field=(id)=>{
   const wrap=node('div'),label=node('label'),select=node('select');
   select.id=id;label.setAttribute('for',id);wrap.append(label,select);fields.append(wrap);return {label,select};
  };
  const osField=field('pwa-help-os'),browserField=field('pwa-help-browser'),languageField=field('pwa-help-language');
  const osSelect=osField.select,browserSelect=browserField.select,languageSelect=languageField.select;
  const options=(select,items,value)=>{
   select.replaceChildren(...items.map(([key,name])=>{const option=node('option','',name);option.value=key;return option;}));
   select.value=value;
  };
  options(languageSelect,[['en','English'],['lt','Lietuvių']],t===copy.lt?'lt':'en');
  const steps=node('ol'),note=node('p','pwa-note',t.fallback);
  const visual=node('div','pwa-visual');visual.setAttribute('role','img');
  body.append(intro,native,fields,visual,steps,note);dialog.append(head,body);document.body.append(style,dialog);
  function setOS(value){options(osSelect,Object.entries(osNames).map(([k,v])=>[k,v||t.otherOS]),value);}
  function setBrowsers(value){
   const valid=choices[osSelect.value]||choices.unknown;
   options(browserSelect,valid.map(k=>[k,k==='embedded'?(t===copy.lt?'Vidinė naršyklė':'In-app browser'):browserNames[k]||t.otherBrowser]),valid.includes(value)?value:valid[0]);
  }
  let deferred=null,busy=false,installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  function refresh(){native.hidden=installed||!deferred||osSelect.value!==environment.os||browserSelect.value!==environment.browser;native.disabled=busy;}
  function render(){
   const key=guideFor(osSelect.value,browserSelect.value), lines=t.platforms[key];
   steps.replaceChildren(...lines.slice(1).map(s=>node('li','',s)));
   const mobile=osSelect.value==='android'||osSelect.value==='ios';
   const device=node('div','pwa-visual-device'+(mobile?' pwa-visual-phone':''));
   const bar=node('div','pwa-visual-bar'),address=node('span','pwa-visual-address');
   const icon=key.startsWith('ios')||key==='mac'?'↑':key==='samsung'?'☰':key==='edge'?'…':key==='firefoxWindows'?'⊕':'⋮';
   const action=node('span','pwa-visual-action',icon);
   const arrow=node('div','pwa-visual-arrow','↓');
   const menu=node('div','pwa-visual-menu',actions[t===copy.lt?'lt':'en'][key]);
   bar.append(address,action);device.append(bar,arrow,menu);visual.replaceChildren(device);
   visual.setAttribute('aria-label',t.visual+': '+lines[1]+' '+(lines[2]||''));
  }
  function updateLanguage(){
   t=copy[languageSelect.value]||copy.en;
   dialog.setAttribute('lang',languageSelect.value);
   title.textContent=t.title;close.setAttribute('aria-label',t.close);intro.textContent=t.intro;
   native.textContent=t.install;note.textContent=t.fallback;
   osField.label.textContent=t.os;browserField.label.textContent=t.browser;languageField.label.textContent=t.language;
   const os=osSelect.value,browser=browserSelect.value;
   setOS(os);setBrowsers(browser);render();refresh();
  }
  setOS(environment.os);setBrowsers(environment.browser);
  osSelect.addEventListener('change',()=>{setBrowsers(browserSelect.value);render();refresh();});
  browserSelect.addEventListener('change',()=>{render();refresh();});
  languageSelect.addEventListener('change',updateLanguage);updateLanguage();
  function markInstalled(){installed=true;deferred=null;document.body.classList.add('pwa-installed');refresh();if(dialog.open)dialog.close();}
  if(installed)markInstalled();
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();if(!installed){deferred=event;refresh();}});
  window.addEventListener('appinstalled',markInstalled);
  function open(){if(installed||dialog.open)return;refresh();dialog.showModal();}
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  native.addEventListener('click',async()=>{
   if(!deferred||busy||installed)return;
   const event=deferred;deferred=null;busy=true;refresh();
   try{
    // Browser prompts must start directly from this user gesture.
    await event.prompt();const choice=await event.userChoice;
    if(choice?.outcome==='accepted'&&dialog.open)dialog.close();
   }catch(error){ /* Keep manual instructions visible on failure. */ }
   finally{busy=false;refresh();}
  });
  document.addEventListener('click',event=>{if(event.target.closest?.(triggerSelector)){event.preventDefault();open();}});
  api=Object.freeze({open,isInstalled:()=>installed,environment:Object.freeze(environment)});
  return api;
 }
 return Object.freeze({init,detectEnvironment});
})();
