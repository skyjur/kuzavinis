const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const web = path.resolve(__dirname, '../docs');
const script = fs.readFileSync(path.join(web, 'sw.js'), 'utf8');
const page = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
const base = 'https://example.test/kuzavinis/';
const scriptUrl = new URL(page.match(/<script src="([^"]+)"/)[1], base).href;
const styleUrl = new URL(page.match(/<link rel="stylesheet" href="([^"]+)"/)[1], base).href;

function createWorkerHarness() {
  const handlers = {};
  const storage = new Map();
  let offline = false;
  let missingUrl = null;
  let onlineShell = 'initial shell';
  let claimed = false;
  let skipped = false;

  async function fetch(request) {
    if (offline) {
      throw new Error('offline');
    }
    const url = typeof request === 'string' ? request : request.url;
    if (url === missingUrl) {
      return new Response('missing', { status: 404 });
    }
    if (url === base || url === base + 'index.html') {
      return new Response(onlineShell);
    }
    return new Response(url);
  }

  function createCache() {
    const resources = new Map();
    return {
      async addAll(requests) {
        const responses = await Promise.all(requests.map(fetch));
        if (responses.some((response) => !response.ok)) {
          throw new Error('incomplete shell');
        }
        for (let i = 0; i < requests.length; i++) {
          resources.set(requests[i].url, responses[i]);
        }
      },
      async match(url) {
        return resources.get(url)?.clone();
      },
    };
  }

  const caches = {
    async open(name) {
      if (!storage.has(name)) {
        storage.set(name, createCache());
      }
      return storage.get(name);
    },
    async keys() {
      return [...storage.keys()];
    },
    async delete(name) {
      return storage.delete(name);
    },
  };
  const self = {
    location: { href: base + 'sw.js' },
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
    skipWaiting: async () => {
      skipped = true;
    },
    clients: {
      claim: async () => {
        claimed = true;
      },
    },
  };

  vm.runInNewContext(script, { self, caches, fetch, URL, Request, Response });

  return {
    storage,
    caches,
    setOffline: (value) => {
      offline = value;
    },
    setOnlineShell: (value) => {
      onlineShell = value;
    },
    setMissingUrl: (value) => {
      missingUrl = value;
    },
    isActivated: () => claimed && skipped,
    hasSkippedWaiting: () => skipped,
    async lifecycle(type) {
      let job;
      handlers[type]({ waitUntil: (promise) => (job = promise) });
      return job;
    },
    async request(url, mode = 'navigate', method = 'GET') {
      let job;
      handlers.fetch({
        request: { url, mode, method },
        respondWith: (promise) => (job = promise),
      });
      return job;
    },
  };
}

test('install and activate preserve dictionary data and pre-cache all shell files', async () => {
  const worker = createWorkerHarness();
  await worker.caches.open('kuzavinis-data-v1');
  await worker.caches.open('kuzavinis-shell-old');
  await worker.lifecycle('install');
  await worker.lifecycle('activate');
  assert.ok(worker.isActivated());
  assert.ok(worker.storage.has('kuzavinis-data-v1'));
  assert.ok(!worker.storage.has('kuzavinis-shell-old'));

  worker.setOffline(true);
  for (const url of [scriptUrl, styleUrl, base + 'assets/flf-logo.svg']) {
    assert.equal(await (await worker.request(url, 'no-cors')).text(), url);
  }
  assert.equal(await (await worker.request(base)).text(), 'initial shell');
  assert.equal(await worker.request(base + 'data/dictionary.json.gz', 'cors'), undefined);
  assert.equal(await worker.request(scriptUrl, 'cors', 'POST'), undefined);
});

test('online navigation does not replace the complete installed offline snapshot', async () => {
  const worker = createWorkerHarness();
  await worker.lifecycle('install');
  await worker.lifecycle('activate');
  worker.setOnlineShell('new release HTML');
  assert.equal(await (await worker.request(base)).text(), 'new release HTML');

  worker.setOffline(true);
  assert.equal(await (await worker.request(base + 'index.html')).text(), 'initial shell');
  assert.equal(await (await worker.request(scriptUrl, 'no-cors')).text(), scriptUrl);
  assert.equal(await (await worker.request(styleUrl, 'no-cors')).text(), styleUrl);
});

test('a missing JavaScript or stylesheet prevents an incomplete shell from activating', async () => {
  for (const url of [scriptUrl, styleUrl]) {
    const worker = createWorkerHarness();
    await worker.caches.open('kuzavinis-shell-old');
    worker.setMissingUrl(url);
    await assert.rejects(worker.lifecycle('install'), /incomplete shell/);
    assert.equal(worker.hasSkippedWaiting(), false);
    assert.ok(worker.storage.has('kuzavinis-shell-old'));
  }
});
