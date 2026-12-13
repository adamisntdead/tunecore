"""Audio-only lead estimation. All internal times are 5 ms frames."""

from functools import lru_cache
from pathlib import Path

from scipy.special import expit

from .features import feats, fft, hop, midi, nd, np, signal, spectrum, sr, tuning


@lru_cache(None)
def weights(name):
    with np.load(Path(__file__).with_name(name)) as w:
        return list(w.values())


def predict(s, t):
    v = feats(s, t)

    def net(name):
        a, b, c, x, y, z = weights(name)
        return (np.maximum(np.maximum(v @ a + x, 0) @ b + y, 0) @ c + z)[:, :, 0]

    return 0.55 * net("initial.npz") + 0.45 * net("ear.npz")


def decode(p):
    d = np.abs(midi[:, None] - midi[None, :])
    trans = -1.0 * (d > 0) * 6.4 - 0.29 * d - 2 * (d >= 11)
    a = p[0]
    prev = []
    for row in p[1:]:
        z = a[:, None] + trans
        prev.append(z.argmax(0))
        a = z.max(0) + row
    idx = [a.argmax()]
    for r in prev[::-1]:
        idx.append(r[idx[-1]])
    return midi[idx[::-1]]


def estimate(x):
    s = abs(spectrum(x))
    t = tuning(s)
    z = predict(s, t)
    # Whiten quasi-static accompaniment, combine register and folded evidence.
    chrom = np.stack([z[:, midi % 12 == i].max(1) for i in range(12)], axis=1)
    sal = 0.74 * z + 0.26 * chrom[:, midi % 12]
    sal -= 0.62 * nd.uniform_filter1d(expit(z), 240, axis=0)
    sal[:, 12:] += 0.92 * expit(z[:, :-12])
    sal += np.clip((midi - 53) * 0.045, -0.54, 0.5)
    p = decode(sal.clip(-5, 5))
    rms = np.linalg.norm(s, axis=1)
    valid = (rms > np.percentile(rms, 80) * 0.065) & (
        nd.uniform_filter1d(z.max(1), 9) > -3.4
    )
    valid = nd.maximum_filter1d(valid, size=7)
    p[~valid] = 0
    # Short spectrum retains bow noise and rapid rearticulations.
    sh = abs(spectrum(x, 264))[:, 10:940:3]
    flux = np.maximum(np.diff(sh**0.68, axis=0, prepend=sh[:1]), 0).sum(1)
    flux = nd.gaussian_filter1d(flux, 1) / (nd.uniform_filter1d(flux, 100) + 1e-6)
    dip = 1 - rms / (nd.maximum_filter1d(rms, 13) + 1e-6)
    attack = flux + 2 * nd.maximum_filter1d(dip, 4)
    gap = np.sort(sal, axis=1)
    conf = (gap[:, -1] - gap[:, -2]).clip(0, 8)
    return p, attack, conf, t


