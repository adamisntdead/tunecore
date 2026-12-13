//! Pure functions over a host-persisted local library. No network, accounts or file IO.
use crate::db::Res;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};
fn key(v: &Value) -> Res<&str> {
    v.as_str()
        .filter(|s| !s.trim().is_empty() && s.len() <= 256)
        .ok_or("id")
}
pub fn library(r: &Value) -> Res<Value> {
    let mut state = r["state"].clone();
    if state.is_null() {
        state = json!({"version":1,"sessions":{},"repertoire":{},"bookmarks":{}})
    }
    if state["version"] != 1
        || ["sessions", "repertoire", "bookmarks"]
            .iter()
            .any(|k| !state[k].is_object())
    {
        return Err("library");
    }
    for a in r["actions"].as_array().ok_or("actions")? {
        let id = key(&a["id"])?;
        match a["type"].as_str().ok_or("action")? {
            "status" => {
                let status = key(&a["status"])?;
                if !["start", "join", "rusty", "learning", "want", "recognise"].contains(&status) {
                    return Err("status");
                }
                state["repertoire"][id] = json!(status)
            }
            "forget" => {
                state["repertoire"].as_object_mut().unwrap().remove(id);
            }
            "session" => {
                let sets = a["sets"].as_array().ok_or("sets")?;
                for set in sets {
                    for t in set.as_array().ok_or("set")? {
                        key(t)?;
                    }
                }
                state["sessions"][id] = a["sets"].clone();
            }
            "correct" => {
                let i = a["set"].as_u64().ok_or("set")?;
                let j = a["position"].as_u64().ok_or("position")?;
                let tid = key(&a["tid"])?;
                let target = state["sessions"]
                    .get_mut(id)
                    .and_then(|v| v.get_mut(usize::try_from(i).ok()?))
                    .and_then(|v| v.get_mut(usize::try_from(j).ok()?))
                    .ok_or("position")?;
                *target = json!(tid);
            }
            "bookmark" => {
                if state["sessions"].get(id).is_none() {
                    return Err("session");
                }
                let at = a["at"].as_u64().ok_or("time")?;
                if at > 4320000 {
                    return Err("time");
                }
                if state["bookmarks"].get(id).is_none() {
                    state["bookmarks"][id] = json!([])
                }
                let v = state["bookmarks"][id].as_array_mut().ok_or("bookmarks")?;
                if !v.contains(&json!(at)) {
                    v.push(json!(at))
                }
            }
            "delete" => {
                for k in ["sessions", "bookmarks"] {
                    state[k].as_object_mut().unwrap().remove(id);
                }
            }
            _ => return Err("action"),
        }
    }
    let mut stats: BTreeMap<&str, (usize, usize, usize)> = BTreeMap::new();
    let mut next: BTreeMap<&str, BTreeMap<&str, usize>> = BTreeMap::new();
    let known = |t: &str| matches!(state["repertoire"][t].as_str(), Some("start" | "join"));
    let mut complete = 0;
    let mut total = 0;
    for sets in state["sessions"].as_object().unwrap().values() {
        let mut seen = BTreeSet::new();
        for s in sets.as_array().ok_or("sets")? {
            let v = s
                .as_array()
                .ok_or("set")?
                .iter()
                .map(key)
                .collect::<Res<Vec<_>>>()?;
            if v.is_empty() {
                continue;
            }
            total += 1;
            let mut need = BTreeSet::new();
            for &t in &v {
                if seen.insert(t) {
                    stats.entry(t).or_default().0 += 1
                }
                stats.entry(t).or_default().1 += 1;
                if !known(t) {
                    need.insert(t);
                }
            }
            if need.is_empty() {
                complete += 1
            } else if need.len() == 1 {
                stats.entry(need.first().unwrap()).or_default().2 += 1
            }
            for p in v.windows(2) {
                *next.entry(p[0]).or_default().entry(p[1]).or_default() += 1
            }
        }
    }
    let mut rank: Vec<_> = stats.iter().filter(|(k, _)| !known(k)).collect();
    rank.sort_by_key(|(id, (n, t, u))| (std::cmp::Reverse((*u, *n, *t)), **id));
    let learn: Vec<_> = rank
        .iter()
        .map(|(id, (n, t, u))| json!({"tid":id,"sessions":n,"plays":t,"sets_unlocked":u}))
        .collect();
    Ok(json!({"state":state,"learn":learn,"transitions":next,"complete":complete,"total":total}))
}
