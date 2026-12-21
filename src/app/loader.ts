import '../styles/index.css';
import { mountApp } from './mountApp.tsx';
import { startApp } from './controller.ts';
import type { LoadStage } from '../features/dictionary/dictionary.ts';
import type { DictionaryData } from '../features/search/search.ts';
import { openBinaryIndex } from '../features/search/binary-index.ts';

import {
  DATA_CACHE,
  assetCacheKey,
  legacyAssetResponses,
  loadManifest,
  openCache,
  type AssetInfo,
  type AssetManifest,
} from './dictionary-assets.ts';

const sha256 = async (bytes) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
interface ReadOptions {
  allowDownload: boolean;
  onProgress: (bytes: number) => void;
}

async function downloadBytes(
  response: Response,
  asset: AssetInfo,
  onProgress: ReadOptions['onProgress'],
) {
  if (!response.body) {
    return response.arrayBuffer();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  // Fetch exposes decoded bytes if the server applies HTTP gzip encoding.
  const expected =
    response.headers.get('Content-Encoding') === 'gzip' ? asset.rawBytes : asset.compressedBytes;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      chunks.push(value);
      received += value.byteLength;
      onProgress(Math.min(asset.compressedBytes, (received * asset.compressedBytes) / expected));
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(chunks).arrayBuffer();
}

async function readAsset<T>(
  asset: AssetInfo,
  interpret: (raw: ArrayBuffer) => T,
  { allowDownload, onProgress }: ReadOptions,
): Promise<T> {
  const url = new URL(asset.path, location.href).href;
  const cache = await openCache(DATA_CACHE);
  const key = assetCacheKey(asset);
  async function decode(bytes) {
    // Some servers transparently decode Content-Encoding: gzip. Accept raw bytes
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
    return interpret(raw);
  }
  if (cache) {
    try {
      const response = await cache.match(key);
      if (response) {
        const value = await decode(await response.arrayBuffer());
        onProgress(asset.compressedBytes);
        return value;
      }
    } catch (error) {
      console.warn('Invalid cached dictionary data:', error);
      try {
        await cache.delete(key);
      } catch {}
    }
  }
  async function storeVerifiedBytes(bytes: ArrayBuffer) {
    try {
      await cache?.put(
        key,
        new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }),
      );
    } catch (error) {
      console.warn('Data cache write failed:', error);
    }
  }

  try {
    for await (const response of legacyAssetResponses(asset)) {
      try {
        const bytes = await response.arrayBuffer();
        const value = await decode(bytes);
        await storeVerifiedBytes(bytes);
        onProgress(asset.compressedBytes);
        return value;
      } catch (error) {
        console.warn('Invalid legacy dictionary data:', error);
      }
    }
  } catch (error) {
    console.warn('Could not inspect previous dictionary caches:', error);
  }
  if (!allowDownload) {
    throw new Error('Žodyno failas neišsaugotas.');
  }
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok)
    throw new Error('Nepavyko atsisiųsti žodyno duomenų (' + response.status + ').');
  const bytes = await downloadBytes(response, asset, onProgress);
  const value = await decode(bytes);
  await storeVerifiedBytes(bytes);
  onProgress(asset.compressedBytes);
  return value;
}
function readJsonAsset<T>(
  asset: AssetInfo,
  validate: (value: T) => boolean,
  options: ReadOptions,
): Promise<T> {
  return readAsset(
    asset,
    (raw) => {
      const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) as T;
      if (!validate(value)) throw new Error('Nesutampa žodyno duomenų versijos.');
      return value;
    },
    options,
  );
}
type ArticleMetadata = Omit<DictionaryData, 'articles' | 'searchIndex'> & { schemaVersion: number };

async function loadAllAssets(
  assets: AssetManifest,
  allowDownload: boolean,
  onProgress: (bytes: number) => void,
): Promise<DictionaryData> {
  let completed = 0;
  function options(asset: AssetInfo): ReadOptions {
    const previous = completed;
    completed += asset.compressedBytes;
    return { allowDownload, onProgress: (bytes) => onProgress(previous + bytes) };
  }

  const metadata = await readJsonAsset<ArticleMetadata>(
    assets.index,
    (x) =>
      x.schemaVersion === 3 &&
      Array.isArray(x.keys) &&
      x.keys.length === assets.entryCount &&
      Array.isArray(x.previews) &&
      x.previews.length === x.keys.length &&
      !!x.refs &&
      Array.isArray(x.aliases),
    options(assets.index),
  );
  const searchIndex = await readAsset(
    assets.search,
    (raw) => openBinaryIndex(raw, assets.dictionary.rawSha),
    options(assets.search),
  );
  if (
    searchIndex.header.articleCount !== metadata.keys.length ||
    (searchIndex.header.version === 2 &&
      searchIndex.header.objectIdentity !== metadata.objectIdentity)
  ) {
    throw new Error('Nesutampa žodyno duomenų versijos.');
  }
  const articles = await readJsonAsset<string[]>(
    assets.dictionary,
    (x) =>
      Array.isArray(x) &&
      x.length === metadata.keys.length &&
      x.every((a) => typeof a === 'string'),
    options(assets.dictionary),
  );
  return { ...metadata, searchIndex, articles };
}

export function bootstrap({ version }: { version: string }) {
  const license = document.querySelector('#aboutDialog .license-text').textContent;
  const ui = mountApp(document.getElementById('react-root'), { version, license });
  let assets: AssetManifest | undefined;
  let totalBytes = 0;
  let booting = false;
  function status(stage: LoadStage, retry?: () => void) {
    ui.update({ stage, retry: retry || null });
  }
  function download() {
    void start(Boolean(assets));
  }
  ui.update({
    onDownload: download,
    onAbout: () => (document.getElementById('aboutDialog') as HTMLDialogElement).showModal(),
  });

  async function start(allowDownload: boolean) {
    if (booting) {
      return;
    }
    booting = true;
    if (!assets) {
      try {
        assets = await loadManifest();
        totalBytes =
          assets.index.compressedBytes +
          assets.search.compressedBytes +
          assets.dictionary.compressedBytes;
        ui.update({ downloadBytes: totalBytes });
      } catch (error) {
        console.warn('Dictionary manifest unavailable:', error);
        booting = false;
        status('download-error');
        return;
      }
    }
    let percent = 0;
    if (allowDownload) {
      ui.update({ stage: 'downloading', downloadProgress: 0 });
    }
    let data: DictionaryData;
    try {
      data = await loadAllAssets(assets, allowDownload, (bytes) => {
        const next = Math.min(99, Math.floor((bytes / totalBytes) * 100));
        if (allowDownload && next !== percent) {
          percent = next;
          ui.update({ downloadProgress: percent });
        }
      });
    } catch (error) {
      booting = false;
      if (allowDownload) {
        console.warn('Dictionary download failed:', error);
        status('download-error');
      } else {
        status('download');
      }
      return;
    }
    // Only the explicit download action can fetch large dictionary files. Cached
    // resources have passed the same integrity checks before enabling the UI.
    ui.update({ boot: false, stage: 'ready' });
    startApp(
      data,
      { ui, status, loadDictionary: async () => data.articles },
      { changed: false, query: '', submit: false },
      version,
    );
  }
  void start(false);
  // The service worker caches the application shell for offline reloads. Data
  // caching remains independent; a failure to register does not block search.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker
      .register('./sw.js')
      .catch((error) => console.warn('Offline shell unavailable:', error));
  }
}
