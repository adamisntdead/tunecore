"""Sensitivity check for near duplicates. Withhold aliases plus shared melodic material."""
from fresh import *
import fresh,re
from repair_labels import fix
def norm(a):return re.sub('[^a-z0-9]','',a.lower().replace(', the',''))
if __name__=='__main__':
 targets=json.load(open('fresh_targets.json'));files=[f for f in sorted(Path('../tuneset-master/annotations').glob('*.csv')) if f.stem in targets]
 anchors={s[0][0] for s in targets.values()}|set(fix.values())
 for f,k in fix.items():targets[f][0][0]=k
 fresh.refs=targets
 d=json.load(open('../index.json'));aliases=d['aliases']
 keys={norm(a) for k in anchors for a in aliases.get(k,[]) if len(norm(a))>=6}
 omit=anchors|{k for k,v in aliases.items() if any(norm(a) in keys for a in v)}
 def intervals(s):
  q=[string.ascii_letters.index(k) for k in s['contour']]
  q=bytes((a-b)%12 for a,b in zip(q[1:],q) if (a-b)%12)
  return {q[i:i+7] for i in range(len(q)-6)}
 refs=[intervals(s) for s in d['settings'].values() if s['tune_id'] in anchors]
 for s in d['settings'].values():
  v=intervals(s)
  if any(len(v&ref)>=max(8,.32*min(len(v),len(ref))) for ref in refs):omit.add(s['tune_id'])
 json.dump(sorted(omit),open('family_removed.json','w'))
 d['settings']={s:v for s,v in d['settings'].items() if v['tune_id'] not in omit}
 with tempfile.NamedTemporaryFile(mode='w') as f:
  json.dump(d,f);f.flush();trad.setup(f.name)
 del d
 fresh.kind='family_removed'
 with mp.get_context('fork').Pool(4) as pool:rows=pool.map(search,files)
 fresh.templates_db=templates('../index.json',{s['sid'] for ws in rows for s in settings(ws)})
 with open('family.csv','w') as dst,mp.get_context('fork').Pool(4) as pool:
  w=csv.writer(dst);w.writerow('batch tune shift target clips top1 accepted correct wrong'.split())
  for r in pool.imap(grade,zip(files,rows)):w.writerow(r[:4]+r[6:]);dst.flush()
