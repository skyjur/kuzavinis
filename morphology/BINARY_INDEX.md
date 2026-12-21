# KZIX binary index, version 2

A static, immutable, little-endian prefix index. One file, no JSON, no markers,
no padding, no runtime dictionary-sized object graph. The Python encoder is
independent of SQLite and of source ingestion. The TypeScript reader is
independent of the application, the DOM, networking and ranking.

## Byte-level layout

All offsets are absolute byte positions from the beginning of the file. Values
are unsigned unless explicitly signed. Sections are contiguous in this order;
there is no padding, and numbers may be unaligned (use DataView, not an
unaligned Uint32Array).

### Header (120 bytes)

| Byte offset | Encoding | Meaning |
| ---: | --- | --- |
| 0 | 4 ASCII bytes | Magic `KZIX` |
| 4 | uint16 | Version: 2 |
| 6 | uint16 | Header size: 120 |
| 8 | uint32 | Total file size |
| 12 | uint32 | Article count (at most 65,536) |
| 16 | uint32 | Distinct word count |
| 20 | uint32 | Analysis record count |
| 24 | uint32 | Grammar table count |
| 28 | uint32 | Frequency table count |
| 32 | uint32 | Checkpoint stride (default 32, must be positive) |
| 36 | uint32 | Checkpoint count, ceil(word count / stride) |
| 40 | uint32 | Checkpoint table offset (120) |
| 44 | uint32 | Word stream offset |
| 48 | uint32 | Grammar table offset / end of word stream |
| 52 | uint32 | Frequency table offset |
| 56 | 32 bytes | SHA-256 identity of the bound article asset, all zero if unspecified |
| 88 | 32 bytes | SHA-256 of ordered article-local object IDs from the metadata, all zero if unspecified |

For the Kuzavinis adapter the identity is the raw dictionary SHA-256 from the
locked asset manifest. A reader can supply the expected identity from the
dictionary being displayed. A changed format requires a version bump.

### Sparse checkpoint table

An array of uint32 offsets, one per stride-th word (ordinals 0, 32, 64, ...).
A checkpoint always points to the first byte of a word record. Word ordinals
are not stored. The table occupies `4 * ceil(wordCount / stride)` bytes.

### Word stream

Each distinct normalized search key is stored once, in strictly increasing
ASCII byte order. The reusable encoder accepts any nonempty printable ASCII
key of length 1–255; normalization and search-key policy belong to the caller.
Kuzavinis uses its existing article/form normalization, without u/v folding,
and indexes every original headword in addition to the analyzed forms.

| Relative position | Encoding | Meaning |
| ---: | --- | --- |
| 0 | uint8 | ASCII word byte length (1–255) |
| 1 | uint16 | Number of analyses (1–65,535) |
| 3 | length bytes | Word key, no terminator |
| 3 + length | 12 bytes each | Consecutive analysis records |

Record size = 3 + word length + 12 * analysis count. The next record begins
immediately after the last analysis. No start markers or scanning backwards.

### Analysis record (12 bytes)

| Relative byte | Encoding | Meaning |
| ---: | --- | --- |
| 0 | uint16 | Original zero-based article ID |
| 2 | uint16 | Grammar table row ID |
| 4 | int32 | Frequency table row ID; -1 means no frequency |
| 8 | uint8 | Source bitmask |
| 9 | uint8 | Analysis flags |
| 10 | uint16 | Object ordinal: 0 = unresolved article; 1..n = object in source order |

| Bit | Source evidence |
| ---: | --- |
| 0 | Kuzavinis |
| 1 | LatinCy |
| 2 | LatInfLexi |
| 3 | UniMorph |
| 4 | Wiktextract |
| 5–7 | Reserved; zero |

Sources are evidence, not independent votes (UniMorph and Wiktextract share
Wiktionary lineage).

| Bit | Flag |
| ---: | --- |
| 0 | Exact original dictionary headword |
| 1 | Dictionary-derived heading evidence |
| 2 | External morphological evidence |
| 3 | Alias article |
| 4 | Conflicting observed frequency tuples (frequency ID must be -1) |
| 5–7 | Reserved; zero |

The SQLite adapter emits explicit headword records (grammar unknown) if
original heading evidence does not already provide one. It does not merge
distinct canonical grammatical readings or invent grammatical information.
The source mask and frequency include only evidence for the corresponding object ordinal. Separate unresolved evidence retains ordinal 0. Headword postings always use ordinal 0. An unsplit article has a single implicit object at ordinal 1.

The reader also accepts v1 (88-byte header, 10-byte analysis, implicit ordinal 0); v1 cannot express object-specific morphology.
The encoder does not reorder analysis records; the adapter supplies a
deterministic order. Reference edges and dictionary text remain in their
existing dictionary assets. Full native tags, versions, raw spellings, lemma
frequencies and individual evidence records stay in the authoritative SQLite
database; they are not duplicated in the browser file.

### Grammar table (14 bytes per row)

Each field is a bitmask. Zero means unspecified, not an assertion that the
feature is absent. Grammar row 0 is all zero. Multiple set bits represent
explicit syncretism or multiple source values. All undeclared bits must be 0.
The items below are in bit order, starting at bit 0.

