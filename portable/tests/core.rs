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
