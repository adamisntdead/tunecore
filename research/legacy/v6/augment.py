"""Generate known isolated voice, accompaniment and articulation times."""
import numpy as np
def sample(seed,mix=1):
 r=np.random.default_rng(seed)
 u=r.uniform;ch=r.choice
 sr=12000; step=u(.124,.209); offset=u(-.31,.31)
 tonic=int(r.integers(46,71)); scale=np.array([0,2,4,5,7,9,11,12,14,16,17,19])+tonic
 events=[];labels=[];a=.19
 for i in range(8):
  p=int(ch(scale[2:9]));d=step*u(.92,1.08)
  k=['roll','cut','treble','triplet','plain','plain','plain','plain'][(i+seed)%8]
  if k=='roll':pieces=[(p,.98),(p+ch([2,3,5]),u(.19,.38)),(p,.63),(p-ch([1,2,3]),u(.19,.36)),(p,.80)]
  elif k=='cut':pieces=[(p,.86),(p+ch([2,3,5]),u(.18,.37)),(p,.85)]
  elif k=='treble':pieces=[(p,.49),(p,.51),(p,.90)]
  elif k=='triplet':pieces=[(p,.66),(p+2,.66),(p+4,.68)]
  else:pieces=[(p,1),(p+ch([-5,-3,-2,0,2,5]),1)]
  if k!='plain':labels.append((k,a,p))
  for j,(m,v) in enumerate(pieces):
   l=v*d*u(.92,1.08);events.append((a,l,int(m),j==0 or k not in ('roll','cut')));a+=l
  for j in range(3):
   events.append((a,d,int(ch(scale)),True));a+=d
 lead=np.zeros(round((a+.15)*sr));bg=lead.copy()
 def voice(dst,a,l,m,g,w,attack=True,pluck=False):
  i=round(a*sr);z=dst[i:i+round(l*sr)];t=np.arange(len(z))/sr
  f=440*2**((m+offset+r.normal(0,.075)-69)/12)
  phase=2*np.pi*f*t+.22*np.sin(34*t)
  env=np.minimum(1,t/(.011 if attack else .003))*np.minimum(1,(l-t)/(.015 if attack else .003))
  if pluck:env*=np.exp(-5*t)
  y=np.zeros_like(t)
  for j,b in enumerate(w,1):
   if j*f>5750:break
   y+=b*np.sin(phase*j+u(0,6.28))
  if attack:y+=.42*np.exp(-130*t)*r.normal(size=len(t))
  z+=env*y*g
 def color():
  h=u(.1,1.65,14)/np.arange(1,15)**u(.18,1.6)
  if r.random()<.23:h[0]*=.12
  return h/np.linalg.norm(h)
 w=color();w2=color()
 for t,l,m,hit in events:
  voice(lead,t,l,m,u(.71,1.15),w,hit)
  if mix>=2:voice(bg,t+.026,l,m-12 if mix==2 else int(ch(scale)),.79,w2,hit)
  if mix==4:voice(bg,t+u(.01,.048),l,m,.72,w2,hit)
 if mix:
  for i,t in enumerate(np.arange(.1,a,step*2)):
   for n in [0,7,12,16]:voice(bg,t,step*2.35,tonic-17+ch([0,5,7])+n,u(.14,.46),w2,True,True)
  bg+=r.normal(size=len(bg))*.055
 for dst in [bg,lead]:
  for lag in [483,1062,1742]:dst[lag:]+=u(.05,.35)*dst[:-lag]
 from scipy.signal import lfilter
 if r.random()<.5:
  taps=r.normal(size=35);taps[0]+=5
  lead=lfilter(taps,[9],lead);bg=lfilter(taps,[9],bg)
 return lead,bg,events,labels,step
