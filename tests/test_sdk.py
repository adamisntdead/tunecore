import json
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np
from jsonschema import Draft202012Validator
from scipy.io.wavfile import write

from examples.fixture import catalogue, render
from tradcore import (
    Archive,
    analyze_file,
    analyze_pcm,
    export_abc,
    export_midi,
    separate_pcm,
    takes,
)
from tradcore.engine import timeline

schema = Draft202012Validator(json.loads(Path("docs/analysis.schema.json").read_text()))


class SDK(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.folder = Path(cls.tmp.name)
        cls.index = cls.folder / "db.json"
        cls.index.write_text(json.dumps(catalogue()))
        cls.x = np.r_[render(2, 3), render(11, -4)]
        cls.f = cls.folder / "set.wav"
        write(cls.f, 12000, cls.x)
        cls.doc = analyze_file(cls.f, cls.index)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_contract(self):
        for d in [
            self.doc,
            analyze_pcm(np.zeros(12000)),
            analyze_pcm(self.x[:90000], self.index),
        ]:
            schema.validate(json.loads(json.dumps(d, allow_nan=False)))
            self.assertEqual(d["timeline"][0]["start_s"], 0)
            self.assertEqual(d["timeline"][-1]["end_s"], d["duration_s"])
            for a, b in zip(d["timeline"], d["timeline"][1:]):
                self.assertEqual(a["end_s"], b["start_s"])

    def test_set(self):
        self.assertEqual(
            [(g["tid"], g["shift"]) for g in self.doc["accepted"]],
            [("2", 3), ("11", -4)],
        )
        self.assertLess(
            abs(self.doc["accepted"][1]["start_s"] - len(render(2, 3)) / 12000), 0.3
        )
        self.assertEqual(len(takes(self.doc, 0, "A", 3)), 2)

    def test_short(self):
        d = analyze_pcm(self.x[:120000], self.index)
        self.assertTrue(d["windows"][0]["picks"])
        self.assertFalse(d["accepted"])

    def test_independence(self):
        d = analyze_pcm(self.x)
        self.assertEqual(d["events"], self.doc["events"])
        self.assertFalse(d["accepted"])

    def test_separation(self):
        for anchor in (None, self.x[24000:48000]):
            x = self.x[:12007]
            y, r = separate_pcm(x, anchor)
            self.assertEqual(y.shape, x.shape)
            np.testing.assert_allclose(y + r, x, atol=1e-6)

    def test_export(self):
        self.assertTrue(export_midi(self.doc).startswith(b"MThd"))
        self.assertIn("L:1/8", export_abc(self.doc))

    def test_archive(self):
        db = Archive(self.folder / "archive.db")
        db.put("first", self.doc)
        q = analyze_pcm(render(2, 1, True))
        self.assertEqual(db.search(q)[0]["shift"], 2)
        db.delete("first")
        self.assertEqual(db.search(q), [])
        with self.assertRaises(ValueError):
            db.search({"events": []})

    def test_conflict(self):
        spans = timeline(
            dict(
                duration_s=12,
                accepted=[
                    dict(start_s=0, end_s=6, hypothesis=0),
                    dict(start_s=5, end_s=10, hypothesis=1),
                ],
            )
        )
        self.assertEqual(
            [x["state"] for x in spans],
            ["matched", "conflict", "matched", "unassigned"],
        )

    def test_cli_no_overwrite(self):
        result = subprocess.run(
            ["tradcore", "analyze", str(self.f), "-o", str(self.f)], capture_output=True
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertTrue(self.f.read_bytes().startswith(b"RIFF"))

    def test_quick(self):
        from tradcore import query_pcm

        q = query_pcm(self.x[:120000], self.index)
        self.assertEqual(q["status"], "provisional")
        self.assertEqual(q["picks"], self.doc["windows"][0]["picks"])
        self.assertFalse(query_pcm(np.zeros(120000), self.index)["picks"])
        with self.assertRaises(ValueError):
            query_pcm(self.x, self.index)

    def test_long_runs(self):
        from tradcore.engine import _groups

        def row(t, k):
            return [
                "",
                t,
                0,
                [(k, k, k, "Cmajor", 0, 1.3), ("x", "x", "x", "Cmajor", 0, 0.42)],
            ]

        rows = [row(i * 5, "a" if i < 50 else "b") for i in range(68)]
        self.assertEqual([g["tid"] for g in _groups(rows)], ["a", "b"])
        chunks = _groups([row(i * 5, "a") for i in range(130)])
        self.assertEqual(len(chunks), 3)
        self.assertLessEqual(max(g["end"] - g["start"] for g in chunks), 300)
