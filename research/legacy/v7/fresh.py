"""Fresh labelled probes synthesized from human note annotations. No underlying recordings used."""
from process import *
from verify import verdict
import multiprocessing as mp,trad,string,tempfile
def motifs6(m):
 a=bytes([int(k)%12 for j,k in enumerate(m) if not j or k%12!=m[j-1]%12])
 return {a[i:i+6] for i in range(len(a)-5)}
def prep():
 previous={s['file'] for s in csv.DictReader(open('external_ids.csv'))}
 files=sorted(f for f in Path('../tuneset-master/annotations').glob('*.csv') if f.stem not in previous)
 refs={f.stem:motifs6(np.loadtxt(f,delimiter=',')[:,2].astype(int).tolist()) for f in files}
 db=json.load(open('../index.json'))
 scores={k:collections.Counter() for k in refs}
 for s in db['settings'].values():
  v=motifs6([string.ascii_letters.index(c) for c in s['contour']])
  for f,a in refs.items():
   tid=s['tune_id'];scores[f][tid]=max(scores[f][tid],len(v&a))
 return files, {f:q.most_common(2) for f,q in scores.items()}
def build(job):
 i,f=job
 r=np.random.default_rng(59918+i);notes=np.loadtxt(f,delimiter=',')
 shift=int(r.integers(-5,7));rate=r.uniform(.9,1.14)
 notes[:,:2]/=rate
 x=np.zeros(round((notes[-1,0]+notes[-1,1]+.5)*sr))
 h=np.arange(1,10);amp=r.uniform(.4,1.3,9)/h**.87
 cents=r.uniform(-.22,.22)
 for a,d,m in notes:
  z=x[round(sr*a):round(sr*(a+d))]
  t=np.arange(len(z))/sr;f0=440*2**((m+shift+cents+r.normal(0,.06)-69)/12)
  osc=np.sin((2*np.pi*f0*t+.13*np.sin(34*t))[:,None]*h+r.uniform(0,6.28,9))
  z+=np.minimum(1,t*120)*np.minimum(1,(d-t)*70)*(osc@(amp*(h*f0<5600)))
 x+=.19*np.roll(x,925)+r.normal(0,.08,len(x))
 p,u,*_=analyze(x,False)
 np.savez(Path('fresh_audio')/(f.stem+'.npz'),x=x.astype('f'),p=p,u=u,shift=shift)
def search(f):
 with np.load(Path('fresh_audio')/(f.stem+'.npz')) as z:trad.audio=z['x']
 return [[f.name,*trad.run(t)] for t in range(0,len(trad.audio)//sr-9,10)]
def grade(job):
 f,ws=job
 with np.load(Path('fresh_audio')/(f.stem+'.npz')) as z:p,u,shift=z['p'],z['u'],int(z['shift'])
 groups=process(p,u,list(settings(ws)),templates_db)['groups']
 chosen=[g['tid'] for g in groups if verdict(g)[0]=='accept']
 (target,overlap),(_,other)=refs[f.stem]
 return [kind,f.stem,shift,target,overlap,other,len(ws),sum(bool(row[3]) and row[3][0][0]==target for row in ws),' '.join(chosen),int(target in chosen),int(any(x!=target for x in chosen))]
if __name__=='__main__':
 Path('fresh_audio').mkdir(exist_ok=True)
 files,refs=prep();json.dump(refs,open('fresh_targets.json','w'))
 with mp.Pool(4) as pool:pool.map(build,enumerate(files))
 with open('fresh.csv','w') as dst:
  w=csv.writer(dst);w.writerow('batch tune shift target shared next_shared clips top1 accepted correct wrong'.split())
  for kind in ['present','removed']:
   if kind=='present':trad.setup('../index.json')
   else:
    omit={v[0][0] for v in refs.values()}
    d=json.load(open('../index.json'))
    d['settings']={k:v for k,v in d['settings'].items() if v['tune_id'] not in omit}
    with tempfile.NamedTemporaryFile(mode='w') as f:
     json.dump(d,f);f.flush();trad.setup(f.name)
    del d
   with mp.get_context('fork').Pool(4) as pool:rows=pool.map(search,files)
   json.dump(rows,open('fresh_'+kind+'.json','w'))
   templates_db=templates('../index.json',{s['sid'] for ws in rows for s in settings(ws)})
   with mp.get_context('fork').Pool(4) as pool:
    for r in pool.imap(grade,zip(files,rows)):w.writerow(r);dst.flush()
