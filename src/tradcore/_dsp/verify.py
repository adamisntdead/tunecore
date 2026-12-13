"""Conservative decision layer. Thresholds are heuristic. Scores are not probabilities."""

import collections

import numpy as np


def verdict(g):
    reasons = []
    items = g["items"]
    counts = collections.Counter(r["part"] for r in items)
    credible = [r for r in items if r["quality"] >= 0.46]
    if g["status"] != "supported":
        reasons.append("weak retrieval")
    if g["coverage"] < 0.60:
        reasons.append("low aligned coverage")
    if len({r["part"] for r in credible}) < 2:
        reasons.append("fewer than two corroborating strains")
    if len(credible) < 3:
        reasons.append("fewer than three strong matches")
    if not items or np.median([r["quality"] for r in items]) < 0.50:
        reasons.append("low median alignment")
    if max(counts.values(), default=0) < 2:
        reasons.append("no repeat")
    if g["win_rate"] < 0.8:
        reasons.append("inconsistent clip winners")
    if g["gap"] < 0.12:
        reasons.append("narrow margin over competing ID")
    return ("accept" if not reasons else "review" if credible else "unknown"), reasons


def consensus(g):
    output = []
    for j, part in enumerate(g["parts"]):
        k = chr(65 + j)
        occurrences = [r for r in g["items"] if r["part"] == k and r["quality"] >= 0.46]
        positions = []
        for i, ref in enumerate(part):
            votes = [r["observed"][i] for r in occurrences if r["observed"][i]]
            counts = collections.Counter(m % 12 for m in votes)
            best = counts.most_common(1)
            pc, n = best[0] if best else (None, 0)
            verified = n >= max(3, len(occurrences) * 0.7)
            positions.append(
                dict(
                    reference=ref,
                    pitch_class=pc if verified else None,
                    support=n,
                    total=len(occurrences),
                    change=verified and pc != ref % 12,
                )
            )
        output.append(dict(part=k, positions=positions))
    return output
