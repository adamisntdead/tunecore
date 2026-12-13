"""Fixed within-file retrieval with a five-second gap. No reference titles used by search."""

import csv, sys, tempfile
from pathlib import Path
from tradcore import analyze_file, Archive


def run(root):
    manifest = Path(__file__).resolve().parents[1] / "legacy/v7/audit7.csv"
    with manifest.open() as f:
        files = [r["file"] for r in csv.DictReader(f) if r["batch"] == "external"]
    assert len(files) == 15
    with tempfile.TemporaryDirectory() as t:
        db = Archive(Path(t) / "db")
        queries = []
        for i, name in enumerate(files):
            d = analyze_file(root / name)
            q = {"events": [r for r in d["events"] if r[1] <= 2000]}
            ref = {"events": [r for r in d["events"] if r[0] >= 3000]}
            queries.append(q)
            db.put(str(i), ref)
        w = csv.writer(sys.stdout)
        w.writerow("index query_notes rank shift score start_s best_other".split())
        for i, q in enumerate(queries):
            try:
                hits = db.search(q, limit=15)
            except ValueError:
                hits = []
            other = next((x["score"] for x in hits if x["recording_id"] != str(i)), "")
            h = next(
                (
                    [j + 1, x["shift"], x["score"], x["start_s"]]
                    for j, x in enumerate(hits)
                    if x["recording_id"] == str(i)
                ),
                [""] * 4,
            )
            w.writerow([i, len(q["events"]), *h, other])


if __name__ == "__main__":
    run(Path(sys.argv[1]))
