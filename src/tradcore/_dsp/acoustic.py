"""Small shared pitch classifier. Input is relative to each candidate pitch class."""

from pathlib import Path

import numpy as np


def features(spec, cents):
    f = 440 * 2 ** ((np.arange(36, 96) + cents - 69) / 12) * 4096 / 12000

    def harmonic(n):
        ix = np.rint(f * n).astype(int)
        return (spec[:, ix.clip(0, 1649)] ** 0.78) * (ix < 1650)

    a, b, d, e, g = map(harmonic, [1, 2, 3, 4, 5])
    p = (
        a
        + 0.53 * b
        + 0.32 * d
        + 0.21 * e
        + 0.14 * g
        - 0.43 * harmonic(0.5)
        - 0.15 * harmonic(1.5)
    )
    c = p.reshape(-1, 5, 12).max(1)
    scale = c.max(1, keepdims=True) + 1e-6
    c = c / scale
    cols = [np.roll(c, -i, axis=1) for i in range(12)]
    best = p.reshape(-1, 5, 12).argmax(1)[:, None, :]
    for h in (a, b, d, e, g, harmonic(0.5), harmonic(1.5)):
        cols.append(
            np.take_along_axis(h.reshape(-1, 5, 12), best, axis=1)[:, 0] / scale
        )
    return np.stack(cols, axis=2).astype("f")


def predict(x):
    global weights
    if "weights" not in globals():
        with np.load(Path(__file__).with_name("pitch.npz")) as w:
            weights = list(w.values())
    z = x.reshape(-1, x.shape[-1])
    for i in range(0, len(weights), 2):
        z = z @ weights[i] + weights[i + 1]
        if i + 2 < len(weights):
            z = np.maximum(z, 0)
    z = z.reshape(-1, 12)
    return np.exp(0.46 * (z - z.max(1, keepdims=True)))
