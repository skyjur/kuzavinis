/** Build-time verification of the full binary export using the actual JS consumer. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  openBinaryIndex,
  analysisFlags,
  decodeGrammar,
  sourceBits,
} from '../src/features/search/binary-index.ts';
import { norm } from '../src/features/search/search.ts';

const dir = new URL('./pipeline/data/10_binary/', import.meta.url);
const manifest = JSON.parse(
  fs.readFileSync(new URL('../src/asset-manifest.json', import.meta.url)),
);
const bytes = fs.readFileSync(new URL('search.bin', dir));
const report = JSON.parse(fs.readFileSync(new URL('report.json', dir)));
assert.deepEqual(gunzipSync(fs.readFileSync(new URL('search.bin.gz', dir))), bytes);
const index = openBinaryIndex(bytes, manifest.dictionary.rawSha);
index.validate();
assert.equal(index.header.wordCount, report.counts.words);
assert.equal(index.header.analysisCount, report.counts.analyses);

const original = JSON.parse(
  gunzipSync(fs.readFileSync(new URL('../src/' + manifest.index.path, import.meta.url))),
);
assert.equal(index.header.articleCount, original.keys.length);
for (let id = 0; id < original.keys.length; id++) {
  const word = index.exact(norm(original.keys[id]));
  assert.ok(word, `missing headword ${original.keys[id]}`);
  assert.ok(
    [...index.analyses(word)].some(
      (row) => row.articleId === id && row.flags & analysisFlags.headword,
    ),
    `missing exact headword evidence for ${original.keys[id]}`,
  );
}
for (const [word, tense, person, total] of [
  ['est', 'present', '3', 1228969],
  ['eram', 'imperfect', '1', 1641],
]) {
  const wordRecord = index.exact(word);
  assert.ok(wordRecord);
  const matching = [...index.analyses(wordRecord)].filter((row) => {
    const grammar = decodeGrammar(index.grammarAt(row.grammarId));
    return (
      original.keys[row.articleId] === 'sum' &&
      grammar.tense.includes(tense) &&
      grammar.person.includes(person)
    );
  });
  assert.ok(
    matching.some(
      (row) =>
        row.sourceMask & sourceBits.latinflexi &&
        index.frequencyAt(row.frequencyId)?.total === total,
    ),
  );
  assert.ok(matching.some((row) => row.sourceMask & sourceBits.latincy));
}
const puellae = index.exact('puellae');
for (const grammaticalCase of ['genitive', 'dative', 'nominative', 'vocative']) {
  assert.ok(
    [...index.analyses(puellae)].some(
      (row) =>
        original.keys[row.articleId] === 'puella' &&
        decodeGrammar(index.grammarAt(row.grammarId)).case.includes(grammaticalCase),
    ),
  );
}
console.log(
  `KZIX: validated ${index.header.wordCount} words, ${index.header.analysisCount} analyses, all ${index.header.articleCount} original headwords, gzip round trip and morphology regressions.`,
);
