//! Tracked events to readable ABC. A beam search places notes on a metrical grid while a Kalman
//! filter follows the tempo. Rhythm and melody statistics come from tools/train_notation.mjs.
use crate::{db::Res, melody::Event, music};
use serde_json::{json, Value};

/// Grid units per quaver. Halves are 3, triplet steps are 4 or 2.
const U: i64 = 6;
struct Class {
    dance: &'static str,
    metre: &'static str,
    bar: usize,
    compound: bool,
    pulse: f32,
    swing: &'static [f32],
}
const fn class(
    dance: &'static str,
    metre: &'static str,
    bar: usize,
    compound: bool,
    pulse: f32,
    swing: &'static [f32],
) -> Class {
    Class {
        dance,
        metre,
        bar,
        compound,
        pulse,
        swing,
    }
}
/// Order matches CLASS in the trainer. Pulse is a typical quaver in 5 ms frames.
const CLASSES: [Class; 12] = [
    class("reel", "4/4", 8, false, 31., &[0., 0.18]),
    class("jig", "6/8", 6, true, 36., &[0.]),
    class("hornpipe", "4/4", 8, false, 37., &[0.15, 0.36]),
    class("polka", "2/4", 4, false, 43., &[0.]),
    class("waltz", "3/4", 6, false, 43., &[0., 0.2]),
    class("slip jig", "9/8", 9, true, 36., &[0.]),
    class("slide", "12/8", 12, true, 31., &[0.]),
    class("march", "4/4", 8, false, 46., &[0.]),
    class("barndance", "4/4", 8, false, 37., &[0.1, 0.33]),
    class("strathspey", "4/4", 8, false, 41., &[0.]),
    class("mazurka", "3/4", 6, false, 40., &[0.05, 0.3]),
    class("three-two", "3/2", 12, false, 35., &[0.]),
];
const MODES: [(&str, usize); 4] = [("major", 0), ("minor", 9), ("dorian", 2), ("mixolydian", 7)];
static MODEL: &[u8; HEAD + 4 * (KEYS + 12 * VIEWS)] = include_bytes!("metre.bin");
/// Bytes of counted tables. Fitted weights follow as little endian floats.
const HEAD: usize = 14848;
/// Key weights, 4 kinds of evidence before the bars are known and 7 after, by mode and pitch class.
const KEYS: usize = 11 * 48;
/// Evidence for a bar line position.
const VIEWS: usize = 20;
#[cfg(feature = "train")]
pub static TRIAL: std::sync::RwLock<Vec<f32>> = std::sync::RwLock::new(vec![]);
fn weight(i: usize) -> f32 {
    #[cfg(feature = "train")]
    if let Some(&x) = TRIAL.read().ok().and_then(|v| v.get(i).copied()).as_ref() {
        return x;
    }
    let i = HEAD + 4 * i;
    f32::from_le_bytes([MODEL[i], MODEL[i + 1], MODEL[i + 2], MODEL[i + 3]])
}
fn cost(i: usize) -> f32 {
    MODEL[i] as f32 / 20.
}
fn lift(i: usize) -> f32 {
    (MODEL[i] as f32 - 128.) / 40.
}
fn rhythm(c: usize, q: usize, k: usize) -> f32 {
    cost(12 + (c * 12 + q) * 25 + k)
}
fn degree(c: usize, q: usize, pc: usize) -> f32 {
    lift(3612 + (c * 12 + q) * 12 + pc)
}
fn leap(c: usize, q: usize, a: u8, b: u8) -> f32 {
    let d = b as i32 - a as i32;
    let k = match d.abs() {
        0 => 0,
        1 | 2 => 1,
        3..=5 => 3,
        _ => 5,
    } + usize::from(d < 0);
    lift(5340 + (c * 12 + q) * 7 + k)
}
fn first(c: usize, q: usize) -> f32 {
    cost(6348 + c * 12 + q)
}

#[derive(Clone, Copy)]
struct Note {
    a: usize,
    b: usize,
    m: u8,
    roll: bool,
    /// Costs of starting here and of holding the last note, where the same pitch may be struck again.
    cue: Option<(f32, f32)>,
    /// Chance that the sound says otherwise about where this note begins or whether it is held.
    doubt: f32,
}
/// Drop stretches of room noise, chat and tuning, which track as short notes with wild leaps.
fn tidy(events: Vec<Event>) -> Vec<Event> {
    const SWITCH: f32 = 7.;
    let mut score = [0f32, 0.];
    let mut back: Vec<[bool; 2]> = vec![];
    for (i, &(a, b, m)) in events.iter().enumerate() {
        // How much more this note looks like music than noise.
        let d = ((b - a) as f32).ln();
        let bell = |x: f32| (d - x).powi(2) / 0.72;
        let mut x = if d > 3.5 { 1.7 } else { bell(2.3) - bell(3.45) };
        if i > 0 && a < events[i - 1].1 + 100 {
            x += match m.abs_diff(events[i - 1].2) {
                0..=2 => 1.5,
                3..=5 => 0.6,
                6..=9 => -0.5,
                12 => 0.,
                10..=13 => -1.,
                _ => -2.5,
            }
        }
        let x = x.clamp(-2.5, 2.5) / 2.;
        let from = [score[1] - SWITCH > score[0], score[0] - SWITCH > score[1]];
        back.push(from);
        score = [
            score[0].max(score[1] - SWITCH) - x,
            score[1].max(score[0] - SWITCH) + x,
        ]
    }
    let mut on = usize::from(score[1] >= score[0]);
    let mut keep = vec![false; events.len()];
    for i in (0..events.len()).rev() {
        keep[i] = on == 1;
        if back[i][on] {
            on = 1 - on
        }
    }
    if keep.iter().filter(|k| **k).count() < 4 {
        return events;
    }
    events
        .into_iter()
        .zip(keep)
        .filter(|e| e.1)
        .map(|e| e.0)
        .collect()
}
// Undo tracker mistakes that no player would write down.
fn clean(events: &[Event], rolls: &[(usize, usize, u8)], quaver: f32) -> Vec<Note> {
    let short = |n: &Note, x: f32| ((n.b - n.a) as f32) < x * quaver;
    let mut v: Vec<Note> = events
        .iter()
        .map(|&(a, b, m)| Note {
            a,
            b,
            m,
            roll: false,
            cue: None,
            doubt: 0.,
        })
        .collect();
    let mut out: Vec<Note> = vec![];
    let mut i = 0;
    while i < v.len() {
        let n = v[i];
        let next = v.get(i + 1).copied();
        if let Some(last) = out.last_mut() {
            let same = |x: u8| x != last.m && x % 12 == last.m % 12;
            if same(n.m) && short(&n, 0.45) && n.a <= last.b + 4 {
                last.b = n.b;
                if let Some(z) = next.filter(|z| z.m == last.m && z.a <= n.b + 4) {
                    last.b = z.b;
                    i += 1
                }
                i += 1;
                continue;
            }
        }
        if let Some(z) = next {
            if z.m != n.m && z.m % 12 == n.m % 12 && short(&n, 0.45) && z.a <= n.b + 4 {
                v[i + 1].a = n.a;
                i += 1;
                continue;
            }
        }
        out.push(n);
        i += 1
    }
    // A note an octave out leaves two large leaps that both vanish when it moves.
    for i in 1..out.len().saturating_sub(1) {
        let (a, m, b) = (out[i - 1].m as i32, out[i].m as i32, out[i + 1].m as i32);
        let size = |x: i32| (x - a).abs() + (x - b).abs();
        for x in [m - 12, m + 12] {
            if (m - a).signum() == (m - b).signum()
                && (m - a).abs().min((m - b).abs()) >= 8
                && size(m) - size(x) >= 14
                // Leaps of an exact octave are part of the music.
                && x != a
                && x != b
                && (1..=127).contains(&x)
            {
                out[i].m = x as u8;
                break;
            }
        }
    }
    // Fold rolls into the long note a player writes.
    let mut v: Vec<Note> = vec![];
    let mut i = 0;
    while i < out.len() {
        let n = out[i];
        let mut k = 1;
        if let Some(r) = rolls.iter().find(|r| r.2 == n.m && r.0.abs_diff(n.a) <= 12) {
            while i + k < out.len() && out[i + k].b <= r.1 + 4 {
                k += 1
            }
        }
        if let [p, u, m, l, z, ..] = out[i..] {
            if k < 5
                && p.m == m.m
                && m.m == z.m
                && (1..=5).contains(&u.m.saturating_sub(m.m))
                && (1..=5).contains(&m.m.saturating_sub(l.m))
                && short(&u, 0.5)
                && short(&l, 0.5)
                && !short(&z, 0.3)
                && (l.b - p.a) as f32 > 1.1 * quaver
                && ((z.b - p.a) as f32) < 3.8 * quaver
            {
                k = 5
            }
        }
        v.push(Note {
            b: out[i + k - 1].b,
            roll: k >= 4,
            ..n
        });
        i += k
    }
    v
}

