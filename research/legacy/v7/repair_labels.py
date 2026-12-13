"""Sensitivity check. Replace three uncertain automatic mappings using title evidence."""
from fresh import *
import fresh
fix={'DinTarrants':'1825','GetUpOldWoman':'1937','TheMunsterBank':'9873'}
if __name__=='__main__':
 files=sorted(Path('../tuneset-master/annotations').glob('*.csv'))
 targets=json.load(open('fresh_targets.json'));files=[f for f in files if f.stem in targets]
 omit={s[0][0] for s in targets.values()}|set(fix.values())
 for f,k in fix.items():targets[f][0][0]=k
 fresh.refs=targets
 d=json.load(open('../index.json'))
 d['settings']={s:v for s,v in d['settings'].items() if v['tune_id'] not in omit}
 with tempfile.NamedTemporaryFile(mode='w') as f:
  json.dump(d,f);f.flush();trad.setup(f.name)
 del d
 with open('sensitivity.csv','w') as dst:
  w=csv.writer(dst);w.writerow('batch tune shift target clips top1 accepted correct wrong'.split())
  for k in ['present','removed']:
   fresh.kind=k
   if k=='present':rows=json.load(open('fresh_present.json'))
   else:
    with mp.get_context('fork').Pool(4) as pool:rows=pool.map(search,files)
   fresh.templates_db=templates('../index.json',{s['sid'] for ws in rows for s in settings(ws)})
   with mp.get_context('fork').Pool(4) as pool:
    for r in pool.imap(grade,zip(files,rows)):w.writerow(r[:4]+r[6:]);dst.flush()
