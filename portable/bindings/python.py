"""Small ctypes client for the exact mobile ABI. One instance per worker."""
import ctypes as c
import json
from pathlib import Path
class Engine:
    def __init__(self,path=None):
        self.lib=lib=c.CDLL(str(path or Path(__file__).resolve().parents[1]/'target/release/libtunecore.so'))
        p=c.c_void_p
        for name,result,args in [('new',p,[]),('input',p,[p,c.c_uint32]),('run',c.c_int,[p,c.c_uint32]),('output',p,[p]),('len',c.c_uint32,[p]),('free',None,[p])]:
            fn=getattr(lib,'tc_'+name)
            fn.restype=result
            fn.argtypes=args
        self.h=lib.tc_new()
    def close(self):
        if self.h:self.lib.tc_free(self.h);self.h=None
    def __enter__(self):return self
    def __exit__(self,*args):self.close()
    def call(self,op,data=b'',**args):
        header=json.dumps(dict(op=op,**args),allow_nan=False).encode()
        raw=header+data
        if not self.h or len(raw)>96*1024*1024:raise ValueError('handle or length')
        ptr=self.lib.tc_input(self.h,len(raw))
        if not ptr:raise MemoryError
        c.memmove(ptr,raw,len(raw))
        kind=self.lib.tc_run(self.h,len(header))
        result=c.string_at(self.lib.tc_output(self.h),self.lib.tc_len(self.h))
        if kind==1:return result
        r=json.loads(result)
        if kind<0:raise ValueError(r['error'])
        return r['result']
    def analyze(self,raw,chunk=240000):
        self.call('start')
        try:
            for i in range(0,len(raw),chunk):self.call('push',raw[i:i+chunk])
            return self.call('finish')
        except Exception:
            self.call('cancel')
            raise
