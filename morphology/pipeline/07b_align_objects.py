"""Enrich an existing morphology database with object-level source evidence.

No upstream fetch, import, normalization, or article alignment is rerun.
The original SQLite database is immutable; this stage copies it, preserving
all previously indexed evidence and analyses, and sets nullable object IDs.
An archived pre-object SQLite database can also be enriched without reimporting.
Run: python morphology/pipeline/07b_align_objects.py
     python morphology/pipeline/07b_align_objects.py --database INDEX --database-sha SHA256
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import shutil
import sqlite3

from common import PIPELINE, canonical, catalog, jsonl_writer, pos_code, read_json, read_jsonl, report, sha256, stage
from object_alignment import group_objects, reviewed_mappings, spelling
from paradigm_alignment import align_group, group_lexemes, position_forms


def verify_catalog(db, objects):
    expected = [(a["id"], a["headword"], a["normalized"], canonical(a["grammar_labels"]),
                 canonical(a["pos"]), int(a["alias"])) for a in catalog()]
    actual = db.execute("SELECT * FROM article ORDER BY id").fetchall()
    if actual != expected:
        raise ValueError("Archived morphology has a different Kuzavinis article catalog")
    sources = read_json(PIPELINE / "sources.lock.json")["sources"]
    actual_sources = {name: json.loads(metadata) for name, metadata in db.execute("SELECT id, manifest FROM source")}
    if sources != actual_sources:
        raise ValueError("Archived morphology does not use the exact locked source versions")
    expected_objects = sorted((obj["article_id"], obj["id"], canonical(obj))
                              for scopes in objects.values() for obj in scopes)
    db.execute("""CREATE TABLE IF NOT EXISTS dictionary_object (
        article_id INTEGER NOT NULL REFERENCES article(id),
        object_id TEXT NOT NULL, metadata TEXT NOT NULL, PRIMARY KEY(article_id, object_id))""")
    existing = db.execute("SELECT * FROM dictionary_object ORDER BY article_id, object_id").fetchall()
    if existing and existing != expected_objects:
        raise ValueError("Archived morphology has a different lexical object catalog")
    if not existing:
        db.executemany("INSERT INTO dictionary_object VALUES (?, ?, ?)", expected_objects)


def ensure_scope_columns(db):
    columns = {row[1] for row in db.execute("PRAGMA table_info(evidence)")}
    if "object_id" not in columns:
        db.execute("ALTER TABLE evidence ADD COLUMN object_id TEXT")
    if "object_alignment_method" not in columns:
        db.execute("ALTER TABLE evidence ADD COLUMN object_alignment_method TEXT NOT NULL DEFAULT 'unassigned'")
    db.execute("CREATE INDEX IF NOT EXISTS analysis_article ON analysis(article_id)")


def evidence_for_article(db, article_id):
    rows = db.execute("""SELECT e.id, e.source_id, e.source_record_id, e.source_lemma,
               e.source_lemma_pos, e.original_form, a.grammar, e.metadata
        FROM analysis a INDEXED BY analysis_article
        JOIN evidence e ON a.id=e.analysis_id WHERE a.article_id=? ORDER BY e.id""", (article_id,))
    for eid, source, record, lemma, pos, form, grammar, metadata in rows:
        yield {"id": eid, "article_id": article_id, "source": source, "record_id": record,
               "lemma": lemma, "lexical_pos": pos_code(pos), "form": form,
               "grammar": json.loads(grammar), "metadata": json.loads(metadata)}


def reviewed_source_rules(db, objects):
    config = read_json(PIPELINE / "object_alignment_overrides.json")
    genitives = defaultdict(set)
    reviewed_by_article = defaultdict(dict)
    for article_id in {rule["article_id"] for rule in config["unimorph"]}:
        for row in evidence_for_article(db, article_id):
            if row["source"] == "unimorph" and row["lexical_pos"] in {"NOUN", "PROPN"}:
                genitives[(spelling(row["lemma"]), row["lexical_pos"])].update(position_forms([row], row["lexical_pos"]))
    reviewed = reviewed_mappings(config, objects, genitives)
    for rule in config["unimorph"]:
        reviewed_by_article[rule["article_id"]][rule["object_id"]] = set(rule["genitives"])
    return reviewed, reviewed_by_article


def assign_objects(db, objects, audit):
    counts = Counter()
    # Existing stage-07 objects are not trusted as new alignment evidence.
    db.execute("UPDATE evidence SET object_id=NULL, object_alignment_method='unassigned' WHERE object_id IS NOT NULL")
    db.execute("""UPDATE evidence SET object_id='0', object_alignment_method='single_object'
        WHERE analysis_id IN (
            SELECT a.id FROM analysis a JOIN dictionary_object o
            ON a.article_id=o.article_id AND o.object_id='0'
        )""")
    reviewed, signatures = reviewed_source_rules(db, objects)
    exclusions = read_json(PIPELINE / "binary_exclusions.json")["rules"]
    for article_id, scopes in objects.items():
        if len(scopes) < 2:
            continue
        def excluded(row):
            return any(row["source"] == rule["source"] and
                       (row["record_id"] == rule.get("recordId") or
                        ("recordIdPrefix" in rule and row["record_id"].startswith(rule["recordIdPrefix"])))
                       for rule in exclusions)
        groups = group_lexemes(row for row in evidence_for_article(db, article_id) if not excluded(row))
        for key, rows in groups.items():
            source, pos, lemma, identity = key
            object_id, method = align_group(rows, scopes, reviewed, signatures.get(article_id, {}))
            counts[f"{source}:{method}"] += len(rows)
            counts[f"{source}:groups"] += 1
            if object_id is not None:
                db.executemany("UPDATE evidence SET object_id=?, object_alignment_method=? WHERE id=?",
                               ((object_id, method, row["id"]) for row in rows))
                counts[f"{source}:assigned"] += len(rows)
                counts[f"{source}:assigned_groups"] += 1
            else:
                counts[f"{source}:unassigned"] += len(rows)
            audit({"article_id": article_id, "source": source, "source_lemma": lemma, "lexical_pos": pos,
                   "source_lexeme": identity, "object_id": object_id, "method": method,
                   "diagnostic_forms": sorted(position_forms(rows, pos)), "evidence_count": len(rows)})
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path)
    parser.add_argument("--database-sha")
    args = parser.parse_args()
    if bool(args.database) != bool(args.database_sha):
        parser.error("--database and --database-sha must be supplied together")
    source = args.database or stage("merged") / "index.sqlite"
    expected_sha = args.database_sha or read_json(stage("merged") / "report.json")["outputs"]["index.sqlite"]["sha256"]
    if sha256(source) != expected_sha:
        raise ValueError("Source morphology database checksum mismatch")
    out = stage("object_aligned")
    temp = out / "index.sqlite.tmp"
    temp.unlink(missing_ok=True)
    shutil.copyfile(source, temp)
    objects = group_objects(read_jsonl(stage("kuzavinis") / "objects.jsonl.gz"))
    with sqlite3.connect(temp) as db, jsonl_writer(out / "lexemes.jsonl.gz") as audit:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA journal_mode=OFF")
        db.execute("PRAGMA synchronous=OFF")
        db.execute("PRAGMA cache_size=-131072")
        verify_catalog(db, objects)
        ensure_scope_columns(db)
        counts = assign_objects(db, objects, audit)
        db.execute("INSERT OR REPLACE INTO build_metadata VALUES ('schema_version','2')")
        counts["analyses"] = db.execute("SELECT COUNT(*) FROM analysis").fetchone()[0]
        counts["object_analyses"] = db.execute("SELECT COUNT(*) FROM (SELECT analysis_id, object_id FROM evidence GROUP BY analysis_id, object_id)").fetchone()[0]
        counts["articles"] = len(objects)
        counts["objects"] = sum(map(len, objects.values()))
        counts["references"] = db.execute("SELECT COUNT(*) FROM reference_edge").fetchone()[0]
        for source_id, count in db.execute("SELECT source_id, COUNT(*) FROM evidence GROUP BY source_id"):
            counts[f"evidence:{source_id}"] = count
    temp.replace(out / "index.sqlite")
    report("object_aligned", dict(counts), input_database_sha256=expected_sha)


if __name__ == "__main__":
    main()
