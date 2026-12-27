//! Catalogue-independent monophonic path. Internal hop is five milliseconds.
use crate::audio::*;
use serde_json::{json, Value};
pub type Event = (usize, usize, u8);
#[derive(Default)]
pub struct Track {
    pub pitch: Vec<u8>,
    pub attack: Vec<f32>,
    /// How far the harmonics of the note drop for an instant, from 0 to 1.
    pub dip: Vec<f32>,
    pub tuning: f32,
}
fn sigmoid(v: f32) -> f32 {
    1. / (1. + (-v).exp())
}
fn runs(p: &[u8]) -> Vec<Event> {
    let mut a = 0;
    let mut r = vec![];
    for j in 1..=p.len() {
        if j == p.len() || p[j] != p[a] {
            r.push((a, j, p[a]));
            a = j
        }
    }
    r
}
// Estimate local quavers on half-frame grid from reattacks, pitch changes
// and run durations. A capped transition penalty allows tempo jumps.
fn clock(r: &[Event], att: &[f32]) -> Vec<f32> {
    if r.len() < 3 {
        return vec![32.; att.len().div_ceil(200)];
    }
    const N: usize = 94;
    let q: [f32; N] = std::array::from_fn(|i| 18. + i as f32 * 0.5);
    let fees: Vec<[f32; N]> = q
        .iter()
        .map(|d| q.map(|x| (19. * (x / d).ln().powi(2)).min(1.05)))
        .collect();
    let mut prev = [0f32; N];
    let mut path = vec![];
    let mut f = Spectrum::new(4096, 2);
    let mut odf: Vec<f32> = att.iter().map(|a| 0.105 * a.min(4.)).collect();
    for &(a, _, _) in r.iter().skip(1) {
        for j in a.saturating_sub(5)..(a + 6).min(att.len()) {
            odf[j] += 0.307 * (-0.5 * (a.abs_diff(j) as f32 / 1.3).powi(2)).exp()
        }
    }
    for t in (0..att.len()).step_by(200) {
        let lo = r.partition_point(|x| x.0 < t.saturating_sub(570));
        let hi = r.partition_point(|x| x.0 < t + 570);
        let durations: Vec<_> = r[lo..hi]
            .iter()
            .filter(|(a, b, m)| *m > 0 && b - a > 9)
            .map(|(a, b, _)| (b - a) as f32)
            .collect();
        let a = t.saturating_sub(650);
        let b = (t + 650).min(att.len());
        let mean = odf[a..b].iter().sum::<f32>() / (b - a) as f32;
        f.re.fill(0.);
        f.im.fill(0.);
        for i in a..b {
            f.re[i - a] = (odf[i] - mean) * (-0.5 * (i.abs_diff(t) as f32 / 300.).powi(2)).exp()
        }
        f.fft(false);
        let spectral = |bin: f32| {
            let j = bin as usize;
            f.mag(j) * (1. - bin.fract()) + f.mag(j + 1) * bin.fract()
        };
        let power = q
            .map(|d| spectral(4096. / d) + 0.26 * spectral(8192. / d) + 0.18 * spectral(2048. / d));
        let scale = power.iter().copied().fold(0., f32::max) + 1e-6;
        let mut back = [0u8; N];
        let mut next = [0.; N];
        for (i, &d) in q.iter().enumerate() {
            let mut best = f32::NEG_INFINITY;
            for (j, &last) in prev.iter().enumerate() {
                let score = last - fees[i][j];
                if score > best {
                    best = score;
                    back[i] = j as u8
                }
            }
            let support = durations
                .iter()
                .map(|len| {
                    let v = len / d;
                    (-0.5 * ((v - 1.) / 0.21).powi(2)).exp()
                        + 0.3 * (-0.5 * ((v - 2.) / 0.26).powi(2)).exp()
                })
                .sum::<f32>()
                / durations.len().max(1) as f32;
            next[i] =
                best + 0.59 * power[i] / scale + 1.08 * support - 0.01 * (d / 32.).ln().powi(2);
        }
        let max = next.iter().copied().fold(f32::NEG_INFINITY, f32::max);
        prev = next.map(|v| v - max);
        path.push(back)
    }
    let mut j = prev.iter().position(|v| *v == 0.).unwrap_or(28);
    let mut out = vec![0.; path.len()];
    for i in (0..path.len()).rev() {
        out[i] = q[j];
        j = path[i][j] as usize
    }
    out
}
fn reflect(i: isize, n: usize) -> usize {
    let k = i.rem_euclid(n as isize * 2) as usize;
    k.min(n * 2 - 1 - k)
}
pub fn track(x: &[f32]) -> Track {
    if x.iter().all(|v| *v == 0.) {
        let n = x.len().div_ceil(60);
        return Track {
            pitch: vec![0; n],
            attack: vec![0.; n],
            dip: vec![0.; n],
            tuning: 0.,
        };
    }
    let t = offset(x, 2048, 600, 60, true);
    let w1 = weights(include_bytes!("initial.bin"));
    let w2 = weights(include_bytes!("ear.bin"));
    let n = x.len().div_ceil(60);
    let mut f = Spectrum::new(2048, 600);
    let mut short = Spectrum::new(2048, 264);
    let mut feat = vec![[[0f32; 28]; 52]; n];
    let mut rms = vec![0.; n];
    let mut flux = vec![0.; n];
    let mut prev = [0.; 310];
    let mut loud = vec![[0f32; 52]; n];
    let bins: Vec<_> = (42..94)
        .map(|p| {
            let base = 440. * 2f32.powf((p as f32 + t - 69.) / 12.) * 2048. / 12000.;
            [
                1.,
                2.,
                3.,
                4.,
                5.,
                6.,
                7.,
                8.,
                0.5,
                1.5,
                2.5,
                1. / 3.,
                2. / 3.,
                4. / 3.,
            ]
            .map(|h| (base * h).round() as usize)
        })
        .collect();
    for i in 0..n {
        let pos = (i * 60) as isize;
        f.frame(x, pos - 300);
        short.frame(x, pos - 132);
        let mut peak = 0f32;
        let mut s = [0.; 1025];
        for (j, y) in s.iter_mut().enumerate() {
            *y = f.mag(j);
            peak = peak.max(*y);
            rms[i] += *y * *y
        }
        rms[i] = rms[i].sqrt();
        for (y, b) in loud[i].iter_mut().zip(&bins) {
            *y = b[..5]
                .iter()
                .filter(|b| **b < 1024)
                .map(|&b| short.mag(b).sqrt())
                .sum()
        }
        for (j, y) in prev.iter_mut().enumerate() {
            let v = short.mag(10 + j * 3).powf(0.68);
            if i > 0 {
                flux[i] += (v - *y).max(0.)
            }
            *y = v;
        }
        let mut h = [[0f32; 52]; 2];
        for (j, row) in feat[i].iter_mut().enumerate() {
            for (a, &bin) in row.iter_mut().zip(&bins[j]) {
                if bin < 1024 {
                    *a = (s[bin] / (peak + 1e-6)).powf(0.62);
                }
            }
            h[0][j] = row[0];
            h[1][j] = (0..7).map(|l| row[l] / ((l + 1) as f32).powf(0.42)).sum();
        }
        for v in 0..2 {
            let k = 14 + v * 7;
            let max = h[v].iter().copied().fold(0., f32::max);
            for j in 0..52 {
                for (a, d) in [1, 51, 2, 50].iter().enumerate() {
                    feat[i][j][k + a] = h[v][(j + d) % 52]
                }
                feat[i][j][k + 6] = max;
                for l in 4..6 {
                    feat[i][j][k + l] = h[v][j]
                }
            }
        }
    }
    for (k, len) in [(18, 13), (19, 105), (25, 13), (26, 105)] {
        let mut cum = vec![0.; n + 1];
        for j in 0..52 {
            for i in 0..n {
                cum[i + 1] = cum[i] + feat[i][j][k]
            }
            for i in 0..n {
                let a = i.saturating_sub(len / 2);
                let b = (i + len / 2 + 1).min(n);
                feat[i][j][k] = (cum[b] - cum[a]) / (b - a) as f32;
            }
        }
    }
    let z: Vec<[f32; 52]> = feat
        .iter()
        .map(|frame| {
            std::array::from_fn(|j| {
                0.55 * net(&frame[j], &w1, 32, 16) + 0.45 * net(&frame[j], &w2, 40, 20)
            })
        })
        .collect();
    drop(feat);
    let mut sm = vec![[0.; 52]; n + 1];
    let mut max = vec![0.; n];
    for i in 0..n {
        max[i] = z[i].iter().copied().fold(f32::NEG_INFINITY, f32::max);
        for j in 0..52 {
            sm[i + 1][j] = sm[i][j] + sigmoid(z[i][j])
        }
    }
    let pen: [f32; 52] = std::array::from_fn(|d| {
        if d == 0 {
            0.
        } else {
            6.4 + 0.29 * d as f32 + if d >= 11 { 2. } else { 0. }
        }
    });
    let mut back = vec![[0u8; 52]; n];
    let mut last = [0f32; 52];
    let mut valid = vec![false; n];
    let mut sorted = rms.clone();
    sorted.sort_by(f32::total_cmp);
    let floor = sorted[n * 4 / 5] * 0.065;
    let mut attack = vec![0.; n];
    for i in 0..n {
        let a = i.saturating_sub(120);
        let b = (i + 120).min(n);
        let mut chrom = [f32::NEG_INFINITY; 12];
        for j in 0..52 {
            chrom[j % 12] = chrom[j % 12].max(z[i][j]);
        }
        let mut row = [0.; 52];
        for j in 0usize..52 {
            let mut best = f32::NEG_INFINITY;
            let mut arg = 0;
            for k in 0..52 {
                let val = last[k] - pen[k.abs_diff(j)];
                if val > best {
                    best = val;
                    arg = k
                }
            }
            back[i][j] = arg as u8;
            let sal = 0.74 * z[i][j] + 0.26 * chrom[j % 12]
                - 0.62 * (sm[b][j] - sm[a][j]) / (b - a) as f32
                + if j >= 12 {
                    0.92 * sigmoid(z[i][j - 12])
                } else {
                    0.
                }
                + ((j as f32 - 11.) * 0.045).clamp(-0.54, 0.5);
            row[j] = best + sal.clamp(-5., 5.);
        }
        last = row;
        if rms[i] > floor
            && (-4..=4)
                .map(|d| max[reflect(i as isize + d, n)])
                .sum::<f32>()
                > -30.6
        {
            valid[i.saturating_sub(3)..(i + 4).min(n)].fill(true)
        }
        let peak = rms[i.saturating_sub(6)..(i + 7).min(n)]
            .iter()
            .copied()
            .fold(0., f32::max);
        let avg = flux[i.saturating_sub(50)..(i + 50).min(n)]
            .iter()
            .sum::<f32>()
            / 100.;
        attack[i] = (-3..=3)
            .map(|d| flux[reflect(i as isize + d, n)] * (-0.5 * (d * d) as f32).exp())
            .sum::<f32>()
            / (2.5066 * avg + 1e-6)
            + 2. * (1. - rms[i] / (peak + 1e-6));
    }
    let mut j = (0..52)
        .max_by(|&a, &b| last[a].total_cmp(&last[b]))
        .unwrap();
    let mut pitch = vec![0; n];
    for i in (0..n).rev() {
        if valid[i] {
            pitch[i] = 42 + j as u8
        }
        j = back[i][j] as usize
    }
    let dip = (0..n)
        .map(|i| {
            if pitch[i] == 0 {
                return 0.;
            }
            let y = |k: usize| loud[k][pitch[i] as usize - 42];
            let top = |a: usize, b: usize| (a..b).map(y).fold(0., f32::max);
            let side = top(i.saturating_sub(10), i + 1).min(top(i, (i + 11).min(n)));
            1. - y(i) / (side + 1e-6)
        })
        .collect();
    Track {
        pitch,
        attack,
        dip,
        tuning: t * 100.,
    }
}
fn peaks(u: &[f32], a: usize, b: usize, height: f32, prom: f32, distance: usize) -> Vec<usize> {
    let mut v: Vec<_> = (a + 1..b.saturating_sub(1))
        .filter(|&j| u[j] > height && u[j] > u[j - 1] && u[j] >= u[j + 1])
        .collect();
    v.sort_by(|&i, &j| u[j].total_cmp(&u[i]));
    let mut out = vec![];
    for j in v {
        if out.iter().all(|&k| j.abs_diff(k) >= distance)
            && u[j.saturating_sub(12).max(a)..j]
                .iter()
                .any(|x| *x < u[j] - prom)
            && u[j + 1..b.min(j + 13)].iter().any(|x| *x < u[j] - prom)
        {
            out.push(j)
        }
    }
    out.sort();
    out
}
impl Track {
    // Pitch runs without flickers.
    fn smooth(&self) -> Vec<Event> {
        let mut p = self.pitch.clone();
        for (i, v) in p.iter_mut().enumerate() {
            let mut w = [0; 5];
            for (k, y) in w.iter_mut().enumerate() {
                *y = self.pitch[reflect(i as isize + k as isize - 2, self.pitch.len())]
            }
            w.sort();
            *v = w[2]
        }
        for (a, b, _) in runs(&p) {
            if a > 0 && b - a < 5 && b < p.len() {
                let m = p[a - 1];
                p[a..b].fill(m)
            }
        }
        runs(&p).into_iter().filter(|r| r.2 > 0).collect()
    }
    /// Places inside a note where the same pitch may be struck again, with log odds.
    pub fn strikes(&self) -> Vec<(usize, f32)> {
        // Fitted on simulated takes of the training tunes.
        let step = |x: f32| 1. / (1. + (-x).exp());
        let mut out = vec![];
        for (a, b, _) in self.smooth() {
            for t in peaks(&self.attack, a, b, 0.9, 0.1, 8) {
                let dip = self.dip[t.saturating_sub(4)..(t + 5).min(self.dip.len())]
                    .iter()
                    .copied()
                    .fold(0., f32::max);
                let odds = -5.27
                    + 4.18 * step((self.attack[t] - 1.4) / 0.1)
                    + 2.28 * step((dip - 0.06) / 0.025);
                if t - a >= 10 && b - t >= 10 && odds > -4.5 {
                    out.push((t, (odds * 100.).round() / 100.))
                }
            }
        }
        out
    }
    pub fn events(&self) -> Vec<Event> {
        let mut out = vec![];
        for (a, b, m) in self.smooth() {
            let mut s = a;
            for t in peaks(&self.attack, a, b, 2.2, 1.36, 14) {
                if t - a >= 13 && b - t >= 13 {
                    out.push((s, t, m));
                    s = t
                }
            }
            out.push((s, b, m));
        }
        out
    }
    pub fn gestures(&self) -> (Vec<Value>, Vec<f32>) {
        let r = runs(&self.pitch);
        let clock = clock(&r, &self.attack);
        let mut out = vec![];
        let mut skip = 0;
        for (i, &(a, b, m)) in r.iter().enumerate() {
            if i < skip || m == 0 {
                continue;
            }
            let d = clock[a / 200]
                + (clock[(a / 200 + 1).min(clock.len() - 1)] - clock[a / 200]) * (a % 200) as f32
                    / 200.;
            let len = |j: usize| (r[i + j].1 - r[i + j].0) as f32 / d;
            let grace = |j| len(j) * d >= 3. && len(j) <= 0.48 && len(j) * d <= 17.;
            let mut hit = None;
            if let [_, (_, _, u), (_, _, v), (_, _, w), (_, _, z), ..] = r[i..] {
                if v == m
                    && m == z
                    && (1..=7).contains(&u.saturating_sub(m))
                    && (1..=5).contains(&m.saturating_sub(w))
                    && grace(1)
                    && grace(3)
                    && len(0) >= 0.38
                    && (0.2..=1.4).contains(&len(2))
                {
                    hit = Some(("roll", 5))
                }
            }
            if hit.is_none() {
                if let [_, (_, _, u), (_, _, v), ..] = r[i..] {
                    if v == m
                        && (1..=7).contains(&u.saturating_sub(m))
                        && grace(1)
                        && len(0).min(len(2)) >= 0.4
                    {
                        hit = Some(("cut", 3))
                    } else if v != m
                        && u > 0
                        && v > 0
                        && m.abs_diff(u).max(u.abs_diff(v)) <= 5
                        && (0..3).all(|j| (0.45..=0.89).contains(&len(j)))
                        && (1.64..=2.32).contains(&(len(0) + len(1) + len(2)))
                    {
                        hit = Some(("triplet", 3))
                    }
                }
            }
            if hit.is_none() && len(0) >= 1.38 {
                let v = peaks(&self.attack, a, b, 1.68, 0.92, (d * 0.3) as usize);
                if v.windows(2).any(|p| {
                    [p[0] - a, p[1] - p[0]]
                        .iter()
                        .all(|&n| (0.32..=0.82).contains(&(n as f32 / d)))
                        && (b - p[1]) as f32 > 0.34 * d
                }) {
                    hit = Some(("treble", 1))
                }
            }
            if let Some((kind, n)) = hit {
                skip = i + n;
                out.push(json!([kind, a, r[skip - 1].1, m]))
            }
        }
        (out, clock)
    }
}
