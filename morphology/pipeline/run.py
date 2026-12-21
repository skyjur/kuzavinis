"""Orchestrate the independently runnable pipeline stages in dependency order.

Inputs: source lock, stage scripts and the local or downloaded source snapshots.
Outputs: the complete data/ directory, plus data/build_manifest.json linking
the lock, each stage report and script checksum. Each stage has its own output
directory; no stage overwrites an earlier stage's files. --from-stage resumes
from a particular script after verifying the earlier recorded outputs.
Run: python morphology/pipeline/run.py [--offline] [--from-stage 06]
"""
import argparse
import subprocess
import sys
from common import DATA, PIPELINE, SOURCES, STAGES, read_json, sha256, write_json

STEPS = [
    ("00", "00_fetch_sources.py", None),
    ("01", "01_extract_kuzavinis.py", "kuzavinis"),
    ("02", "02_import_latincy.py", "latincy"),
    ("03", "03_import_wiktextract.py", "wiktextract"),
    ("04", "04_import_latinflexi.py", "latinflexi"),
    ("04b", "04b_import_unimorph.py", "unimorph"),
    ("05", "05_normalize.py", "normalized"),
    ("06", "06_align.py", "aligned"),
    ("07", "07_merge.py", "merged"),
    ("07b", "07b_align_objects.py", "object_aligned"),
    ("08", "08_validate.py", "validated"),
    ("09", "09_export.py", "exported"),
    ("10", "10_compile_binary_index.py", "binary"),
    ("11", "11_prepare_web_assets.py", "web"),
]


def verify_previous(stage_name):
    path = DATA / STAGES[stage_name]
    for name, metadata in read_json(path / "report.json")["outputs"].items():
        if sha256(path / name) != metadata["sha256"]:
            raise ValueError(f"Previous stage changed: {path / name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--from-stage", default="00", choices=[step[0] for step in STEPS])
    args = parser.parse_args()
    reports = {}
    start = False
    for ordinal, script, stage_name in STEPS:
        start = start or ordinal == args.from_stage
        if start or ordinal == "00":
            command = [sys.executable, str(PIPELINE / script)]
            if ordinal == "00" and (args.offline or args.from_stage != "00"):
                command.append("--offline")
            print(f"Running {script}", flush=True)
            subprocess.run(command, check=True)
        elif stage_name:
            verify_previous(stage_name)
        path = DATA / STAGES[stage_name] if stage_name else SOURCES
        reports[ordinal] = {"report": str((path / "report.json").relative_to(DATA)),
                            "report_sha256": sha256(path / "report.json"),
                            "script_sha256": sha256(PIPELINE / script)}
    write_json(DATA / "build_manifest.json", {"schema_version": 1, "stages": reports,
                                             "source_lock_sha256": sha256(PIPELINE / "sources.lock.json")})


if __name__ == "__main__":
    main()
