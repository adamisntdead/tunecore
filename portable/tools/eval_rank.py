"""Run from portable/ after cargo build --release. Arguments: database and audio directory."""
from pathlib import Path
import csv, subprocess, sys,statistics
root=Path(__file__).resolve().parents[2]
clips=[];targets=[]
for r in csv.DictReader(open(root/'research/legacy/v7/audit7.csv')):
    if r['batch']!='external': continue
    raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(Path(sys.argv[2])/r['file']),'-ar','12000','-ac','1','-f','f32le','-'])
    n=len(raw)//480000
    clips.append(raw[:n*480000])
    targets.extend([r['target']]*n)
assert len(targets)==110
out=subprocess.check_output(['target/release/bench',sys.argv[1]],input=b''.join(clips))
rows=[line.split() for line in out.decode().splitlines()]
assert len(rows)==len(targets)
w=csv.writer(sys.stdout)
w.writerow('expected actual shift milliseconds'.split())
for t,r in zip(targets,rows): w.writerow([t,*r])
print(sum(t==r[0] for t,r in zip(targets,rows)),statistics.median(int(r[-1]) for r in rows),file=sys.stderr)
