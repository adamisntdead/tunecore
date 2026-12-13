"""Re-score the SDK against the existing fixed 15-piece list; no re-labelling."""

import csv
import json
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from tradcore import analyze_file


def run(job):
    filename, tid, name, audio, labels, index, negative = job
    d = analyze_file(audio / filename, index)
    n = analyze_file(audio / filename, negative)
    ref = np.loadtxt(labels / (name + ".csv"), delimiter=",")
    events = d["events"]
    left = set(range(len(events)))
    for a, dur, m in ref:
        candidates = [
            (abs(events[i][0] - round(a * 200)), i)
            for i in left
            if events[i][2] == m and abs(events[i][0] - round(a * 200)) <= 10
        ]
        if candidates:
            left.remove(min(candidates)[1])
    windows = d["windows"][::2]
    wins = sum(bool(w["picks"]) and w["picks"][0]["tid"] == tid for w in windows)
    ids = lambda x: " ".join(h["tid"] for h in x["accepted"])
    return [
        name,
        tid,
        len(ref),
        len(events),
        len(events) - len(left),
        len(windows),
        wins,
        ids(d),
        ids(n),
    ]


def main():
    audio, labels, index = map(Path, sys.argv[1:])
    legacy = Path(__file__).resolve().parents[1] / "legacy/v7"
    current = {
        r["target"]: r["file"]
        for r in csv.DictReader((legacy / "external_ids.csv").read_text().splitlines())
    }
    refs = [
        r
        for r in csv.DictReader((legacy / "audit7.csv").read_text().splitlines())
        if r["batch"] == "external"
    ]
    assert len(refs) == len(current) == 15
    with tempfile.TemporaryDirectory() as tmp:
        negative = Path(tmp) / "negative.json"
        data = json.loads(index.read_bytes())
        data["settings"] = {
            s: v for s, v in data["settings"].items() if v["tune_id"] not in current
        }
        negative.write_text(json.dumps(data))
        del data
        jobs = [
            (
                r["file"],
                r["target"],
                current[r["target"]],
                audio,
                labels,
                index,
                negative,
            )
            for r in refs
        ]
        w = csv.writer(sys.stdout)
        w.writerow(
            "name target reference predicted matches windows wins accepted absent".split()
        )
        with ProcessPoolExecutor(3) as pool:
            for row in pool.map(run, jobs):
                w.writerow(row)
                sys.stdout.flush()


if __name__ == "__main__":
    main()
