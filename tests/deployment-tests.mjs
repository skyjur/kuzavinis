import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { openBinaryIndex } from '../src/features/search/binary-index.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const readJson = (path) => JSON.parse(read(path));

test('deployment preserves dictionary counts and separate data assets', () => {
  const assets = readJson('../src/search-asset-manifest.json');
  function readAsset(asset) {
    return JSON.parse(gunzipSync(readFileSync(new URL('../docs/' + asset.path, import.meta.url))));
  }
  const index = readAsset(assets.index);
  const articles = readAsset(assets.dictionary);
  assert.equal(articles.length, 34119);
  assert.equal(index.keys.length, 34119);
  assert.equal(index.forms, undefined);
  assert.equal(index.features, undefined);
  const binary = openBinaryIndex(
    gunzipSync(readFileSync(new URL('../docs/' + assets.search.path, import.meta.url))),
    assets.dictionary.rawSha,
  );
  assert.equal(binary.header.articleCount, 34119);
  assert.ok(binary.exact('est'));
  assert.doesNotMatch(read('../docs/index.html'), /"articles":\[/);
});

test('deployment includes legal notices, manifest and original licence', () => {
  const html = read('../docs/index.html');
  assert.match(html, /Copyright \(c\) 2026 ZodynasApp contributors \(now Kuzavinis contributors\)/);
  assert.match(html, /<title>Kuzavinis ·/);
  assert.doesNotMatch(html, /__MIT_LICENSE__|__APP_VERSION__/);
  const manifest = readJson('../docs/manifest.webmanifest');
  assert.equal(manifest.short_name, 'Kuzavinis');
  assert.match(manifest.name, /^Kuzavinis/);
  assert.equal(manifest.id, './');
  assert.equal(read('../docs/LICENSE'), read('../LICENSE'));
});

test('React runtime dependencies have distributed licence notices', () => {
  const versions = readJson('../package.json').dependencies;
  const notices = read('../docs/THIRD_PARTY_LICENSES.md');
  for (const dependency of ['react', 'react-dom']) {
    assert.ok(notices.includes(`## ${dependency} - ${versions[dependency]} (MIT)`));
  }
  assert.match(notices, /## scheduler - .+ \(MIT\)/);
  assert.match(notices, /Permission is hereby granted/);
  assert.match(read('../docs/app.js'), /Bundled React dependencies: see THIRD_PARTY_LICENSES\.md/);
  assert.doesNotMatch(read('../docs/app.js'), /process\.env\.NODE_ENV/);
  assert.doesNotMatch(read('../docs/app.js'), /const PwaInstall =/);
  assert.match(read('../docs/pwa-install.js'), /const PwaInstall =/);
});

test('service worker registration stays relative to the deployment page', () => {
  const script = read('../docs/app.js');
  assert.match(script, /\.register\(['"`]\.\/sw\.js['"`]\)/);
});

test('dictionary release metadata is published independently of the app bundle', () => {
  const assets = readJson('../src/search-asset-manifest.json');
  assert.deepEqual(readJson('../docs/dictionary-manifest.json'), assets);
  const script = read('../docs/app.js');
  assert.match(script, /dictionary-manifest\.json/);
  for (const asset of [assets.index, assets.dictionary, assets.search]) {
    assert.ok(!script.includes(asset.compressedSha));
    assert.ok(!script.includes(asset.path));
  }
});
