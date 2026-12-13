"""One-window acceptance model. Scores are heuristic and not probabilities."""
import numpy as np,json,csv,sys
from pathlib import Path
from functools import lru_cache
@lru_cache(None)
def neighbours():
 links={}
 for r in csv.DictReader(open(Path(__file__).with_name('candidates.csv'))):
  for a,b in [('a','b'),('b','a')]:
   links.setdefault(r[a],{})[r[b]]=r['kind']
 return links
def vector(rows):
 if not rows:return np.zeros(5)
 scores=[r[-1] for r in rows]
 alt=[r[-1] for r in rows[1:] if neighbours().get(rows[0][2],{}).get(r[2])!='near']
 a=scores[0]
 return np.array([a,a-(scores[1] if len(scores)>1 else a),a-max(alt,default=a),a-np.mean(scores[1:6] or [a]),a-np.mean(scores[-4:])])
@lru_cache(None)
def model():return json.load(open(Path(__file__).with_name('gate.json')))
def evidence(rows):
 m=model()
 return float(vector(rows)@m['weights']+m['bias']) if rows else -10.
def status(rows):
 z=evidence(rows)
 return 'accept' if z>=1.1 else 'review' if z>=-.85 else 'unknown'
if __name__=='__main__':
 from sklearn.linear_model import LogisticRegression
 refs={(r['file'],int(r['start'])):r for r in csv.DictReader(open('references.csv'))}
 examples=[]
 for source in ['raw','negative']:
  for f,t,c,r in map(json.loads,open(source+'.jsonl')):
   if (f,t) not in refs and f!='noise':continue
   ref=refs.get((f,t),{'group':'noise','reference':'-'})
   examples.append((ref['group'],source,f,t,r,source=='raw' and r[0][0]==ref['reference']))
 dev=[(vector(r),ok) for g,s,f,t,r,ok in examples if g=='dev']
 x,y=map(np.asarray,zip(*dev))
 mean=x.mean(0);sd=x.std(0)+1e-5
 clf=LogisticRegression(C=.55,class_weight='balanced').fit((x-mean)/sd,y)
 w=clf.coef_[0]/sd
 json.dump(dict(weights=list(w),bias=float(clf.intercept_[0]-w@mean)),open('gate.json','w'))
 with open('gate_eval.csv','w') as dst:
  writer=csv.writer(dst);writer.writerow(['group','source','file','start','pick','correct','decision'])
  for g,s,f,t,r,ok in examples:writer.writerow([g,s,f,t,r[0][0] if r else '',int(ok),status(r)])
