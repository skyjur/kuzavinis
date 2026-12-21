import unittest

from paradigm_alignment import align_group, group_lexemes


def object_(id_, label, heading, anchor, pos):
    return {"id": id_, "label": label, "heading": heading, "anchor": anchor,
            "preview": {"grammar": [{"pos": pos}]}}


def row(source, form, pos="NOUN", lemma="liber", identity="1", grammar=None):
    if source == "latincy":
        metadata = {"entry_id": identity}
    elif source == "latinflexi":
        metadata = {"lexeme_id": identity}
    else:
        metadata = {}
    return {"source": source, "record_id": f"line:{identity}:table:1",
            "lexical_pos": pos, "lemma": lemma, "form": form,
            "grammar": grammar or {"case": "genitive", "number": "singular"},
            "metadata": metadata, "article_id": 17612}


class ParadigmAlignmentTests(unittest.TestCase):
    def setUp(self):
        self.objects = [
            object_("1", "līber", "1. līber, a, um", "1. līber", "ADJ"),
            object_("2", "liber", "2. liber, rī m", "2. lib", "N"),
            object_("section-3", "Līber", "Līber, ī m", "Līber", "N"),
        ]
        self.genitives = {"2": {"librī"}, "section-3": {"Līberī"}}

    def test_book_paradigm_all_independent_sources(self):
        for source in ("latincy", "latinflexi", "wiktextract"):
            with self.subTest(source=source):
                genitive = row(source, "libri")
                accusative = row(source, "librum", grammar={"case": "accusative", "number": "singular"})
                self.assertEqual(len(group_lexemes([genitive, accusative])), 1)
                self.assertEqual(align_group([genitive, accusative], self.objects, {}, self.genitives),
                                 ("2", "unique_printed_paradigm"))

    def test_common_noun_is_not_the_proper_name_or_book(self):
        for source in ("latincy", "latinflexi", "wiktextract"):
            self.assertIsNone(align_group([row(source, "liberi")], self.objects, {}, self.genitives)[0])

    def test_independent_lexical_ids(self):
        for source in ("latincy", "latinflexi", "wiktextract"):
            self.assertEqual(len(group_lexemes([row(source, "libri", identity="1"),
                                                row(source, "liberi", identity="2")])), 2)

    def test_form_of_records_are_not_one_paradigm(self):
        rows = [{**row("wiktextract", "libri"), "record_id": "line:12:sense:0"},
                {**row("wiktextract", "librum"), "record_id": "line:15:sense:0"}]
        self.assertEqual(len(group_lexemes(rows)), 2)

    def test_unknown_competing_paradigm_is_not_guessed(self):
        self.assertIsNone(align_group([row("latincy", "libri")], self.objects, {}, {})[0])

    def test_verb_infinitive_selects_entire_lexeme(self):
        objects = [object_("1", "lego", "1. lego, ere; lēgī, lēctum", "1. leg", "V"),
                   object_("2", "lēgo", "2. lēgo, āre, āvī, ātum", "2. lēg", "V")]
        infinitive = row("latincy", "legere", "VERB", "lego",
                         grammar={"verb_form": "infinitive", "tense": "present", "voice": "active"})
        finite = row("latincy", "legit", "VERB", "lego", grammar={"person": "3"})
        self.assertEqual(align_group([infinitive, finite], objects, {}, {}),
                         ("1", "unique_printed_paradigm"))
