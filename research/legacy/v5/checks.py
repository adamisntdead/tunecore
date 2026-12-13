"""Score hand-checked cells only. Overlapping audio and targeted selection can bias this."""
import sys,json
from collections import Counter
checks={}
for f in sys.argv[1:]:
 for r in json.load(open(f)):
  checks[r['file'],r['start'],r['end']]=r
for label in ['all','differences','agreements']:
 rows=[r for r in checks.values() if label=='all' or (r['draft']!=r['reference'])==(label=='differences')]
 print(label,len(rows),'checked cells across',len(set(r['file'] for r in rows)),'files')
 if rows:
  for key in ['draft','reference']:
   print(key,'exact',sum(r[key]==r['pitch'] for r in rows),'pitch class',sum((r[key]-r['pitch'])%12==0 for r in rows))
