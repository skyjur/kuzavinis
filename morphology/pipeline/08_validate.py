"""Independently verify index integrity, exact dictionary identity and key forms.

Inputs: 07b_objects/index.sqlite, 01_kuzavinis/articles.jsonl.gz and references.
Outputs: 08_validated/report.json plus checks.json (individual assertions and
source-level coverage). Validation requires zero orphan foreign keys, exact
article/reference parity, source on every analysis and known Latin regressions.
Frequency checks distinguish missing/zero and verify LatInfLexi's locked counts.
Run: python morphology/pipeline/08_validate.py
"""
import json
import sqlite3
from common import canonical, catalog, read_jsonl, report, stage, write_json


def main():
    db_path = stage("object_aligned") / "index.sqlite"
    results = {}
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as db:
        def check(name, actual, expected):
            results[name] = {"passed": actual == expected, "actual": actual, "expected": expected}
        def scalar(sql, args=()):
            return db.execute(sql, args).fetchone()[0]

        check("sqlite_integrity", scalar("PRAGMA integrity_check"), "ok")
        check("foreign_keys", db.execute("PRAGMA foreign_key_check").fetchall(), [])
        expected_articles = [(a["id"], a["headword"], a["normalized"], canonical(a["grammar_labels"]),
                              canonical(a["pos"]), int(a["alias"])) for a in catalog()]
        check("exact_article_identity", db.execute("SELECT * FROM article ORDER BY id").fetchall() == expected_articles, True)
        expected_refs = sorted((r["source_id"], r["ordinal"], r["target_id"], int(r["grammatical"]),
                                canonical(r["tags"]), r["display"], r["sense"], r["context"])
                               for r in read_jsonl(stage("kuzavinis") / "references.jsonl.gz"))
        check("exact_reference_identity", db.execute("SELECT * FROM reference_edge ORDER BY source_article_id, ordinal").fetchall() == expected_refs, True)
        expected_objects = sorted((obj["article_id"], obj["id"], canonical(obj))
                                  for obj in read_jsonl(stage("kuzavinis") / "objects.jsonl.gz"))
        check("exact_object_identity", db.execute("SELECT * FROM dictionary_object ORDER BY article_id, object_id").fetchall() == expected_objects, True)
        check("valid_object_assignments", scalar("""
            SELECT COUNT(*) FROM evidence e JOIN analysis a ON a.id=e.analysis_id
            WHERE e.object_id IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM dictionary_object o WHERE o.article_id=a.article_id AND o.object_id=e.object_id
            )"""), 0)
        check("assigned_object_methods", scalar("""
            SELECT COUNT(*) FROM evidence
            WHERE object_id IS NOT NULL AND object_id != '0' AND object_alignment_method NOT IN
                ('reviewed_lexeme','unique_pos_and_exact_spelling','unique_lexical_pos',
                 'unique_printed_paradigm','unique_quantity_paradigm','explicit_proper_name')
            """), 0)
        check("librum_book_scope", scalar("""
            SELECT EXISTS(SELECT 1 FROM evidence e JOIN analysis a ON a.id=e.analysis_id
            WHERE a.form='librum' AND a.article_id=17612 AND e.source_id='unimorph' AND e.object_id='2')
            """), 1)
        check("liberum_not_book", scalar("""
            SELECT COUNT(*) FROM evidence e JOIN analysis a ON a.id=e.analysis_id
            WHERE a.form='liberum' AND a.article_id=17612 AND e.object_id='2'
            """), 0)
        check("no_analysis_without_evidence", scalar("SELECT COUNT(*) FROM analysis a WHERE NOT EXISTS (SELECT 1 FROM evidence e WHERE e.analysis_id=a.id)"), 0)

        def lookup(form, lemma, grammar):
            rows = db.execute("SELECT a.grammar, e.source_id FROM analysis a JOIN article k ON k.id=a.article_id JOIN evidence e ON e.analysis_id=a.id WHERE a.form=? AND k.headword=?", (form, lemma))
            sources = set()
            for native, source in rows:
                features = json.loads(native)
                if all(features.get(key) == value for key, value in grammar.items()):
                    sources.add(source)
            return sorted(sources)

        for form, tense, person in (("est", "present", "3"), ("eram", "imperfect", "1")):
            sources = lookup(form, "sum", {"tense": tense, "person": person, "number": "singular", "mood": "indicative"})
            check(form + "_sum_sources", all(s in sources for s in ("latincy", "wiktextract", "latinflexi")), True)
            results[form + "_sum_sources"]["observed_sources"] = sources
        check("eram_noun", bool(lookup("eram", "era", {"case": "accusative", "number": "singular"})), True)
        for case in ("genitive", "dative", "nominative"):
            check("puellae_" + case, bool(lookup("puellae", "puella", {"case": case})), True)
        check("est_frequency", scalar("SELECT frequency_total FROM evidence WHERE source_id='latinflexi' AND source_record_id='form_786894_v'"), 1228969)
        check("eram_frequency", scalar("SELECT frequency_total FROM evidence WHERE source_id='latinflexi' AND source_record_id='form_786898_v'"), 1641)
        check("zero_is_observed", scalar("SELECT EXISTS(SELECT 1 FROM evidence WHERE frequency_total=0)"), 1)
        check("missing_is_null", scalar("SELECT EXISTS(SELECT 1 FROM evidence WHERE frequency_total IS NULL)"), 1)
        coverage = db.execute("""SELECT e.source_id, COUNT(*), COUNT(DISTINCT a.article_id),
                                 COUNT(DISTINCT a.form) FROM evidence e JOIN analysis a ON a.id=e.analysis_id
                                 GROUP BY e.source_id ORDER BY e.source_id""").fetchall()
    counts = {"passed": sum(r["passed"] for r in results.values()), "failed": sum(not r["passed"] for r in results.values())}
    write_json(stage("validated") / "checks.json", results)
    report("validated", counts, coverage=[{"source": s, "evidence": e, "articles": a, "forms": f} for s,e,a,f in coverage])
    if counts["failed"]:
        raise ValueError(f"{counts['failed']} validation checks failed. See checks.json")


if __name__ == "__main__":
    main()
