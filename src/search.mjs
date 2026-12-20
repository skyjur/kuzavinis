/** Kuzavinis search engine; no DOM, network, or external dependencies. */
export const norm = (s) =>
  String(s)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ji/g, 'i')
    .replace(/j/g, 'i')
    .replace(/\s+/gu, ' ');
export const cleanQuery = (s) =>
  String(s)
    .trim()
    .replace(/^[\s"'“”„‘’«»([{.,;:!?]+|[\s"'“”„‘’«»\])}.,;:!?]+$/gu, '') || String(s).trim();
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const RANK = {
  exact: 0,
  reference: 1,
  morphology: 2,
  chain: 3,
  prefix: 4,
  fragment: 5,
  partialReference: 6,
};
export function createSearch(data) {
  const { keys, forms, features, refs, aliases } = data;
  const aliasSet = new Set(aliases),
    byNorm = new Map(),
    idByKey = new Map(keys.map((k, i) => [k, i]));
  for (let i = 0; i < keys.length; i++) {
    const n = norm(keys[i]);
    if (!byNorm.has(n)) byNorm.set(n, []);
    byNorm.get(n).push(i);
  }
  const heads = [...byNorm.keys()].sort(compare);
  const lower = (arr, s) => {
    let l = 0,
      r = arr.length;
    while (l < r) {
      let m = (l + r) >> 1;
      if (arr[m] < s) l = m + 1;
      else r = m;
    }
    return l;
  };
  const links = (id) => refs[id] || [];
  const lookupRef = (target) => idByKey.get(target) ?? byNorm.get(norm(target))?.[0] ?? null;
  function search(input, { limit = 50, compact = false, allowedIds = null } = {}) {
    const raw = cleanQuery(input),
      q = norm(raw);
    if (!q || q.length > 128)
      return { query: raw, normalized: q, results: [], counts: {}, total: 0, truncated: false };
    const found = new Map();
    function add(id, kind, reason = {}, flags = 0, featureIds = []) {
      if (!Number.isInteger(id) || id < 0 || id >= keys.length) return;
      let r = found.get(id);
      if (!r) {
        r = {
          id,
          key: keys[id],
          kind,
          flags: 0,
          features: [],
          reasons: [],
          alias: aliasSet.has(id),
        };
        found.set(id, r);
      }
      if (RANK[kind] < RANK[r.kind]) r.kind = kind;
      r.flags |= flags;
      for (const f of featureIds) {
        const v = features[f];
        if (v && !r.features.includes(v)) r.features.push(v);
      }
      if (reason.type && !r.reasons.some((x) => JSON.stringify(x) === JSON.stringify(reason)))
        r.reasons.push(reason);
      return r;
    }
    const exact = byNorm.get(q) || [];
    for (const id of exact) add(id, 'exact', { type: 'headword', rawExact: keys[id] === raw });
    const direct = forms[q] || [];
    for (const [id, flags, ...fids] of direct)
      add(id, 'morphology', { type: 'form', matched: q }, flags, fids);
    // All original grammatical links from exact matches; non-grammatical links
    // are search candidates only from reference-only entries.
    for (const src of exact) {
      for (const l of links(src)) {
        const [target, grammar, tags, display, sense, context] = l;
        if (grammar || aliasSet.has(src))
          add(target, 'reference', {
            type: 'reference',
            from: src,
            grammar: !!grammar,
            tags,
            display,
            sense,
            context,
          });
      }
    }
    // Controlled multi-hop traversal. Never flatten ambiguous redirects. For a
    // participle, follow only if the independent aligned UniMorph analysis
    // explicitly says V.PTCP and the original source has one participial target.
    for (const r of [...found.values()]) {
      const src = r.id;
      const incoming = r.reasons.filter((x) => x.type === 'reference');
      if (incoming.some((x) => x.sense)) continue;
      const own = links(src);
      const pt = own.filter((l) => l[1] && l[2].includes('participium') && !l[4]);
      let next = [];
      if (aliasSet.has(src) && new Set(own.map((l) => l[0])).size === 1 && own.every((l) => !l[4]))
        next = own;
      else if (
        r.features.some((f) => f.startsWith('V.PTCP;')) &&
        new Set(pt.map((l) => l[0])).size === 1
      )
        next = pt;
      for (const l of next) {
        if (l[0] === src || incoming.some((x) => x.from === l[0])) continue;
        add(l[0], 'chain', {
          type: 'chain',
          via: src,
          grammar: !!l[1],
          tags: l[2],
          display: l[3],
          sense: l[4],
          context: l[5],
        });
      }
    }
    // Prefix and substring search apply to headwords, not the huge inflection
    // vocabulary. Exact/morphological results always remain ahead of these.
    for (let i = lower(heads, q); i < heads.length && heads[i].startsWith(q); i++) {
      const h = heads[i];
      if (h === q) continue;
      for (const id of byNorm.get(h)) add(id, 'prefix', { type: 'prefix', matched: h });
    }
    if (q.length >= 3)
      for (const h of heads) {
        if (h !== q && !h.startsWith(q) && h.includes(q))
          for (const id of byNorm.get(h)) add(id, 'fragment', { type: 'fragment', matched: h });
      }
    // Expand explicit grammatical links of partial headword matches once.
    // Never promote partial evidence above direct results, follow lexical links,
    // or recursively expand another target. Short queries remain unchanged.
    if (q.length >= 3) {
      const partial = [...found.values()].filter(
        (r) => r.kind === 'prefix' || r.kind === 'fragment',
      );
      const directIds = new Set(found.keys());
      for (const r of partial)
        for (const l of links(r.id)) {
          const [target, grammar, tags, display, sense, context] = l;
          if (!grammar || !tags?.length || target === r.id || directIds.has(target)) continue;
          add(target, 'partialReference', {
            type: 'partialReference',
            from: r.id,
            matchKind: r.kind,
            grammar: true,
            tags,
            display,
            sense,
            context,
          });
        }
    }
    const collator = new Intl.Collator('lt', { sensitivity: 'base' });
    const evidence = (r) => (r.flags === 3 ? 0 : r.flags === 2 ? 1 : r.flags === 1 ? 2 : 3);
    const all = [...found.values()]
      .filter((r) => !allowedIds || allowedIds.has(r.id))
      .sort(
        (a, b) =>
          RANK[a.kind] - RANK[b.kind] ||
          (a.kind === 'exact' ? Number(b.key === raw) - Number(a.key === raw) : 0) ||
          (a.kind === 'morphology' ? evidence(a) - evidence(b) : 0) ||
          collator.compare(a.key, b.key) ||
          compare(a.key, b.key),
      );
    // Compact presentation: suppress only reference-derived rows reachable
    // through an earlier unambiguous redirect; retain independent matches.
    if (compact) {
      const hidden = new Set();
      for (const r of all) {
        if (hidden.has(r.id)) continue;
        let id = r.id;
        const seen = new Set([id]);
        while (aliasSet.has(id)) {
          const own = links(id);
          if (!own.length || own.some((l) => l[4]) || new Set(own.map((l) => l[0])).size !== 1)
            break;
          const target = own[0][0];
          if (seen.has(target)) break;
          seen.add(target);
          const candidate = found.get(target);
          if (!candidate || RANK[candidate.kind] < RANK[r.kind]) break;
          if (
            ['reference', 'chain', 'partialReference'].includes(candidate.kind) &&
            !candidate.reasons.some((x) => x.type === 'form' || x.type === 'headword')
          )
            hidden.add(target);
          id = target;
        }
      }
      for (let i = all.length - 1; i >= 0; i--) if (hidden.has(all[i].id)) all.splice(i, 1);
    }
    const counts = {};
    for (const r of all) counts[r.kind] = (counts[r.kind] || 0) + 1;
    return {
      query: raw,
      normalized: q,
      results: all.slice(0, limit),
      counts,
      total: all.length,
      truncated: all.length > limit,
    };
  }
  return {
    search,
    lookupRef,
    links,
    isAlias: (id) => aliasSet.has(id),
    keys,
    articles: data.articles,
  };
}
