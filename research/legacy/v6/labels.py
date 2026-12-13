import numpy as np,json,string,glob,collections,sys
from pathlib import Path
def motifs(s):
 s=bytes([m%12 for i,m in enumerate(s) if not i or m%12!=s[i-1]%12])
 return {s[i:i+6] for i in range(len(s)-5)}
d=json.load(open('index.json'));ref={}
for f in sorted(Path('tuneset-master/annotations').glob('*.csv')):
 n=f.stem.replace('Polka','').lower()
 if any(n in a.stem.lower() for a in Path('test6').glob('*.mp3')):
  ref[f.stem]=motifs(np.loadtxt(f,delimiter=',')[:,2].astype(int).tolist())
scores={f:collections.Counter() for f in ref}
for r in d['settings'].values():
 s=motifs([string.ascii_letters.index(c) for c in r['contour']])
 for f,v in ref.items():
  a=r['tune_id'];scores[f][a]=max(scores[f][a],len(s&v))
for f,c in scores.items():print(f,[(k,d['aliases'][k][0],n) for k,n in c.most_common(2)])
