import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

from eval.recovery_cohort import (
    _fit_logistic,
    _icdo_histology,
    _load_gene_symbol_map,
    _label_samples,
    _mutation_gene_symbol,
    _reference_check_passes,
    _predict,
    _select_pathways,
    _sigmoid_auc,
    _stratified_group_split,
)


class RecoveryCohortTests(unittest.TestCase):
    def test_histology_labels_require_sample_and_patient_agreement(self):
        samples = [
            {"sampleId": "TCGA-AA-0001-01", "patientId": "TCGA-AA-0001"},
            {"sampleId": "TCGA-AA-0002-01", "patientId": "TCGA-AA-0002"},
            {"sampleId": "TCGA-AA-0003-01", "patientId": "TCGA-AA-0003"},
            {"sampleId": "TCGA-AA-0004-01", "patientId": "TCGA-AA-0004"},
        ]
        sample_clinical = [
            {"sampleId": "TCGA-AA-0001-01", "clinicalAttributeId": "CANCER_TYPE_DETAILED", "value": "Breast Invasive Ductal Carcinoma"},
            {"sampleId": "TCGA-AA-0002-01", "clinicalAttributeId": "CANCER_TYPE_DETAILED", "value": "Breast Invasive Lobular Carcinoma"},
            {"sampleId": "TCGA-AA-0003-01", "clinicalAttributeId": "CANCER_TYPE_DETAILED", "value": "Breast Invasive Ductal Carcinoma"},
            {"sampleId": "TCGA-AA-0004-01", "clinicalAttributeId": "CANCER_TYPE_DETAILED", "value": "Other Breast Cancer"},
        ]
        patient_clinical = [
            {"patientId": "TCGA-AA-0001", "clinicalAttributeId": "ICD_O_3_HISTOLOGY", "value": "8500/3"},
            {"patientId": "TCGA-AA-0002", "clinicalAttributeId": "ICD_O_3_HISTOLOGY", "value": "8520/3"},
            {"patientId": "TCGA-AA-0003", "clinicalAttributeId": "ICD_O_3_HISTOLOGY", "value": "8520/3"},
            {"patientId": "TCGA-AA-0004", "clinicalAttributeId": "ICD_O_3_HISTOLOGY", "value": "8500/3"},
        ]

        labels, summary = _label_samples(
            [row["sampleId"] for row in samples],
            samples,
            sample_clinical,
            patient_clinical,
        )

        self.assertEqual(labels, {
            "TCGA-AA-0001-01": "ductal",
            "TCGA-AA-0002-01": "lobular",
        })
        self.assertEqual(summary["concordantLabelSamples"], 2)
        self.assertEqual(summary["exclusions"]["sample_patient_histology_disagreement"], 1)
        self.assertEqual(summary["exclusions"]["non_target_or_missing_sample_histology"], 1)

    def test_split_is_deterministic_stratified_and_patient_disjoint(self):
        sample_ids = [f"sample-{index:02d}" for index in range(40)]
        labels = {sample_id: ("ductal" if index < 20 else "lobular") for index, sample_id in enumerate(sample_ids)}
        patients = {sample_id: f"patient-{index:02d}" for index, sample_id in enumerate(sample_ids)}

        first = _stratified_group_split(sample_ids, patients, labels, seed=20261219)
        second = _stratified_group_split(sample_ids, patients, labels, seed=20261219)

        self.assertEqual(first, second)
        self.assertEqual({name: len(values) for name, values in first.items()}, {
            "train": 24,
            "development": 8,
            "heldout": 8,
        })
        self.assertFalse(set(first["train"]) & set(first["development"]))
        self.assertFalse(set(first["train"]) & set(first["heldout"]))
        self.assertFalse(set(first["development"]) & set(first["heldout"]))

    def test_pathway_feature_selection_uses_training_samples_only(self):
        scores = {
            "train-a": {"R-HSA-1": 0.9, "R-HSA-2": 0.2},
            "train-b": {"R-HSA-1": 0.8},
            "heldout": {"R-HSA-999": 1.0},
        }

        selected = _select_pathways(["train-a", "train-b"], scores, limit=1)

        self.assertEqual(selected, ["R-HSA-1"])

    def test_binary_logistic_and_auc(self):
        features = np.asarray([[-3.0], [-2.0], [-1.0], [1.0], [2.0], [3.0]])
        labels = np.asarray([0, 0, 0, 1, 1, 1])
        weights, intercept = _fit_logistic(features, labels, c_value=1.0)

        auc = _sigmoid_auc(labels, _predict(features, weights, intercept))

        self.assertEqual(auc, 1.0)

    def test_only_exact_icdo_codes_define_target_classes(self):
        self.assertEqual(_icdo_histology("8500/3"), "ductal")
        self.assertEqual(_icdo_histology("8520/3"), "lobular")
        self.assertIsNone(_icdo_histology("8522/3"))

    def test_entrez_gene_ids_map_through_human_ncbi_gene_info(self):
        header = "#tax_id\tGeneID\tSymbol\n"
        with TemporaryDirectory() as temporary_directory:
            mapping_path = Path(temporary_directory) / "Homo_sapiens_gene_info_taxid9606.tsv"
            mapping_path.write_text(
                header + "9606\t7157\tTP53\n10090\t7157\tOTHER\n9606\t672\tKRAS\n",
                encoding="utf-8",
            )
            symbols = _load_gene_symbol_map(Path(temporary_directory))

        self.assertEqual(symbols, {"7157": "TP53", "672": "KRAS"})
        self.assertEqual(_mutation_gene_symbol({"entrezGeneId": 7157}, symbols), "TP53")
        self.assertIsNone(_mutation_gene_symbol({"entrezGeneId": "unknown"}, symbols))

    def test_reference_required_rows_must_have_a_concordant_ref_check(self):
        concordant = {"sampleId": "sample-1"}
        unavailable = {"sampleId": "sample-2"}
        flags = {id(concordant): True, id(unavailable): None}

        self.assertTrue(_reference_check_passes(concordant, flags, True))
        self.assertFalse(_reference_check_passes(unavailable, flags, True))
        self.assertTrue(_reference_check_passes(unavailable, flags, False))


if __name__ == "__main__":
    unittest.main()
