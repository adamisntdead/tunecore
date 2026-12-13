"""Stress-test closed and open sets from published recordings using fixed 10s clips."""
from process import *
import multiprocessing as mp
def decode(f):
 x=read(f);p,u,*_=analyze(x,False)
 np.savez(Path('held')/(f.stem+'.npz'),p=p,u=u)
def rerun(f):
 import trad
 trad.audio=read(f)
 return [[f.name,*trad.run(t)] for t in range(0,len(trad.audio)//12000-9,10)]
if __name__=='__main__':
 import trad,tempfile
 files=sorted(Path('../test6').glob('*.mp3'))
 Path('held').mkdir(exist_ok=True)
 with mp.Pool(4) as pool:pool.map(decode,files)
 omit={r['target'] for r in csv.DictReader(open('external_ids.csv'))}
 d=json.load(open('../index.json'))
 d['settings']={k:v for k,v in d['settings'].items() if v['tune_id'] not in omit}
 with tempfile.NamedTemporaryFile(mode='w') as f:
  json.dump(d,f);f.flush();trad.setup(f.name)
 del d
 with mp.get_context('fork').Pool(4) as pool,open('exclude.jsonl','w') as dst:
  for rows in pool.imap(rerun,files):
   for r in rows:print(json.dumps(r),file=dst)
