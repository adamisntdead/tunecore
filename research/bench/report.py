"""Recompute the reported aggregates from row-level files, without audio."""

from pathlib import Path
import csv, statistics as st, json

R = Path(__file__).resolve().parents[1]


def read(f):
    with (R / f).open() as src:
        return list(csv.DictReader(src))


def total(r, k):
    return sum(int(x[k]) for x in r)


def metrics():
    v = read("results/external.csv")
    h = total(v, "matches")
    p = total(v, "predicted")
    n = total(v, "reference")
    out = dict(
        external=dict(
            files=len(v),
            notes=n,
            predicted=p,
            matches=h,
            micro=2 * h / (p + n),
            precision=h / p,
            recall=h / n,
            macro=st.mean(
                2 * int(x["matches"]) / (int(x["reference"]) + int(x["predicted"]))
                for x in v
            ),
            top1=total(v, "wins"),
            windows=total(v, "windows"),
            exact=sum(x["accepted"] == x["target"] for x in v),
            absent_calls=sum(bool(x["absent"]) for x in v),
        )
    )
    r = read("results/exercises.csv")
    out["exercises"] = dict(
        n=len(r),
        shift=total(r, "correct_shift"),
        aabb=sum(x["order"] == "AABB" for x in r),
        clean=sum(x["clean_rank"] == "1" for x in r),
        mixed=sum(x["mixed_rank"] == "1" for x in r),
        mixed_top3=sum(x["mixed_rank"] in ("1", "2", "3") for x in r),
    )
    r = read("results/replay.csv")
    out["development"] = dict(
        n=len(r),
        seconds=round(sum(float(x["seconds"]) for x in r), 2),
        **{
            k: total(r, k)
            for k in ("events", "windows", "accepts", "hypotheses", "candidates")
        },
    )
    r = read("results/case.csv")
    errors = [
        round(1000 * abs(float(x["prior_s"]) - float(x["estimated_s"]))) for x in r
    ]
    out["case"] = dict(
        median_ms=st.median(errors),
        max_ms=max(errors),
        order="".join(x["part"] for x in r),
    )
    for f in ("jig", "drift"):
        r = read(f"legacy/v7/{f}.csv")
        out[f] = dict(
            n=6 * len(r),
            **{k: total(r, k) for k in ("v6_hit", "v7_hit", "v6_extra", "v7_extra")},
        )
    r = read("legacy/v7/regress.csv")
    out["gestures"] = {
        k: [total(r, k), total(r, k + "_calls"), len(r)]
        for k in ("roll", "cut", "treble", "triplet")
    }
    r = read("legacy/v6/comparison6.csv")
    out["historical"] = {
        k: sum(x[k] == x["target"] for x in r)
        for k in ("matcher", "folkfriend", "tp_proxy")
    }
    for lvl in ["0", "6"]:
        r = [x for x in read("legacy/v6/pairs.csv") if x["level"] == lvl]
        for k in ("auto", "anchor"):
            delta = [float(x[k]) - float(x["input"]) for x in r]
            out[k + lvl] = dict(
                n=len(r), gain=round(st.mean(delta), 3), wins=sum(x > 0 for x in delta)
            )
    for f in ("fresh", "sensitivity", "family"):
        rows = read(f"legacy/v7/{f}.csv")
        for b in sorted({x["batch"] for x in rows}):
            r = [x for x in rows if x["batch"] == b]
            out[f + "_" + b] = dict(
                n=len(r), correct=total(r, "correct"), wrong=total(r, "wrong")
            )
    r = read("legacy/v7/reorder.csv")
    out["reordered"] = dict(
        n=len(r),
        orders=sum(x["planned"] == x["inferred"] for x in r),
        within=total(r, "within250ms"),
    )
    real = read("results/archive_real.csv")
    out["archive_real"] = dict(n=len(real), rank1=sum(x["rank"] == "1" for x in real))
    return out


if __name__ == "__main__":
    print(json.dumps(metrics(), indent=2))
