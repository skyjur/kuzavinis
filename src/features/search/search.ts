/** Single KZIX prefix index with original Kuzavinis reference expansion. */
import {
  analysisFlags,
  decodeGrammar,
  sourceBits,
  type BinaryAnalysis,
  type openBinaryIndex,
} from './binary-index.ts';
import type { Homonym } from './homonyms.ts';

export interface GrammarLabel {
  pos: string;
  label: string;
}
interface PreviewNode {
  key: string;
  number: number;
  label: string;
  grammar: GrammarLabel[];
}
interface PreviewBranch {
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
  searchIndex: ReturnType<typeof openBinaryIndex>;
  refs: Partial<Record<number, ReferenceLink[]>>;
  aliases: number[];
  previews?: ArticlePreview[];
  scopedPreviews?: Record<number, Record<number, ArticlePreview>>;
  homonyms?: Record<number, Homonym[]>;
  objectIdentity?: string;
}

const MAX_QUERY_LENGTH = 128;
const MIN_REFERENCE_PREFIX_LENGTH = 3;
const RANK = {
  exact: 0,
  reference: 1,
  morphology: 2,
  chain: 3,
  prefix: 4,
  partialReference: 5,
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
  | { type: 'form' | 'prefix'; matched: string }
  | (ReferenceEvidence & { type: 'reference'; from: number })
  | (ReferenceEvidence & { type: 'chain'; via: number })
  | (ReferenceEvidence & { type: 'partialReference'; from: number; matchKind: MatchKind });
export interface SearchMatch {
  id: number;
  key: string;
  kind: MatchKind;
  flags: number;
  sourceMask: number;
  frequencyTotal: number | null;
  features: string[];
  reasons: SearchReason[];
  alias: boolean;
  /** Article-local object identity; null means unresolved morphology. */
  objectId: string | null;
  homonym?: Homonym;
  uncertainHomonym?: boolean;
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

type SearchContext = {
  data: DictionaryData;
  aliasIds: Set<number>;
  homonyms: (id: number) => Homonym[];
};

type Candidate = SearchMatch & {
  prefixHeadword: boolean;
  prefixGrammarId: number;
  scopePostings?: { word: string; posting: BinaryAnalysis }[];
};

const POS_CODES: Partial<Record<string, string>> = {
  NOUN: 'N',
  PROPN: 'PROPN',
  VERB: 'V',
  AUX: 'V',
  PARTICIPLE: 'V.PTCP',
  ADJ: 'ADJ',
  ADV: 'ADV',
  PRON: 'PRON',
  DET: 'PRON',
  NUM: 'NUM',
  ADP: 'ADP',
  CONJ: 'CONJ',
  CCONJ: 'CONJ',
  SCONJ: 'CONJ',
  INTJ: 'INTJ',
  PART: 'PART',
};
const FEATURE_CODES: Record<string, string> = {
  nominative: 'NOM',
  genitive: 'GEN',
  dative: 'DAT',
  accusative: 'ACC',
  ablative: 'ABL',
  vocative: 'VOC',
  locative: 'LOC',
  singular: 'SG',
  plural: 'PL',
  masculine: 'MASC',
  feminine: 'FEM',
  neuter: 'NEUT',
  present: 'PRS',
  imperfect: 'IMPF',
  future: 'FUT',
  perfect: 'PRF',
  pluperfect: 'PLUP',
  future_perfect: 'FUTP',
  past: 'PST',
  indicative: 'IND',
  subjunctive: 'SBJV',
  imperative: 'IMP',
  active: 'ACT',
  passive: 'PASS',
  infinitive: 'NFIN',
  participle: 'V.PTCP',
  gerund: 'V.MSDR',
  gerundive: 'GERUNDIVE',
  supine: 'SUPINE',
  nonfinite: 'NONFIN',
  verbal_noun: 'V.MSDR',
  positive: 'POSITIVE',
  comparative: 'COMPARATIVE',
  superlative: 'SUPERLATIVE',
};

/** Convert canonical binary masks to the existing, display-only grammar token notation. */
function displayGrammar(index: DictionaryData['searchIndex'], grammarId: number): string {
  if (!grammarId) return '';
  const grammar = decodeGrammar(index.grammarAt(grammarId));
  const parts: string[] = [];
  const add = (values: readonly string[], codes: Record<string, string | undefined>) => {
    const mapped = [
      ...new Set(values.map((value) => codes[value]).filter((value): value is string => !!value)),
    ];
    if (mapped.length) parts.push(mapped.join('+'));
  };
  if (grammar.verb_form.includes('participle')) parts.push('V.PTCP');
  else add(grammar.pos, POS_CODES);
  add(
    grammar.verb_form.filter((value) => value !== 'participle'),
    FEATURE_CODES,
  );
  add(grammar.case, FEATURE_CODES);
  add(grammar.gender, FEATURE_CODES);
  add(grammar.tense, FEATURE_CODES);
  add(grammar.mood, FEATURE_CODES);
  add(grammar.person, { '1': '1', '2': '2', '3': '3' });
  add(grammar.number, FEATURE_CODES);
  add(grammar.voice, FEATURE_CODES);
  add(grammar.degree, FEATURE_CODES);
  return [...new Set(parts)].join(';');
}

function getSearchLinks(context: SearchContext, id: number) {
  return context.data.refs[id] || [];
}

function newCandidate(context: SearchContext, id: number, kind: MatchKind): Candidate {
  return {
    id,
    objectId: null,
    key: context.data.keys[id],
    kind,
    alias: context.aliasIds.has(id),
    flags: 0,
    sourceMask: 0,
    frequencyTotal: null,
    features: [],
    reasons: [],
    prefixHeadword: false,
    prefixGrammarId: 0,
  };
}

function addReason(match: Candidate, reason: SearchReason): void {
  if (!match.reasons.some((existing) => JSON.stringify(existing) === JSON.stringify(reason))) {
    match.reasons.push(reason);
  }
}

function addReference(
  context: SearchContext,
  matches: Map<number, Candidate>,
  id: number,
  kind: MatchKind,
  reason: SearchReason,
): void {
  if (!Number.isInteger(id) || id < 0 || id >= context.data.keys.length) return;
  let match = matches.get(id);
  if (!match) {
    match = newCandidate(context, id, kind);
    matches.set(id, match);
  }
  if (RANK[kind] < RANK[match.kind]) match.kind = kind;
  addReason(match, reason);
}

/** Positive observations outrank missing, which outrank observed zero. */
function frequencyRank(frequency: number | null): number {
  return frequency === null ? 0 : frequency === 0 ? -1 : frequency;
}

function postingFrequency(context: SearchContext, posting: BinaryAnalysis): number | null {
  return context.data.searchIndex.frequencyTotalAt(posting.frequencyId);
}

function collectExact(
  context: SearchContext,
  matches: Map<number, Candidate>,
  exactIds: Set<number>,
  rawQuery: string,
  word: string,
  posting: BinaryAnalysis,
): void {
  const headword = !!(posting.flags & analysisFlags.headword);
  const kind = headword ? 'exact' : 'morphology';
  let match = matches.get(posting.articleId);
  if (!match) {
    match = newCandidate(context, posting.articleId, kind);
    matches.set(posting.articleId, match);
  }
  if (RANK[kind] < RANK[match.kind]) match.kind = kind;
  match.flags |= posting.flags;
  match.sourceMask |= posting.sourceMask;
  const frequency = postingFrequency(context, posting);
  if (frequency !== null && (match.frequencyTotal === null || frequency > match.frequencyTotal)) {
    match.frequencyTotal = frequency;
  }
  if (headword) {
    exactIds.add(posting.articleId);
    addReason(match, { type: 'headword', rawExact: match.key === rawQuery });
  } else {
    if (context.homonyms(posting.articleId).length) {
      (match.scopePostings ??= []).push({ word, posting });
    }
    addReason(match, { type: 'form', matched: word });
    const feature = displayGrammar(context.data.searchIndex, posting.grammarId);
    if (feature && !match.features.includes(feature)) match.features.push(feature);
  }
}

function collectPrefix(
  context: SearchContext,
  matches: Map<number, Candidate>,
  word: string,
  posting: BinaryAnalysis,
): void {
  const headword = !!(posting.flags & analysisFlags.headword);
  let match = matches.get(posting.articleId);
  if (match && match.kind !== 'prefix') return;
  const frequency = headword ? null : postingFrequency(context, posting);
  if (match && !headword && !match.prefixHeadword && match.scopePostings?.[0]?.word === word) {
    match.scopePostings.push({ word, posting });
    if (frequencyRank(frequency) > frequencyRank(match.frequencyTotal))
      match.frequencyTotal = frequency;
    return;
  }
  if (!match) {
    match = newCandidate(context, posting.articleId, 'prefix');
    matches.set(posting.articleId, match);
  } else if (
    match.prefixHeadword ||
    (!headword && frequencyRank(frequency) <= frequencyRank(match.frequencyTotal))
  ) {
    // At most one representative prefix reading per article. Avoid retaining
    // thousands of form reasons while the user is typing a short query.
    return;
  }
  match.prefixHeadword = headword;
  match.prefixGrammarId = headword ? 0 : posting.grammarId;
  match.flags = posting.flags;
  match.sourceMask = posting.sourceMask;
  match.frequencyTotal = frequency;
  match.reasons = [{ type: 'prefix', matched: word }];
  if (context.homonyms(posting.articleId).length) {
    match.scopePostings = headword ? [] : [{ word, posting }];
  }
}

/** One range scan over the binary index, no separate headword or morphology lookup. */
function collectMatches(
  context: SearchContext,
  matches: Map<number, Candidate>,
  rawQuery: string,
  query: string,
) {
  const exactIds = new Set<number>();
  const index = context.data.searchIndex;
  for (const word of index.prefix(query)) {
    for (const posting of index.analyses(word)) {
      if (posting.objectOrdinal > (context.homonyms(posting.articleId).length || 1))
        throw new Error('Invalid dictionary object ordinal');
      if (word.word === query)
        collectExact(context, matches, exactIds, rawQuery, word.word, posting);
      else collectPrefix(context, matches, word.word, posting);
    }
  }
  return exactIds;
}

function collectOriginalReferences(
  context: SearchContext,
  matches: Map<number, Candidate>,
  exactIds: Set<number>,
) {
  for (const sourceId of exactIds) {
    for (const [targetId, grammar, tags, display, sense, refContext] of getSearchLinks(
      context,
      sourceId,
    )) {
      if (grammar || context.aliasIds.has(sourceId)) {
        addReference(context, matches, targetId, 'reference', {
          type: 'reference',
          from: sourceId,
          grammar: !!grammar,
          tags,
          display,
          sense,
          context: refContext,
        });
      }
    }
  }
}

function hasSingleReferenceTarget(links: ReferenceLink[]) {
  return new Set(links.map(([targetId]) => targetId)).size === 1;
}

function selectChainLinks(context: SearchContext, match: Candidate) {
  const links = getSearchLinks(context, match.id);
  if (
    context.aliasIds.has(match.id) &&
    hasSingleReferenceTarget(links) &&
    links.every(([, , , , sense]) => !sense)
  )
    return links;
  const participialLinks = links.filter(
    ([, grammar, tags, , sense]) => grammar && tags.includes('participium') && !sense,
  );
  const isParticiple = match.features.some((feature) => feature.startsWith('V.PTCP'));
  // An exact inflection of a source-defined participle may be coded ADJ by
  // a declension source. The original, unambiguous participial link remains authoritative.
  const sourceParticiple =
    match.reasons.some((reason) => reason.type === 'form') &&
    context.data.previews?.[match.id]?.grammar.some((label) => label.pos === 'V.PTCP');
  return (isParticiple || sourceParticiple) && hasSingleReferenceTarget(participialLinks)
    ? participialLinks
    : [];
}

function collectReferenceChains(context: SearchContext, matches: Map<number, Candidate>) {
  for (const match of [...matches.values()]) {
    if (match.kind === 'prefix') continue;
    const incoming = match.reasons.filter((reason) => reason.type === 'reference');
    if (incoming.some((reason) => reason.sense)) continue;
    for (const [targetId, grammar, tags, display, sense, refContext] of selectChainLinks(
      context,
      match,
    )) {
      if (targetId === match.id || incoming.some((reason) => reason.from === targetId)) continue;
      addReference(context, matches, targetId, 'chain', {
        type: 'chain',
        via: match.id,
        grammar: !!grammar,
        tags,
        display,
        sense,
        context: refContext,
      });
    }
  }
}

function collectPartialReferences(context: SearchContext, matches: Map<number, Candidate>) {
  const partialMatches = [...matches.values()].filter(
    (match) => match.kind === 'prefix' && match.prefixHeadword,
  );
  for (const match of partialMatches) {
    for (const [targetId, grammar, tags, display, sense, refContext] of getSearchLinks(
      context,
      match.id,
    )) {
      if (!grammar || !tags?.length || targetId === match.id) continue;
      addReference(context, matches, targetId, 'partialReference', {
        type: 'partialReference',
        from: match.id,
        matchKind: 'prefix',
        grammar: true,
        tags,
        display,
        sense,
        context: refContext,
      });
    }
  }
}

function evidenceRank(match: SearchMatch) {
  // UniMorph and Wiktextract share lineage; never count them as independent votes.
  const sources = match.sourceMask;
  return (
    Number(!!(sources & sourceBits.kuzavinis)) +
    Number(!!(sources & sourceBits.latincy)) +
    Number(!!(sources & sourceBits.latinflexi)) +
    Number(!!(sources & (sourceBits.unimorph | sourceBits.wiktextract)))
  );
}

function sortSearchMatches(matches: Iterable<Candidate>, rawQuery: string) {
  const collator = new Intl.Collator('lt', { sensitivity: 'base' });
  return [...matches].sort((left, right) => {
    const rank = RANK[left.kind] - RANK[right.kind];
    if (rank) return rank;
    if (left.kind === 'exact') {
      const exact = Number(right.key === rawQuery) - Number(left.key === rawQuery);
      if (exact) return exact;
    }
    if (left.kind === 'prefix') {
      const heading = Number(right.prefixHeadword) - Number(left.prefixHeadword);
      if (heading) return heading;
    }
    if (left.kind === 'morphology' || (left.kind === 'prefix' && !left.prefixHeadword)) {
      const unresolved = Number(!!left.uncertainHomonym) - Number(!!right.uncertainHomonym);
      if (unresolved) return unresolved;
      const frequency = frequencyRank(right.frequencyTotal) - frequencyRank(left.frequencyTotal);
      if (frequency) return frequency;
      const evidence = evidenceRank(right) - evidenceRank(left);
      if (evidence) return evidence;
    }
    return collator.compare(left.key, right.key) || compareSearchKeys(left.key, right.key);
  });
}

function isReferenceOnlyMatch(match: Candidate) {
  return (
    ['reference', 'chain', 'partialReference'].includes(match.kind) &&
    !match.reasons.some((reason) => ['form', 'headword', 'prefix'].includes(reason.type))
  );
}

function compactSearchMatches(
  context: SearchContext,
  matches: Map<number, Candidate>,
  sorted: Candidate[],
) {
  const hidden = new Set<number>();
  for (const match of sorted) {
    if (hidden.has(match.id)) continue;
    let id = match.id;
    const visited = new Set([id]);
    while (context.aliasIds.has(id)) {
      const links = getSearchLinks(context, id);
      if (!hasSingleReferenceTarget(links) || links.some(([, , , , sense]) => sense)) break;
      const target = links[0][0];
      if (visited.has(target)) break;
      visited.add(target);
      const candidate = matches.get(target);
      if (!candidate || RANK[candidate.kind] < RANK[match.kind]) break;
      if (isReferenceOnlyMatch(candidate)) hidden.add(target);
      id = target;
    }
  }
  return sorted.filter((match) => !hidden.has(match.id));
}

/** Read explicit object ordinals from the binary. Zero is unresolved; never infer a homonym from grammar. */
function expandHomonyms(context: SearchContext, match: Candidate): Candidate[] {
  const scopes = context.homonyms(match.id);
  if (!scopes.length) return [{ ...match, objectId: '0' }];
  const headword = match.kind === 'exact' || (match.kind === 'prefix' && match.prefixHeadword);
  const rows = new Map<string | null, Candidate>();

  function rowFor(scope?: Homonym) {
    const objectId = scope?.id ?? null;
    let row = rows.get(objectId);
    if (!row) {
      row = {
        ...match,
        objectId,
        homonym: scope,
        uncertainHomonym: !scope,
        flags: 0,
        sourceMask: 0,
        frequencyTotal: null,
        features: [],
        reasons: [],
        prefixGrammarId: 0,
      };
      rows.set(objectId, row);
    }
    return row;
  }

  if (headword) {
    for (const scope of scopes) {
      const row = rowFor(scope);
      row.reasons = match.reasons.filter(
        (reason) => reason.type === 'headword' || reason.type === 'prefix',
      );
      row.flags = analysisFlags.headword;
      row.sourceMask = sourceBits.kuzavinis;
    }
  }

  for (const reason of match.reasons) {
    if (!('sense' in reason)) continue;
    const matching = scopes.filter((scope) => reason.sense > 0 && scope.number === reason.sense);
    if (matching.length === 1) {
      const row = rowFor(matching[0]);
      addReason(row, reason);
      row.sourceMask |= sourceBits.kuzavinis;
    } else if (!headword) {
      addReason(rowFor(), reason);
    }
  }

  for (const { word, posting } of match.scopePostings || []) {
    if (posting.objectOrdinal) {
      const scope = scopes[posting.objectOrdinal - 1];
      if (!scope) throw new Error('Invalid dictionary object ordinal');
      addScopePosting(rowFor(scope), word, posting);
    } else if (!headword) {
      addScopePosting(rowFor(), word, posting);
    }
  }

  function addScopePosting(row: Candidate, word: string, posting: BinaryAnalysis) {
    row.sourceMask |= posting.sourceMask;
    row.flags |= posting.flags;
    const frequency = postingFrequency(context, posting);
    if (frequency !== null && (row.frequencyTotal === null || frequency > row.frequencyTotal)) {
      row.frequencyTotal = frequency;
    }
    const feature = displayGrammar(context.data.searchIndex, posting.grammarId);
    if (feature && !row.features.includes(feature)) row.features.push(feature);
    addReason(row, { type: match.kind === 'prefix' ? 'prefix' : 'form', matched: word });
  }

  const result = [];
  for (const scope of scopes) {
    const row = rows.get(scope.id);
    if (row) result.push(row);
  }
  const unresolved = rows.get(null);
  if (unresolved) result.push(unresolved);
  for (const row of result) {
    if (!headword) row.kind = bestReasonKind(row.reasons);
  }
  return result;
}

function bestReasonKind(reasons: SearchReason[]): MatchKind {
  return reasons.reduce<MatchKind>((best, reason) => {
    const kind =
      reason.type === 'form' ? 'morphology' : reason.type === 'headword' ? 'exact' : reason.type;
    return RANK[kind] < RANK[best] ? kind : best;
  }, 'partialReference');
}

function summarize(
  context: SearchContext,
  rawQuery: string,
  query: string,
  matches: Candidate[],
  limit: number,
  includeUnresolved: boolean,
): SearchResponse {
  const expanded = matches.flatMap((match) => expandHomonyms(context, match));
  const visible = includeUnresolved
    ? expanded
    : expanded.filter((match) => !match.uncertainHomonym);
  matches = sortSearchMatches(visible, rawQuery);
  const counts: SearchResponse['counts'] = {};
  for (const match of matches) counts[match.kind] = (counts[match.kind] || 0) + 1;
  const results = matches
    .slice(0, limit)
    .map(({ prefixHeadword, prefixGrammarId, scopePostings, ...match }) => {
      if (match.kind === 'prefix' && !prefixHeadword && prefixGrammarId) {
        const feature = displayGrammar(context.data.searchIndex, prefixGrammarId);
        if (feature) match.features = [feature];
      }
      return match;
    });
  return {
    query: rawQuery,
    normalized: query,
    results,
    counts,
    total: matches.length,
    truncated: matches.length > limit,
  };
}

type SearchOptions = { limit?: number; compact?: boolean; includeUnresolved?: boolean };

function searchDictionaryIndex(
  context: SearchContext,
  input: string,
  { limit = 50, compact = false, includeUnresolved = true }: SearchOptions = {},
) {
  const rawQuery = cleanQuery(input);
  const query = norm(rawQuery);
  if (!query || query.length > MAX_QUERY_LENGTH)
    return summarize(context, rawQuery, query, [], 0, includeUnresolved);
  const matches = new Map<number, Candidate>();
  const exactIds = collectMatches(context, matches, rawQuery, query);
  collectOriginalReferences(context, matches, exactIds);
  collectReferenceChains(context, matches);
  if (query.length >= MIN_REFERENCE_PREFIX_LENGTH) collectPartialReferences(context, matches);
  let sorted = sortSearchMatches(matches.values(), rawQuery);
  if (compact) sorted = compactSearchMatches(context, matches, sorted);
  return summarize(context, rawQuery, query, sorted, Math.max(0, limit), includeUnresolved);
}

export type SearchEngine = ReturnType<typeof createSearch>;

/** Prepare metadata and expose the existing search and reference API. No search structure is built. */
export function createSearch(data: DictionaryData) {
  if (data.searchIndex.header.articleCount !== data.keys.length)
    throw new Error('Search index article count mismatch');
  if (
    data.objectIdentity &&
    data.searchIndex.header.version === 2 &&
    data.searchIndex.header.objectIdentity !== data.objectIdentity
  )
    throw new Error('Search index dictionary object identity mismatch');
  const homonyms = (id: number) => data.homonyms?.[id] || [];
  const context = { data, aliasIds: new Set(data.aliases), homonyms };
  return {
    search: (input: string, options?: SearchOptions) =>
      searchDictionaryIndex(context, input, options),
    lookupRef: (target: string) => {
      const word = data.searchIndex.exact(norm(target));
      if (!word) return null;
      let fallback: number | null = null;
      for (const posting of data.searchIndex.analyses(word)) {
        if (!(posting.flags & analysisFlags.headword)) continue;
        if (data.keys[posting.articleId] === target) return posting.articleId;
        if (fallback === null || posting.articleId < fallback) fallback = posting.articleId;
      }
      return fallback;
    },
    links: (id: number) => getSearchLinks(context, id),
    homonyms,
    isAlias: (id: number) => context.aliasIds.has(id),
    keys: data.keys,
    articles: data.articles,
  };
}
