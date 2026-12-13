"""Score frozen decisions for independent sessions. One row per fixed query.
Gold columns: session,clip,target (empty target = out of catalogue).
System columns: clip,pick,accepted (blank accepted = abstain).
"""

import csv, json, sys, hashlib, random
from pathlib import Path
from collections import defaultdict


def rows(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        out = {}
        for r in csv.DictReader(f):
            if not r["clip"] or r["clip"] in out:
                raise ValueError("Missing or duplicate clip")
            out[r["clip"]] = r
        return out


def grade(gold, pred):
    if not gold or set(gold) != set(pred):
        raise ValueError("Require exactly one prediction per clip")
    by = defaultdict(list)
    for k, g in gold.items():
        if not g["session"]:
            raise ValueError("Missing session")
        t = g["target"]
        p = pred[k]
        by[g["session"]].append((t, p["pick"], p["accepted"]))

    def stat(r):
        total = len(r)
        pos = sum(bool(t) for t, _, _ in r)
        neg = total - pos
        calls = sum(bool(a) for _, _, a in r)
        good = sum(bool(a) and t == a for t, _, a in r)
        return dict(
            top1=sum(t == p and bool(t) for t, p, _ in r) / pos if pos else None,
            coverage=calls / total,
            precision=good / calls if calls else None,
            recall=good / pos if pos else None,
            false_accept=sum(not t and bool(a) for t, _, a in r) / neg if neg else None,
        )

    allrows = list(by.values())
    result = stat(sum(allrows, []))
    rng = random.Random(137)
    if len(allrows) > 1:
        draws = [
            stat(sum(rng.choices(allrows, k=len(allrows)), [])) for _ in range(2000)
        ]
        for k in list(result):
            v = sorted(r[k] for r in draws if r[k] is not None)
            result[k + "_interval"] = (
                [v[int(len(v) * p)] for p in (0.025, 0.975)] if v else None
            )
    return dict(sessions=len(by), clips=len(gold), **result)


if __name__ == "__main__":
    gold = rows(sys.argv[1])
    for f in sys.argv[2:]:
        print(
            json.dumps(
                dict(
                    system=f,
                    sha256=hashlib.sha256(Path(f).read_bytes()).hexdigest(),
                    **grade(gold, rows(f)),
                )
            )
        )
