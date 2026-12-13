from score6 import *
import json,csv,sys
dest=Path(sys.argv[2]);dest.mkdir(exist_ok=True)
with open(dest/'ornaments.csv','w') as dst:
 w=csv.writer(dst);w.writerow(['recording','candidate','start','end','midi','review'])
 for f in sorted(Path(sys.argv[1]).glob('*.json')):
  d=json.load(open(f));name=f.stem
  for k,a,b,m,_ in d['marks']:w.writerow([name,k,a/200,b/200,m,''])
  with open(dest/(name+'.csv'),'w') as o:
   out=csv.writer(o);out.writerow(['start','end','midi']);out.writerows((i/200,j/200,m) for i,j,m in d['events'])
  (dest/(name+'.mid')).write_bytes(midi_file(d['events']))
  with np.load(f.with_suffix('.npz')) as archive:
   p=archive['p'];u=archive['u']
  cells=[]
  for i,s in d['steps']:
   if len(p[i:])>100:cells.extend(grid(p[i:i+3200],u[i:i+3200],s))
  (dest/(name+'.abc')).write_text(abc(cells,name)+'\n')
