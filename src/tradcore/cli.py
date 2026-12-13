"""Command line integration. Logs on stderr, a single JSON value on stdout."""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from scipy.io import wavfile

from . import Archive, analyze_file, export_abc, export_midi, separate_pcm
from .engine import _decode, sr


def save(path, data):
    if path is None:
        print(data.decode())
        return
    with path.open("xb") as f:
        f.write(data)


def main():
    parser = argparse.ArgumentParser(prog="tradcore")
    sub = parser.add_subparsers(dest="action", required=True)
    a = sub.add_parser("analyze")
    a.add_argument("file", type=Path)
    a.add_argument("--index", type=Path)
    a.add_argument("-o", "--output", type=Path)
    a.add_argument("--progress", action="store_true")
    a = sub.add_parser("export")
    a.add_argument("analysis", type=Path)
    a.add_argument("folder", type=Path)
    a = sub.add_parser("separate")
    a.add_argument("file", type=Path)
    a.add_argument("folder", type=Path)
    a.add_argument("--anchor", type=Path)
    for action in ["add", "search", "delete"]:
        a = sub.add_parser(action)
        a.add_argument("db", type=Path)
        if action != "search":
            a.add_argument("id")
        if action != "delete":
            a.add_argument("analysis", type=Path)
    args = parser.parse_args()

    def log(*row):
        print(*row, file=sys.stderr, flush=True)

    try:
        if args.action == "analyze":
            if args.output and args.output.exists():
                raise FileExistsError(args.output)
            d = analyze_file(
                args.file, args.index, progress=log if args.progress else None
            )
            save(args.output, (json.dumps(d, allow_nan=False) + "\n").encode())
        elif args.action == "separate":
            with tempfile.TemporaryFile() as x, tempfile.TemporaryFile() as a:
                y, r = separate_pcm(
                    _decode(args.file, x),
                    _decode(args.anchor, a, 10) if args.anchor else None,
                )
                args.folder.mkdir()
                for name, v in [("lead", y), ("residual", r)]:
                    wavfile.write(args.folder / (name + ".wav"), sr, v)
        else:
            if args.action != "delete":
                d = json.loads(args.analysis.read_bytes())
            if args.action == "export":
                args.folder.mkdir()
                save(args.folder / "melody.mid", export_midi(d))
                save(args.folder / "draft.abc", export_abc(d).encode())
            elif args.action == "add":
                Archive(args.db).put(args.id, d)
            elif args.action == "delete":
                Archive(args.db).delete(args.id)
            else:
                print(json.dumps(Archive(args.db).search(d)))
    except (
        ValueError,
        OSError,
        KeyError,
        subprocess.CalledProcessError,
        RuntimeError,
    ) as e:
        parser.exit(1, f"tradcore: {e}\n")


if __name__ == "__main__":
    main()
