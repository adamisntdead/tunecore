"""Offline developer tool. Input is a trusted FolkFriend snapshot or fixture."""
from pathlib import Path
import argparse, string, struct, json, zlib, hashlib, subprocess
import numpy as np
root=Path(__file__).resolve().parents[2]
dsp=root/'src/tradcore/_dsp'
def models():
    for name in ['pitch','initial','ear']:
        with np.load(dsp/(name+'.npz')) as w:
            a=list(w.values())
            if name!='pitch':a=[a[j] for j in (0,3,1,4,2,5)]
            vals=np.concatenate([x.T.flatten() for x in a])
            (root/'portable/src'/(name+'.bin')).write_bytes(vals.astype('<f4').tobytes())
def u(n):return struct.pack('<I',n)
def field(v):
    x=v.encode()
    return struct.pack('<H',len(x))+x
def encode(s):
    v=[string.ascii_letters.index(c)%12 for c in s]+[0]
    return bytes(a*16+b for a,b in zip(v[::2],v[1::2]))
def pack(tag,raw,dest):
    dest.write_bytes(tag+u(zlib.crc32(raw))+raw)
    print(dest,dest.stat().st_size,hashlib.sha256(dest.read_bytes()).hexdigest(),flush=True)
def build(path,out,score):
    raw=path.read_bytes()
    source=hashlib.sha256(raw).digest()
    d=json.loads(raw)
    db=d['settings']
    def row(k,v):
        t=v['tune_id'];c=v['contour']
        return u(int(k))+u(int(t))+field(d['aliases'].get(t,['?'])[0])+field(v['mode'])+field(v['meter'])+field(v['dance'])+struct.pack('<H',len(c))+encode(c)
    pack(b'TCD1',source+u(len(db))+b''.join(row(k,v) for k,v in db.items()),out)
    if score:
        keys=list(db);payload=bytearray(source+u(len(keys)))
        for j in range(0,len(keys),3000):
            group=keys[j:j+3000]
            r=subprocess.run(['node',str(dsp/'bars.cjs'),str(path)],input=json.dumps(group).encode(),stdout=subprocess.PIPE,check=True)
            data=json.loads(r.stdout.splitlines()[-1])
            for k in group:
                v=data.get(k,{})
                parts=[p for p in v.get('parts',[]) if 12<=len(p)<=192 and all(0<=m<=127 for m in p)][:26]
                payload+=u(int(k))+field(db[k]['abc'])+bytes([v.get('unit',0),len(parts)])
                for part in parts:payload+=bytes([len(part),*part])
        pack(b'TCS1',payload,score)
if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('input',type=Path);a.add_argument('output',type=Path)
    a.add_argument('--scores',type=Path);a.add_argument('--models',action='store_true')
    a.add_argument('--manifest',type=Path)
    x=a.parse_args()
    if x.models:models()
    build(x.input,x.output,x.scores)
    if x.manifest:
        def entry(path):
            return dict(name=path.name,bytes=path.stat().st_size,
                        pack_sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        manifest=dict(format=1,source_sha256=hashlib.sha256(x.input.read_bytes()).hexdigest(),
                      load=entry(x.output))
        if x.scores:
            manifest["scores"]=entry(x.scores)
        x.manifest.write_text(json.dumps(manifest,indent=2)+"\n")
