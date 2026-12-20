// Dictionary data is validated and cached independently by the application.
// This worker installs a complete, versioned HTML/CSS/JavaScript shell.
const SHELL_CACHE = 'kuzavinis-shell-__APP_VERSION__-__BUILD_ID__';
const SHELL_URL = new URL('./index.html', self.location.href).href;
const ROOT_URL = new URL('./', self.location.href).href;
const STATIC_URLS = [
  './app.js?v=__SCRIPT_HASH__',
  './app.css?v=__STYLE_HASH__',
  './assets/flf-logo.svg',
  './manifest.webmanifest',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png',
].map((path) => new URL(path, self.location.href).href);

self.addEventListener('install', (event) => {
  event.waitUntil(installShell());
});

async function installShell() {
  const cache = await caches.open(SHELL_CACHE);
  const requests = [SHELL_URL, ...STATIC_URLS].map((url) => new Request(url, { cache: 'reload' }));

  // addAll is atomic: a missing script or stylesheet must not activate a
  // worker that has only part of its corresponding offline application shell.
  await cache.addAll(requests);
  await self.skipWaiting();
}

self.addEventListener('activate', (event) => {
  event.waitUntil(activateShell());
});

async function activateShell() {
  const cacheNames = await caches.keys();
  const outdatedShells = cacheNames.filter(
    (name) => name.startsWith('kuzavinis-shell-') && name !== SHELL_CACHE,
  );
  await Promise.all(outdatedShells.map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function serveStaticResource(request) {
  try {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(request.url);
    if (cached) {
      return cached;
    }
  } catch {
    // Storage may be unavailable; an online request can still succeed.
  }
  return fetch(request);
}

async function serveNavigation(request) {
  // Always prefer the current online page. Do not overwrite an installed
  // offline HTML snapshot with HTML from a newer release: it could reference
  // resources that this worker has not installed.
  let response;
  try {
    response = await fetch(request);
    if (response.ok) {
      return response;
    }
  } catch {
    // The complete installed shell remains available offline.
  }

  try {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(SHELL_URL);
    if (cached) {
      return cached;
    }
  } catch {
    // No usable offline shell; return the original failure.
  }

  return response || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  if (STATIC_URLS.includes(request.url)) {
    event.respondWith(serveStaticResource(request));
    return;
  }

  if (request.mode !== 'navigate') {
    return;
  }

  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  if (url.href === ROOT_URL || url.href === SHELL_URL) {
    event.respondWith(serveNavigation(request));
  }
});
