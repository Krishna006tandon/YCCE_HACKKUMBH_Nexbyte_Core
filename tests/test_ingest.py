import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from engine.ingest import InputValidationError, parse_input


class IngestTests(unittest.TestCase):
    @patch.dict(os.environ, {"MED03_HG19_2BIT": ""})
    def test_maf_sample_isolation_and_context_normalization_input(self):
        maf = (
            "Hugo_Symbol\tChromosome\tStart_Position\tReference_Allele\tTumor_Seq_Allele2"
            "\tTumor_Sample_Barcode\tt_ref_count\tt_alt_count\tCONTEXT\tNCBI_Build\n"
            "TP53\t17\t7579472\tA\tC\tS1\t30\t10\tAACAAACAAAA\tGRCh37\n"
            "KRAS\t12\t25398284\tG\tT\tS2\t8\t2\tAACAAACAAAA\tGRCh37\n"
        ).encode()

        parsed = parse_input(maf, "sample.maf", "S1")

        self.assertEqual(parsed["sampleId"], "S1")
        self.assertEqual(parsed["genomeBuild"], "GRCh37")
        self.assertEqual(len(parsed["variants"]), 1)
        self.assertEqual(parsed["variants"][0]["context"], "AAC")
        self.assertEqual(parsed["variants"][0]["altCount"], 10)
        self.assertEqual(parsed["variants"][0]["depth"], 40)
        self.assertEqual(parsed["variants"][0]["vaf"], 0.25)

    def test_maf_multi_sample_requires_known_sample(self):
        maf = (
            "Hugo_Symbol\tChromosome\tStart_Position\tReference_Allele\tTumor_Seq_Allele2"
            "\tTumor_Sample_Barcode\n"
            "TP53\t17\t1\tC\tT\tS1\nKRAS\t12\t2\tA\tG\tS2\n"
        ).encode()

        with self.assertRaisesRegex(InputValidationError, "Select a sample explicitly"):
            parse_input(maf, "multi.maf", None)

    def test_vcf_uses_selected_sample_and_sample_allelic_depth(self):
        vcf = (
            "##fileformat=VCFv4.2\n"
            "##reference=GRCh37\n"
            "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS1\tS2\n"
            "1\t10\t.\tC\tT\t.\tPASS\tAF=0.99\tGT:AD:DP\t0/1:30,10:40\t0/0:40,0:40\n"
        ).encode()

        parsed = parse_input(vcf, "sample.vcf", "S1")

        self.assertEqual(parsed["sampleId"], "S1")
        self.assertEqual(parsed["genomeBuild"], "GRCh37")
        self.assertEqual(len(parsed["variants"]), 1)
        self.assertEqual(parsed["variants"][0]["altCount"], 10)
        self.assertEqual(parsed["variants"][0]["depth"], 40)
        self.assertEqual(parsed["variants"][0]["vaf"], 0.25)
        self.assertIsNone(parsed["variants"][0]["context"])
        self.assertNotEqual(parsed["variants"][0]["vaf"], 0.99)

    def test_vcf_multi_allelic_counts_follow_gt_and_ad_allele_indices(self):
        vcf = (
            "##fileformat=VCFv4.2\n"
            "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS1\n"
            "1\t10\t.\tA\tC,G\t.\tPASS\t.\tGT:AD:DP\t1/2:20,5,3:28\n"
        ).encode()

        parsed = parse_input(vcf, "sample.vcf", "S1", "hg19")

        self.assertEqual([v["alt"] for v in parsed["variants"]], ["C", "G"])
        self.assertEqual([v["altCount"] for v in parsed["variants"]], [5, 3])
        self.assertEqual([v["vaf"] for v in parsed["variants"]], [5 / 28, 3 / 28])

    def test_vcf_accepts_explicit_per_record_context_only_after_ref_validation(self):
        vcf = (
            "##fileformat=VCFv4.2\n"
            "##INFO=<ID=CTX,Number=1,Type=String,Description=\"Validated local context\">\n"
            "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
            "SIM\t1\t.\tC\tT\t.\tPASS\tCTX=ACA;GENE=TP53\n"
            "SIM\t2\t.\tC\tA\t.\tPASS\tCTX=AAA\n"
        ).encode()

        parsed = parse_input(vcf, "annotated.vcf", "synthetic-sample")

        self.assertEqual(parsed["variants"][0]["context"], "ACA")
        self.assertEqual(parsed["variants"][0]["gene"], "TP53")
        self.assertIsNone(parsed["variants"][1]["context"])
        self.assertEqual(parsed["qc"]["contextualizedSnvs"], 1)

    def test_vcf_without_called_gt_does_not_keep_zero_alt_read_records(self):
        vcf = (
            "##fileformat=VCFv4.2\n"
            "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS1\n"
            "1\t10\t.\tC\tT\t.\tPASS\t.\tAD:DP\t40,0:40\n"
        ).encode()

        with self.assertRaisesRegex(InputValidationError, "No valid variants"):
            parse_input(vcf, "sample.vcf", "S1")

    def test_maf_rejects_build_conflicts_and_invalid_context_is_not_used(self):
        maf = (
            "Hugo_Symbol\tChromosome\tStart_Position\tReference_Allele\tTumor_Seq_Allele2"
            "\tTumor_Sample_Barcode\tCONTEXT\tNCBI_Build\n"
            "TP53\t17\t12\tC\tT\tS1\tAAAAA\tGRCh38\n"
        ).encode()

        with self.assertRaisesRegex(InputValidationError, "conflicts with MAF build"):
            parse_input(maf, "sample.maf", "S1", "GRCh37")

        parsed = parse_input(maf, "sample.maf", "S1")
        self.assertIsNone(parsed["variants"][0]["context"])
        self.assertTrue(any("context failed" in warning for warning in parsed["qc"]["warnings"]))

    def test_indexed_fasta_context_and_reference_mismatch(self):
        with tempfile.TemporaryDirectory() as directory:
            fasta = Path(directory) / "GRCh37.fa"
            fasta.write_bytes(b">1\nAACCGGTTAACCGGTT\n")
            (Path(directory) / "GRCh37.fa.fai").write_text("1\t16\t3\t16\t17\n", encoding="ascii")
            maf = (
                "Hugo_Symbol\tChromosome\tStart_Position\tReference_Allele\tTumor_Seq_Allele2"
                "\tTumor_Sample_Barcode\tNCBI_Build\n"
                "TP53\t1\t8\tT\tC\tS1\tGRCh37\n"
                "KRAS\t1\t8\tA\tG\tS1\tGRCh37\n"
            ).encode()
            with patch.dict(os.environ, {"MED03_DATA_DIR": directory}):
                parsed = parse_input(maf, "sample.maf", "S1")

        self.assertEqual(len(parsed["variants"]), 1)
        self.assertEqual(parsed["variants"][0]["context"], "TTA")
        self.assertEqual(parsed["qc"]["skippedRecords"], 1)
        self.assertTrue(any("Reference allele mismatch" in warning for warning in parsed["qc"]["warnings"]))

    def test_twobit_boundaries_and_context_parity(self):
        from engine.ingest import Hg19
        reader = Hg19.__new__(Hg19)
        reader.genome = {"chr1": "aCgtN"}
        for start in (0, 3, 4):
            with self.assertRaises(InputValidationError):
                reader.sequence("1", start, start + 2)
        maf = (b"Chromosome\tStart_Position\tReference_Allele\tTumor_Seq_Allele2\tTumor_Sample_Barcode\n"
               b"1\t2\tC\tT\tS1\n")
        vcf = (b"#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
               b"chr1\t2\t.\tC\tT\t.\tPASS\t.\n")
        with patch("engine.ingest._reference_for_build", return_value=reader), patch.object(reader, "close") as close:
            for raw, name in [(maf, "a.maf"), (vcf, "b.vcf")]:
                parsed = parse_input(raw, name, "S1", "GRCh37")
                self.assertEqual(parsed["variants"][0]["context"], "ACG")
            self.assertEqual(close.call_count, 2)

    def test_unverified_twobit_never_provides_context(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {"MED03_HG19_2BIT": ""}):
            (Path(directory) / "hg19.2bit").write_bytes(b"invalid")
            raw = (b"#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
                   b"1\t2\t.\tC\tT\t.\tPASS\t.\n")
            parsed = parse_input(raw, "a.vcf", "S1", "GRCh37", data_dir=directory)
            self.assertIsNone(parsed["variants"][0]["context"])
            self.assertIn("unavailable", parsed["qc"]["warnings"][0])

    def test_conflicting_reference_headers_and_annotation_only_warning(self):
        vcf = (b"#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
               b"SIM\t2\t.\tC\tT\t.\tPASS\tCTX=ACA\n"
               b"SIM\t5\t.\tC\tT\t.\tPASS\tCTX=ACA\n")
        with self.assertRaisesRegex(InputValidationError, "conflicting reference"):
            parse_input(b"##reference=hg19\n##reference=GRCh38\n" + vcf, "x.vcf", "S")
        parsed = parse_input(vcf, "x.vcf", "S")
        self.assertEqual(parsed["qc"]["annotationOnly"], 2)
        self.assertEqual(len(parsed["qc"]["warnings"]), 1)

    def test_duplicate_variants_are_counted_as_skipped(self):
        maf = (
            "Hugo_Symbol\tChromosome\tStart_Position\tReference_Allele\tTumor_Seq_Allele2"
            "\tTumor_Sample_Barcode\n"
            "TP53\tchr17\t10\tC\tT\tS1\nTP53\t17\t10\tC\tT\tS1\n"
        ).encode()

        parsed = parse_input(maf, "sample.maf", "S1")

        self.assertEqual(len(parsed["variants"]), 1)
        self.assertEqual(parsed["qc"]["skippedRecords"], 1)

    def test_rejects_unknown_build_and_unsupported_format(self):
        with self.assertRaisesRegex(InputValidationError, "Unsupported genome build"):
            parse_input(b"#CHROM", "sample.vcf", "S1", "GRCh99")
        with self.assertRaisesRegex(InputValidationError, "Only .maf and .vcf"):
            parse_input(b"data", "sample.txt", "S1")
        with self.assertRaisesRegex(InputValidationError, "Copy-number input is not supported"):
            parse_input(b"data", "sample.maf", "S1", optional_copy_number=b"unversioned")


if __name__ == "__main__":
    unittest.main()
