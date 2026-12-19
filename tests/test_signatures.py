import os
import unittest
from pathlib import Path

import numpy as np

from engine.signatures import REFERENCE_FILENAME, _channel_for_variant, _load_reference, analyze, fit_counts


DATA_DIR = Path(os.environ.get("MED03_DATA_DIR", "."))


def variants_from_spectrum(channels, counts):
    variants = []
    for channel, count in zip(channels, counts):
        if count <= 0:
            continue
        context, change, suffix = channel[0], channel[2:5], channel[6]
        ref, alt = change.split(">")
        trinucleotide = f"{context}{ref}{suffix}"
        if ref in {"A", "G"}:
            trinucleotide = trinucleotide.translate(str.maketrans("ACGT", "TGCA"))[::-1]
        for _ in range(int(count)):
            variants.append({"context": trinucleotide, "ref": ref, "alt": alt})
    return variants


class SignatureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if (DATA_DIR / REFERENCE_FILENAME).is_file():
            cls.channels, cls.signatures, cls.matrix = _load_reference(DATA_DIR)
        else:
            cls.channels, cls.signatures, cls.matrix = [], [], np.empty((0, 0))

    def require_reference(self):
        if not (DATA_DIR / REFERENCE_FILENAME).is_file():
            self.skipTest("Set MED03_DATA_DIR to the local COSMIC reference directory")

    def test_sparse_context_roundtrip_for_both_solvers(self):
        import tempfile
        from eval.recovery_stress import fixture
        self.require_reference()
        counts = np.zeros(96, dtype=int)
        counts[[0, 32, 95]] = [5, 6, 7]
        with tempfile.TemporaryDirectory() as tmp:
            variants, _ = fixture(self.channels, counts, Path(tmp))
        for method in ("nnls", "em"):
            result = analyze(variants, dict(dataDir=DATA_DIR, genomeBuild="GRCh37",
                                            territory="exome", signatureSolver=method))
            self.assertEqual(result["status"], "partial")
            self.assertTrue(any("unstable" in x for x in result["limitations"]))
            self.assertEqual([row["count"] for row in result["sbs96"]], counts.tolist())
            self.assertAlmostEqual(sum(row["fraction"] for row in result["weights"]), 1.)

    def test_reference_has_validated_96_by_86_shape(self):
        self.require_reference()
        self.assertEqual(len(self.channels), 96)
        self.assertEqual(len(self.signatures), 86)
        self.assertEqual(self.matrix.shape, (96, 86))

    def test_channel_normalization_handles_reverse_complement(self):
        self.assertEqual(_channel_for_variant({"context": "ACA", "ref": "C", "alt": "T"}), "A[C>T]A")
        self.assertEqual(_channel_for_variant({"context": "TGT", "ref": "G", "alt": "A"}), "A[C>T]A")
        self.assertIsNone(_channel_for_variant({"context": "ACA", "ref": "A", "alt": "T"}))

    def test_fit_uses_only_validated_context_and_separates_reconstruction_metric(self):
        self.require_reference()
        signature_index = self.signatures.index("SBS3")
        rng = np.random.default_rng(20261219)
        observed = rng.multinomial(12000, self.matrix[:, signature_index])
        parsed_variants = variants_from_spectrum(self.channels, observed)
        parsed_variants.append({"context": None, "ref": "C", "alt": "T"})

        result = analyze(
            parsed_variants,
            {"genomeBuild": "GRCh37", "territory": "exome", "dataDir": str(DATA_DIR)},
        )

        self.assertEqual(result["status"], "partial")
        self.assertEqual(sum(row["count"] for row in result["sbs96"]), int(observed.sum()))
        self.assertGreater(result["reconstructionCosine"], 0.98)
        self.assertNotIn("trueWeightCosine", result)
        self.assertEqual(result["indels"]["status"], "unavailable")

    def test_labeled_count_vector_uses_the_same_refitter(self):
        self.require_reference()
        signature_index = self.signatures.index("SBS3")
        observed = np.rint(self.matrix[:, signature_index] * 12000).astype(int)

        result = fit_counts(
            dict(zip(self.channels, observed.tolist())),
            {
                "genomeBuild": "GRCh37",
                "territory": "exome",
                "dataDir": str(DATA_DIR),
                "modelSelectionPenalty": 4.0,
            },
        )

        self.assertIn(result["status"], {"computed", "partial"})
        self.assertEqual(sum(row["count"] for row in result["sbs96"]), int(observed.sum()))
        self.assertGreater(result["reconstructionCosine"], 0.99)
        self.assertNotIn("trueWeightCosine", result)

    def test_count_vector_rejects_negative_or_nonfinite_values(self):
        result = fit_counts(
            {"A[C>A]A": -1},
            {"genomeBuild": "GRCh37", "territory": "exome", "dataDir": str(DATA_DIR)},
        )
        self.assertEqual(result["status"], "unavailable")
        self.assertIn("finite and non-negative", result["limitations"][0])

    def test_signature_cap_is_reported_as_partial(self):
        self.require_reference()
        signature_index = self.signatures.index("SBS3")
        observed = np.rint(self.matrix[:, signature_index] * 1200).astype(int)
        result = analyze(
            variants_from_spectrum(self.channels, observed),
            {
                "genomeBuild": "GRCh37",
                "territory": "exome",
                "dataDir": str(DATA_DIR),
                "maxSignatures": 1,
            },
        )

        self.assertEqual(result["status"], "partial")
        self.assertTrue(any("configured 1-signature cap" in item for item in result["limitations"]))

    def test_build_and_territory_must_match_installed_reference(self):
        result = analyze([], {"genomeBuild": "GRCh38", "territory": "exome", "dataDir": str(DATA_DIR)})
        self.assertEqual(result["status"], "unavailable")
        self.assertIn("GRCh37", result["limitations"][0])

        result = analyze([], {"genomeBuild": "GRCh37", "territory": None, "dataDir": str(DATA_DIR)})
        self.assertEqual(result["status"], "unavailable")
        self.assertIn("exome-specific", result["limitations"][0])


if __name__ == "__main__":
    unittest.main()
