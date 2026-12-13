import re,json,sys,csv
from gate import status
def played(mode,shift):
 m=re.match('([A-G])([b#]?)(.*)',mode)
 if not m:return '?'
 note,alt,quality=m.groups()
 root=('C D EF G A B'.index(note)+{'b':-1,'#':1,'':0}[alt]+shift)%12
 return 'C Db D Eb E F F# G Ab A Bb B'.split()[root]+' '+quality
def report(src):
 w=csv.writer(sys.stdout)
 w.writerow(['file','start_s','tuning_cents','id','tune','setting','written','shift','estimated_played','score','runner_up','decision'])
 for line in src:
  name,t,c,rows=json.loads(line)
  if rows:
   tid,title,sid,key,shift,score=rows[0]
   w.writerow([name,t,c,tid,title,sid,key,shift,played(key,shift),score,rows[1][1] if len(rows)>1 else '',status(rows)])
if __name__=='__main__':report(sys.stdin)
