from motif import motifs
from repeat import *
from stable import detect,local,old
from sets import segments
from library import templates,pick
import csv,sys
def settings(ws):
 for i,seg in enumerate(segments(ws)):
  name,start,end,tid,title,key,votes,total,status=seg
  rows=[r for r in ws if start<=r[1]+5<=end and r[3] and r[3][0][0]==tid]
  if len(rows)<2:continue
  (_,_,sid,shift),_=pick(rows)
  # Include weak and empty windows in the support denominator.
  total=sum(start<=r[1]+5<=end for r in ws)
  gap=float(np.median([r[3][0][-1]-r[3][1][-1] if len(r[3])>=2 else 0 for r in rows]))
  yield dict(win_rate=len(rows)/max(1,total),gap=round(gap,5),name=name,title=title,key=key,tid=tid,sid=sid,shift=shift,status=status,start=start,end=end)
def process(p,u,segs,db):
 clock=local(p,u);marks=detect(p,u,clock)
 groups=[]
 for s in segs:
  if s['sid'] not in db:continue
  temp=db[s['sid']];parts=split(temp)
  lo=max(0,round((s['start']-4)*200));hi=min(len(p),round((s['end']+6)*200))
  items=align(p[lo:hi],parts,s['shift'])
  for item in items:
   edges=[i+lo for i in item['edges']];item['edges']=edges
   item['bpm']=round(12000*(len(edges)-1)/(edges[-1]-edges[0])/(3 if temp['unit']%3==0 else 2),1)
   item['observed']=[]
   for a,b in zip(edges,edges[1:]):
    v=p[a:b];hist=np.bincount(v,weights=.23+np.hanning(len(v))**.45,minlength=96)
    pc=hist.reshape(-1,12).sum(0);pc[0]-=hist[0]
    j=pc.argmax()
    item['observed'].append(int(hist[j::12].argmax()*12+j) if pc[j]>.3*hist.sum() else 0)
  score=sum(r['edges'][-1]-r['edges'][0] for r in items)/max(1,hi-lo)
  groups.append(dict(**s,unit=temp['unit'],meter=temp['meter'],dance=temp['dance'],coverage=round(score,3),parts=[(v+s['shift']).tolist() for v in parts],items=items))
 return dict(motifs=motifs(p,clock),groups=groups,marks=marks,old=old(p,u),clock=clock[::200].tolist(),length=len(p)/200)
def save(doc,dest):
 dest=Path(dest);dest.mkdir(exist_ok=True,parents=True)
 (dest/'data.json').write_text(json.dumps(doc))
 with open(dest/'parts.csv','w') as dst:
  w=csv.writer(dst);w.writerow('title id setting part take start end bpm score'.split())
  for g in doc['groups']:
   count=collections.Counter()
   for r in g['items']:
    k=r['part'];count[k]+=1
    w.writerow([g['title'],g['tid'],g['sid'],k,count[k],r['edges'][0]/200,r['edges'][-1]/200,r['bpm'],r['quality']])
 with open(dest/'ornaments.csv','w') as dst:
  w=csv.writer(dst);w.writerow('pass candidate start end midi'.split())
  for v,k in [('V6','old'),('V7','marks')]:
   for kind,a,b,m,_ in doc[k]:w.writerow([v,kind,a/200,b/200,m])