/// Cut notes wherever the same pitch may have been struck again, so that the search can decide.
fn cut(notes: Vec<Note>, strikes: &[(usize, f32)]) -> Vec<Note> {
    let cue = |x: f32| {
        let odds = (knob(7) * x + knob(8)).clamp(-12., 12.);
        Some(((-odds).exp().ln_1p(), odds.exp().ln_1p()))
    };
    let mut out: Vec<Note> = Vec::with_capacity(notes.len() + strikes.len());
    for mut n in notes {
        let from = strikes.partition_point(|s| s.0 < n.a);
        let inside = &strikes[from..strikes.partition_point(|s| s.0 < n.b).max(from)];
        if let (Some(l), Some(s)) = (out.last(), inside.first()) {
            if l.m == n.m && l.b == n.a && s.0 == n.a {
                n.cue = cue(s.1)
            }
        }
        if !n.roll {
            for &(t, x) in inside {
                if t >= n.a + 10 && t + 10 <= n.b && x > knob(9) {
                    out.push(Note { b: t, ..n });
                    n.a = t;
                    n.cue = cue(x)
                }
            }
        }
        out.push(n)
    }
    out
}
/// Rejoin the cuts that were not used.
fn join(notes: &[Note], places: &[Place]) -> (Vec<Note>, Vec<Place>) {
    let mut out: (Vec<Note>, Vec<Place>) = Default::default();
    for (n, p) in notes.iter().zip(places) {
        match out.0.last_mut() {
            Some(l) if n.cue.is_some() && p.at.is_none() && l.m == n.m => {
                l.b = n.b;
                l.doubt = l.doubt.max(n.cue.map_or(0., |c| 1. - (-c.1).exp()))
            }
            _ => {
                out.0.push(Note {
                    doubt: n.cue.map_or(0., |c| 1. - (-c.0).exp()),
                    ..*n
                });
                out.1.push(*p)
            }
        }
    }
    out
}

#[derive(Clone, Copy)]
struct State {
    score: f32,
    /// Time of the last grid point, frames per quaver, and their covariance.
    t: f64,
    v: f32,
    ptt: f32,
    ptv: f32,
    pvv: f32,
    /// Position in the bar in grid units.
    pos: u8,
    kind: u8,
    pitch: u8,
    /// Start of a run of grace notes that touch the next note.
    pend: i32,
    parent: u16,
    /// Grid units since the previous placed note. 0 skips this note, RESET starts a new phrase.
    step: u16,
}
const RESET: u16 = 999;
/// Constants under trial, after the weights.
fn knob(i: usize) -> f32 {
    #[cfg(feature = "train")]
    if let Some(&x) = TRIAL
        .read()
        .ok()
        .and_then(|v| v.get(KEYS + 12 * VIEWS + i).copied())
        .as_ref()
    {
        return x;
    }
    [0., 8., 0.2, 3.5, 1.6, 0.02, 0.02, 1., 0.5, -2.5][i]
}
// Kinds of grid point.
const INT: u8 = 0;
const HALF: u8 = 1;
const T1: u8 = 2;
const T2: u8 = 3;
const U1: u8 = 4;
const U2: u8 = 5;

