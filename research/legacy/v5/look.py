import json,numpy as np
for r in map(json.loads,open('excerpts.jsonl')):
 print(r['id'],r['bar'],r['score'],round(r['times'][0],1),round(r['times'][-1],1),sum(np.array(r['guide'])!=r['pitch']),sum(np.array(r['raw'])!=r['pitch']),' '.join(str(i) for i in r['pitch'][:8]))
