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
