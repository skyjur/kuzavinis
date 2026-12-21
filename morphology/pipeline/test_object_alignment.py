import unittest
from object_alignment import align_object, reviewed_mappings
from upgrade_legacy_index import upgraded_postings
from binary_index import SOURCES, EXTERNAL

class ObjectAlignmentTests(unittest.TestCase):
    def setUp(self):
        self.objects = [
            {"id":"1","label":"līber","heading":"1. līber, a, um","preview":{"grammar":[{"pos":"ADJ"}]}},
            {"id":"2","label":"liber","heading":"2. liber, rī m","preview":{"grammar":[{"pos":"N"}]}},
            {"id":"section-3","label":"Līber","heading":"Līber, ī m","preview":{"grammar":[{"pos":"N"}]}},
        ]
        self.row = {"article_id":17612,"source":"unimorph","lemma":"līber","lexical_pos":"ADJ"}

    def test_unique_pos_and_exact_source_spelling(self):
        self.assertEqual(align_object(self.row,self.objects,{}), ("1","unique_pos_and_exact_spelling"))
        self.assertIsNone(align_object({**self.row,"lemma":"liber"},self.objects,{})[0])

    def test_ambiguous_noun_and_unreviewed_source_not_guessed(self):
        self.assertIsNone(align_object({**self.row,"lexical_pos":"NOUN"},self.objects,{})[0])
        self.assertIsNone(align_object({**self.row,"source":"latincy"},self.objects,{})[0])

    def test_reviewed_rule_checks_exact_source_stem(self):
        config = {"schema_version":1,"unimorph":[{"article_id":17612,"lemma":"liber","pos":"NOUN",
                  "object_id":"2","expected_heading":"2. liber, rī m","genitives":["librī"]}]}
        values = {("liber","NOUN"):{"librī"}}
        rules = reviewed_mappings(config,{17612:self.objects},values)
        self.assertEqual(align_object({**self.row,"lemma":"liber","lexical_pos":"NOUN"},self.objects,rules)[0],"2")
        with self.assertRaises(ValueError):
            reviewed_mappings(config,{17612:self.objects},{("liber","NOUN"):{"librī","liberī"}})

    def test_migration_splits_source_bits_and_preserves_only_unassigned_frequency(self):
        mask = SOURCES["latinflexi"] | SOURCES["unimorph"]
        postings = list(upgraded_postings(17612,9,7,mask,EXTERNAL,self.objects,[17612,9,["2"],SOURCES["latinflexi"]]))
        self.assertEqual(postings, [(17612,9,-1,SOURCES["unimorph"],EXTERNAL,2),
                                    (17612,9,7,SOURCES["latinflexi"],EXTERNAL,0)])
