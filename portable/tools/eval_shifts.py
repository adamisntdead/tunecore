"""One ten-second excerpt from each generated exercise. Run from portable/."""
import csv
from pathlib import Path
import sys
from bindings.python import Engine

sys.path.append(str(Path(__file__).resolve().parents[2]))
from examples.fixture import render

out = csv.writer(sys.stdout, lineterminator="\n")
out.writerow(["exercise", "shift", "top", "estimated"])
with Engine() as e:
    e.call("load", Path(sys.argv[1]).read_bytes())
    for i in range(24):
        shift = i % 12 - 5
        raw = render(i, shift)[:120000].astype("<f4").tobytes()
        picks = e.call("query", raw)["picks"]
        out.writerow([i, shift, picks[0]["tid"] if picks else "", picks[0]["shift"] if picks else ""])
