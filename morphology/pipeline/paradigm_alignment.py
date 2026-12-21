"""Align existing evidence groups to explicit Kuzavinis lexical sections.

A source lexeme is grouped by its own identifier, never by a matching surface
form or by an ID from another source. Ambiguous groups remain unresolved.
"""
from collections import defaultdict
import re
from unicodedata import normalize

from common import norm, pos_compatible
from object_alignment import align_object, object_positions, spelling

NUMBER = re.compile(r"^\d+\.\s*")
TABLE_RECORD = re.compile(r"^line:(\d+):table:\d+$")
GEN_ENDINGS = ("is", "ae", "i", "us", "ei")
INFINITIVE_ENDINGS = {"are", "ere", "ire", "ari", "eri", "iri"}


def source_lexeme_key(row):
    """Use only IDs that really refer to a lexical paradigm."""
    source = row["source"]
    metadata = row["metadata"]
    if source == "latincy":
        identity = metadata.get("entry_id")
    elif source == "latinflexi":
        identity = metadata.get("lexeme_id")
    elif source == "wiktextract":
        match = TABLE_RECORD.fullmatch(row["record_id"])
        identity = "entry:" + match[1] if match else None
    elif source == "unimorph":
        # UniMorph does not expose a distinct etymology ID.
        identity = spelling(row["lemma"])
    else:
        identity = None
    # A Wiktionary form-of assertion identifies the lemma but not its
    # etymology. It may be used on its own, never to reconstruct a paradigm.
    return (source, row["lexical_pos"], spelling(row["lemma"]),
            str(identity) if identity is not None else "record:" + row["record_id"])


def position_forms(rows, pos):
    """Only explicit singular genitive or present active infinitive cells."""
    forms = set()
    for row in rows:
        grammar = row["grammar"]
        if pos in {"NOUN", "PROPN"}:
            match = grammar.get("case") == "genitive" and grammar.get("number") == "singular"
        elif pos == "VERB":
            match = (grammar.get("verb_form") == "infinitive" and grammar.get("tense") == "present"
                     and grammar.get("voice") == "active")
        else:
            match = False
        if match:
            forms.add(spelling(row["form"]))
    return forms


def printed_diagnostic(obj, pos, reviewed_genitives):
    """Read the printed genitive/infinitive, using the explicit source stem divider.

    Never generate an entire paradigm or infer an unprinted stem. If the
    first bold run is a proper prefix of the headword, the original vertical
    bar marks the stem used with the printed abbreviated ending.
    """
    if pos in {"NOUN", "PROPN"} and obj["id"] in reviewed_genitives:
        return reviewed_genitives[obj["id"]]
    if pos not in {"NOUN", "PROPN", "VERB"}:
        return set()
    label = obj["label"]
    heading = NUMBER.sub("", obj["heading"])
    anchor = NUMBER.sub("", obj["anchor"])
    if not heading.startswith(label + ",") or not label.isalpha():
        return set()
    token = re.split(r"[,;\s()]", heading[len(label) + 1:].strip(), maxsplit=1)[0]
    if not token.isalpha():
        return set()
    stem = anchor if anchor.isalpha() and label.startswith(anchor) and len(anchor) < len(label) else None
    token_norm = norm(token)
    if pos == "VERB":
        if stem and token_norm in INFINITIVE_ENDINGS:
            return {stem + token}
        if len(token) >= 4 and token_norm[:1] == norm(label)[:1] and any(token_norm.endswith(e) for e in INFINITIVE_ENDINGS):
            return {token}
        return set()
    if stem and len(token) <= 4 and token_norm.endswith(GEN_ENDINGS):
        # If both the full and abbreviated readings are plausible, exclude
        # this heading rather than guess which one the editor intended.
        if token_norm.startswith(norm(stem)) and len(token_norm) > len(norm(stem)):
            return set()
        return {stem + token}
    if not stem and len(token) >= 4 and token_norm.startswith(norm(label)[:1]) and token_norm.endswith(GEN_ENDINGS):
        return {token}
    return set()


