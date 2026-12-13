//! Small fixed-window FFT and neural inference shared by retrieval and tracking.
use std::f32::consts::TAU;

pub struct Spectrum {
    pub re: Vec<f32>,
    pub im: Vec<f32>,
    tw: Vec<(f32, f32)>,
    window: Vec<f32>,
    swaps: Vec<(usize, usize)>,
}
pub fn hann(n: usize) -> Vec<f32> {
    (0..n)
        .map(|i| 0.5 - 0.5 * (TAU * i as f32 / (n - 1) as f32).cos())
        .collect()
}
impl Spectrum {
    pub fn new(n: usize, w: usize) -> Self {
        Self {
            re: vec![0.; n],
            im: vec![0.; n],
            tw: (0..n / 2)
                .map(|i| (-TAU * i as f32 / n as f32).sin_cos())
                .collect(),
            window: hann(w),
            swaps: (0..n)
                .filter_map(|i| {
                    let j = i.reverse_bits() >> (usize::BITS - n.trailing_zeros());
                    (i < j).then_some((i, j))
                })
                .collect(),
        }
    }
    pub fn fft(&mut self, inv: bool) {
        let n = self.re.len();
        for &(i, j) in &self.swaps {
            self.re.swap(i, j);
            self.im.swap(i, j);
        }
        let mut h = 1;
        while h < n {
            for a in (0..n).step_by(h * 2) {
                for k in 0..h {
                    let i = a + k;
                    let j = i + h;
                    let (mut s, c) = self.tw[k * (n / 2 / h)];
                    if inv {
                        s = -s
                    }
                    let r = c * self.re[j] - s * self.im[j];
                    let v = s * self.re[j] + c * self.im[j];
                    self.re[j] = self.re[i] - r;
                    self.im[j] = self.im[i] - v;
                    self.re[i] += r;
                    self.im[i] += v;
                }
            }
            h *= 2;
        }
    }
    pub fn frame(&mut self, x: &[f32], start: isize) {
        self.im.fill(0.);
        self.re.fill(0.);
        for (i, &w) in self.window.iter().enumerate() {
            self.re[i] = x.get((start + i as isize) as usize).copied().unwrap_or(0.) * w;
        }
        self.fft(false);
    }
    pub fn mag(&self, j: usize) -> f32 {
        (self.re[j] * self.re[j] + self.im[j] * self.im[j]).sqrt()
    }
}
pub fn weights(raw: &[u8]) -> Vec<f32> {
    raw.chunks_exact(4)
        .map(|z| f32::from_le_bytes(z.try_into().unwrap()))
        .collect()
}
pub fn net(x: &[f32], w: &[f32], h: usize, k: usize) -> f32 {
    fn dense(x: &[f32], w: &[f32], out: &mut [f32]) -> usize {
        let n = x.len() * out.len();
        for (i, y) in out.iter_mut().enumerate() {
            *y = (w[n + i]
                + x.iter()
                    .zip(&w[i * x.len()..])
                    .map(|(a, b)| a * b)
                    .sum::<f32>())
            .max(0.);
        }
        n + out.len()
    }
    let mut a = [0.; 40];
    let mut b = [0.; 20];
    let p = dense(x, w, &mut a[..h]);
    let q = p + dense(&a[..h], &w[p..], &mut b[..k]);
    w[q + k] + b[..k].iter().zip(&w[q..]).map(|(a, b)| a * b).sum::<f32>()
}
pub fn offset(x: &[f32], n: usize, w: usize, hop: usize, refine: bool) -> f32 {
    let mut f = Spectrum::new(n, w);
    let (mut a, mut b) = (0., 0.);
    let mut m = vec![0.; if refine { 1025 } else { 1650 }];
    for pos in (0..if refine { x.len() } else { x.len() - w + 1 }).step_by(hop) {
        f.frame(x, pos as isize - if refine { (w / 2) as isize } else { 0 });
        let mut peak = 0f32;
        for (j, y) in m.iter_mut().enumerate() {
            *y = f.mag(j);
            peak = peak.max(*y)
        }
        for j in 1..m.len() - 1 {
            let v = m[j];
            if v > m[j - 1] && v > m[j + 1] && v > peak * if refine { 0.19 } else { 0.22 } {
                let i = j as f32
                    + if refine {
                        0.5 * (m[j - 1] - m[j + 1]) / (m[j - 1] + m[j + 1] - 2. * v - 1e-10)
                    } else {
                        0.
                    };
                let (s, c) = (TAU * 12. * (i * 12000. / n as f32 / 440.).log2()).sin_cos();
                a += s * v;
                b += c * v;
            }
        }
    }
    a.atan2(b) / TAU
}
pub type Row = [f32; 12];
pub fn sense(x: &[f32]) -> (Vec<Row>, Vec<f32>, f32) {
    let tune = offset(x, 4096, 960, 480, false);
    let mut f = Spectrum::new(4096, 960);
    let mut c = Vec::new();
    let mut flux = Vec::new();
    let mut prev = [[0.; 660]; 2];
    let w = weights(include_bytes!("pitch.bin"));
    let bins: Vec<Vec<usize>> = (36..96)
        .map(|m| {
            let b = 440. * 2f32.powf((m as f32 + tune - 69.) / 12.) * 4096. / 12000.;
            [1., 2., 3., 4., 5., 0.5, 1.5]
                .map(|h| (b * h).round() as usize)
                .to_vec()
        })
        .collect();
    for (t, start) in (0..=x.len() - 960).step_by(120).enumerate() {
        f.frame(x, start as isize);
        let mut diff = 0.;
        for (i, p) in prev[t % 2].iter_mut().enumerate() {
            let v = f.mag(i + 40).powf(0.6);
            diff += (v - *p).max(0.);
            *p = v
        }
        if t >= 2 {
            flux.push(diff)
        }
        let mut row = [f32::NEG_INFINITY; 12];
        let mut extra = [[0.; 7]; 12];
        for (i, indices) in bins.iter().enumerate() {
            let h: [f32; 7] = std::array::from_fn(|j| {
                if indices[j] < 1650 {
                    f.mag(indices[j]).powf(0.78)
                } else {
                    0.
                }
            });
            let p = h[0] + 0.53 * h[1] + 0.32 * h[2] + 0.21 * h[3] + 0.14 * h[4]
                - 0.43 * h[5]
                - 0.15 * h[6];
            if p > row[i % 12] {
                row[i % 12] = p;
                extra[i % 12] = h
            }
        }
        let scale = row.iter().copied().fold(0., f32::max) + 1e-6;
        let pred: Row = std::array::from_fn(|i| {
            let features: [f32; 19] = std::array::from_fn(|j| {
                if j < 12 {
                    row[(i + j) % 12] / scale
                } else {
                    extra[i][j - 12] / scale
                }
            });
            net(&features, &w, 24, 12)
        });
        let best = pred.iter().copied().fold(f32::NEG_INFINITY, f32::max);
        c.push(std::array::from_fn(|i| {
            0.55 * row[i] / scale + 0.45 * (0.46 * (pred[i] - best)).exp()
        }));
    }
    (c, flux, tune)
}

