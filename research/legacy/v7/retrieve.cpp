#include <algorithm>
#include <vector>
#include <cmath>
using namespace std;
using byte_t=unsigned char;
struct Hit {int s,p;};
static vector<Hit> index5[20736];
static byte_t* notes;
static int* offsets;
static int countDB;
// A five-note shape is independent of the starting pitch.
int shape(byte_t *v){
 int a=0;
 for(int k=1;k<5;k++) a=a*12+(12+v[k]-v[0])%12;
 return a;
}
extern "C" void build(int n,byte_t* b,int* off){
 for(auto&v:index5)v.clear();
 countDB=n;notes=b;offsets=off;
 for(int i=0;i<n;i++)
  for(int j=off[i];j+5<=off[i+1];j++)
   index5[shape(b+j)].push_back({i,j});
}
// Semi-global sequence alignment with free starts in the setting.
float alignScore(float *q,int m,int s,int key){
 vector<float> row(m+1);
 for(int j=1;j<=m;j++)row[j]=row[j-1]-.42f;
 float best=-1e6;
 for(int i=offsets[s];i<offsets[s+1];i++){
  float diag=0; int c=(notes[i]+key)%12;
  for(int j=1;j<=m;j++){
   float prev=row[j];
   row[j]=max(diag+q[12*(j-1)+c],max(row[j-1]-.42f,prev-.42f));
   diag=prev;
  }
  best=max(best,row[m]);
 }
 return best/sqrtf(m);
}
extern "C" void search(float *q,int m,float *out,int *keys){
 vector<float> score(countDB,-1000);
 vector<int> shifts(countDB);
 vector<int> seen;
 vector<byte_t> melody(m);
 for(int j=0;j<m;j++)melody[j]=max_element(q+j*12,q+j*12+12)-(q+j*12);
 for(int j=0;j<=m-5;j++){
  auto &hits=index5[shape(&melody[j])];
  if(hits.size()>38000)continue;
  for(auto h:hits){
   int start=h.p-j, k=(melody[j]+12-notes[h.p])%12;
   int lo=max(0,offsets[h.s]-start),hi=min(m,offsets[h.s+1]-start);
   if(hi-lo<min(m,26))continue;
   float z=0;
   for(int t=lo;t<hi;t++)z+=q[12*t+(notes[start+t]+k)%12];
   z/=sqrtf(hi-lo);
   if(z>score[h.s]){
    if(score[h.s]==-1000)seen.push_back(h.s);
    score[h.s]=z;shifts[h.s]=k;
   }
  }
 }
 int top=min(42,(int)seen.size());
 partial_sort(seen.begin(),seen.begin()+top,seen.end(),[&](int a,int b){return score[a]>score[b];});
 for(int j=0;j<top;j++){
  int s=seen[j];int k=shifts[s];
  float val=alignScore(q,m,s,k);
  if(val>out[s]){out[s]=val;keys[s]=k;}
 }
}

// Each nominal quaver emits 2 through 6 quarter-quaver frames.
// dp[t,i] ends on setting note i at frame t. Free start and end in score.
extern "C" float elastic(float *x,int n,int s,int key){
 const int len=offsets[s+1]-offsets[s],w=len+1;
 vector<float> dp(7*w,-1e5), emit(7*w);
 fill(dp.begin(),dp.begin()+w,0);
 vector<int> pc(w);
 for(int j=1;j<w;j++)pc[j]=(key+notes[offsets[s]+j-1])%12;
 for(int t=1;t<=n;t++){
  float *cur=&dp[t%7*w], *prev=&dp[(t+6)%7*w];
  float *v=&emit[t%7*w],*u=&emit[(t+6)%7*w];
  for(int j=1;j<w;j++){
   v[j]=u[j]+x[12*(t-1)+pc[j]];
   cur[j]=prev[j]-.125f;
  }
  for(int d=2;d<=min(t,6);d++){
   float *row=&dp[(t+7-d)%7*w],*old=&emit[(t+7-d)%7*w];
   float penalty=.053f*(d-4)*(d-4);
   for(int j=1;j<w;j++)cur[j]=max(cur[j],row[j-1]+v[j]-old[j]-penalty);
  }
  for(int j=2;j<w;j++)cur[j]=max(cur[j],cur[j-1]-.46f);
 }
 float *last=&dp[n%7*w];
 return *max_element(last+1,last+w)/(n*.25f);
}
