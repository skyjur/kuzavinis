import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const buildInfo = JSON.parse(readFileSync('docs/build-info.json', 'utf8'));
const runtimeAssets = JSON.parse(readFileSync('src/search-asset-manifest.json', 'utf8'));
const indexAsset = `**/${runtimeAssets.search.path}`;
const dictionaryAsset = `**/${runtimeAssets.dictionary.path}`;

function result(page, word) {
  return page.locator('#results .result').filter({
    has: page.getByText(word, { exact: true }).and(page.locator('.word')),
  });
}

async function expectStage(page, stage) {
  await expect(page.locator('#dataStatus')).toHaveAttribute('data-stage', stage);
}

async function openReady(page, url = './') {
  await page.goto(url);
  const status = page.locator('#dataStatus');
  await expect(status).toHaveAttribute('data-stage', /^(download|ready)$/);
  if ((await status.getAttribute('data-stage')) === 'download') {
    await page.getByRole('button', { name: /Atsisiųsti žodyno failus/ }).click();
  }
  await expectStage(page, 'ready');
}

async function search(page, word) {
  await page.locator('#query').fill(word);
}

async function expectArticle(page, word, content) {
  await expect(page.locator('#entryHeading')).toHaveText(word);
  await expect(page.locator('#article .primary-article')).toContainText(content);
}

function deferred() {
  let release;
  const promise = new Promise((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

test('first visit downloads nothing until consent and unlocks all controls together', async ({
  page,
}) => {
  const requests = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/data/')) requests.push(request.url());
  });
  const dictionary = deferred();
  await page.route(dictionaryAsset, async (route) => {
    await dictionary.promise;
    await route.continue();
  });
  try {
    await page.goto('./');
    await expectStage(page, 'download');
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await expect(page.locator('#query')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Abėcėlinis indeksas' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Gramatinis indeksas' })).toBeDisabled();
    await expect(page.locator('#historyBtn')).toBeDisabled();
    await page.locator('#bootAbout').click();
    await expect(page.locator('#aboutDialog')).toBeVisible();
    await page.locator('#aboutClose').click();
    expect(requests).toEqual([]);

    const bytes = Object.values(runtimeAssets)
      .filter((asset) => asset?.compressedBytes)
      .reduce((sum, asset) => sum + asset.compressedBytes, 0);
    const size = new Intl.NumberFormat('lt-LT', { maximumFractionDigits: 1 }).format(bytes / 1e6);
    await page.getByRole('button', { name: `Atsisiųsti žodyno failus (${size} MB)` }).click();
    await expectStage(page, 'downloading');
    await expect(page.locator('#dictionaryProgress')).toHaveAttribute('value', /^(8[0-9]|9[0-9])$/);
    await expect(page.locator('#query')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Abėcėlinis indeksas' })).toBeDisabled();
    dictionary.release();
    await expectStage(page, 'ready');
    await expect(page.getByText('Žodynas paruoštas darbui!')).toBeVisible();
    await expect(page.locator('#query')).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Abėcėlinis indeksas' })).toBeEnabled();
    expect(requests).toHaveLength(3);
    await search(page, 'amo');
    await result(page, 'amo').click();
    await expectArticle(page, 'amo', 'myl');
  } finally {
    dictionary.release();
  }
});

test('offline first visit without data stays disabled', async ({ page, context }) => {
  await page.goto('./');
  await expectStage(page, 'download');
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.reload();
  await expectStage(page, 'download');
  await expect(page.locator('#query')).toBeDisabled();
  await expect(page.getByRole('button', { name: /Atsisiųsti žodyno failus/ })).toBeVisible();
});

