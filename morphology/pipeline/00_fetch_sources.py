"""Acquire and verify pinned upstream data before any parsing.

Inputs: sources.lock.json, installed requirements.txt, canonical Kuzavinis assets.
Outputs: 00_sources/<locked files>, report.json (source versions and SHA-256).
Downloads are atomic; an existing file or mutable upstream URL with mismatched
bytes fails closed. Place archived files matching the lock in 00_sources to
rebuild after the live Kaikki dump changes. --offline verifies existing files.
Run: python morphology/pipeline/00_fetch_sources.py [--offline]
"""
import argparse
from importlib.metadata import version
from pathlib import Path
from urllib.request import urlopen
import shutil
import latincy_lexicon
from common import PIPELINE, ROOT, SOURCES, read_json, sha256, write_json


def verify(path, expected):
    if path.stat().st_size != expected["bytes"] or sha256(path) != expected["sha256"]:
        raise ValueError(f"Source changed: {path}. Restore the locked snapshot; do not silently relock.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    lock = read_json(PIPELINE / "sources.lock.json")
    SOURCES.mkdir(parents=True, exist_ok=True)
    for source in lock["sources"].values():
        for name, file in source["files"].items():
            path = SOURCES / name
            if not path.exists():
                if args.offline:
                    raise FileNotFoundError(path)
                temp = path.with_suffix(path.suffix + ".tmp")
                with urlopen(file["url"], timeout=180) as response, temp.open("wb") as stream:
                    shutil.copyfileobj(response, stream)
                verify(temp, file)
                temp.replace(path)
            verify(path, file)
    latincy = lock["sources"]["latincy"]
    if version("latincy-lexicon") != latincy["version"]:
        raise ValueError("Incorrect LatinCy package version")
    package = Path(latincy_lexicon.__file__).parent
    for name, file in latincy["package_files"].items():
        verify(package / name, file)
    if read_json(ROOT / "src/asset-manifest.json") != lock["sources"]["kuzavinis"]["asset_manifest"]:
        raise ValueError("Kuzavinis article IDs have changed; re-audit alignment and overrides.")
    write_json(SOURCES / "report.json", lock)


if __name__ == "__main__":
    main()
