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
    picks: usize,
    live: Option<Live>,
}
/// A quick rough track that runs about a second behind the player. `finish` does not use it.
#[derive(Default)]
struct Live {
    track: Track,
    /// Frame of the first value in `track`.
    from: usize,
    /// Frames read so far.
    read: usize,
    /// End of the last note given out.
    settled: usize,
}
impl Live {
    /// Frames read each time, extra frames after them, and frames before them for context.
    const HOP: usize = 200;
    const EDGE: usize = 60;
    const PAST: usize = 100;
    fn step(&mut self, buffer: &[f32], base: usize, out: &mut Vec<Event>) {
        let end = (base + buffer.len()) / 60;
        if end < self.read + Self::HOP + Self::EDGE {
            return;
        }
        let a = self.read.saturating_sub(Self::PAST).max(base.div_ceil(60));
        let goal = end - Self::EDGE;
        let part = track(&buffer[a * 60 - base..]);
        let span = self.read - a..goal - a;
        self.track
            .pitch
            .extend_from_slice(&part.pitch[span.clone()]);
        self.track.attack.extend_from_slice(&part.attack[span]);
        self.read = goal;
        for (x, y, m) in self.track.events() {
            let (x, y) = ((x + self.from).max(self.settled), y + self.from);
            // The last note may still be sounding. Break up a drone after ten seconds.
            if y + 8 > goal && y < x + 2000 {
                break;
            }
            if y > x + 2 {
                out.push((x, y, m));
                self.settled = y
            }
        }
        let quiet = self
            .track
            .pitch
            .iter()
            .rev()
            .take_while(|m| **m == 0)
            .count();
        if quiet > 40 {
            self.settled = self.settled.max(goal - 20)
        }
        let drop = self
            .settled
            .saturating_sub(self.from + 10)
            .min(self.track.pitch.len());
        self.track.pitch.drain(..drop);
        self.track.attack.drain(..drop);
        self.from += drop
    }
}
impl Session {
    /// Report up to `picks` candidates per window. Grouping always reads the first three.
    pub fn new(picks: usize, live: bool) -> Self {
        Session {
            picks,
            live: live.then(Live::default),
            ..Session::default()
        }
    }
    pub fn len(&self) -> usize {
        self.base + self.buffer.len()
    }
    fn consume(&mut self, db: Option<&Db>, last: bool) {
        let end = self.len();
        while self.next + 120000 <= end {
            if let Some(db) = db {
                let i = self.next - self.base;
                let (t, mut h) = db.identify(&self.buffer[i..i + 120000], self.picks.max(3));
                self.windows.push(json!({"start":self.next/60,"tuning_cents":t,"picks":h.iter().map(|v|v.json(db)).collect::<Vec<_>>()}));
                h.truncate(3);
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
            self.track.dip.extend_from_slice(&part.dip[first..after]);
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
        let mut notes = vec![];
        for chunk in x.chunks(12000) {
            self.buffer.extend_from_slice(chunk);
            if let Some(live) = &mut self.live {
                live.step(&self.buffer, self.base, &mut notes)
            }
            self.consume(db, false)
        }
        let mut out = json!({"samples":self.len(),"windows":&self.windows[pos..]});
        if self.live.is_some() {
            out["notes"] = json!(notes)
        }
        Ok(out)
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
            json!({"frame_ms":5,"samples":self.len(),"windows":self.windows,"groups":groups,"timeline":timeline,"events":events,"ornaments":marks,"strikes":self.track.strikes(),"pulse_frames":clock,"phrases":phrases,"block_tuning_cents":self.tune}),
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
