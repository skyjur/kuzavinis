/* PWA installation help — MIT (Kuzavinis contributors).
 * Standalone compatibility adapter; build generates docs/pwa-install.js.
 */
const PwaInstall = (() => {
 const copy = {
  en: {
    title: 'Install app',
    close: 'Close',
    install: 'Install now in this browser',
    os: 'Operating system',
    browser: 'Browser',
    language: 'Language',
    otherOS: 'Other / unknown',
    otherBrowser: 'Other / unknown',
    intro: 'Install this website for easy access from your home screen or app launcher.',
    fallback:
      'If the installation option is missing, open this page in a supported browser. Menu names may vary by version and language.',
    visual: 'Illustrated guide',
    platforms: {
      android: [
        'Android · Chrome',
        'Open the browser menu (⋮).',
        'Choose Add to home screen, then Install if offered.',
        'Confirm installation.',
      ],
      firefoxAndroid: [
        'Android · Firefox',
        'Open the Firefox menu (⋮).',
        'Choose Install or Add to Home Screen, if offered.',
        'Confirm the home screen addition.',
      ],
      samsung: [
        'Android · Samsung Internet',
        'Open the browser menu (☰).',
        'Choose Add page to → Home screen, or Install if offered.',
        'Confirm the addition.',
      ],
      androidOther: [
        'Android · Other browsers',
        'Open the browser menu and look for Install app or Add to Home screen.',
        'If neither is available, open this page in Chrome.',
      ],
      iosChrome: [
        'iPhone / iPad · Chrome',
        'Tap Share next to the address bar.',
        'Choose Add to Home Screen, if offered.',
        'Confirm with Add. If unavailable, open this page in Safari.',
      ],
      iosOther: [
        'iPhone / iPad · Other browsers',
        'Open Share or your browser menu.',
        'Look for Add to Home Screen.',
        'If unavailable, open this page in Safari and use Share → Add to Home Screen.',
      ],
      firefoxWindows: [
        'Windows · Firefox',
        'Look for the web app icon in the address bar.',
        'Select the option to add the site as an app, if available.',
        'If unavailable, use Chrome or Edge.',
      ],
      embedded: [
        'In-app browser',
        'Open the browser menu and choose Open in browser, if available.',
        'Use Safari on iPhone/iPad or Chrome on Android, then follow that browser’s installation instructions.',
      ],
      ios: [
        'iPhone / iPad · Safari',
        'Open this page in Safari and tap Share.',
        'Choose Add to Home Screen.',
        'If offered, enable Open as Web App, then tap Add.',
      ],
      chrome: [
        'Computer · Chrome',
        'Open the browser menu (⋮).',
        'Choose Cast, save, and share → Install page as app (or the install icon in the address bar).',
        'Confirm installation.',
      ],
      edge: [
        'Computer · Edge',
        'Open the browser menu (…).',
        'Choose Apps → Install this site as an app, or use the install icon in the address bar.',
        'Confirm installation.',
      ],
      mac: [
        'Mac · Safari',
        'Open the website in Safari.',
        'Choose Share → Add to Dock (if available).',
        'Confirm with Add.',
      ],
      other: [
        'Other browsers',
        'Look for Install app or Add to Home screen in the browser menu.',
        'If not available, try Chrome, Edge or Safari on a supported device.',
      ],
    },
  },
  lt: {
    title: 'Įdiegti programėlę',
    close: 'Uždaryti',
    install: 'Įdiegti šioje naršyklėje',
    os: 'Operacinė sistema',
    browser: 'Naršyklė',
    language: 'Kalba',
    otherOS: 'Kita / nežinoma',
    otherBrowser: 'Kita / nežinoma',
    intro:
      'Įdiekite svetainę kaip programėlę, kad galėtumėte ją lengvai atverti iš pradžios ekrano.',
    fallback:
      'Jei diegimo parinkties nėra, atverkite šį puslapį palaikomoje naršyklėje. Meniu pavadinimai gali skirtis pagal versiją ir kalbą.',
    visual: 'Vaizdinė instrukcija',
    platforms: {
      android: [
        'Android · Chrome',
        'Atverkite naršyklės meniu (⋮).',
        'Pasirinkite „Pridėti prie pagrindinio ekrano“, tada „Įdiegti“, jei siūloma.',
        'Patvirtinkite diegimą.',
      ],
      firefoxAndroid: [
        'Android · Firefox',
        'Atverkite „Firefox“ meniu (⋮).',
        'Pasirinkite „Įdiegti“ arba „Pridėti prie pradžios ekrano“, jei siūloma.',
        'Patvirtinkite pridėjimą.',
      ],
      samsung: [
        'Android · Samsung Internet',
        'Atverkite naršyklės meniu (☰).',
        'Pasirinkite „Add page to“ → „Home screen“ arba „Įdiegti“, jei siūloma.',
        'Patvirtinkite pridėjimą.',
      ],
      androidOther: [
        'Android · Kitos naršyklės',
        'Naršyklės meniu ieškokite „Įdiegti programą“ arba „Pridėti prie pradžios ekrano“.',
        'Jei parinkčių nėra, atverkite puslapį „Chrome“.',
      ],
      iosChrome: [
        'iPhone / iPad · Chrome',
        'Bakstelėkite „Bendrinti“ prie adreso juostos.',
        'Pasirinkite „Pridėti prie pradžios ekrano“, jei siūloma.',
        'Patvirtinkite pasirinkę „Pridėti“. Jei parinkties nėra, atverkite puslapį „Safari“.',
      ],
      iosOther: [
        'iPhone / iPad · Kitos naršyklės',
        'Atverkite bendrinimo arba naršyklės meniu.',
        'Ieškokite „Pridėti prie pradžios ekrano“.',
        'Jei parinkties nėra, atverkite puslapį „Safari“ ir rinkitės „Bendrinti“ → „Pridėti prie pradžios ekrano“.',
      ],
      firefoxWindows: [
        'Windows · Firefox',
        'Adreso juostoje ieškokite internetinės programėlės piktogramos.',
        'Pasirinkite pridėti svetainę kaip programėlę, jei ši parinktis yra.',
        'Jei parinkties nėra, naudokite „Chrome“ arba „Edge“.',
      ],
      embedded: [
        'Programėlės vidinė naršyklė',
        'Naršyklės meniu pasirinkite „Atverti naršyklėje“, jei siūloma.',
        'iPhone / iPad naudokite „Safari“, o Android – „Chrome“ ir vykdykite tos naršyklės diegimo nurodymus.',
      ],
      ios: [
        'iPhone / iPad · Safari',
        'Atverkite puslapį „Safari“ ir bakstelėkite „Bendrinti“.',
        'Pasirinkite „Pridėti prie pradžios ekrano“.',
        'Jei siūloma, įjunkite „Open as Web App“ ir bakstelėkite „Pridėti“.',
      ],
      chrome: [
        'Kompiuteris · Chrome',
        'Atverkite naršyklės meniu (⋮).',
        'Pasirinkite „Cast, save, and share“ → „Install page as app“ arba diegimo piktogramą adreso juostoje.',
        'Patvirtinkite diegimą.',
      ],
      edge: [
        'Kompiuteris · Edge',
        'Atverkite naršyklės meniu (…).',
        'Pasirinkite „Apps“ → „Install this site as an app“ arba diegimo piktogramą adreso juostoje.',
        'Patvirtinkite diegimą.',
      ],
      mac: [
        'Mac · Safari',
        'Atverkite svetainę „Safari“.',
        'Pasirinkite „Bendrinti“ → „Add to Dock“, jei ši parinktis yra.',
        'Patvirtinkite pasirinkę „Add“.',
      ],
      other: [
        'Kitos naršyklės',
        'Naršyklės meniu ieškokite „Įdiegti programą“ arba „Pridėti prie pradžios ekrano“.',
        'Jei tokios parinkties nėra, išbandykite „Chrome“, „Edge“ arba „Safari“ palaikomame įrenginyje.',
      ],
    },
  },
};
function detectEnvironment(nav = navigator) {
  const ua = nav.userAgent || '',
    platform = nav.userAgentData?.platform || nav.platform || '';
  const brands = (nav.userAgentData?.brands || []).map((x) => x.brand).join(' ');
  const os =
    /iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(platform) && nav.maxTouchPoints > 1)
      ? 'ios'
      : /Android/i.test(ua + ' ' + platform)
        ? 'android'
        : /CrOS|Chrome OS/i.test(ua + ' ' + platform)
          ? 'chromeos'
          : /Win/i.test(platform) || /Windows/i.test(ua)
            ? 'windows'
            : /Mac/i.test(platform + ' ' + ua)
              ? 'macos'
              : /Linux/i.test(platform + ' ' + ua)
                ? 'linux'
                : 'unknown';
  const browser = /FBAN|FBAV|Instagram|MicroMessenger|Line\/|; wv\)|WebView/i.test(ua)
    ? 'embedded'
    : /Edg(?:A|iOS)?\//i.test(ua) || /Microsoft Edge/i.test(brands)
      ? 'edge'
      : /SamsungBrowser/i.test(ua)
        ? 'samsung'
        : /Firefox|FxiOS/i.test(ua)
          ? 'firefox'
          : /OPR\/|OPiOS/i.test(ua)
            ? 'opera'
            : /Chrome\/|CriOS/i.test(ua) || /Google Chrome/i.test(brands)
              ? 'chrome'
              : /Safari\//i.test(ua) && /Version\//i.test(ua)
                ? 'safari'
                : /Chromium/i.test(ua + ' ' + brands)
                  ? 'chromium'
                  : 'unknown';
  const language = (nav.languages?.[0] || nav.language || 'en').toLowerCase();
  const locale =
    [...(nav.languages || []), nav.language || 'en']
      .map((x) => x.toLowerCase().split(/[-_]/)[0])
      .find((x) => copy[x]) || 'en';
  return { os, browser, language, locale, guide: guideFor(os, browser) };
}
function guideFor(os, browser) {
  let guide = 'other';
  if (browser === 'embedded') guide = 'embedded';
  else if (os === 'ios')
    guide = browser === 'safari' ? 'ios' : browser === 'chrome' ? 'iosChrome' : 'iosOther';
  else if (os === 'android')
    guide =
      { chrome: 'android', firefox: 'firefoxAndroid', samsung: 'samsung' }[browser] ||
      'androidOther';
  else if (browser === 'edge') guide = 'edge';
  else if (browser === 'chrome' || browser === 'chromium') guide = 'chrome';
  else if (os === 'macos' && browser === 'safari') guide = 'mac';
  else if (os === 'windows' && browser === 'firefox') guide = 'firefoxWindows';
  return guide;
}
const css = `
 .pwa-help{box-sizing:border-box;width:min(460px,calc(100% - 32px));max-height:85vh;overflow:auto;padding:0;border:1px solid var(--pwa-border,var(--line,#8885));border-radius:16px;background:var(--pwa-surface,var(--surface,Canvas));color:var(--pwa-text,var(--ink,CanvasText));font:inherit;box-shadow:0 12px 48px #0003}
 .pwa-help::backdrop{background:#0007}
 .pwa-help-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 20px;border-bottom:1px solid var(--pwa-border,var(--line,#8885))}
 .pwa-help h2{margin:0;font-size:1.15rem;line-height:1.3}
 .pwa-help-body{padding:18px 20px}
 .pwa-help p{margin:0 0 16px;line-height:1.5}
 .pwa-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:12px}.pwa-fields>div:last-child{grid-column:1/-1}
 .pwa-help label{display:block;font-weight:600;margin-bottom:6px}
 .pwa-help select{box-sizing:border-box;width:100%;padding:10px;border:1px solid var(--pwa-border,var(--line,#8888));border-radius:8px;font:inherit;background:var(--pwa-surface,var(--surface,Canvas));color:inherit}
 .pwa-visual{margin:16px 0;padding:14px;border:1px solid var(--pwa-border,var(--line,#8885));border-radius:11px;background:var(--pwa-surface,var(--surface,Canvas))}
 .pwa-visual-device{max-width:290px;margin:auto;border:2px solid currentColor;border-radius:12px;padding:8px;opacity:.94}
 .pwa-visual-phone{max-width:190px;border-radius:18px;padding:9px 7px}
 .pwa-visual-bar{display:flex;align-items:center;gap:6px;border-radius:6px;padding:4px;background:var(--pwa-border,var(--line,#8883))}
 .pwa-visual-address{height:8px;flex:1;background:currentColor;opacity:.22;border-radius:5px}
 .pwa-visual-action{min-width:32px;text-align:center;border:2px solid var(--pwa-accent,var(--accent,#456baf));color:var(--pwa-accent,var(--accent,#456baf));border-radius:7px;line-height:30px;font-weight:700;font-size:20px}
 .pwa-visual-arrow{text-align:center;color:var(--pwa-accent,var(--accent,#456baf));font-size:21px;line-height:1.3}
 .pwa-visual-menu{padding:9px 8px;border:2px solid var(--pwa-accent,var(--accent,#456baf));border-radius:7px;text-align:center;line-height:1.35;font-size:.85rem;font-weight:600;overflow-wrap:anywhere}
 .pwa-help ol{padding-left:24px;margin:18px 0;line-height:1.5}
 .pwa-help li+li{margin-top:8px}
 .pwa-help .pwa-note{font-size:.875rem;color:var(--pwa-muted,var(--muted,inherit));margin-bottom:0}
 .pwa-help button{cursor:pointer;font:inherit;color:inherit;background:transparent;border:1px solid var(--pwa-border,var(--line,#8888));border-radius:8px;min-height:44px;padding:8px 14px}
 .pwa-help button:focus-visible,.pwa-help select:focus-visible{outline:2px solid var(--pwa-accent,var(--accent,#456baf));outline-offset:3px}
 .pwa-help .pwa-close{font-size:1.25rem;min-width:44px;padding:0}
 .pwa-help .pwa-native{width:100%;font-weight:650;margin-bottom:18px;background:var(--pwa-accent,var(--accent,#456baf));color:var(--pwa-accent-text,var(--surface,#fff));border:0}
 .pwa-help [hidden]{display:none!important}
 .pwa-installed [data-pwa-install]{display:none!important}
 @media(display-mode:standalone){[data-pwa-install]{display:none!important}}
 `;