test('compact grammatical readings group alternatives without an expansion control', async ({
  page,
}) => {
  await openReady(page);
  await search(page, 'puellae');
  const puella = result(page, 'puella');
  const morphology = puella.locator('.result-match .grammar-tag');
  await expect(morphology).toHaveText('gen./dat. sg.; nom./voc. pl.');
  await expect(morphology).toHaveAttribute('title', /genetivus/);
  await expect(page.locator('#results .result-grammar-toggle')).toHaveCount(0);
  await expect(page.locator('#results button[aria-expanded]')).toHaveCount(0);
  await expect(page.locator('#query')).toHaveValue('puellae');
  await puella.click();
  await expectArticle(page, 'puella', 'merg');
});

test('all search match types appear in one ranked list without group headings', async ({
  page,
}) => {
  await openReady(page);
  await search(page, 'amare');
  await expect(result(page, 'amare')).toHaveAttribute('data-kind', 'exact');
  await expect(result(page, 'amo')).toHaveAttribute('data-kind', 'morphology');
  await expect(result(page, 'amarus')).toHaveAttribute('data-kind', 'morphology');
  await expect(page.locator('#results .result').first()).toHaveAttribute('data-kind', 'exact');
  await expect(page.locator('#results .group-label')).toHaveCount(0);
});

test('search previews, morphology, references, and navigation', async ({ page }) => {
  await openReady(page);
  await search(page, 'puellārum');
  await expect(result(page, 'puella')).toHaveAttribute('data-kind', 'morphology');
  await expect(result(page, 'puella').locator('.result-match .grammar-tag')).toHaveText('gen. pl.');
  await result(page, 'puella').click();
  await expectArticle(page, 'puella', 'merg');
  await page.locator('#back').click();
  await expect(result(page, 'puella')).toBeVisible();
  await page.locator('#forward').click();
  await expectArticle(page, 'puella', 'merg');
  await search(page, 'fui');
  await expect(result(page, 'prosum')).toHaveCount(0);
  await expect(result(page, 'sum')).toBeVisible();
  await search(page, 'est');
  await expect(result(page, 'sum')).toHaveAttribute('data-kind', 'morphology');
  await expect(result(page, 'sum')).toContainText('ind. praes. act. 3 sg.');
  const sum = result(page, 'sum');
  await expect(sum.locator('.result-title .word')).toHaveText('sum');
  await expect(sum.locator('.result-title .grammar-tag')).toHaveText('v. intr.');
  await expect(sum.locator('.result-match .match-word')).toHaveText('est');
  await expect(sum.locator('.result-match .grammar-tag')).not.toContainText('v. ');
  await expect(sum.locator('.path-arrow')).toHaveCount(0);
  await expect(sum.getByText('sum', { exact: true })).toHaveCount(1);
  await search(page, 'eram');
  await expect(sum.locator('.result-match .match-word')).toHaveText('eram');
  await expect(sum.locator('.result-match')).toContainText('ind. imperf. act. 1 sg.');
  await search(page, 'fui');
  await expect(sum.locator('.result-match .match-word')).toHaveText('fui');
  await expect(sum.locator('.path-arrow')).toHaveCount(0);
  // A real dictionary redirect still points onward to a different article.
  const alias = result(page, 'fui');
  await expect(alias.locator('.result-path .match-word')).toHaveText('sum');
  await expect(alias.locator('.result-path .path-arrow')).toHaveCount(1);
  await result(page, 'fui').click();
  await expectArticle(page, 'fui', 'fuī');
  await expect(page.locator('.inline-reference')).toHaveCount(1);
  await expect(page.locator('.inline-reference')).toContainText('sum, esse, fuī');
  for (const typo of ['amvai', 'puellra']) {
    await search(page, typo);
    await expect(page.locator('#results .empty-copy')).toContainText('Atitikmenų nerasta');
    await expect(page.locator('#results .result')).toHaveCount(0);
  }
  await page.locator('#historyBtn').click();
  await expect(page.locator('#historyDialog')).toBeVisible();
  await expect(page.locator('#historyList')).toContainText('fui');
  await page.locator('#historyClose').click();
  await page.locator('#clear').click();
  await expect(page.locator('.welcome-version')).toHaveText(buildInfo.displayVersion);
  await page.locator('.welcome-about').click();
  for (const notice of [
    'Skaitmeninis leidimas © Vilniaus universitetas',
    'MIT licencija',
    'CC BY-SA 3.0',
    'VU logotipas',
  ]) {
    await expect(page.locator('#aboutDialog')).toContainText(notice);
  }
  await page.locator('#aboutClose').click();
  await page.getByRole('button', { name: 'Įdiegti programėlę' }).click();
  await expect(page.locator('.pwa-help')).toBeVisible();
  await page.locator('#pwa-help-os').selectOption('android');
  await expect(page.locator('#pwa-help-browser')).toHaveValue('chrome');
  await page.locator('.pwa-close').click();
  await expect(page.locator('.pwa-help')).not.toBeVisible();
});

