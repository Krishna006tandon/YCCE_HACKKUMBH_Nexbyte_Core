import unittest

from engine.clones import CopyNumberValidationError, analyze, parse_copy_number_file


def variant(identifier, position, alt_count, depth, gene="TP53"):
    return {
        "id": identifier,
        "chrom": "17",
        "pos": position,
        "ref": "C",
        "alt": "T",
        "gene": gene,
        "altCount": alt_count,
        "depth": depth,
        "vaf": alt_count / depth,
    }


class CloneTests(unittest.TestCase):
    def test_clusters_observed_counts_and_reports_vaf_proxy_uncertainty(self):
        variants = [
            variant("17:1:C>T", 1, 50, 100),
            variant("17:2:C>T", 2, 48, 100, "PIK3CA"),
            variant("17:3:C>T", 3, 5, 100),
        ]

        result = analyze(variants, {})

        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["method"], "deterministic VAF-proxy clustering with Wilson read-count intervals")
        self.assertEqual(len(result["nodes"]), 2)
        self.assertEqual(result["nodes"][0]["label"], "Candidate trunk")
        self.assertEqual(result["nodes"][0]["prevalenceType"], "vaf_proxy")
        self.assertEqual(len(result["variantAssignments"]), 3)
        self.assertTrue(any("not evidence of resistance" in item.lower() for item in result["limitations"]))
        for node in result["nodes"]:
            self.assertLessEqual(node["intervalLow"], node["prevalence"])
            self.assertGreaterEqual(node["intervalHigh"], node["prevalence"])

    def test_ccf_requires_selected_sample_purity_and_exact_variant_copy_number(self):
        sidecar = (
            "Tumor_Sample_Barcode\tChromosome\tStart_Position\tReference_Allele\t"
            "Tumor_Seq_Allele2\tTotal_Copy_Number\tVariant_Multiplicity\n"
            "S1\tchr17\t1\tC\tT\t2\t1\n"
            "S2\t17\t1\tC\tT\t2\t1\n"
        ).encode()
        mapping = parse_copy_number_file(sidecar, "cn.tsv", "S1")
        result = analyze(
            [variant("17:1:C>T", 1, 10, 100)],
            {"purity": 0.5, "copyNumberByVariant": mapping},
        )

        self.assertEqual(len(mapping), 1)
        self.assertEqual(result["nodes"][0]["prevalenceType"], "ccf")
        self.assertAlmostEqual(result["nodes"][0]["prevalence"], 0.4)

    def test_copy_number_schema_and_invalid_ccf_are_rejected_or_reported(self):
        with self.assertRaisesRegex(CopyNumberValidationError, "requires columns"):
            parse_copy_number_file(b"sample\tcn\nS1\t2\n", "cn.tsv", "S1")
        sidecar = (
            "Tumor_Sample_Barcode\tChromosome\tStart_Position\tReference_Allele\t"
            "Tumor_Seq_Allele2\tTotal_Copy_Number\tVariant_Multiplicity\n"
            "S1\t17\t1\tC\tT\t2\t1\n"
        ).encode()
        mapping = parse_copy_number_file(sidecar, "cn.tsv", "S1")
        result = analyze(
            [variant("17:1:C>T", 1, 50, 100)],
            {"purity": 0.5, "copyNumberByVariant": mapping},
        )
        self.assertEqual(result["status"], "unavailable")
        self.assertTrue(any("outside [0, 1]" in item for item in result["limitations"]))

    def test_missing_vaf_does_not_infer_a_clone(self):
        result = analyze([{"id": "17:1:C>T", "gene": "TP53"}], {})
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["nodes"], [])


if __name__ == "__main__":
    unittest.main()
