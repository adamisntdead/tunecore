import json,string,sys,csv,functools,collections
db=json.load(open(sys.argv[1]))['settings']
@functools.lru_cache(None)
def feats(i):
 a=[string.ascii_letters.index(c)%12 for c in db[i]['contour']]
 b=bytes((y-x)%12 for x,y in zip(a,a[1:]))
 return {b[p:p+5] for p in range(len(b)-4)}
w=csv.writer(sys.stdout);w.writerow('a b tune_a tune_b shared coverage kind'.split())
for r in csv.DictReader(open('links.csv')):
 a,b=r['setting_a'],r['setting_b']
 x,y=feats(a),feats(b);match=len(x&y)/max(len(x),len(y))
 if match<.38 or len(x&y)<15:continue
 kind='near' if match>=.66 and float(r['coverage'])>=.86 else 'related'
 w.writerow([a,b,r['id_a'],r['id_b'],round(match,3),r['coverage'],kind])
