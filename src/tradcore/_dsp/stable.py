import numpy as np

from .pulse import classify, old


def detect(p, u, clock):
    # Use the long observation when the independent local clock stays in agreement.
    stable = np.percentile(clock, 90) / np.percentile(clock, 10) < 1.12
    if stable:
        original = old(p, u)
        return [
            r
            for r in original
            if r[0] != "triplet" or 1.57 <= (r[2] - r[1]) / clock[r[1]] <= 2.4
        ]
    return classify(p, u, clock)
