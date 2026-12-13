"""Generate deterministic audio and compare the ABI to the published fixture."""
import json,sys,subprocess
from pathlib import Path
from bindings.python import Engine
import numpy as np
from scipy.io.wavfile import read
p=Path(sys.argv[1])
subprocess.run([sys.executable,'../examples/fixture.py',str(p)],check=True)
subprocess.run([sys.executable,'tools/compile.py',str(p/'index.json'),str(p/'index.tcd'),'--scores',str(p/'index.tcs'),'--manifest',str(p/'manifest.json')],check=True)
x=read(p/'set.wav')[1];x.astype('<f4').tofile(p/'set.raw')
ref=json.load(open('../examples/set.json'))
with Engine() as e:
    manifest=json.loads((p/'manifest.json').read_text())
    for op in ('load','scores'):
        meta=manifest[op]
        pack=(p/meta['name']).read_bytes()
        assert len(pack)==meta['bytes']
        assert e.call(op,pack,pack_sha256=meta['pack_sha256'])['sha256']==manifest['source_sha256']
        try:
            e.call(op,pack,pack_sha256='0'*64)
            raise AssertionError('digest must be checked before activation')
        except ValueError as ex:
            assert str(ex)=='checksum'
    assert e.call('info')['version']=='0.9.1'
    for hz in [220,440]:
        tone=np.sin(2*np.pi*hz*np.arange(120000)/12000).astype('<f4')
        assert e.call('query',tone.tobytes())['status']=='unknown'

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
    bars=e.call('takes',group=data['groups'][0],part='A',bar=3)
    assert len(bars)==2 and all(len(t['observed'])==6 and t['end']>t['start'] for t in bars)
    (p/'analysis.json').write_text(json.dumps(data,indent=2))
    single=e.analyze(x[:120000].tobytes())
    assert single['windows'][0]['picks'][0]['tid']=='2'
    assert single['groups']==[] and single['timeline'][0]['state']=='unassigned'
    # Catalogues must fail atomically. Keep previously valid data in use.
    original=(p/'index.tcd').read_bytes()
    for op,bad in [('load',original[:-1]),('scores',original)]:
        try:
            e.call(op,bad)
            raise AssertionError('corrupt catalogue')
        except ValueError:
            pass
    assert e.call('find',q='2')
    assert e.call('query',bytes(480000))['status']=='unknown'
    from scipy.signal import resample_poly
    converted=resample_poly(x[:120000],147,40).astype('<f4')
    e.call('start',rate=44100)
    for i in range(0,len(converted),1027):
        e.call('push',converted[i:i+1027].tobytes())
    high=e.call('finish')
    assert high['samples']==120000 and high['windows'][0]['picks'][0]['tid']=='2'
    e.call('unload')
    assert e.analyze(x[:120000].tobytes())['events']==single['events']
