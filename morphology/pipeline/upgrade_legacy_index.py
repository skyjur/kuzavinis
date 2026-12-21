"""One-time audited KZIX v1 -> v2 migration using the locked UniMorph source.

The full pipeline compiles v2 directly from evidence.object_id. This migration
preserves the installed v1 grammar/frequency tables and unrelated postings.
It splits a posting only where the locked source supplies verified evidence;
all remaining source bits and historical counts stay unassigned.
"""
import struct

from binary_index import (
    ANALYSIS, ANALYSIS_V1, HEADER, HEADER_V2_SIZE, WORD_HEADER, HEADWORD, HEADING,
    EXTERNAL, ALIAS, FREQUENCY_CONFLICT, SOURCES,
)
from dictionary_objects import object_identity
from object_postings import compile_object_postings


def upgraded_postings(article, grammar, frequency, sources, flags, scopes, mapping):
    if flags & HEADWORD:
        yield (article, grammar, frequency, sources, flags, 0)
        return
    if not scopes:
        yield (article, grammar, frequency, sources, flags, 1)
        return
    if mapping is None:
        yield (article, grammar, frequency, sources, flags, 0)
        return
    _, _, object_ids, remaining = mapping
    ordinals = {scope["id"]: index + 1 for index, scope in enumerate(scopes)}
    for object_id in object_ids:
        yield (article, grammar, -1, SOURCES["unimorph"], EXTERNAL | (flags & ALIAS), ordinals[object_id])
    if remaining:
        unresolved_flags = flags
        if not remaining & SOURCES["kuzavinis"]:
            unresolved_flags &= ~HEADING
        if not remaining & ~SOURCES["kuzavinis"]:
            unresolved_flags &= ~EXTERNAL
        if not remaining & SOURCES["latinflexi"]:
            frequency = -1
            unresolved_flags &= ~FREQUENCY_CONFLICT
        yield (article, grammar, frequency, remaining, unresolved_flags, 0)


def upgrade(raw, metadata):
    extension, counts = compile_object_postings(metadata, raw)
    groups = metadata["homonyms"]
    header = HEADER.unpack_from(raw)
    if header[:3] != (b"KZIX", 1, HEADER.size):
        raise ValueError("Migration requires the verified v1 index")
    _, _, _, _, article_count, word_count, _, grammar_count, frequency_count, stride, checkpoint_count, _, words_offset, grammar_offset, frequency_offset, identity = header
    checkpoints = []
    words = bytearray()
    position = words_offset
    total = word_ordinal = 0
    while position < grammar_offset:
        length, count = WORD_HEADER.unpack_from(raw, position)
        start = position + WORD_HEADER.size
        end = start + length
        key = raw[start:end]
        mappings = {(row[0], row[1]): row for row in extension["rows"].get(key.decode("ascii"), [])}
        postings = []
        for ordinal in range(count):
            article, grammar, frequency, sources, flags = ANALYSIS_V1.unpack_from(raw, end + ordinal * ANALYSIS_V1.size)
            postings.extend(upgraded_postings(article, grammar, frequency, sources, flags,
                                              groups.get(str(article)), mappings.get((article, grammar))))
        if word_ordinal % stride == 0:
            checkpoints.append(len(words))
        words.extend(WORD_HEADER.pack(length, len(postings)))
        words.extend(key)
        for posting in postings:
            words.extend(ANALYSIS.pack(*posting))
        total += len(postings)
        word_ordinal += 1
        position = end + count * ANALYSIS_V1.size
    if word_ordinal != word_count or len(checkpoints) != checkpoint_count or position != grammar_offset:
        raise ValueError("Migration did not preserve all original words")
    new_words_offset = HEADER_V2_SIZE + len(checkpoints) * 4
    new_grammar_offset = new_words_offset + len(words)
    new_frequency_offset = new_grammar_offset + frequency_offset - grammar_offset
    new_size = new_grammar_offset + len(raw) - grammar_offset
    fields = (new_size, article_count, word_count, total, grammar_count, frequency_count,
              stride, checkpoint_count, HEADER_V2_SIZE, new_words_offset,
              new_grammar_offset, new_frequency_offset)
    upgraded = bytearray(HEADER.pack(b"KZIX", 2, HEADER_V2_SIZE, *fields, identity))
    upgraded.extend(bytes.fromhex(object_identity(groups)))
    for offset in checkpoints:
        upgraded.extend(struct.pack("<I", new_words_offset + offset))
    upgraded.extend(words)
    upgraded.extend(raw[grammar_offset:])
    if len(upgraded) != new_size:
        raise ValueError("Migration size mismatch")
    return bytes(upgraded), dict(counts, word_count=word_count, analysis_count=total)
