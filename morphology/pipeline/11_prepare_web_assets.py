"""Prepare the deployment assets from the validated binary and original metadata.

Inputs: stage 10 search.bin.gz/report.json and the locked canonical index and
dictionary manifest. Outputs: data/11_web/search-asset-manifest.json,
content-addressed binary and dictionary-metadata gzip files, report.json.
The metadata contains article IDs, previews and original reference edges only;
no old forms or feature table is shipped. --install copies the exact outputs
into src/ for the application builder. Earlier stages are never overwritten.
Run: python morphology/pipeline/11_prepare_web_assets.py [--install]
"""
import argparse
import gzip
import hashlib
import json
import shutil
from common import ROOT, canonical, read_json, report, sha256, stage, write_json


def asset(name, raw, compressed, ext):
    raw_sha = hashlib.sha256(raw).hexdigest()
    compressed_sha = hashlib.sha256(compressed).hexdigest()
    return {"path": f"data/{name}-{compressed_sha[:12]}.{ext}.gz", "rawBytes": len(raw),
            "rawSha": raw_sha, "compressedBytes": len(compressed), "compressedSha": compressed_sha}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", action="store_true")
    args = parser.parse_args()
    canonical_manifest = read_json(ROOT / "src/asset-manifest.json")
    original_asset = canonical_manifest["index"]
    original_file = ROOT / "src" / original_asset["path"]
    if sha256(original_file) != original_asset["compressedSha"]:
        raise ValueError("Original dictionary metadata changed")
    original = json.loads(gzip.decompress(original_file.read_bytes()))
    metadata = {k: original[k] for k in ("keys", "refs", "aliases", "previews", "scopedPreviews")}
    metadata["schemaVersion"] = 3
    metadata_raw = canonical(metadata).encode("utf-8")
    metadata_gzip = gzip.compress(metadata_raw, compresslevel=9, mtime=0)
    binary = stage("binary")
    binary_report = read_json(binary / "report.json")
    compressed = (binary / "search.bin.gz").read_bytes()
    raw = gzip.decompress(compressed)
    if hashlib.sha256(raw).hexdigest() != binary_report["outputs"]["search.bin"]["sha256"]:
        raise ValueError("Binary gzip does not match the compiled index")
    if binary_report["dictionary_raw_sha256"] != canonical_manifest["dictionary"]["rawSha"]:
        raise ValueError("Binary index does not match dictionary identity")
    manifest = {"schemaVersion": 1, "entryCount": canonical_manifest["entryCount"],
                "index": asset("dictionary-metadata", metadata_raw, metadata_gzip, "json"),
                "search": asset("search-index", raw, compressed, "bin"),
                "dictionary": canonical_manifest["dictionary"]}
    out = stage("web")
    active = {manifest[k]["path"].split("/")[-1] for k in ("index", "search")}
    for pattern in ("dictionary-metadata-*.json.gz", "search-index-*.bin.gz"):
        for stale in out.glob(pattern):
            if stale.name not in active:
                stale.unlink()
    for kind, blob in (("index", metadata_gzip), ("search", compressed)):
        (out / manifest[kind]["path"].split("/")[-1]).write_bytes(blob)
    write_json(out / "search-asset-manifest.json", manifest)
    report("web", {"articles": manifest["entryCount"], "metadata_bytes": len(metadata_gzip),
                   "search_bytes": len(compressed)}, input_binary_sha256=manifest["search"]["rawSha"])
    if args.install:
        for pattern in ("dictionary-metadata-*.json.gz", "search-index-*.bin.gz"):
            for stale in (ROOT / "src/data").glob(pattern):
                if stale.name not in active:
                    stale.unlink()
        for kind in ("index", "search"):
            destination = ROOT / "src" / manifest[kind]["path"]
            shutil.copyfile(out / destination.name, destination)
        shutil.copyfile(out / "search-asset-manifest.json", ROOT / "src/search-asset-manifest.json")


if __name__ == "__main__":
    main()
