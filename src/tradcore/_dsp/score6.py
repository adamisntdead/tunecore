"""Expressive MIDI plus a deliberately separate, simplified ABC sketch."""

import struct

from .features import nd, np


def var(n):
    v = [n % 128]
    while n >= 128:
        n >>= 7
        v.insert(0, 128 + n % 128)
    return bytes(v)


def midi_file(events):
    b = b"\0\xff\x51\x03\x07\xa1\x20\0\xc0\x28"
    last = 0
    for i, j, m in events:
        b += (
            var((i - last) * 5)
            + bytes([144, m, 90])
            + var((j - i) * 5)
            + bytes([128, m, 0])
        )
        last = j
    b += b"\0\xff\x2f\0"
    return (
        b"MThd"
        + struct.pack(">IHHH", 6, 0, 1, 500)
        + b"MTrk"
        + struct.pack(">I", len(b))
        + b
    )


def grid(p, attack, d):
    # Reward pitch changes and new attacks, allow swing and local tempo drift.
    reward = nd.gaussian_filter1d(np.r_[0.0, np.diff(p) != 0], 2) * 5 + 0.28 * np.clip(
        attack - 1, 0, 3
    )
    best = np.full(len(p), -1e8)
    parents = np.zeros(len(p), int)
    best[: int(d)] = reward[: int(d)]
    for j in range(int(d), len(p)):
        a = np.arange(max(0, j - round(1.48 * d)), j - round(0.57 * d) + 1)
        z = best[a] + reward[j] - 0.40 - 4.3 * ((j - a) / d - 1) ** 2
        k = z.argmax()
        parents[j] = a[k]
        best[j] = z[k]
    j = len(p) - round(d) + int(best[-round(d) :].argmax())
    edges = [len(p)]
    while j > 0:
        if len(p) - j > d * 0.38:
            edges.append(int(j))
        j = parents[j]
    if edges[-1] > 0.55 * d:
        edges.append(0)
    edges = edges[::-1]
    cells = []
    for a, b in zip(edges, edges[1:]):
        q = p[a:b]
        w = np.hanning(len(q)) ** 0.45 + 0.16
        cells.append([a, b, int(np.bincount(q, weights=w).argmax())])
    return cells


def abc(cells, name):
    lines = ["X:1", "T:" + name.replace("\n", " "), "M:none", "L:1/8", "K:C"]

    # No assumed metre or tonic. Invisible divisions are for line wrapping only.
    def note(m):
        if not m:
            return "z"
        n = "C C D E E F F G G A B B".split()[m % 12]
        a = "^" if m % 12 in (1, 6, 8) else "_" if m % 12 in (3, 10) else "="
        o = m // 12 - 5
        note = n + "," * (-o) if o <= 0 else n.lower() + "'" * (o - 1)
        if acc.get(note, "=") == a:
            return note
        acc[note] = a
        return a + note

    for i in range(0, len(cells), 16):
        acc = {}
        groups = []
        for j in range(i, min(i + 16, len(cells)), 4):
            group = ""
            for a, b, m in cells[j : j + 4]:
                group += note(m)
            groups.append(group)
        lines.append(" ".join(groups) + " |")
    return "\n".join(lines) + "]"
