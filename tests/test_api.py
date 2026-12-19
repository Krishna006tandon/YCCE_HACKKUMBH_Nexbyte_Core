import hashlib
import os
from unittest.mock import patch
import tempfile
import unittest
from pathlib import Path

from engine.api import analyze_bytes
from engine.ingest import InputValidationError


# These isolated API fixtures intentionally use non-genomic miniature coordinates.
@patch.dict(os.environ, {"MED03_HG19_2BIT": ""})
class AnalysisServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.temp.name)
        self.maf = (
            "Hugo_Symbol\tChromosome\tStart_Position\tReference_Allele\tTumor_Seq_Allele2"
            "\tTumor_Sample_Barcode\tCONTEXT\tNCBI_Build\n"
            "TP53\t17\t10\tC\tT\tS1\tACA\tGRCh37\n"
        ).encode()

    def tearDown(self):
        self.temp.cleanup()

    def test_analysis_service_returns_partial_modules_and_original_hash(self):
        result = analyze_bytes(
            self.maf,
            "sample.maf",
            "S1",
            "GRCh37",
            territory="exome",
            data_dir=self.data_dir,
        )

        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["sampleId"], "S1")
        self.assertEqual(result["inputSha256"], hashlib.sha256(self.maf).hexdigest())
        self.assertEqual(result["result"]["inspection"]["variantCount"], 1)
        self.assertEqual(result["result"]["signatures"]["status"], "unavailable")
        self.assertEqual(result["result"]["pathways"]["status"], "unavailable")
        self.assertEqual(result["result"]["clones"]["status"], "unavailable")
        self.assertTrue(result["limitations"])
        self.assertIsNone(result["result"]["signatures"]["reconstructionCosine"])

    def test_invalid_purity_is_rejected_before_analysis(self):
        for purity in (0.0, -0.1, 1.01, float("nan")):
            with self.subTest(purity=purity):
                with self.assertRaisesRegex(InputValidationError, r"purity must be in"):
                    analyze_bytes(self.maf, "sample.maf", "S1", purity=purity, data_dir=self.data_dir)

    def test_invalid_territory_and_empty_sample_are_rejected(self):
        with self.assertRaisesRegex(InputValidationError, "territory must be"):
            analyze_bytes(self.maf, "sample.maf", "S1", territory="unknown", data_dir=self.data_dir)
        with self.assertRaisesRegex(InputValidationError, "sampleId must be non-empty"):
            analyze_bytes(self.maf, "sample.maf", " ", data_dir=self.data_dir)

    def test_api_composes_real_clone_and_user_assumption_modules(self):
        maf = (
            "Hugo_Symbol\tChromosome\tStart_Position\tReference_Allele\tTumor_Seq_Allele2"
            "\tTumor_Sample_Barcode\tCONTEXT\tNCBI_Build\tt_ref_count\tt_alt_count\tt_depth\n"
            "TP53\t17\t10\tC\tT\tS1\tACA\tGRCh37\t50\t50\t100\n"
            "PIK3CA\t3\t20\tC\tT\tS1\tACA\tGRCh37\t95\t5\t100\n"
        ).encode()

        result = analyze_bytes(
            maf,
            "sample.maf",
            "S1",
            "GRCh37",
            territory="exome",
            data_dir=self.data_dir,
            selection_factors={"clone-2": 1.5},
        )

        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["result"]["clones"]["status"], "partial")
        self.assertEqual(len(result["result"]["clones"]["nodes"]), 2)
        self.assertEqual(result["result"]["forecast"]["status"], "partial")
        scenario = result["result"]["forecast"]["scenarios"][0]
        for index in range(len(scenario["timepoints"])):
            self.assertAlmostEqual(
                sum(row["values"][index] for row in scenario["series"]), 1.0
            )
        self.assertEqual(result["result"]["evidence"]["status"], "unavailable")


if __name__ == "__main__":
    unittest.main()