const osNames = {
  ios: 'iOS / iPadOS',
  android: 'Android',
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  chromeos: 'ChromeOS',
  unknown: '',
};
const browserNames = {
  chrome: 'Chrome',
  edge: 'Edge',
  safari: 'Safari',
  firefox: 'Firefox',
  samsung: 'Samsung Internet',
  opera: 'Opera',
  chromium: 'Chromium',
  embedded: 'In-app browser',
  unknown: '',
};
const choices = {
  ios: ['safari', 'chrome', 'edge', 'firefox', 'opera', 'embedded', 'unknown'],
  android: ['chrome', 'samsung', 'firefox', 'edge', 'opera', 'chromium', 'embedded', 'unknown'],
  windows: ['edge', 'chrome', 'firefox', 'opera', 'chromium', 'embedded', 'unknown'],
  macos: ['safari', 'chrome', 'edge', 'firefox', 'opera', 'chromium', 'embedded', 'unknown'],
  linux: ['chrome', 'firefox', 'edge', 'opera', 'chromium', 'embedded', 'unknown'],
  chromeos: ['chrome', 'chromium', 'firefox', 'edge', 'opera', 'embedded', 'unknown'],
  unknown: Object.keys(browserNames),
};

const actions = {
  lt: {
    android: 'Įdiegti / Pridėti prie ekrano',
    firefoxAndroid: 'Įdiegti / Pridėti prie ekrano',
    samsung: 'Add page to → Home screen',
    androidOther: 'Įdiegti / Pridėti prie ekrano',
    ios: 'Pridėti prie pradžios ekrano',
    iosChrome: 'Pridėti prie pradžios ekrano',
    iosOther: 'Pridėti prie pradžios ekrano',
    chrome: 'Install page as app',
    edge: 'Apps → Install this site as an app',
    mac: 'Add to Dock',
    firefoxWindows: 'Pridėti kaip programėlę',
    embedded: 'Atverti naršyklėje',
    other: 'Įdiegti programą',
  },
  en: {
    android: 'Install / Add to home screen',
    firefoxAndroid: 'Install / Add to Home Screen',
    samsung: 'Add page to → Home screen',
    androidOther: 'Install / Add to Home Screen',
    ios: 'Add to Home Screen',
    iosChrome: 'Add to Home Screen',
    iosOther: 'Add to Home Screen',
    chrome: 'Install page as app',
    edge: 'Apps → Install this site as an app',
    mac: 'Add to Dock',
    firefoxWindows: 'Add as a web app',
    embedded: 'Open in browser',
    other: 'Install app',
  },
};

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
