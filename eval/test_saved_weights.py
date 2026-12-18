import io
import unittest
from saved_weights import compare


class SavedWeights(unittest.TestCase):
    def check(self, predicted):
        return compare(io.StringIO("id,a,b\nx,1,0\ny,0,2\n"), io.StringIO(predicted))

    def test_align_both_axes_and_ignore_scale(self):
        result = self.check("id,b,a\ny,4,0\nx,0,3\n")
        self.assertEqual(result["at_least_0_90"], 2)
        self.assertEqual(result["minimum"], 1)

    def test_reject_invalid_tables(self):
        for table in ("id,a,a\nx,1,1\ny,1,1", "id,a,b\nx,1,0",
                      "id,a,b\nx,1,0\nx,1,1", "id,a,c\nx,1,1\ny,1,1",
                      *("id,a,b\nx,1,0\ny," + v for v in
                        ("0,0", "nan,1", "-1,1", "inf,1", "1"))):
            with self.subTest(table=table), self.assertRaises(ValueError):
                self.check(table)