pub fn rates(c: &[Row], flux: &[f32]) -> Vec<f32> {
    fn energy(x: &[f32]) -> Vec<f32> {
        let mean = x.iter().sum::<f32>() / x.len() as f32;
        let v: Vec<_> = hann(x.len())
            .iter()
            .zip(x)
            .map(|(w, t)| ((t - mean) * w) as f64)
            .collect();
        let mut a: Vec<f32> = (0..=2080)
            .map(|j| {
                let (s, k) = (std::f64::consts::TAU * j as f64 / 10000.).sin_cos();
                let (mut re, mut im) = (0., 0.);
                for y in &v {
                    (re, im) = (re * k - im * s + y, re * s + im * k);
                }
                (re * re + im * im).sqrt() as f32
            })
            .collect();
        let mean = a[200..1400].iter().sum::<f32>() / 1200. + 1e-6;
        for y in &mut a {
            *y /= mean
        }
        a
    }
    let changes: Vec<f32> = c[4..]
        .iter()
        .zip(c)
        .map(|(a, b)| a.iter().zip(b).map(|(v, w)| (v - w).max(0.)).sum())
        .collect();
    let a = energy(&changes);
    let b = energy(flux);
    let val = |j: usize| a[j] + b[j];
    let score: Vec<_> = (300..=1040)
        .map(|i| {
            let v = i as f32;
            val(i)
                + 0.46 * val((v / 2.).round_ties_even() as usize)
                + 0.28 * val((v / 4.).round_ties_even() as usize)
                + 0.38 * val((v / 3.).round() as usize)
                + 0.28 * val(i * 2)
        })
        .collect();
    let mut peaks: Vec<_> = (1..score.len() - 1)
        .filter(|&j| score[j] > score[j - 1] && score[j] >= score[j + 1])
        .collect();
    peaks.sort_by(|&i, &j| score[j].total_cmp(&score[i]));
    let mut out: Vec<usize> = vec![];
    for i in peaks {
        if out.iter().all(|&j| j.abs_diff(i) >= 14) {
            out.push(i);
            if out.len() == 7 {
                break;
            }
        }
    }
    out.iter().map(|j| 10000. / (300 + j) as f32).collect()
}
pub fn sample(c: &[Row], step: f32, phase: Option<f32>) -> Vec<Row> {
    let fine = phase.is_none();
    let sigma = step * if fine { 0.095 } else { 0.225 };
    let rad = (sigma * 4.).round() as isize;
    let mut weights: Vec<_> = (-rad..=rad)
        .map(|i| (-0.5 * (i as f32 / sigma).powi(2)).exp())
        .collect();
    let s = weights.iter().sum::<f32>();
    for x in &mut weights {
        *x /= s
    }
    let mut rows = Vec::new();
    let mut avg = [0.; 12];
    let mut pos = phase.map(|p| 6. + p * step).unwrap_or(0.) as f64;
    while pos < (c.len() - if fine { 1 } else { 6 }) as f64 {
        let center = if fine {
            pos.floor()
        } else {
            pos.round_ties_even()
        } as isize;
        let mut v = [0.; 12];
        for (j, w) in weights.iter().enumerate() {
            let t = center + j as isize - rad;
            let k = if t < 0 {
                -1 - t
            } else if t >= c.len() as isize {
                2 * c.len() as isize - 1 - t
            } else {
                t
            };
            for (a, x) in v.iter_mut().zip(c[k as usize]) {
                *a += w * x
            }
        }
        let m = v.iter().sum::<f32>() / 12.;
        for (a, x) in avg.iter_mut().zip(&mut v) {
            *x -= m;
            *a += *x
        }
        rows.push(v);
        pos += step as f64 / if fine { 4. } else { 1. }
    }
    let n = rows.len() as f32;
    for v in &mut rows {
        for (x, a) in v.iter_mut().zip(avg) {
            *x -= a / n * if fine { 0.78 } else { 0.62 }
        }
        let k = if fine { 0.1075 } else { 0.43 }
            / ((v.iter().map(|x| x * x).sum::<f32>() / 12.).sqrt() + 0.045);
        for x in v {
            *x *= k
        }
    }
    rows
}
