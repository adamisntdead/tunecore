from .features import nd, np
from .listen import gestures, runs, tempo


def local(p, u):
    # Fit a quaver clock every second. Use both spectral periodicity and run lengths.
    q = np.arange(18, 65, 0.5)
    centres = np.arange(0, len(p), 200)
    rr = np.array(runs(p))
    on = rr[:, 0]
    dur = rr[:, 1] - on
    odf = nd.gaussian_filter1d(np.r_[0.0, np.diff(p) != 0], 1.3)
    odf += 0.105 * np.clip(u, 0, 4)
    fee = np.minimum(1.05, 19 * np.log(q[:, None] / q) ** 2)
    path = []
    prev = 0
    for i in centres:
        a = max(i - 650, 0)
        b = min(i + 650, len(p))
        v = odf[a:b]
        w = np.exp(-0.5 * ((np.arange(a, b) - i) / 300) ** 2)
        f = abs(np.fft.rfft(w * (v - v.mean()), 8192))
        ff = lambda h: np.interp(8192 * h / q, np.arange(len(f)), f)
        power = ff(1) + 0.26 * ff(2) + 0.18 * ff(0.5)
        z = dur[(abs(on - i) < 570) & (dur > 9) & (rr[:, 2] != 0)]
        L = z[:, None] / q
        likelihood = np.exp(-0.5 * ((L - 1) / 0.23) ** 2) + 0.30 * np.exp(
            -0.5 * ((L - 2) / 0.26) ** 2
        )
        cost = 0.59 * power / (power.max() + 1e-6) + 1.08 * likelihood.sum(0) / max(
            1, len(z)
        )
        A = prev - fee
        prev = cost + A.max(1)
        path.append(A.argmax(1))
    k = prev.argmax()
    out = [k]
    for r in path[:0:-1]:
        k = r[k]
        out.append(k)
    return np.interp(np.arange(len(p)), centres, q[out[::-1]])


def classify(p, u, clock):
    # Local rule uses the same gesture definitions as V6 with an independent tempo estimate.
    found = []
    for i in range(0, len(p), 200):
        a = max(0, i - 350)
        b = min(len(p), i + 550)
        for k, x, y, m, z in gestures(p[a:b], u[a:b], clock[i]):
            if not i <= x + a < i + 200:
                continue
            j = x + a
            t = y + a
            d = clock[j]
            if k == "triplet":
                widths = np.array([v - s for s, v, n in runs(p[j:t])]) / d
                if (
                    len(widths) != 3
                    or widths.min() < 0.49
                    or widths.max() > 0.856
                    or not 1.71 <= sum(widths) <= 2.24
                ):
                    continue
            found.append([k, j, t, m, z])
    return found


def old(p, u):
    out = []
    for a in range(0, len(p), 3200):
        lo = max(0, a - 360)
        hi = min(a + 3560, len(p))
        if hi - lo < 400:
            break
        d = tempo(p[lo:hi], u[lo:hi])
        for k, i, j, m, s in gestures(p[lo:hi], u[lo:hi], d):
            if a <= lo + i < a + 3200:
                out.append([k, i + lo, j + lo, m, s])
    return out
