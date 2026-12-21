import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  analysisFlags,
  decodeGrammar,
  openBinaryIndex,
  sourceBits,
} from '../src/features/search/binary-index.ts';
import { cleanQuery, norm } from '../src/features/search/search.ts';

const sourceRoot = new URL('../src/', import.meta.url);
const usage = [
  'Usage:',
  '  node morphology/inspect-index.mjs word <form> [--articles]',
  '  node morphology/inspect-index.mjs article <articleId> [--html]',
  '',
  'articleId is the zero-based number printed by the word command.',
  'Output is JSON unless --html is used.',
].join('\n');

function readJson(url) {
  return JSON.parse(readFileSync(url, 'utf8'));
}

function readAsset(asset) {
  return gunzipSync(readFileSync(new URL(asset.path, sourceRoot)));
}

function namesForMask(bits, mask) {
  return Object.entries(bits)
    .filter(([, bit]) => mask & bit)
    .map(([name]) => name);
}

function inspectWord(query, index, metadata) {
  const normalized = norm(cleanQuery(query));
  const word = index.exact(normalized);
  const postings = word
    ? Array.from(index.analyses(word), (posting) => {
        const { articleId, objectOrdinal, grammarId, frequencyId, sourceMask, flags } = posting;
        const grammarMasks = index.grammarAt(grammarId);
        const objects = metadata.homonyms?.[articleId] ?? [];
        return {
          ...posting,
          headword: metadata.keys[articleId],
          object: objectOrdinal > 0 ? (objects[objectOrdinal - 1] ?? null) : null,
          unresolvedHomonym: index.header.version >= 2 && objectOrdinal === 0 && objects.length > 1,
          grammarMasks,
          grammar: decodeGrammar(grammarMasks),
          frequency: index.frequencyAt(frequencyId),
          sources: namesForMask(sourceBits, sourceMask),
          flagNames: namesForMask(analysisFlags, flags),
        };
      })
    : [];
  return { query, normalized, indexVersion: index.header.version, word: word ?? null, postings };
}

function inspectArticle(articleId, metadata, articles) {
  return {
    articleId,
    headword: metadata.keys[articleId],
    homonyms: metadata.homonyms?.[articleId] ?? [],
    preview: metadata.previews?.[articleId] ?? null,
    html: articles[articleId],
  };
}

function main(args) {
  if (!args.length || (args.length === 1 && ['--help', '-h'].includes(args[0]))) {
    console.log(usage);
    return 0;
  }
  const [command, value, option] = args;
  const isWord = command === 'word' && value?.trim() && !value.startsWith('--');
  const isArticle = command === 'article' && /^\d+$/.test(value ?? '');
  if (
    args.length > 3 ||
    !(isWord || isArticle) ||
    (option !== undefined && option !== (isWord ? '--articles' : '--html'))
  ) {
    console.error(usage);
    return 2;
  }

  const manifest = readJson(new URL('search-asset-manifest.json', sourceRoot));
  const metadata = JSON.parse(readAsset(manifest.index));
  if (isArticle) {
    const articleId = Number(value);
    if (!Number.isSafeInteger(articleId) || articleId >= metadata.keys.length) {
      console.error(`articleId out of range: use 0–${metadata.keys.length - 1}.`);
      return 2;
    }
    const article = inspectArticle(articleId, metadata, JSON.parse(readAsset(manifest.dictionary)));
    console.log(option === '--html' ? article.html : JSON.stringify(article, null, 2));
    return 0;
  }

  const index = openBinaryIndex(readAsset(manifest.search), manifest.dictionary.rawSha);
  if (
    index.header.articleCount !== metadata.keys.length ||
    (index.header.version >= 2 && index.header.objectIdentity !== metadata.objectIdentity)
  ) {
    throw new Error('The search index and article metadata do not match.');
  }
  const report = inspectWord(value, index, metadata);
  if (option === '--articles') {
    const dictionary = JSON.parse(readAsset(manifest.dictionary));
    const articleIds = [...new Set(report.postings.map((posting) => posting.articleId))];
    report.articles = articleIds.map((articleId) =>
      inspectArticle(articleId, metadata, dictionary),
    );
  }
  console.log(JSON.stringify(report, null, 2));
  return report.word ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`inspect-index: ${error.message}`);
  process.exitCode = 2;
}
