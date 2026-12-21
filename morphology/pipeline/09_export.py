"""Export the verified SQLite database as a portable reproducible gzip archive.

Inputs: 07b_objects/index.sqlite and its report.json; 08_validated/report.json.
Outputs: 09_exported/index.sqlite.gz, report.json with database and archive
checksums. Refuse export when validation failed or the merge file changed.
The development index is deliberately not yet a browser/runtime asset.
Run: python morphology/pipeline/09_export.py
"""
import gzip
import shutil
from common import read_json, report, sha256, stage


def main():
    db = stage("object_aligned") / "index.sqlite"
    check = read_json(stage("validated") / "report.json")
    merge = read_json(stage("object_aligned") / "report.json")
    if check["counts"]["failed"] or sha256(db) != merge["outputs"]["index.sqlite"]["sha256"]:
        raise ValueError("Database is not validated or has changed")
    out = stage("exported")
    temp = out / "index.sqlite.gz.tmp"
    with db.open("rb") as source, temp.open("wb") as file, gzip.GzipFile(filename="", fileobj=file, mode="wb", mtime=0, compresslevel=3) as target:
        shutil.copyfileobj(source, target)
    temp.replace(out / "index.sqlite.gz")
    report("exported", merge["counts"], database_sha256=sha256(db))


if __name__ == "__main__":
    main()
