import csv
import tempfile
import unittest
from pathlib import Path

from engine.pathways import GENE_INFO_FILENAME, REACTOME_FILENAME, analyze


def gene_info_row(gene_id, symbol, synonyms="-"):
    return [
        "9606",
        str(gene_id),
        symbol,
        "-",
        "-",
        synonyms,
        "-",
        "-",
        "-",
        "protein-coding",
        symbol,
        symbol,
        "Approved",
        "-",
        "20261219",
        "-",
    ]


class PathwayTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.temp.name)
        with (self.data_dir / GENE_INFO_FILENAME).open("w", encoding="utf-8", newline="") as file:
            writer = csv.writer(file, delimiter="\t")
            writer.writerow(
                [
                    "#tax_id",
                    "GeneID",
                    "Symbol",
                    "LocusTag",
                    "Synonyms",
                    "dbXrefs",
                    "chromosome",
                    "map_location",
                    "description",
                    "type_of_gene",
                    "Symbol_from_nomenclature_authority",
                    "Full_name_from_nomenclature_authority",
                    "Nomenclature_status",
                    "Other_designations",
                    "Modification_date",
                    "Feature_type",
                ]
            )
            writer.writerows(
                [
                    gene_info_row(1, "TP53", "P53"),
                    gene_info_row(2, "BRCA1"),
                    gene_info_row(3, "ATM"),
                ]
            )
        with (self.data_dir / REACTOME_FILENAME).open("w", encoding="utf-8", newline="") as file:
            writer = csv.writer(file, delimiter="\t")
            writer.writerows(
                [
                    ["1", "R-HSA-1", "https://reactome.org/PathwayBrowser/#/R-HSA-1", "DNA repair", "TAS", "Homo sapiens"],
                    ["2", "R-HSA-1", "https://reactome.org/PathwayBrowser/#/R-HSA-1", "DNA repair", "TAS", "Homo sapiens"],
                    ["3", "R-HSA-1", "https://reactome.org/PathwayBrowser/#/R-HSA-1", "DNA repair", "TAS", "Homo sapiens"],
                    ["1", "R-HSA-2", "https://reactome.org/PathwayBrowser/#/R-HSA-2", "Checkpoint", "TAS", "Homo sapiens"],
                    ["2", "R-HSA-2", "https://reactome.org/PathwayBrowser/#/R-HSA-2", "Checkpoint", "TAS", "Homo sapiens"],
                    ["1", "R-MMU-1", "https://reactome.org/PathwayBrowser/#/R-MMU-1", "Mouse only", "TAS", "Mus musculus"],
                ]
            )

    def tearDown(self):
        self.temp.cleanup()

    def test_builds_human_only_gene_pathway_graph_and_propagates(self):
        result = analyze([{"gene": "P53"}, {"gene": "BRCA1"}], {"dataDir": str(self.data_dir)})

        self.assertEqual(result["status"], "computed")
        self.assertEqual(result["method"], "two-hop degree-normalized Reactome gene-pathway membership propagation")
        self.assertEqual({item["id"] for item in result["items"]}, {"R-HSA-1", "R-HSA-2"})
        repair = next(item for item in result["items"] if item["id"] == "R-HSA-1")
        self.assertIn("TP53", repair["directGenes"])
        self.assertIn("ATM", repair["networkGenes"])
        self.assertTrue(all(edge["sourceVersion"] == result["sourceVersion"] for edge in result["edges"]))

    def test_unmapped_input_is_partial_and_never_reported_as_computed_absence(self):
        result = analyze([{"gene": "NOT_A_GENE"}], {"dataDir": str(self.data_dir)})

        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["items"], [])
        self.assertIn("No input gene symbols", result["limitations"][0])

    def test_missing_local_references_are_explicitly_unavailable(self):
        result = analyze([{"gene": "TP53"}], {"dataDir": str(self.data_dir / "missing")})

        self.assertEqual(result["status"], "unavailable")
        self.assertIn("missing", result["limitations"][0])


if __name__ == "__main__":
    unittest.main()