test('download errors can be retried without re-fetching validated files', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/data/')) requests.push(request.url());
  });
  await page.route(indexAsset, (route) => route.abort(), { times: 1 });
  await page.route(dictionaryAsset, (route) => route.abort(), { times: 1 });
  await page.goto('./');
  await expectStage(page, 'download');
  await page.getByRole('button', { name: /Atsisiųsti žodyno failus/ }).click();
  await expectStage(page, 'download-error');
  await expect(page.locator('#query')).toBeDisabled();
  await page.getByRole('button', { name: /Bandyti dar kartą/ }).click();
  await expectStage(page, 'download-error');
  await expect(page.locator('#query')).toBeDisabled();
  await page.getByRole('button', { name: /Bandyti dar kartą/ }).click();
  await expectStage(page, 'ready');
  expect(requests.filter((url) => url.includes(runtimeAssets.index.path))).toHaveLength(1);
  expect(requests.filter((url) => url.includes(runtimeAssets.search.path))).toHaveLength(2);
  expect(requests.filter((url) => url.includes(runtimeAssets.dictionary.path))).toHaveLength(2);
  await search(page, 'amo');
  await result(page, 'amo').click();
  await expectArticle(page, 'amo', 'myl');
});

test('alphabet and grammar indexes navigate and restore article lists', async ({ page }) => {
  await openReady(page);
  await page.getByRole('button', { name: 'Abėcėlinis indeksas' }).click();
  await expect(page.locator('#results .alphabet-group').first()).toBeVisible();
  await expect(page.locator('#results .index-entry')).toHaveCount(0);
  for (const prefix of ['A', 'AB', 'ABS']) {
    await page.locator(`[data-prefix="${prefix}"]`).click();
  }
  await expect(page.locator('#results .alphabet-group').first()).toBeVisible();
  await expect(page.locator('#results .index-entry')).toHaveCount(50);
  await page.getByRole('button', { name: 'Rodyti daugiau (24)' }).click();
  await expect(page.locator('#results .index-entry')).toHaveCount(74);
  await page
    .locator('#results .index-entry')
    .getByRole('link', { name: 'abscindo', exact: true })
    .first()
    .click();
  await expect(page.locator('#entryHeading')).toHaveText('abscindo');
  await page.locator('#back').click();
  await expect(page.locator('#results .index-entry')).toHaveCount(74);
  await page.locator('#results .alphabet-link').getByText('Pradžia', { exact: true }).click();
  await page.getByRole('button', { name: 'Gramatinis indeksas' }).click();
  await expect(page.locator('.grammar-category')).toHaveCount(9);
  await page.locator('[data-grammar-tag="@group:nouns"]').click();
  await expect(page.locator('.grammar-category')).toHaveCount(4);
  await page.locator('[data-grammar-tag="@noun:femininum"]').click();
  await expect(page.locator('[data-prefix="A"]')).toBeVisible();
  await expect(page.locator('#results .index-entry')).toHaveCount(50);
});

