"""Controlled regression, run from root with python -m research.bench.exercises."""

import csv
import json
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from examples.fixture import catalogue, render
from tradcore import Archive, analyze_pcm


def build(job):
    i, index = job
    shift = i % 12 - 5
    d = analyze_pcm(render(i, shift), index)
    queries = [analyze_pcm(render(i, 0, True, b)) for b in (False, True)]
    return i, shift, d, queries


def run():
    with tempfile.TemporaryDirectory() as tmp:
        index = Path(tmp) / "index.json"
        index.write_text(json.dumps(catalogue()))
        lib = Archive(Path(tmp) / "db")
        w = csv.writer(sys.stdout)
        w.writerow(
            "exercise shift top1 windows correct_id correct_shift wrong_id order clean_rank clean_shift mixed_rank mixed_shift".split()
        )
        with ProcessPoolExecutor(3) as pool:
            cases = list(pool.map(build, [(i, index) for i in range(24)]))
        for i, k, d, _ in cases:
            lib.put(str(i), d)
        for i, k, d, qs in cases:
            hits = d["accepted"]
            order = "".join(r["part"] for g in d["hypotheses"] for r in g["items"])
            row = [
                i,
                k,
                sum(
                    bool(r["picks"]) and r["picks"][0]["tid"] == str(i)
                    for r in d["windows"]
                ),
                len(d["windows"]),
                int(any(h["tid"] == str(i) for h in hits)),
                int(any(h["tid"] == str(i) and h["shift"] == k for h in hits)),
                int(any(h["tid"] != str(i) for h in hits)),
                order,
            ]
            for q in qs:
                try:
                    hits = lib.search(q, limit=24)
                except ValueError:
                    hits = []
                r = next(
                    (
                        (j + 1, h["shift"])
                        for j, h in enumerate(hits)
                        if h["recording_id"] == str(i)
                    ),
                    ("", ""),
                )
                row.extend(r)
            w.writerow(row)


if __name__ == "__main__":
    run()
