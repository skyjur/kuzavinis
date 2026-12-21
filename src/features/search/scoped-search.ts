import type { SearchMatch, SearchResponse } from './search.ts';
import type { NavigationState } from '../navigation/navigation.ts';
import type { createDictionarySession } from '../dictionary/dictionary.ts';
import { alphabetKey } from '../indexes/alphabet.ts';
import { formatLatinFeature as ft, formatLatinReference as gt } from '../dictionary/grammar.ts';

export function searchScope(state: NavigationState) {
  return state.indexPrefix === '@saved'
    ? { prefix: null, tag: null }
    : { prefix: state.indexPrefix, tag: state.grammarTag };
}

/** Cache scoped candidate sets separately from the most recent query. */
export function createScopedSearch(dictionary: ReturnType<typeof createDictionarySession>) {
  const { engine, keys, getSourceGrammar } = dictionary;
  let cached: { key: string; result: SearchResponse } | null = null;
  const scopeCache = new Map<string, Set<number>>();
  function scopeLabel(s: NavigationState) {
    const { prefix, tag } = searchScope(s);
    return [
      tag !== null
        ? dictionary.state === 'ready'
          ? getSourceGrammar().node(tag)?.label || 'Gramatinis indeksas'
          : 'Gramatinis indeksas'
        : null,
      prefix || null,
    ]
      .filter(Boolean)
      .join(' › ');
  }
  function getSearch(q: string, limit: number, state: NavigationState) {
    const { prefix, tag } = searchScope(state);
    const scope = JSON.stringify([prefix, tag, dictionary.state]);
    const k = JSON.stringify([q, limit, scope]);
    if (cached?.key !== k) {
      let allowedIds: Set<number> | null = null;
      if (prefix || tag !== null) {
        if (!scopeCache.has(scope)) {
          const ids =
            tag !== null
              ? dictionary.state === 'ready'
                ? getSourceGrammar().ids(tag)
                : []
              : keys.map((_, i) => i);
          scopeCache.set(
            scope,
            new Set(
              Array.from<number>(ids).filter(
                (id) => !prefix || alphabetKey(keys[id]).startsWith(prefix),
              ),
            ),
          );
        }
        allowedIds = scopeCache.get(scope) ?? null;
      }
      cached = { key: k, result: engine.search(q, { limit, compact: true, allowedIds }) };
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
  return { scopeLabel, getSearch, resultMeta };
}
