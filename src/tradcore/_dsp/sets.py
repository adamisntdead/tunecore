"""Combine overlapping windows into tune runs. Scores are not probabilities."""

from collections import Counter
from itertools import groupby

import numpy as np

from .gate import status
from .report import played


def segments(windows):
    last = len(windows)
    while last and (not windows[last - 1][3] or windows[last - 1][3][0][-1] < 0.50):
        last -= 1
    if last and len(windows) - last >= 3:
        windows = windows[:last]
    ids = sorted({r[0] for _, _, _, rows in windows for r in rows})
    if not ids:
        return
    idx = {v: i for i, v in enumerate(ids)}
    values = np.zeros(len(ids))
    links = []
    for _, _, _, rows in windows:
        best = values.argmax()
        switch = values[best] - 0.46
        links.append(np.where(values < switch, best, np.arange(len(ids))))
        values = np.maximum(values, switch)
        if rows:
            cutoff = max(0.56, rows[0][-1] - 0.14)
            for rank, r in enumerate(rows):
                values[idx[r[0]]] += max(0, r[-1] - cutoff) + (
                    0.035 if rank == 0 and r[-1] > 0.51 else 0
                )
    k = values.argmax()
    path = []
    for back in links[::-1]:
        path.append(ids[k])
        k = back[k]
    for tid, grp in groupby(zip(path[::-1], windows), key=lambda p: p[0]):
        part = [w for _, w in grp]
        votes = Counter()
        tops = 0
        name = ""
        evidence = []
        for _, _, _, rows in part:
            if not rows:
                continue
            tops += rows[0][0] == tid
            for r in rows:
                if r[0] == tid:
                    name = r[1]
                    votes[played(r[3], r[4])] += 1
                    evidence.append(r[-1])
        if not votes:
            continue
        label = (
            "review"
            if tops < 2 or np.median(evidence) < 0.58 or tops < 0.25 * len(part)
            else "supported"
        )
        accepted = sum(
            bool(w[3]) and w[3][0][0] == tid and status(w[3]) == "accept" for w in part
        )
        if accepted < 2:
            label = "review"
        if tops < 2 or (accepted == 0 and tops < max(3, len(part) * 0.5)):
            label = "unresolved"
            tid = ""
            name = ""
            votes = Counter({"?": 1})
        yield [
            part[0][0],
            part[0][1] + (2.5 if part[0][1] else 0),
            part[-1][1] + 7.5,
            tid,
            name,
            votes.most_common(1)[0][0],
            tops,
            len(part),
            label,
        ]
