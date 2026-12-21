"""Generate LatinCy/Whitaker inflections for the existing Kuzavinis headwords.

Inputs: data/01_kuzavinis/articles.jsonl.gz; pinned latincy-lexicon==0.14.0.
Output: data/02_latincy/records.jsonl.gz (native UD tags, surface and lemma,
source entry ID, age/frequency category and alternate flag); unmatched.jsonl.gz;
report.json. No glosses/definitions imported. Each DICTLINE entry is generated
separately where possible, preserving its identity rather than collapsing
homographs. The upstream generator also supports unique irregular-only forms.
Run: python morphology/pipeline/02_import_latincy.py
"""
from importlib.metadata import version
from latincy_lexicon import build_generator
from common import catalog, jsonl_writer, norm, folded, report, source_record, stage, canonical


def main():
    if version("latincy-lexicon") != "0.14.0":
        raise ValueError("Install morphology/pipeline/requirements.txt")
    generator = build_generator(use_cache=False)
    out = stage("latincy")
    counts = {"records": 0, "lemmas_attempted": 0, "unmatched_lemmas": 0}
    seen = set()
    with jsonl_writer(out / "records.jsonl.gz") as write, jsonl_writer(out / "unmatched.jsonl.gz") as reject:
        for article in catalog():
            lemma = norm(article["headword"])
            if lemma in seen:
                continue
            seen.add(lemma)
            counts["lemmas_attempted"] += 1
            entries = generator.lookup(lemma)
            groups = [(entry, generator.generate_entry(entry, lemma, include_variants=True)) for entry in entries]
            if not entries:
                groups = [(None, generator.generate(lemma, include_variants=True))]
            matched = False
            for entry, forms in groups:
                for ordinal, form in enumerate(forms):
                    matched = True
                    info = entry or {}
                    native_id = info.get("id", info.get("entry_id"))
                    pos = info.get("pos") or form.upos
                    tagset = [tag for tag in form.feats.split("|") if tag]
                    metadata = {"entry_id": native_id, "upos": form.upos, "alternate": form.alternate,
                                "age_category": info.get("age"), "frequency_category": info.get("freq"),
                                "stem_class": [info.get("decl_which"), info.get("decl_var")], "stems": [info.get(f"stem{i}") for i in range(1, 5)], "whitaker_source": info.get("source")}
                    record_id = f"{lemma}:{native_id}:{form.form}:{form.upos}:{form.feats}:{ordinal}"
                    write(source_record("latincy", record_id, form.lemma or lemma, form.form, pos, tagset, metadata=metadata))
                    counts["records"] += 1
            if not matched:
                reject({"lemma": lemma, "reason": "no_generated_forms"})
                counts["unmatched_lemmas"] += 1
    report("latincy", counts, version=version("latincy-lexicon"))


if __name__ == "__main__":
    main()
