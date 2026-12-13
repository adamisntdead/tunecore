#include <cmath>
#include <vector>
#include <algorithm>
using namespace std;
// Free recording start. Each reference quaver consumes variable elapsed time.
extern "C" float align_grid(int n,int m,float *chroma,int *score,float beat,int *bounds){
 vector<float>a(n+1),b(n+1),v(n+1);
 vector<unsigned char> trace((n+1)*m);
 int lo=max(2,int(beat*.53)),hi=int(beat*1.53+.5);
 for(int j=0;j<m;j++){
  int note=(score[j]%12+12)%12;
  for(int i=0;i<n;i++)v[i+1]=v[i]+chroma[12*i+note];
  fill(b.begin(),b.end(),-1e7f);
  for(int d=lo;d<=hi;d++){
   float penalty=1.18f*(d/beat-1)*(d/beat-1);
   float norm=1/sqrtf(d*beat);
   for(int t=d;t<=n;t++){
    float s=a[t-d]+norm*(v[t]-v[t-d])-penalty;
    if(s>b[t]){b[t]=s;trace[j*(n+1)+t]=d;}
   }
  }
  a.swap(b);
 }
 bounds[m]=max_element(a.begin(),a.end())-a.begin();
 for(int j=m-1;j>=0;j--)bounds[j]=bounds[j+1]-trace[j*(n+1)+bounds[j+1]];
 return a[bounds[m]]/m;
}
