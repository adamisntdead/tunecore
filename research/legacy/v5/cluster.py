"""Near matches form setting-level components. Never rewrite a tune ID."""
import csv,collections
parent={}
def root(x):
 parent.setdefault(x,x)
 while x!=parent[x]:
  parent[x]=parent[parent[x]]
  x=parent[x]
 return x
tunes={}
for r in csv.DictReader(open('candidates.csv')):
 if r['kind']=='near':
  x,y=root(r['a']),root(r['b'])
  parent[max(x,y)]=min(x,y)
  tunes.update({r['a']:r['tune_a'],r['b']:r['tune_b']})
with open('families.csv','w') as f:
 w=csv.writer(f);w.writerow(['group','setting','tune'])
 for s in sorted(parent,key=root):w.writerow([root(s),s,tunes[s]])
print(len(set(map(root,parent))),len(parent))
