"""Non-overlapping guide clip, synthetic equal-level mixtures of two recordings."""
from pathlib import Path
import csv
import subprocess
import sys
import numpy as np
from bindings.python import Engine
from tools.eval_dsp import sisdr

rows = csv.DictReader(open("../research/legacy/v7/audit7.csv"))
files = [Path(sys.argv[1])/r["file"] for r in rows if r["batch"]=="external"]
def take(f,start):
    raw = subprocess.check_output(["ffmpeg","-loglevel","error","-ss",str(start),"-i",str(f),
        "-t","5","-ar","12000","-ac","1","-f","f32le","-"])
    x = np.frombuffer(raw,"<f4")
    assert len(x)==60000
    return (x*(0.1/x.std())).astype("<f4")
w=csv.writer(sys.stdout,lineterminator="\n")
w.writerow(["target_index","other_index","auto_gain_db","guided_gain_db"])
with Engine(sys.argv[2] if len(sys.argv)>2 else None) as e:
    for i,f in enumerate(files):
        j=(i+7)%len(files)
        lead=take(f,18)
        mixture=lead+take(files[j],25)
        anchor=take(f,1)
        def gain(guide):
            y=np.frombuffer(e.call("focus",mixture.tobytes()+guide.tobytes(),anchor_samples=len(guide)),"<f4")
            return round(float(sisdr(y,lead)-sisdr(mixture,lead)),3)
        w.writerow([i,j,gain(anchor[:0]),gain(anchor)])
        sys.stdout.flush()
