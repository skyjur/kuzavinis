"""Extract Kuzavinis's canonical article IDs, original references and heading evidence.

Inputs: src/asset-manifest.json and its index/dictionary gzip files. Verify both
compressed and decompressed SHA-256 digests, and matching article/key counts.
Outputs: data/01_kuzavinis/articles.jsonl.gz (id, headword, POS labels, alias);
references.jsonl.gz (original source/target IDs, tags, display, sense, context);
records.jsonl.gz (original heading-derived forms); report.json with checksums.
No article text is rewritten. Heading evidence does not borrow UniMorph tags.
Run: python morphology/pipeline/01_extract_kuzavinis.py
"""
import gzip
import hashlib
import json
from common import ROOT, jsonl_writer, norm, pos_code, read_json, report, sha256, source_record, stage


def verified_asset(info):
    file = ROOT / "src" / info["path"]
    if sha256(file) != info["compressedSha"]:
        raise ValueError(f"Compressed checksum mismatch: {file}")
    data = gzip.decompress(file.read_bytes())
    if hashlib.sha256(data).hexdigest() != info["rawSha"]:
        raise ValueError(f"Raw checksum mismatch: {file}")
    return json.loads(data)


def main():
    manifest = read_json(ROOT / "src/asset-manifest.json")
    index = verified_asset(manifest["index"])
    articles = verified_asset(manifest["dictionary"])
    keys = index["keys"]
    if len(keys) != manifest["entryCount"] or len(articles) != len(keys) or len(set(keys)) != len(keys):
        raise ValueError("Dictionary and search index identity mismatch")
    out = stage("kuzavinis")
    aliases = set(index["aliases"])
    with jsonl_writer(out / "articles.jsonl.gz") as write:
        for article_id, key in enumerate(keys):
            labels = index["previews"][article_id].get("grammar", [])
            write({"id": article_id, "headword": key, "normalized": norm(key),
                   "pos": sorted({p for label in labels if (p := pos_code(label["pos"]))}),
                   "grammar_labels": labels, "alias": article_id in aliases})
    reference_count = 0
    with jsonl_writer(out / "references.jsonl.gz") as write:
        for source_id, rows in index["refs"].items():
            for ordinal, (target, grammar, tags, display, sense, context) in enumerate(rows):
                write({"source_id": int(source_id), "target_id": target, "ordinal": ordinal,
                       "grammatical": bool(grammar), "tags": tags, "display": display,
                       "sense": sense, "context": context})
                reference_count += 1
    count = 0
    with jsonl_writer(out / "records.jsonl.gz") as write:
        for form, rows in index["forms"].items():
            for article_id, flags, *_ in rows:
                if flags & 1:
                    write(source_record("kuzavinis", f"heading:{article_id}:{form}", keys[article_id], form,
                                        None, [], metadata={"evidence": "original_heading", "grammar_unavailable": True}, article_id=article_id))
                    count += 1
    report("kuzavinis", {"articles": len(keys), "references": reference_count, "heading_records": count},
           input_manifest=manifest)


if __name__ == "__main__":
    main()
