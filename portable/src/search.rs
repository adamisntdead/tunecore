use crate::{audio::*, db::*};
use serde_json::{json, Value};
#[derive(Clone, Copy, Debug, Default)]
pub struct Hit {
    pub id: usize,
    pub shift: i32,
    pub score: f32,
}
impl Hit {
    pub fn json(&self, db: &Db) -> Value {
        let mut v = db.settings[self.id].info();
        v["shift"] = json!(self.shift);
        v["score"] = json!((self.score * 1000.).round() / 1000.);
        v
    }
}
fn align(q: &[Row], notes: &[u8], k: u8) -> f32 {
    let mut row: Vec<_> = (0..=q.len()).map(|i| -0.42 * i as f32).collect();
    let mut best = f32::NEG_INFINITY;
    for &p in notes {
        let c = ((p + k) % 12) as usize;
        let (mut diag, mut left) = (0., 0.);
        for (v, x) in row[1..].iter_mut().zip(q) {
            let prev = *v;
            left = (diag + x[c]).max(left - 0.42).max(prev - 0.42);
            *v = left;
            diag = prev;
        }
        best = best.max(left);
    }
    best / (q.len() as f32).sqrt()
}
fn elastic(x: &[Row], notes: &[u8], k: u8) -> f32 {
    let w = notes.len() + 1;
    let mut dp = vec![-1e5f32; 7 * w];
    let mut em = vec![0.; 7 * w];
    dp[..w].fill(0.);
    let pc: Vec<_> = notes.iter().map(|p| ((p + k) % 12) as usize).collect();
    for (i, v) in x.iter().enumerate() {
        let t = i + 1;
        let (cur, prev) = (t % 7 * w, i % 7 * w);
        for (a, &c) in pc.iter().enumerate() {
            let j = a + 1;
            em[cur + j] = em[prev + j] + v[c];
            dp[cur + j] = dp[prev + j] - 0.125;
        }
        for d in 2..=6.min(t) {
            let old = (t + 7 - d) % 7 * w;
            let fee = 0.053 * (d as f32 - 4.).powi(2);
            for j in 1..w {
                dp[cur + j] = dp[cur + j].max(dp[old + j - 1] + em[cur + j] - em[old + j] - fee)
            }
        }
        for j in 2..w {
            dp[cur + j] = dp[cur + j].max(dp[cur + j - 1] - 0.46)
        }
    }
    let i = x.len() % 7 * w;
    dp[i + 1..i + w]
        .iter()
        .copied()
        .fold(f32::NEG_INFINITY, f32::max)
        * 4.
        / x.len() as f32
}
fn top(rows: &mut Vec<Hit>, n: usize) {
    let cmp = |a: &Hit, b: &Hit| b.score.total_cmp(&a.score).then(a.id.cmp(&b.id));
    if rows.len() > n {
        rows.select_nth_unstable_by(n, cmp);
        rows.truncate(n)
    }
    rows.sort_unstable_by(cmp)
}
impl Db {
    fn propose(&self, q: &[Row], scores: &mut [Hit]) {
        let m = q.len();
        let melody: Vec<_> = q
            .iter()
            .map(|v| (0..12).max_by(|&a, &b| v[a].total_cmp(&v[b])).unwrap() as u8)
            .collect();
        let mut approx = vec![
            Hit {
                score: -1000.,
                ..Hit::default()
            };
            scores.len()
        ];
        let mut seen = vec![];
        for (j, w) in melody.windows(5).enumerate() {
            for (id, pos) in self.hits(shape(w)) {
                let s = &self.settings[id];
                let k = (w[0] + 12 - self.notes[pos]) % 12;
                let lo = j.saturating_sub(pos - s.start);
                let hi = m.min(s.end - pos + j);
                if hi - lo < 26.min(m) {
                    continue;
                }
                let idx = pos + lo - j;
                let z = q[lo..hi]
                    .iter()
                    .zip(&self.notes[idx..idx + hi - lo])
                    .map(|(r, &p)| r[((p + k) % 12) as usize])
                    .sum::<f32>()
                    / ((hi - lo) as f32).sqrt();
                if z > approx[id].score {
                    if approx[id].score == -1000. {
                        seen.push(id)
                    }
                    approx[id] = Hit {
                        id,
                        score: z,
                        shift: k as i32,
                    }
                }
            }
        }
        let mut best: Vec<_> = seen.iter().map(|&i| approx[i]).collect();
        top(&mut best, 42);
        for h in best {
            let s = &self.settings[h.id];
            let score = align(q, &self.notes[s.start..s.end], h.shift as u8);
            if score > scores[h.id].score {
                scores[h.id] = Hit { score, ..h }
            }
        }
    }
    pub fn identify(&self, x: &[f32]) -> (f32, Vec<Hit>) {
        if x.len() != 120000 || x.iter().all(|v| v.abs() < 1e-6) {
            return (0., vec![]);
        }
        let (c, flux, t) = sense(x);
        let mut hits = vec![];
        for step in rates(&c, &flux) {
            if hits.iter().any(|h: &Hit| h.score >= 1.12) {
                break;
            }
            let mut scores = vec![
                Hit {
                    score: -1000.,
                    ..Hit::default()
                };
                self.settings.len()
            ];
            for phase in [0., 0.333, 0.667] {
                self.propose(&sample(&c, step, Some(phase)), &mut scores)
            }
            scores.retain(|v| v.score > -999.);
            top(&mut scores, 14);
            let fine = sample(&c, step, None);
            for h in scores {
                let s = &self.settings[h.id];
                let score = elastic(&fine, &self.notes[s.start..s.end], h.shift as u8)
                    + 0.20 * h.score / (fine.len() as f32 * 0.25).sqrt();
                hits.push(Hit {
                    shift: (h.shift + 5) % 12 - 5,
                    score,
                    ..h
                })
            }
        }
        hits.sort_by(|a, b| b.score.total_cmp(&a.score));
        let mut ids = Vec::new();
        hits.retain(|h| {
            let tid = self.settings[h.id].tid;
            if ids.contains(&tid) {
                false
            } else {
                ids.push(tid);
                true
            }
        });
        hits.truncate(3);
        (t * 100., hits)
    }
}
