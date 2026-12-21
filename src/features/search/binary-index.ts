/**
 * Dependency-free, read-only consumer for KZIX v1/v2 (see morphology/BINARY_INDEX.md).
 * Opening an index reads only its header. Words and individual postings are
 * decoded lazily; full validation is explicit and intended for build checks.
 */

const HEADER_BYTES_V1 = 88;
const HEADER_BYTES_V2 = 120;
const WORD_HEADER_BYTES = 3;
const ANALYSIS_BYTES_V1 = 10;
const ANALYSIS_BYTES_V2 = 12;
const GRAMMAR_BYTES = 14;
const FREQUENCY_BYTES = 20;
const LITTLE_ENDIAN = true;

export const sourceBits = {
  kuzavinis: 1,
  latincy: 2,
  latinflexi: 4,
  unimorph: 8,
  wiktextract: 16,
} as const;

export const analysisFlags = {
  headword: 1,
  heading: 2,
  external: 4,
  alias: 8,
  frequencyConflict: 16,
} as const;

const pos = [
  'NOUN',
  'PROPN',
  'VERB',
  'AUX',
  'PARTICIPLE',
  'ADJ',
  'ADV',
  'PRON',
  'NUM',
  'ADP',
  'CONJ',
  'CCONJ',
  'SCONJ',
  'INTJ',
  'PART',
  'DET',
] as const;

/** Array position is the wire bit number. Keep in sync with binary_index.py. */
export const grammarVocabulary = {
  pos,
  surface_pos: pos,
  case: ['nominative', 'genitive', 'dative', 'accusative', 'ablative', 'vocative', 'locative'],
  number: ['singular', 'plural'],
  gender: ['masculine', 'feminine', 'neuter'],
  person: ['1', '2', '3'],
  tense: ['present', 'imperfect', 'future', 'perfect', 'pluperfect', 'future_perfect', 'past'],
  mood: ['indicative', 'subjunctive', 'imperative'],
  voice: ['active', 'passive'],
  verb_form: [
    'finite',
    'infinitive',
    'participle',
    'gerund',
    'gerundive',
    'supine',
    'nonfinite',
    'verbal_noun',
  ],
  aspect: ['perfective', 'imperfective'],
  degree: ['positive', 'comparative', 'superlative'],
} as const;

type GrammarField = keyof typeof grammarVocabulary;
export type GrammarMasks = Record<GrammarField, number>;
export type GrammarFeatures = Record<GrammarField, readonly string[]>;

export interface BinaryAnalysis {
  articleId: number;
  /** 0 = unresolved article; positive = article-local object ordinal. */
  objectOrdinal: number;
  grammarId: number;
  frequencyId: number;
  sourceMask: number;
  flags: number;
}

export interface BinaryWord {
  word: string;
  /** Absolute byte position of the record, not its ordinal. */
  offset: number;
  analysisCount: number;
}

export interface FrequencyCounts {
  total: number | null;
  antiquitas: number | null;
  aetasPatrum: number | null;
  mediumAevum: number | null;
  recentiorLatinitas: number | null;
}

export interface IndexHeader {
  version: number;
  objectIdentity: string | null;
  analysisBytes: number;
  articleCount: number;
  wordCount: number;
  analysisCount: number;
  grammarCount: number;
  frequencyCount: number;
  checkpointStride: number;
  checkpointCount: number;
  checkpointOffset: number;
  wordsOffset: number;
  grammarOffset: number;
  frequencyOffset: number;
  /** SHA-256 of the bound article data, or 64 zero digits for unspecified. */
  articleIdentity: string;
  byteLength: number;
}

function fail(message: string): never {
  throw new Error(`Invalid KZIX index: ${message}`);
}

