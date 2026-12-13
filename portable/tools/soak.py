"""Accelerated stream lifecycle test. No microphone or real-time scheduling."""
import json
import resource
import sys
import time
from pathlib import Path
from bindings.python import Engine

duration = int(sys.argv[1])
assert 60 <= duration <= 21600 and duration%60==0
root = Path(sys.argv[2])
zero = bytes(4*120000)
start = time.monotonic()
with Engine() as e:
    e.call('load',(root/'index.tcd').read_bytes())
    e.call('scores',(root/'index.tcs').read_bytes())
    e.call('start')
    # One recognisable ten-second passage per ten minutes, silence in between.
    passage = (root/'set.raw').read_bytes()[:len(zero)]
    windows = 0
    for t in range(0,duration,10):
        pushed=e.call('push', passage if t%600==0 else zero)
        assert pushed['samples']==(t+10)*12000
        windows+=len(pushed['windows'])
    if duration==21600:
        try:
            e.call('push',bytes(4))
            raise AssertionError('accepted overrun')
        except ValueError as ex:
            assert str(ex)=='session_limit'
    d=e.call('finish')
    assert d['samples']==duration*12000
    assert len(d['windows'])==windows==duration//5-1
    assert len(d['pulse_frames'])==duration
    assert all(w['picks'] and w['picks'][0]['tid']=='2' for w in d['windows'][::120])
    assert d['timeline'][0]['start']==0 and d['timeline'][-1]['end']==duration*200
    assert all(a['end']==b['start'] for a,b in zip(d['timeline'],d['timeline'][1:]))
    e.call('start')
    e.call('push',zero)
    e.call('cancel')
    assert not e.analyze(zero)['events']
    print(json.dumps(dict(seconds=duration,samples=d['samples'],windows=windows,
        elapsed=round(time.monotonic()-start,2),peak_rss_linux_kib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)))
