use std::{io::Read, time::Instant};
fn main() {
    let now = Instant::now();
    let db =
        tunecore::db::Db::read(&std::fs::read(std::env::args().nth(1).unwrap()).unwrap()).unwrap();
    eprintln!("load_ms {}", now.elapsed().as_millis());
    let mut buf = vec![0; 480000];
    while std::io::stdin().read_exact(&mut buf).is_ok() {
        let x: Vec<_> = buf
            .chunks_exact(4)
            .map(|p| f32::from_le_bytes(p.try_into().unwrap()))
            .collect();
        let now = Instant::now();
        let (_, hits) = db.identify(&x, 3);
        println!(
            "{} {} {}",
            hits.first().map(|h| db.settings[h.id].tid).unwrap_or(0),
            hits.first().map(|h| h.shift).unwrap_or(0),
            now.elapsed().as_millis()
        );
    }
}
