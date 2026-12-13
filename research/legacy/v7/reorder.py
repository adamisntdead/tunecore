"""Reassemble real playing with changed order and pace. Uses V7 cuts as pseudo-labels."""
from repeat import *
import csv,sys,multiprocessing as mp
def trial(job):
 f,seed=job
 r=np.random.default_rng(seed)
 doc=json.load(open(Path('results')/f/'data.json'));g=doc['groups'][0]
 path=next((Path('../'+folder)/(f+'.m4a') for folder in ['input5','upload'] if (Path('../'+folder)/(f+'.m4a')).exists()),Path('../kil/query.m4a'))
 x=read(path);items=g['items'];parts=[np.array(p) for p in g['parts']]
 shift=int(r.choice([-3,-2,0,2,3]))
 seq=r.choice(len(items),size=6,replace=True)
 y=[np.zeros(round(r.uniform(.1,2.4)*sr))];starts=[];form=''
 for j in seq:
  it=items[j];a,b=it['edges'][0],it['edges'][-1]
  starts.append(sum(map(len,y))/sr)
  form+=it['part']
  speed=r.uniform(.83,1.22)
  data=x[a*60:b*60].copy()
  data[:120]*=np.linspace(0,1,120);data[-120:]*=np.linspace(1,0,120)
  ratio=2**(shift/12)
  cmd=['ffmpeg','-loglevel','error','-ar','12000','-ac','1','-f','f32le','-i','-','-af',f'asetrate={round(sr*ratio)},aresample=12000,atempo={speed/ratio}','-f','f32le','-']
  y.append(np.frombuffer(subprocess.check_output(cmd,input=data.astype('f').tobytes()),'f'))
 p,u,*_=analyze(np.concatenate(y),False)
 hits=align(p,parts,shift)
 got=''.join(v['part'] for v in hits)
 offsets=[min((abs(a-it['edges'][0]/200) for it in hits if it['part']==k),default=100) for a,k in zip(starts,form)]
 return [f,shift,form,got,sum(d<=.25 for d in offsets),sum(d<=.5 for d in offsets),*(round(d,3) if d<5 else '' for d in offsets)]
if __name__=='__main__':
 names=['query','dev10','dev09','dev08','dev04','dev12','dev13','dev06']
 w=csv.writer(sys.stdout);w.writerow('file shift planned inferred within250ms within500ms err1 err2 err3 err4 err5 err6'.split())
 with mp.Pool(4) as pool:
  for row in pool.imap(trial,[(name,1822+i) for i,name in enumerate(names*2)]):w.writerow(row);sys.stdout.flush()
