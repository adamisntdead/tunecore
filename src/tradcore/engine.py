"""Offline batch analysis. See docs/contract.md for units and evidence policy."""

import hashlib
import subprocess
import tempfile
import threading
from pathlib import Path

import numpy as np

from ._dsp import trad
from ._dsp.features import sr
from ._dsp.focus import focus
from ._dsp.listen import analyze, notes
from ._dsp.process import process, settings
from ._dsp.library import templates
from ._dsp.score6 import abc, grid, midi_file
from ._dsp.verify import consensus, verdict

_lock = threading.Lock()
_catalogue = None
_digest = None


def _init(path):
    global _catalogue, _digest
    stat = path.stat()
    key = (path, stat.st_size, stat.st_mtime_ns, stat.st_ino)
    if key != _catalogue:
        _catalogue = None
        trad.setup(path)
        _digest = hashlib.sha256(path.read_bytes()).hexdigest()
        _catalogue = key
    return _digest


def _input(x):
    y = np.asarray(x)
    if y.ndim != 1 or len(y) < sr or y.dtype.kind not in "iuf":
        raise ValueError("Expected at least 1 s of real mono 12000 Hz PCM")
    y = y.astype("f", copy=False)
    if not np.isfinite(y).all():
        raise ValueError("Non-finite samples")
    return y


def _decode(path, stream, seconds=None):
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        str(Path(path).resolve(strict=True)),
    ]
    if seconds:
        cmd += ["-t", str(seconds)]
    subprocess.run(
        cmd + ["-map", "0:a:0", "-ac", "1", "-ar", "12000", "-f", "f32le", "-"],
        stdout=stream,
        check=True,
    )
    if stream.tell() < 4 * sr:
        raise ValueError("Need at least one second of audio")
    return np.memmap(stream, mode="r", dtype="<f4")


def analyze_file(path, index=None, *, progress=None):
    """Decode a local recording to temporary PCM. No persistent audio cache."""
    with tempfile.TemporaryFile() as f:
        return analyze_pcm(_decode(path, f), index, progress=progress)


