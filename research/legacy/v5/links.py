"""Find similar settings, but do not transitively merge tune IDs."""
import json,sys,string,collections,functools,csv
settings=list(json.load(open(sys.argv[1]))['settings'].items())
@functools.lru_cache(None)
def seq(i):
 a=[string.ascii_letters.index(c)%12 for c in settings[i][1]['contour']]
 return bytes((y-x)%12 for x,y in zip(a,a[1:]))
def lcs(a,b):
 mask=[0]*12
 for i,j in enumerate(b):mask[j]|=1<<i
 s=0
 for j in a:
  x=s|mask[j]
  s=x&~(x-((s<<1)|1))
 return s.bit_count()
w=csv.writer(sys.stdout);w.writerow(['setting_a','setting_b','id_a','id_b','shared_shapes','coverage','kind'])
for line in sys.stdin:
 i,j,n=map(int,line.split())
 u,a=settings[i];v,b=settings[j]
 if a['tune_id']==b['tune_id']:continue
 x,y=seq(i),seq(j)
 if min(len(x),len(y))<36:continue
 r=lcs(x,y)/min(len(x),len(y))
 if r>=.76:w.writerow([u,v,a['tune_id'],b['tune_id'],n,round(r,4),'near' if r>=.90 and n>=14 and min(len(x),len(y))>=58 else 'related'])
