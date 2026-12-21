// The manifest is deployed separately; its schema is the compatibility contract
// between an application release and a dictionary release.
export interface AssetInfo {
  path: string;
  compressedBytes: number;
  compressedSha: string;
  rawBytes: number;
  rawSha: string;
}

export interface AssetManifest {
  schemaVersion: 1;
  entryCount: number;
  index: AssetInfo;
  dictionary: AssetInfo;
  search: AssetInfo;
}

export const DATA_CACHE = 'kuzavinis-dictionary-v2';
const MANIFEST_CACHE = 'kuzavinis-dictionary-manifests-v1';

function isAsset(asset: AssetInfo): boolean {
  return (
    !!asset &&
    /^data\/[a-z0-9.-]+\.gz$/.test(asset.path) &&
    [asset.compressedBytes, asset.rawBytes].every(
      (size) => Number.isSafeInteger(size) && size > 0,
    ) &&
    [asset.compressedSha, asset.rawSha].every((hash) => /^[a-f0-9]{64}$/.test(hash))
  );
}

function validateManifest(manifest: AssetManifest): AssetManifest {
  if (
    manifest?.schemaVersion !== 1 ||
    !Number.isSafeInteger(manifest.entryCount) ||
    manifest.entryCount <= 0 ||
    ![manifest.index, manifest.dictionary, manifest.search].every(isAsset)
  ) {
    throw new Error('Nesutampa žodyno duomenų versijos.');
  }
  return manifest;
}

export async function openCache(name: string): Promise<Cache | null> {
  try {
    return await caches.open(name);
  } catch (error) {
    console.warn('Dictionary cache unavailable:', error);
    return null;
  }
}

export async function loadManifest(): Promise<AssetManifest> {
  // Unlike file contents, manifests remain specific to each deployment URL.
  // A preview can deliberately test a different compatible dictionary release.
  const url = new URL('./dictionary-manifest.json', location.href).href;
  const cache = await openCache(MANIFEST_CACHE);
  try {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error('Dictionary manifest unavailable: ' + response.status);
    }
    const manifest = validateManifest(await response.json());
    try {
      await cache?.put(url, new Response(JSON.stringify(manifest)));
    } catch (error) {
      console.warn('Dictionary manifest cache write failed:', error);
    }
    return manifest;
  } catch (error) {
    const cached = await cache?.match(url);
    if (cached) {
      return validateManifest(await cached.json());
    }
    throw error;
  }
}

// A synthetic Cache Storage key, never requested over the network. The full
// compressed hash identifies identical files across production and previews.
export function assetCacheKey(asset: AssetInfo): string {
  return new URL(
    '/.kuzavinis-dictionary/' + asset.compressedSha + '/' + asset.path,
    location.origin,
  ).href;
}

// Previous releases keyed files by deployment URL and isolated every preview.
// Find those bytes without downloading anything; callers must verify the hashes.
export async function* legacyAssetResponses(asset: AssetInfo): AsyncGenerator<Response> {
  for (const name of await caches.keys()) {
    if (!/^(?:preview-\d+-)?kuzavinis[-]data-v1$/.test(name)) {
      continue;
    }
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      if (new URL(request.url).pathname.endsWith('/' + asset.path)) {
        const response = await cache.match(request);
        if (response) {
          yield response;
        }
      }
    }
  }
}
