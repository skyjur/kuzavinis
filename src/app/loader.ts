import '../styles/index.css';
import { mountApp } from './mountApp.tsx';
import { startApp } from './controller.ts';
import type { LoadStage } from '../features/dictionary/dictionary.ts';
import type { BootState } from '../features/navigation/browser-navigation.ts';
import type { DictionaryData } from '../features/search/search.ts';

// Versioned assets: the lightweight search index always completes first.
const DATA_CACHE = 'kuzavinis-data-v1';
const sha256 = async (bytes) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
interface AssetInfo {
  path: string;
  compressedBytes: number;
  compressedSha: string;
  rawBytes: number;
  rawSha: string;
}
interface AssetManifest {
  entryCount: number;
  index: AssetInfo;
  dictionary: AssetInfo;
}
async function readAsset(asset: AssetInfo, validate: (value) => boolean) {
  const url = new URL(asset.path, location.href).href;
  let cache = null;
  try {
    if ('caches' in globalThis) cache = await caches.open(DATA_CACHE);
  } catch (error) {
    console.warn('Data cache not available:', error);
  }
  async function decode(bytes) {
    // Some servers transparently decode Content-Encoding: gzip. Accept raw JSON
    // only if its independently known size and hash match too.
    let raw = bytes;
    if (
      bytes.byteLength === asset.compressedBytes &&
      (await sha256(bytes)) === asset.compressedSha
    ) {
      if (typeof DecompressionStream !== 'function')
        throw new Error('Naršyklė nepalaiko gzip išskleidimo.');
      raw = await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
      ).arrayBuffer();
    }
    if (raw.byteLength !== asset.rawBytes || (await sha256(raw)) !== asset.rawSha)
      throw new Error('Žodyno duomenys pažeisti.');
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    if (!validate(value)) throw new Error('Nesutampa žodyno duomenų versijos.');
    return value;
  }
  if (cache) {
    try {
      const response = await cache.match(url);
      if (response) return await decode(await response.arrayBuffer());
    } catch (error) {
      console.warn('Invalid cached data; will download again:', error);
      try {
        await cache.delete(url);
      } catch {}
    }
  }
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok)
    throw new Error('Nepavyko atsisiųsti žodyno duomenų (' + response.status + ').');
  const bytes = await response.arrayBuffer(),
    value = await decode(bytes);
  if (cache)
    try {
      await cache.put(
        url,
        new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }),
      );
    } catch (error) {
      console.warn('Data cache write failed:', error);
    }
  return value;
}
export function bootstrap({ version, assets }: { version: string; assets: AssetManifest }) {
  const $ = (id) => document.getElementById(id);
  const license = $('aboutDialog').querySelector('.license-text').textContent;
  const ui = mountApp($('react-root'), {
    version,
    license,
  });
  const input = $('query') as HTMLInputElement;
  const boot: BootState = { changed: false, query: '', submit: false };
  let booting = false;
  try {
    boot.query = new URLSearchParams(location.hash.slice(1)).get('q') || '';
  } catch {}
  function status(state: LoadStage, tryAgain?: () => void) {
    ui.update({ stage: state, retry: tryAgain || null });
  }
  function paintBoot(error = false) {
    ui.bootResults({ query: boot.query, error, onRetry: start });
  }
  function onInput(query) {
    boot.changed = true;
    boot.query = query;
    boot.submit = false;
    paintBoot($('dataStatus').dataset.stage === 'index-error');
  }
  function onSubmit(event) {
    event.preventDefault();
    boot.changed = true;
    boot.submit = !!boot.query.trim();
    paintBoot($('dataStatus').dataset.stage === 'index-error');
  }
  function onClear() {
    onInput('');
    input.focus();
  }
  function onShortcut(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      input.focus();
      input.select();
    }
  }
  ui.update({
    onInput,
    onSubmit,
    onClear,
    onAbout: () => ($('aboutDialog') as HTMLDialogElement).showModal(),
  });
  document.addEventListener('keydown', onShortcut);
  paintBoot();
  async function start() {
    if (booting) return;
    booting = true;
    status('index');
    paintBoot();
    let data: DictionaryData;
    try {
      data = await readAsset(
        assets.index,
        (x) =>
          x.schemaVersion === 2 &&
          Array.isArray(x.keys) &&
          x.keys.length === assets.entryCount &&
          Array.isArray(x.previews) &&
          x.previews.length === x.keys.length &&
          !!x.forms &&
          Array.isArray(x.features) &&
          !!x.refs &&
          Array.isArray(x.aliases),
      );
    } catch (error) {
      console.warn('Index loading failed:', error);
      booting = false;
      status('index-error', start);
      paintBoot(true);
      return;
    }
    document.removeEventListener('keydown', onShortcut);
    ui.update({ boot: false });
    data.articles = [];
    status('dictionary');
    startApp(
      data,
      {
        ui,
        status,
        loadDictionary: () =>
          readAsset(
            assets.dictionary,
            (x) =>
              Array.isArray(x) &&
              x.length === data.keys.length &&
              x.every((a) => typeof a === 'string'),
          ),
      },
      boot,
      version,
    );
  }
  start();
  // The service worker caches the application shell for offline reloads. Data
  // caching remains independent; a failure to register does not block search.
  // The URL is relative to the deployed page, not this source module.
  if ('serviceWorker' in navigator && location.protocol !== 'file:')
    navigator.serviceWorker
      .register('./sw.js')
      .catch((error) => console.warn('Offline shell unavailable:', error));
}
