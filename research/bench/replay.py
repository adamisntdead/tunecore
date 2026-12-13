"""Re-run the private development collection. Inputs are never copied."""

import concurrent.futures as cf
import json
import sys
import time
from pathlib import Path

import tradcore


def run(job):
    idx, path, index, out = job
    t = time.monotonic()
    d = tradcore.analyze_file(path, index)
    elapsed = time.monotonic() - t
    (out / f"{idx:02}.json").write_text(json.dumps(d, allow_nan=False))
    return [
        idx,
        round(d["duration_s"], 2),
        round(elapsed, 2),
        len(d["windows"]),
        len(d["events"]),
        len(d["ornaments"]),
        len(d["hypotheses"]),
        len(d["accepted"]),
        d["status"],
    ]


if __name__ == "__main__":
    import csv

    index, out, *roots = map(Path, sys.argv[1:])
    out.mkdir(exist_ok=True)
    jobs = [
        (i, f, index, out)
        for i, f in enumerate(sorted(f for p in roots for f in p.glob("*.m4a")), 1)
    ]
    with cf.ProcessPoolExecutor(4) as pool:
        w = csv.writer(sys.stdout)
        w.writerow(
            "id seconds elapsed_s windows events candidates hypotheses accepts status".split()
        )
        for row in pool.map(run, jobs):
            w.writerow(row)
            sys.stdout.flush()
