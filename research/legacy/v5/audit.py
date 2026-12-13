from decisions import *
labels={(r['file'],int(r['start'])):r for r in csv.DictReader(open('references.csv'))}
w=csv.writer(sys.stdout);w.writerow('file start batch catalogue target top context old new'.split())
for run in ['raw','missing']:
 counts=Counter()
 for f,g in groupby(map(json.loads,open(run+'.jsonl')),key=lambda row:row[0]):
  ws=list(g)
  for point,(_,tid,verdict,v) in zip(ws,decide(ws)):
   _,t,_,r=point
   if (f,t) not in labels:continue
   batch=labels[f,t]['group']
   goal=labels[f,t]['reference']
   top=r[0][0] if r else None
   w.writerow([f,t,batch,run,goal,top,tid,status(r),verdict])
   counts[batch,'total']+=1
   counts[batch,'old accepts']+=status(r)=='accept'
   counts[batch,'old correct']+=status(r)=='accept' and goal==top
   counts[batch,'new accepts']+=verdict=='accept'
   counts[batch,'new correct']+=verdict=='accept' and goal==tid
 print(run,counts,file=sys.stderr)
