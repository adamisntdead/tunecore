"""Regression with the same note matcher as the reference SDK."""
from bindings.python import Engine
from pathlib import Path
import csv, subprocess, sys
root=Path(__file__).resolve().parents[2]
labels={r['target']:r['file'] for r in csv.DictReader(open(root/'research/legacy/v7/external_ids.csv'))}
w=csv.writer(sys.stdout);w.writerow('name manual events matches'.split())
with Engine() as engine:
    for r in csv.DictReader(open(root/'research/legacy/v7/audit7.csv')):
        if r['batch']!='external': continue
        raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(Path(sys.argv[1])/r['file']),'-ar','12000','-ac','1','-f','f32le','-'])
        name=labels[r['target']]
        events=engine.analyze(raw)['events']
        ref=list(csv.reader(open(Path(sys.argv[2])/(name+'.csv'))))
        left=set(range(len(events)))
        for onset,duration,pitch in ref:
            a=round(float(onset)*200)
            choices=[(abs(events[i][0]-a),i) for i in left if events[i][2]==int(float(pitch)) and abs(events[i][0]-a)<=10]
            if choices:left.remove(min(choices)[1])
        w.writerow([name,len(ref),len(events),len(events)-len(left)]);sys.stdout.flush()
