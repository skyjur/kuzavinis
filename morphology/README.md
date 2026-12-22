# Morphology index database

This is a new, offline data-preparation pipeline for Kuzavinis. The canonical dictionary is unchanged. Stages 10–11 produce a compact browser search artifact consumed by the new prefix-only search engine.

## Build and inspect

Use Python 3.12:

```sh
python -m pip install -r morphology/pipeline/requirements.txt
python morphology/pipeline/run.py
python -m unittest discover -s morphology/pipeline -p 'test_*.py'
```

All inputs and outputs live in `morphology/pipeline/data/`, one numbered folder
per stage. No stage deletes or overwrites a preceding stage's data. Re-running a
stage replaces only that stage's files; archive the existing data directory
first if comparing separate runs. Use `--offline` to verify local source files
and `--from-stage 06` to resume after verifying earlier report hashes. Each
numbered Python file is runnable on its own and has an input/output docstring.
Stage-specific reports include checksums, sizes and counts; the run manifest
links them to scripts and the source lock. See the [source lock](pipeline/sources.lock.json)
for exact versions, URLs, source byte sizes and SHA-256 digests.

| Stage | Outputs in data/ | Purpose |
| --- | --- | --- |
| 00 | 00_sources | Locked source snapshots, report |
| 01 | 01_kuzavinis | All article IDs, lexical object catalog, original references, heading-derived forms |
| 02 | 02_latincy | Whitaker/LatinCy generated forms, raw UD tags, unmatched lemmas |
| 03 | 03_wiktextract | Wiktionary tables and explicit form-of records, rejects |
| 04 | 04_latinflexi | LatInfLexi paradigms, lexeme/cell IDs, period frequencies, rejects |
| 04b | 04b_unimorph | UniMorph source records (not the old merged mappings) |
| 05 | 05_normalized | Canonical grammatical features + original tags, rejects |
| 06 | 06_aligned | Accepted article IDs and alignment reasons, rejects with candidates |
| 07 | 07_merged | Relational, indexed SQLite database |
| 07b | 07b_objects | Independent lexical-object alignment, scoped SQLite copy and per-lexeme audit |
| 08 | 08_validated | Regression checks and source coverage |
| 09 | 09_exported | Portable gzip database and checksums |
| 10 | 10_binary | Compact versioned binary prefix index, gzip and report |
| 11 | 11_web | Content-addressed binary and compact metadata assets, runtime manifest |

The GitHub workflow builds the database and preserves all stage files in
downloadable artifacts, including rejection reports and source snapshots. Stage 10 uses the standalone, database-independent Python encoder and emits a second artifact for the TypeScript consumer. See [KZIX binary format](BINARY_INDEX.md).
These are large and not tracked in the Git history. Artifacts expire after
90 days; archive the exact raw source files for longer-term reproducibility.
In particular, the Kaikki download URL is mutable: if its SHA changes, restore
the archived snapshot instead of treating a later dump as the same input.

## Alignment and quality

Kuzavinis is authoritative for **article membership and IDs**, including
aliases. Inflected surface forms may be absent from the headword list, but
their target article may not. Match normalized source lemma and compatible
lexical POS; only if there are no exact normalized spelling matches try an
unambiguous u/v-folded match. Unknown/incompatible POS, ambiguous matches and
non-dictionary lemmas are rejected, not guessed using word shape. Explicit
reviewed exceptions are kept in [alignment_overrides.json](pipeline/alignment_overrides.json)
with an expected immutable article ID and reason. Original reference edges
remain distinct from morphological evidence; original heading records do not
borrow the old UniMorph grammar.

The [empty grammar audit](empty-grammar-fix-list.csv) lists articles whose
original preview has no grammar labels. Where the printed heading makes the
lexical POS clear, [reviewed article POS entries](pipeline/reviewed_article_pos.json)
supply that POS to stage 01 so stage 06 can evaluate external forms against it.
Stage 01 checks the article ID and headword and requires a single lexical object
without existing grammar labels. Rebuild the morphology index to make newly
aligned forms searchable.

This is conservative lexical alignment, not manual linguistic validation of
every paradigm. A matching spelling and POS can still conceal homonyms,
source errors, unattested generated forms and discrepancies in grammatical
conventions. The data retains these signals so the forthcoming engine can
rank, filter and show ambiguities. No source has been established as universally
correct. Kaikki and UniMorph share Wiktionary lineage; do not treat them as
two independent votes. UniMorph is retained as separately identifiable fallback
evidence until its unique useful coverage is reviewed. This is not a benchmark
against the existing engine.

## Database schema

`article` has the original 0-based Kuzavinis ID, headword, grammar labels,
lexical POS, alias flag. `reference_edge` retains original endpoints, ordinal,
grammatical flag, tags, display text, sense and context.

`analysis` is a unique (article ID, normalized surface form, canonical grammar)
tuple. Different analyses of the same word are preserved. Normalized and
u/v-folded keys have lookup indexes. Grammatical features are JSON (case,
number, gender, tense, mood, person, voice, degree, verb form, aspect, POS
where known). Native tags are retained separately; incomplete or differently
encoded analyses are not forced to merge into one full paradigm cell.

