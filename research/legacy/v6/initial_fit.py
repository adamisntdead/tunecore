from features import *
from simulate import sample
from sklearn.neural_network import MLPClassifier
import multiprocessing as mp
def batch(seed):
 a,b,events,_,_=sample(seed,seed%4)
 s=abs(spectrum(a+b));y=truth(events,len(s))
 rng=np.random.default_rng(seed)
 ids=np.where(y>0)[0][::4]
 v=feats(s,tuning(s))[ids]
 j=np.column_stack([y[ids]-42,np.argsort(-v[:,:,0],axis=1)[:,:5],rng.integers(0,len(midi),(len(ids),4))])
 i=np.arange(len(j))[:,None]
 return v[i,j].reshape(-1,v.shape[2]),(midi[j]==y[ids,None]).ravel()
if __name__=='__main__':
 with mp.Pool(4) as p: x,y=map(np.concatenate,zip(*p.map(batch,range(180))))
 clf=MLPClassifier(hidden_layer_sizes=(32,16),batch_size=1024,random_state=8,max_iter=26,verbose=True)
 clf.fit(x,y)
 np.savez('initial.npz',*clf.coefs_,*clf.intercepts_)