function readHeader(data: DataView, bytes: Uint8Array): IndexHeader {
  if (bytes.length < HEADER_BYTES_V1 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'KZIX') {
    fail('missing header or magic');
  }
  const version = data.getUint16(4, LITTLE_ENDIAN);
  const headerBytes = version === 1 ? HEADER_BYTES_V1 : HEADER_BYTES_V2;
  const analysisBytes = version === 1 ? ANALYSIS_BYTES_V1 : ANALYSIS_BYTES_V2;
  if (
    (version !== 1 && version !== 2) ||
    data.getUint16(6, LITTLE_ENDIAN) !== headerBytes ||
    bytes.length < headerBytes
  ) {
    fail('unsupported format version or header size');
  }
  const value = (ordinal: number) => data.getUint32(8 + ordinal * 4, LITTLE_ENDIAN);
  const header: IndexHeader = {
    version,
    analysisBytes,
    objectIdentity:
      version === 2
        ? Array.from(bytes.subarray(88, 120), (byte) => byte.toString(16).padStart(2, '0')).join('')
        : null,
    byteLength: value(0),
    articleCount: value(1),
    wordCount: value(2),
    analysisCount: value(3),
    grammarCount: value(4),
    frequencyCount: value(5),
    checkpointStride: value(6),
    checkpointCount: value(7),
    checkpointOffset: value(8),
    wordsOffset: value(9),
    grammarOffset: value(10),
    frequencyOffset: value(11),
    articleIdentity: Array.from(bytes.subarray(56, 88), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join(''),
  };
  if (
    header.byteLength !== bytes.length ||
    header.articleCount > 65536 ||
    header.grammarCount < 1 ||
    header.grammarCount > 65536 ||
    header.frequencyCount > 2 ** 31 ||
    header.checkpointStride === 0 ||
    header.checkpointCount !== Math.ceil(header.wordCount / header.checkpointStride) ||
    header.checkpointOffset !== headerBytes ||
    header.wordsOffset !== header.checkpointOffset + 4 * header.checkpointCount ||
    header.grammarOffset < header.wordsOffset ||
    header.frequencyOffset !== header.grammarOffset + GRAMMAR_BYTES * header.grammarCount ||
    header.byteLength !== header.frequencyOffset + FREQUENCY_BYTES * header.frequencyCount ||
    header.analysisCount < header.wordCount ||
    header.wordCount * 4 + header.analysisCount * analysisBytes >
      header.grammarOffset - header.wordsOffset ||
    (header.wordCount === 0 &&
      (header.analysisCount !== 0 || header.wordsOffset !== header.grammarOffset))
  ) {
    fail('inconsistent section bounds or counts');
  }
  if (
    header.checkpointCount &&
    data.getUint32(header.checkpointOffset, LITTLE_ENDIAN) !== header.wordsOffset
  ) {
    fail('first checkpoint does not point to the first word');
  }
  for (let i = 0; i < GRAMMAR_BYTES; i++) {
    if (bytes[header.grammarOffset + i] !== 0) fail('grammar zero must be unknown');
  }
  return header;
}

function asciiKey(query: string): Uint8Array {
  if (query.length > 255) return new Uint8Array(0);
  const bytes = new Uint8Array(query.length);
  for (let i = 0; i < query.length; i++) {
    const code = query.charCodeAt(i);
    if (code < 32 || code > 126) return new Uint8Array(0);
    bytes[i] = code;
  }
  return bytes;
}

function compareBytes(left: Uint8Array, right: Uint8Array): number {
  const count = Math.min(left.length, right.length);
  for (let i = 0; i < count; i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return left.length - right.length;
}

function startsWith(word: Uint8Array, prefix: Uint8Array): boolean {
  if (word.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (word[i] !== prefix[i]) return false;
  }
  return true;
}

function checkId(id: number, count: number, name: string): void {
  if (!Number.isInteger(id) || id < 0 || id >= count) fail(`invalid ${name} ID ${id}`);
}

export function decodeGrammar(masks: GrammarMasks): GrammarFeatures {
  const features = {} as Record<GrammarField, string[]>;
  for (const key of Object.keys(grammarVocabulary) as GrammarField[]) {
    features[key] = grammarVocabulary[key].filter((_, bit) => (masks[key] & (1 << bit)) !== 0);
  }
  return features;
}

/**
 * Open an immutable view of an ArrayBuffer or byte slice. The caller must not
 * mutate the bytes after opening. An optional expected SHA binds article IDs
 * to the correct dictionary asset. Prefix queries must already be normalized.
 */
export function openBinaryIndex(
  buffer: ArrayBuffer | Uint8Array,
  expectedArticleIdentity?: string,
) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = Object.freeze(readHeader(data, bytes));
  if (
    expectedArticleIdentity !== undefined &&
    header.articleIdentity !== expectedArticleIdentity.toLowerCase()
  ) {
    fail('dictionary article identity mismatch');
  }

  function recordAt(offset: number) {
    if (
      !Number.isInteger(offset) ||
      offset < header.wordsOffset ||
      offset + WORD_HEADER_BYTES > header.grammarOffset
    ) {
      fail(`word offset out of bounds: ${offset}`);
    }
    const length = data.getUint8(offset);
    const analysisCount = data.getUint16(offset + 1, LITTLE_ENDIAN);
    const start = offset + WORD_HEADER_BYTES;
    const analysisOffset = start + length;
    const next = analysisOffset + analysisCount * header.analysisBytes;
    if (!length || !analysisCount || next > header.grammarOffset) fail('invalid word record');
    return {
      offset,
      key: bytes.subarray(start, analysisOffset),
      analysisCount,
      analysisOffset,
      next,
    };
  }

  function checkpoint(ordinal: number) {
    checkId(ordinal, header.checkpointCount, 'checkpoint');
    return recordAt(data.getUint32(header.checkpointOffset + ordinal * 4, LITTLE_ENDIAN));
  }

  function firstCandidate(key: Uint8Array) {
    // Upper-bound search: last checkpoint key <= query (or checkpoint zero).
    let low = 0;
    let high = header.checkpointCount;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (compareBytes(checkpoint(mid).key, key) <= 0) low = mid + 1;
      else high = mid;
    }
    return checkpoint(Math.max(0, low - 1)).offset;
  }

  function asWord(record: ReturnType<typeof recordAt>): BinaryWord {
    return {
      word: String.fromCharCode(...record.key),
      offset: record.offset,
      analysisCount: record.analysisCount,
    };
  }

  /** Yield prefix matches in ASCII order without constructing an index-sized object graph. */
  function* prefix(query: string): IterableIterator<BinaryWord> {
    const key = asciiKey(query);
    if (!key.length || !header.wordCount) return;
    let offset = firstCandidate(key);
    while (offset < header.grammarOffset) {
      const record = recordAt(offset);
      offset = record.next;
      if (compareBytes(record.key, key) < 0) continue;
      if (!startsWith(record.key, key)) return;
      yield asWord(record);
    }
  }

  function exact(query: string): BinaryWord | undefined {
    const next = prefix(query).next();
    if (next.done) return undefined;
    return next.value.word === query ? next.value : undefined;
  }

  /** Read an individual posting at a word record's byte position. */
  function analysisAt(word: BinaryWord, ordinal: number): BinaryAnalysis {
    const record = recordAt(word.offset);
    checkId(ordinal, record.analysisCount, 'analysis ordinal');
    const offset = record.analysisOffset + ordinal * header.analysisBytes;
    const analysis = {
      articleId: data.getUint16(offset, LITTLE_ENDIAN),
      objectOrdinal: header.version === 2 ? data.getUint16(offset + 10, LITTLE_ENDIAN) : 0,
      grammarId: data.getUint16(offset + 2, LITTLE_ENDIAN),
      frequencyId: data.getInt32(offset + 4, LITTLE_ENDIAN),
      sourceMask: data.getUint8(offset + 8),
      flags: data.getUint8(offset + 9),
    };
    checkId(analysis.articleId, header.articleCount, 'article');
    checkId(analysis.grammarId, header.grammarCount, 'grammar');
    if (analysis.frequencyId !== -1)
      checkId(analysis.frequencyId, header.frequencyCount, 'frequency');
    if (analysis.sourceMask & ~31 || analysis.flags & ~31) fail('unknown source or flag bits');
    if (analysis.flags & analysisFlags.headword && analysis.objectOrdinal)
      fail('headword object ordinal must be zero');
    return analysis;
  }

  function* analyses(word: BinaryWord): IterableIterator<BinaryAnalysis> {
    const count = recordAt(word.offset).analysisCount;
    for (let i = 0; i < count; i++) yield analysisAt(word, i);
  }

  function grammarAt(id: number): GrammarMasks {
    checkId(id, header.grammarCount, 'grammar');
    const start = header.grammarOffset + id * GRAMMAR_BYTES;
    const masks = {} as GrammarMasks;
    let offset = start;
    for (const key of Object.keys(grammarVocabulary) as GrammarField[]) {
      const wide = key === 'pos' || key === 'surface_pos';
      masks[key] = wide ? data.getUint16(offset, LITTLE_ENDIAN) : data.getUint8(offset);
      offset += wide ? 2 : 1;
      if (masks[key] >= 2 ** grammarVocabulary[key].length) fail(`unknown ${key} bits`);
    }
    return masks;
  }

  function frequencyAt(id: number): FrequencyCounts | null {
    if (id === -1) return null;
    checkId(id, header.frequencyCount, 'frequency');
    const offset = header.frequencyOffset + id * FREQUENCY_BYTES;
    function value(ordinal: number): number | null {
      const number = data.getInt32(offset + ordinal * 4, LITTLE_ENDIAN);
      if (number < -1) fail('frequency below missing sentinel');
      return number === -1 ? null : number;
    }
    return {
      total: value(0),
      antiquitas: value(1),
      aetasPatrum: value(2),
      mediumAevum: value(3),
      recentiorLatinitas: value(4),
    };
  }

  /** Read just the total corpus count for ranking; do not allocate a frequency object. */
  function frequencyTotalAt(id: number): number | null {
    if (id === -1) return null;
    checkId(id, header.frequencyCount, 'frequency');
    const value = data.getInt32(header.frequencyOffset + id * FREQUENCY_BYTES, LITTLE_ENDIAN);
    if (value < -1) fail('frequency below missing sentinel');
    return value === -1 ? null : value;
  }

  /** Explicit O(file size) verification for tests/builds; not called on open. */
  function validate(objectCount?: (articleId: number) => number): void {
    let count = 0;
    let postingCount = 0;
    let offset = header.wordsOffset;
    let previous: Uint8Array = new Uint8Array(0);
    while (offset < header.grammarOffset) {
      const record = recordAt(offset);
      if (
        compareBytes(previous, record.key) >= 0 ||
        record.key.some((byte) => byte < 32 || byte > 126)
      ) {
        fail('word keys must be unique, sorted printable ASCII');
      }
      if (
        count % header.checkpointStride === 0 &&
        checkpoint(count / header.checkpointStride).offset !== offset
      ) {
        fail('checkpoint does not match word ordinal');
      }
      const word = asWord(record);
      for (const posting of analyses(word)) {
        if (objectCount && posting.objectOrdinal > objectCount(posting.articleId))
          fail('invalid object ordinal');
        if (posting.flags & analysisFlags.frequencyConflict && posting.frequencyId !== -1)
          fail('conflicting frequency is not missing');
        postingCount++;
      }
      count++;
      previous = record.key;
      offset = record.next;
    }
    if (count !== header.wordCount || postingCount !== header.analysisCount)
      fail('word or analysis count mismatch');
    for (let id = 0; id < header.grammarCount; id++) grammarAt(id);
    for (let id = 0; id < header.frequencyCount; id++) frequencyAt(id);
  }

  return {
    header,
    prefix,
    exact,
    analysisAt,
    analyses,
    grammarAt,
    frequencyAt,
    frequencyTotalAt,
    validate,
  };
}
