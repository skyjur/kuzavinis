import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const page = read('docs/index.html');
const worker = read('docs/sw.js');

function resourceHash(content) {
  return createHash('sha256').update(content).digest('hex').slice(0, 16);
}

test('HTML links to standalone content-versioned JavaScript and CSS', () => {
  const scriptHash = resourceHash(read('docs/app.js'));
  const styleHash = resourceHash(read('docs/app.css'));

  assert.ok(page.includes(`<script src="app.js?v=${scriptHash}"></script>`));
  assert.ok(page.includes(`href="app.css?v=${styleHash}"`));
  assert.doesNotMatch(page, /<style\b|<script>/i);
  assert.doesNotMatch(page, /__(?:APP_VERSION|STYLE_HASH|SCRIPT_HASH|MIT_LICENSE|CODE)__/);
  assert.equal(read('docs/app.css'), read('src/styles.css'));
  assert.ok(page.includes('Copyright (c) 2026 ZodynasApp contributors'));
});

test('the offline worker pre-caches the exact resource URLs referenced by HTML', () => {
  const scriptUrl = page.match(/src="(app\.js\?v=[a-f0-9]+)"/)[1];
  const styleUrl = page.match(/href="(app\.css\?v=[a-f0-9]+)"/)[1];
  assert.ok(worker.includes(`'./${scriptUrl}'`));
  assert.ok(worker.includes(`'./${styleUrl}'`));

  const version = page.match(/class="welcome-version">([^<]+)</)[1];
  assert.ok(worker.includes(`kuzavinis-shell-${version}`));
  assert.ok(read('docs/app.js').includes(version));
});
