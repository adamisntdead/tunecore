import json
import unittest

import numpy as np

from tradcore._dsp.repeat import align
from tradcore._dsp.verify import consensus, verdict
from tradcore.engine import analyze_pcm, sr


class Robustness(unittest.TestCase):
    def test_invalid(self):
        for x in [
            np.zeros(300),
            np.zeros((2, 27000)),
            np.full(sr, np.nan),
            np.full(sr, np.inf),
        ]:
            with self.assertRaises(ValueError):
                analyze_pcm(x)

    def test_silence(self):
        d = analyze_pcm(np.zeros(sr * 15))
        self.assertEqual(d["status"], "unknown")
        self.assertFalse(d["events"])

    def test_tone(self):
        d = analyze_pcm(np.sin(np.arange(sr * 4) * 440 * 2 * np.pi / sr))
        self.assertFalse(d["accepted"])
        self.assertFalse(d["phrases"])

    def test_noise(self):
        for seed in range(3):
            x = np.random.default_rng(seed).normal(size=sr * 14)
            d = analyze_pcm(x)
            json.dumps(d, allow_nan=False)
            self.assertFalse(d["phrases"])

    def test_zero_evidence(self):
        self.assertEqual(align(np.zeros(2800, int), [np.arange(48) + 48], 0), [])

    def test_missing_and_reorder(self):
        rng = np.random.default_rng(42)
        parts = [rng.integers(60, 79, 48) for _ in range(3)]
        for k in range(-5, 7):
            p = np.concatenate(
                [
                    np.repeat(parts[i] + k, rate)
                    for i, rate in [(2, 42), (0, 28), (2, 36)]
                ]
            )
            r = align(p, parts, k)
            self.assertEqual("".join(i["part"] for i in r), "CAC")
            for row in r:
                self.assertTrue(np.all(np.diff(row["edges"]) > 0))

    def test_no_evidence_no_change(self):
        g = dict(
            parts=[[62, 69]], items=[dict(part="A", observed=[0, 68], quality=0.7)] * 2
        )
        self.assertTrue(
            all(x["pitch_class"] is None for x in consensus(g)[0]["positions"])
        )

    def test_disagree(self):
        g = dict(
            parts=[[62, 69]],
            items=[
                dict(part="A", observed=[m, 68], quality=0.7) for m in [62, 62, 64, 64]
            ],
        )
        a, b = consensus(g)[0]["positions"]
        self.assertIsNone(a["pitch_class"])
        self.assertTrue(b["change"])

    def test_ambiguity(self):
        g = dict(
            status="supported",
            coverage=0.95,
            win_rate=0.9,
            gap=0.02,
            items=[dict(part=k, quality=0.74) for k in "AABB"],
        )
        self.assertEqual(verdict(g)[0], "review")


if __name__ == "__main__":
    unittest.main()
