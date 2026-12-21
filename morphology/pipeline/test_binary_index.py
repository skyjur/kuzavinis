"""Database-free encoder tests plus focused SQLite adapter regression fixtures."""
import importlib
import io
import sqlite3
import unittest
from collections import Counter

from binary_index import (
    ANALYSIS, ANALYSIS_V1, FREQUENCY, GRAMMAR, HEADER, HEADER_V2_SIZE, HEADWORD, HEADING, SOURCES,
    Analysis, WordRecord, frequency_bytes, grammar_bytes, write_index,
)

adapter = importlib.import_module("10_compile_binary_index")


class EncoderTests(unittest.TestCase):
    def build(self, words, **kwargs):
        buffer = io.BytesIO()
        stats = write_index(words, buffer, article_count=3, **kwargs)
        return buffer.getvalue(), stats

    def test_wire_layout_and_interning(self):
        posting = Analysis(1, {"case": ["genitive", "dative"]}, (0, None, 0, None, 0),
                           SOURCES["latinflexi"], HEADWORD)
        data, stats = self.build([WordRecord("a", [posting]), WordRecord("ab", [posting])],
                                 checkpoint_stride=1, article_identity=b"x" * 32)
        header = HEADER.unpack_from(data)
        self.assertEqual(header[:3], (b"KZIX", 2, 120))
        self.assertEqual(stats["grammar_entries"], 2)
        self.assertEqual(stats["frequency_entries"], 1)
        self.assertEqual(stats["words"], 2)
        self.assertEqual(stats["bytes"], len(data))
        self.assertEqual(header[-1], b"x" * 32)
        self.assertEqual(ANALYSIS.unpack_from(data, 120 + 8 + 4), (1, 1, 0, 4, 1, 0))
        self.assertEqual(FREQUENCY.unpack_from(data, len(data) - FREQUENCY.size), (0, -1, 0, -1, 0))

    def test_object_identity_and_legacy_version(self):
        posting = Analysis(1, {"pos": "NOUN"}, source_mask=SOURCES["unimorph"], object_ordinal=2)
        data, _ = self.build([WordRecord("a", [posting])], object_identity=b"y" * 32)
        self.assertEqual(data[88:120], b"y" * 32)
        self.assertEqual(ANALYSIS.unpack_from(data, 120 + 4 + 4)[-1], 2)
        legacy, _ = self.build([WordRecord("a", [Analysis(1, {})])], format_version=1)
        self.assertEqual(HEADER.unpack_from(legacy)[:3], (b"KZIX", 1, 88))
        self.assertEqual(ANALYSIS_V1.unpack_from(legacy, 88 + 4 + 4)[0], 1)
        with self.assertRaises(ValueError):
            self.build([WordRecord("a", [posting])], format_version=1)

    def test_missing_and_zero_are_distinct(self):
        self.assertIsNone(frequency_bytes(None))
        self.assertIsNone(frequency_bytes((None,) * 5))
        self.assertEqual(FREQUENCY.unpack(frequency_bytes((0,) * 5)), (0,) * 5)

    def test_multivalue_grammar_is_deterministic(self):
        self.assertEqual(grammar_bytes({"case": ["genitive", "dative"]}),
                         grammar_bytes({"case": ["dative", "genitive"]}))
        self.assertEqual(GRAMMAR.unpack(grammar_bytes({"case": ["genitive", "dative"]}))[2], 6)

    def test_invalid_inputs_fail_closed(self):
        for records in (
            [WordRecord("b", [Analysis(0, {})]), WordRecord("a", [Analysis(0, {})])],
            [WordRecord("a", []), WordRecord("a", [Analysis(0, {})])],
            [WordRecord("ā", [Analysis(0, {})])],
            [WordRecord("a", [Analysis(3, {})])],
            [WordRecord("a", [Analysis(0, {"tense": "invented"})])],
            [WordRecord("a", [Analysis(0, {}, (-1, None, None, None, None))])],
        ):
            with self.subTest(records=records), self.assertRaises(ValueError):
                self.build(records)

    def test_empty_index(self):
        data, stats = self.build([])
        self.assertEqual(stats["words"], 0)
        self.assertEqual(len(data), HEADER_V2_SIZE + GRAMMAR.size)


class AdapterTests(unittest.TestCase):
    def test_headword_coverage_and_conflicting_counts(self):
        merge = importlib.import_module("07_merge")
        with sqlite3.connect(":memory:") as db:
            db.executescript(merge.SCHEMA)
            # The compiler consumes stage 07b, not the unscoped stage 07 schema.
            db.execute("CREATE TABLE dictionary_object (article_id INTEGER, object_id TEXT, metadata TEXT)")
            importlib.import_module("07b_align_objects").ensure_scope_columns(db)
            db.execute("INSERT INTO article VALUES (0,'sum','sum','[]','[]',0)")
            db.execute("INSERT INTO article VALUES (1,'era','era','[]','[]',0)")
            db.execute("INSERT INTO analysis VALUES (1,0,'est','est','{}')")
            db.execute("INSERT INTO analysis VALUES (2,1,'era','era','{}')")
            for record_id, count in (("x", 5), ("y", 8)):
                db.execute("""INSERT INTO evidence(analysis_id,source_id,source_record_id,original_form,
                           source_lemma,native_tags,alignment_method,frequency_total,metadata)
                           VALUES(1,'latinflexi',?,'est','sum','[]','exact',?,'{}')""",
                           (record_id, count))
            db.execute("""INSERT INTO evidence(analysis_id,source_id,source_record_id,original_form,
                       source_lemma,native_tags,alignment_method,metadata)
                       VALUES(2,'kuzavinis','z','era','era','[]','original','{}')""")
            db.executescript(merge.INDEXES)
            counts = Counter()
            size, records = adapter.compile_records(db, counts)
            records = list(records)
        self.assertEqual(size, 2)
        self.assertEqual([r.word for r in records], ["era", "est", "sum"])
        self.assertEqual(records[0].analyses[0].flags, HEADING | HEADWORD)
        self.assertIsNone(records[1].analyses[0].frequency)
        self.assertEqual(counts["frequency_conflicts"], 1)
        self.assertEqual(records[2].analyses[0].flags, HEADWORD)
        self.assertEqual(counts["headwords_indexed"], 2)


if __name__ == "__main__":
    unittest.main()
