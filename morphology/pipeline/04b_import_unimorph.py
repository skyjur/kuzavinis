"""Import the pinned UniMorph Latin TSV as an explicitly separate fallback source.

Inputs: data/00_sources/unimorph.tsv (lemma, surface, UniMorph features).
Outputs: data/04b_unimorph/records.jsonl.gz and report.json. Preserve source
line number and raw tags. The alignment stage independently restricts records
to Kuzavinis; no previous automatically merged UniMorph mappings are trusted.
Run: python morphology/pipeline/04b_import_unimorph.py
"""
from common import SOURCES, jsonl_writer, report, source_record, stage


def main():
    out = stage("unimorph")
    count = 0
    with (SOURCES / "unimorph.tsv").open(encoding="utf-8") as stream, jsonl_writer(out / "records.jsonl.gz") as write:
        for line, raw in enumerate(stream, 1):
            parts = raw.rstrip("\r\n").split("\t")
            if not raw.strip():
                continue
            if len(parts) != 3:
                raise ValueError(f"Invalid UniMorph row {line}: {parts!r}")
            lemma, form, features = parts
            tags = features.split(";")
            write(source_record("unimorph", f"line:{line}", lemma, form, tags[0], tags))
            count += 1
    report("unimorph", {"records": count})


if __name__ == "__main__":
    main()
