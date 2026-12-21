"""Focused unit checks of canonical grammar and conservative article alignment.

Inputs: synthetic records, frozen source vocabulary and existing normalization
test cases (tests/search-tests.mjs). No network or generated index required.
Outputs: unittest successes/failures. Full-data regressions are in 08_validate.
"""
import importlib
import unittest
from common import norm, folded
normalize = importlib.import_module("05_normalize")
aligner = importlib.import_module("06_align")


class PipelineTests(unittest.TestCase):
    def test_project_normalization(self):
        for raw, expected in (("  RĒGIS  ", "regis"), ("Jūlius", "iulius"),
                              ("cælum", "caelum"), ("œcŏnŏmĭa", "oeconomia"),
                              ("in  rē", "in re")):
            self.assertEqual(norm(raw), expected)
        self.assertEqual(folded("Vīvō"), "uiuo")

    def test_latinflexi_est(self):
        grammar = normalize.normalize_grammar("latinflexi", tuple("prs.act.ind.3.sg".split(".")), "VERB", None)
        self.assertEqual(grammar, {"mood": "indicative", "number": "singular", "person": "3",
                                   "pos": "VERB", "tense": "present", "verb_form": "finite", "voice": "active"})

    def test_ud_eram(self):
        grammar = normalize.normalize_grammar("latincy", tuple("Aspect=Imp|Mood=Ind|Number=Sing|Person=1|Tense=Imp|VerbForm=Fin|Voice=Act".split("|")), "VERB", "AUX")
        self.assertEqual(grammar["tense"], "imperfect")
        self.assertEqual(grammar["person"], "1")
        self.assertEqual(grammar["voice"], "active")

    def test_um_syncretism(self):
        grammar = normalize.normalize_grammar("unimorph", ("N","GEN+DAT","SG","MASC+FEM"), "NOUN", None)
        self.assertEqual(grammar["case"], ["dative","genitive"])
        self.assertEqual(grammar["gender"], ["feminine","masculine"])

    def test_wrong_pos_never_matches(self):
        row = {"source":"unimorph","normalized_lemma":"amo","lexical_pos":"NOUN"}
        result = aligner.align(row, {}, {"amo":[{"id":1,"pos":["VERB"]}]}, {}, {})
        self.assertIsNone(result[0])
        self.assertEqual(result[1], "pos_mismatch_or_unknown")

    def test_homograph_requires_review(self):
        row = {"source":"latinflexi","normalized_lemma":"amo","lexical_pos":"VERB"}
        candidates = [{"id":1,"pos":["VERB"]},{"id":2,"pos":["VERB"]}]
        result = aligner.align(row, {}, {"amo":candidates}, {}, {})
        self.assertEqual(result, (None,"ambiguous_homograph",[1,2]))

    def test_missing_lemma_not_invented(self):
        row = {"source":"unimorph","normalized_lemma":"outside","lexical_pos":"NOUN"}
        self.assertEqual(aligner.align(row, {}, {}, {}, {}), (None,"lemma_not_in_kuzavinis",[]))


if __name__ == "__main__":
    unittest.main()
