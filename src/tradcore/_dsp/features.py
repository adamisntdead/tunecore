from scipy import signal as signal
import numpy as np
from scipy import fft
from scipy import ndimage as nd

midi = np.arange(42, 94)
sr = 12000
hop = 60


def spectrum(x, n=600):
    a = np.lib.stride_tricks.sliding_window_view(np.pad(x.astype("f"), n // 2), n)[
        ::hop
    ]
    return fft.rfft(a * np.hanning(n).astype("f"), 2048)


def tuning(s):
    i, j = np.where(
        (s[:, 1:-1] > s[:, :-2])
        & (s[:, 1:-1] > s[:, 2:])
        & (s[:, 1:-1] > 0.19 * s.max(1)[:, None])
    )
    j += 1
    b = j + 0.5 * (s[i, j - 1] - s[i, j + 1]) / (
        s[i, j - 1] + s[i, j + 1] - 2 * s[i, j] - 1e-10
    )
    return float(
        np.angle(
            np.sum(s[i, j] * np.exp(2j * np.pi * 12 * np.log2(b * sr / 2048 / 440)))
        )
        / (2 * np.pi)
    )


def feats(s, tune):
    f = 440 * 2 ** ((midi + tune - 69) / 12) * 2048 / sr
    z = (s / (s.max(1, keepdims=True) + 1e-6)) ** 0.62
    vals = []
    for k in [1, 2, 3, 4, 5, 6, 7, 8, 0.5, 1.5, 2.5, 1 / 3, 2 / 3, 4 / 3]:
        j = np.round(f * k).astype(int)
        vals.append(z[:, j.clip(0, 1024)] * (j < 1024))
    h = sum(vals[i] / (i + 1) ** 0.42 for i in range(7))
    for q in [vals[0], h]:
        for i in (-1, 1, -2, 2):
            vals.append(np.roll(q, i, axis=1))
        vals.extend(
            [
                nd.uniform_filter1d(q, 13, axis=0),
                nd.uniform_filter1d(q, 105, axis=0),
                np.broadcast_to(q.max(1, keepdims=True), q.shape),
            ]
        )
    return np.stack(vals, -1).astype("f")


def truth(events, n):
    y = np.zeros(n, int)
    for a, d, m, *_ in events:
        y[round(a * 200) : round((a + d) * 200)] = m
    return y
