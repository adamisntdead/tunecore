//! Phase-table windowed-sinc downsampler. Integer clock prevents cumulative drift.
use crate::db::Res;
pub struct Rate {
    hz: usize,
    base: usize,
    next: u64,
    buffer: Vec<f32>,
    bank: Vec<[f32; 65]>,
}
impl Rate {
    pub fn new(hz: usize) -> Res<Self> {
        if !(12000..=96000).contains(&hz) {
            return Err("rate");
        }
        let bank = if hz == 12000 {
            vec![]
        } else {
            (0..256)
                .map(|p| {
                    let cutoff = 10800. / hz as f64;
                    let mut w: [f32; 65] = std::array::from_fn(|i| {
                        let x = i as f64 - 32. - p as f64 / 256.;
                        let a = std::f64::consts::PI * x;
                        let v = if x == 0. {
                            cutoff
                        } else {
                            (cutoff * a).sin() / a
                        };
                        (v * (0.5 + 0.5 * (a / 33.).cos())) as f32
                    });
                    let total = w.iter().sum::<f32>();
                    for t in &mut w {
                        *t /= total
                    }
                    w
                })
                .collect()
        };
        Ok(Self {
            hz,
            base: 0,
            next: 0,
            buffer: vec![],
            bank,
        })
    }
    // Check before changing filter state, including samples held for lookahead.
    pub fn can_append(&self, n: usize) -> bool {
        self.base + self.buffer.len() + n <= self.hz * 21600
    }
    pub fn convert(&mut self, x: &[f32], last: bool) -> Vec<f32> {
        if self.hz == 12000 {
            self.base += x.len();
            return x.to_vec();
        }
        self.buffer.extend_from_slice(x);
        let end = self.base + self.buffer.len();
        let mut out = vec![];
        loop {
            let i = (self.next / 12000) as usize;
            if i >= end || !last && i + 32 >= end {
                break;
            }
            let phase = (self.next % 12000 * 256 / 12000) as usize;
            let mut v = 0.;
            for (k, &a) in self.bank[phase].iter().enumerate() {
                if i + k >= self.base + 32 && i + k < end + 32 {
                    v += a * self.buffer[i + k - self.base - 32]
                }
            }
            out.push(v);
            self.next += self.hz as u64;
        }
        let keep = ((self.next / 12000) as usize).saturating_sub(32).min(end);
        self.buffer.drain(..keep - self.base);
        self.base = keep;
        out
    }
}
