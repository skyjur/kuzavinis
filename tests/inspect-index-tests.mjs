import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../morphology/inspect-index.mjs', import.meta.url));

function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

test('index CLI prints raw librum postings and includes each article only once', () => {
  const result = run('word', 'LĪBRUM', '--articles');
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.normalized, 'librum');
  assert.equal(report.postings.length, report.word.analysisCount);
  assert.ok(report.postings.length > 3, 'postings must not be collapsed into search results');
  const book = report.postings.find(
    (posting) => posting.object?.id === '2' && posting.frequency?.total === 3321,
  );
  assert.equal(book?.headword, 'liber');
  assert.ok(book.sources.includes('latinflexi'));
  assert.ok(book.grammar.case.includes('accusative'));
  const libra = report.postings.find((posting) => posting.headword === 'libra');
  assert.equal(libra.objectOrdinal, 0);
  assert.equal(libra.unresolvedHomonym, true);
  assert.deepEqual(libra.sources, ['latincy']);
  assert.deepEqual(
    report.articles.map((article) => article.articleId),
    [...new Set(report.postings.map((posting) => posting.articleId))],
  );
  assert.match(
    report.articles.find((article) => article.articleId === book.articleId).html,
    /knyga/,
  );
});

test('index CLI reads an article by its zero-based ID and can return literal HTML', () => {
  const result = run('article', '0');
  assert.equal(result.status, 0, result.stderr);
  const article = JSON.parse(result.stdout);
  assert.equal(article.articleId, 0);
  assert.ok(article.headword);
  const html = run('article', '0', '--html');
  assert.equal(html.status, 0, html.stderr);
  assert.equal(html.stdout, article.html + '\n');
});

test('index CLI distinguishes an absent form from invalid input', () => {
  const absent = run('word', 'zzzznotawordzzzz');
  assert.equal(absent.status, 1, absent.stderr);
  assert.deepEqual(JSON.parse(absent.stdout).postings, []);
  const invalid = run('article', '999999999');
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /articleId out of range/);
  assert.equal(run('--help').status, 0);
});
