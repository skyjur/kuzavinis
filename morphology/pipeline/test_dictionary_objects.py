"""Lexical boundaries, identity, previews and original source annotations."""
import unittest

from dictionary_objects import extract_objects


class DictionaryObjectTests(unittest.TestCase):
    def test_senses_are_not_homonyms(self):
        article = "<b>sum</b><BR><B>1.</B> būti<BR><B>2.</B> egzistuoti"
        self.assertEqual(extract_objects(0, "sum", article, {}), [])

    def test_numbered_and_unnumbered_sections(self):
        article = (
            "<b>1. līber, a, um</b><BR><B>1.</B> laisvas<BR><B>2.</B> palaidas"
            "<BR><BR><b>2. lib</b>|<b>er, rī</b> knyga"
            "<BR><BR><b>Līber, ī <a title='masculinum – vyriškoji giminė'>m</a></b> Liberis"
        )
        previews = {str(n): {"own": own, "grammar": [], "branches": []}
                    for n, own in [(1, "laisvas"), (2, "knyga")]}
        objects = extract_objects(7, "liber", article, previews)
        self.assertEqual([obj["id"] for obj in objects], ["1", "2", "section-3"])
        self.assertEqual([obj["label"] for obj in objects], ["līber", "liber", "Līber"])
        self.assertEqual([obj["anchorIndex"] for obj in objects], [0, 3, 5])
        self.assertEqual(objects[2]["preview"]["own"], "Liberis")
        self.assertIn("masculinum – vyriškoji giminė", objects[2]["headingTags"])

    def test_duplicated_number_is_not_a_unique_identity(self):
        article = "<b>1. x</b> pirmas<BR><BR><b>1. X</b> antras"
        objects = extract_objects(0, "x", article, {"1": {"own": "ambiguous"}})
        self.assertEqual([obj["id"] for obj in objects], ["section-1", "section-2"])
        self.assertEqual([obj["preview"]["own"] for obj in objects], ["pirmas", "antras"])

    def test_source_disagreement_fails(self):
        with self.assertRaises(ValueError):
            extract_objects(0, "x", "<b>1. x</b>", {"1": {}, "2": {}})
