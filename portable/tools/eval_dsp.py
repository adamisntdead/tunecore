"""Portable ornament and foreground evaluation with known isolated sources."""
import argparse
import csv
import sys
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from bindings.python import Engine

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "research/legacy/v7"))
from simulate import sample

KINDS = ("roll","cut","treble","triplet")


def sisdr(y, x):
    projected = x * (y @ x) / (x @ x)
    return 10 * np.log10(np.sum(projected**2) / max(np.sum((y-projected)**2), 1e-12))


def trial(job):
    seed, lib = job
    lead, bg, _, labels, step = sample(seed, seed % 4)
    mixture = (lead+bg).astype("<f4")
    with Engine(lib) as e:
        doc = e.analyze(mixture.tobytes())
        result = [seed, seed % 4, round(step*200,2), round(np.median(doc["pulse_frames"]),2)]
        for kind in KINDS:
            gold = next(a for k,a,_ in labels if k == kind)
            calls = [a/200 for k,a,_,_ in doc["ornaments"] if k == kind]
            result += [int(any(abs(a-gold)<0.065 for a in calls)),len(calls)]
        if seed % 4:
            y = np.frombuffer(e.call("focus",mixture.tobytes()),"<f4")
            result.append(round(sisdr(y,lead)-sisdr(mixture,lead),3))
        else:
            result.append("")
        return result


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--lib")
    p.add_argument("--first",type=int,default=61000)
    p.add_argument("--count",type=int,default=80)
    args = p.parse_args()
    w = csv.writer(sys.stdout,lineterminator="\n")
    w.writerow(["seed","mix","step","estimate"] + [v for k in KINDS for v in (k,k+"_calls")] + ["gain_db"])
    with ProcessPoolExecutor(3) as pool:
        for row in pool.map(trial, [(i,args.lib) for i in range(args.first,args.first+args.count)]):
            w.writerow(row)
            sys.stdout.flush()
