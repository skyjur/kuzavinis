import type { SearchEngine, SearchMatch, SearchResponse } from './search.ts';
import { formatLatinFeature as ft, formatLatinReference as gt } from '../dictionary/grammar.ts';

/** Retain the most recent global search response until the query or limit changes. */
export function createSearchSession(engine: SearchEngine) {
  const { keys } = engine;
  let cached: { query: string; limit: number; result: SearchResponse } | null = null;
  function getSearch(query: string, limit: number) {
    if (cached?.query !== query || cached.limit !== limit) {
      cached = {
        query,
        limit,
        result: engine.search(query, { limit, compact: true, includeUnresolved: false }),
      };
    }
    return cached.result;
  }
  function resultMeta(r: SearchMatch) {
    if (r.kind === 'exact' && r.alias) {
      const tg = [...new Set(engine.links(r.id).map((l) => keys[l[0]]))];
      return tg.length ? 'Nuoroda → ' + tg.join(', ') : 'Nuoroda';
    }
    if (r.kind === 'reference' || r.kind === 'partialReference') {
      const ref =
        r.kind === 'reference'
          ? r.reasons.find((x) => x.type === 'reference')
          : r.reasons.find((x) => x.type === 'partialReference');
      return (
        (ref ? keys[ref.from] + ' → ' + r.key : '') +
        (ref?.tags?.length ? ' · ' + gt(ref.tags) : '')
      );
    }
    if (r.kind === 'chain') {
      const chain = r.reasons.find((x) => x.type === 'chain');
      return chain
        ? 'per ' + keys[chain.via] + (chain.tags.length ? ' · ' + gt(chain.tags) : '')
        : '';
    }
    if (r.features.length)
      return ft(r.features[0]) + (r.features.length > 1 ? ' · +' + (r.features.length - 1) : '');
    return '';
  }
  return { getSearch, resultMeta };
}
