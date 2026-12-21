"""Normalize imported morphology without discarding the native analysis.

Inputs: records.jsonl.gz from stages 01–04b.
Outputs: 05_normalized/records.jsonl.gz adds normalized_form, normalized_lemma,
lexical_pos, grammar (canonical features); rejected.jsonl.gz and report.json.
Unsupported source features remain in tags, not silently translated. A feature
may have more than one explicit value (e.g. UniMorph gender syncretism).
No missing grammar or frequency is invented; no article matching happens here.
Run: python morphology/pipeline/05_normalize.py
"""
from collections import Counter
from functools import lru_cache
from common import jsonl_writer, norm, pos_code, read_jsonl, report, stage, valid_form

# Values are canonical machine-readable English labels. The raw tags always
# survive, including grammatical distinctions not mapped by this version.
GROUPS = {
    "case": {"nom": "nominative", "gen": "genitive", "dat": "dative", "acc": "accusative",
             "abl": "ablative", "voc": "vocative", "loc": "locative"},
    "number": {"sg": "singular", "sing": "singular", "pl": "plural", "plur": "plural"},
    "gender": {"m": "masculine", "masc": "masculine", "f": "feminine", "fem": "feminine",
               "n": "neuter", "neut": "neuter"},
    "tense": {"prs": "present", "pres": "present", "iprf": "imperfect", "fut": "future",
              "prf": "perfect", "pprf": "pluperfect", "pqp": "pluperfect", "fprf": "future_perfect"},
    "mood": {"ind": "indicative", "sbjv": "subjunctive", "sub": "subjunctive", "imp": "imperative"},
    "voice": {"act": "active", "pass": "passive"},
    "person": {"1": "1", "2": "2", "3": "3", "first-person": "1", "second-person": "2", "third-person": "3"},
    "degree": {"pos": "positive", "cmp": "comparative", "sup": "superlative"},
    "verb_form": {"fin": "finite", "inf": "infinitive", "nfin": "nonfinite", "ptcp": "participle",
                  "part": "participle", "v.ptcp": "participle", "ger": "gerund", "gdv": "gerundive",
                  "sup": "supine", "v.msdr": "verbal_noun"},
    "aspect": {"perf": "perfective", "pfv": "perfective", "imp": "imperfective", "ipfv": "imperfective"},
}
UD_KEYS = {"Case": "case", "Number": "number", "Gender": "gender", "Tense": "tense",
           "Mood": "mood", "Voice": "voice", "Person": "person", "Degree": "degree",
           "VerbForm": "verb_form", "Aspect": "aspect"}


@lru_cache(maxsize=32768)
def normalize_grammar(source, tags, lexical_pos, upos):
    features = {}

    def add(key, value):
        if not value:
            return
        values = features.setdefault(key, set())
        values.add(value)

    for tag in tags:
        if source == "latincy":
            if "=" not in tag:
                continue
            key, value = tag.split("=", 1)
            field = UD_KEYS.get(key)
            if field:
                for option in value.lower().split(","):
                    if field == "tense" and option in {"imp", "past", "pqp"}:
                        add(field, {"imp": "imperfect", "past": "past", "pqp": "pluperfect"}[option])
                    else:
                        add(field, GROUPS[field].get(option))
            continue
        if source == "unimorph":
            # Capitalized N, V and ADJ are lexical POS, not gender or features.
            if tag in {"N", "V", "ADJ", "PROPN", "ADV", "PRON", "NUM"}:
                continue
            if tag == "PST":
                add("tense", "past")
                continue
        if source == "latinflexi" and tag == "sup":
            add("verb_form", "supine")
            continue
        if source == "wiktextract":
            token = tag.lower().replace("future-perfect", "future_perfect")
            for key, mapping in GROUPS.items():
                if token in set(mapping.values()):
                    add(key, token)
            if token == "past":
                add("tense", "past")
            if token in {"first-person", "second-person", "third-person"}:
                add("person", GROUPS["person"][token])
            continue
        for token in tag.lower().split("+"):
            for key, mapping in GROUPS.items():
                if token in mapping:
                    if token == "imp" and key == "aspect":
                        continue  # in these sources IMP is imperative
                    if token == "sup" and key == "verb_form":
                        continue
                    add(key, mapping[token])

    tense = features.get("tense", set())
    aspect = features.get("aspect", set())
    if tense == {"past"} and aspect == {"perfective"}:
        features["tense"] = {"perfect"}
    elif tense == {"past"} and aspect == {"imperfective"}:
        features["tense"] = {"imperfect"}
    elif tense == {"future"} and aspect == {"perfective"}:
        features["tense"] = {"future_perfect"}
    if "mood" in features and "verb_form" not in features:
        add("verb_form", "finite")
    if lexical_pos:
        add("pos", lexical_pos)
    if upos:
        add("surface_pos", upos)
    return {key: next(iter(values)) if len(values) == 1 else sorted(values)
            for key, values in sorted(features.items())}


def main():
    out = stage("normalized")
    counts = Counter()
    with jsonl_writer(out / "records.jsonl.gz") as write, jsonl_writer(out / "rejected.jsonl.gz") as reject:
        for source in ("kuzavinis", "latincy", "wiktextract", "latinflexi", "unimorph"):
            for row in read_jsonl(stage(source) / "records.jsonl.gz"):
                if not valid_form(row["form"]):
                    reject({**row, "reason": "invalid_surface"})
                    counts[f"{source}:invalid_surface"] += 1
                    continue
                lexical_pos = pos_code(row["lemma_pos"])
                if source != "kuzavinis" and lexical_pos is None:
                    reject({**row, "reason": "unknown_lexical_pos"})
                    counts[f"{source}:unknown_lexical_pos"] += 1
                    continue
                row.update(normalized_form=norm(row["form"]), normalized_lemma=norm(row["lemma"]),
                           lexical_pos=lexical_pos,
                           grammar=normalize_grammar(source, tuple(row["tags"]), lexical_pos, row["metadata"].get("upos")))
                write(row)
                counts[f"{source}:accepted"] += 1
    report("normalized", dict(counts))


if __name__ == "__main__":
    main()