def isolate(x, p, t):
    # Soft mask around lead harmonics. Preserve mixture phase and overlap-add.
    n = 600
    w = np.hanning(n)
    Y = spectrum(x, n)
    if len(p) < len(Y):
        p = np.pad(p, (0, len(Y) - len(p)), mode="edge")
    freq = np.arange(Y.shape[1]) * sr / 2048
    f = 440 * 2 ** ((np.maximum(p, 42) + t - 69) / 12)[:, None]
    h = np.round(freq / f)
    delta = (freq - h * f) / (14 + 0.012 * freq)
    mask = (h >= 1) * np.exp(-0.5 * delta**2) * (p[:, None] > 0)
    mask = nd.gaussian_filter1d(mask, 1.3, axis=0)
    frames = fft.irfft(Y * mask.astype("f"))[:, :n] * w
    out = np.zeros(len(x) + n)
    norm = out.copy()
    for i, a in enumerate(frames):
        j = i * hop
        out[j : j + n] += a
        norm[j : j + n] += w * w
    return (out / np.maximum(norm, 1e-6))[n // 2 : n // 2 + len(x)].astype("f")


def runs(p):
    b = np.r_[0, np.flatnonzero(np.diff(p)) + 1, len(p)]
    return [(int(a), int(b), int(p[a])) for a, b in zip(b, b[1:])]


def tempo(p, attack):
    change = nd.gaussian_filter1d(np.r_[0.0, np.diff(p) != 0], 1.3)

    def std(v):
        return (v - v.mean()) / (v.std() + 1e-6)

    odf = std(change) + 0.74 * std(attack)
    sp = abs(fft.rfft(odf * np.hanning(len(odf)), max(12000, len(p))))
    f = fft.rfftfreq(max(12000, len(p)), 0.005)
    q = np.arange(3.35, 9.21, 0.025)
    energy = sum(
        w * np.interp(q * m, f, sp)
        for m, w in [(1, 1), (0.5, 0.32), (2, 0.27), (1 / 3, 0.18)]
    )
    rate = q[np.argmax(energy * np.exp(-0.55 * np.log(q / 6) ** 2))]
    return 200 / rate


def analyze(x, separate=True):
    if len(x) < sr:
        raise ValueError("Provide at least one second of audio")
    ps = []
    att = []
    cf = []
    ts = []
    audio = []
    for i in range(0, len(x), sr * 12):
        lo = max(i - sr, 0)
        end = min(len(x), i + sr * 12)
        a = x[lo : end + sr]
        p, u, c, t = estimate(a)
        sl = slice((i - lo) // hop, (end - lo + hop - 1) // hop)
        ps.extend(p[sl])
        att.extend(u[sl])
        cf.extend(c[sl])
        ts.append(t)
        if separate:
            audio.append(isolate(a, p, t)[i - lo : end - lo])
    p = np.asarray(ps)
    att = np.asarray(att)
    return (
        p,
        att,
        np.asarray(cf),
        float(np.median(ts)),
        np.concatenate(audio) if separate else None,
    )


def gestures(p, attack, step):
    rr = runs(p)
    out = []
    busy = set()

    def add(k, i, j, score=1.0):
        a, b, m = rr[i]
        end = rr[j][1]
        out.append([k, a, end, m, round(float(score), 2)])
        busy.update(range(i, j + 1))

    def grace(i):
        a, b, m = rr[i]
        return 3 <= b - a <= min(0.48 * step, 17)

    for i in range(len(rr) - 4):
        a, b, m = rr[i]
        u, v, w, z = [r[2] for r in rr[i + 1 : i + 5]]
        if (
            m
            and m == v == z
            and 1 <= u - m <= 7
            and 1 <= m - w <= 5
            and grace(i + 1)
            and grace(i + 3)
            and b - a >= 0.38 * step
            and 0.2 * step <= rr[i + 2][1] - rr[i + 2][0] <= 1.4 * step
        ):
            add("roll", i, i + 4)
    for i in range(len(rr) - 2):
        if any(k in busy for k in range(i, i + 3)):
            continue
        a, b, m = rr[i]
        _, e, u = rr[i + 1]
        _, l, v = rr[i + 2]
        if not min(m, u, v):
            continue
        if (
            m == v
            and 1 <= u - m <= 7
            and grace(i + 1)
            and min(b - a, l - e) >= 0.4 * step
        ):
            add("cut", i, i + 2)
        elif (
            m != v
            and max(abs(m - u), abs(u - v)) <= 5
            and 0.44 * step <= min(b - a, e - b, l - e)
            and max(b - a, e - b, l - e) <= 0.89 * step
            and 1.65 * step <= l - a <= 2.32 * step
        ):
            add("triplet", i, i + 2)
    for i, (a, b, m) in enumerate(rr):
        if not m or i in busy or b - a < 1.38 * step:
            continue
        peaks = signal.find_peaks(
            attack[a:b], distance=max(4, 0.3 * step), prominence=0.92, height=1.68
        )[0]
        for j, k in zip(peaks, peaks[1:]):
            if (
                0.32 * step <= j <= 0.82 * step
                and 0.32 * step <= k - j <= 0.82 * step
                and b - a - k > 0.34 * step
            ):
                add("treble", i, i, min(attack[a + j], attack[a + k]))
                break
    return sorted(out, key=lambda r: r[1])


def notes(p, attack):
    """Event list independent of score. Join momentary glitches and detect reattacks."""
    z = nd.median_filter(p, 5)
    for i, j, m in runs(z):
        if j - i < 5 and i > 0 and j < len(z):
            z[i:j] = z[i - 1]
    out = []
    for a, b, m in runs(z):
        if not m:
            continue
        peaks = signal.find_peaks(
            attack[a:b], prominence=1.36, height=2.2, distance=14
        )[0]
        bounds = [a] + [a + int(j) for j in peaks if min(j, b - a - j) >= 13] + [b]
        out.extend((i, j, m) for i, j in zip(bounds, bounds[1:]))
    return out
