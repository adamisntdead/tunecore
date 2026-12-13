"""One fixed search result per ten seconds. Audio-only transcriber has no tune IDs."""
from listen import *
import csv,sys,json,multiprocessing as mp
targets=dict(zip('BallydesmondPolkaNo3 BrosnaSlide CorkHornpipe HauntedHouse HumoursOfGlendart JackieColemans Jacksons JimMorrisons JoeCooleys LiltingBanshee MaidsOfMountCisco OutOnTheOcean OverTheMoorToMaggie Skylark TheHumoursOfBallyconnell'.split(),'531 1414 49 1098 45 50 1311 71 1 60 432 108 115 632 210'.split()))
def identify(f):return next(k for k in targets if k.lower().replace('polka','') in f.lower())
def score(f):
 p,att,c,t,_=analyze(read(f),False)
 n=notes(p,att)
 r=identify(f.name)
 lab=np.loadtxt(Path(sys.argv[2])/(r+'.csv'),delimiter=',')
 y=truth(lab,len(p));v=y>0
 ev=[(round(a*200),int(m)) for a,d,m in lab]
 def matched(pc):
  left=set(range(len(n)));count=0
  for a,m in ev:
   pairs=[(abs(n[i][0]-a),i) for i in left if abs(n[i][0]-a)<=10 and (n[i][2]-m)%pc==0]
   if pairs:count+=1;left.remove(min(pairs)[1])
  return count
 np.savetxt(Path('predictions')/(r+'.notes'),np.array(n),fmt='%i')
 return r,len(ev),len(n),matched(128),matched(12),v.sum(),sum(y[v]==p[v]),sum((y[v]%12==p[v]%12)&(p[v]>0))
if __name__=='__main__':
 files=sorted(Path(sys.argv[1]).glob('*.mp3'))
 with open('outside.csv','w') as dst,mp.Pool(4) as pool:
  w=csv.writer(dst);w.writerow('file manual events matched matchedPC frames exact pc'.split())
  for r in pool.imap(score,files):w.writerow(r);dst.flush()
 baseline={(f,t):rows[0][0] if rows else '' for f,t,c,rows in map(json.loads,open('predictions/matcher.jsonl'))}
 with open('contest.csv','w') as dst:
  w=csv.writer(dst);w.writerow('file second target matcher folkfriend'.split())
  for f in files:
   gold=targets[identify(f.name)]
   ff={int(v.split()[0]):v.split()[1] for v in open(Path('predictions')/(f.stem+'.ff')).readlines()[2:] if v.strip()}
   for k,t in baseline:
    if k==f.name:w.writerow([identify(k),t,gold,baseline[k,t],ff.get(t,'')])
