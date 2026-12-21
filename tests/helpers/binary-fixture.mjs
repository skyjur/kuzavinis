import { execFileSync } from 'node:child_process';
import {
  openBinaryIndex,
  analysisFlags,
  sourceBits,
} from '../../src/features/search/binary-index.ts';
import { norm } from '../../src/features/search/search.ts';

/** Use the same reusable Python compiler to create small reference-test fixtures. */
export function binaryFixture({ keys, aliases = [], refs = {}, articles = [], postings = {} }) {
  const entries = new Map();
  function add(word, analysis) {
    if (!entries.has(word)) entries.set(word, []);
    entries.get(word).push(analysis);
  }
  keys.forEach((key, id) =>
    add(norm(key), {
      article_id: id,
      grammar: {},
      source_mask: sourceBits.kuzavinis,
      flags: analysisFlags.headword | (aliases.includes(id) ? analysisFlags.alias : 0),
    }),
  );
  for (const [word, analyses] of Object.entries(postings)) {
    for (const analysis of analyses)
      add(word, {
        article_id: analysis.articleId,
        grammar: analysis.grammar ?? {},
        frequency: analysis.frequency ?? null,
        source_mask: analysis.sourceMask ?? sourceBits.latinflexi,
        flags: analysisFlags.external,
      });
  }
  const input = {
    articleCount: keys.length,
    words: [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  };
  const buffer = execFileSync(
    'python',
    [
      '-c',
      `
import json,sys
sys.path.insert(0,"morphology/pipeline")
from binary_index import Analysis, WordRecord, write_index
fixture=json.load(sys.stdin)
write_index((WordRecord(word,[Analysis(**row) for row in rows]) for word,rows in fixture["words"]),
            sys.stdout.buffer,article_count=fixture["articleCount"],checkpoint_stride=2)
`,
    ],
    { input: JSON.stringify(input) },
  );
  return { keys, aliases, refs, articles, searchIndex: openBinaryIndex(buffer) };
}
