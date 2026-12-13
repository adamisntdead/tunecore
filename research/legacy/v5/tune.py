s=open('initial.py').read()
s=s.replace('p=p/(p.max','''# Keep upper voices that coexist with a softer octave double.
  # Suppress candidates with little direct fundamental support.
  p+=.32*h(.5)+.28*h(1)-.12*h(4)
  p=p/(p.max''').replace('delta=max([-24,-12,0,12,24],key=lambda d:sum(row[n+d-36] if 36<=n+d<96 else -1 for row,n in zip(ev,ref)))','''def reg(d):
  idx=ref+d-36
  weight=np.clip((ref+d-52)/8,0,1)*np.clip((95-ref-d)/6,0,1)
  return np.mean(np.where((idx>=0)&(idx<60),ev[np.arange(len(ev)),idx.clip(0,59)],-1)+.50*weight)-.018*abs(d)
 delta=max([-24,-12,0,12,24],key=reg)''').replace('chosen=path(ev+.36*(m[None,:]==guide[:,None]))','''# Smooth the tessitura without forcing the reference pitch.
 bias=-.055*np.minimum(14,np.maximum(0,abs(m[None,:]-guide[:,None])-5))
 chosen=path(ev+.22*(m[None,:]==guide[:,None])+bias)''')
open('engine.py','w').write(s)
