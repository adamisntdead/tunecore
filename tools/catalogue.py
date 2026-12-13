"""Fetch the optional reference index, with strict digest verification by default."""

import argparse, hashlib, json, sys, urllib.request
from pathlib import Path

URL = "https://folkfriend-app-data.web.app/folkfriend-non-user-data.json"
PIN = "1cac9c638169ab090d5532a211ef20a8c7cc288460d137a3e449588a3a18820c"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("path", type=Path)
    parser.add_argument("--expected", default=PIN, help="SHA256 of a reviewed snapshot")
    args = parser.parse_args()
    cached = args.path.is_file()
    if cached:
        raw = args.path.read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=60) as r:
            raw = r.read(128 * 1024 * 1024)
    sha = hashlib.sha256(raw).hexdigest()
    if sha != args.expected:
        sys.exit(f"Unexpected SHA256 {sha}. Check upstream version before opting in.")
    d = json.loads(raw)
    print(sha, len(d["settings"]), "settings")
    if not cached:
        with args.path.open("xb") as f:
            f.write(raw)


if __name__ == "__main__":
    main()
