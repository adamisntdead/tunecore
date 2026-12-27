use serde_json::{json, Value};
use tunecore::{Engine, Response};
fn call(e: &mut Engine, v: Value) -> Value {
    let Response::Json(v) = e.call(&v, &[]).unwrap() else {
        panic!()
    };
    v
}
#[test]
fn library() {
    let mut e = Engine::default();
    let v = call(
        &mut e,
        json!({"op":"library","actions":[{"type":"session","id":"a","sets":[["2","3"],["2","4"],["2","3"]]},{"type":"bookmark","id":"a","at":570},{"type":"status","id":"2","status":"join"}]}),
    );
    assert_eq!(v["learn"][0]["sets_unlocked"], 2);
    assert_eq!(v["transitions"]["2"]["3"], 2);
    let y = call(
        &mut e,
        json!({"op":"library","state":v["state"],"actions":[{"type":"correct","id":"a","set":0,"position":1,"tid":"2"}]}),
    );
    assert_eq!(y["complete"], 1);
    let z = call(
        &mut e,
        json!({"op":"library","state":y["state"],"actions":[{"type":"delete","id":"a"}]}),
    );
    assert_eq!(z["total"], 0);
    assert_eq!(z["state"]["bookmarks"], json!({}));
}
#[test]
fn errors() {
    let mut e = Engine::default();
    for key in ["finish", "push", "query", "unrecognised", "load", "scores"] {
        assert!(e.call(&json!({"op":key}), &[]).is_err())
    }
    call(&mut e, json!({"op":"start"}));
    assert!(e.call(&json!({"op":"start"}), &[]).is_err());
    assert!(e
        .call(&json!({"op":"push"}), &f32::NAN.to_le_bytes())
        .is_err());
    assert!(e.call(&json!({"op":"load"}), &[]).is_err());
    call(&mut e, json!({"op":"cancel"}));
    assert!(e
        .call(&json!({"op":"midi","events":[[1,3,69],[2,4,70]]}), &[])
        .is_err());
}
#[test]
fn sample_rates() {
    for rate in [12000, 44100, 48000, 96000] {
        let mut e = Engine::default();
        call(&mut e, json!({"op":"start","rate":rate}));
        for b in vec![0; rate * 4].chunks(4040) {
            e.call(&json!({"op":"push"}), b).unwrap();
        }
        let r = call(&mut e, json!({"op":"finish"}));
        assert_eq!(r["samples"], 12000);
        assert_eq!(r["events"], json!([]));
        assert_eq!(r["timeline"][0]["state"], "unassigned");
    }
}
#[test]
fn malformed() {
    for n in 0..200 {
        let b = vec![0; n];
        assert!(tunecore::db::Db::read(&b).is_err());
    }
}
#[test]
fn edit_then_replay() {
    let mut e = Engine::default();
    let a = json!([{"start":0,"end":100,"state":"review","group":0},{"start":100,"end":270,"state":"unassigned"}]);
    let b = call(
        &mut e,
        json!({"op":"review","timeline":a,"edits":[{"start":80,"end":180,"tid":"42"},{"start":105,"end":155,"tid":null}]}),
    );
    assert_eq!(b[0]["group"], 0);
    assert_eq!(b[1]["tid"], "42");
    assert_eq!(b[2]["state"], "unassigned");
    assert_eq!(b[3]["tid"], "42");
    assert_eq!(b[4]["end"], 270);
    for p in b.as_array().unwrap().windows(2) {
        assert_eq!(p[0]["end"], p[1]["start"])
    }
    assert!(e
        .call(
            &json!({"op":"review","timeline":b,"edits":[{"start":0,"end":280,"tid":"1"}]}),
            &[]
        )
        .is_err());
}
#[test]
fn slows_without_octave_drop() {
    let mut e = Engine::default();
    let pcm: Vec<_> = (0..12000)
        .flat_map(|i| {
            (std::f32::consts::TAU * 440. * i as f32 / 12000.)
                .sin()
                .to_le_bytes()
        })
        .collect();
    let Response::Bytes(y) = e.call(&json!({"op":"stretch","speed":0.5}), &pcm).unwrap() else {
        panic!()
    };
    let y = tunecore::floats(&y).unwrap();
    assert_eq!(y.len(), 24000);
    let crosses = y.windows(2).filter(|x| x[0] <= 0. && x[1] > 0.).count();
    assert!(crosses.abs_diff(880) < 5, "{crosses}");
}
const REEL: [u8; 32] = [
    69, 74, 78, 74, 81, 74, 78, 74, 69, 74, 78, 74, 76, 74, 71, 69, 69, 74, 78, 74, 81, 74, 78, 81,
    83, 81, 78, 74, 76, 74, 71, 74,
];
fn even(n: usize, at: usize, len: usize, notes: &[u8]) -> Value {
    json!((0..n)
        .map(|i| (at + i * len, at + (i + 1) * len - 2, notes[i % notes.len()]))
        .collect::<Vec<_>>())
}
/// Each written note as text, checked against UTF-16 offsets and frame order.
fn written(v: &Value) -> Vec<String> {
    let abc: Vec<u16> = v["abc"].as_str().unwrap().encode_utf16().collect();
    let mut char_end = 0;
    let mut frame = 0;
    v["notes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| {
            let n: Vec<usize> = serde_json::from_value(n.clone()).unwrap();
            assert!(char_end <= n[0] && n[0] < n[1] && n[1] <= abc.len());
            assert!(frame <= n[2] && n[2] < n[3]);
            (char_end, frame) = (n[1], n[2]);
            String::from_utf16(&abc[n[0]..n[1]]).unwrap()
        })
        .collect()
}
fn body(v: &Value) -> &str {
    let s = v["abc"].as_str().unwrap();
    let i = s.find("\nK:").unwrap() + 1;
    &s[i + s[i..].find('\n').unwrap() + 1..]
}
#[test]
fn notates_a_reel() {
    let mut e = Engine::default();
    let v = call(
        &mut e,
        json!({"op":"notate","events":even(32,4_300_000,30,&REEL),"title":"Sé 🎻"}),
    );
    assert_eq!((&v["meter"], &v["mode"]), (&json!("4/4"), &json!("Dmajor")));
    assert_eq!(v["bars"], 4);
    assert!((v["pulse"].as_f64().unwrap() - 30.).abs() < 1.);
    assert_eq!(body(&v), "Adfd adfd| Adfd edBA| Adfd adfa| bafd edBd|]");
    assert!(v["abc"]
        .as_str()
        .unwrap()
        .starts_with("X:1\nT:Sé 🎻\nM:4/4\nL:1/8\n"));
    let w = written(&v);
    assert_eq!(w.len(), 32);
    assert_eq!((&*w[0], &*w[24], &*w[31]), ("A", "b", "d"));
    assert_eq!(v["notes"][24][2], 4_300_720);
}
#[test]
fn notate_orders_and_hints() {
    let mut e = Engine::default();
    let events = even(24, 0, 32, &REEL);
    for m in ["4/4", "2/4", "3/4", "3/2", "6/8", "9/8", "12/8"] {
        let v = call(&mut e, json!({"op":"notate","events":events,"meter":m}));
        assert_eq!(v["meter"], m);
        assert_eq!(written(&v).len(), 24)
    }
    for (p, start) in [(0, "Adfd "), (1, "A| dfda "), (2, "Ad| fdad ")] {
        let v = call(
            &mut e,
            json!({"op":"notate","events":events,"meter":"4/4","pickup":p}),
        );
        assert!(body(&v).starts_with(start), "{}", body(&v))
    }
    // The signature follows the order. Accidentals last until the bar line.
    let v = call(
        &mut e,
        json!({"op":"notate","events":even(16,0,32,&[74,78,81,78]),"mode":"Dminor","meter":"4/4","pickup":0}),
    );
    assert_eq!(v["mode"], "Dminor");
    assert_eq!(body(&v), "d^faf dfaf| d^faf dfaf|]");
    // A hint is only a prior, and unknown names in it are ignored.
    let v = call(
        &mut e,
        json!({"op":"notate","events":events,"hint":{"meter":"7/8","mode":"?","dance":"rumba"}}),
    );
    assert_eq!(v["meter"], "4/4");
}
#[test]
fn notate_repeats() {
    // The third quaver is played twice but tracked as one crotchet.
    let mut e = Engine::default();
    let mut events = vec![];
    for (i, m) in REEL.iter().enumerate() {
        match i % 8 {
            2 => events.push((i * 30, i * 30 + 58, 78)),
            3 => {}
            _ => events.push((i * 30, i * 30 + 28, *m)),
        }
    }
    let mut run = |odds: f32| {
        let strikes: Vec<_> = (0..4).map(|i| json!([i * 240 + 90, odds])).collect();
        let v = call(
            &mut e,
            json!({"op":"notate","events":events,"strikes":strikes,"meter":"4/4","pickup":0}),
        );
        (written(&v).len(), v["notes"][3][5].clone())
    };
    assert_eq!(run(4.), (32, json!(0)));
    assert_eq!(run(-9.), (28, json!(0)));
    assert_eq!(run(-0.4), (32, json!(1)));
}
#[test]
fn notate_edges() {
    let mut e = Engine::default();
    let v = call(&mut e, json!({"op":"notate","events":[]}));
    assert_eq!((body(&v), &v["notes"]), ("z8 |]", &json!([])));
    for events in [
        json!([[5, 6, 69]]),
        json!([[0, 4_319_999, 69]]),
        json!([[0, 40, 1], [50, 80, 127]]),
        json!([[0, 30, 69], [4_319_900, 4_319_999, 71]]),
        even(4, 0, 3, &[60, 61]),
        even(500, 0, 7, &REEL),
        even(300, 0, 700, &REEL),
    ] {
        let v = call(&mut e, json!({"op":"notate","events":events}));
        assert!(!written(&v).is_empty() && body(&v).ends_with("|]"))
    }
    // A title cannot start a new field.
    let v = call(
        &mut e,
        json!({"op":"notate","events":even(8,0,30,&REEL),"title":"a\nK:G\r\\% b\u{0}"}),
    );
    assert_eq!(v["abc"].as_str().unwrap().matches('\n').count(), 6);
    let some = even(8, 0, 30, &REEL);
    let odd =
        json!({"op":"notate","events":some,"strikes":[[0,1e39],[7,-1e39],[15,1e39],[4_319_999,0]]});
    assert!(!written(&call(&mut e, odd)).is_empty());
    for (field, x, code) in [
        ("events", json!("x"), "events"),
        ("events", json!([[0, 10, 69], [5, 20, 70]]), "note"),
        ("events", even(200_001, 0, 10, &REEL), "session_limit"),
        ("pulse_frames", json!([0]), "pulse"),
        ("ornaments", json!([["roll"]]), "ornaments"),
        ("strikes", json!([[3]]), "strikes"),
        ("strikes", json!([[-3, 1.]]), "strikes"),
        ("strikes", json!([[9, 1.], [9, 1.]]), "strikes"),
        ("hint", json!(3), "hint"),
        ("hint", json!({"meter":4}), "hint"),
        ("meter", json!("5/4"), "meter"),
        ("mode", json!("H"), "mode"),
        ("pickup", json!(12), "pickup"),
        ("title", json!(4), "title"),
    ] {
        let mut req = json!({"op":"notate","events":some});
        req[field] = x;
        assert_eq!(e.call(&req, &[]).err(), Some(code), "{field}")
    }
}
#[test]
fn live_notes() {
    let tune = [69u8, 74, 78, 76, 74, 71, 69, 74, 0, 78];
    let mut phase = 0f32;
    let pcm: Vec<u8> = (0..12000 * 30)
        .flat_map(|i| {
            let m = tune[i / 3600 % tune.len()];
            phase += 440. * 2f32.powf((m as f32 - 69.) / 12.) / 12000.;
            let gate = if m == 0 || i % 3600 > 3400 { 0. } else { 0.2 };
            let wave = |h: f32| (std::f32::consts::TAU * h * phase).sin() / h;
            (gate * (wave(1.) + wave(2.) + wave(3.))).to_le_bytes()
        })
        .collect();
    let mut e = Engine::default();
    assert_eq!(
        e.call(&json!({"op":"start","live":1}), &[]).err(),
        Some("live")
    );
    let mut runs = vec![];
    for (live, block) in [(false, 4804), (true, 4804), (true, 480_000)] {
        call(&mut e, json!({"op":"start","live":live}));
        let mut notes: Vec<(usize, usize, u8)> = vec![];
        let mut sent = 0;
        for b in pcm.chunks(block) {
            sent += b.len() / 240;
            let Response::Json(v) = e.call(&json!({"op":"push"}), b).unwrap() else {
                panic!()
            };
            assert_eq!(v.get("notes").is_some(), live);
            if live {
                let new: Vec<(usize, usize, u8)> =
                    serde_json::from_value(v["notes"].clone()).unwrap();
                assert!(new.iter().all(|n| n.0 < n.1 && n.1 <= sent + 1));
                notes.extend(new)
            }
        }
        runs.push((notes, call(&mut e, json!({"op":"finish"}))))
    }
    // Live notes never change the analysis.
    assert_eq!(runs[0].1, runs[1].1);
    for (notes, last) in &runs[1..] {
        assert!(notes.windows(2).all(|p| p[0].1 <= p[1].0));
        let events: Vec<(usize, usize, u8)> =
            serde_json::from_value(last["events"].clone()).unwrap();
        let near = |a: &(usize, usize, u8)| {
            notes
                .iter()
                .any(|b| a.2 == b.2 && a.0.abs_diff(b.0) < 8 && a.1.abs_diff(b.1) < 8)
        };
        let close = events.iter().filter(|a| near(a)).count();
        assert!(events.len() > 80 && close * 10 >= events.len() * 9)
    }
}
