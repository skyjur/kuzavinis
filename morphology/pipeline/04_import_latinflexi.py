"""Import LatInfLexi paradigms and historical corpus frequency observations.

Inputs: data/00_sources/latinflexi-forms.csv and latinflexi-lexemes.csv.
Outputs: data/04_latinflexi/records.jsonl.gz, rejected.jsonl.gz, report.json.
Preserve raw lexeme/cell IDs, source orthography, form-specific and lemma-level
corpus counts (Antiquitas, AetasPatrum, MediumAeuum, RecentiorLatinitas).
Do not guess missing forms or interpret absent counts as zero. Slash-encoded or
otherwise ambiguous lexical IDs remain distinct and are rejected by alignment
unless an explicit override supplies a Kuzavinis article.
Run: python morphology/pipeline/04_import_latinflexi.py
"""
import csv
from common import SOURCES, jsonl_writer, report, source_record, stage, valid_form

PERIODS = {"frequency": "total", "frequency_Antiquitas": "antiquitas",
           "frequency_AetasPatrum": "aetas_patrum", "frequency_MediumAeuum": "medium_aevum",
           "frequency_RecentiorLatinitas": "recentior_latinitas"}


def counts(row):
    return {key: int(row[column]) if row.get(column, "").isdigit() else None for column, key in PERIODS.items()}


def main():
    with (SOURCES / "latinflexi-lexemes.csv").open(encoding="utf-8", newline="") as stream:
        lexemes = {row["lexeme_id"]: row for row in csv.DictReader(stream)}
    result = stage("latinflexi")
    processed = {"rows": 0, "records": 0, "invalid_forms": 0, "lexemes": len(lexemes)}
    with (SOURCES / "latinflexi-forms.csv").open(encoding="utf-8", newline="") as stream, jsonl_writer(result / "records.jsonl.gz") as write, jsonl_writer(result / "rejected.jsonl.gz") as reject:
        for row in csv.DictReader(stream):
            processed["rows"] += 1
            lx = row["lexeme"]
            form = row["orth_form"]
            if not valid_form(form):
                processed["invalid_forms"] += 1
                reject({"record_id": row["form_id"], "lexeme": lx, "form": form, "reason": "undefined_or_invalid_surface"})
                continue
            lemma = lx.rsplit("_", 1)[0]
            write(source_record("latinflexi", row["form_id"], lemma, form, row["POS"], row["cell"].split("."),
                                counts(row), {"lexeme_id": lx, "cell": row["cell"],
                                              "lemma_frequency": counts(lexemes.get(lx, {})), "phon_form": row.get("phon_form")}))
            processed["records"] += 1
    report("latinflexi", processed)


if __name__ == "__main__":
    main()
