import unittest

from engine.forecast import analyze


class ForecastTests(unittest.TestCase):
    def setUp(self):
        self.clones = {
            "status": "partial",
            "nodes": [
                {"id": "clone-1", "prevalence": 0.6},
                {"id": "clone-2", "prevalence": 0.2},
            ],
        }

    def test_user_factors_produce_deterministic_normalized_scenarios(self):
        config = {"selectionFactors": {"clone-2": 1.5}}
        first = analyze(self.clones, {}, config)
        second = analyze(self.clones, {}, config)

        self.assertEqual(first, second)
        self.assertEqual(first["status"], "partial")
        scenario = first["scenarios"][0]
        self.assertEqual(scenario["units"], "relative_fraction")
        for index in range(len(scenario["timepoints"])):
            self.assertAlmostEqual(sum(row["values"][index] for row in scenario["series"]), 1.0)
        self.assertGreater(
            scenario["series"][1]["values"][-1],
            scenario["series"][1]["values"][0],
        )
        self.assertTrue(any("not a clinical prediction" in item for item in scenario["assumptions"]))

    def test_scenario_abstains_without_explicit_selection_factors(self):
        result = analyze(self.clones, {}, {})
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["scenarios"], [])

    def test_invalid_factors_and_unavailable_clones_are_not_simulated(self):
        for factors in ({"clone-9": 2}, {"clone-2": 0}, {"clone-2": float("nan")}):
            with self.subTest(factors=factors):
                result = analyze(self.clones, {}, {"selectionFactors": factors})
                self.assertEqual(result["status"], "unavailable")
        result = analyze({"status": "unavailable", "nodes": []}, {}, {"selectionFactors": {"clone-1": 2}})
        self.assertEqual(result["status"], "unavailable")


if __name__ == "__main__":
    unittest.main()
