import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import {
  openBinaryIndex,
  decodeGrammar,
  analysisFlags,
  sourceBits,
} from '../src/features/search/binary-index.ts';

// Generate a cross-language fixture from the real, reusable Python encoder.
const fixture = execFileSync('python', [
  '-c',
  `
import sys
sys.path.insert(0, "morphology/pipeline")
from binary_index import *
a = Analysis(0, {"pos":"VERB","tense":"present","person":"3"}, (1228969,68351,398508,727170,34940), SOURCES["latinflexi"] | SOURCES["wiktextract"], EXTERNAL, 2)
b = Analysis(1, {"case":["genitive","dative"], "number":"singular"}, (0,None,0,None,0), SOURCES["latinflexi"], EXTERNAL)
c = Analysis(0, {}, None, SOURCES["kuzavinis"], HEADWORD)
words = [WordRecord(w, [c]) for w in ("a", "ab", "abc", "abd", "able", "abluo", "era", "eras")]
words += [WordRecord("eram", [a,b]), WordRecord("est", [a]), WordRecord("esto", [a]), WordRecord("sum",[c]), WordRecord("z",[c])]
write_index(sorted(words, key=lambda x:x.word), sys.stdout.buffer, article_count=2, checkpoint_stride=3, article_identity=b"x"*32)
`,
]);
const identity = '78'.repeat(32);
const index = openBinaryIndex(fixture, identity);
const allWords = [
  'a',
  'ab',
  'abc',
  'abd',
  'able',
  'abluo',
  'era',
  'eram',
  'eras',
  'est',
  'esto',
  'sum',
  'z',
];

test('Python encoder and TypeScript reader agree on file and identity', () => {
  index.validate();
  assert.equal(index.header.wordCount, allWords.length);
  assert.equal(index.header.articleCount, 2);
  assert.equal(index.header.checkpointStride, 3);
  assert.throws(() => openBinaryIndex(fixture, '00'.repeat(32)), /identity/);
});

test('sparse checkpoints and prefix boundaries agree with a linear oracle', () => {
  for (const q of [
    ' ',
    'a',
    'ab',
    'abc',
    'abd',
    'abl',
    'er',
    'era',
    'eram',
    'eras',
    'es',
    'est',
    'esto',
    'ex',
    's',
    'sum',
    'z',
    'zz',
  ]) {
    assert.deepEqual(
      [...index.prefix(q)].map((record) => record.word),
      allWords.filter((word) => word.startsWith(q)),
    );
  }
  assert.equal(index.exact('ab')?.word, 'ab');
  assert.equal(index.exact('abl'), undefined);
  assert.equal(index.exact('zz'), undefined);
  assert.deepEqual([...index.prefix('')], []);
  assert.deepEqual([...index.prefix('ē')], []);
});

test('multiple articles, grammar masks, nullable and zero corpus frequency', () => {
  const match = index.exact('eram');
  assert.equal(match.analysisCount, 2);
  const [a, b] = [...index.analyses(match)];
  assert.equal(a.articleId, 0);
  assert.equal(a.objectOrdinal, 2);
  assert.equal(b.objectOrdinal, 0);
  assert.equal(b.articleId, 1);
  assert.deepEqual(decodeGrammar(index.grammarAt(a.grammarId)).tense, ['present']);
  assert.deepEqual(decodeGrammar(index.grammarAt(b.grammarId)).case, ['genitive', 'dative']);
  assert.equal(a.sourceMask, sourceBits.latinflexi | sourceBits.wiktextract);
  assert.deepEqual(index.frequencyAt(a.frequencyId), {
    total: 1228969,
    antiquitas: 68351,
    aetasPatrum: 398508,
    mediumAevum: 727170,
    recentiorLatinitas: 34940,
  });
  assert.equal(index.frequencyAt(b.frequencyId).total, 0);
  assert.equal(index.frequencyAt(b.frequencyId).antiquitas, null);
  const heading = index.analysisAt(index.exact('sum'), 0);
  assert.equal(heading.flags, analysisFlags.headword);
  assert.equal(index.frequencyAt(heading.frequencyId), null);
  assert.equal(heading.grammarId, 0);
});

test('header validation, section bounds and lazy posting validation', () => {
  const wrongMagic = Buffer.from(fixture);
  wrongMagic[0] = 0;
  assert.throws(() => openBinaryIndex(wrongMagic), /magic/);
  const wrongVersion = Buffer.from(fixture);
  wrongVersion.writeUInt16LE(3, 4);
  assert.throws(() => openBinaryIndex(wrongVersion), /version/);
  assert.throws(() => openBinaryIndex(fixture.subarray(0, -1)), /bounds/);
  const wrongArticle = Buffer.from(fixture);
  const first = index.exact('a');
  wrongArticle.writeUInt16LE(65535, first.offset + 3 + first.word.length);
  const invalid = openBinaryIndex(wrongArticle);
  assert.throws(() => invalid.validate(), /article ID/);
});

test('a byte slice of a larger buffer is read without copying', () => {
  const padded = Buffer.concat([Buffer.alloc(7), fixture, Buffer.alloc(5)]);
  const slice = padded.subarray(7, 7 + fixture.length);
  const opened = openBinaryIndex(slice, identity);
  assert.equal(opened.exact('est').word, 'est');
  opened.validate();
});

test('reader retains v1 compatibility without pretending it contains object IDs', () => {
  const legacy = execFileSync('python', [
    '-c',
    `
import sys
sys.path.insert(0,"morphology/pipeline")
from binary_index import Analysis, WordRecord, write_index
write_index([WordRecord("x",[Analysis(0,{})])],sys.stdout.buffer,article_count=1,format_version=1)
`,
  ]);
  const opened = openBinaryIndex(legacy);
  assert.equal(opened.header.version, 1);
  assert.equal(opened.analysisAt(opened.exact('x'), 0).objectOrdinal, 0);
  opened.validate();
});
