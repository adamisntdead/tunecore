"""Remove target titles and related entries, then rerun the entire search."""
import csv,json,sys,numpy as np,multiprocessing as mp
import trad
from pathlib import Path
from threadpoolctl import threadpool_limits
threadpool_limits(1)
refs=list(csv.DictReader(open('references.csv')))
removed=set(r['reference'] for r in refs)
targets=removed.copy()
for r in csv.DictReader(open('links.csv')):
 if r['id_a'] in targets or r['id_b'] in targets:removed.update([r['id_a'],r['id_b']])
d=json.load(open(sys.argv[1]))
d['settings']={s:v for s,v in d['settings'].items() if v['tune_id'] not in removed}
import tempfile
with tempfile.NamedTemporaryFile(mode='w') as f:
 json.dump(d,f);f.flush();trad.setup(f.name)
del d
def task(row):
 name,t,x=row
 c,flux,tuning=trad.sense(x)
 return name,t,round(tuning*100),trad.identify(c,flux)
def samples():
 for name in sorted(set(r['file'] for r in refs)):
  x=trad.read(Path(sys.argv[2])/name)
  for r in refs:
   t=int(r['start'])
   if r['file']==name and t%15==0:yield name,t,x[t*12000:(t+10)*12000]
 rng=np.random.default_rng(42)
 for i in range(24):
  y=rng.normal(size=120000)
  if i%3==0:y=np.cumsum(y)
  if i%3==1:y*=np.exp(-np.mod(np.arange(len(y)),rng.integers(2200,6400))/350)
  yield 'noise',i,y
with mp.get_context('fork').Pool(3) as pool:
 for row in pool.imap(task,samples()):print(json.dumps(row),flush=True)
