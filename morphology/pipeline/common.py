"""Shared, deterministic file contracts and linguistic normalization for the pipeline."""
from __future__ import annotations

import gzip
import hashlib
import json
import re
import unicodedata
from contextlib import contextmanager
from pathlib import Path

PIPELINE = Path(__file__).resolve().parent
ROOT = PIPELINE.parents[1]
DATA = PIPELINE / "data"
SOURCES = DATA / "00_sources"
STAGES = {
    "kuzavinis": "01_kuzavinis", "latincy": "02_latincy",
    "wiktextract": "03_wiktextract", "latinflexi": "04_latinflexi",
    "unimorph": "04b_unimorph", "normalized": "05_normalized",
    "aligned": "06_aligned", "merged": "07_merged", "object_aligned": "07b_objects",
    "validated": "08_validated", "exported": "09_exported", "binary": "10_binary", "web": "11_web",
}
VERSION = 1


def stage(name: str) -> Path:
    path = DATA / STAGES[name]
    path.mkdir(parents=True, exist_ok=True)
    return path


def canonical(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


@contextmanager
def jsonl_writer(path: Path):
    """Write stable gzip JSONL atomically, retaining no timestamps in gzip."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    with temp.open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=5) as stream:
        yield lambda record: stream.write((canonical(record) + "\n").encode("utf-8"))
    temp.replace(path)


def read_jsonl(path: Path):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8") as stream:
        for line in stream:
            if line.strip():
                yield json.loads(line)


def report(name: str, counts: dict, **extra) -> None:
    location = stage(name)
    files = {path.name: {"sha256": sha256(path), "bytes": path.stat().st_size}
             for path in sorted(location.iterdir()) if path.is_file() and path.name != "report.json"}
    write_json(location / "report.json", {"schema_version": VERSION, "stage": name, "counts": counts, "outputs": files, **extra})


def norm(value: str) -> str:
    """Project normalization: case, macrons, ligatures, i/j, whitespace; preserve u/v."""
    text = "".join(c for c in unicodedata.normalize("NFD", value.strip().lower()) if unicodedata.category(c) != "Mn")
    return " ".join(text.replace("æ", "ae").replace("œ", "oe").replace("ji", "i").replace("j", "i").split())


def folded(value: str) -> str:
    """Additional u/v equivalence for explicit, conservative alignment and future lookup."""
    return norm(value).replace("v", "u")


def valid_form(value: str) -> bool:
    return len(value) <= 128 and bool(re.fullmatch(r"[a-z]+(?:[ '\-][a-z]+)*", norm(value)))


POS = {
    "N": "NOUN", "NOUN": "NOUN", "noun": "NOUN", "PROPN": "PROPN", "name": "PROPN", "proper-noun": "PROPN",
    "V": "VERB", "VERB": "VERB", "AUX": "VERB", "verb": "VERB", "PARTICIPLE": "PARTICIPLE", "V.PTCP": "PARTICIPLE", "VPAR": "PARTICIPLE", "participle": "PARTICIPLE",
    "ADJ": "ADJ", "adj": "ADJ", "adjective": "ADJ", "ADV": "ADV", "adv": "ADV", "adverb": "ADV",
    "PRON": "PRON", "PACK": "PRON", "DET": "PRON", "pron": "PRON", "pronoun": "PRON", "det": "PRON",
    "NUM": "NUM", "num": "NUM", "numeral": "NUM", "PREP": "ADP", "ADP": "ADP", "prep": "ADP", "postp": "ADP",
    "CONJ": "CONJ", "CCONJ": "CONJ", "SCONJ": "CONJ", "conj": "CONJ", "INTERJ": "INTJ", "INTJ": "INTJ", "intj": "INTJ", "PART": "PART", "particle": "PART",
}


def pos_code(value: str | None) -> str | None:
    return POS.get(value or "")


def pos_compatible(source: str | None, target: set[str]) -> bool:
    if not source or not target:
        return False
    if source in target:
        return True
    if source == "PROPN" and "NOUN" in target:
        return True
    if source == "PARTICIPLE" and ("ADJ" in target or "PARTICIPLE" in target):
        return True
    return False


def source_record(source: str, record_id: str, lemma: str, form: str, lemma_pos: str | None,
                  tags, frequency=None, metadata=None, article_id=None):
    """Lossless import record: native tags and source metadata precede normalization."""
    return {"source": source, "record_id": record_id, "lemma": lemma, "form": form,
            "lemma_pos": lemma_pos, "tags": tags, "frequency": frequency,
            "metadata": metadata or {}, "article_id": article_id}


def catalog():
    return list(read_jsonl(stage("kuzavinis") / "articles.jsonl.gz"))
