pub mod align;
mod audio;
pub mod db;
mod domain;
mod filter;
pub mod melody;
mod music;
mod notation;
mod practice;
mod resample;
pub mod search;
mod session;
use db::{Db, Res};
use serde_json::{json, Value};
use session::Session;
#[derive(Default)]
pub struct Engine {
    db: Option<Db>,
    session: Option<(Session, resample::Rate, usize)>,
}
pub enum Response {
    Json(Value),
    Bytes(Vec<u8>),
}
pub fn floats(data: &[u8]) -> Res<Vec<f32>> {
    if data.len() % 4 != 0 {
        return Err("pcm");
    }
    let x: Vec<_> = data
        .chunks_exact(4)
        .map(|p| f32::from_le_bytes(p.try_into().unwrap()))
        .collect();
    if x.iter().any(|v| !v.is_finite() || v.abs() > 16.) {
        return Err("pcm");
    }
    Ok(x)
}
impl Engine {
    pub fn call(&mut self, req: &Value, data: &[u8]) -> Res<Response> {
        let db = self.db.as_ref();
        let name = req["op"].as_str().ok_or("op")?;
        let result = match name {
            "info" => {
                json!({"version":env!("CARGO_PKG_VERSION"),"rate":12000,"frame_ms":5,"max_seconds":21600})
            }
            "load" | "scores" | "unload" => {
                if self.session.is_some() {
                    return Err("busy");
                }
                if let Some(expected) = req.get("pack_sha256") {
                    use sha2::{Digest, Sha256};
                    let pin = expected.as_str().ok_or("checksum")?;
                    if name == "unload"
                        || pin.len() != 64
                        || !format!("{:x}", Sha256::digest(data)).eq_ignore_ascii_case(pin)
                    {
                        return Err("checksum");
                    }
                }
                if name == "unload" {
                    self.db = None
                } else if name == "load" {
                    self.db = Some(Db::read(data)?)
                } else {
                    self.db.as_mut().ok_or("no_catalogue")?.scores(data)?
                }
                if let Some(d) = &self.db {
                    json!({"settings":d.settings.len(),"templates":d.scores.iter().filter(|s|!s.parts.is_empty()).count(),"sha256":d.hash.iter().map(|b|format!("{b:02x}")).collect::<String>()})
                } else {
                    json!({})
                }
            }
            "find" => {
                let d = db.ok_or("no_catalogue")?;
                let q = req["q"].as_str().ok_or("query")?.to_lowercase();
                let mut seen = std::collections::BTreeSet::new();
                json!(d
                    .settings
                    .iter()
                    .filter(
                        |s| (s.title.to_lowercase().contains(&q) || s.tid.to_string() == q)
                            && seen.insert(s.tid)
                    )
                    .take(50)
                    .map(|s| s.info())
                    .collect::<Vec<_>>())
            }
            "setting" => {
                let d = db.ok_or("no_catalogue")?;
                let sid = req["sid"]
                    .as_str()
                    .and_then(|s| s.parse::<usize>().ok())
                    .ok_or("sid")?;
                let i = d.settings.iter().position(|v| v.sid == sid).ok_or("sid")?;
                let mut v = d.settings[i].info();
                v["abc"] = json!(d.scores.get(i).map(|s| &s.abc));
                v
            }
            "query" => {
                let d = db.ok_or("no_catalogue")?;
                if data.len() != 480000 {
                    return Err("ten_seconds");
                }
                let (t, h) = d.identify(&floats(data)?, 3);
                json!({"status":if h.is_empty(){"unknown"}else{"provisional"},"tuning_cents":t,"picks":h.iter().map(|v|v.json(d)).collect::<Vec<_>>()})
            }
            "start" => {
                if self.session.is_some() {
                    return Err("busy");
                }
                let hz = match req.get("rate") {
                    None => 12000,
                    Some(x) => x
                        .as_u64()
                        .and_then(|v| usize::try_from(v).ok())
                        .ok_or("rate")?,
                };
                let picks = match req.get("picks") {
                    None => 3,
                    Some(x) => x.as_u64().filter(|n| (3..=10).contains(n)).ok_or("picks")? as usize,
                };
                let live = match req.get("live") {
                    None => false,
                    Some(x) => x.as_bool().ok_or("live")?,
                };
                self.session = Some((Session::new(picks, live), resample::Rate::new(hz)?, hz));
                json!({})
            }
            "push" => {
                if data.is_empty() || data.len() > 3840000 {
                    return Err("block");
                }
                let (s, r, hz) = self.session.as_mut().ok_or("idle")?;
                if data.len() > *hz * 40 {
                    return Err("block");
                }
                let raw = floats(data)?;
                if !r.can_append(raw.len()) {
                    return Err("session_limit");
                }
                s.push(db, &r.convert(&raw, false))?
            }
            "finish" => {
                let (mut s, mut rate, _) = self.session.take().ok_or("idle")?;
                s.push(db, &rate.convert(&[], true))?;
                s.finish(db)?
            }
            "cancel" => {
                self.session = None;
                json!({})
            }
            "review" => practice::review(req)?,
            "takes" => practice::takes(req)?,
            "stretch" => {
                if data.len() > 1440000 {
                    return Err("excerpt");
                }
                let speed = req["speed"].as_f64().ok_or("speed")?;
                let samples = practice::stretch(&floats(data)?, speed)?;
                return Ok(Response::Bytes(
                    samples.into_iter().flat_map(f32::to_le_bytes).collect(),
                ));
            }
            "archive" => music::search(req)?,
            "library" => domain::library(req)?,
            "midi" => {
                return Ok(Response::Bytes(music::midi(&music::events(
                    &req["events"],
                )?)))
            }
            "abc" => {
                json!({"abc":music::abc(&music::events(&req["events"])?,match req.get("pulse"){Some(v)=>v.as_u64().ok_or("pulse")?,None=>32}.try_into().map_err(|_|"pulse")?)?})
            }
            "notate" => notation::notate(req)?,
            #[cfg(feature = "train")]
            "weights" => {
                *notation::TRIAL.write().map_err(|_| "weights")? = floats(data)?;
                json!({})
            }
            "focus" => {
                if data.len() > 480000 * 4 {
                    return Err("excerpt");
                }
                let x = floats(data)?;
                let n = usize::try_from(match req.get("anchor_samples") {
                    Some(v) => v.as_u64().ok_or("anchor")?,
                    None => 0,
                })
                .map_err(|_| "anchor")?;
                if n > 120000 || x.len() < 12000 + n || x.len() - n > 360000 {
                    return Err("excerpt");
                }
                let (a, b) = x.split_at(x.len() - n);
                return Ok(Response::Bytes(
                    filter::focus(a, b)
                        .iter()
                        .flat_map(|x| x.to_le_bytes())
                        .collect(),
                ));
            }
            _ => return Err("op"),
        };
        Ok(Response::Json(result))
    }
}
pub mod ffi;