#[derive(Clone, Copy)]
struct Place {
    /// Absolute grid position within a phrase, None for grace notes and splits.
    at: Option<i64>,
    kind: u8,
    reset: bool,
    v: f32,
}
/// A metre, a swing and the grid the search found for them.
struct Reading {
    c: usize,
    swing: f32,
    score: f32,
    places: Vec<Place>,
}
struct Plan<'a> {
    /// Expected bar position of the opening notes in quavers.
    anchor: &'a [Option<usize>],
    c: usize,
    swing: f32,
    tonic: Option<u8>,
    pickup: Option<usize>,
    /// Quaver estimates by second, possibly half or double.
    pulse: &'a [f32],
    beam: usize,
}
fn spread(e: f32, s: f32) -> f32 {
    2.5 * (1. + e * e / (4. * s)).ln() + 0.5 * (s / 9.).ln()
}
/// Best score and one place per note.
fn decode(notes: &[Note], p: &Plan) -> (f32, Vec<Place>) {
    const TEMPI: usize = 64;
    let k = &CLASSES[p.c];
    let bar = k.bar * U as usize;
    let mut out: Vec<Place> = vec![];
    let mut layers: Vec<Vec<State>> = vec![];
    let mut slot = vec![(0u32, 0u32); bar * 6 * TEMPI];
    let mut stamp = 0;
    let mut now: Vec<State> = vec![];
    let mut skipped = 0.;
    let mut total = 0.;
    for (i, n) in notes.iter().enumerate() {
        let len = (n.b - n.a) as f32;
        let gap = if i > 0 { n.a - notes[i - 1].b } else { 0 };
        let mut next: Vec<State> = Vec::with_capacity(now.len() * 6 + 300);
        // A given pickup is counted from the first note.
        if i < if p.pickup.is_some() { 1 } else { 3 } {
            for j in 0..36 {
                let v = 14. * 1.066f32.powi(j);
                let mut fee = skipped + 0.5 * ((v / k.pulse).ln() / 0.3).powi(2);
                if let Some(&u) = p.pulse.get(n.a / 200) {
                    let r = (v / u).log2();
                    let off = (r - r.round().clamp(-1., 1.)).abs();
                    fee += (off / 0.12).powi(2).min(9.) * 0.22 + 0.5 * r.abs().min(1.)
                }
                for q in 0..k.bar {
                    if p.pickup.is_some_and(|x| (k.bar - x) % k.bar != q) {
                        continue;
                    }
                    next.push(State {
                        score: -fee
                            - first(p.c, q)
                            - 0.4 * i as f32
                            - match p.anchor.get(i) {
                                Some(Some(x)) if *x != q => 6.,
                                _ => 0.,
                            },
                        t: n.a as f64
                            - if !k.compound && q % 2 == 1 {
                                (p.swing * v) as f64
                            } else {
                                0.
                            },
                        v,
                        ptt: 12.,
                        ptv: 0.,
                        pvv: (0.05 * v).powi(2),
                        pos: (q * U as usize) as u8,
                        kind: INT,
                        pitch: n.m,
                        pend: -1,
                        parent: u16::MAX,
                        step: RESET,
                    })
                }
            }
            skipped += 1.5 + 0.12 * len
        }
        let clock = p.pulse.get(n.a / 200).copied();
        for (j, s) in now.iter().enumerate() {
            let parent = j as u16;
            // Lean on the expected speed, so that a bad start does not last.
            let mut drag = knob(5) * ((s.v / k.pulse).ln() / 0.3).powi(2).min(12.);
            if let Some(u) = clock {
                let r = (s.v / u).log2();
                let off = (r - r.round().clamp(-1., 1.)).abs();
                drag += knob(6) * (off / 0.12).powi(2).min(9.)
            }
            let x = len / s.v;
            // Leave this note out of the grid.
            let split = n.m == s.pitch;
            let fee = if let (true, Some(c)) = (split, n.cue) {
                c.1
            } else if split {
                knob(3) + knob(4) * x
            } else {
                1.6 + 9. * (x - 0.22).max(0.)
            };
            if fee < 12. {
                let grace = !split && gap <= 4;
                next.push(State {
                    score: s.score - fee - drag,
                    parent,
                    step: 0,
                    pend: if !grace {
                        -1
                    } else if s.pend >= 0 {
                        s.pend
                    } else {
                        n.a as i32
                    },
                    ..*s
                })
            }
            let q = s.pos as i64 / U;
            let touch = gap <= 4 && s.pend >= 0;
            let mut place = |step: i64, kind: u8, fee: f32| {
                let pos = (s.pos as i64 + step) % bar as i64;
                let q2 = (pos / U) as usize;
                let d = step as f32 / U as f32;
                let odd = if !k.compound && kind == INT && q2 % 2 == 1 {
                    p.swing * s.v
                } else {
                    0.
                };
                let want = s.t + (d * s.v + odd) as f64;
                let mut e = (n.a as f64 - want) as f32;
                let mut fee = fee;
                if touch {
                    let z = (s.pend as f64 - want) as f32;
                    if z.abs() < e.abs() {
                        e = z;
                        // Equal halves of a quaver are two semiquavers, not a grace note.
                        let part = (n.a as f32 - s.pend as f32) / (n.b as f32 - s.pend as f32);
                        fee += knob(0) * (part - 0.3).max(0.)
                    } else {
                        // A short note before the beat was probably meant.
                        fee += knob(1) * ((n.a as f32 - s.pend as f32) / s.v - knob(2)).max(0.)
                    }
                }
                let pvv = s.pvv + (0.011 * s.v).powi(2) * d;
                let ptt = s.ptt + 2. * d * s.ptv + d * d * s.pvv + 0.4;
                let ptv = s.ptv + d * s.pvv;
                let r = 7. + (0.075 * s.v).powi(2);
                let z = ptt + r;
                let miss = spread(e, z);
                if miss + fee > 16. {
                    return;
                }
                let robust = 1. / (1. + e * e / (9. * z));
                let (a, b) = (ptt / z * robust, ptv / z * robust);
                let mut tune = 0.;
                if kind == INT {
                    if p.anchor.get(i).is_some_and(|x| x.is_some_and(|x| x != q2)) {
                        tune -= 0.5
                    }
                    tune += 0.6 * leap(p.c, q2, s.pitch, n.m);
                    if let Some(t) = p.tonic {
                        tune += 0.5 * degree(p.c, q2, (n.m + 24 - t) as usize % 12)
                    }
                }
                let tiny = if x < 0.3 && kind < U1 { 2.5 } else { 0. };
                next.push(State {
                    score: s.score - miss - fee - tiny - drag - n.cue.map_or(0., |c| c.0) + tune,
                    t: s.t + (d * s.v + a * e) as f64,
                    v: (s.v + b * e).clamp(10., 160.),
                    ptt: ptt * (1. - a),
                    ptv: ptv * (1. - a),
                    pvv: (pvv - b * ptv).max(1e-3),
                    pos: pos as u8,
                    kind,
                    pitch: n.m,
                    pend: -1,
                    parent,
                    step: step as u16,
                })
            };
            let fee = |j: usize| rhythm(p.c, q as usize, j);
            match s.kind {
                INT | T2 | U2 => {
                    if s.kind == T2 {
                        place(4, INT, 0.)
                    } else if s.kind == U2 {
                        place(2, INT, 0.)
                    } else {
                        let guess = ((n.a as f64 - s.t) as f32 / s.v).clamp(0., 400.);
                        let lo = (guess - 0.9).ceil().max(1.) as i64;
                        for d in lo..=(guess + 0.9) as i64 {
                            let far = if d > 16 { 2. + 0.05 * d as f32 } else { 0. };
                            place(d * U, INT, fee(d.min(16) as usize - 1) + far)
                        }
                        if guess < 1.2 {
                            place(3, HALF, fee(16));
                            let room = if k.compound { q % 3 < 2 } else { q % 2 == 0 };
                            if room {
                                place(4, T1, fee(19))
                            }
                            place(2, U1, fee(20))
                        }
                        if (0.9..2.2).contains(&guess) {
                            place(9, HALF, fee(17))
                        }
                        if (1.9..8.).contains(&guess) {
                            place((guess - 0.5).round() as i64 * U + 3, HALF, fee(18) + 1.)
                        }
                    }
                }
                HALF => {
                    let guess = ((n.a as f64 - s.t) as f32 / s.v).clamp(0., 400.);
                    if guess < 1.3 {
                        place(3, INT, fee(21));
                        place(6, HALF, fee(22))
                    }
                    let d = (guess - 0.5).round().max(1.) as i64;
                    place(d * U + 3, INT, fee(if d == 1 { 23 } else { 24 }))
                }
                T1 => place(4, T2, 0.),
                _ => place(2, U2, 0.),
            }
        }
        // A stumble, a silence or the next tune of a set may restart the bar.
        if i >= 3 {
            let best = now
                .iter()
                .enumerate()
                .filter(|(_, s)| ![T1, U1].contains(&s.kind))
                .max_by(|a, b| a.1.score.total_cmp(&b.1.score));
            if let Some((j, s)) = best {
                let fee = if gap > 300 { 4. } else { 13. };
                let fresh = clock.map_or([0.; 3], |u| [u, u * 2., u / 2.]);
                for (v, extra) in [(s.v, 0.), (fresh[0], 2.), (fresh[1], 3.), (fresh[2], 3.)] {
                    if !(10. ..=160.).contains(&v) {
                        continue;
                    }
                    let off = 0.5 * ((v / k.pulse).ln() / 0.3).powi(2);
                    for q in 0..k.bar {
                        next.push(State {
                            score: s.score - fee - extra - off - first(p.c, q),
                            t: n.a as f64
                                - if !k.compound && q % 2 == 1 {
                                    (p.swing * v) as f64
                                } else {
                                    0.
                                },
                            v,
                            ptt: 12.,
                            ptv: 0.,
                            pvv: (0.1 * v).powi(2),
                            pos: (q * U as usize) as u8,
                            kind: INT,
                            pitch: n.m,
                            pend: -1,
                            parent: j as u16,
                            step: RESET,
                        })
                    }
                }
            }
        }
        // One state per position and tempo, then the best few.
        stamp += 1;
        for (j, s) in next.iter().enumerate() {
            let tempo = (((s.v / 10.).ln() / 0.045) as usize).min(TEMPI - 1);
            let cell = &mut slot[(s.pos as usize * 6 + s.kind as usize) * TEMPI + tempo];
            if cell.0 != stamp || next[cell.1 as usize].score < s.score {
                *cell = (stamp, j as u32)
            }
        }
        let top = next
            .iter()
            .map(|s| s.score)
            .fold(f32::NEG_INFINITY, f32::max);
        let mut keep: Vec<State> = next
            .iter()
            .enumerate()
            .filter(|(j, s)| {
                let tempo = (((s.v / 10.).ln() / 0.045) as usize).min(TEMPI - 1);
                s.score > top - 15.
                    && slot[(s.pos as usize * 6 + s.kind as usize) * TEMPI + tempo].1 == *j as u32
            })
            .map(|(_, s)| *s)
            .collect();
        let width = if i < 12 { p.beam * 3 } else { p.beam };
        if keep.len() > width {
            keep.select_nth_unstable_by(width, |a, b| b.score.total_cmp(&a.score));
            keep.truncate(width)
        }
        total += top as f64;
        for s in &mut keep {
            s.score -= top
        }
        layers.push(keep.clone());
        now = keep;
        // Settle old notes so that hours of music fit in memory.
        if layers.len() >= 1024 {
            settle(&mut layers, &mut now, &mut out, 256)
        }
    }
    settle(&mut layers, &mut now, &mut out, 0);
    (total as f32, out)
}
// Trace back from the best state, write out all but the last `lag` notes and drop rival histories.
fn settle(layers: &mut Vec<Vec<State>>, now: &mut [State], out: &mut Vec<Place>, lag: usize) {
    let done = layers.len() - lag;
    let open = |s: &State| lag == 0 && [T1, U1].contains(&s.kind);
    let Some((mut j, _)) = now.iter().enumerate().max_by(|a, b| {
        let f = |s: &State| s.score - if open(s) { 50. } else { 0. };
        f(a.1).total_cmp(&f(b.1))
    }) else {
        return;
    };
    let mut path = vec![None; layers.len()];
    for i in (0..layers.len()).rev() {
        let s = layers[i][j];
        path[i] = Some((s, j));
        if s.parent == u16::MAX {
            break;
        }
        j = s.parent as usize
    }
    let mut at = out.iter().rev().find_map(|p| p.at).unwrap_or(0);
    for x in &path[..done] {
        let place = match x {
            Some((s, _)) if s.step > 0 => {
                let reset = s.step == RESET;
                at = if reset {
                    s.pos as i64
                } else {
                    at + s.step as i64
                };
                Place {
                    at: Some(at),
                    kind: s.kind,
                    reset,
                    v: s.v,
                }
            }
            _ => Place {
                at: None,
                kind: INT,
                reset: false,
                v: x.map_or(0., |s| s.0.v),
            },
        };
        out.push(place)
    }
    if lag == 0 {
        return;
    }
    let mut good = vec![false; layers[done - 1].len()];
    if let Some(Some((_, j))) = path.get(done - 1) {
        good[*j] = true
    }
    for layer in &mut layers[done..] {
        let alive: Vec<bool> = layer
            .iter()
            .map(|s| good.get(s.parent as usize) == Some(&true))
            .collect();
        for (s, &ok) in layer.iter_mut().zip(&alive) {
            if !ok {
                s.score = f32::NEG_INFINITY
            }
        }
        good = alive
    }
    // Indices into the newest layer must survive, so rivals stay but can never win.
    for (s, &ok) in now.iter_mut().zip(&good) {
        if !ok {
            s.score = -1e6
        }
    }
    layers.drain(..done);
}