for (const [name, indexUrl, prefix] of [
  ['alphabetical', './#index=ABS', 'ABS'],
  ['grammatical', './#grammar=@noun:femininum&index=A', 'A'],
]) {
  test(`global search from the ${name} index and Back navigation`, async ({ page }) => {
    await openReady(page, indexUrl);
    const query = page.locator('#query');
    await expect(query).toHaveAttribute('placeholder', 'Ieškoti žodžio');
    await expect(page.locator('#searchScope')).toHaveCount(0);
    await expect(page.locator('.alphabet-current')).toHaveText(prefix);
    const initialHash = new URL(page.url()).hash;
    await search(page, 'sum');
    await expect(result(page, 'sum')).toHaveAttribute('data-kind', 'exact');
    await result(page, 'sum').click();
    await expect(page.locator('#entryHeading')).toHaveText('sum');
    await expect(page).toHaveURL(/#q=sum&entry=sum$/);
    await page.locator('#back').click();
    await expect(result(page, 'sum')).toBeVisible();
    await page.locator('#back').click();
    await expect(query).toHaveValue('');
    await expect(page).toHaveURL((url) => url.hash === initialHash);
    await expect(page.locator('.alphabet-current')).toHaveText(prefix);
  });
}

test('legacy scoped search links open global results', async ({ page }) => {
  await openReady(page, './#q=puellarum&index=A&grammar=@group:verbs');
  await expect(result(page, 'puella')).toHaveAttribute('data-kind', 'morphology');
  await expect(page).toHaveURL(/#q=puellarum$/);
});

test('saved words survive reload and can be reopened', async ({ page }) => {
  await openReady(page, './#entry=amo');
  await expectArticle(page, 'amo', 'myl');
  await page.locator('#article').getByRole('button', { name: 'Išsaugoti žodį' }).first().click();
  page.once('dialog', (dialog) => dialog.accept('Test words'));
  await page.getByRole('button', { name: '+ Naujas sąrašas' }).click();
  await expect(page.getByLabel('Test words')).toBeChecked();
  await page.locator('.word-list-dialog').getByRole('button', { name: '×' }).click();
  await page.goto('./');
  await page.reload();
  await expectStage(page, 'ready');
  await page.getByRole('link', { name: 'Test words' }).click();
  await expect(page.locator('.saved-entry')).toHaveCount(1);
  await expect(page.locator('.saved-entry')).toContainText('myl');
});

test('corrupt cached index requires explicit consent before replacement', async ({ page }) => {
  await openReady(page);
  await page.evaluate(async () => {
    const cache = await caches.open('kuzavinis-dictionary-v2');
    const requests = await cache.keys();
    const index = requests.find((request) => request.url.includes('search-index-'));
    await cache.put(index, new Response('corrupt'));
  });
  const requests = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/data/')) requests.push(request.url());
  });
  await page.reload();
  await expectStage(page, 'download');
  expect(requests).toEqual([]);
  await expect(page.locator('#query')).toBeDisabled();
  await page.getByRole('button', { name: /Atsisiųsti žodyno failus/ }).click();
  await expectStage(page, 'ready');
  expect(requests).toHaveLength(1);
  await expectStage(page, 'ready');
  await search(page, 'amo');
  await expect(result(page, 'amo')).toBeVisible();
});

