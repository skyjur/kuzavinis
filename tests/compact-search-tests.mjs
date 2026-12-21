import test from 'node:test';
import assert from 'node:assert/strict';
import { createSearch } from '../src/features/search/search.ts';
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
