import sys,json,base64,subprocess,re,csv,struct
from pathlib import Path
from itertools import groupby
root=Path(__file__).resolve().parent
def title(s):
 if s.endswith(', the'):s='the '+s[:-5]
 return re.sub(r"'S\b","’s",s.title()).replace("'","’").replace('I’M ','I’m ').replace('Don’T ','Don’t ')
def notation(r,field):
 tonic,*mode=r['key'].split()
 mode=''.join(mode)[:3].lower()
 sig={'C':0,'D':2,'E':4,'F':-1,'G':1,'A':3,'B':5}.get(tonic[:1],0)+7*(tonic.count('#')-tonic.count('b'))+dict(dor=-2,min=-3,mix=-1,phr=-4,lyd=1,loc=-5).get(mode,0)
 key=tonic+mode
 if abs(sig)>7 or tonic=='?':sig=0;key='C'
 base={s:1 for s in 'FCGDAEB'[:max(0,sig)]} if sig>=0 else {s:-1 for s in 'BEADGCF'[:-sig]}
 unit=r['unit'];beat=3 if unit%3==0 else 2
 lines=['X:1','T:'+r['name'],'M:'+r['meter'],'L:1/8','K:'+key]
 bars=[];events=[]
 for j in range(0,len(r[field]),unit):
  acc={};groups=[]
  for i in range(j,j+unit,beat):
   group='';pos=i
   for m,run in groupby(r[field][i:i+beat]):
    n=len(list(run));events.append((pos,n,m));pos+=n
    _,a,s=min((abs(a-base.get(s,0))*3+abs(a)+int(a*sig<0),a,s) for s,b in zip('CDEFGAB',[0,2,4,5,7,9,11]) for a in [-1,0,1] if (b+a)%12==m%12)
    oct=(m-a)//12-5;note=s+','*(-oct) if oct<=0 else s.lower()+"'"*(oct-1)
    if acc.get(note,base.get(s,0))!=a:group+={0:'=',1:'^',-1:'_'}[a]
    acc[note]=a;group+=note+(str(n) if n>1 else '')
   groups.append(group)
  bars.append(' '.join(groups))
 for j in range(0,len(bars),4):lines.append(' | '.join(bars[j:j+4])+' |')
 return '\n'.join(lines)+']',events
def var(n):
 v=[n%128]
 while n>=128:n>>=7;v.insert(0,128+n%128)
 return bytes(v)
def midi(events,t):
 track=b'\0\xff\x51\x03\x07\xa1\x20\0\xc0\x28'
 for i,n,m in events:
  track+=bytes([0,144,m,90])+var(round(t[i+n]*1000)-round(t[i]*1000))+bytes([128,m,0])
 track+=b'\0\xff\x2f\0'
 return b'MThd'+struct.pack('>IHHH',6,0,1,500)+b'MTrk'+struct.pack('>I',len(track))+track
