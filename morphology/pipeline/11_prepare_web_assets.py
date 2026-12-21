"""Prepare the deployment assets from the validated binary and original metadata.

Inputs: stage 10 search.bin.gz/report.json and the locked canonical index and
dictionary manifest. Outputs: data/11_web/search-asset-manifest.json,
content-addressed binary and dictionary-metadata gzip files, report.json.
The metadata contains article IDs, lexical objects, previews and reference edges;
no old forms or feature table is shipped. --install copies the exact outputs
into src/ for the application builder. Earlier stages are never overwritten.
Use --metadata-only to retain the installed, verified binary unchanged.
Use --upgrade-legacy to migrate the verified v1 binary using the locked UniMorph source.
Run: python morphology/pipeline/11_prepare_web_assets.py [--metadata-only | --upgrade-legacy] [--install]
"""
import argparse
import gzip
import hashlib
import json
import shutil
import struct
from dictionary_objects import web_metadata
from upgrade_legacy_index import upgrade
from common import ROOT, canonical, read_json, report, sha256, stage, write_json


def asset(name, raw, compressed, ext):
    raw_sha = hashlib.sha256(raw).hexdigest()
    compressed_sha = hashlib.sha256(compressed).hexdigest()
    return {"path": f"data/{name}-{compressed_sha[:12]}.{ext}.gz", "rawBytes": len(raw),
            "rawSha": raw_sha, "compressedBytes": len(compressed), "compressedSha": compressed_sha}


def verified_bytes(info):
    source = ROOT / "src" / info["path"]
    compressed = source.read_bytes()
    raw = gzip.decompress(compressed)
    if (len(compressed) != info["compressedBytes"] or sha256(source) != info["compressedSha"]
            or len(raw) != info["rawBytes"] or hashlib.sha256(raw).hexdigest() != info["rawSha"]):
        raise ValueError(f"Asset checksum mismatch: {source}")
    return raw, compressed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--metadata-only", action="store_true")
    mode.add_argument("--upgrade-legacy", action="store_true", help="migrate a verified installed v1 index to v2")
    args = parser.parse_args()
    canonical_manifest = read_json(ROOT / "src/asset-manifest.json")
    original = json.loads(verified_bytes(canonical_manifest["index"])[0])
    articles = json.loads(verified_bytes(canonical_manifest["dictionary"])[0])
    metadata = web_metadata(original, articles)
    scope_counts = {}
    if args.metadata_only or args.upgrade_legacy:
        installed = read_json(ROOT / "src/search-asset-manifest.json")
        raw, compressed = verified_bytes(installed["search"])
    else:
        binary = stage("binary")
        binary_report = read_json(binary / "report.json")
        compressed = (binary / "search.bin.gz").read_bytes()
        raw = gzip.decompress(compressed)
        if hashlib.sha256(raw).hexdigest() != binary_report["outputs"]["search.bin"]["sha256"]:
            raise ValueError("Binary gzip does not match the compiled index")
        if binary_report["dictionary_raw_sha256"] != canonical_manifest["dictionary"]["rawSha"]:
            raise ValueError("Binary index does not match dictionary identity")
    if (raw[:8] not in (struct.pack("<4sHH", b"KZIX", 1, 88), struct.pack("<4sHH", b"KZIX", 2, 120))
            or struct.unpack_from("<II", raw, 8) != (len(raw), canonical_manifest["entryCount"])
            or raw[56:88].hex() != canonical_manifest["dictionary"]["rawSha"]):
        raise ValueError("Binary index does not match canonical dictionary identity")
    if args.upgrade_legacy:
        raw, scope_counts = upgrade(raw, metadata)
        compressed = gzip.compress(raw, compresslevel=6, mtime=0)
    if raw[:8] == struct.pack("<4sHH", b"KZIX", 2, 120) and raw[88:120].hex() != metadata["objectIdentity"]:
        raise ValueError("Binary index does not match dictionary object identity")
    metadata_raw = canonical(metadata).encode("utf-8")
    metadata_gzip = gzip.compress(metadata_raw, compresslevel=9, mtime=0)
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
                   "search_bytes": len(compressed)}, object_alignment=scope_counts, input_binary_sha256=manifest["search"]["rawSha"])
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
