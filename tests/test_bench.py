import unittest
from research.bench.blind import grade


class Benchmark(unittest.TestCase):
    def test_denominators(self):
        g = {"x": dict(session="a", target="7"), "y": dict(session="b", target="")}
        p = {"x": dict(pick="7", accepted=""), "y": dict(pick="5", accepted="5")}
        r = grade(g, p)
        self.assertEqual(
            (r["top1"], r["coverage"], r["precision"], r["recall"], r["false_accept"]),
            (1, 0.5, 0, 0, 1),
        )
        del p["y"]
        with self.assertRaises(ValueError):
            grade(g, p)
