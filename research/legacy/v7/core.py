"""Headless analysis. No display, player, remote API, or network access required."""
import os
os.environ.setdefault('OPENBLAS_NUM_THREADS','1')
import json,sys,argparse,threading,subprocess
from pathlib import Path
import numpy as np
from listen import read,analyze,notes,sr
from process import process,settings,templates
from verify import verdict,consensus
from repeat import kernel
import trad
root=Path(__file__).resolve().parent
lock=threading.Lock()
catalogue=None
def init(index):
 global catalogue
 path=Path(index).resolve(strict=True)
 signature=(path,path.stat().st_size,path.stat().st_mtime_ns)
 if signature==catalogue:return
 so=root/'retrieve.so';cpp=root/'retrieve.cpp'
 if not so.exists() or so.stat().st_mtime<cpp.stat().st_mtime:
  subprocess.run(['c++','-std=c++17','-O3','-ffast-math','-shared','-fPIC',str(cpp),'-o',str(so)],check=True)
 catalogue=None
 trad.setup(path)
 catalogue=signature
def analyze_pcm(audio,index=None):
 x=np.asarray(audio,dtype='f')
 if x.ndim!=1 or len(x)<sr:raise ValueError('Need at least one second of mono 12 kHz PCM')
 if not np.isfinite(x).all():raise ValueError('Non-finite samples')
 base=dict(version='7.0',frame_ms=5,duration_s=len(x)/sr,accepted=[],hypotheses=[],phrases=[],events=[],ornaments=[],pulse_frames=[],status='unknown')
 peak=float(np.max(np.abs(x)))
 if peak<1e-6:return dict(base,reason='silence')
 p,u,c,t,_=analyze(x/peak,False)
 active=p[p>0]
 if len(active)<.12*len(p):return dict(base,reason='insufficient voiced material')
 events=notes(p,u)
 base.update(events=events,tuning_cents=round(t*100,2))
 if len(np.unique(active%12))<3 or len(events)<5:return dict(base,reason='insufficient melodic variation')
 groups=[];db={}
 if index and len(x)>=sr*10:
  with lock:
   init(index)
   kernel()
   trad.audio=x
   try:rows=[['input',*trad.run(t)] for t in range(0,len(x)//sr-9,5)]
   finally:trad.audio=None
   groups=list(settings(rows))
  if groups:db=templates(index,{g['sid'] for g in groups})
 d=process(p,u,groups,db)
 base.update(phrases=d['motifs'],pulse_frames=d['clock'],ornaments=[r[:4] for r in d['marks']])
 for g in d['groups']:
  decision,reasons=verdict(g)
  g['retrieval_status']=g.pop('status');g.pop('name',None)
  g.update(decision=decision,reasons=reasons,consensus=consensus(g))
  base['hypotheses'].append(g)
  if decision=='accept':base['accepted'].append({k:g[k] for k in ('tid','title','start','end','shift','sid')})
 if base['accepted']:base['status']='matches'
 elif any(g['decision']=='review' for g in base['hypotheses']):base['status']='review'
 else:base['reason']='no verified ID' if index else 'catalogue disabled'
 return base
def analyze_file(path,index=None):
 return analyze_pcm(read(path),index)
if __name__=='__main__':
 parser=argparse.ArgumentParser(description='TradCore 7. Emit one JSON document.')
 parser.add_argument('file');parser.add_argument('--index');parser.add_argument('-o','--output')
 args=parser.parse_args()
 result=json.dumps(analyze_file(args.file,args.index),allow_nan=False)
 if args.output:
  if Path(args.output).resolve() in [Path(x).resolve() for x in [args.file,args.index] if x]:parser.error('Output must differ from input')
  Path(args.output).write_text(result+'\n')
 else:print(result)
