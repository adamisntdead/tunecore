from engine import *
import multiprocessing as mp
from itertools import groupby
from sets import segments
def render(job):
 path,seg,options,cents=job
 f,start,end,tid,title,key,*_=seg
 x=read(path)[round(start*12000):round(end*12000)]
 p,c,e=hear(x,cents)
 ans=[]
 for sid,shift in options:
  if sid not in temp:continue
  info=temp[sid];unit=info['unit'];notes=np.array(info['grid'])+shift
  if len(notes)<unit*4:continue
  n=unit*(4 if len(notes)<unit*8-4 else 8)
  for j in range(0,len(notes)-n+5,n):
   ref=notes[j:j+n]
   if len(ref)<n:ref=np.pad(ref,(0,n-len(ref)),mode='edge')
   score,b=align(c,ref)
   if score<.22:continue
   chosen,raw,guide,margin=decode(p,c,b,ref)
   ans.append(dict(file=f,title=title,key=key,id=tid,sid=sid,shift=shift,cents=cents,bar=j//unit+1,meter=info['meter'],dance=info['dance'],unit=unit,score=round(score,3),times=np.round(start+b*.02+.03,3).tolist(),pitch=chosen.tolist(),raw=raw.tolist(),guide=guide.tolist(),margin=margin.round(3).tolist()))
 ans.sort(key=lambda r:-r['score'])
 if not ans:return []
 keep=[]
 for item in ans:
  if item['score']<ans[0]['score']*.73:break
  if any(abs(r['times'][0]-item['times'][0])<.75*(item['times'][-1]-item['times'][0]) or np.mean(np.array(r['guide'])[:min(len(r['guide']),len(item['guide']))]%12==np.array(item['guide'])[:min(len(r['guide']),len(item['guide']))]%12)>.68 for r in keep):continue
  keep.append(item)
  if len(keep)>=4:break
 return sorted(keep,key=lambda r:r['times'][0])
if __name__=='__main__':
 from threadpoolctl import threadpool_limits
 threadpool_limits(1)
 files={Path(x).name:x for x in sys.argv[3:]}
 jobs=[];ids=set()
 for f,g in groupby(map(json.loads,open(sys.argv[2])),key=lambda r:r[0]):
  windows=list(g)
  for seg in segments(windows):
   _,s,t,tid,*_=seg
   matches=[(r[2],r[4]) for _,a,_,rows in windows if s<=a+5<t for r in rows[:1] if r[0]==tid]
   if not matches:continue
   opts=[k for k,n in collections.Counter(matches).most_common(4)]
   ids.update(k for k,d in opts)
   jobs.append((files[f],seg,opts,int(np.median([w[2] for w in windows if s<=w[1]+5<t]))))
 temp=json.loads(subprocess.check_output(['node',str(root/'templates.cjs'),sys.argv[1]],input=json.dumps(sorted(ids)).encode()))
 with mp.get_context('fork').Pool(4) as pool:
  for a in pool.imap(render,jobs):
   for r in a:print(json.dumps(r),flush=True)
