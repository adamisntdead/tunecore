//! Strain detection over twenty millisecond observations.
use crate::{db::*, search::Hit};
use serde_json::{json, Value};
struct Candidate {
    start: usize,
    end: usize,
    part: usize,
    q: f32,
    edges: Vec<usize>,
}
fn scan(p: &[u8], parts: &[Vec<u8>], shift: i32) -> Vec<Candidate> {
    let n = p.len() / 4 + 1;
    let mut em = vec![vec![0f32; n]; 12];
    for (i, v) in p.chunks_exact(4).enumerate() {
        for (j, row) in em.iter_mut().enumerate() {
            row[i + 1] = row[i]
                + v.iter().filter(|&&m| m > 0 && m as usize % 12 == j).count() as f32 * 0.25
                - 0.14;
        }
    }
    let mut pool = vec![];
    for (k, r) in parts.iter().enumerate() {
        let mut trace = vec![0u8; r.len() * n];
        let mut prev = vec![0f32; n];
        let mut next = prev.clone();
        for tempo in 0..12 {
            let step = 4.5 + tempo as f32 * 0.9;
            prev.fill(0.);
            for (i, &m) in r.iter().enumerate() {
                let cs = &em[(m as i32 + shift).rem_euclid(12) as usize];
                next.fill(-1e7);
                for d in (step * 0.5).round() as usize..=(step * 1.63).round() as usize {
                    let fee = 1.2 * (d as f32 / step - 1.).powi(2);
                    let scale = (d as f32 * step).sqrt().recip();
                    for t in d..n {
                        let v = prev[t - d] + scale * (cs[t] - cs[t - d]) - fee;
                        if v > next[t] {
                            next[t] = v;
                            trace[i * n + t] = d as u8;
                        }
                    }
                }
                std::mem::swap(&mut next, &mut prev);
            }
            let mut peaks: Vec<_> = (1..n)
                .filter(|&t| {
                    prev[t] > 0.4 * r.len() as f32
                        && prev[t] > prev[t - 1]
                        && (t == n - 1 || prev[t] >= prev[t + 1])
                })
                .collect();
            peaks.sort_by(|&a, &b| prev[b].total_cmp(&prev[a]));
            let mut used = vec![];
            for end in peaks {
                if used
                    .iter()
                    .any(|&v| (end.abs_diff(v) as f32) < step * r.len() as f32 * 0.42)
                {
                    continue;
                }
                used.push(end);
                let mut t = end;
                let mut edges = vec![t * 4];
                for i in (0..r.len()).rev() {
                    t -= trace[i * n + t] as usize;
                    edges.push(t * 4)
                }
                edges.reverse();
                pool.push(Candidate {
                    start: t,
                    end,
                    part: k,
                    q: prev[end] / r.len() as f32,
                    edges,
                });
            }
        }
    }
    pool.sort_by_key(|r| r.end);
    let mut scores = vec![0.; pool.len()];
    let mut back = vec![None; pool.len()];
    for (i, c) in pool.iter().enumerate() {
        for (j, q) in pool[..i].iter().enumerate() {
            if q.end > c.start + 20 {
                break;
            }
            let v = scores[j] + 0.035 * (-(c.start.abs_diff(q.end) as f32) / 9.).exp()
                - 0.004 * q.end.saturating_sub(c.start) as f32;
            if v > scores[i] {
                scores[i] = v;
                back[i] = Some(j)
            }
        }
        scores[i] += c.q - 0.4;
    }
    let mut best = (0..pool.len()).max_by(|&a, &b| scores[a].total_cmp(&scores[b]));
    let mut out = vec![];
    while let Some(i) = best {
        let c = &mut pool[i];
        out.push(Candidate {
            edges: std::mem::take(&mut c.edges),
            ..*c
        });
        best = back[i]
    }
    out.reverse();
    for i in 1..out.len() {
        let (a, b) = out.split_at_mut(i);
        let x = &mut a[i - 1].edges;
        let y = &mut b[0].edges;
        let j = x.len() - 1;
        if x[j].abs_diff(y[0]) < 110 || x[j] > y[0] {
            let t = ((22 * x[j] + 78 * y[0] + 50) / 100)
                .max(x[j - 1] + 1)
                .min(y[1] - 1);
            if x[j - 1] < t {
                x[j] = t;
                y[0] = t
            }
        }
    }
    out
}
fn observed(p: &[u8]) -> u8 {
    let mut hist = [0f32; 96];
    let mut total = 0.;
    for (i, &m) in p.iter().enumerate() {
        let w = 0.23
            + (std::f32::consts::PI * i as f32 / (p.len().max(2) - 1) as f32)
                .sin()
                .abs()
                .powf(0.9);
        total += w;
        if m > 0 {
            hist[m as usize] += w
        }
    }
    let mut best = 0;
    let mut strength = 0.;
    for c in 0..12 {
        let sum = hist[c..].iter().step_by(12).sum::<f32>();
        if sum > strength {
            strength = sum;
            best = c
        }
    }
    if strength > total * 0.3 {
        (best..96)
            .step_by(12)
            .max_by(|&a, &b| hist[a].total_cmp(&hist[b]))
            .unwrap() as u8
    } else {
        0
    }
}
pub fn runs(db: &Db, rows: &[Vec<Hit>], p: &[u8]) -> Vec<Value> {
    let mut ids: Vec<Option<usize>> = rows
        .iter()
        .map(|r| {
            r.first()
                .filter(|h| h.score >= 0.50)
                .map(|h| db.settings[h.id].tid)
        })
        .collect();
    for i in 1..ids.len().saturating_sub(1) {
        if ids[i - 1] == ids[i + 1] && ids[i - 1].is_some() && ids[i] != ids[i - 1] {
            ids[i] = ids[i - 1]
        }
    }
    // Two weak, different guesses surrounded by repeated evidence for
    // the same tune often occur at a difficult passage. Preserve raw picks.
    let weak = |i: usize| match &rows[i][..] {
        [first, second, ..] => first.score - second.score < 0.12,
        _ => false,
    };
    for i in 2..ids.len().saturating_sub(3) {
        let id = ids[i - 1];
        if id.is_some()
            && ids[i - 2] == id
            && ids[i + 2] == id
            && ids[i + 3] == id
            && ids[i] != ids[i + 1]
            && ids[i] != id
            && ids[i + 1] != id
            && weak(i)
            && weak(i + 1)
        {
            ids[i] = id;
            ids[i + 1] = id;
        }
    }
    let mut groups = vec![];
    let mut a = 0;
    while a < ids.len() {
        let mut b = a + 1;
        while b < ids.len() && ids[b] == ids[a] && b - a < 60 {
            b += 1
        }
        if let Some(tid) = ids[a] {
            let mut votes = std::collections::BTreeMap::new();
            let mut gaps = vec![];
            for row in &rows[a..b] {
                if let Some(h) = row.first().filter(|h| db.settings[h.id].tid == tid) {
                    *votes.entry((h.id, h.shift)).or_insert(0usize) += 1;
                    gaps.push(row.get(1).map(|r| h.score - r.score).unwrap_or(0.));
                }
            }
            // Never promote isolated windows into set entries.
            if gaps.len() < 2 {
                a = b;
                continue;
            }
            if let Some((&(idx, shift), _)) = votes.iter().max_by_key(|(_, n)| **n) {
                let s = &db.settings[idx];
                let mut g = s.info();
                let start = if a == 0 { 0 } else { a * 1000 + 500 };
                let end = if b == ids.len() {
                    p.len()
                } else {
                    b * 1000 + 500
                };
                let lo = start.saturating_sub(800);
                let hi = (end + 1200).min(p.len());
                let mut items = vec![];
                let mut reasons = vec![];
                let mut coverage = 0f32;
                let mut consensus = vec![];
                if gaps.len() < 2 || gaps.len() * 5 < 4 * (b - a) {
                    reasons.push("support")
                }
                gaps.sort_by(f32::total_cmp);
                // Do not let a single phase or a few dominant windows hide
                // ambiguity elsewhere. Cap extreme margins before pooling.
                let margin = gaps.iter().map(|g| g.min(0.30)).sum::<f32>() / (b - a) as f32;
                if gaps[(gaps.len() - 1) / 2] < 0.12 || margin < 0.12 {
                    reasons.push("margin")
                }
                if let Some(score) = db.scores.get(idx).filter(|s| !s.parts.is_empty()) {
                    let mut counts = vec![0; score.parts.len()];
                    let mut qualities = vec![];
                    let mut observations: Vec<Vec<Vec<u8>>> = vec![vec![]; score.parts.len()];
                    if b - a >= 2 {
                        for c in scan(&p[lo..hi], &score.parts, shift) {
                            let edges: Vec<_> = c.edges.iter().map(|t| t + lo).collect();
                            let observed: Vec<_> =
                                edges.windows(2).map(|e| observed(&p[e[0]..e[1]])).collect();
                            if c.q >= 0.46 {
                                counts[c.part] += 1;
                                observations[c.part].push(observed.clone())
                            }
                            qualities.push(c.q);
                            coverage += (c.end - c.start) as f32 * 4. / (hi - lo) as f32;
                            items.push(json!({"part":(65+c.part as u8)as char,"quality":c.q,"edges":edges,"observed":observed}));
                        }
                    }
                    for (k, v) in observations.iter().enumerate() {
                        let mut cells = vec![];
                        for (j, &m) in score.parts[k].iter().enumerate() {
                            let mut freq = [0; 12];
                            for r in v {
                                if r[j] != 0 {
                                    freq[r[j] as usize % 12] += 1
                                }
                            }
                            let winner = (0..12).max_by_key(|&i| freq[i]).unwrap();
                            let n = freq[winner];
                            let pc = if n >= 3 && n * 10 >= 7 * v.len() {
                                Some(winner)
                            } else {
                                None
                            };
                            cells.push(json!({"reference":m as i32+shift,"pitch_class":pc,"support":n,"total":v.len()}));
                        }
                        consensus.push(json!({"part":(65+k as u8)as char,"positions":cells}));
                    }
                    qualities.sort_by(f32::total_cmp);
                    if counts.iter().filter(|&&c| c > 0).count() < 2
                        || counts.iter().sum::<usize>() < 3
                        || !counts.iter().any(|&c| c >= 2)
                    {
                        reasons.push("repeats")
                    }
                    if coverage < 0.6
                        || qualities.get(qualities.len() / 2).copied().unwrap_or(0.) < 0.50
                    {
                        reasons.push("alignment")
                    }
                    g["unit"] = json!(score.unit);
                } else {
                    reasons.push("no_template")
                }
                g["decision"] = json!(if reasons.is_empty() {
                    "supported"
                } else {
                    "review"
                });
                g["start"] = json!(start);
                g["end"] = json!(end);
                g["coverage"] = json!(coverage);
                g["margin"] = json!(margin);
                g["reasons"] = json!(reasons);
                g["items"] = json!(items);
                g["shift"] = json!(shift);
                g["consensus"] = json!(consensus);
                groups.push(g);
            }
        }
        a = b;
    }
    groups
}
