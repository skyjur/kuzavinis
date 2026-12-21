import { alphabetKey } from '../indexes/alphabet.mjs';
import { formatLatinFeature as ft, formatLatinReference as gt } from '../dictionary/grammar.mjs';

export function searchScope(state) {
  return state.indexPrefix === '@saved'
    ? { prefix: null, tag: null }
    : { prefix: state.indexPrefix, tag: state.grammarTag };
}

/** Cache scoped candidate sets separately from the most recent query. */
export function createScopedSearch(dictionary) {
  const { engine, keys, getSourceGrammar } = dictionary;
  let cacheKey = '',
    cacheResult = null;
  const scopeCache = new Map();
  function scopeLabel(s) {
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
  function getSearch(q, limit, state) {
    const { prefix, tag } = searchScope(state);
    const scope = JSON.stringify([prefix, tag, dictionary.state]);
    const k = JSON.stringify([q, limit, scope]);
    if (k !== cacheKey) {
      let allowedIds = null;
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
              Array.from(ids).filter((id) => !prefix || alphabetKey(keys[id]).startsWith(prefix)),
            ),
          );
        }
        allowedIds = scopeCache.get(scope);
      }
      cacheKey = k;
      cacheResult = engine.search(q, { limit, compact: true, allowedIds });
    }
    return cacheResult;
  }
  function resultMeta(r) {
    if (r.kind === 'exact' && r.alias) {
      const tg = [...new Set(engine.links(r.id).map((l) => keys[l[0]]))];
      return tg.length ? 'Nuoroda → ' + tg.join(', ') : 'Nuoroda';
    }
    if (r.kind === 'reference' || r.kind === 'partialReference') {
      let ref = r.reasons.find((x) => x.type === r.kind);
      return (
        (ref ? keys[ref.from] + ' → ' + r.key : '') +
        (ref?.tags?.length ? ' · ' + gt(ref.tags) : '')
      );
    }
    if (r.kind === 'chain') {
      let chain = r.reasons.find((x) => x.type === 'chain');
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
