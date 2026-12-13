"""Rescore all named performances without reference IDs or directly linked tunes."""
import csv,sys,json,numpy as np,trad,multiprocessing as mp,tempfile
from pathlib import Path
from threadpoolctl import threadpool_limits
threadpool_limits(1)
files={Path(s).name:s for s in sys.argv[2:]}
refs=list(csv.DictReader(open('references.csv')))
removed=set(r['reference'] for r in refs)
targets=removed.copy()
for r in csv.DictReader(open('candidates.csv')):
 if r['tune_a'] in targets or r['tune_b'] in targets:removed.update([r['tune_a'],r['tune_b']])
db=json.load(open(sys.argv[1]))
db['settings']={s:v for s,v in db['settings'].items() if v['tune_id'] not in removed}
print(len(removed),'IDs omitted',file=sys.stderr)
with tempfile.NamedTemporaryFile(mode='w') as f:
 json.dump(db,f);f.flush();trad.setup(f.name)
del db
for name in sorted(set(r['file'] for r in refs)):
 trad.audio=trad.read(files[name])
 with mp.get_context('fork').Pool(5) as pool:
  for row in pool.imap(trad.run,range(0,len(trad.audio)//12000-9,5)):print(json.dumps([name,*row]),flush=True)
