"""Read reviewed UniMorph lexemes and build an internal v1 migration mapping.

Every entry points to an existing (normalized form, article ID, grammar ID).
It assigns only verified UniMorph evidence; other source bits and mixed
unassigned UniMorph evidence remain on the article-level posting. The mapping
is used only by the offline migration; it is never shipped to the browser.
"""
from collections import Counter, defaultdict
from hashlib import sha256 as hash_bytes
from importlib import import_module

from binary_index import ANALYSIS_V1 as ANALYSIS, GRAMMAR, HEADER, HEADWORD, SOURCES, WORD_HEADER, grammar_bytes
from common import PIPELINE, SOURCES as SOURCE_DIR, folded, norm, pos_code, read_json, sha256, valid_form
from object_alignment import align_object, reviewed_mappings, spelling

UNIMORPH = SOURCES["unimorph"]


def source_info():
    return read_json(PIPELINE / "sources.lock.json")["sources"]["unimorph"]["files"]["unimorph.tsv"]


def rules_info():
    path = PIPELINE / "object_alignment_overrides.json"
    return read_json(path), sha256(path)


def source_records(path, normalized_keys):
    """Read only source lexemes belonging to multi-object articles."""
    expected = source_info()
    if path.stat().st_size != expected["bytes"] or sha256(path) != expected["sha256"]:
        raise ValueError("UniMorph snapshot must match the source lock")
    normalize = import_module("05_normalize").normalize_grammar
    for line, raw in enumerate(path.open(encoding="utf-8"), 1):
        if not raw.strip():
            continue
        lemma, form, tags = raw.rstrip("\r\n").split("\t")
        normalized_lemma = norm(lemma)
        if folded(normalized_lemma) not in normalized_keys:
            continue
        tags = tuple(tags.split(";"))
        lexical_pos = pos_code(tags[0])
        if lexical_pos is None or not valid_form(form):
            continue
        yield {"source": "unimorph", "record_id": f"line:{line}", "lemma": lemma,
               "form": form, "normalized_lemma": normalized_lemma, "normalized_form": norm(form),
               "lexical_pos": lexical_pos, "grammar": normalize("unimorph", tags, lexical_pos, None)}


def collect_genitives(records):
    genitives = defaultdict(set)
    for row in records:
        grammar = row["grammar"]
        if grammar.get("case") == "genitive" and grammar.get("number") == "singular":
            genitives[(spelling(row["lemma"]), row["lexical_pos"])].add(spelling(row["form"]))
    return genitives


def read_reviewed(objects, records):
    config, _ = rules_info()
    return reviewed_mappings(config, objects, collect_genitives(records))


def lexical_evidence(metadata, source_path):
    """Use exactly the existing article alignment and grammar normalization."""
    align = import_module("06_align").align
    objects = {int(key): value for key, value in metadata["homonyms"].items()}
    articles, exact, uv = {}, defaultdict(list), defaultdict(list)
    for article_id, key in enumerate(metadata["keys"]):
        labels = metadata["previews"][article_id]["grammar"]
        article = {"id": article_id, "headword": key, "normalized": norm(key),
                   "pos": sorted({p for label in labels if (p := pos_code(label["pos"]))})}
        articles[article_id] = article
        exact[article["normalized"]].append(article)
        uv[folded(article["normalized"])].append(article)
    keys = {folded(articles[article_id]["normalized"]) for article_id in objects}
    records = list(source_records(source_path, keys))
    reviewed = read_reviewed(objects, records)
    evidence = defaultdict(set)
    counts = Counter()
    for row in records:
        article_id, _, _ = align(row, articles, exact, uv, {})
        if article_id not in objects:
            continue
        row["article_id"] = article_id
        object_id, method = align_object(row, objects[article_id], reviewed)
        counts[method] += 1
        evidence[(row["normalized_form"], article_id, grammar_bytes(row["grammar"]))].add(object_id)
    return evidence, counts


def binary_postings(raw, selected_words):
    """Stream postings from the already verified KZIX file."""
    header = HEADER.unpack_from(raw)
    if header[:3] != (b"KZIX", 1, HEADER.size):
        raise ValueError("Unsupported base index")
    offset, grammar_offset = header[12:14]
    while offset < grammar_offset:
        length, count = WORD_HEADER.unpack_from(raw, offset)
        start = offset + WORD_HEADER.size
        end = start + length
        word = raw[start:end].decode("ascii")
        if word in selected_words:
            for ordinal in range(count):
                article, grammar, _, sources, flags = ANALYSIS.unpack_from(raw, end + ordinal * ANALYSIS.size)
                mask = raw[grammar_offset + grammar * GRAMMAR.size:grammar_offset + (grammar + 1) * GRAMMAR.size]
                yield word, article, grammar, mask, sources, flags
        offset = end + count * ANALYSIS.size
    if offset != grammar_offset:
        raise ValueError("Invalid KZIX word table")


def compile_object_postings(metadata, raw, source_path=SOURCE_DIR / "unimorph.tsv"):
    if any(rule["source"] == "unimorph" for rule in read_json(PIPELINE / "binary_exclusions.json")["rules"]):
        raise ValueError("UniMorph exclusions changed; rebuild the full v2 pipeline")
    evidence, counts = lexical_evidence(metadata, source_path)
    assigned = {key: ids for key, ids in evidence.items() if ids - {None}}
    rows = defaultdict(list)
    seen = set()
    for word, article, grammar, mask, sources, flags in binary_postings(raw, {key[0] for key in assigned}):
        key = word, article, mask
        if key not in assigned or not sources & UNIMORPH or flags & HEADWORD:
            continue
        ids = assigned[key]
        remaining = sources if None in ids else sources & ~UNIMORPH
        rows[word].append([article, grammar, sorted(ids - {None}), remaining])
        seen.add(key)
    counts["matched_postings"] = len(seen)
    counts["not_in_base_index"] = len(assigned) - len(seen)
    counts["objects"] = len({(article, oid) for matches in rows.values() for article, _, ids, _ in matches for oid in ids})
    extension = {"schemaVersion": 1, "searchSha": hash_bytes(raw).hexdigest(),
                 "sourceSha": source_info()["sha256"], "rulesSha": rules_info()[1], "rows": dict(rows)}
    validate_object_postings(extension, metadata, raw)
    return extension, dict(counts)


def validate_object_postings(extension, metadata, raw):
    """Independent structural and identity validation without source downloads."""
    if (extension["schemaVersion"] != 1 or extension["searchSha"] != hash_bytes(raw).hexdigest()
            or extension["sourceSha"] != source_info()["sha256"] or extension["rulesSha"] != rules_info()[1]):
        raise ValueError("Object postings do not belong to this index and source lock")
    objects = {int(key): {obj["id"] for obj in value} for key, value in metadata["homonyms"].items()}
    rows = extension["rows"]
    expected = {}
    for word, matches in rows.items():
        for article, grammar, ids, remaining in matches:
            key = word, article, grammar
            if (key in expected or not ids or len(ids) != len(set(ids)) or not set(ids) <= objects.get(article, set())
                    or type(remaining) is not int or remaining < 0):
                raise ValueError(f"Invalid object posting: {key}")
            expected[key] = remaining
    for word, article, grammar, _, sources, flags in binary_postings(raw, rows):
        key = word, article, grammar
        if key not in expected:
            continue
        remaining = expected.pop(key)
        if flags & HEADWORD or not sources & UNIMORPH or remaining not in (sources, sources & ~UNIMORPH):
            raise ValueError(f"Object posting has no matching UniMorph evidence: {key}")
    if expected:
        raise ValueError("Object postings refer to missing base postings")
