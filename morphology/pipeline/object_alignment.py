"""Conservative source-lexeme -> Kuzavinis object alignment.

UniMorph retains lemma spelling (including quantity and case) and native POS.
It does not retain an etymology ID: identical lemma/POS homonyms cannot be
separated by this source alone. These reviewed UniMorph mappings supplement
the general source-lexeme pass in paradigm_alignment.py.
"""
from collections import defaultdict
from unicodedata import normalize

from common import pos_code, pos_compatible


def spelling(value):
    return normalize("NFC", value)


def object_positions(obj):
    return {p for label in obj["preview"]["grammar"] if (p := pos_code(label["pos"]))}


def align_object(row, objects, reviewed):
    """Return (object ID or None, method); never infer from the surface form."""
    if len(objects) == 1:
        return objects[0]["id"], "single_object"
    if row["source"] != "unimorph":
        return None, "source_not_reviewed"
    lemma, pos = spelling(row["lemma"]), row["lexical_pos"]
    key = (row["article_id"], lemma, pos)
    if key in reviewed:
        return reviewed[key], "reviewed_lexeme"
    # Unknown POS in any competing section makes exclusion unsafe.
    positions = [object_positions(obj) for obj in objects]
    if not all(positions):
        return None, "unknown_object_pos"
    compatible = [obj for obj, labels in zip(objects, positions) if pos_compatible(pos, labels)]
    if len(compatible) == 1 and spelling(compatible[0]["label"]) == lemma:
        return compatible[0]["id"], "unique_pos_and_exact_spelling"
    return None, "ambiguous_or_unmatched_object"


def group_objects(rows):
    result = defaultdict(list)
    for row in rows:
        result[row["article_id"]].append(row)
    return dict(result)


def reviewed_mappings(config, objects, genitives):
    """Check both ends of each reviewed rule, including the actual genitive set.

    A rule is invalid if the locked source changes, or if multiple paradigms
    share the same source key but disagree on their singular genitive.
    """
    result = {}
    if config["schema_version"] != 1:
        raise ValueError("Unsupported object alignment rules")
    for rule in config["unimorph"]:
        article_id = rule["article_id"]
        key = (article_id, spelling(rule["lemma"]), rule["pos"])
        targets = [obj for obj in objects[article_id] if obj["id"] == rule["object_id"]]
        if (len(targets) != 1 or targets[0]["heading"] != rule["expected_heading"]
                or spelling(targets[0]["label"]) != key[1]
                or not pos_compatible(key[2], object_positions(targets[0]))
                or genitives.get((key[1], key[2])) != set(rule["genitives"])
                or key in result):
            raise ValueError(f"Stale or ambiguous reviewed object alignment: {rule}")
        result[key] = rule["object_id"]
    return result
