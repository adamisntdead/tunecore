"""Generate JSON Schema for API v1. Run from repository root."""

import json
from pathlib import Path


def obj(**fields):
    return {"type": "object", "required": list(fields), "properties": fields}


def arr(item):
    return {"type": "array", "items": item}


def seq(*v):
    return {"type": "array", "prefixItems": v, "minItems": len(v), "maxItems": len(v)}


def enum(*opts):
    return {"enum": opts}


s, n, i, b = [{"type": k} for k in ("string", "number", "integer", "boolean")]
id_fields = dict(
    tid=s, title=s, sid=s, shift={"type": "integer", "minimum": -5, "maximum": 6}
)
span = dict(start_s=n, end_s=n)
item = obj(part=s, quality=n, edges=arr(i), observed=arr(i), bpm=n)
vote = obj(
    reference=i, pitch_class={"type": ["integer", "null"]}, support=i, total=i, change=b
)
group = obj(
    **id_fields,
    key=s,
    start=n,
    end=n,
    unit=i,
    meter=s,
    dance=s,
    coverage=n,
    win_rate=n,
    gap=n,
    parts=arr(arr(i)),
    items=arr(item),
    decision=enum("accept", "review", "unknown"),
    retrieval_status=s,
    reasons=arr(s),
    consensus=arr(obj(part=s, positions=arr(vote))),
)
doc = obj(
    version=s,
    schema_version={"const": 1},
    frame_ms={"const": 5},
    duration_s=n,
    status=enum("matches", "unknown", "review"),
    catalogue_sha256={"type": ["string", "null"]},
    reason={"type": ["string", "null"]},
    events=arr(seq(i, i, i)),
    ornaments=arr(seq(enum("roll", "treble", "cut", "triplet"), i, i, i)),
    phrases=arr(seq(n, i, i, i, i)),
    pulse_frames=arr(n),
    accepted=arr(obj(**id_fields, **span, hypothesis=i)),
    hypotheses=arr(group),
    windows=arr(
        obj(start_s=n, tuning_cents=n, picks=arr(obj(**id_fields, mode=s, score=n)))
    ),
    timeline=arr(
        obj(
            **span,
            state=enum("matched", "unassigned", "conflict"),
            hypothesis={"type": ["integer", "null"]},
        )
    ),
)
doc["properties"]["tuning_cents"] = n
doc["$schema"] = "https://json-schema.org/draft/2020-12/schema"
Path("docs/analysis.schema.json").write_text(json.dumps(doc, indent=2) + "\n")
