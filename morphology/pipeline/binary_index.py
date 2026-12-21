"""Reusable, database-independent KZIX encoder (stdlib only).

Input: an iterable of WordRecord instances with unique ASCII keys in strictly
increasing byte order, containing Analysis records. Output: a binary stream
matching morphology/BINARY_INDEX.md and a build summary. Article IDs are
zero-based; grammar and frequency tables are deduplicated. No SQLite, pipeline
paths, source ingestion, query normalization or ranking are required.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import BinaryIO, Iterable, Mapping, Sequence
import struct
import tempfile
import shutil

MAGIC = b"KZIX"
VERSION = 2
CHECKPOINT_STRIDE = 32
HEADER = struct.Struct("<4sHH12I32s")
WORD_HEADER = struct.Struct("<BH")
HEADER_V2_SIZE = HEADER.size + 32
ANALYSIS_V1 = struct.Struct("<HHiBB")
ANALYSIS = struct.Struct("<HHiBBH")
GRAMMAR = struct.Struct("<HH10B")
FREQUENCY = struct.Struct("<5i")

SOURCES = {"kuzavinis": 1, "latincy": 2, "latinflexi": 4, "unimorph": 8, "wiktextract": 16}
SOURCE_MASK = sum(SOURCES.values())
HEADWORD = 1
HEADING = 2
EXTERNAL = 4
ALIAS = 8
FREQUENCY_CONFLICT = 16
FLAG_MASK = HEADWORD | HEADING | EXTERNAL | ALIAS | FREQUENCY_CONFLICT

# Order is the bit number, not a rank. These are the v1 wire vocabulary.
POS = ("NOUN", "PROPN", "VERB", "AUX", "PARTICIPLE", "ADJ", "ADV", "PRON",
       "NUM", "ADP", "CONJ", "CCONJ", "SCONJ", "INTJ", "PART", "DET")
GRAMMAR_FIELDS = (
    ("pos", POS), ("surface_pos", POS),
    ("case", ("nominative", "genitive", "dative", "accusative", "ablative", "vocative", "locative")),
    ("number", ("singular", "plural")),
    ("gender", ("masculine", "feminine", "neuter")),
    ("person", ("1", "2", "3")),
    ("tense", ("present", "imperfect", "future", "perfect", "pluperfect", "future_perfect", "past")),
    ("mood", ("indicative", "subjunctive", "imperative")),
    ("voice", ("active", "passive")),
    ("verb_form", ("finite", "infinitive", "participle", "gerund", "gerundive", "supine", "nonfinite", "verbal_noun")),
    ("aspect", ("perfective", "imperfective")),
    ("degree", ("positive", "comparative", "superlative")),
)
Grammar = Mapping[str, str | Sequence[str]]
Frequency = tuple[int | None, int | None, int | None, int | None, int | None]


@dataclass(frozen=True)
class Analysis:
    article_id: int
    grammar: Grammar
    frequency: Frequency | None = None
    source_mask: int = 0
    flags: int = 0
    object_ordinal: int = 0  # 0 = unresolved; 1..n = source order within article


@dataclass(frozen=True)
class WordRecord:
    word: str
    analyses: Sequence[Analysis]


def require_uint(value: int, bits: int, label: str) -> int:
    if type(value) is not int or not 0 <= value < 2**bits:
        raise ValueError(f"{label} does not fit uint{bits}: {value!r}")
    return value


def grammar_bytes(grammar: Grammar) -> bytes:
    allowed = {key for key, _ in GRAMMAR_FIELDS}
    if set(grammar) - allowed:
        raise ValueError(f"Unknown grammar fields: {set(grammar) - allowed}")
    values = []
    for key, options in GRAMMAR_FIELDS:
        raw = grammar.get(key, ())
        choices = (raw,) if isinstance(raw, str) else raw
        mask = 0
        for choice in choices:
            if choice not in options:
                raise ValueError(f"Unknown {key}: {choice!r}")
            mask |= 1 << options.index(choice)
        values.append(mask)
    return GRAMMAR.pack(*values)


def frequency_bytes(frequency: Frequency | None) -> bytes | None:
    if frequency is None:
        return None
    if len(frequency) != 5:
        raise ValueError("Frequency requires total and four period counts")
    values = [-1 if count is None else require_uint(count, 31, "frequency count") for count in frequency]
    if all(value == -1 for value in values):
        return None
    return FREQUENCY.pack(*values)


def word_bytes(word: str) -> bytes:
    try:
        raw = word.encode("ascii")
    except UnicodeEncodeError as error:
        raise ValueError(f"Non-ASCII word: {word!r}") from error
    if not raw or len(raw) > 255 or any(byte < 32 or byte > 126 for byte in raw):
        raise ValueError(f"Word must contain 1–255 printable ASCII bytes: {word!r}")
    return raw


def table_id(table: dict[bytes, int], record: bytes, limit: int, label: str) -> int:
    if record not in table:
        if len(table) >= limit:
            raise ValueError(f"Too many {label} records")
        table[record] = len(table)
    return table[record]


def encode_analysis(
    analysis: Analysis, article_count: int, grammars: dict[bytes, int], frequencies: dict[bytes, int],
    format_version: int
) -> bytes:
    article_id = require_uint(analysis.article_id, 16, "article ID")
    if article_id >= article_count:
        raise ValueError(f"Unknown article ID {article_id}")
    source_mask = require_uint(analysis.source_mask, 8, "source mask")
    flags = require_uint(analysis.flags, 8, "flags")
    if source_mask & ~SOURCE_MASK or flags & ~FLAG_MASK:
        raise ValueError("Unknown source or flag bits")
    grammar_id = table_id(grammars, grammar_bytes(analysis.grammar), 65536, "grammar")
    frequency = frequency_bytes(analysis.frequency)
    if flags & FREQUENCY_CONFLICT and frequency is not None:
        raise ValueError("Conflicting frequency must be missing")
    frequency_id = -1 if frequency is None else table_id(frequencies, frequency, 2**31, "frequency")
    ordinal = require_uint(analysis.object_ordinal, 16, "object ordinal")
    if flags & HEADWORD and ordinal:
        raise ValueError("Headword postings are article-level")
    if format_version == 1:
        if ordinal:
            raise ValueError("KZIX v1 cannot store object ordinals")
        return ANALYSIS_V1.pack(article_id, grammar_id, frequency_id, source_mask, flags)
    return ANALYSIS.pack(article_id, grammar_id, frequency_id, source_mask, flags, ordinal)


def write_index(
    records: Iterable[WordRecord], output: BinaryIO, *, article_count: int,
    article_identity: bytes = bytes(32), checkpoint_stride: int = CHECKPOINT_STRIDE,
    object_identity: bytes = bytes(32), format_version: int = VERSION,
) -> dict[str, int]:
    """Compile sorted records into KZIX; no seeking or closing of output required.

    article_identity is an optional 32-byte dictionary identity (all zero if
    unspecified). The temporary word stream spills to disk above 8 MiB.
    All records and integer bounds are checked before writing the header.
    """
    if type(article_count) is not int or not 0 <= article_count <= 65536:
        raise ValueError("Article count exceeds the uint16 ID space")
    if format_version not in (1, 2) or len(object_identity) != 32:
        raise ValueError("Invalid format version or object identity")
    if format_version == 1 and object_identity != bytes(32):
        raise ValueError("KZIX v1 cannot store object identity")
    if len(article_identity) != 32:
        raise ValueError("Article identity must be 32 bytes")
    require_uint(checkpoint_stride, 32, "checkpoint stride")
    if not checkpoint_stride:
        raise ValueError("Checkpoint stride must be positive")

    grammars = {bytes(GRAMMAR.size): 0}  # grammar 0 is always unknown
    frequencies: dict[bytes, int] = {}
    checkpoints: list[int] = []
    previous = b""
    words = analyses = 0
    with tempfile.SpooledTemporaryFile(max_size=8 * 1024 * 1024) as stream:
        for record in records:
            key = word_bytes(record.word)
            if key <= previous:
                raise ValueError(f"Words must be unique and strictly sorted: {record.word!r}")
            count = require_uint(len(record.analyses), 16, "analysis count per word")
            if count == 0:
                raise ValueError(f"Word has no analyses: {record.word!r}")
            if words % checkpoint_stride == 0:
                checkpoints.append(stream.tell())
            stream.write(WORD_HEADER.pack(len(key), count))
            stream.write(key)
            for analysis in record.analyses:
                stream.write(encode_analysis(analysis, article_count, grammars, frequencies, format_version))
            previous = key
            words += 1
            analyses += count

        checkpoint_offset = HEADER_V2_SIZE if format_version == 2 else HEADER.size
        words_offset = checkpoint_offset + 4 * len(checkpoints)
        grammar_offset = words_offset + stream.tell()
        frequency_offset = grammar_offset + GRAMMAR.size * len(grammars)
        file_size = frequency_offset + FREQUENCY.size * len(frequencies)
        fields = (file_size, article_count, words, analyses, len(grammars), len(frequencies),
                  checkpoint_stride, len(checkpoints), checkpoint_offset, words_offset,
                  grammar_offset, frequency_offset)
        for value in fields:
            require_uint(value, 32, "header field")
        output.write(HEADER.pack(MAGIC, format_version, checkpoint_offset, *fields, article_identity))
        if format_version == 2:
            output.write(object_identity)
        for offset in checkpoints:
            output.write(struct.pack("<I", words_offset + offset))
        stream.seek(0)
        shutil.copyfileobj(stream, output)
        for grammar in grammars:
            output.write(grammar)
        for frequency in frequencies:
            output.write(frequency)

    return {"bytes": file_size, "articles": article_count, "words": words, "analyses": analyses,
            "grammar_entries": len(grammars), "frequency_entries": len(frequencies),
            "checkpoints": len(checkpoints)}
