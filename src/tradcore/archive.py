"""Small private melody archive, independent of title and catalogue."""

import json
import sqlite3
from contextlib import closing
from pathlib import Path

import numpy as np


def _sequence(doc):
    # Collapse repeated articulations and strip very short interruptions.
    out = []
    for a, b, m in doc["events"]:
        if b - a < 10:
            continue
        if out and m % 12 == out[-1][2] and a - out[-1][1] < 40:
            out[-1][1] = b
        else:
            out.append([a, b, m % 12])
    return np.asarray(out, dtype=int).reshape(-1, 3)


def _match(q, ref):
    # Semi-global edit alignment with a free prefix and suffix in ref.
    # Run all twelve transpositions in parallel. Prefix maxima implement insertions.
    n = len(ref)
    if n < 6:
        return None
    cols = np.arange(n + 1)
    prev = np.zeros((12, n + 1))
    grid = (ref[:, 2][None, :] - np.arange(12)[:, None]) % 12
    origins = np.broadcast_to(cols, (12, n + 1)).copy()
    for i, pc in enumerate(q[:, 2]):
        diag = prev[:, :-1] + np.where(grid == pc, 1.0, -0.8)
        skip = prev[:, 1:] - 0.65
        row = np.empty_like(prev)
        row[:, 0] = -(i + 1) * 0.65
        row[:, 1:] = np.maximum(diag, skip)
        start = np.zeros_like(origins)
        start[:, 1:] = np.where(diag >= skip, origins[:, :-1], origins[:, 1:])
        v = row + 0.65 * cols
        best = np.maximum.accumulate(v, axis=1)
        idx = np.maximum.accumulate(np.where(v == best, cols, 0), axis=1)
        origins = np.take_along_axis(start, idx, axis=1)
        prev = best - 0.65 * cols
    k, b = np.unravel_index(prev.argmax(), prev.shape)
    a = origins[k, b]
    if b <= a:
        return None
    return dict(
        score=round(float(prev[k, b] / len(q)), 4),
        shift=int((k + 5) % 12) - 5,
        start_s=float(ref[a, 0] / 200),
        end_s=float(ref[b - 1, 1] / 200),
    )


class Archive:
    """One local SQLite database. Only pitch-class sequences and opaque IDs persist."""

    def __init__(self, path):
        self.path = Path(path)
        with closing(sqlite3.connect(self.path)) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS melody(id TEXT PRIMARY KEY, seq TEXT NOT NULL)"
            )

    def put(self, recording_id, doc):
        if not isinstance(recording_id, str) or not recording_id:
            raise ValueError("Missing recording ID")
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "INSERT OR REPLACE INTO melody VALUES(?,?)",
                (recording_id, json.dumps(_sequence(doc).tolist())),
            )

    def delete(self, recording_id):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("DELETE FROM melody WHERE id=?", (recording_id,))

    def search(self, doc, *, limit=5):
        """Rank clips. Positive shift means the archive plays higher. No auto-ID."""
        q = _sequence(doc)
        if not 8 <= len(q) <= 128 or len(set(q[:, 2])) < 4:
            raise ValueError(
                "Use a phrase of 8 to 128 pitch changes with at least four pitch classes"
            )
        if limit < 1:
            raise ValueError("limit must be positive")
        hits = []
        with closing(sqlite3.connect(self.path)) as db:
            for name, data in db.execute("SELECT id,seq FROM melody ORDER BY id"):
                match = _match(q, np.array(json.loads(data)))
                if match:
                    hits.append(dict(recording_id=name, **match))
        return sorted(hits, key=lambda h: -h["score"])[:limit]


def takes(doc, hypothesis, part, bar):
    """Jump to a one-based written bar across all takes of a labelled strain."""
    g = doc["hypotheses"][hypothesis]
    unit = g["unit"]
    if not isinstance(bar, int) or bar < 1:
        raise ValueError("Expected positive bar number")
    i = (bar - 1) * unit
    return [
        dict(
            start_s=r["edges"][i] / 200,
            end_s=r["edges"][i + unit] / 200,
            quality=r["quality"],
            observed=r["observed"][i : i + unit],
        )
        for r in g["items"]
        if r["part"] == part and len(r["edges"]) > i + unit
    ]
