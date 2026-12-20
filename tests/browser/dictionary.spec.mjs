import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const buildInfo = JSON.parse(readFileSync('docs/build-info.json', 'utf8'));
const indexAsset = '**/data/search-index-*.json.gz';
const dictionaryAsset = '**/data/dictionary-*.json.gz';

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

test('early input and Enter survive staged loading', async ({ page }) => {
  const index = deferred();
  const dictionary = deferred();
  await page.route(indexAsset, async (route) => {
    await index.promise;
    await route.continue();
  });
  await page.route(dictionaryAsset, async (route) => {
    await dictionary.promise;
    await route.continue();
  });
  try {
    await page.goto('./');
    await expectStage(page, 'index');
    await page.locator('#bootAbout').click();
    await expect(page.locator('#aboutDialog')).toBeVisible();
    await page.locator('#aboutClose').click();
    await search(page, 'amo');
    await page.locator('#query').press('Enter');
    await expect(page.locator('#query')).toHaveValue('amo');
    index.release();
    await expectStage(page, 'dictionary');
    await expect(page.locator('#entryHeading')).toHaveText('amo');
    await expect(page.locator('#article')).toContainText('Įkeliamas žodyno straipsnis');
    dictionary.release();
    await expectStage(page, 'ready');
    await expectArticle(page, 'amo', 'myl');
  } finally {
    index.release();
    dictionary.release();
  }
});

test('search previews, morphology, references, and navigation', async ({ page }) => {
  await openReady(page);
  await search(page, 'puellārum');
  await expect(result(page, 'puella')).toHaveAttribute('data-kind', 'morphology');
  await expect(result(page, 'puella')).toContainText(/genetivus.*pluralis/);
  await result(page, 'puella').click();
  await expectArticle(page, 'puella', 'merg');
  await page.locator('#back').click();
  await expect(result(page, 'puella')).toBeVisible();
  await page.locator('#forward').click();
  await expectArticle(page, 'puella', 'merg');
  await search(page, 'fui');
  await expect(result(page, 'prosum')).toHaveAttribute('data-kind', 'partialReference');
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

test('independent loading errors can be retried without losing search', async ({ page }) => {
  await page.route(indexAsset, (route) => route.abort(), { times: 1 });
  await page.route(dictionaryAsset, (route) => route.abort(), { times: 1 });
  await page.goto('./');
  await search(page, 'amo');
  await expectStage(page, 'index-error');
  await page.locator('#dataStatus').click();
  await expectStage(page, 'dictionary-error');
  await result(page, 'amo').click();
  await expect(page.locator('#entryHeading')).toHaveText('amo');
  await page.locator('#article').getByRole('button', { name: 'Bandyti dar kartą' }).click();
  await expectStage(page, 'ready');
  await expectArticle(page, 'amo', 'myl');
});

test('alphabet and grammar indexes navigate and restore article lists', async ({ page }) => {
  await openReady(page);
  await page.getByRole('button', { name: 'Abėcėlinis indeksas' }).click();
  for (const prefix of ['A', 'AB', 'ABS']) {
    await page.locator(`[data-prefix="${prefix}"]`).click();
  }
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

test('corrupt cached index is replaced', async ({ page }) => {
  await openReady(page);
  await page.evaluate(async () => {
    const cache = await caches.open('kuzavinis-data-v1');
    const requests = await cache.keys();
    const index = requests.find((request) => request.url.includes('search-index-'));
    await cache.put(index, new Response('corrupt'));
  });
  const downloaded = page.waitForResponse(
    (response) => response.url().includes('search-index-') && response.ok(),
  );
  await page.reload();
  await downloaded;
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
  await page.reload();
  await expectStage(page, 'ready');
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
  await expect(page.locator('.index-entry')).toHaveCount(74);
  await page.goto('./#grammar=accusativus&index=');
  await page.reload();
  await expectStage(page, 'ready');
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
  await openReady(page, './pr-999/');
  const previewVersion = `${buildInfo.displayVersion}-dev.${buildInfo.buildId.slice(0, 8)}`;
  await expect(page.locator('.welcome-version')).toHaveText(previewVersion);
  await expect(page.getByRole('link', { name: 'Main only' })).toHaveCount(0);
  await page.waitForFunction(() =>
    navigator.serviceWorker.controller?.scriptURL.endsWith('/pr-999/sw.js'),
  );
  expect(await page.evaluate(() => caches.keys())).toEqual(
    expect.arrayContaining(['kuzavinis-data-v1', 'preview-999-kuzavinis-data-v1']),
  );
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