`evidence` links to an analysis and a source record. Fields include source ID,
original spelling, source lemma and native POS, source record identifier,
raw tags, alignment method, and source metadata JSON (LatinCy entry ID, age,
frequency category, alternate status; LatInfLexi lexeme/cell IDs, lemma counts,
phonological form; Wiktextract sense/table lineage). Historical counts are
nullable integers: total, Antiquitas, AetasPatrum, MediumAeuum, RecentiorLatinitas.
A zero means an observed zero, NULL means no observation. Counts are never added
together across sources or shared between grammatical readings. Corpus counts
are source-specific observations, not probabilities. Whitaker letter categories
are not corpus counts.

`source` retains version, URL, licence, family and locked input manifest. All
foreign keys are validated. The complete SQLite database is a development-time
source for the compact KZIX search asset, not a proposed browser download.
The binary reader is integrated into the application; original dictionary references and previews are a separate non-searchable metadata asset.

Example (after decompressing the portable database or using 07b_objects):

```sql
SELECT k.headword, a.grammar, e.source_id, e.original_form,
       e.frequency_total, e.frequency_antiquitas,
       e.frequency_aetas_patrum, e.frequency_medium_aevum,
       e.frequency_recentior_latinitas
FROM analysis a JOIN article k ON k.id = a.article_id
JOIN evidence e ON e.analysis_id = a.id
WHERE a.form = 'est' AND k.headword = 'sum';
```

## Source rights and attribution

* Kuzavinis: original dictionary rights and attribution remain separate from
  MIT code; see the repository's [rights notices](../README.md#licence-and-attribution).
* [LatinCy Lexicon](https://github.com/latincy/latincy-lexicon) v0.14.0 by
  Patrick J. Burns, using Whitaker's Words; MIT code and bundled data notices.
  The package also bundles Lewis & Short under CC BY-SA 4.0; no glosses imported.
* [Kaikki/Wiktextract](https://kaikki.org/dictionary/Latin/) extracts Wiktionary,
  whose content is licensed CC BY-SA 4.0. Preserve upstream attribution.
* [LatInfLexi](https://github.com/matteo-pellegrini/LatInfLexi), Matteo
  Pellegrini and contributors, CC BY-SA 4.0.
* [UniMorph Latin](https://github.com/unimorph/lat), Kyle Gorman, Arya McCarthy,
  Ryan Cotterell, Khuyagbaatar Batsuren, CC BY-SA 3.0.

The source-data licences are separate from the software licence. Maintain these
rights and attribution when exporting datasets; review the combined distribution
terms before shipping a browser index.


Stage 10 applies the small, reviewed [binary exclusions](pipeline/binary_exclusions.json)
with an evidence-level rejection report. These rules suppress known source
artifacts without changing the audit SQLite database or dropping original
headwords. Stage 11 writes the runtime asset manifest and two payloads, and
`--install` explicitly copies them to canonical application source. Run
`python src/build_web.py` to refresh generated deployment files.

## Inspect the installed search index

Run from the repository root with Node.js 24. No package install is needed
for these commands.

```sh
node morphology/inspect-index.mjs word librum
node morphology/inspect-index.mjs word librum --articles
node morphology/inspect-index.mjs article 17612
node morphology/inspect-index.mjs article 17612 --html
```

`word` normalizes the form and does an exact lookup in the binary index
named by `src/search-asset-manifest.json`. It prints every posting in index
order, before the web search groups, filters, or ranks it. Postings include
the article ID, object ordinal, grammar masks and decoded features, source
mask and names, flags, and frequency counts when present. Source names
describe the evidence retained in the binary; raw source records and the
alignment rationale are in the pipeline's SQLite database and audit.

Copy the zero-based `articleId` into `article` for the dictionary entry,
its homonym metadata and original HTML. `--articles` includes those entries
with the word report, once per article. `--html` returns the original
dictionary HTML instead of JSON. An absent key returns empty postings and
exit status 1; invalid input or unreadable assets return status 2.

## Object-level morphology (KZIX v2)

Stage 06 aligns records to articles; stage 07 merges their morphology and
retains source evidence. Stage 07b independently resolves that evidence to
lexical objects from stage 01. It copies the stage 07 database, preserving
its analysis IDs, source records and raw morphology. No source download or
binary migration is needed for this pass.

Single-object articles use object `0`. Multi-object articles group source
evidence by native lexeme ID: LatinCy entry ID, LatInfLexi lexeme ID,
Wiktextract table entry line, or UniMorph's exact lemma and POS (which has
no separate etymology ID). Wiktextract form-of records do not establish a
shared etymology and are handled individually. The resolver uses compatible
lexical POS and explicit printed diagnostic cells (singular genitive or
present active infinitive), when all competing signatures are known.
Quantity is used only when explicitly available. Reviewed UniMorph mappings
are checked against observed genitives. Unknown or ambiguous groups stay
unassigned; the pass never copies evidence to every homonym.

Stage 07b writes nullable `object_id` and `object_alignment_method` on
evidence, a per-group `lexemes.jsonl.gz` audit and counts by source in
`report.json`. Stage 10 groups postings by object, keeping source masks and
frequencies separate. KZIX v2 binds ordinal order to the object catalog hash.

To reuse an archived stage 07 database from the same locked source and
dictionary snapshot, run:

```sh
python morphology/pipeline/01_extract_kuzavinis.py
python morphology/pipeline/07b_align_objects.py --database /path/to/index.sqlite --database-sha EXPECTED_SHA256
python morphology/pipeline/08_validate.py
python morphology/pipeline/10_compile_binary_index.py
python morphology/pipeline/11_prepare_web_assets.py --install
python src/build_web.py --target data
```

The archive checksum, source lock and article catalog must match. The
original archive is not modified. Ordinary full builds use run.py.
