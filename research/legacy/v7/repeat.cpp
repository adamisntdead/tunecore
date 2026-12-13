#include <cmath>
#include <vector>
#include <algorithm>
using namespace std;
// Local alignment with a free start at every frame. Durations vary around one local clock.
extern "C" void scan(int frames,int notes,const float *em,const int *ref,float step,float* out,int *start,unsigned char *trace){
 const int N=frames+1;
 vector<float>a(N),b(N),cs(N);
 int lo=max(2,int(round(.50*step))),hi=round(1.63*step);
 for(int j=0;j<notes;j++){
  const float *p=em+frames*ref[j];
  for(int i=0;i<frames;i++)cs[i+1]=cs[i]+p[i];
  fill(b.begin(),b.end(),-1e7f);
  for(int d=lo;d<=hi;d++){
   float penalty=1.2f*powf(d/step-1,2),norm=1/sqrtf(d*step);
   for(int t=d;t<N;t++){
    float s=a[t-d]+norm*(cs[t]-cs[t-d])-penalty;
    if(s>b[t]){b[t]=s;trace[j*N+t]=d;}
   }
  }
  a.swap(b);
 }
 for(int i=0;i<N;i++){
  out[i]=a[i]/notes;
  int t=i;
  for(int k=notes-1;k>=0;k--)t-=trace[k*N+t];
  start[i]=t;
 }
}
