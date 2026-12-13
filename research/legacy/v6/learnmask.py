from focus import *
from listen import read
from sklearn.neural_network import MLPClassifier
import sys
files=sorted(Path(sys.argv[1]).glob('*.m4a'))
audio=[read(f,0,85) for f in files]
def clip(i,t,n):
 x=audio[i][t*sr:(t+n)*sr];return x/(np.std(x)+1e-7)
rng=np.random.default_rng(863)
X=[];Y=[]
for trial in range(145):
 i,j=rng.choice(len(files),2,replace=False)
 a=tf(clip(i,int(rng.integers(10,32)),6))
 b=tf(clip(j,int(rng.integers(10,32)),6))*10**(-rng.uniform(0,10)/20)
 h=tf(clip(i,1,8))[::2]
 z=a+b
 v=describe(z,h).reshape(-1,17)
 prob=np.abs(z.ravel())**1.25
 idx=rng.choice(len(prob),4200,p=prob/prob.sum())
 X.append(v[idx])
 ratio=np.real(a.ravel()[idx]/(z.ravel()[idx]+1e-9))
 Y.append(rng.random(len(idx))<ratio)
for n,name in [(10,'mask'),(17,'target')]:
 net=MLPClassifier(hidden_layer_sizes=(26,12),max_iter=22,batch_size=1024,random_state=10,verbose=True)
 net.fit(np.concatenate(X)[:,:n],np.concatenate(Y))
 np.savez(name+'.npz',*net.coefs_,*net.intercepts_)
