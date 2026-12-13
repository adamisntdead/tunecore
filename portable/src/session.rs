use crate::{align, db::*, melody::*, search::Hit};
use serde_json::{json, Value};

#[derive(Default)]
pub struct Session {
    buffer: Vec<f32>,
    base: usize,
    next: usize,
    tracked: usize,
    track: Track,
    rows: Vec<Vec<Hit>>,
    windows: Vec<Value>,
    tune: Vec<f32>,
}
impl Session {
    pub fn len(&self) -> usize {
        self.base + self.buffer.len()
    }
    fn consume(&mut self, db: Option<&Db>, last: bool) {
        let end = self.len();
        while self.next + 120000 <= end {
            if let Some(db) = db {
                let i = self.next - self.base;
                let (t, h) = db.identify(&self.buffer[i..i + 120000]);
                self.windows.push(json!({"start":self.next/60,"tuning_cents":t,"picks":h.iter().map(|v|v.json(db)).collect::<Vec<_>>()}));
                self.rows.push(h)
            }
            self.next += 60000;
        }
        while self.tracked + 156000 <= end || (last && self.tracked < end) {
            let a = self.tracked.saturating_sub(12000);
            let b = end.min(self.tracked + 144000);
            let part = track(&self.buffer[a - self.base..end.min(b + 12000) - self.base]);
            let first = (self.tracked - a) / 60;
            let after = (b - a).div_ceil(60);
            self.track
                .pitch
                .extend_from_slice(&part.pitch[first..after]);
            self.track
                .attack
                .extend_from_slice(&part.attack[first..after]);
            self.tune.push(part.tuning);
            self.tracked = b;
        }
        let keep = self.tracked.saturating_sub(12000).min(self.next);
        self.buffer.drain(..keep - self.base);
        self.base = keep;
    }
    pub fn push(&mut self, db: Option<&Db>, x: &[f32]) -> Res<Value> {
        if self.len() + x.len() > 12000 * 3600 * 6 {
            return Err("session_limit");
        }
        let pos = self.windows.len();
        for chunk in x.chunks(12000) {
            self.buffer.extend_from_slice(chunk);
            self.consume(db, false)
        }
        Ok(json!({"samples":self.len(),"windows":&self.windows[pos..]}))
    }
    pub fn finish(mut self, db: Option<&Db>) -> Res<Value> {
        if self.len() < 12000 {
            return Err("short");
        }
        self.consume(db, true);
        let events = self.track.events();
        let (marks, clock) = self.track.gestures();
        let mut groups = vec![];
        if let Some(db) = db {
            if events.len() >= 5 {
                groups = align::runs(db, &self.rows, &self.track.pitch)
            }
        }
        let mut timeline = vec![];
        let mut pos = 0;
        let end = self.len().div_ceil(60);
        for (i, g) in groups.iter().enumerate() {
            let start = g["start"].as_u64().unwrap() as usize;
            if start > pos {
                timeline.push(json!({"start":pos,"end":start,"state":"unassigned"}))
            }
            pos = g["end"].as_u64().unwrap() as usize;
            timeline.push(json!({"start":start,"end":pos,"state":g["decision"],"group":i}));
        }
        if pos < end {
            timeline.push(json!({"start":pos,"end":end,"state":"unassigned"}))
        }
        let phrases = motifs(&self.track.pitch, &clock);
        Ok(
            json!({"frame_ms":5,"samples":self.len(),"windows":self.windows,"groups":groups,"timeline":timeline,"events":events,"ornaments":marks,"pulse_frames":clock,"phrases":phrases,"block_tuning_cents":self.tune}),
        )
    }
}
// Limit comparisons to a local neighbourhood. Keep representative pairs by score.
fn motifs(p: &[u8], clock: &[f32]) -> Vec<Value> {
    let mut positions = vec![];
    let mut t = 0.;
    while (t as usize) < p.len() {
        positions.push(t as usize);
        t += clock[t as usize / 200] * 0.5
    }
    let mut found = vec![];
    for i in (0..positions.len().saturating_sub(132)).step_by(8) {
        let v: [u8; 64] = std::array::from_fn(|j| p[positions[i + j]]);
        if v.iter().filter(|&&m| m > 0).count() < 58
            || v.windows(2).filter(|r| r[0] != r[1]).count() < 12
        {
            continue;
        }
        let mut best = (0, 0);
        for k in i + 68..(i + 1600).min(positions.len() - 64) {
            let mut n = 0;
            for j in 0..64 {
                let m = p[positions[k + j]];
                if m > 0 && v[j] > 0 && m % 12 == v[j] % 12 {
                    n += 1
                }
            }
            if n > best.0 {
                best = (n, k)
            }
        }
        if best.0 >= 30 {
            found.push((best.0, i, best.1))
        }
    }
    found.sort_unstable_by(|a, b| b.cmp(a));
    let mut used = vec![];
    let mut out = vec![];
    for (n, i, k) in found {
        if used.iter().any(|&a| i.abs_diff(a).min(k.abs_diff(a)) < 50) {
            continue;
        }
        used.extend([i, k]);
        out.push(json!([
            n as f32 / 64.,
            positions[i],
            positions[i + 64],
            positions[k],
            positions[k + 64]
        ]));
        if out.len() == 12 {
            break;
        }
    }
    out
}
