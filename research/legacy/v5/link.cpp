#include <algorithm>
#include <vector>
#include <cstdint>
#include <unordered_map>
#include <cstdio>
using namespace std;
using u64=uint64_t;
struct Token{u64 key;int id;bool operator<(const Token &b)const{return key!=b.key?key<b.key:id<b.id;}};
int main(){
 vector<Token> tokens;int id=0;char buf[200000];
 while(fgets(buf,sizeof buf,stdin)){
  u64 key=0; int a=-1,n=0;
  for(unsigned char *p=(unsigned char*)buf;*p>=65;p++){
   int m=(*p>='a'?*p-'a':*p-'A'+26)%12;
   if(a>=0){key=((key<<4)|(m-a+12)%12)&0xffffffffffULL;if(++n>=10)tokens.push_back({key,id});}
   a=m;
  }
  ++id;
 }
 sort(tokens.begin(),tokens.end());
 unordered_map<u64,int> votes;
 for(size_t i=0,j;i<tokens.size();i=j){
  j=i+1;while(j<tokens.size()&&tokens[j].key==tokens[i].key)++j;
  if(j-i>200)continue;
  for(size_t p=i;p<j;p++){
   if(p>i&&tokens[p-1].id==tokens[p].id)continue;
   for(size_t q=p+1;q<j;q++)if(tokens[q].id!=tokens[q-1].id)++votes[((u64)tokens[p].id<<32)|tokens[q].id];
  }
 }
 for(auto &v:votes)if(v.second>=6)printf("%u %u %d\n",unsigned(v.first>>32),unsigned(v.first),v.second);
}