/// Pitch class evidence for the key. The last three kinds need bar lines.
fn colours(notes: &[Note], places: Option<(&[Place], usize)>) -> [[f32; 12]; 7] {
    let mut h = [[0f32; 12]; 7];
    let mut lens: Vec<usize> = notes.iter().map(|n| n.b - n.a).collect();
    lens.sort_unstable();
    let mid = lens.get(lens.len() / 2).copied().unwrap_or(30) as f32;
    let (mut last, mut down) = (None, None);
    for (i, n) in notes.iter().enumerate() {
        let k = n.m as usize % 12;
        let x = (n.b - n.a) as f32 / mid;
        h[0][k] += x.min(4.);
        if x > 1.5 {
            h[2][k] += 1.;
            last = Some(k)
        }
        if let Some((p, bar)) = places {
            if let Some(at) = p[i].at {
                let q = at % (bar as i64 * U);
                if q == 0 {
                    h[4][k] += 1.;
                    down = Some(k)
                } else if q == bar as i64 * U / 2 || (bar == 9 && q % 18 == 0) {
                    h[6][k] += 1.
                }
            }
        }
    }
    for i in [0, 2, 4, 6] {
        let sum = h[i].iter().sum::<f32>();
        if sum > 0. {
            h[i] = h[i].map(|x| x / sum)
        }
    }
    h[1] = h[0].map(f32::sqrt);
    if let Some(k) = last.or(notes.last().map(|n| n.m as usize % 12)) {
        h[3][k] = 1.
    }
    if let Some(k) = down {
        h[5][k] = 1.
    }
    h
}
/// Tonic and mode index, best first.
fn keys(
    notes: &[Note],
    places: Option<(&[Place], usize)>,
    hint: Option<(u8, usize)>,
) -> Vec<(f32, u8, usize)> {
    let h = colours(notes, places);
    let (from, kinds) = if places.is_some() {
        (4 * 48, 7)
    } else {
        (0, 4)
    };
    let mut out = vec![];
    for t in 0..12u8 {
        for mode in 0..4 {
            let mut s = 0.;
            for (i, h) in h[..kinds].iter().enumerate() {
                for k in 0..12 {
                    s += h[(k + t as usize) % 12] * weight(from + (i * 4 + mode) * 12 + k)
                }
            }
            if let Some((x, m)) = hint {
                let home = |t: u8, m: usize| (t as usize + 12 - MODES[m].1) % 12;
                if home(x, m) == home(t, mode) {
                    s += 2.;
                    if x == t {
                        s += 3.
                    }
                }
            }
            out.push((s, t, mode))
        }
    }
    out.sort_by(|a, b| b.0.total_cmp(&a.0));
    out
}
/// Evidence for moving every bar line of a reading by each number of quavers.
fn views(notes: &[Note], g: &Reading, tonic: Option<u8>) -> Vec<[f32; VIEWS]> {
    struct Point {
        at: i64,
        m: u8,
        kind: u8,
        fresh: bool,
        step: i64,
    }
    let (c, k) = (g.c, &CLASSES[g.c]);
    let bar = k.bar as i64;
    let (notes, places) = join(notes, &g.places);
    let mut v: Vec<Point> = vec![];
    let (mut base, mut resets) = (0, 0.);
    for (n, p) in notes.iter().zip(&places) {
        let Some(at) = p.at else { continue };
        let fresh = p.reset;
        if let Some(l) = v.last_mut() {
            if fresh {
                base = (l.at - at).div_euclid(bar * U) * (bar * U) + bar * U;
                resets += 1.
            }
            l.step = if fresh { 0 } else { at + base - l.at }
        }
        v.push(Point {
            at: at + base,
            m: n.m,
            kind: p.kind,
            fresh,
            step: 0,
        })
    }
    if v.is_empty() {
        return vec![[0.; VIEWS]; k.bar];
    }
    let n = v.len() as f32;
    let scale = 1. / n.sqrt();
    // Pitch by quaver, held through long notes.
    let zero = v[0].at.div_euclid(U);
    let size = ((v[v.len() - 1].at.div_euclid(U) - zero) as usize + 1).min(8000);
    let mut cells = vec![0u8; size];
    for (i, p) in v.iter().enumerate() {
        let a = (p.at + U - 1).div_euclid(U) - zero;
        let b = v
            .get(i + 1)
            .map_or(a + 1, |x| (x.at + U - 1).div_euclid(U) - zero);
        for t in a..b.min(a + 16).min(size as i64) {
            cells[t as usize] = p.m
        }
    }
    let alike = |lag: usize| {
        let (mut hit, mut all) = (0., 0.);
        for t in 0..size.saturating_sub(lag) {
            if cells[t] > 0 && cells[t + lag] > 0 {
                all += 1.;
                hit += f32::from(u8::from(cells[t] == cells[t + lag]))
            }
        }
        if all < 8. {
            0.25
        } else {
            hit / all
        }
    };
    let usual = (1..=32).map(alike).sum::<f32>() / 32.;
    let echo = [1, 2, 4, 8].map(|n| alike(n * k.bar) - usual);
    // Where repeated material starts and stops.
    let mut turns = vec![];
    for (l, n) in [2, 4, 8, 16].into_iter().enumerate() {
        let lag = n * k.bar;
        let mut run = 0;
        for t in 0..size.saturating_sub(lag) {
            if cells[t] > 0 && cells[t] == cells[t + lag] {
                run += 1;
                if run == 5 && t > 4 {
                    turns.push((13552, l, t as i64 - 4 + zero))
                }
            } else {
                if run > 4 {
                    turns.push((14128, l, t as i64 + zero))
                }
                run = 0
            }
        }
    }
    let tempo = {
        let mut x: Vec<f32> = places
            .iter()
            .filter(|p| p.at.is_some())
            .map(|p| p.v)
            .collect();
        x.sort_by(f32::total_cmp);
        (x[x.len() / 2].max(1.) / k.pulse).ln()
    };
    (0..bar)
        .map(|r| {
            let mut f = [0f32; VIEWS];
            f[0] = g.score * scale;
            let mut phrase = [0f32; 8];
            let (mut long, mut downs) = (0., 0.);
            for (i, p) in v.iter().enumerate() {
                let q = (p.at.div_euclid(U) + r).rem_euclid(bar) as usize;
                let d = p.step;
                let kind = match (p.kind, d) {
                    (_, 0) => None,
                    (INT, 3) => Some(16),
                    (INT, 9) => Some(17),
                    (INT, 4) => Some(19),
                    (INT, 2) => Some(20),
                    (INT, d) if d % 6 == 0 => Some((d / 6).min(16) as usize - 1),
                    (INT, d) if d % 6 == 3 => Some(18),
                    (HALF, 3) => Some(21),
                    (HALF, 6) => Some(22),
                    (HALF, 9) => Some(23),
                    (HALF, _) => Some(24),
                    _ => None,
                };
                if let Some(j) = kind {
                    f[1] -= rhythm(c, q, j)
                }
                if p.kind != INT {
                    continue;
                }
                let len = d as f32 / U as f32;
                if q == 0 {
                    downs += 1.;
                    long += len.min(4.)
                }
                if i > 0 && !p.fresh {
                    f[3] += leap(c, q, v[i - 1].m, p.m)
                }
                let at = (c * 12 + q) * 8;
                let b = (p.at.div_euclid(U) + r).div_euclid(bar);
                let a = if len > 2. { 2 } else { usize::from(len > 1.) };
                let mut home = None;
                if let Some(t) = tonic {
                    let pc = (p.m + 24 - t) as usize % 12;
                    f[2] += degree(c, q, pc);
                    home = Some(match pc {
                        0 => 0,
                        7 => 1,
                        _ => 2,
                    })
                }
                for (j, x) in phrase.iter_mut().enumerate() {
                    let z = (at + (b + j as i64).rem_euclid(8) as usize) * 3;
                    if d > 0 {
                        *x += lift(6640 + z + a)
                    }
                    if let Some(h) = home {
                        *x += lift(10096 + z + h)
                    }
                }
            }
            for x in &mut f[1..4] {
                *x *= scale
            }
            let q0 = (v[0].at.div_euclid(U) + r).rem_euclid(bar) as usize;
            f[4] = -first(c, q0);
            let top = phrase.iter().copied().fold(f32::NEG_INFINITY, f32::max);
            f[5] = (top + phrase.iter().map(|x| (x - top).exp()).sum::<f32>().ln()) * scale;
            let mut count = [4f32; 2];
            for &(table, l, t) in &turns {
                let i = usize::from(table != 13552);
                f[6 + i] += lift(table + (c * 4 + l) * 12 + (t + r).rem_euclid(bar) as usize);
                count[i] += 1.
            }
            f[6] /= count[0].sqrt();
            f[7] /= count[1].sqrt();
            let z = v[v.len() - 1].at.div_euclid(U);
            f[8] = lift(14704 + c * 12 + (z + r).rem_euclid(bar) as usize);
            f[9] = if downs > 0. { long / downs } else { 0. } - downs / n * k.bar as f32;
            f[10..14].copy_from_slice(&echo);
            f[14] = tempo;
            f[15] = tempo * tempo * 4.;
            f[16] = resets * scale;
            f[17] = (notes.len() as f32 - n) * scale;
            f[18] = f32::from(u8::from(!k.compound && r % 2 == 1));
            f[19] = 1.;
            f
        })
        .collect()
}
/// Semitones from the relative major to each tonic, for modes a caller may name.
const NAMES: [(&str, i32); 9] = [
    ("major", 0),
    ("ionian", 0),
    ("minor", 9),
    ("aeolian", 9),
    ("dorian", 2),
    ("phrygian", 4),
    ("lydian", 5),
    ("mixolydian", 7),
    ("locrian", 11),
];
#[derive(Clone)]
struct Key {
    name: String,
    tonic: u8,
    /// Sharps in the signature, negative for flats.
    sharps: i32,
}
// Position on the line of fifths, C at 0.
fn fifths(letter: char, accidental: i32) -> i32 {
    "FCGDAEB".find(letter).unwrap_or(1) as i32 - 1 + 7 * accidental
}
fn named(s: &str) -> Option<(i32, usize, u8)> {
    let mut it = s.chars();
    let letter = it.next().filter(|c| ('A'..='G').contains(c))?;
    let rest = it.as_str();
    let (acc, rest) = match rest.as_bytes().first() {
        Some(b'#') => (1, &rest[1..]),
        Some(b'b') => (-1, &rest[1..]),
        _ => (0, rest),
    };
    let mode = NAMES
        .iter()
        .position(|n| n.0.eq_ignore_ascii_case(rest.trim()))?;
    let at = fifths(letter, acc);
    Some((at, mode, (at * 7).rem_euclid(12) as u8))
}
fn spell(at: i32) -> String {
    let letter = ['F', 'C', 'G', 'D', 'A', 'E', 'B'][(at + 1).rem_euclid(7) as usize];
    let acc = (at + 1).div_euclid(7);
    format!(
        "{letter}{}",
        if acc > 0 {
            "#".repeat(acc as usize)
        } else {
            "b".repeat(-acc as usize)
        }
    )
}
fn key(tonic: u8, mode: &str) -> Key {
    let off = NAMES.iter().find(|n| n.0 == mode).map_or(0, |n| n.1);
    // Major tonics sit at their own signature. 7 fifths per semitone, folded to at most six accidentals.
    let major = (tonic as i32 - off).rem_euclid(12);
    let sharps = (major * 7 + 5).rem_euclid(12) - 5;
    let at = sharps + (off * 7 + 5).rem_euclid(12) - 5;
    Key {
        name: spell(at) + mode,
        tonic,
        sharps,
    }
}
fn ordered(s: &str) -> Option<Key> {
    let (at, mode, tonic) = named(s)?;
    let off = (NAMES[mode].1 * 7 + 5).rem_euclid(12) - 5;
    let sharps = at - off;
    if !(-7..=7).contains(&sharps) {
        return Some(key(tonic, NAMES[mode].0));
    }
    Some(Key {
        name: spell(at) + NAMES[mode].0,
        tonic,
        sharps,
    })
}

