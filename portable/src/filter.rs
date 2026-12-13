//! Overlap-add foreground estimate. Optional anchor conditions the spectral envelope.
use crate::{audio::*, melody::track};
fn envelope(x: &[f32]) -> Vec<f32> {
    let mut f = Spectrum::new(1024, 768);
    let mut s = vec![0f32; 513];
    for i in (0..x.len()).step_by(240) {
        f.frame(x, i as isize - 384);
        for (j, v) in s.iter_mut().enumerate() {
            *v += f.mag(j)
        }
    }
    let z = s.iter().sum::<f32>() + 1e-8;
    for v in &mut s {
        *v /= z
    }
    s
}
// Fixed dictionary of nonnegative reference spectra. Each mixture frame
// is projected onto the most similar atoms by greedy nonnegative pursuit.
// The guide is always separate from the performance being analysed.
struct Guide {
    atoms: Vec<Vec<f32>>,
    envelope: Vec<f32>,
}
impl Guide {
    fn new(audio: &[f32]) -> Self {
        let mut f = Spectrum::new(1024, 768);
        let mut atoms = vec![];
        let mut envelope = vec![0.; 513];
        for i in (0..audio.len()).step_by(480) {
            f.frame(audio, i as isize - 384);
            let mut s: Vec<_> = (0..513).map(|j| f.mag(j)).collect();
            let norm = s.iter().map(|x| x * x).sum::<f32>().sqrt();
            if norm < 1e-5 {
                continue;
            }
            for (v, e) in s.iter_mut().zip(&mut envelope) {
                *e += *v;
                *v /= norm;
            }
            atoms.push(s)
        }
        let norm = envelope.iter().sum::<f32>() + 1e-8;
        for v in &mut envelope {
            *v /= norm
        }
        Self { atoms, envelope }
    }
    fn estimate(&self, f: &Spectrum, mask: &mut [f32; 513]) {
        let mut input = [0.; 513];
        for (i, v) in input.iter_mut().enumerate() {
            *v = f.mag(i)
        }
        let mut residual = input;
        let energy = input.iter().map(|v| v * v).sum::<f32>().sqrt();
        // Keep a small number of local matches to cap compute on phones.
        let mut best = [(0f32, 0); 6];
        for (idx, atom) in self.atoms.iter().enumerate() {
            let score = atom.iter().zip(&input).map(|(a, b)| a * b).sum::<f32>();
            if score > best[5].0 {
                best[5] = (score, idx);
                best.sort_unstable_by(|a, b| b.0.total_cmp(&a.0));
            }
        }
        for &(_, i) in &best {
            let atom = &self.atoms[i];
            let weight =
                atom.iter().zip(&residual).map(|(a, b)| a * b).sum::<f32>() - energy * 0.04;
            if weight <= 0. {
                continue;
            }
            for (r, w) in residual.iter_mut().zip(atom) {
                *r = (*r - weight * w).max(0.)
            }
        }
        for j in 0..513 {
            mask[j] = (input[j] - residual[j]) / (input[j] + energy * 0.0005 + 1e-8);
        }
    }
}

pub fn focus(x: &[f32], anchor: &[f32]) -> Vec<f32> {
    let t = track(x);
    let mut f = Spectrum::new(1024, 768);
    let win = hann(768);
    let mut y = vec![0.; x.len()];
    let mut scale = y.clone();
    let guide = Guide::new(anchor);
    let mix = if guide.atoms.is_empty() {
        vec![]
    } else {
        envelope(x)
    };
    let mut prev = [0f32; 513];
    for pos in (0..x.len() + 384).step_by(120) {
        f.frame(x, pos as isize - 384);
        let mut projection = [0.; 513];
        if !guide.atoms.is_empty() {
            guide.estimate(&f, &mut projection)
        }
        let m = t.pitch[(pos / 60).min(t.pitch.len() - 1)];
        let hz = 440. * 2f32.powf((m as f32 + t.tuning / 100. - 69.) / 12.);
        // Estimate a small detuning from well-resolved harmonics before masking.
        let mut offset = 0.;
        let mut weight = 1e-8;
        if m > 0 {
            for h in 1..=6 {
                let target = hz * h as f32;
                let k = (target * 1024. / 12000.).round() as usize;
                if k >= 509 {
                    break;
                }
                let mut x = 0.;
                let mut w = 0.;
                for j in k.saturating_sub(3)..=k + 3 {
                    let delta = j as f32 * 12000. / 1024. - target;
                    let power =
                        f.mag(j).powi(2) * (-0.5 * (delta / (12. + 0.008 * target)).powi(2)).exp();
                    w += power;
                    x += power * delta / target;
                }
                let confidence = w.sqrt();
                offset += confidence * (x / (w + 1e-10)).clamp(-0.017, 0.017);
                weight += confidence;
            }
        }
        let hz = hz * (1. + offset / weight);
        for j in 0..=512 {
            let bin = j as f32 * 12000. / 1024.;
            let h = (bin / hz).round();
            let harmonic = if m == 0 || h < 1. {
                0.
            } else {
                let delta = (bin - h * hz).abs();
                let width = 18. + bin * 0.008;
                1. / (1. + (delta / width).powi(4))
            };
            let mask = if guide.atoms.is_empty() {
                0.15 + 0.85 * harmonic
            } else {
                let a = guide.envelope[j];
                let affinity = a / (mix[j] + a + 1e-8);
                0.06 + 0.52 * projection[j] + 0.38 * affinity + 0.04 * harmonic
            };
            prev[j] = 0.18 * prev[j] + 0.82 * mask;
            f.re[j] *= prev[j];
            f.im[j] *= prev[j];
            if j > 0 && j < 512 {
                f.re[1024 - j] = f.re[j];
                f.im[1024 - j] = -f.im[j]
            }
        }
        f.fft(true);
        for (i, &w) in win.iter().enumerate() {
            if pos + i >= 384 && pos + i - 384 < x.len() {
                let j = pos + i - 384;
                y[j] += w * f.re[i] / 1024.;
                scale[j] += w * w
            }
        }
    }
    for (i, v) in y.iter_mut().enumerate() {
        *v /= scale[i].max(1e-8)
    }
    y
}
