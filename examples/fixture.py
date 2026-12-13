"""Generate original two-strain exercises and a compatible small local catalogue."""

import json
import string
import sys
from pathlib import Path

import numpy as np
from scipy.io.wavfile import write

S = 12000


def tune(i):
    rng = np.random.default_rng(10361 + i)
    seq = []
    for j in range(96):
        n = int(rng.integers(9))
        if seq and n == seq[-1]:
            n = (n + 2) % 9
        seq.append(n)
    notes = np.array([60, 62, 64, 65, 67, 69, 71, 72, 74])[seq]
    parts = [
        "|".join(
            "".join("CDEFGABcd"[v] for v in seq[k : k + 6]) for k in range(t, t + 48, 6)
        )
        for t in (0, 48)
    ]
    abc = "|:" + ":| |:".join(parts) + ":|"
    return notes, dict(
        tune_id=str(i),
        meter="6/8",
        mode="Cmajor",
        abc=abc,
        dance="jig",
        contour="".join(string.ascii_letters[v - 48] for v in notes),
    )


def catalogue(n=24):
    return {
        "aliases": {str(i): [f"Exercise {i}"] for i in range(n)},
        "settings": {str(i): tune(i)[1] for i in range(n)},
    }


def render(i, shift=0, query=False, interfere=False):
    rng = np.random.default_rng(6000 + i + 100 * query)
    v = tune(i)[0]
    seq = v[12:48].copy() if query else np.tile(v.reshape(2, -1), (1, 2)).ravel()
    if query:
        seq[[4, 20, 25]] += 2
    pieces = []
    for m in seq:
        f = 440 * 2 ** ((m + shift + (0.17 if query else 0) - 69) / 12)
        length = (0.143 if query else 0.18) * rng.uniform(0.93, 1.07)
        t = np.arange(round(S * length)) / S
        phase = 2 * np.pi * f * t + 0.15 * np.sin(35 * t)
        env = np.minimum(1, t * 120) * np.minimum(1, (length - t) * 120)
        pieces.append(
            env
            * (
                np.sin(phase)
                + (0.7 if query else 0.31) * np.sin(2 * phase)
                + 0.25 * np.sin(3 * phase)
            )
        )
    x = np.concatenate(pieces)
    if interfere:
        z = render((i + 7) % 24, shift - 2, True, False)
        x += np.resize(z, len(x)) * np.std(x) / np.std(z)
    return ((x + rng.normal(0, 0.035, len(x))) * 0.22).astype("f")


if __name__ == "__main__":
    dest = Path(sys.argv[1])
    dest.mkdir()
    (dest / "index.json").write_text(json.dumps(catalogue()))
    write(dest / "set.wav", S, np.r_[render(2, 3), render(11, -4)])
    write(dest / "phrase.wav", S, render(2, 1, True))
    write(dest / "exercise.wav", S, render(2, 3))
