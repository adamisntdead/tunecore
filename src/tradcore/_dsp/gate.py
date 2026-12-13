"""One-window acceptance model. Scores are heuristic and not probabilities."""

import csv
import json
from functools import lru_cache
from pathlib import Path

import numpy as np


@lru_cache(None)
def neighbours():
    links = {}
    for r in csv.DictReader(
        Path(__file__).with_name("candidates.csv").read_text().splitlines()
    ):
        for a, b in [("a", "b"), ("b", "a")]:
            links.setdefault(r[a], {})[r[b]] = r["kind"]
    return links


def vector(rows):
    if not rows:
        return np.zeros(5)
    scores = [r[-1] for r in rows]
    alt = [
        r[-1] for r in rows[1:] if neighbours().get(rows[0][2], {}).get(r[2]) != "near"
    ]
    a = scores[0]
    return np.array(
        [
            a,
            a - (scores[1] if len(scores) > 1 else a),
            a - max(alt, default=a),
            a - np.mean(scores[1:6] or [a]),
            a - np.mean(scores[-4:]),
        ]
    )


@lru_cache(None)
def model():
    return json.loads(Path(__file__).with_name("gate.json").read_bytes())


def evidence(rows):
    m = model()
    return float(vector(rows) @ m["weights"] + m["bias"]) if rows else -10.0


def status(rows):
    z = evidence(rows)
    return "accept" if z >= 1.1 else "review" if z >= -0.85 else "unknown"