test('offline reload preserves articles, reference expansion and indexes', async ({
  page,
  context,
}) => {
  await openReady(page);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  const requests = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/data/')) requests.push(request.url());
  });
  await page.reload();
  await expectStage(page, 'ready');
  await expect(page.getByText('Žodynas paruoštas darbui!')).toBeVisible();
  expect(requests).toEqual([]);
  await search(page, 'amo');
  await result(page, 'amo').click();
  await expectArticle(page, 'amo', 'myl');
  await page.goto('./#entry=esse');
  await page.reload();
  await expectStage(page, 'ready');
  await expect(page.locator('.inline-reference')).toHaveCount(2);
  await expect(page.locator('.inline-reference').first()).toContainText('sum, esse, fuī');
  await page.goto('./#entry=bulba');
  await page.reload();
  await expectStage(page, 'ready');
  await expect(page.locator('.inline-reference')).toHaveCount(2);
  await expect(page.getByRole('region', { name: 'Žodyno nuoroda: vulva' })).toContainText('volva');
  await expect(page.getByRole('region', { name: 'Žodyno nuoroda: volva' })).toContainText('gimda');
  await page.goto('./#index=ABS');
  await page.reload();
  await expectStage(page, 'ready');
  await expect(page.locator('.index-entry')).toHaveCount(50);
  await page.getByRole('button', { name: 'Rodyti daugiau (24)' }).click();
  await expect(page.locator('.index-entry')).toHaveCount(74);
  await page.goto('./#grammar=accusativus&index=');
  await page.reload();
  await expectStage(page, 'ready');
  await expect(page.locator('.index-entry')).toHaveCount(50);
  await page.getByRole('button', { name: 'Rodyti daugiau (20)' }).click();
  await expect(page.locator('.index-entry')).toHaveCount(70);
});

test('capture home and article baseline in both themes', async ({ page }, testInfo) => {
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await openReady(page);
    await expect(
      page.getByRole('heading', { name: 'Lotynų–lietuvių kalbų žodynas' }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`home-${colorScheme}.png`),
      animations: 'disabled',
    });
    await search(page, 'amo');
    await result(page, 'amo').click();
    await expectArticle(page, 'amo', 'myl');
    await page.screenshot({
      path: testInfo.outputPath(`article-${colorScheme}.png`),
      animations: 'disabled',
    });
    await page.goto('./');
    await page.reload();
  }
});

test('React homepage works in a versioned preview, including offline navigation', async ({
  page,
  context,
}) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await openReady(page);
  await expect(page.locator('.welcome-version')).toHaveText(buildInfo.displayVersion);
  // A main-only state value must not be visible in the preview.
  await page.evaluate(() => {
    localStorage.setItem(
      'zodynas-v1.word-lists',
      JSON.stringify([{ name: 'Main only', words: ['amo'] }]),
    );
  });
  const dataRequests = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/data/')) dataRequests.push(request.url());
  });
  await page.goto('./pr-999/');
  await expectStage(page, 'ready');
  expect(dataRequests).toEqual([]);
  const previewVersion = `${buildInfo.displayVersion}-dev.${buildInfo.buildId.slice(0, 8)}`;
  await expect(page.locator('.welcome-version')).toHaveText(previewVersion);
  await expect(page.getByRole('link', { name: 'Main only' })).toHaveCount(0);
  await page.waitForFunction(() =>
    navigator.serviceWorker.controller?.scriptURL.endsWith('/pr-999/sw.js'),
  );
  expect(await page.evaluate(() => caches.keys())).toContain('kuzavinis-dictionary-v2');
  expect(await page.evaluate(() => caches.keys())).not.toContain('preview-999-kuzavinis-data-v1');
  await context.setOffline(true);
  await page.reload();
  await expectStage(page, 'ready');
  await expect(page.locator('.welcome-version')).toHaveText(previewVersion);
  await search(page, 'amo');
  await result(page, 'amo').click();
  await expectArticle(page, 'amo', 'myl');
  await page.locator('#clear').click();
  await expect(page.locator('.welcome-version')).toHaveText(previewVersion);
  expect(pageErrors).toEqual([]);
});

test('a compatible data-only release downloads only the changed file after consent', async ({
  page,
}) => {
  await openReady(page);
  // Change the gzip header without changing its decompressed metadata.
  const bytes = readFileSync('docs/' + runtimeAssets.index.path);
  bytes[4] ^= 1;
  const compressedSha = createHash('sha256').update(bytes).digest('hex');
  const path = `data/dictionary-metadata-${compressedSha.slice(0, 12)}.json.gz`;
  const manifest = {
    ...runtimeAssets,
    index: { ...runtimeAssets.index, compressedSha, path },
  };
  await page.route('**/dictionary-manifest.json', (route) => route.fulfill({ json: manifest }));
  await page.route('**/' + path, (route) => route.fulfill({ body: bytes }));
  const requests = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/data/')) requests.push(request.url());
  });
  await page.reload();
  await expectStage(page, 'download');
  expect(requests).toEqual([]);
  await page.getByRole('button', { name: /Atsisiųsti žodyno failus/ }).click();
  await expectStage(page, 'ready');
  expect(requests.map((url) => new URL(url).pathname)).toEqual(['/' + path]);
  await search(page, 'amo');
  await expect(result(page, 'amo')).toBeVisible();
});

