from build import *
import csv
rows=[]
for n in [42,20,18]:
 rec=list(csv.DictReader(open('pairs.csv')))[n]
 def segment(name,t):
  a=read('../upload/'+name+'.m4a',t,8)
  return a/a.std()
 start=int(rec['start'])
 lead=segment(rec['target'],start);x=lead+segment(rec['other'],start+4)
 anchor=segment(rec['target'],1)
 y=focus(x,anchor)
 p,u,c,t,_=analyze(y,False)
 r=package('Mix · '+rec['target'],x,p,u,t,gestures(p,u,tempo(p,u)),notes(p,u),start,anchor)
 r['audio'].append(mp3(lead*.88/np.max(abs(lead))))
 r['test']=rec;rows.append(r)
Path('mix.json').write_text(json.dumps(rows))
