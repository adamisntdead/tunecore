"""Soft time-frequency filter using an optional independent recording of the target."""

from pathlib import Path

from scipy.special import expit

from .features import nd, np, signal, sr


def tf(x):
    return signal.stft(x.astype("f"), fs=sr, nperseg=768, noverlap=648, nfft=1024)[
        2
    ].T.copy()


def mag(y):
    s = abs(y)
    return s / (np.sqrt(np.mean(s * s)) + 1e-8)


def describe(v, a=None):
    s = mag(v)

    def log(x):
        return np.log(0.04 + x)

    def scales(x):
        return [
            np.sqrt(nd.uniform_filter1d(np.mean(x * x, axis=0), k).clip(0))
            for k in (3, 17)
        ]

    out = [log(s)]
    for win in [(3, 3), (13, 1), (55, 5), (1, 13), (1, 101), (1, 513)]:
        out.append(log(nd.uniform_filter(s, win)))
    out.extend(log(x) for x in scales(s))
    out.append(np.arange(s.shape[1]) / 100)
    if a is not None:
        h = mag(a)
        out.extend(log(x) for x in scales(h))

        def unit(v):
            return v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-7)

        affinity = unit(s**0.66) @ unit(h**0.66).T
        idx = np.argpartition(-affinity, 6, axis=1)[:, :6]
        peak = affinity.max(1, keepdims=True)
        out.extend([peak, log(h[idx[:, :3]].mean(1)), log(h[affinity.argmax(1)])])
        # Spectral reconstruction from nonnegative combinations of anchor frames.
        bank = unit(h[::3])
        cross = s @ bank.T
        gram = bank @ bank.T
        coef = cross.copy()
        for i in range(10):
            coef *= cross / (coef @ gram + 0.06)
        est = coef @ bank
        out.extend([log(est), log(nd.uniform_filter(est, (5, 7)))])
    return np.stack(np.broadcast_arrays(*out), axis=-1).astype("f")


def focus(x, anchor=None):
    with np.load(
        Path(__file__).with_name("mask.npz" if anchor is None else "target.npz")
    ) as w:
        a, b, c, i, j, k = w.values()
    z = tf(x)
    h = None if anchor is None else tf(anchor[: sr * 10])[::2]
    for start in range(0, len(z), 1200):
        lo = max(start - 100, 0)
        end = min(start + 1200, len(z))
        v = describe(z[lo : end + 100].copy(), h)[start - lo : end - lo]
        mask = expit((np.maximum(np.maximum(v @ a + i, 0) @ b + j, 0) @ c + k)[:, :, 0])
        if start == 0:
            out = np.empty_like(z)
        out[start:end] = z[start:end] * mask
    return signal.istft(out.T, fs=sr, nperseg=768, noverlap=648, nfft=1024)[1][: len(x)]
