import trad as t, numpy as np,sys,json,multiprocessing as mp,csv
from report import played
# File prefix, start time, target tune ID, reference tonic (C=0)
cases=[('Dunp',15,'1980',9),('Don',15,'2309',2),('Far',15,'1164',7),('Far',80,'774',7),('Fat',15,'1246',7),('Gar',15,'3434',7),('Hig',15,'3599',7)]
def test(case):
 (prefix,ts,tid,root),i=case
 file=next(t.Path(sys.argv[2]).glob(prefix+'*.m4a'))
 x=np.frombuffer(t.subprocess.check_output(['ffmpeg','-v','error','-ss',str(ts),'-t','10.5','-i',str(file),'-af','rubberband=pitch='+str(2**(i/12)),'-ar','12000','-ac','1','-f','f32le','-']),np.float32)[:120000]
 c,flux,tuning=t.sense(x)
 r=t.identify(c,flux)[0]
 key=played(r[3],r[4])
 return [file.name,ts,i,tid,played('C',(root+i)%12).strip(),*r,key,int(r[0]==tid),int(r[0]==tid and key.split()[0]==played('C',(root+i)%12).strip())]
if __name__=='__main__':
 t.setup(sys.argv[1])
 w=csv.writer(sys.stdout)
 w.writerow('file start_s artificial_shift expected_id reference_root id name setting mode detected_shift score estimated_played correct_id correct_both'.split())
 with mp.get_context('fork').Pool(5) as pool:
  for row in pool.imap(test,[(a,i) for a in cases for i in range(-5,7)]):w.writerow(row);sys.stdout.flush()
