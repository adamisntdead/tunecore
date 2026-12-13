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
pub fn focus(x: &[f32], anchor: &[f32]) -> Vec<f32> {
    let t = track(x);
    let mut f = Spectrum::new(1024, 768);
    let win = hann(768);
    let mut y = vec![0.; x.len()];
    let mut scale = y.clone();
    let a = envelope(anchor);
    let mix = envelope(x);
    let mut prev = [0f32; 513];
    for pos in (0..x.len() + 384).step_by(120) {
        f.frame(x, pos as isize - 384);
        let m = t.pitch[(pos / 60).min(t.pitch.len() - 1)];
        let hz = 440. * 2f32.powf((m as f32 + t.tuning / 100. - 69.) / 12.);
        for j in 0..=512 {
            let bin = j as f32 * 12000. / 1024.;
            let h = (bin / hz).round();
            let harmonic = if m == 0 || h < 1. {
                0.
            } else {
                (-0.5 * ((bin - h * hz) / (16. + bin * 0.012)).powi(2)).exp()
            };
            let mask = if anchor.is_empty() {
                harmonic
            } else {
                let affinity = a[j] / (mix[j] + a[j] + 1e-8);
                0.55 * harmonic + 0.45 * affinity
            };
            prev[j] = 0.32 * prev[j] + 0.68 * mask;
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