struct Writer {
    abc: String,
    /// UTF-16 length so far.
    chars: usize,
    bar: usize,
    compound: bool,
    group: i64,
    sharps: i32,
    /// Accidentals written in this bar by letter, with the MIDI octave they were written in.
    marks: Vec<(char, i32, i32)>,
    notes: Vec<Value>,
}
impl Writer {
    fn put(&mut self, s: &str) {
        self.chars += s.encode_utf16().count();
        self.abc.push_str(s)
    }
    fn pitch(&mut self, m: u8) -> String {
        let pc = m as i32 % 12;
        // Diatonic notes span sharps-1..=sharps+5. Borrow flats down to the flat third, else sharpen.
        let at = (self.sharps - 3..=self.sharps + 8)
            .find(|a| (a * 7).rem_euclid(12) == pc)
            .unwrap_or(0);
        let letter = ['F', 'C', 'G', 'D', 'A', 'E', 'B'][(at + 1).rem_euclid(7) as usize];
        let acc = (at + 1).div_euclid(7);
        let natural = [0, 2, 4, 5, 7, 9, 11]["CDEFGAB".find(letter).unwrap_or(0)];
        let octave = (m as i32 - acc - natural).div_euclid(12) - 5;
        let line = fifths(letter, 0);
        let signature = (self.sharps - 1 - line + 6).div_euclid(7);
        let same = self
            .marks
            .iter()
            .find(|x| x.0 == letter && x.1 == octave)
            .map(|x| x.2);
        let touched = self.marks.iter().any(|x| x.0 == letter);
        // Readers disagree on whether an accidental reaches other octaves, so be explicit there.
        let plain = match same {
            Some(a) => a == acc,
            None => !touched && acc == signature,
        };
        let mut s = String::new();
        if !plain {
            s.push_str(match acc {
                2 => "^^",
                1 => "^",
                0 => "=",
                -1 => "_",
                _ => "__",
            });
            self.marks.retain(|x| x.0 != letter || x.1 != octave);
            self.marks.push((letter, octave, acc))
        }
        s.push(if octave >= 1 {
            letter.to_ascii_lowercase()
        } else {
            letter
        });
        for _ in 1..octave {
            s.push('\'')
        }
        for _ in octave..0 {
            s.push(',')
        }
        s
    }
    /// Longest readable value for a note at `at` with `left` to fill, in grid units.
    fn value(&self, at: i64, left: i64) -> i64 {
        let q = at / U;
        if at % 3 != 0 || left % 3 != 0 {
            return left;
        }
        if at % U != 0 || left < U {
            return if left == 9 { 9 } else { left.min(3) };
        }
        if self.compound {
            let beat = 3 * U;
            if at % beat == 0 {
                for n in [12, 6, 3] {
                    if left >= n * U && at % (if n == 12 { 12 * U } else { beat }) == 0 {
                        return n * U;
                    }
                }
            }
            if left == 2 * U {
                return left;
            }
            let room = beat - at % beat;
            let left = left.min(room);
            return if left == 9 { 9 } else { left / U * U };
        }
        let half = if self.group == 4 { 4 } else { self.bar as i64 };
        for (n, ok) in [
            (8, q % 8 == 0),
            (6, q % if self.bar == 12 { 4 } else { 8 } == 0),
            (4, q % 2 == 0),
            (3, q % 2 == 0 || q % half + 3 <= half),
            (2, true),
        ] {
            if ok && left >= n * U {
                return n * U;
            }
        }
        if left >= 9 && q % 2 == 0 {
            9
        } else {
            U
        }
    }
}
fn length(n: i64) -> String {
    match n {
        3 => "/".into(),
        9 => "3/2".into(),
        _ if n % U == 0 && n > U => (n / U).to_string(),
        _ => String::new(),
    }
}
/// A written note in absolute grid units with its source.
struct Item {
    at: i64,
    len: i64,
    kind: u8,
    a: usize,
    b: usize,
    m: u8,
    v: f32,
    roll: bool,
    doubt: f32,
}
// Lay phrases end to end and give every note a length.
fn layout(notes: &[Note], places: &[Place], bar: i64) -> Vec<Item> {
    let mut v: Vec<Item> = vec![];
    let mut base = 0;
    let mut prev = 0;
    for (n, p) in notes.iter().zip(places) {
        let Some(at) = p.at else {
            if let Some(x) = v.last_mut() {
                x.b = n.b;
                x.doubt = x.doubt.max(n.doubt)
            }
            continue;
        };
        let speed = p.v.clamp(5., 200.);
        let mut x = at + base;
        if let Some(l) = v.last() {
            if p.reset {
                let len = ((l.b - l.a) as f32 / l.v).round().clamp(1., 24.) as i64 * U;
                let from = (l.at + len).div_euclid(U) * U;
                x = from + (at - from).rem_euclid(bar)
            } else if at - prev > 3 * bar {
                x -= (at - prev) / bar * bar - bar
            }
        }
        base = x - at;
        prev = at;
        v.push(Item {
            at: x,
            len: 0,
            kind: p.kind,
            a: n.a,
            b: n.b,
            m: n.m,
            v: speed,
            roll: n.roll,
            doubt: n.doubt,
        });
    }
    // A triplet needs all its notes. Straighten any fragment.
    for i in 0..v.len() {
        let (one, two, step) = match v[i].kind {
            T1 | T2 => (T1, T2, 4),
            U1 | U2 => (U1, U2, 2),
            _ => continue,
        };
        let j = if v[i].kind == one { i } else { i.max(1) - 1 };
        let whole = j > 0
            && j + 1 < v.len()
            && v[j].kind == one
            && v[j + 1].kind == two
            && v[j].at - v[j - 1].at == step
            && v[j + 1].at - v[j].at == step
            && v[j - 1].at % U == 0
            && v.get(j + 2).is_none_or(|n| n.at >= v[j + 1].at + step);
        if !whole {
            let low = if i > 0 { v[i - 1].at + 3 } else { 0 };
            v[i].at = low.max(v[i].at / 3 * 3).div_euclid(3) * 3;
            v[i].kind = if v[i].at % U == 0 { INT } else { HALF }
        }
    }
    // Straightening can only push later notes along.
    for i in 1..v.len() {
        if v[i].at <= v[i - 1].at {
            v[i].at = (v[i - 1].at / 3 + 1) * 3;
            v[i].kind = if v[i].at % U == 0 { INT } else { HALF }
        }
    }
    let first = v.first().map_or(0, |x| x.at);
    for i in 0..v.len() {
        let x = &v[i];
        let sound = (x.b - x.a) as f32 / x.v * U as f32;
        let held = ((x.at as f32 + sound) / U as f32 - 0.3).ceil() as i64 * U;
        let tuplet = match x.kind {
            T1 | T2 => 4,
            U1 | U2 => 2,
            _ => v.get(i + 1).map_or(0, |n| match n.kind {
                T1 => 4,
                U1 => 2,
                _ => 0,
            }),
        };
        let end = if let Some(n) = v.get(i + 1) {
            let gap = n.a.saturating_sub(x.b) as f32;
            if gap > 1.75 * x.v && gap > 30. {
                held.clamp(x.at + 3, n.at)
            } else {
                n.at
            }
        } else {
            let e = held.max(x.at + 3);
            let line = (e + bar - 1) / bar * bar;
            let short = line - (bar - first % bar) % bar;
            [line, short, short + bar]
                .into_iter()
                .filter(|&t| t > x.at && (t - e).abs() <= 2 * U)
                .min_by_key(|t| ((t - e).abs(), line - t))
                .unwrap_or(e)
        };
        v[i].len = if tuplet > 0 {
            tuplet
        } else {
            (end - x.at).max(1)
        }
    }
    v
}
/// Whether a note deserves a second listen. About a third of these are wrong in simulated takes,
/// against one in twenty of all notes.
fn unsure(items: &[Item], i: usize) -> bool {
    let x = &items[i];
    let len = (x.b - x.a) as f32 / x.v;
    let near = [i.checked_sub(1), Some(i + 1)]
        .into_iter()
        .filter_map(|j| items.get(j?))
        .map(|n| n.m.abs_diff(x.m))
        .min();
    x.doubt > 0.4 || len < 0.4 || len < 0.45 * x.len as f32 / U as f32 || near >= Some(8)
}
fn compose(items: &[Item], k: &Class, key: &Key, head: &str) -> Writer {
    let bar = k.bar as i64 * U;
    let mut w = Writer {
        abc: String::new(),
        chars: 0,
        bar: k.bar,
        compound: k.compound,
        group: if k.compound {
            3
        } else if k.bar % 4 == 0 && k.bar > 4 {
            4
        } else {
            2
        },
        sharps: key.sharps,
        marks: vec![],
        notes: vec![],
    };
    w.put(head);
    if items.is_empty() {
        w.put(&format!("z{} |]", k.bar));
        return w;
    }
    let mut at = items[0].at;
    let mut lines = if at % bar == 0 { 0 } else { -1 };
    let mut broken = false;
    let stop = items.last().map_or(0, |x| x.at + x.len);
    let mut end = |w: &mut Writer, at: i64, last: bool| {
        if at % bar == 0 {
            lines += 1;
            w.marks.clear();
            w.put(if last {
                "|]"
            } else if lines > 0 && lines % 4 == 0 && stop - at > bar {
                "|\n"
            } else {
                "| "
            })
        } else if last {
            w.put("|]")
        } else if at % (w.group * U) == 0 {
            w.put(" ")
        }
    };
    for (i, x) in items.iter().enumerate() {
        let next = items.get(i + 1);
        while at < x.at {
            // Silence between notes.
            let q = at % bar;
            let n = w.value(q, (x.at - at).min(bar - q)).max(1);
            w.put(&format!("z{}", length(n)));
            at += n;
            end(&mut w, at, false)
        }
        let triplet = next.is_some_and(|n| n.at == at + x.len && [T1, U1].contains(&n.kind));
        let tuplet = triplet || x.kind >= T1;
        if triplet {
            w.put("(3")
        }
        let mut left = x.len;
        let mut doubt = unsure(items, i) as u8;
        let q = at % bar / U;
        let pair = !tuplet
            && !broken
            && at % U == 0
            && if k.compound { q % 3 < 2 } else { q % 2 == 0 }
            && next.is_some_and(|n| {
                n.at == at + x.len && x.len + n.len == 12 && [3, 9].contains(&x.len)
            });
        while left > 0 {
            let q = at % bar;
            let n = if tuplet || pair || broken {
                left
            } else {
                w.value(q, left.min(bar - q)).max(1)
            };
            let from = w.chars;
            if x.roll && n >= 2 * U && left == x.len {
                w.put("~")
            }
            let name = w.pitch(x.m);
            w.put(&name);
            let size = if pair || broken {
                String::new()
            } else if tuplet {
                if n == 2 {
                    "/".into()
                } else {
                    String::new()
                }
            } else {
                length(n)
            };
            w.put(&size);
            let frame = |t: i64| x.a + (x.b - x.a) * t as usize / x.len.max(1) as usize;
            let (a, b) = (frame(x.len - left), frame(x.len - left + n));
            w.notes
                .push(json!([from, w.chars, a, b.max(a + 1), x.m, doubt]));
            doubt = 0;
            left -= n;
            at += n;
            if left > 0 {
                w.put("-")
            } else if pair {
                w.put(if x.len == 9 { ">" } else { "<" });
                broken = true;
                break;
            }
            broken = false;
            end(&mut w, at, left == 0 && next.is_none())
        }
    }
    w
}
fn meter(s: &str) -> Option<&'static str> {
    let s = match s {
        "C" => "4/4",
        "2/2" | "C|" => "4/4",
        _ => s,
    };
    CLASSES.iter().map(|k| k.metre).find(|m| *m == s)
}
fn text(req: &Value, field: &str, code: &'static str) -> Res<Option<String>> {
    match req.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.clone())),
        _ => Err(code),
    }
}
fn title(s: Option<String>) -> String {
    let s: String = s
        .unwrap_or_default()
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .filter(|c| *c != '\\')
        .take(200)
        .collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.is_empty() {
        "Untitled".into()
    } else {
        s.replace('%', "\\%")
    }
}
fn softmax(v: &[f32]) -> Vec<f32> {
    let top = v.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    let e: Vec<f32> = v.iter().map(|x| (x - top).exp()).collect();
    let sum: f32 = e.iter().sum();
    e.iter().map(|x| x / sum).collect()
}
fn thousandths(x: f32) -> f64 {
    (x as f64 * 1e3).round() / 1e3
}

