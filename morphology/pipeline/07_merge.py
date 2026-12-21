"""Build the canonical, offline SQLite morphology index with evidence provenance.

Inputs: 01_kuzavinis/articles.jsonl.gz and references.jsonl.gz,
06_aligned/records.jsonl.gz, sources.lock.json.
Outputs: 07_merged/index.sqlite and report.json. One analysis is the tuple
(article_id, normalized_form, canonical grammar). Multiple evidence records
retain native tags, original spelling, source IDs, alignment method, metadata
and nullable historical counts. Identical analysis tuples share an ID; source
records are never summed across sources. All analyses and reference endpoints
have real article foreign keys; every evidence row has a source foreign key.
Run: python morphology/pipeline/07_merge.py
"""
import sqlite3
from collections import Counter
from common import PIPELINE, canonical, catalog, folded, read_json, read_jsonl, report, stage

SCHEMA = """
CREATE TABLE article (
    id INTEGER PRIMARY KEY,
    headword TEXT NOT NULL UNIQUE,
    normalized_headword TEXT NOT NULL,
    grammar_labels TEXT NOT NULL,
    lexical_pos TEXT NOT NULL,
    is_alias INTEGER NOT NULL CHECK(is_alias IN (0, 1))
);
CREATE TABLE dictionary_object (
    article_id INTEGER NOT NULL REFERENCES article(id),
    object_id TEXT NOT NULL,
    metadata TEXT NOT NULL,
    PRIMARY KEY (article_id, object_id)
);
CREATE TABLE reference_edge (
    source_article_id INTEGER NOT NULL REFERENCES article(id),
    ordinal INTEGER NOT NULL,
    target_article_id INTEGER NOT NULL REFERENCES article(id),
    grammatical INTEGER NOT NULL CHECK(grammatical IN (0, 1)),
    tags TEXT NOT NULL,
    display TEXT,
    sense INTEGER,
    context TEXT,
    PRIMARY KEY (source_article_id, ordinal)
);
CREATE TABLE source (
    id TEXT PRIMARY KEY,
    version TEXT NOT NULL,
    url TEXT NOT NULL,
    license TEXT NOT NULL,
    family TEXT NOT NULL,
    manifest TEXT NOT NULL
);
CREATE TABLE analysis (
    id INTEGER PRIMARY KEY,
    article_id INTEGER NOT NULL REFERENCES article(id),
    form TEXT NOT NULL,
    folded_form TEXT NOT NULL,
    grammar TEXT NOT NULL,
    UNIQUE (article_id, form, grammar)
);
CREATE TABLE evidence (
    id INTEGER PRIMARY KEY,
    analysis_id INTEGER NOT NULL REFERENCES analysis(id),
    source_id TEXT NOT NULL REFERENCES source(id),
    source_record_id TEXT NOT NULL,
    original_form TEXT NOT NULL,
    source_lemma TEXT NOT NULL,
    source_lemma_pos TEXT,
    native_tags TEXT NOT NULL,
    alignment_method TEXT NOT NULL,
    object_id TEXT,
    object_alignment_method TEXT NOT NULL DEFAULT 'unassigned',
    frequency_total INTEGER CHECK(frequency_total >= 0),
    frequency_antiquitas INTEGER CHECK(frequency_antiquitas >= 0),
    frequency_aetas_patrum INTEGER CHECK(frequency_aetas_patrum >= 0),
    frequency_medium_aevum INTEGER CHECK(frequency_medium_aevum >= 0),
    frequency_recentior_latinitas INTEGER CHECK(frequency_recentior_latinitas >= 0),
    metadata TEXT NOT NULL
);
CREATE TABLE build_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""
INDEXES = """
CREATE INDEX analysis_form ON analysis(form, article_id);
CREATE INDEX analysis_folded_form ON analysis(folded_form, article_id);
CREATE INDEX evidence_analysis ON evidence(analysis_id, source_id);
CREATE UNIQUE INDEX evidence_source_record ON evidence(source_id, source_record_id);
CREATE INDEX reference_target ON reference_edge(target_article_id);
CREATE INDEX article_normalized ON article(normalized_headword);
"""


def populate_catalog(db):
    db.executemany("INSERT INTO article VALUES (?, ?, ?, ?, ?, ?)",
                   ((a["id"], a["headword"], a["normalized"], canonical(a["grammar_labels"]),
                     canonical(a["pos"]), a["alias"]) for a in catalog()))
    db.executemany("INSERT INTO dictionary_object VALUES (?, ?, ?)",
                   ((obj["article_id"], obj["id"], canonical(obj))
                    for obj in read_jsonl(stage("kuzavinis") / "objects.jsonl.gz")))
    for r in read_jsonl(stage("kuzavinis") / "references.jsonl.gz"):
        db.execute("INSERT INTO reference_edge VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                   (r["source_id"], r["ordinal"], r["target_id"], r["grammatical"],
                    canonical(r["tags"]), r["display"], r["sense"], r["context"]))
    lock = read_json(PIPELINE / "sources.lock.json")
    for name, s in lock["sources"].items():
        db.execute("INSERT INTO source VALUES (?, ?, ?, ?, ?, ?)",
                   (name, s["version"], s["url"], s["license"], s["family"], canonical(s)))
    db.execute("INSERT INTO build_metadata VALUES (?, ?)", ("schema_version", "2"))


def evidence_values(row, analysis_id):
    frequency = row["frequency"] or {}
    return (analysis_id, row["source"], row["record_id"], row["form"], row["lemma"], row["lemma_pos"],
            canonical(row["tags"]), row["alignment_method"], row["object_id"], row["object_alignment_method"],
            *(frequency.get(p) for p in ("total", "antiquitas", "aetas_patrum", "medium_aevum", "recentior_latinitas")),
            canonical(row["metadata"]))


def main():
    out = stage("merged")
    temporary = out / "index.sqlite.tmp"
    temporary.unlink(missing_ok=True)
    counts = Counter()
    with sqlite3.connect(temporary) as db:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA journal_mode=OFF")
        db.execute("PRAGMA synchronous=OFF")
        db.execute("PRAGMA cache_size=-131072")
        db.executescript(SCHEMA)
        populate_catalog(db)
        for row in read_jsonl(stage("aligned") / "records.jsonl.gz"):
            key = (row["article_id"], row["normalized_form"], canonical(row["grammar"]))
            cur = db.execute("INSERT OR IGNORE INTO analysis(article_id, form, grammar, folded_form) VALUES (?, ?, ?, ?)",
                             (*key, folded(row["normalized_form"])))
            if cur.rowcount:
                analysis_id = cur.lastrowid
                counts["analyses"] += 1
            else:
                analysis_id = db.execute("SELECT id FROM analysis WHERE article_id=? AND form=? AND grammar=?", key).fetchone()[0]
            db.execute("""INSERT INTO evidence(analysis_id, source_id, source_record_id, original_form,
                         source_lemma, source_lemma_pos, native_tags, alignment_method, object_id, object_alignment_method, frequency_total,
                         frequency_antiquitas, frequency_aetas_patrum, frequency_medium_aevum,
                         frequency_recentior_latinitas, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                       evidence_values(row, analysis_id))
            counts[f"evidence:{row['source']}"] += 1
        db.executescript(INDEXES)
        db.execute("ANALYZE")
        counts["object_analyses"] = db.execute("SELECT COUNT(*) FROM (SELECT analysis_id, object_id FROM evidence GROUP BY analysis_id, object_id)").fetchone()[0]
        counts["objects"] = db.execute("SELECT COUNT(*) FROM dictionary_object").fetchone()[0]
        counts["articles"] = db.execute("SELECT COUNT(*) FROM article").fetchone()[0]
        counts["references"] = db.execute("SELECT COUNT(*) FROM reference_edge").fetchone()[0]
        counts["distinct_forms"] = db.execute("SELECT COUNT(DISTINCT form) FROM analysis").fetchone()[0]
        counts["evidence_with_frequency"] = db.execute("SELECT COUNT(*) FROM evidence WHERE frequency_total IS NOT NULL").fetchone()[0]
    temporary.replace(out / "index.sqlite")
    report("merged", dict(counts))


if __name__ == "__main__":
    main()