def _search(x, index, progress):
    rows = []
    for t in range(0, len(x) // sr - 9, 5):
        clip = x[t * sr : (t + 10) * sr]
        if np.max(np.abs(clip)) < 1e-6:
            rows.append(["", t, 0, []])
        else:
            c, flux, tuning = trad.sense(clip)
            with _lock:
                _init(index)
                rows.append(["", t, round(100 * tuning), trad.identify(c, flux)])
        if progress:
            progress("search", t + 10, len(x) / sr)
    return rows


def timeline(doc):
    """Disjoint intervals from accepted aligned spans. Gaps stay unassigned."""
    end = doc["duration_s"]
    runs = [(r["start_s"], r["end_s"], r["hypothesis"]) for r in doc["accepted"]]
    edges = sorted({0.0, end, *[t for a, b, i in runs for t in (a, b)]})
    result = []
    for a, b in zip(edges, edges[1:]):
        ids = [i for s, e, i in runs if s < b and e > a]
        h = ids[0] if len(ids) == 1 else None
        status = "matched" if h is not None else "conflict" if ids else "unassigned"
        if result and (result[-1]["state"], result[-1]["hypothesis"]) == (status, h):
            result[-1]["end_s"] = b
        else:
            result.append(dict(start_s=a, end_s=b, state=status, hypothesis=h))
    return result


def analyze_pcm(audio, index=None, *, progress=None):
    """Return a versioned JSON-compatible performance record. No network."""
    x = _input(audio)
    digest = None
    if index is not None:
        index = Path(index).resolve(strict=True)
        with _lock:
            digest = _init(index)
    d = dict(
        version="0.8.0",
        schema_version=1,
        frame_ms=5,
        duration_s=len(x) / sr,
        catalogue_sha256=digest,
        accepted=[],
        hypotheses=[],
        windows=[],
        phrases=[],
        events=[],
        ornaments=[],
        pulse_frames=[],
        status="unknown",
    )

    def finish(reason=None):
        d["reason"] = reason
        d["timeline"] = timeline(d)
        return d

    if np.max(np.abs(x)) < 1e-6:
        return finish("silence")
    if progress:
        progress("track", 0, len(x) / sr)
    p, u, _, t, _ = analyze(x, False)
    active = p[p > 0]
    if len(active) < 0.12 * len(p):
        return finish("insufficient voiced material")
    events = notes(p, u)
    d.update(events=[list(e) for e in events], tuning_cents=round(t * 100, 2))
    if len(np.unique(active % 12)) < 3 or len(events) < 5:
        return finish("insufficient melodic variation")
    groups = []
    db = {}
    if index is not None and len(x) >= sr * 10:
        rows = _search(x, index, progress)
        d["windows"] = [
            dict(
                start_s=a,
                tuning_cents=c,
                picks=[
                    dict(tid=i, title=n, sid=s, mode=m, shift=k, score=v)
                    for i, n, s, m, k, v in r[:3]
                ],
            )
            for _, a, c, r in rows
        ]
        groups = _groups(rows)
        if groups:
            db = templates(index, {g["sid"] for g in groups})
        with _lock:
            if _init(index) != digest:
                raise RuntimeError("Catalogue changed during analysis")
    if progress:
        progress("align", len(x) / sr, len(x) / sr)
    result = process(p, u, groups, db)
    d.update(
        phrases=result["motifs"],
        pulse_frames=result["clock"],
        ornaments=[r[:4] for r in result["marks"]],
    )
    for g in result["groups"]:
        decision, reasons = verdict(g)
        g["retrieval_status"] = g.pop("status")
        g.pop("name")
        g.update(decision=decision, reasons=reasons, consensus=consensus(g))
        d["hypotheses"].append(g)
        if decision == "accept":
            d["accepted"].append(
                dict(
                    hypothesis=len(d["hypotheses"]) - 1,
                    tid=g["tid"],
                    sid=g["sid"],
                    title=g["title"],
                    shift=g["shift"],
                    start_s=g["items"][0]["edges"][0] / 200,
                    end_s=min(len(x) / sr, g["items"][-1]["edges"][-1] / 200),
                )
            )
    if d["accepted"]:
        d["status"] = "matches"
    elif any(g["decision"] == "review" for g in d["hypotheses"]):
        d["status"] = "review"
    else:
        return finish(
            "catalogue disabled"
            if index is None
            else "shorter than 10 s"
            if not d["windows"]
            else "no verified ID"
        )
    return finish()


def separate_pcm(audio, anchor=None):
    """Return foreground and residual float arrays for an excerpt, 12 kHz."""
    x = _input(audio)
    a = None if anchor is None else _input(anchor)
    if a is not None and np.max(np.abs(a)) < 1e-6:
        raise ValueError("Silent anchor")
    y = focus(x, a)
    return y, x - y


def export_midi(doc):
    return midi_file(doc["events"])


def export_abc(doc):
    """Approximate quaver grid reconstructed from events. No inferred metre."""
    p = np.zeros(round(doc["duration_s"] * 200), int)
    u = np.zeros(len(p))
    for a, b, m in doc["events"]:
        p[a:b] = m
        u[a] = 3
    cells = []
    for i in range(0, len(p), 1600):
        clk = doc["pulse_frames"][i // 200 : i // 200 + 8]
        if len(p) - i > 100:
            cells.extend(
                grid(p[i : i + 1600], u[i : i + 1600], np.median(clk) if clk else 32)
            )
    return abc(cells, "Melody sketch") + "\n"


def query_pcm(audio, index):
    """Rank one ten-second buffer quickly. A candidate is never an auto-ID."""
    x = _input(audio)
    if len(x) != 10 * sr:
        raise ValueError("Expected exactly 120000 samples")
    path = Path(index).resolve(strict=True)
    with _lock:
        digest = _init(path)
    _, _, tuning, picks = _search(x, path, None)[0]
    with _lock:
        if _init(path) != digest:
            raise RuntimeError("Catalogue changed during query")
    return dict(
        schema_version=1,
        catalogue_sha256=digest,
        tuning_cents=tuning,
        status="provisional" if picks else "unknown",
        picks=[
            dict(tid=i, title=n, sid=s, mode=m, shift=k, score=v)
            for i, n, s, m, k, v in picks[:3]
        ],
    )


def _groups(rows):
    groups = []
    # Bound alignment size on very long runs. Consecutive empty windows break the chain.
    part = []
    for row in rows + [None]:
        if row is None or not row[3]:
            if part:
                for group in settings(part):
                    # Split only a single unusually long hypothesis. Keep the final block usable.
                    count = max(1, int(np.ceil((group["end"] - group["start"]) / 300)))
                    bounds = np.linspace(
                        group["start"], group["end"], count + 1
                    ).tolist()
                    for a, b in zip(bounds, bounds[1:]):
                        if count == 1:
                            groups.append(group)
                        else:
                            # Recompute local support instead of carrying the full-run vote.
                            chunk = [r for r in part if a <= r[1] + 5 < b]
                            groups.extend(settings(chunk))
            part = []
        if row and row[3]:
            part.append(row)
    return groups
