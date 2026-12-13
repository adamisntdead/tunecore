//! Operations on untrusted JSON event data. Inputs are sorted, nonoverlapping triples.
use crate::{db::*, melody::Event};
use serde_json::{json, Value};
pub fn events(v: &Value) -> Res<Vec<Event>> {
    let mut e = vec![];
    let mut end = 0;
    for row in v.as_array().ok_or("events")? {
        let (a, b, m): Event = serde_json::from_value(row.clone()).map_err(|_| "note")?;
        if a < end || a >= b || b > 4320000 || !(1..=127).contains(&m) {
            return Err("note");
        }
        end = b;
        e.push((a, b, m));
    }
    Ok(e)
}
fn var(n: usize, w: &mut Vec<u8>) {
    if n >= 128 {
        var(n >> 7, w);
        *w.last_mut().unwrap() |= 128
    }
    w.push((n & 127) as u8)
}
pub fn midi(e: &[Event]) -> Vec<u8> {
    let mut t = vec![0, 255, 81, 3, 7, 161, 32, 0, 192, 40];
    let mut prev = 0;
    for &(a, b, m) in e {
        var((a - prev) * 5, &mut t);
        t.extend([144, m, 90]);
        var((b - a) * 5, &mut t);
        t.extend([128, m, 0]);
        prev = b;
    }
    t.extend([0, 255, 47, 0]);
    let mut out = b"MThd\0\0\0\x06\0\0\0\x01\x01\xf4MTrk".to_vec();
    out.extend((t.len() as u32).to_be_bytes());
    out.extend(t);
    out
}
pub fn abc(e: &[Event], pulse: usize) -> Res<String> {
    if !(10..=100).contains(&pulse) {
        return Err("pulse");
    }
    let mut s = String::from("X:1\nT:Draft\nM:none\nL:1/8\nK:C\n");
    let mut last = 0;
    for (i, &(a, b, m)) in e.iter().enumerate() {
        if a - last >= pulse {
            s.push_str(&format!("z{} ", (a - last + pulse / 2) / pulse))
        }
        let name = [
            "=C", "^C", "=D", "_E", "=E", "=F", "^F", "=G", "^G", "=A", "_B", "=B",
        ][(m % 12) as usize];
        s.push_str(name);
        let oct = m as i32 / 12 - 5;
        for _ in 0..oct.abs() {
            s.push(if oct < 0 { ',' } else { '\'' })
        }
        let d = ((b - a + pulse / 2) / pulse).max(1);
        if d > 1 {
            s.push_str(&d.to_string())
        }
        if i % 16 == 15 {
            s.push_str(" |\n")
        } else {
            s.push(' ')
        }
        last = b;
    }
    Ok(s + "|]")
}
fn seq(v: &Value) -> Res<Vec<Event>> {
    let mut r: Vec<Event> = vec![];
    for (a, b, m) in events(v)? {
        if b - a < 10 {
            continue;
        }
        if let Some(prev) = r.last_mut() {
            if prev.2 == m % 12 && a - prev.1 < 40 {
                prev.1 = b;
                continue;
            }
        }
        r.push((a, b, m % 12));
    }
    Ok(r)
}
pub fn search(req: &Value) -> Res<Value> {
    let q = seq(&req["events"])?;
    let mut pc = [false; 12];
    for r in &q {
        pc[r.2 as usize] = true
    }
    if !(8..=128).contains(&q.len()) || pc.iter().filter(|&&v| v).count() < 4 {
        return Err("phrase");
    }
    let mut out = vec![];
    for entry in req["records"].as_array().ok_or("records")? {
        let id = entry["id"].as_str().ok_or("id")?;
        let r = seq(&entry["events"])?;
        if r.len() < 6 {
            continue;
        }
        let mut top = (-1e9, 0, 0, 0);
        for shift in -5i32..=6 {
            let mut row: Vec<_> = (0..=r.len()).map(|i| (0f32, i)).collect();
            for (i, &(_, _, m)) in q.iter().enumerate() {
                let mut diag = row[0];
                row[0] = (-0.65 * (i + 1) as f32, 0);
                for (j, &(_, _, v)) in r.iter().enumerate() {
                    let up = row[j + 1];
                    let mut score = diag.0
                        + if (m as i32 + shift).rem_euclid(12) == v as i32 {
                            1.
                        } else {
                            -0.8
                        };
                    let mut start = diag.1;
                    for a in [up, row[j]] {
                        if a.0 - 0.65 > score {
                            score = a.0 - 0.65;
                            start = a.1
                        }
                    }
                    row[j + 1] = (score, start);
                    diag = up;
                }
            }
            for (b, &(s, a)) in row.iter().enumerate() {
                if b > a && s > top.0 {
                    top = (s, a, b, shift)
                }
            }
        }
        if top.2 > 0 {
            out.push((top.0,json!({"id":id,"start":r[top.1].0,"end":r[top.2-1].1,"shift":top.3,"score":top.0/q.len()as f32})))
        }
    }
    out.sort_by(|a, b| b.0.total_cmp(&a.0));
    Ok(Value::Array(
        out.into_iter().take(10).map(|p| p.1).collect(),
    ))
}
