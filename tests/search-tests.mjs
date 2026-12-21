import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createSearch, norm, cleanQuery } from '../src/features/search/search.mjs';
const original = new URL('../app_v1c2/runtime-data.json', import.meta.url);
const manifest = JSON.parse(
  fs.readFileSync(new URL('../src/asset-manifest.json', import.meta.url)),
);
const data = fs.existsSync(original)
  ? JSON.parse(fs.readFileSync(original))
  : {
      ...JSON.parse(
        gunzipSync(fs.readFileSync(new URL('../src/' + manifest.index.path, import.meta.url))),
      ),
      articles: JSON.parse(
        gunzipSync(fs.readFileSync(new URL('../src/' + manifest.dictionary.path, import.meta.url))),
      ),
    };
const engine = createSearch(data);
const results = (q) => engine.search(q, { limit: 5000 }).results;
const get = (q, k) => results(q).find((x) => x.key === k);
const top = (q) => results(q)[0];
test('normalization matches original project rules', () => {
  assert.equal(norm('  RĒGIS  '), 'regis');
  assert.equal(norm('Jūlius'), 'iulius');
  assert.equal(norm('cælum'), 'caelum');
  assert.equal(norm('œcŏnŏmĭa'), 'oeconomia');
  assert.equal(norm('in  rē'), 'in re');
  assert.equal(cleanQuery('“amo,”'), 'amo');
});
test('all 34,119 articles preserved', () => {
  const file = new URL('../Kuzavinio_lot-liet.json', import.meta.url);
  assert.equal(data.keys.length, 34119);
  assert.equal(data.articles.length, data.keys.length);
  if (fs.existsSync(file)) {
    const original = JSON.parse(fs.readFileSync(file)).entries;
    for (let i = 0; i < data.keys.length; i++)
      assert.equal(data.articles[i], original[data.keys[i]]);
  } else {
    assert.equal(
      createHash('sha256').update(JSON.stringify(data.articles)).digest('hex'),
      manifest.dictionary.rawSha,
    );
  }
});
test('exact word and accent/case match', () => {
  for (const q of ['amo', 'AMŌ', 'amo,', '“amō”', '  amo  ']) {
    assert.equal(top(q).key, 'amo');
    assert.equal(top(q).kind, 'exact');
  }
});
test('homograph amare: independent adverb, amare→amo, amare→amarus', () => {
  assert.equal(top('amare').key, 'amare');
  assert.equal(get('amare', 'amo').kind, 'morphology');
  assert.equal(get('amare', 'amarus').kind, 'morphology');
});
test('fui reference to sum follows exact alias', () => {
  assert.equal(top('fui').key, 'fui');
  assert.equal(top('fui').alias, true);
  assert.equal(get('fui', 'sum').kind, 'reference');
  assert.ok(get('fui', 'sum').reasons.some((r) => r.tags?.includes('perfectum')));
});
test('fui partial grammatical references follow documented links at lower rank', () => {
  const r = results('fui');
  assert.deepEqual(
    r.slice(0, 2).map((x) => [x.key, x.kind]),
    [
      ['fui', 'exact'],
      ['sum', 'reference'],
    ],
  );
  for (const [source, target] of [
    ['affui', 'assum'],
    ['defui', 'desum'],
    ['interfui', 'intersum'],
    ['profui', 'prosum'],
  ]) {
    assert.equal(get('fui', source).kind, 'fragment');
    const goal = get('fui', target);
    assert.equal(goal.kind, 'partialReference');
    assert.ok(
      goal.reasons.some(
        (x) =>
          x.type === 'partialReference' &&
          data.keys[x.from] === source &&
          x.tags.includes('perfectum'),
      ),
    );
    assert.ok(
      r.indexOf(r.find((x) => x.key === source)) < r.indexOf(r.find((x) => x.key === target)),
    );
  }
  assert.ok(get('fui', 'prosum').reasons.some((x) => x.sense === 1));
  assert.equal(get('fui', 'assum').reasons[0].sense, 0);
  const obsum = get('fui', 'obsum');
  assert.deepEqual(
    new Set(obsum.reasons.map((x) => data.keys[x.from])),
    new Set(['obfui', 'offui']),
  );
  assert.equal(new Set(r.map((x) => x.id)).size, r.length);
  assert.equal(get('affui', 'assum').kind, 'reference');
  assert.equal(get('affu', 'assum').kind, 'partialReference');
  assert.ok(!results('fu').some((x) => x.kind === 'partialReference'));
});
test('partial references expand one grammatical edge only, retaining explicit senses', () => {
  const e = createSearch({
    keys: ['xabc', 'abcother', 'direct', 'unrelated', 'further'],
    forms: {},
    features: [],
    aliases: [0, 1],
    refs: {
      0: [
        [2, 1, ['perfectum'], 'direct', 2, 'original'],
        [3, 0, [], 'unrelated', 0, 'lexical'],
      ],
      1: [[2, 1, ['participium'], 'direct', 1, 'other source']],
      2: [
        [4, 1, ['perfectum'], 'further', 0, 'second hop'],
        [0, 1, ['perfectum'], 'xabc', 0, 'cycle'],
      ],
    },
    articles: [],
  });
  const r = e.search('abc').results;
  assert.deepEqual(
    r.map((x) => x.key),
    ['abcother', 'xabc', 'direct'],
  );
  assert.deepEqual(new Set(r[2].reasons.map((x) => x.sense)), new Set([1, 2]));
});
test('esse resolves both documented homographs', () => {
  assert.equal(top('esse').key, 'esse');
  assert.equal(get('esse', 'sum').kind, 'reference');
  assert.equal(get('esse', 'edo').kind, 'reference');
  assert.ok(get('esse', 'edo').reasons.some((r) => r.sense === 2));
});
test('original missed link memento → memini', () => {
  assert.equal(top('memento').key, 'memento');
  assert.equal(get('memento', 'memini').kind, 'reference');
});
test('original missed link abditus → abdo', () => {
  assert.equal(top('abditus').key, 'abditus');
  assert.equal(get('abditus', 'abdo').kind, 'reference');
});
test('exact + participial + original verb, with path evidence', () => {
  assert.equal(top('abditum').key, 'abditum');
  assert.ok(get('abditum', 'abditus').features.some((f) => f.startsWith('V.PTCP;')));
  assert.ok(
    get('abditum', 'abdo').reasons.some(
      (r) => r.type === 'chain' && data.keys[r.via] === 'abditus',
    ),
  );
});
test('no blind multi-target reference flattening', () => {
  assert.equal(get('alid', 'alis').kind, 'reference');
  assert.ok(!get('alid', 'Elis')?.reasons.some((x) => x.type === 'chain'));
  assert.ok(!get('alid', 'alius')?.reasons.some((x) => x.type === 'chain'));
});
test('pure variant redirects', () => {
  assert.equal(get('abaeto', 'abito').kind, 'reference');
  assert.equal(get('bulba', 'vulva').kind, 'reference');
  assert.ok(get('bulba', 'volva').reasons.some((x) => x.type === 'chain'));
});
test('UniMorph only noun case', () => {
  let r = top('puellārum');
  assert.equal(r.key, 'puella');
  assert.equal(r.flags, 2);
  assert.ok(r.features.includes('N;GEN;PL'));
});
test('ambiguous morphological features preserved', () => {
  let r = get('puellae', 'puella');
  for (let f of ['N;DAT;SG', 'N;GEN;SG', 'N;NOM;PL', 'N;VOC;PL'])
    assert.ok(r.features.includes(f), f);
});
test('two-source evidence', () => {
  let r = top('regis');
  assert.equal(r.key, 'rex');
  assert.equal(r.flags, 3);
  assert.ok(r.features.includes('N;GEN;SG'));
});
test('heading-only principal part', () => {
  let r = top('amavi');
  assert.equal(r.key, 'amo');
  assert.equal(r.flags, 1);
});
test('noun homograph not mapped to verb incorrectly', () => {
  assert.ok(!get('amonis', 'amo') || ['prefix', 'fragment'].includes(get('amonis', 'amo').kind));
});
test('known parser artifacts suppressed', () => {
  assert.ok(!get('a', 'setiger'));
  assert.ok(!get('n', 'tundo'));
});
test('prefix before fragment', () => {
  let r = top('puell');
  assert.equal(r.kind, 'prefix');
  assert.equal(r.key, 'puella');
});
test('substring matches', () => {
  let r = results('ellar');
  assert.ok(r.some((x) => x.kind === 'fragment' && x.key === 'puellaris'));
});
test('misspelled headwords and inflections do not produce guessed results', () => {
  for (const q of ['amvai', 'puellra']) {
    const r = engine.search(q);
    assert.deepEqual(r.results, []);
    assert.deepEqual(r.counts, {});
    assert.equal(r.total, 0);
    assert.equal(r.truncated, false);
  }
});
test('empty, excessively long, impossible queries safe', () => {
  for (let q of ['', '   ', 'x'.repeat(129), 'qzxqw']) assert.equal(results(q).length, 0);
});
test('cap and counts consistent, full result stable', () => {
  let r = engine.search('a', { limit: 5 });
  assert.equal(r.results.length, 5);
  assert.ok(r.total > 5);
  assert.equal(r.truncated, true);
  assert.equal(
    Object.values(r.counts).reduce((x, y) => x + y, 0),
    r.total,
  );
  assert.deepEqual(engine.search('a', { limit: 5 }), r);
});
test('no duplicated target entries', () => {
  for (let q of ['abditum', 'esse', 'puellae', 'a', 'amare']) {
    let r = results(q);
    assert.equal(new Set(r.map((x) => x.id)).size, r.length);
  }
});
test('all data references point to original articles', () => {
  for (const rs of Object.values(data.refs)) for (const r of rs) assert.ok(data.keys[r[0]]);
  for (const rs of Object.values(data.forms))
    for (const [id, flags, ...fids] of rs) {
      assert.ok(data.keys[id]);
      assert.ok(flags > 0 && flags <= 3);
      assert.ok(fids.every((x) => typeof data.features[x] === 'string'));
    }
});
test('compact search hides redundant redirect chains, preserves independent matches and counts', () => {
  const e = createSearch({
    keys: ['bulba', 'vulva', 'volva', 'other'],
    forms: { bulba: [[3, 2, 0]] },
    features: ['N;NOM;SG'],
    aliases: [0, 1],
    refs: { 0: [[1, 0, [], 'vulva', 0, '']], 1: [[2, 0, [], 'volva', 0, '']] },
  });
  const r = e.search('bulba', { compact: true });
  assert.deepEqual(
    r.results.map((x) => x.key),
    ['bulba', 'other'],
  );
  assert.equal(r.total, 2);
  assert.equal(r.counts.chain, undefined);
  assert.equal(e.search('bulba', { compact: true, limit: 1 }).truncated, true);
  assert.ok(e.search('bulba').results.some((x) => x.key === 'volva'));
});
