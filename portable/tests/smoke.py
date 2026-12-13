"""Generate deterministic audio and compare the ABI to the published fixture."""
import json,sys,subprocess
from pathlib import Path
from bindings.python import Engine
import numpy as np
from scipy.io.wavfile import read
p=Path(sys.argv[1])
subprocess.run([sys.executable,'../examples/fixture.py',str(p)],check=True)
subprocess.run([sys.executable,'tools/compile.py',str(p/'index.json'),str(p/'index.tcd'),'--scores',str(p/'index.tcs')],check=True)
x=read(p/'set.wav')[1];x.astype('<f4').tofile(p/'set.raw')
ref=json.load(open('../examples/set.json'))
with Engine() as e:
    e.call('load',(p/'index.tcd').read_bytes())
    e.call('scores',(p/'index.tcs').read_bytes())
    data=e.analyze(x.tobytes(),4*8191)
    assert data==e.analyze(x.tobytes(),4*120000)
    assert [(g['tid'],g['shift']) for g in data['groups']]==[(g['tid'],g['shift']) for g in ref['accepted']]
    for group,old in zip(data['groups'],ref['hypotheses']):
        assert [x['part'] for x in group['items']]==[x['part'] for x in old['items']]
        assert all(abs(a['edges'][0]-b['edges'][0])<=50 for a,b in zip(group['items'],old['items']))
    assert e.call('midi',events=data['events'])[:4]==b'MThd'
    assert e.call('abc',events=data['events'])['abc'].startswith('X:1')
    y=np.frombuffer(e.call('focus',x[:24000].tobytes()),'<f4')
    assert len(y)==24000 and np.isfinite(y).all()
    q=e.analyze(read(p/'phrase.wav')[1].tobytes())
    assert e.call('archive',events=q['events'],records=[dict(id='set',events=data['events'])])[0]['shift']==2
    print(len(data['events']),[(g['tid'],g['decision']) for g in data['groups']])
