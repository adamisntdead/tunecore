"""Generate the schema for a successful, unwrapped portable finish response."""
import json
from pathlib import Path


def array(item):
    return {"type": "array", "items": item}


def row(*fields):
    return {"type":"array", "prefixItems":list(fields), "items":False, "minItems":len(fields)}


def obj(**fields):
    return {"type":"object", "properties":fields, "required":list(fields)}


def ref(key):
    return {"$ref":"#/$defs/"+key}


time = {"type":"integer","minimum":0,"maximum":4320000}
num = {"type":"number"}
text = {"type":"string"}
pitch = {"type":"integer","minimum":1,"maximum":127}
shift = {"type":"integer","minimum":-5,"maximum":6}
meta = dict(tid=text,sid=text,title=text,mode=text,meter=text,dance=text,shift=shift)
defs = {
    "pick": obj(**meta,score=num),
    "window": obj(start=time,tuning_cents=num,picks={**array(ref("pick")),"maxItems":10}),
    "item": obj(part=text,quality=num,edges=array(time),
                observed=array({"type":"integer","minimum":0,"maximum":127})),
    "position": obj(reference={"type":"integer"}, pitch_class={"type":["integer","null"],"minimum":0,"maximum":11},
                    support=time,total=time),
    "group": obj(**meta,start=time,end=time,decision={"enum":["supported","review"]},
                 reasons=array(text),coverage=num,items=array(ref("item")),
                 consensus=array(obj(part=text,positions=array(ref("position"))))),
    "span":{"oneOf":[obj(start=time,end=time,state={"const":"unassigned"}),
                     obj(start=time,end=time,state={"enum":["supported","review"]},group=time)]},
}
defs["group"]["properties"]["unit"] = {"type":"integer","minimum":1}
schema = {
    "$schema":"https://json-schema.org/draft/2020-12/schema",
    "title":"TuneCore portable analysis v1",
    "$defs":defs,
    **obj(frame_ms={"const":5},samples={"type":"integer","minimum":12000,"maximum":259200000},
          windows=array(ref("window")),groups=array(ref("group")),timeline=array(ref("span")),
          events=array(row(time,time,pitch)),
          ornaments=array(row({"enum":["cut","roll","treble","triplet"]},time,time,pitch)),
          strikes=array(row(time,num)),
          pulse_frames=array(num),phrases=array(row(num,time,time,time,time)),block_tuning_cents=array(num))
}
target = Path(__file__).resolve().parents[1]/"contracts/analysis.schema.json"
if __name__ == "__main__":
    target.write_text(json.dumps(schema,indent=2)+"\n")
