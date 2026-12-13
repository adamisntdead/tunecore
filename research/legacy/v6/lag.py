from listen import *
for name in ['Jacksons','TheHumoursOfBallyconnell','OverTheMoorToMaggie','HauntedHouse']:
 ref=np.loadtxt('tuneset-master/annotations/'+name+'.csv',delimiter=',')
 ev=np.loadtxt('predictions/'+name+'.notes',dtype=int)
 p=np.zeros(ev[-1,1]+3,int)
 for i,j,m in ev:p[i:j]=m
 y=truth(ref,len(p));v=y>0
 print(name, np.percentile(ref[:,1],[10,50,90]),np.percentile(ev[:,1]-ev[:,0],[10,50,90]),max((np.mean(np.roll(p,k)[v]==y[v]),k) for k in range(-60,61)))
 for j in range(0,len(p)-2000,6000):
  a=p[j:j+6000];b=y[j:j+6000];print(j//200,round(np.mean(a==b),2),max((round(np.mean(np.roll(a,k)==b),2),k) for k in range(-55,55)),end=' ')
 print()
