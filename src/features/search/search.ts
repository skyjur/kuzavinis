/** Kuzavinis search engine; no DOM, network, or external dependencies. */

export interface GrammarLabel {
  pos: string;
  label: string;
}
export interface PreviewNode {
  key: string;
  number: number;
  label: string;
  grammar: GrammarLabel[];
}
export interface PreviewBranch {
  path: PreviewNode[];
  steps: { tags: string[]; evidence: string; display: string }[];
  intermediate: { meaning: string; label: string }[];
  meaning: string;
  status: string;
}
export interface ArticlePreview {
  own: string;
  grammar: GrammarLabel[];
  branches: PreviewBranch[];
}
type ReferenceLink = [
  targetId: number,
  grammar: number,
  tags: string[],
  display: string,
  sense: number,
  context: string,
];
export interface DictionaryData {
  keys: string[];
  articles: string[];
  forms: Partial<Record<string, [number, number, ...number[]][]>>;
  features: string[];
  refs: Partial<Record<number, ReferenceLink[]>>;
  aliases: number[];
  previews?: ArticlePreview[];
  scopedPreviews?: Record<number, Record<number, ArticlePreview>>;
}

const MAX_QUERY_LENGTH = 128;
const MIN_FRAGMENT_LENGTH = 3;
const RANK = {
  exact: 0,
  reference: 1,
  morphology: 2,
  chain: 3,
  prefix: 4,
  fragment: 5,
  partialReference: 6,
};

export type MatchKind = keyof typeof RANK;
interface ReferenceEvidence {
  grammar: boolean;
  tags: string[];
  display: string;
  sense: number;
  context: string;
}
type SearchReason =
  | { type: 'headword'; rawExact: boolean }
  | { type: 'form' | 'prefix' | 'fragment'; matched: string }
  | (ReferenceEvidence & { type: 'reference'; from: number })
  | (ReferenceEvidence & { type: 'chain'; via: number })
  | (ReferenceEvidence & { type: 'partialReference'; from: number; matchKind: MatchKind });
export interface SearchMatch {
  id: number;
  key: string;
  kind: MatchKind;
  flags: number;
  features: string[];
  reasons: SearchReason[];
  alias: boolean;
}
export interface SearchResponse {
  query: string;
  normalized: string;
  results: SearchMatch[];
  counts: Partial<Record<MatchKind, number>>;
  total: number;
  truncated: boolean;
}

export function norm(value: unknown) {
  return String(value)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ji/g, 'i')
    .replace(/j/g, 'i')
    .replace(/\s+/gu, ' ');
}

