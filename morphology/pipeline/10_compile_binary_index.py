"""Compile the validated SQLite morphology database using the reusable KZIX encoder.

Inputs: 07b_objects/index.sqlite, 07b_objects/report.json, 08_validated/report.json,
source lock dictionary identity. Outputs: 10_binary/search.bin, search.bin.gz,
report.json. Read SQLite in lexical order, merge original headwords (including
aliases and headings not represented in morphology), retain all grammar tuples
and source bits. Apply documented binary_exclusions.json evidence-level quality
review rules; preserve rejected evidence in exclusions.jsonl.gz. Deduplicate identical frequency tuples. Disagreeing frequency
observations are flagged and omitted, never summed; full evidence stays in SQL.
Run: python morphology/pipeline/10_compile_binary_index.py
"""
from collections import Counter, defaultdict
from itertools import groupby
import gzip
import json
import shutil
import sqlite3

from binary_index import (
    ALIAS, EXTERNAL, FREQUENCY_CONFLICT, HEADING, HEADWORD, SOURCES,
    Analysis, WordRecord, write_index,
)
from dictionary_objects import object_identity
from common import PIPELINE, jsonl_writer, read_json, report, sha256, stage

def source_rows(db):
    return db.execute("""
        SELECT a.form, a.article_id, a.id, a.grammar, e.source_id,
               e.frequency_total, e.frequency_antiquitas, e.frequency_aetas_patrum,
               e.frequency_medium_aevum, e.frequency_recentior_latinitas, e.source_record_id, e.object_id
        FROM analysis a INDEXED BY analysis_form
        JOIN evidence e ON e.analysis_id = a.id
        ORDER BY a.form, a.article_id, a.id, e.object_id, e.id
    """)


def load_exclusions():
    config = read_json(PIPELINE / "binary_exclusions.json")
    if config["schemaVersion"] != 1:
        raise ValueError("Unsupported exclusion rules")
    by_source = defaultdict(list)
    for rule in config["rules"]:
        if ("recordId" in rule) == ("recordIdPrefix" in rule) or not rule["reason"]:
            raise ValueError("Invalid reviewed exclusion rule")
        by_source[rule["source"]].append(rule)
    return by_source


def analysis_from_rows(rows, aliases, counts, exclusions, reject, ordinals):
    first = next(rows)
    article_id, grammar = first[1], json.loads(first[3])
    source_mask, flags = 0, ALIAS if article_id in aliases else 0
    observations = set()

    def add(row):
        nonlocal source_mask, flags
        source = row[4]
        record_id = row[10]
        for rule in exclusions.get(source, ()):
            if record_id == rule.get("recordId") or (
                "recordIdPrefix" in rule and record_id.startswith(rule["recordIdPrefix"])
            ):
                counts["excluded_evidence"] += 1
                reject({"article_id": row[1], "form": row[0], "grammar": json.loads(row[3]),
                        "source": source, "record_id": record_id, "reason": rule["reason"]})
                return
        source_mask |= SOURCES[source]
        flags |= HEADING if source == "kuzavinis" else EXTERNAL
        frequency = tuple(row[5:10])
        if any(value is not None for value in frequency):
            if source != "latinflexi":
                raise ValueError(f"Unrecognized frequency evidence from {source}")
            observations.add(frequency)

    add(first)
    for row in rows:
        add(row)
    frequency = None
    if len(observations) == 1:
        frequency = next(iter(observations))
    elif len(observations) > 1:
        flags |= FREQUENCY_CONFLICT
        counts["frequency_conflicts"] += 1
    counts["source_analyses"] += 1
    if not source_mask:
        counts["excluded_analyses"] += 1
        return None
    ordinal = ordinals.get((article_id, first[11]), 0)
    if first[11] is not None and not ordinal:
        raise ValueError(f"Unrecognized object ID: {article_id}, {first[11]}")
    return Analysis(article_id, grammar, frequency, source_mask, flags, ordinal)


def object_ordinals(db):
    groups = defaultdict(list)
    for article_id, value in db.execute(
        "SELECT article_id, metadata FROM dictionary_object ORDER BY article_id, json_extract(metadata, '$.anchorIndex')"
    ):
        groups[article_id].append(json.loads(value))
    ordinals = {(article, obj["id"]): index + 1
                for article, objects in groups.items() for index, obj in enumerate(objects)}
    identity = object_identity({article: objects for article, objects in groups.items() if len(objects) > 1})
    return ordinals, bytes.fromhex(identity)


