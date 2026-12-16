#!/usr/bin/env python3
"""Runs are never deleted or moved (README rule; docs/outputs.md). Mechanical guard.

Fails if:
  1. a file tracked under runs/ is missing from the working tree (deleted or moved, not yet committed);
  2. (with --since <ref>) a commit since <ref> deleted or renamed anything under runs/;
  3. a run is nested inside another run (a manifest.json deeper than runs/<batch>/<run>/).
Usage: python3 -I scripts/check_runs.py [--since <git-ref>]
Added 2026-12-13 after 14 shakedown run directories were found moved inside another run's directory.
"""
import subprocess, sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
fail = []

def git(*a):
    p = subprocess.run(["git", *a], cwd=root, capture_output=True, text=True)
    if p.returncode:  # a git error must never read as "nothing deleted"
        print(f"git {' '.join(a)} failed: {p.stderr.strip()}")
        sys.exit(2)
    return p.stdout

for line in git("status", "--porcelain", "--", "runs").splitlines():
    if line[:2].strip() in {"D", "R", "RD", "AD"} or line.startswith(" D") or line.startswith("D "):
        fail.append(f"tracked run file missing on disk: {line[3:]}")

if "--since" in sys.argv:
    ref = sys.argv[sys.argv.index("--since") + 1]
    # Per commit, not just endpoints: a run moved in one commit and back in a later one is still caught.
    for line in git("log", "--format=commit %h", "--name-status", "--diff-filter=DR", f"{ref}..HEAD", "--", "runs").splitlines():
        if line and not line.startswith("commit "):
            fail.append(f"committed deletion or move under runs/: {line}")

# A run directory is named <spec>__<system>__<condition>__<model>__rNN (aborted ones carry a suffix). Any such name
# below runs/<batch>/<run>/ is a nested run, with or without a manifest.
import re
RUN_NAME = re.compile(r"^[a-z0-9-]+__[a-z0-9-]+__C[0-9a-z-]+__[a-z0-9.-]+__r\d\d")
for d in (root / "runs").glob("*/*/**/"):
    if d != root / "runs" and RUN_NAME.match(d.name) and len(d.relative_to(root / "runs").parts) > 2:
        fail.append(f"run nested inside another run: {d.relative_to(root)}")

print("\n".join(fail) or "runs OK")
sys.exit(1 if fail else 0)