| Byte | Encoding | Field | Bit vocabulary |
| ---: | --- | --- | --- |
| 0 | uint16 | pos | NOUN, PROPN, VERB, AUX, PARTICIPLE, ADJ, ADV, PRON, NUM, ADP, CONJ, CCONJ, SCONJ, INTJ, PART, DET |
| 2 | uint16 | surface_pos | same as pos |
| 4 | uint8 | case | nominative, genitive, dative, accusative, ablative, vocative, locative |
| 5 | uint8 | number | singular, plural |
| 6 | uint8 | gender | masculine, feminine, neuter |
| 7 | uint8 | person | 1, 2, 3 |
| 8 | uint8 | tense | present, imperfect, future, perfect, pluperfect, future_perfect, past |
| 9 | uint8 | mood | indicative, subjunctive, imperative |
| 10 | uint8 | voice | active, passive |
| 11 | uint8 | verb_form | finite, infinitive, participle, gerund, gerundive, supine, nonfinite, verbal_noun |
| 12 | uint8 | aspect | perfective, imperfective |
| 13 | uint8 | degree | positive, comparative, superlative |

The encoder interns identical grammar bytes; unknown vocabulary is rejected
instead of lost. No ordering of the masks implies grammatical or search rank.

### Frequency table (20 bytes per row)

Five signed int32 values, in order: total, Antiquitas, AetasPatrum,
MediumAeuum, RecentiorLatinitas. A value of -1 means unknown; 0 means an
observed zero. The encoder interns identical tuples. A tuple entirely missing
is represented as analysis frequency ID -1. Counts must fit signed int32.
The Kuzavinis adapter takes the observed LatInfLexi counts; if an analysis
has differing nonempty observations, it emits a conflict flag and no frequency
rather than inventing a sum or picking one silently. Original individual
counts remain in SQLite. No probability conversion or ranking happens here.

## Lookup

1. Normalize the query outside the reader. Empty/non-printable/non-ASCII
   queries have no results. A prefix is compared as bytes, not a decoded string.
2. Binary-search the checkpoint keys for the last key <= query (or checkpoint
   zero if query sorts before it).
3. From that offset, advance using the word record length until the first
   matching key. At most one checkpoint interval plus the next boundary is
   needed to locate the lower bound.
4. Yield consecutive matching words until the key no longer begins with the
   query. Decode only these returned words and the requested analysis rows.
5. The future search/ranking layer can group postings by article ID and
   prioritize flags/frequency. No typo guessing, substring lookup or ranking
   is implemented in this reader.

Opening is constant-sized header validation. The explicit `validate()` method
checks the entire word stream, order, checkpoint positions, counts, article,
grammar and frequency references, masks and grammar/frequency table values.
Use it in build checks rather than on every mobile startup. The supplied
buffer is a read-only contract; the caller must not modify it.

## Reusable Python API

```python
from binary_index import Analysis, WordRecord, SOURCES, HEADWORD, write_index

records = [
    WordRecord("est", [Analysis(
        article_id=0,
        grammar={"pos": "VERB", "tense": "present", "person": "3"},
        frequency=(1228969, 68351, 398508, 727170, 34940),
        source_mask=SOURCES["latinflexi"],
    )]),
    WordRecord("sum", [Analysis(0, {}, flags=HEADWORD,
                                source_mask=SOURCES["kuzavinis"])]),
]
with open("search.bin", "wb") as stream:
    summary = write_index(records, stream, article_count=1)
```

Add the `morphology/pipeline/` directory to the Python import path or run from
it. This stdlib-only function accepts any sorted iterable of `WordRecord` values
and a binary writable stream. It validates input ordering, numeric limits,
article IDs, grammar vocabulary and source/flag bits. It does not import
SQLite or any external package. The temporary word stream spills to disk above
8 MiB; only the sparse offsets and interned metadata remain resident. It
writes no output until all input records have been encoded and bounds checked.

Kuzavinis adapter: `python morphology/pipeline/10_compile_binary_index.py`,
or resume with `python morphology/pipeline/run.py --offline --from-stage 10`.
Outputs go to `morphology/pipeline/data/10_binary/` as search.bin, search.bin.gz
report.json and exclusions.jsonl.gz; source provenance and earlier stage outputs remain unchanged. Reviewed evidence exclusions are declared in binary_exclusions.json.

## JavaScript / TypeScript API

```ts
import { openBinaryIndex, decodeGrammar } from './binary-index.ts';

const index = openBinaryIndex(buffer, expectedDictionarySha256);
for (const word of index.prefix('er')) {
  for (const analysis of index.analyses(word)) {
    const grammar = decodeGrammar(index.grammarAt(analysis.grammarId));
    const frequency = index.frequencyAt(analysis.frequencyId);
    // Use articleId to look up original Kuzavinis text.
  }
}
```

Other methods: `exact(key)`, `analysisAt(word, ordinal)`, `grammarAt(id)`,
`frequencyAt(id)`, `frequencyTotalAt(id)`, `validate()`, and read-only `header`. The library also
accepts an existing Uint8Array view (including Node Buffer) without copying.
It does not fetch/decompress files, create application objects or normalize
input. The consumer must decompress gzip before opening. The application uses this binary asset; normalization, ranking and reference
expansion live in the separate search engine.

## Tests

```sh
python -m unittest discover -s morphology/pipeline -p 'test_*.py'
node --test tests/binary-index-tests.mjs
node morphology/validate-binary-index.mjs  # needs generated stage 10
```

The cross-language test creates its own binary fixture using the real Python
encoder. The full-data check verifies gzip round trip, all records and
checkpoints, every original headword, and est/eram/puellae regressions.