def compile_records(db, counts, exclusions=None, reject=lambda row: None):
    exclusions = exclusions or {}
    ordinals, _ = object_ordinals(db)
    articles = db.execute("SELECT id, normalized_headword, is_alias FROM article ORDER BY id").fetchall()
    if [row[0] for row in articles] != list(range(len(articles))):
        raise ValueError("Article IDs must be dense and zero-based")
    aliases = {article for article, _, alias in articles if alias}
    headwords = defaultdict(list)
    for article_id, headword, _ in articles:
        headwords[headword].append(article_id)

    heads = iter(sorted(headwords))
    head = next(heads, None)

    def combine(word, analyses):
        # A headword has its own explicit record even when external morphology
        # also matches. Reuse an existing original heading with unknown grammar.
        for article_id in headwords.get(word, ()):
            for position, analysis in enumerate(analyses):
                if analysis.article_id == article_id and not analysis.grammar and analysis.object_ordinal == 0:
                    if analysis.flags & HEADING:
                        analyses[position] = Analysis(article_id, analysis.grammar, analysis.frequency,
                                                      analysis.source_mask, analysis.flags | HEADWORD)
                        break
            else:
                flags = HEADWORD | (ALIAS if article_id in aliases else 0)
                analyses.append(Analysis(article_id, {}, source_mask=SOURCES["kuzavinis"], flags=flags))
                counts["added_headword_analyses"] += 1
            counts["headwords_indexed"] += 1
        return WordRecord(word, analyses)

    def records():
        nonlocal head
        for word, word_rows in groupby(source_rows(db), key=lambda row: row[0]):
            while head is not None and head < word:
                yield combine(head, [])
                head = next(heads, None)
            analyses = [analysis_from_rows(rows, aliases, counts, exclusions, reject, ordinals)
                        for _, rows in groupby(word_rows, key=lambda row: (row[2], row[11]))]
            record = combine(word, [analysis for analysis in analyses if analysis is not None])
            if record.analyses:
                yield record
            if head == word:
                head = next(heads, None)
        while head is not None:
            yield combine(head, [])
            head = next(heads, None)

    return len(articles), records()


def main():
    source = stage("object_aligned") / "index.sqlite"
    merged = read_json(stage("object_aligned") / "report.json")
    validated = read_json(stage("validated") / "report.json")
    if validated["counts"]["failed"] or sha256(source) != merged["outputs"]["index.sqlite"]["sha256"]:
        raise ValueError("Database is not validated or has changed; rerun stages 07–08")
    lock = read_json(PIPELINE / "sources.lock.json")
    identity = bytes.fromhex(lock["sources"]["kuzavinis"]["asset_manifest"]["dictionary"]["rawSha"])
    out = stage("binary")
    temp = out / "search.bin.tmp"
    counts = Counter(frequency_conflicts=0, added_headword_analyses=0, headwords_indexed=0, source_analyses=0, excluded_analyses=0, excluded_evidence=0)
    with sqlite3.connect(f"{source.resolve().as_uri()}?mode=ro", uri=True) as db, \
            temp.open("wb") as stream, jsonl_writer(out / "exclusions.jsonl.gz") as reject:
        article_count, records = compile_records(db, counts, load_exclusions(), reject)
        _, object_digest = object_ordinals(db)
        summary = write_index(records, stream, article_count=article_count, article_identity=identity, object_identity=object_digest)
    if (counts["headwords_indexed"] != article_count or counts["source_analyses"] != merged["counts"]["object_analyses"]
            or summary["analyses"] != counts["source_analyses"] - counts["excluded_analyses"] + counts["added_headword_analyses"]):
        raise ValueError("Compiler lost original headwords or source analyses")
    temp.replace(out / "search.bin")
    gzip_temp = out / "search.bin.gz.tmp"
    with (out / "search.bin").open("rb") as source_stream, gzip_temp.open("wb") as raw, \
            gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=6) as target:
        shutil.copyfileobj(source_stream, target)
    gzip_temp.replace(out / "search.bin.gz")
    report("binary", dict(summary, **counts), input_database_sha256=merged["outputs"]["index.sqlite"]["sha256"],
           dictionary_raw_sha256=identity.hex(), binary_format_version=2, object_identity=object_digest.hex(),
           encoder_sha256=sha256(PIPELINE / "binary_index.py"),
           exclusions_sha256=sha256(PIPELINE / "binary_exclusions.json"))


if __name__ == "__main__":
    main()
