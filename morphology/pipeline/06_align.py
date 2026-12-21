"""Align each normalized source record to exactly one existing Kuzavinis article.

Inputs: 01_kuzavinis/articles.jsonl.gz, 05_normalized/records.jsonl.gz and
alignment_overrides.json. Outputs: 06_aligned/records.jsonl.gz (article_id and
alignment_method and nullable object_id added), rejected.jsonl.gz (reason and candidate IDs), report.json.
Require a unique exact normalized lemma + compatible lexical POS. Only if there
is no exact spelling use unique u/v-folded matches. Never match by surface form.
Explicit overrides must name stable article ID and expected headword; unknown
POS, incompatible POS and ambiguous homographs otherwise remain rejected.
Run: python morphology/pipeline/06_align.py
"""
from collections import Counter, defaultdict
from object_alignment import align_object, group_objects
from object_postings import read_reviewed, source_records
from common import SOURCES
from common import PIPELINE, catalog, folded, jsonl_writer, pos_compatible, read_json, read_jsonl, report, stage


def build_catalog():
    articles = {row["id"]: row for row in catalog()}
    exact, uv = defaultdict(list), defaultdict(list)
    for article in articles.values():
        exact[article["normalized"]].append(article)
        uv[folded(article["normalized"])].append(article)
    overrides = {}
    for override in read_json(PIPELINE / "alignment_overrides.json")["overrides"]:
        article = articles[override["article_id"]]
        if article["headword"] != override["expected_headword"]:
            raise ValueError(f"Stale alignment override: {override}")
        key = (override["source"], override["lemma"], override["lexical_pos"])
        if key in overrides:
            raise ValueError(f"Duplicate alignment override: {key}")
        overrides[key] = article["id"]
    return articles, exact, uv, overrides


def align(row, articles, exact, uv, overrides):
    if row["source"] == "kuzavinis":
        article = articles[row["article_id"]]
        if article["normalized"] != row["normalized_lemma"]:
            raise ValueError(f"Invalid original heading record: {row}")
        return article["id"], "original_heading", []
    key = (row["source"], row["normalized_lemma"], row["lexical_pos"])
    if key in overrides:
        return overrides[key], "reviewed_override", []
    candidates = exact.get(row["normalized_lemma"], [])
    method = "exact_lemma_pos"
    if not candidates:
        candidates = uv.get(folded(row["normalized_lemma"]), [])
        method = "uv_folded_lemma_pos"
    if not candidates:
        return None, "lemma_not_in_kuzavinis", []
    compatible = [a for a in candidates if pos_compatible(row["lexical_pos"], set(a["pos"]))]
    if len(compatible) == 1:
        return compatible[0]["id"], method, []
    reason = "ambiguous_homograph" if compatible else "pos_mismatch_or_unknown"
    return None, reason, [a["id"] for a in compatible or candidates]


def main():
    articles, exact, uv, overrides = build_catalog()
    objects = group_objects(read_jsonl(stage("kuzavinis") / "objects.jsonl.gz"))
    keys = {folded(articles[id]["normalized"]) for id, scopes in objects.items() if len(scopes) > 1}
    reviewed = read_reviewed(objects, source_records(SOURCES / "unimorph.tsv", keys))
    counts = Counter()
    out = stage("aligned")
    with jsonl_writer(out / "records.jsonl.gz") as write, jsonl_writer(out / "rejected.jsonl.gz") as reject:
        for row in read_jsonl(stage("normalized") / "records.jsonl.gz"):
            article_id, method, candidates = align(row, articles, exact, uv, overrides)
            counts[f"{row['source']}:{method}"] += 1
            if article_id is None:
                reject({**row, "reason": method, "candidate_article_ids": candidates})
                continue
            row["article_id"] = article_id
            object_id, object_method = align_object(row, objects[article_id], reviewed)
            counts[f"object:{row['source']}:{object_method}"] += 1
            write({**row, "alignment_method": method, "object_id": object_id,
                   "object_alignment_method": object_method})
    report("aligned", dict(counts))


if __name__ == "__main__":
    main()