export function cleanQuery(value: unknown) {
  const trimmed = String(value).trim();
  return trimmed.replace(/^[\s"'“”„‘’«»([{.,;:!?]+|[\s"'“”„‘’«»\])}.,;:!?]+$/gu, '') || trimmed;
}

function compareSearchKeys(left: string, right: string) {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

/** Find the first sorted headword that is not less than the query. */
function findPrefixStart(headwords: string[], query: string) {
  let start = 0;
  let end = headwords.length;

  while (start < end) {
    const middle = (start + end) >> 1;
    if (headwords[middle] < query) {
      start = middle + 1;
    } else {
      end = middle;
    }
  }

  return start;
}

function buildSearchIndex(data: DictionaryData) {
  const { keys, forms, features, refs, aliases } = data;
  const idsByNormalizedKey = new Map<string, number[]>();
  const idByKey = new Map(keys.map((key, id) => [key, id]));

  for (let id = 0; id < keys.length; id++) {
    const normalizedKey = norm(keys[id]);
    const ids = idsByNormalizedKey.get(normalizedKey);
    if (ids) ids.push(id);
    else idsByNormalizedKey.set(normalizedKey, [id]);
  }

  return {
    keys,
    forms,
    features,
    refs,
    aliasIds: new Set(aliases),
    idsByNormalizedKey,
    idByKey,
    headwords: [...idsByNormalizedKey.keys()].sort(compareSearchKeys),
  };
}

// Canonical reference tuples: [targetId, grammar, tags, display, sense, context].
type SearchIndex = ReturnType<typeof buildSearchIndex>;

function getSearchLinks(index: SearchIndex, id: number) {
  return index.refs[id] || [];
}

/**
 * Collect evidence by original article ID. A stronger kind replaces a weaker
 * kind, but all distinct reasons, flags and morphological features are kept.
 */
function addSearchMatch(
  index: SearchIndex,
  matches: Map<number, SearchMatch>,
  id: number,
  kind: MatchKind,
  reason: SearchReason,
  flags = 0,
  featureIds: number[] = [],
) {
  if (!Number.isInteger(id) || id < 0 || id >= index.keys.length) {
    return;
  }

  let match = matches.get(id);
  if (!match) {
    match = {
      id,
      key: index.keys[id],
      kind,
      flags: 0,
      features: [],
      reasons: [],
      alias: index.aliasIds.has(id),
    };
    matches.set(id, match);
  }

  if (RANK[kind] < RANK[match.kind]) {
    match.kind = kind;
  }
  match.flags |= flags;

  for (const featureId of featureIds) {
    const feature = index.features[featureId];
    if (feature && !match.features.includes(feature)) {
      match.features.push(feature);
    }
  }

  if (
    reason.type &&
    !match.reasons.some((existing) => JSON.stringify(existing) === JSON.stringify(reason))
  ) {
    match.reasons.push(reason);
  }
}

function collectDirectMatches(
  index: SearchIndex,
  matches: Map<number, SearchMatch>,
  rawQuery: string,
  normalizedQuery: string,
  exactIds: number[],
) {
  for (const id of exactIds) {
    addSearchMatch(index, matches, id, 'exact', {
      type: 'headword',
      rawExact: index.keys[id] === rawQuery,
    });
  }

  for (const [id, flags, ...featureIds] of index.forms[normalizedQuery] || []) {
    addSearchMatch(
      index,
      matches,
      id,
      'morphology',
      { type: 'form', matched: normalizedQuery },
      flags,
      featureIds,
    );
  }
}

function collectOriginalReferences(
  index: SearchIndex,
  matches: Map<number, SearchMatch>,
  exactIds: number[],
) {
  for (const sourceId of exactIds) {
    for (const link of getSearchLinks(index, sourceId)) {
      const [targetId, grammar, tags, display, sense, context] = link;

      // Lexical links are search candidates only from reference-only entries.
      if (grammar || index.aliasIds.has(sourceId)) {
        addSearchMatch(index, matches, targetId, 'reference', {
          type: 'reference',
          from: sourceId,
          grammar: !!grammar,
          tags,
          display,
          sense,
          context,
        });
      }
    }
  }
}

function hasSingleReferenceTarget(links: ReferenceLink[]) {
  return new Set(links.map(([targetId]) => targetId)).size === 1;
}

function selectChainLinks(index: SearchIndex, match: SearchMatch) {
  const links = getSearchLinks(index, match.id);
  if (
    index.aliasIds.has(match.id) &&
    hasSingleReferenceTarget(links) &&
    links.every(([, , , , sense]) => !sense)
  ) {
    return links;
  }

  // Follow a participle only when the independent morphology analysis agrees
  // and the original source points to a single, unambiguous participial target.
  const participialLinks = links.filter(
    ([, grammar, tags, , sense]) => grammar && tags.includes('participium') && !sense,
  );
  const isParticiple = match.features.some((feature) => feature.startsWith('V.PTCP;'));
  if (isParticiple && hasSingleReferenceTarget(participialLinks)) {
    return participialLinks;
  }

  return [];
}

function collectReferenceChains(index: SearchIndex, matches: Map<number, SearchMatch>) {
  // Snapshot the initial matches: targets added here must not trigger recursion.
  for (const match of [...matches.values()]) {
    const incoming = match.reasons.filter((reason) => reason.type === 'reference');
    if (incoming.some((reason) => reason.sense)) {
      continue;
    }

    for (const link of selectChainLinks(index, match)) {
      const [targetId, grammar, tags, display, sense, context] = link;
      if (targetId === match.id || incoming.some((reason) => reason.from === targetId)) {
        continue;
      }

      addSearchMatch(index, matches, targetId, 'chain', {
        type: 'chain',
        via: match.id,
        grammar: !!grammar,
        tags,
        display,
        sense,
        context,
      });
    }
  }
}

function collectPrefixMatches(
  index: SearchIndex,
  matches: Map<number, SearchMatch>,
  query: string,
) {
  const { headwords, idsByNormalizedKey } = index;
  const start = findPrefixStart(headwords, query);

  for (let position = start; position < headwords.length; position++) {
    const headword = headwords[position];
    if (!headword.startsWith(query)) {
      break;
    }
    if (headword === query) {
      continue;
    }
    for (const id of idsByNormalizedKey.get(headword) ?? []) {
      addSearchMatch(index, matches, id, 'prefix', { type: 'prefix', matched: headword });
    }
  }
}

function collectFragmentMatches(
  index: SearchIndex,
  matches: Map<number, SearchMatch>,
  query: string,
) {
  for (const headword of index.headwords) {
    if (headword === query || headword.startsWith(query) || !headword.includes(query)) {
      continue;
    }
    for (const id of index.idsByNormalizedKey.get(headword) ?? []) {
      addSearchMatch(index, matches, id, 'fragment', { type: 'fragment', matched: headword });
    }
  }
}

function collectPartialReferences(index: SearchIndex, matches: Map<number, SearchMatch>) {
  // Expand original grammar links once, without overriding existing evidence.
  const partialMatches = [...matches.values()].filter(
    (match) => match.kind === 'prefix' || match.kind === 'fragment',
  );
  const existingIds = new Set(matches.keys());

  for (const match of partialMatches) {
    for (const link of getSearchLinks(index, match.id)) {
      const [targetId, grammar, tags, display, sense, context] = link;
      if (!grammar || !tags?.length || targetId === match.id || existingIds.has(targetId)) {
        continue;
      }

      addSearchMatch(index, matches, targetId, 'partialReference', {
        type: 'partialReference',
        from: match.id,
        matchKind: match.kind,
        grammar: true,
        tags,
        display,
        sense,
        context,
      });
    }
  }
}

function morphologyEvidenceRank(match: SearchMatch) {
  // Evidence from both sources is preferred, then UniMorph, then headings.
  switch (match.flags) {
    case 3:
      return 0;
    case 2:
      return 1;
    case 1:
      return 2;
    default:
      return 3;
  }
}

function sortSearchMatches(
  matches: Map<number, SearchMatch>,
  rawQuery: string,
  allowedIds: Set<number> | null,
) {
  const collator = new Intl.Collator('lt', { sensitivity: 'base' });
  const visibleMatches = [...matches.values()].filter(
    (match) => !allowedIds || allowedIds.has(match.id),
  );

  return visibleMatches.sort((left, right) => {
    const rankDifference = RANK[left.kind] - RANK[right.kind];
    if (rankDifference !== 0) {
      return rankDifference;
    }

    if (left.kind === 'exact') {
      const exactDifference = Number(right.key === rawQuery) - Number(left.key === rawQuery);
      if (exactDifference !== 0) {
        return exactDifference;
      }
    }

    if (left.kind === 'morphology') {
      const evidenceDifference = morphologyEvidenceRank(left) - morphologyEvidenceRank(right);
      if (evidenceDifference !== 0) {
        return evidenceDifference;
      }
    }

    return collator.compare(left.key, right.key) || compareSearchKeys(left.key, right.key);
  });
}

function isReferenceOnlyMatch(match: SearchMatch) {
  return (
    ['reference', 'chain', 'partialReference'].includes(match.kind) &&
    !match.reasons.some((reason) => reason.type === 'form' || reason.type === 'headword')
  );
}

/** Hide only redundant unambiguous redirects, never independent evidence. */
function compactSearchMatches(
  index: SearchIndex,
  matches: Map<number, SearchMatch>,
  sortedMatches: SearchMatch[],
) {
  const hiddenIds = new Set();

  for (const match of sortedMatches) {
    if (hiddenIds.has(match.id)) {
      continue;
    }

    let id = match.id;
    const visited = new Set([id]);

    while (index.aliasIds.has(id)) {
      const links = getSearchLinks(index, id);
      if (!hasSingleReferenceTarget(links) || links.some(([, , , , sense]) => sense)) {
        break;
      }

      const targetId = links[0][0];
      if (visited.has(targetId)) {
        break;
      }
      visited.add(targetId);

      const candidate = matches.get(targetId);
      if (!candidate || RANK[candidate.kind] < RANK[match.kind]) {
        break;
      }
      if (isReferenceOnlyMatch(candidate)) {
        hiddenIds.add(targetId);
      }

      id = targetId;
    }
  }

  return sortedMatches.filter((match) => !hiddenIds.has(match.id));
}

function summarizeSearchMatches(
  rawQuery: string,
  normalizedQuery: string,
  matches: SearchMatch[],
  limit: number,
): SearchResponse {
  const counts: SearchResponse['counts'] = {};
  for (const match of matches) {
    counts[match.kind] = (counts[match.kind] || 0) + 1;
  }

  return {
    query: rawQuery,
    normalized: normalizedQuery,
    results: matches.slice(0, limit),
    counts,
    total: matches.length,
    truncated: matches.length > limit,
  };
}

function searchDictionaryIndex(
  index: SearchIndex,
  input: string,
  {
    limit = 50,
    compact = false,
    allowedIds = null,
  }: { limit?: number; compact?: boolean; allowedIds?: Set<number> | null } = {},
) {
  const rawQuery = cleanQuery(input);
  const normalizedQuery = norm(rawQuery);

  if (!normalizedQuery || normalizedQuery.length > MAX_QUERY_LENGTH) {
    return summarizeSearchMatches(rawQuery, normalizedQuery, [], 0);
  }

  const matches = new Map<number, SearchMatch>();
  const exactIds = index.idsByNormalizedKey.get(normalizedQuery) || [];

  collectDirectMatches(index, matches, rawQuery, normalizedQuery, exactIds);
  collectOriginalReferences(index, matches, exactIds);
  collectReferenceChains(index, matches);
  collectPrefixMatches(index, matches, normalizedQuery);

  if (normalizedQuery.length >= MIN_FRAGMENT_LENGTH) {
    collectFragmentMatches(index, matches, normalizedQuery);
    collectPartialReferences(index, matches);
  }

  let sortedMatches = sortSearchMatches(matches, rawQuery, allowedIds);
  if (compact) {
    sortedMatches = compactSearchMatches(index, matches, sortedMatches);
  }

  return summarizeSearchMatches(rawQuery, normalizedQuery, sortedMatches, limit);
}

export type SearchEngine = ReturnType<typeof createSearch>;

/** Prepare an index once and expose the existing search and reference API. */
export function createSearch(data: DictionaryData) {
  const index = buildSearchIndex(data);

  return {
    search: (
      input: string,
      options?: { limit?: number; compact?: boolean; allowedIds?: Set<number> | null },
    ) => searchDictionaryIndex(index, input, options),
    lookupRef: (target: string) =>
      index.idByKey.get(target) ?? index.idsByNormalizedKey.get(norm(target))?.[0] ?? null,
    links: (id: number) => getSearchLinks(index, id),
    isAlias: (id: number) => index.aliasIds.has(id),
    keys: data.keys,
    articles: data.articles,
  };
}
