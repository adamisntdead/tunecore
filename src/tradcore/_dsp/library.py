import collections
import json
import subprocess
from pathlib import Path

import numpy as np

root = Path(__file__).parent


def templates(db, sids):
    return json.loads(
        subprocess.check_output(
            ["node", str(root / "bars.cjs"), str(db)],
            input=json.dumps(sorted(sids)).encode(),
        )
    )


def split(temp):
    if "parts" in temp:
        parts = []
        for v in temp["parts"]:
            r = np.array(v)
            if not any(
                len(old) == len(r) and (old % 12 == r % 12).mean() >= 0.9
                for old in parts
            ):
                parts.append(r)
        return parts
    n = temp["unit"] * 8
    grid = temp["grid"]
    if len(grid) < n * 0.85:
        n //= 2
    parts = []
    for i in range(0, len(grid), n):
        r = grid[i : i + n]
        if len(r) < 0.83 * n:
            continue
        r = np.pad(r, (0, n - len(r)), mode="edge")
        if not any((old % 12 == r % 12).mean() >= 0.74 for old in parts):
            parts.append(r)
    return parts


def pick(ws):
    votes = collections.Counter(
        tuple([v[0], v[1], v[2], v[4]]) for _, a, _, rows in ws for v in rows[:1]
    )
    return votes.most_common(1)[0] if votes else None