pub fn notate(req: &Value) -> Res<Value> {
    let mut events = music::events(&req["events"])?;
    if events.len() > 200_000 {
        return Err("session_limit");
    }
    let mut pulse = vec![];
    if let Some(v) = req.get("pulse_frames").filter(|v| !v.is_null()) {
        for x in v.as_array().ok_or("pulse")? {
            let x = x.as_f64().filter(|x| *x > 0.).ok_or("pulse")?;
            pulse.push(x.clamp(5., 300.) as f32)
        }
    }
    let mut rolls = vec![];
    if let Some(v) = req.get("ornaments").filter(|v| !v.is_null()) {
        for r in v.as_array().ok_or("ornaments")? {
            let (kind, a, b, m): (String, usize, usize, u8) =
                serde_json::from_value(r.clone()).map_err(|_| "ornaments")?;
            if kind == "roll" {
                rolls.push((a, b, m))
            }
        }
    }
    let mut strikes: Vec<(usize, f32)> = vec![];
    if let Some(v) = req.get("strikes").filter(|v| !v.is_null()) {
        strikes = serde_json::from_value(v.clone()).map_err(|_| "strikes")?;
        if strikes.len() > 200_000 {
            return Err("session_limit");
        }
        if strikes.windows(2).any(|v| v[0].0 >= v[1].0) {
            return Err("strikes");
        }
    }
    let hint = match req.get("hint") {
        None | Some(Value::Null) => &Value::Null,
        Some(h) if h.is_object() => h,
        _ => return Err("hint"),
    };
    let order = match text(req, "meter", "meter")? {
        Some(s) => Some(meter(&s).ok_or("meter")?),
        None => None,
    };
    let forced = match text(req, "mode", "mode")? {
        Some(s) => Some(ordered(&s).ok_or("mode")?),
        None => None,
    };
    let likely = text(hint, "meter", "hint")?.and_then(|s| meter(&s));
    let dance = text(hint, "dance", "hint")?;
    let near = text(hint, "mode", "hint")?
        .and_then(|s| ordered(&s))
        .map(|k| {
            let mode = MODES.iter().position(|m| k.name.ends_with(m.0));
            (k.tonic, mode.unwrap_or(0))
        });
    let pickup = match req.get("pickup") {
        None | Some(Value::Null) => None,
        Some(v) => Some(v.as_u64().filter(|x| *x < 12).ok_or("pickup")? as usize),
    };
    events = tidy(events);
    let quaver = {
        let mut v: Vec<f32> = events
            .iter()
            .map(|e| (e.1 - e.0) as f32)
            .filter(|x| *x > 11.)
            .collect();
        v.sort_by(f32::total_cmp);
        v.get(v.len() * 2 / 5)
            .copied()
            .unwrap_or(32.)
            .clamp(14., 80.)
    };
    let notes = clean(&events, &rolls, quaver);
    let rough = keys(&notes, None, near);
    let tonic = forced
        .as_ref()
        .map(|k| k.tonic)
        .or(rough.first().map(|k| k.1));
    #[cfg(feature = "train")]
    if req["stage"] == "key" {
        return Ok(json!({"colours":colours(&notes, None)}));
    }
    let notes = cut(notes, &strikes);
    let sample = &notes[..notes.len().min(320)];
    let mut found: Vec<(f32, usize, usize)> = vec![];
    let mut readings: Vec<Reading> = vec![];
    for (c, k) in CLASSES.iter().enumerate() {
        if order.is_some_and(|m| m != k.metre) || pickup.is_some_and(|p| p >= k.bar) {
            continue;
        }
        let best = k
            .swing
            .iter()
            .map(|&swing| {
                let (score, places) = decode(
                    sample,
                    &Plan {
                        anchor: &[],
                        c,
                        swing,
                        tonic,
                        pickup,
                        pulse: &pulse,
                        beam: 60,
                    },
                );
                Reading {
                    c,
                    swing,
                    score,
                    places,
                }
            })
            .max_by(|a, b| a.score.total_cmp(&b.score));
        let Some(g) = best else { continue };
        for (r, f) in views(sample, &g, tonic).iter().enumerate() {
            if r > 0 && pickup.is_some() {
                break;
            }
            let mut s: f32 = (0..VIEWS)
                .map(|i| f[i] * weight(KEYS + c * VIEWS + i))
                .sum();
            if likely == Some(k.metre) {
                s += 2.5
            }
            if dance.as_deref() == Some(k.dance) {
                s += 1.
            }
            found.push((s, readings.len(), r))
        }
        readings.push(g)
    }
    #[cfg(feature = "train")]
    if req["stage"] == "metre" {
        let at = |g: &Reading| {
            sample
                .iter()
                .zip(&g.places)
                .filter_map(|(n, p)| p.at.filter(|_| p.kind == INT).map(|at| (n.a, at / U)))
                .collect::<Vec<_>>()
        };
        return Ok(json!(readings
            .iter()
            .map(|g| json!({"c":g.c,"at":at(g),"views":views(sample, g, tonic)}))
            .collect::<Vec<_>>()));
    }
    found.sort_by(|a, b| b.0.total_cmp(&a.0));
    let &(_, best, turn) = found.first().ok_or("pickup")?;
    let Reading {
        c, swing, places, ..
    } = &readings[best];
    let (c, swing) = (*c, *swing);
    let k = &CLASSES[c];
    let anchor: Vec<Option<usize>> = places
        .iter()
        .map(|p| {
            p.at.filter(|_| p.kind == INT)
                .map(|at| (at.div_euclid(U) + turn as i64).rem_euclid(k.bar as i64) as usize)
        })
        .collect();
    let (_, places) = decode(
        &notes,
        &Plan {
            anchor: if pickup.is_some() { &[] } else { &anchor },
            c,
            swing,
            tonic,
            pickup,
            pulse: &pulse,
            beam: 160,
        },
    );
    let (notes, places) = join(&notes, &places);
    let ranked = keys(&notes, Some((&places, k.bar)), near);
    #[cfg(feature = "train")]
    if req["stage"] == "bars" {
        return Ok(json!({"colours":colours(&notes, Some((&places, k.bar)))}));
    }
    let key = forced.unwrap_or_else(|| key(ranked[0].1, MODES[ranked[0].2].0));
    let items = layout(&notes, &places, k.bar as i64 * U);
    let mut speeds: Vec<f32> = items.iter().map(|x| x.v).collect();
    speeds.sort_by(f32::total_cmp);
    let speed = speeds.get(speeds.len() / 2).copied().unwrap_or(k.pulse);
    let beat = if k.compound {
        3
    } else if k.bar == 12 {
        4
    } else {
        2
    };
    let mut head = format!("X:1\nT:{}\n", title(text(req, "title", "title")?));
    if let Some(d) = dance.filter(|d| CLASSES.iter().any(|x| x.dance == d && x.metre == k.metre)) {
        head += &format!("R:{d}\n")
    }
    head += &format!(
        "M:{}\nL:1/8\nQ:{}={}\nK:{}\n",
        k.metre,
        ["1/4", "3/8", "1/2"][beat - 2],
        (12000. / speed / beat as f32).round(),
        key.name
    );
    #[cfg(feature = "train")]
    if req["stage"] == "items" {
        return Ok(json!(items
            .iter()
            .enumerate()
            .map(|(i, x)| json!([x.a, x.b, x.m, x.len, x.v, x.doubt, unsure(&items, i)]))
            .collect::<Vec<_>>()));
    }
    let w = compose(&items, k, &key, &head);
    let mut meters: Vec<(f32, &str)> = vec![];
    let odds = softmax(&found.iter().map(|x| x.0).collect::<Vec<_>>());
    for (x, p) in found.iter().zip(odds) {
        let name = CLASSES[readings[x.1].c].metre;
        match meters.iter_mut().find(|m| m.1 == name) {
            Some(m) => m.0 += p,
            None => meters.push((p, name)),
        }
    }
    meters.sort_by(|a, b| b.0.total_cmp(&a.0));
    let q = softmax(&ranked.iter().map(|m| m.0).collect::<Vec<_>>());
    let bars = items.last().map_or(0, |x| {
        let bar = k.bar as i64 * U;
        (x.at + x.len + bar - 1) / bar - items[0].at / bar
    });
    Ok(json!({
        "abc": w.abc,
        "meter": k.metre,
        "mode": key.name,
        "pulse": (speed as f64 * 10.).round() / 10.,
        "bars": bars,
        "notes": w.notes,
        "meter_guesses": meters.iter().take(4).map(|m| json!([m.1, thousandths(m.0)])).collect::<Vec<_>>(),
        "mode_guesses": ranked.iter().zip(q).take(4).map(|(k, p)| json!([self::key(k.1, MODES[k.2].0).name, thousandths(p)])).collect::<Vec<_>>(),
    }))
}
