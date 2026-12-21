import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createSearch, norm, cleanQuery } from '../src/features/search/search.ts';
import { createSearchSession } from '../src/features/search/search-session.ts';
import { openBinaryIndex, analysisFlags, sourceBits } from '../src/features/search/binary-index.ts';
import { binaryFixture } from './helpers/binary-fixture.mjs';

const manifest = JSON.parse(
  fs.readFileSync(new URL('../src/search-asset-manifest.json', import.meta.url)),
);
const read = (asset) =>
  gunzipSync(fs.readFileSync(new URL('../src/' + asset.path, import.meta.url)));
const data = {
  ...JSON.parse(read(manifest.index)),
  articles: JSON.parse(read(manifest.dictionary)),
  searchIndex: openBinaryIndex(read(manifest.search), manifest.dictionary.rawSha),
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
test('prefix-only search retains exact references without substring matches', () => {
  const r = results('fui');
  assert.deepEqual(
    r.slice(0, 2).map((x) => [x.key, x.kind]),
    [
      ['fui', 'exact'],
      ['sum', 'reference'],
    ],
  );
  for (const source of ['affui', 'defui', 'interfui', 'profui'])
    assert.equal(get('fui', source), undefined);
  assert.equal(get('affui', 'assum').kind, 'reference');
  assert.equal(get('affu', 'assum').kind, 'prefix');
  assert.ok(
    get('affu', 'assum').reasons.some(
      (reason) =>
        reason.type === 'partialReference' &&
        data.keys[reason.from] === 'affui' &&
        reason.tags.includes('perfectum'),
    ),
  );
  assert.ok(!results('fu').some((x) => x.kind === 'partialReference'));
});
test('partial references expand one grammatical edge only, retaining explicit senses', () => {
  const e = createSearch(
    binaryFixture({
      keys: ['abcfirst', 'abcother', 'direct', 'unrelated', 'further'],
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
    }),
  );
  const r = e.search('abc').results;
  assert.deepEqual(
    r.map((x) => x.key),
    ['abcfirst', 'abcother', 'direct'],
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
test('noun case supported by multiple sources', () => {
  let r = top('puellārum');
  assert.equal(r.key, 'puella');
  assert.ok(r.sourceMask & sourceBits.unimorph);
  assert.ok(r.sourceMask & sourceBits.latinflexi);
  assert.equal(r.frequencyTotal, 216);
  assert.ok(r.features.includes('N;GEN;PL'));
});
test('ambiguous morphological features preserved', () => {
  let r = get('puellae', 'puella');
  for (let f of ['N;DAT;SG', 'N;GEN;SG', 'N;NOM;PL', 'N;VOC;PL'])
    assert.ok(r.features.includes(f), f);
});
test('multiple-source evidence', () => {
  let r = top('regis');
  assert.equal(r.key, 'rex');
  assert.ok(r.flags & analysisFlags.heading);
  assert.ok(r.sourceMask & sourceBits.latinflexi);
  assert.ok(r.sourceMask & sourceBits.kuzavinis);
  assert.ok(r.features.includes('N;GEN;SG'));
});
test('original heading principal part and external morphology', () => {
  let r = top('amavi');
  assert.equal(r.key, 'amo');
  assert.ok(r.flags & analysisFlags.heading);
  assert.ok(r.flags & analysisFlags.external);
});
test('noun homograph not mapped to verb incorrectly', () => {
  assert.ok(!get('amonis', 'amo') || get('amonis', 'amo').kind === 'prefix');
});
test('known parser artifacts suppressed', () => {
  assert.ok(!get('a', 'setiger'));
  assert.ok(!get('n', 'tundo'));
});
test('headword prefix before other inflected prefixes', () => {
  let r = top('puell');
  assert.equal(r.kind, 'prefix');
  assert.equal(r.key, 'puella');
});
test('substring matches are deliberately absent', () => {
  assert.equal(get('ellar', 'puellaris'), undefined);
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
test('no duplicated target homonyms', () => {
  for (let q of ['abditum', 'esse', 'puellae', 'a', 'amare']) {
    let r = results(q);
    assert.equal(new Set(r.map((x) => `${x.id}:${x.homonym?.id || ''}`)).size, r.length);
  }
});
test('all data references point to original articles', () => {
  for (const rs of Object.values(data.refs)) for (const r of rs) assert.ok(data.keys[r[0]]);
  data.searchIndex.validate();
  for (let id = 0; id < data.keys.length; id++) {
    const word = data.searchIndex.exact(norm(data.keys[id]));
    assert.ok(word);
    assert.ok(
      [...data.searchIndex.analyses(word)].some(
        (row) => row.articleId === id && row.flags & analysisFlags.headword,
      ),
    );
  }
});
test('compact search hides redundant redirect chains, preserves independent matches and counts', () => {
  const e = createSearch(
    binaryFixture({
      keys: ['bulba', 'vulva', 'volva', 'other'],
      postings: {
        bulba: [{ articleId: 3, grammar: { pos: 'NOUN', case: 'nominative', number: 'singular' } }],
      },
      aliases: [0, 1],
      refs: { 0: [[1, 0, [], 'vulva', 0, '']], 1: [[2, 0, [], 'volva', 0, '']] },
    }),
  );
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

test('est and eram resolve to sum with genuine historical frequency and grammar', () => {
  assert.equal(top('est').key, 'sum');
  assert.equal(top('est').frequencyTotal, 1228969);
  assert.ok(top('est').features.includes('V;PRS;IND;3;SG;ACT'));
  assert.equal(top('eram').key, 'sum');
  assert.equal(top('eram').frequencyTotal, 1641);
  assert.ok(top('eram').features.includes('V;IMPF;IND;1;SG;ACT'));
  assert.ok(get('eram', 'era').features.some((feature) => feature.includes('ACC')));
  assert.equal(get('eram', 'maneo'), undefined);
  assert.equal(get('a', 'maneo'), undefined);
});

test('one binary prefix lookup serves headwords and inflections', () => {
  let calls = 0;
  const binary = data.searchIndex;
  const wrapped = {
    ...binary,
    prefix(query) {
      calls++;
      return binary.prefix(query);
    },
  };
  const e = createSearch({ ...data, searchIndex: wrapped });
  const result = e.search('amare');
  assert.equal(calls, 1);
  assert.ok(result.results.some((row) => row.kind === 'exact' && row.key === 'amare'));
  assert.ok(result.results.some((row) => row.kind === 'morphology' && row.key === 'amo'));
});

test('frequency ranking distinguishes positive, zero and missing', () => {
  const e = createSearch(
    binaryFixture({
      keys: ['alpha', 'beta', 'gamma', 'delta'],
      postings: {
        est: [
          { articleId: 0, frequency: [0, null, null, null, null] },
          { articleId: 1, frequency: null },
          { articleId: 2, frequency: [10, null, null, null, null] },
          { articleId: 3, frequency: [100, null, null, null, null] },
        ],
      },
    }),
  );
  assert.deepEqual(
    e.search('est').results.map((r) => [r.key, r.frequencyTotal]),
    [
      ['delta', 100],
      ['gamma', 10],
      ['beta', null],
      ['alpha', 0],
    ],
  );
});

test('pipeline lexical objects separate exact headwords without requiring article HTML', () => {
  const e = createSearch({ ...data, articles: [] });
  const matches = e.search('liber').results.filter((result) => result.key === 'liber');
  assert.deepEqual(
    matches.map((result) => result.homonym.label),
    ['līber', 'liber', 'Līber'],
  );
  assert.match(matches[0].homonym.preview.own, /laisvas/);
  assert.match(matches[1].homonym.preview.own, /knyga/);
  assert.match(matches[2].homonym.preview.own, /Liberis/);
  assert.ok(matches[0].features.every((f) => f.startsWith('ADJ;')));
  assert.ok(matches[1].features.every((f) => f.startsWith('N;')));
  assert.ok(matches[2].features.every((f) => f.startsWith('PROPN;')));
  const canis = e.search('canis').results.filter((result) => result.key === 'canis');
  assert.deepEqual(
    canis.map((result) => result.homonym.label),
    ['canis', 'Canis'],
  );
  assert.match(canis[0].homonym.preview.own, /šuo/);
  assert.match(canis[1].homonym.preview.own, /žvaigždynas/);
});

test('librum ranks liber 2 first and keeps unresolved liber and libra evidence separate', () => {
  const matches = engine.search('librum', { compact: true }).results;
  assert.deepEqual(
    matches.map(({ key, kind, objectId, uncertainHomonym }) => ({
      key,
      kind,
      objectId,
      uncertainHomonym,
    })),
    [
      { key: 'liber', kind: 'morphology', objectId: '2', uncertainHomonym: false },
      { key: 'liber', kind: 'morphology', objectId: null, uncertainHomonym: true },
      { key: 'libra', kind: 'morphology', objectId: null, uncertainHomonym: true },
    ],
  );

  const [book, unresolvedLiber, unresolvedLibra] = matches;
  assert.match(book.homonym.preview.own, /knyga/);
  assert.equal(unresolvedLiber.sourceMask, sourceBits.wiktextract);
  assert.deepEqual(unresolvedLiber.features, ['N;ACC;SG']);
  assert.equal(unresolvedLibra.sourceMask, sourceBits.latincy);
  assert.deepEqual(unresolvedLibra.features, ['N;GEN;FEM;PL']);
});

test('website search hides unresolved matches before counting and limiting results', () => {
  const session = createSearchSession(engine);
  const match = session.getSearch('librum', 1);
  assert.deepEqual(
    match.results.map(({ key, objectId }) => [key, objectId]),
    [['liber', '2']],
  );
  assert.equal(match.total, 1);
  assert.deepEqual(match.counts, { morphology: 1 });
  assert.equal(match.truncated, false);
  assert.equal(session.getSearch('abdicarat', 60).total, 0);
  assert.ok(engine.search('abdicarat').results.some((result) => result.uncertainHomonym));
});

test('binary object postings preserve exact source-specific morphology and unresolved evidence', () => {
  assert.equal(data.searchIndex.header.version, 2);
  assert.equal(data.searchIndex.header.objectIdentity, data.objectIdentity);
  data.searchIndex.validate((id) => data.homonyms[id]?.length || 1);
  for (const [query, key, objectId] of [
    ['librum', 'liber', '2'],
    ['oris', 'os', '1'],
    ['ossis', 'os', '2'],
  ]) {
    const matches = results(query).filter((r) => r.key === key && r.kind === 'morphology');
    const scoped = matches.find((r) => r.objectId === objectId);
    assert.ok(scoped, query);
    const required =
      sourceBits.unimorph |
      sourceBits.latincy |
      sourceBits.wiktextract |
      (query === 'librum' ? sourceBits.latinflexi : 0);
    assert.equal(scoped.sourceMask & required, required);
    assert.equal(scoped.frequencyTotal, query === 'librum' ? 3321 : null);
    assert.ok(scoped.features.length, query);
    assert.ok(
      matches.some((r) => r.objectId === null && r.uncertainHomonym),
      query,
    );
  }
  const liberum = results('liberum').filter((r) => r.key === 'liber');
  assert.deepEqual(
    liberum.map((r) => r.objectId),
    ['1', 'section-3', null],
  );
  assert.ok(liberum[0].features.every((f) => f.startsWith('ADJ;')));
  assert.ok(liberum[1].features.every((f) => f.startsWith('PROPN;')));
  assert.ok(liberum[2].uncertainHomonym);
  const legit = results('legit').filter((r) => r.key === 'lego');
  const reading = legit.find((r) => r.objectId === '1');
  assert.ok(reading);
  assert.ok(reading.sourceMask & sourceBits.latincy);
  assert.ok(reading.sourceMask & sourceBits.wiktextract);
  assert.ok(legit.some((r) => r.objectId === null && r.uncertainHomonym));
  assert.ok(!legit.some((r) => r.objectId === '2'));
  const edo = results('esse').filter((r) => r.key === 'edo' && r.kind === 'reference');
  assert.equal(edo.length, 1);
  assert.equal(edo[0].objectId, '2');
  assert.deepEqual(edo[0].features, []);
});

test('source numbering collisions do not reuse object IDs or translation previews', () => {
  const matches = results('capella').filter((result) => result.key === 'capella');
  assert.equal(matches.length, 4);
  assert.equal(new Set(matches.map((result) => result.homonym.id)).size, 4);
  assert.deepEqual(
    matches.map((result) => result.homonym.number),
    [1, 2, 1, 2],
  );
  assert.match(matches[0].homonym.preview.own, /ožkelė/);
  assert.match(matches[2].homonym.preview.own, /Kapela/);
  assert.equal(results('sum').filter((result) => result.key === 'sum').length, 1);
});

test('a different object catalog is rejected', () => {
  assert.throws(
    () => createSearch({ ...data, objectIdentity: '00'.repeat(32) }),
    /object identity/,
  );
});
