"""Alternate engine order over the same clips. Pass old .so, new .so, pack, audio dir."""
from pathlib import Path
import csv
import sys
import subprocess
import time
from bindings.python import Engine

rows = csv.DictReader(open("../research/legacy/v7/audit7.csv"))
pack = Path(sys.argv[3]).read_bytes()
w = csv.writer(sys.stdout,lineterminator="\n")
w.writerow(["target","clip","before","after","old_cpu_ms","new_cpu_ms","old_wall_ms","new_wall_ms"])
with Engine(sys.argv[1]) as old, Engine(sys.argv[2]) as new:
    for engine in [old,new]:
        engine.call("load",pack)
    i = 0
    for row in rows:
        if row["batch"]!="external":
            continue
        path = Path(sys.argv[4])/row["file"]
        raw = subprocess.check_output(["ffmpeg","-loglevel","error","-i",str(path),
            "-ar","12000","-ac","1","-f","f32le","-"])
        for j in range(len(raw)//480000):
            block = raw[j*480000:(j+1)*480000]
            result = {}
            for e in ([old,new] if i%2==0 else [new,old]):
                start = time.monotonic()
                cpu = time.process_time()
                picks = e.call("query",block)["picks"]
                result[e]=(picks[0]["tid"] if picks else "",
                           round((time.process_time()-cpu)*1000,2),
                           round((time.monotonic()-start)*1000,2))
            w.writerow([row["target"],j]+[v for pair in zip(result[old],result[new]) for v in pair])
            sys.stdout.flush()
            i+=1