test('a previous preview cache migrates to the shared cache without downloading', async ({
  page,
}) => {
  await openReady(page);
  await page.evaluate(async (assets) => {
    const current = await caches.open('kuzavinis-dictionary-v2');
    const previous = await caches.open('preview-123-kuzavinis-data-v1');
    for (const asset of [assets.index, assets.search, assets.dictionary]) {
      const key = (await current.keys()).find((request) =>
        request.url.includes(asset.compressedSha),
      );
      const oldUrl = new URL('/pr-123/' + asset.path, location.href);
      await previous.put(oldUrl, await current.match(key));
    }
    await caches.delete('kuzavinis-dictionary-v2');
  }, runtimeAssets);
  const requests = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/data/')) requests.push(request.url());
  });
  await page.reload();
  await expectStage(page, 'ready');
  expect(requests).toEqual([]);
  expect(
    await page.evaluate(
      async () => (await (await caches.open('kuzavinis-dictionary-v2')).keys()).length,
    ),
  ).toBe(3);
});

test('React installation dialog consumes a native prompt and responds to installation', async ({
  page,
}) => {
  await openReady(page);
  const prevented = await page.evaluate(() => {
    window.testInstallPrompts = 0;
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => {
      window.testInstallPrompts++;
    };
    event.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(true);
  await page.getByRole('button', { name: 'Įdiegti programėlę' }).click();
  const native = page.locator('.pwa-native');
  await expect(native).toBeVisible();
  const os = page.locator('#pwa-help-os');
  const browser = page.locator('#pwa-help-browser');
  const originalOS = await os.inputValue();
  const originalBrowser = await browser.inputValue();
  await os.selectOption(originalOS === 'ios' ? 'android' : 'ios');
  await expect(native).not.toBeVisible();
  await os.selectOption(originalOS);
  await browser.selectOption(originalBrowser);
  await expect(native).toBeVisible();
  await native.click();
  await expect(native).not.toBeVisible();
  expect(await page.evaluate(() => window.testInstallPrompts)).toBe(1);
  await expect(page.locator('.pwa-help')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(page.locator('.pwa-help')).not.toBeVisible();
  await expect(page.locator('.welcome-install')).not.toBeVisible();
});

test('React saved-list dialog prints, renames and deletes lists', async ({ page }) => {
  await openReady(page, './#entry=amo');
  await page.locator('#article').getByRole('button', { name: 'Išsaugoti žodį' }).first().click();
  page.once('dialog', (dialog) => dialog.accept('<Study words>'));
  await page.getByRole('button', { name: '+ Naujas sąrašas' }).click();
  await expect(page.getByLabel('<Study words>')).toBeChecked();
  await page.locator('.word-list-dialog').getByRole('button', { name: '×' }).click();
  await page.goto('./');
  await page.reload();
  await expectStage(page, 'ready');
  await page.getByRole('link', { name: '<Study words>', exact: true }).click();
  await page.evaluate(() => {
    window.print = () => {
      window.printedText = document.getElementById('wordListPrint').textContent;
    };
  });
  await page.getByRole('button', { name: 'Spausdinti' }).click();
  expect(await page.evaluate(() => window.printedText)).toContain('<Study words>');
  expect(await page.evaluate(() => window.printedText)).toContain('myl');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#wordListPrint')).toHaveCount(0);
  page.once('dialog', (dialog) => dialog.accept('Renamed'));
  await page.getByRole('button', { name: 'Pervadinti' }).click();
  await expect(page.locator('.saved-list-heading h2')).toHaveText('Renamed');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Ištrinti' }).click();
  await expect(page.locator('.welcome-version')).toHaveText(buildInfo.displayVersion);
  await expect(page.getByRole('link', { name: 'Renamed' })).toHaveCount(0);
});

test('React article abbreviation tooltip supports keyboard and Escape', async ({ page }) => {
  await openReady(page, './#entry=amo');
  const abbreviation = page.locator('#article a[data-abbr]').first();
  const title = await abbreviation.getAttribute('data-abbr');
  await abbreviation.focus();
  await abbreviation.press('Enter');
  await expect(page.locator('#abbrPop')).toBeVisible();
  await expect(page.locator('#abbrPop')).toHaveText(title);
  await page.keyboard.press('Escape');
  await expect(page.locator('#abbrPop')).not.toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(page.locator('#query')).toBeFocused();
});

test('React layout preserves sidebar width and responsive navigation order', async ({
  page,
}, testInfo) => {
  await openReady(page);
  const sidebar = page.locator('#sidebarResize');
  const nav = page.locator('#navControls button');
  if (testInfo.project.name === 'mobile') {
    await expect(sidebar).toBeHidden();
    await expect(nav.last()).toHaveAttribute('id', 'back');
    return;
  }
  await expect(nav.first()).toHaveAttribute('id', 'back');
  await search(page, 'amo');
  await expect(result(page, 'amo')).toBeVisible();
  await sidebar.focus();
  await sidebar.press('Home');
  await expect(sidebar).toHaveAttribute('aria-valuenow', '250');
  await sidebar.press('ArrowRight');
  await expect(sidebar).toHaveAttribute('aria-valuenow', '274');
  await page.reload();
  await expectStage(page, 'ready');
  await expect(sidebar).toHaveAttribute('aria-valuenow', '274');
  await search(page, 'amo');
  await expect(result(page, 'amo')).toBeVisible();
  await sidebar.dblclick();
  await expect(sidebar).toHaveAttribute('aria-valuenow', '418');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sidebar).toBeHidden();
  await expect(nav.last()).toHaveAttribute('id', 'back');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(nav.first()).toHaveAttribute('id', 'back');
  await expect(sidebar).toHaveAttribute('aria-valuenow', '418');
});

test('shared controls use theme tokens and preserve visible keyboard focus', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await openReady(page);
  const dock = page.locator('#historyBtn');
  const root = page.locator('html');
  const query = page.locator('#query');
  await expect(root).toHaveCSS('--space-2', '8px');
  await expect(dock).toHaveCSS('width', testInfo.project.name === 'mobile' ? '44px' : '40px');
  await expect(dock).toHaveAttribute('type', 'button');

  await query.focus();
  await expect(page.locator('.searchbar')).toHaveCSS('border-top-color', 'rgb(173, 36, 93)');
  await expect(query).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await expect(dock).toBeFocused();
  await expect(dock).toHaveCSS('outline-style', 'solid');
  await expect(dock).toHaveCSS('outline-width', '2px');

  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await expect(root).toHaveCSS('--surface', '#2b242a');
  await expect(dock).toHaveCSS('outline-color', 'rgb(230, 65, 100)');
});

test('homonym search opens the specific original heading and preserves its selection', async ({
  page,
}) => {
  await openReady(page);
  await search(page, 'liber');
  const results = page.locator('#results .result[data-kind="exact"][data-homonym-id]');
  const book = results.and(page.locator('[data-homonym-id="2"]'));
  const free = results.and(page.locator('[data-homonym-id="1"]'));
  await expect(book.locator('.word')).toHaveText('liber2');
  await expect(book.locator('.word > sup')).toHaveText('2');
  await expect(book.locator('.word > sup')).toHaveCSS('vertical-align', 'super');
  await expect(free.locator('.word')).toHaveText('līber1');
  await expect(free.locator('.word > sup')).toHaveText('1');
  await expect(free).toContainText('laisvas');
  await expect(book).toContainText('knyga');
  await expect(results.filter({ has: page.getByText('Līber', { exact: true }) })).toContainText(
    'Liberis',
  );
  await book.click();
  await expect(page).toHaveURL(/homonym=2/);
  await expect(page.locator('.primary-article [data-homonym="2"]')).toBeVisible();
  await expectArticle(page, 'liber', 'knyga');
  await page.reload();
  await expectStage(page, 'ready');
  await expect(page).toHaveURL(/homonym=2/);
  await expectArticle(page, 'liber', 'knyga');
});

test('website search shows confirmed homonyms and hides unresolved matches', async ({ page }) => {
  await openReady(page);
  await search(page, 'librum');
  const results = page.locator('#results .result');
  const book = results.and(page.locator('[data-homonym-id="2"]'));
  await expect(book).toContainText('librum');
  await expect(book).toContainText('knyga');
  await expect(results).toHaveCount(1);
  await expect(page.locator('#resultCount')).toHaveText('1 atitikmuo');
  await expect(page.getByText('Homonimas nenustatytas')).toHaveCount(0);

  await search(page, 'abdicarat');
  await expect(page.locator('#resultCount')).toHaveText('0 atitikmenų');
  await expect(results).toHaveCount(0);

  await search(page, 'abdicare');
  const abdico = results.and(page.locator('[data-entry-id="32"]'));
  await expect(abdico).toHaveCount(2);
  await expect(abdico.and(page.locator('[data-homonym-id="1"]'))).toBeVisible();
  await expect(abdico.and(page.locator('[data-homonym-id="2"]'))).toBeVisible();
});

test('desktop search supports arrow-key navigation that opens selected articles', async ({
  page,
}, testInfo) => {
  await openReady(page);
  const query = page.locator('#query');
  await query.focus();
  await query.fill('amare');
  const first = page.locator('#results .result').nth(0);
  const second = page.locator('#results .result').nth(1);
  const third = page.locator('#results .result').nth(2);

  if (testInfo.project.name === 'mobile') {
    await expect(first).toBeVisible();
    await query.press('ArrowDown');
    await expect(first).not.toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#articlePane')).toBeHidden();
    return;
  }

  // Pressing ArrowDown right after typing flushes the debounced search and selects the first result.
  await query.press('ArrowDown');
  await expect(first).toHaveAttribute('aria-current', 'true');
  await expect(first).toBeFocused();
  await expect(page.locator('#entryHeading')).toHaveText('amare');

  await page.keyboard.press('ArrowDown');
  await expect(second).toHaveAttribute('aria-current', 'true');
  await expect(second).toBeFocused();
  const secondWord = (await second.locator('.word').textContent()).replace(/\d+$/, '');
  await expect(page.locator('#entryHeading')).toHaveText(secondWord);

  await page.keyboard.press('ArrowDown');
  await expect(third).toHaveAttribute('aria-current', 'true');
  await expect(third).toBeFocused();
  const thirdWord = (await third.locator('.word').textContent()).replace(/\d+$/, '');
  await expect(page.locator('#entryHeading')).toHaveText(thirdWord);

  await page.keyboard.press('ArrowUp');
  await expect(second).toHaveAttribute('aria-current', 'true');
  await expect(second).toBeFocused();
  await expect(page.locator('#entryHeading')).toHaveText(secondWord);

  await page.keyboard.press('ArrowUp');
  await expect(first).toHaveAttribute('aria-current', 'true');
  await expect(first).toBeFocused();
  await expect(page.locator('#entryHeading')).toHaveText('amare');

  await page.keyboard.press('ArrowUp');
  await expect(query).toBeFocused();

  // Navigating between results replaces history instead of adding intermediate entries.
  await page.locator('#back').click();
  await expect(page.locator('#results .result[aria-current="true"]')).toHaveCount(0);
  await expect(first).toBeVisible();
});
