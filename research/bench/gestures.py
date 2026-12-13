"""Re-run historical synthetic protocols with the installed DSP functions."""

import sys, csv
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
from tradcore._dsp import listen, stable, pulse

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "legacy/v7"))
import challenge, drift, stress


def run(job):
    task, i = job
    for m in (challenge, drift, stress):
        m.analyze = listen.analyze
        m.detect = stable.detect
        m.local = pulse.local
        m.old = pulse.old
    return {"jig": challenge.trial, "drift": drift.drift, "regress": stress.test}[task](
        i
    )


if __name__ == "__main__":
    with ProcessPoolExecutor(3) as pool:
        for name in ["jig", "drift", "regress"]:
            with open(
                Path(__file__).resolve().parents[1] / "legacy/v7" / (name + ".csv")
            ) as f:
                rows = list(csv.reader(f))[1:]
            pred = list(pool.map(run, [(name, int(r[0])) for r in rows]))
            start = {"jig": 3, "regress": 8, "drift": 1}[name]
            failed = [
                r[0]
                for r, p in zip(rows, pred)
                if r[start:] != list(map(str, p[start:]))
            ]
            print(name, len(rows), "changed count rows", failed, flush=True)
            if failed:
                raise SystemExit(1)