def quantity(value):
    """Compare original macronized spelling without treating case as quantity."""
    return normalize("NFC", value).casefold()


def has_quantity(value):
    return "\u0304" in normalize("NFD", value)


def choose_by_paradigm(candidates, forms, pos, reviewed_genitives, source):
    if not forms:
        return None, "no_diagnostic_cell"
    signatures = {obj["id"]: printed_diagnostic(obj, pos, reviewed_genitives) for obj in candidates}
    if not all(signatures.values()):
        return None, "unknown_competing_paradigm"
    normalized = {norm(form) for form in forms}
    matching = [obj for obj in candidates
                if normalized <= {norm(form) for form in signatures[obj["id"]]}]
    if len(matching) == 1:
        return matching[0], "unique_printed_paradigm"
    # LatinCy/Whitaker is quantity-free. Only use quantities when the
    # available source cell explicitly retains a macron; unmarked forms
    # are not evidence of short vowels.
    if len(matching) > 1 and source != "latincy" and all(has_quantity(form) for form in forms):
        marked = {quantity(form) for form in forms}
        exact = [obj for obj in matching
                 if marked <= {quantity(form) for form in signatures[obj["id"]]}]
        if len(exact) == 1:
            return exact[0], "unique_quantity_paradigm"
    return None, "ambiguous_paradigm"


def align_group(rows, objects, reviewed, reviewed_genitives):
    """Return one object ID or None for a whole source-lexeme group."""
    row = rows[0]
    pos = row["lexical_pos"]
    source = row["source"]
    if source == "unimorph":
        # Preserve already audited explicit rules and exact UniMorph spelling.
        obj_id, method = align_object(row, objects, reviewed)
        if obj_id is not None:
            return obj_id, method
        # Identical raw lemma+POS may combine multiple paradigms in UniMorph;
        # do not reinterpret a failed audited alignment.
        return None, method
    if source == "kuzavinis" or not pos:
        return None, "no_source_lexeme_pos"
    if not all(norm(row["lemma"]) == norm(obj["label"]) for obj in objects):
        # Optional letters/enclitics and other variant spellings must be
        # independently audited instead of assigning by a broad article key.
        return None, "variant_headwords"
    positions = [object_positions(obj) for obj in objects]
    if not all(positions):
        return None, "unknown_object_pos"
    compatible = [obj for obj, labels in zip(objects, positions) if pos_compatible(pos, labels)]
    if not compatible:
        return None, "no_compatible_object"
    if len(compatible) == 1:
        candidate = compatible[0]
        if pos == "PROPN" and not candidate["label"][:1].isupper() and "PROPN" not in object_positions(candidate):
            return None, "proper_name_not_proven"
        if pos == "NOUN" and candidate["label"][:1].isupper() and not row["lemma"][:1].isupper():
            return None, "proper_name_not_proven"
        return candidate["id"], "unique_lexical_pos"
    # Explicit native proper-name POS and preserved capitalization are
    # positive evidence. An unmarked NOUN in a case-folded source is not.
    if source == "wiktextract" and pos == "PROPN" and row["lemma"][:1].isupper():
        proper = [obj for obj in compatible if obj["label"][:1].isupper()]
        if len(proper) == 1:
            return proper[0]["id"], "explicit_proper_name"
    forms = position_forms(rows, pos)
    candidate, method = choose_by_paradigm(compatible, forms, pos, reviewed_genitives, source)
    if candidate is None:
        return None, method
    if pos == "NOUN" and candidate["label"][:1].isupper():
        # A common-noun source may describe a different uncontracted lemma
        # not included in Kuzavinis (e.g. līber 'child' versus Līber).
        return None, "proper_name_not_proven"
    return candidate["id"], method


def group_lexemes(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[source_lexeme_key(row)].append(row)
    return groups
