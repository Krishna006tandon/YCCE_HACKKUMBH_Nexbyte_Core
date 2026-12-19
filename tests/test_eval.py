import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

from eval.recovery_signatures import _evaluate


class EvaluationTests(unittest.TestCase):
    def test_unseen_challenge_has_distinct_seeds_and_components(self):
        from eval.recovery_signatures import SIGNATURE_GROUPS, DEV_SEED, EVAL_SEED
        from eval.recovery_stress import GROUPS, UNSEEN, DEV, FINAL, UNSEEN_SEED
        used = set().union(*GROUPS, *SIGNATURE_GROUPS)
        self.assertTrue(used.isdisjoint(set().union(*UNSEEN)))
        self.assertEqual(len({DEV_SEED, EVAL_SEED, DEV, FINAL, UNSEEN_SEED}), 5)

    def test_partial_fits_contribute_metrics_and_remain_visible(self):
        sample = {
            "sampleId": "eval-partial",
            "parsed": {"variants": []},
            "truth": np.array([1.0, 0.0]),
            "observedCount": 5,
            "split": "eval",
            "inputSha256": "fixture",
        }
        fit = {
            "status": "partial",
            "weights": [{"signature": "SBS1", "fraction": 1.0}],
            "reconstructionCosine": 0.95,
            "limitations": ["Configured signature cap reached"],
        }

        with patch("eval.recovery_signatures.analyze", return_value=fit):
            summary, samples = _evaluate([sample], ["SBS1", "SBS2"], Path("."), 1.0)

        self.assertEqual(summary["knownWeightCosine"]["count"], 1)
        self.assertEqual(summary["fitStatusCounts"], {"computed": 0, "partial": 1})
        self.assertEqual(summary["partialLimitations"], {"Configured signature cap reached": 1})
        self.assertEqual(samples[0]["status"], "partial")


if __name__ == "__main__":
    unittest.main()
