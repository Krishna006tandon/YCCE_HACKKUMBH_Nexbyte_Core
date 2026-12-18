import csv
import tempfile
import unittest
from pathlib import Path

from engine.evidence import (
    EVIDENCE_FILENAME,
    PROFILE_FILENAME,
    VARIANT_FILENAME,
    analyze,
)


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.temp.name)
        self._write(
            EVIDENCE_FILENAME,
            [
                "molecular_profile_id",
                "disease",
                "evidence_status",
                "evidence_id",
                "evidence_direction",
                "evidence_level",
                "therapies",
                "evidence_statement",
                "evidence_civic_url",
                "is_flagged",
            ],
            [
                {
                    "molecular_profile_id": "10",
                    "disease": "Breast Cancer",
                    "evidence_status": "accepted",
                    "evidence_id": "101",
                    "evidence_direction": "Supports",
                    "evidence_level": "B",
                    "therapies": "Example therapy",
                    "evidence_statement": "Curated evidence statement",
                    "evidence_civic_url": "https://civicdb.org/links/evidence_items/101",
                    "is_flagged": "false",
                }
            ],
        )
        self._write(
            VARIANT_FILENAME,
            ["variant_id", "gene", "variant", "variant_aliases", "hgvs_descriptions", "single_variant_molecular_profile_id"],
            [
                {
                    "variant_id": "5",
                    "gene": "TP53",
                    "variant": "R175H",
                    "variant_aliases": "p.R175H",
                    "hgvs_descriptions": "",
                    "single_variant_molecular_profile_id": "10",
                }
            ],
        )
        self._write(
            PROFILE_FILENAME,
            ["molecular_profile_id", "variant_ids"],
            [{"molecular_profile_id": "10", "variant_ids": "5"}],
        )

    def tearDown(self):
        self.temp.cleanup()

    def _write(self, filename, fields, rows):
        with (self.data_dir / filename).open("w", newline="", encoding="utf-8") as target:
            writer = csv.DictWriter(target, fields, delimiter="\t")
            writer.writeheader()
            writer.writerows(rows)

    def test_matches_exact_variant_disease_and_accepted_single_variant_profile(self):
        result = analyze(
            [{"id": "17:1:C>T", "gene": "TP53", "proteinChange": "p.R175H"}],
            {"variantAssignments": [{"variantId": "17:1:C>T", "cloneId": "clone-1"}]},
            {"dataDir": str(self.data_dir), "diseaseContext": "Breast Cancer"},
        )

        self.assertEqual(result["status"], "computed")
        self.assertEqual(result["items"][0]["id"], "101")
        self.assertEqual(result["items"][0]["cloneId"], "clone-1")
        self.assertEqual(result["items"][0]["drug"], "Example therapy")
        self.assertIn("SHA-256", result["sourceVersion"])

    def test_disease_mismatch_is_unknown_not_negative_evidence(self):
        result = analyze(
            [{"id": "17:1:C>T", "gene": "TP53", "proteinChange": "p.R175H"}],
            {},
            {"dataDir": str(self.data_dir), "diseaseContext": "Lung Cancer"},
        )
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["items"], [])
        self.assertIn("unknown, not absent", result["limitations"][0])

    def test_missing_disease_context_abstains(self):
        result = analyze([], {}, {"dataDir": str(self.data_dir)})
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["items"], [])

    def test_multi_variant_profile_is_not_a_single_variant_match(self):
        self._write(
            PROFILE_FILENAME,
            ["molecular_profile_id", "variant_ids"],
            [{"molecular_profile_id": "10", "variant_ids": "5,6"}],
        )
        result = analyze(
            [{"id": "17:1:C>T", "gene": "TP53", "proteinChange": "p.R175H"}],
            {},
            {"dataDir": str(self.data_dir), "diseaseContext": "Breast Cancer"},
        )
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["items"], [])


if __name__ == "__main__":
    unittest.main()
