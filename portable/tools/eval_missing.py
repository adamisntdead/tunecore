"""Remove the 15 proxy IDs. Score 30 s per recording with matched pack pairs."""
import csv
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from bindings.python import Engine
from tools.compile import build

legacy = Path(__file__).resolve().parents[2] / "research/legacy/v7"


def check(job):
    path, target, db, scores = job
    audio = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i", str(path),
                                     "-t", "30", "-ar", "12000", "-ac", "1", "-f", "f32le", "-"])
    with Engine() as engine:
        engine.call("load", db.read_bytes())
        engine.call("scores", scores.read_bytes())
        doc = engine.analyze(audio)
        return [target, len(doc["windows"]), sum(bool(w["picks"]) for w in doc["windows"]),
                len(doc["groups"]), sum(g["decision"] == "supported" for g in doc["groups"])]


if __name__ == "__main__":
    from contextlib import redirect_stdout
    refs = [r for r in csv.DictReader((legacy / "audit7.csv").read_text().splitlines())
            if r["batch"] == "external"]
    targets = {r["target"] for r in refs}
    assert len(targets) == 15
    with tempfile.TemporaryDirectory() as tmp:
        path, db, scores = [Path(tmp) / s for s in ["missing.json", "x.tcd", "x.tcs"]]
        d = json.loads(Path(sys.argv[1]).read_bytes())
        d["settings"] = {k:v for k,v in d["settings"].items() if v["tune_id"] not in targets}
        path.write_text(json.dumps(d))
        with redirect_stdout(sys.stderr):
            build(path, db, scores)
        jobs = [(Path(sys.argv[2]) / r["file"], r["target"], db, scores) for r in refs]
        out = csv.writer(sys.stdout, lineterminator="\n")
        out.writerow(["excluded", "windows", "with_picks", "groups", "supported"])
        with ProcessPoolExecutor(3) as pool:
            for row in pool.map(check, jobs):
                out.writerow(row)
                sys.stdout.flush()
