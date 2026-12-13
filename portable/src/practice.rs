//! Non-destructive decisions, bar lookup and pitch-preserving excerpt playback.
use crate::db::Res;
use serde_json::{json, Value};

fn frame(v: &Value) -> Res<usize> {
    v.as_u64()
        .filter(|x| *x <= 4320000)
        .map(|x| x as usize)
        .ok_or("time")
}
/// Replace any selected region. Preserve the source pointer on the remaining fragments.
pub fn review(req: &Value) -> Res<Value> {
    let mut rows = req["timeline"].as_array().ok_or("timeline")?.clone();
    let mut end = 0;
    for row in &rows {
        if frame(&row["start"])? != end || frame(&row["end"])? <= end {
            return Err("timeline");
        }
        end = frame(&row["end"])?;
    }
    for edit in req["edits"].as_array().ok_or("edits")? {
        let a = frame(&edit["start"])?;
        let b = frame(&edit["end"])?;
        if b <= a || b > end {
            return Err("range");
        }
        let mut selected = json!({"start":a,"end":b,"state":"unassigned","edited":true});
        match edit.get("tid").ok_or("id")? {
            Value::Null => {}
            Value::String(id) if !id.trim().is_empty() && id.len() <= 256 => {
                selected["state"] = json!("confirmed");
                selected["tid"] = json!(id);
            }
            _ => return Err("id"),
        }
        let mut next = Vec::new();
        for row in rows {
            let lo = frame(&row["start"])?;
            let hi = frame(&row["end"])?;
            if hi <= a || lo >= b {
                next.push(row);
                continue;
            }
            if lo < a {
                let mut left = row.clone();
                left["end"] = json!(a);
                next.push(left);
            }
            if lo <= a {
                next.push(selected.clone())
            }
            if hi > b {
                let mut right = row;
                right["start"] = json!(b);
                next.push(right);
            }
        }
        rows = next;
    }
    Ok(Value::Array(rows))
}

pub fn takes(r: &Value) -> Res<Value> {
    let part = r["part"].as_str().ok_or("part")?;
    let bar = frame(&r["bar"])?;
    if bar == 0 || bar > 192 {
        return Err("bar");
    }
    let group = &r["group"];
    let unit = group["unit"]
        .as_u64()
        .filter(|x| (1..=192).contains(x))
        .ok_or("no_template")? as usize;
    let (a, b) = ((bar - 1) * unit, bar * unit);
    let mut takes = vec![];
    for (i, item) in group["items"].as_array().ok_or("items")?.iter().enumerate() {
        if item["part"] != part {
            continue;
        }
        let notes = item["observed"].as_array().ok_or("items")?;
        if notes.len() < b {
            continue;
        }
        let start = frame(&item["edges"][a])?;
        let end = frame(&item["edges"][b])?;
        if start >= end {
            return Err("range");
        }
        takes.push(json!({"item":i,"start":start,"end":end,"quality":item["quality"],"observed":&notes[a..b]}))
    }
    Ok(json!(takes))
}

/// Waveform similarity overlap-add on mono 12 kHz clips. Anchor each search to
/// absolute time, so that each local period adjustment cannot accumulate drift.
pub fn stretch(x: &[f32], speed: f64) -> Res<Vec<f32>> {
    if !(0.5..=1.25).contains(&speed) {
        return Err("speed");
    }
    if !(3000..=360000).contains(&x.len()) {
        return Err("excerpt");
    }
    if speed == 1.0 {
        return Ok(x.to_vec());
    }
    const H: usize = 360;
    let len = (x.len() as f64 / speed).round() as usize;
    let mut out = vec![0.; len + H * 2];
    out[..H * 2].copy_from_slice(&x[..H * 2]);
    for t in (H..len).step_by(H) {
        let centre = (speed * t as f64).round() as usize;
        let last = x.len() - H;
        let mut best = (f32::NEG_INFINITY, 0);
        let y = &out[t..t + H];
        let energy = y.iter().map(|s| s * s).sum::<f32>();
        for i in centre.saturating_sub(144).min(last)..=(centre + 144).min(last) {
            let (mut dot, mut e) = (0., 0.);
            for (&u, &v) in y.iter().zip(&x[i..i + H]) {
                dot += u * v;
                e += v * v;
            }
            let score = dot / (e * energy + 1e-16).sqrt()
                - 0.05 * (centre.abs_diff(i) as f32 / 144.).powi(2);
            if score > best.0 {
                best = (score, i)
            }
        }
        let i = best.1;
        for j in 0..H {
            let w = j as f32 / H as f32;
            out[t + j] = out[t + j] * (1. - w) + x[i + j] * w;
            out[t + j + H] = x[(i + j + H).min(x.len() - 1)];
        }
    }
    out.truncate(len);
    Ok(out)
}
