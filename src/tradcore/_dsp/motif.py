"""Find nonoverlapping recurring phrases from audio alone in approximate quaver time."""

import numpy as np


def motifs(p, clock):
    q = np.cumsum(1 / clock)
    if q[-1] < 62:
        return []
    # 32 pulses per window, sampled at quarter-pulse intervals. Local phase tolerance.
    ticks = np.arange(0.125, q[-1], 0.25)
    ix = np.searchsorted(q, ticks)
    pc = p[ix]
    starts = np.arange(0, len(ix) - 129, 2)
    if not len(starts):
        return []
    cand = []
    for i in starts[::8]:
        v = pc[i : i + 128]
        if (
            (v > 0).mean() < 0.91
            or len(np.unique(v % 12)) < 5
            or np.count_nonzero(np.diff(v)) < 15
        ):
            continue
        si = starts[(starts >= i + 132) & (starts <= i + 4800)]
        if not len(si):
            break
        a = pc[si[:, None] + np.arange(128)]
        score = (
            ((a % 12 == v % 12) & (a > 0) & (v > 0)) * 0.76
            + 0.24 * ((a == v) & (a > 0))
        ).mean(1)
        for j in np.argsort(-score)[:4]:
            if score[j] < 0.46:
                break
            k = si[j]
            cand.append([float(score[j]), int(i), int(k)])
    out = []
    used = []
    for score, i, k in sorted(cand, reverse=True):
        if any(min(abs(i - m), abs(k - m)) < 100 for m in used):
            continue
        out.append([round(score, 3), *[int(ix[t]) for t in (i, i + 128, k, k + 128)]])
        used.extend([i, k])
        if len(out) == 5:
            break
    return out
