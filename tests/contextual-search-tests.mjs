import test from 'node:test';
import assert from 'node:assert/strict';
import { createSearch } from '../src/features/search/search.mjs';
test('scope retains morphological matches and filters before limit', () => {
  const e = createSearch({
    keys: ['fui', 'sum', 'summus'],
    forms: { fui: [[1, 3]] },
    features: [],
    refs: { 0: [[1, true, ['perfectum'], 'sum', 0, '']] },
    aliases: [0],
    articles: [],
  });
  const r = e.search('fui', { allowedIds: new Set([1]), limit: 1, compact: true });
  assert.equal(r.total, 1);
  assert.equal(r.results[0].key, 'sum');
  assert.equal(e.search('fui', { allowedIds: new Set() }).total, 0);
});

test('scoped search does not guess similar headwords or inflected forms', () => {
  const e = createSearch({
    keys: ['amvai', 'amo', 'puella'],
    forms: { amavi: [[1, 1]] },
    features: [],
    refs: {},
    aliases: [],
    articles: [],
  });
  assert.equal(e.search('amvai').results[0].key, 'amvai');
  for (const q of ['amvai', 'puellra']) {
    const r = e.search(q, { allowedIds: new Set([1, 2]), compact: true });
    assert.deepEqual(r.results, []);
    assert.equal(r.total, 0);
    assert.deepEqual(r.counts, {});
  }
  assert.equal(e.search('amavi', { allowedIds: new Set([1]) }).results[0].kind, 'morphology');
  assert.equal(e.search('puell', { allowedIds: new Set([2]) }).results[0].kind, 'prefix');
});

test('compact mode preserves a redirect target with independent morphology evidence', () => {
  const engine = createSearch({
    keys: ['fui', 'sum', 'other'],
    forms: { fui: [[1, 2, 0]] },
    features: ['V;PRF;IND;1;SG'],
    refs: { 0: [[1, 1, ['perfectum'], 'sum', 0, '']] },
    aliases: [0],
    articles: [],
  });

  const response = engine.search('fui', { compact: true });
  assert.deepEqual(
    response.results.map((match) => [match.key, match.kind]),
    [
      ['fui', 'exact'],
      ['sum', 'reference'],
    ],
  );
  assert.deepEqual(
    response.results[1].reasons.map((reason) => reason.type),
    ['form', 'reference', 'chain'],
  );
  assert.deepEqual(response.results[1].features, ['V;PRF;IND;1;SG']);
  assert.deepEqual(response.counts, { exact: 1, reference: 1 });
});

test('compact mode terminates redirect cycles and does not hide an exact match', () => {
  const engine = createSearch({
    keys: ['abc', 'target'],
    forms: {},
    features: [],
    refs: {
      0: [[1, 0, [], 'target', 0, '']],
      1: [[0, 0, [], 'abc', 0, '']],
    },
    aliases: [0, 1],
    articles: [],
  });

  const response = engine.search('abc', { compact: true });
  assert.deepEqual(
    response.results.map((match) => match.key),
    ['abc'],
  );
  assert.deepEqual(response.counts, { exact: 1 });
  assert.equal(response.total, 1);
  assert.equal(response.truncated, false);
  assert.equal(engine.search('abc').total, 2);
});
