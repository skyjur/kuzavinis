"""Import modern Wiktionary morphology from Kaikki's pinned Latin JSONL dump.

Inputs: data/00_sources/wiktextract.jsonl.gz (one complete JSON object per line).
Outputs: data/03_wiktextract/records.jsonl.gz, rejected.jsonl.gz, report.json.
Extract conjugation/declension tables and explicit form_of senses without
importing definitions. Native tags, source entry/sense IDs and spelling are
retained. A source row can later align only to a real Kuzavinis article.
Run: python morphology/pipeline/03_import_wiktextract.py
"""
from common import SOURCES, jsonl_writer, read_jsonl, report, source_record, stage, valid_form


def main():
    out = stage("wiktextract")
    counts = {"entries": 0, "table_records": 0, "form_of_records": 0, "invalid_forms": 0}
    with jsonl_writer(out / "records.jsonl.gz") as write, jsonl_writer(out / "rejected.jsonl.gz") as reject:
        for line, entry in enumerate(read_jsonl(SOURCES / "wiktextract.jsonl.gz"), 1):
            if entry.get("lang_code") != "la":
                continue
            counts["entries"] += 1
            word, pos = entry.get("word", ""), entry.get("pos")
            for ordinal, row in enumerate(entry.get("forms", [])):
                form, tags = row.get("form", ""), row.get("tags", [])
                record_id = f"line:{line}:table:{ordinal}"
                if not valid_form(form) or any(t in tags for t in ("table-tags", "inflection-template", "no-form", "not-attested")):
                    reject({"record_id": record_id, "lemma": word, "form": form, "tags": tags, "reason": "not_a_valid_surface_form"})
                    counts["invalid_forms"] += 1
                    continue
                if row.get("source") not in ("conjugation", "declension", "inflection", "mutations"):
                    continue
                write(source_record("wiktextract", record_id, word, form, pos, tags,
                                    metadata={"table": row.get("source"), "etymology_number": entry.get("etymology_number")}))
                counts["table_records"] += 1
            for si, sense in enumerate(entry.get("senses", [])):
                tags = sense.get("tags", [])
                for fi, target in enumerate(sense.get("form_of", [])):
                    lemma = target.get("word", "")
                    if not valid_form(word) or not valid_form(lemma):
                        counts["invalid_forms"] += 1
                        continue
                    # Explicit form-of senses may point to a different lexical POS.
                    # If the lexical POS cannot be justified downstream, reject it.
                    write(source_record("wiktextract", f"line:{line}:sense:{si}:target:{fi}", lemma, word, pos, tags,
                                        metadata={"sense_id": sense.get("id"), "evidence": "form_of"}))
                    counts["form_of_records"] += 1
    report("wiktextract", counts)


if __name__ == "__main__":
    main()
