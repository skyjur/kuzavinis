// The two versioned data resources are stored by the application after validation.
// This worker only handles the small HTML shell, faculty logo and install assets so offline reload is possible.
const SHELL_CACHE='kuzavinis-shell-v1c40-search-refactor';
const SHELL_URL=new URL('./index.html',self.location.href).href;
const STATIC_URLS=['./assets/flf-logo.svg','./manifest.webmanifest','./assets/icon-192.png','./assets/icon-512.png','./assets/icon-maskable-512.png','./assets/apple-touch-icon.png'].map(path=>new URL(path,self.location.href).href);
const ROOT_URL=new URL('./',self.location.href).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(SHELL_CACHE);
 await cache.add(new Request(SHELL_URL,{cache:'reload'}));
 await Promise.all(STATIC_URLS.map(url=>cache.add(new Request(url,{cache:'reload'}))));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 // Leave older data caches untouched for other tabs and cached earlier builds.
 await Promise.all((await caches.keys()).filter(k=>k.startsWith('kuzavinis-shell-')&&k!==SHELL_CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 if(STATIC_URLS.includes(event.request.url)){
  event.respondWith((async()=>{try{const cache=await caches.open(SHELL_CACHE);const cached=await cache.match(event.request.url);if(cached)return cached;}catch{}return fetch(event.request);})());return;
 }
 if(event.request.mode!=='navigate')return;
 const u=new URL(event.request.url);u.search='';u.hash='';if(u.href!==ROOT_URL&&u.href!==SHELL_URL)return;
 event.respondWith((async()=>{
  let cache=null;try{cache=await caches.open(SHELL_CACHE);}catch{}
  const fallback=async()=>{try{return await cache?.match(SHELL_URL);}catch{return undefined;}};
  try{
   const response=await fetch(event.request);
   if(response.ok){try{await cache?.put(SHELL_URL,response.clone());}catch{}return response;}
   return await fallback()||response;
  }catch(error){return await fallback()||Response.error();}
 })());
});
