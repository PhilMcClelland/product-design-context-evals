#!/usr/bin/env python3
"""Build a few hand-made test-page variants and capture them in walkthrough mode, for a dry run of the task-based
rating page with nothing blind-sensitive in it.

Usage: python3 -I harness/walkthrough_demo.py <variant> [<variant> ...]
Writes <workdir>/_demo/<variant>/walk/ (screenshot.mjs --walkthrough output). The built workspace is removed after.
"""
import hashlib, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC = "inventory"


def main():
    for v in sys.argv[1:]:
        src = ROOT / "harness" / "variants" / SPEC / v
        system = (src / "system.txt").read_text().strip() if (src / "system.txt").exists() else "none"
        key = hashlib.sha256((ROOT / "systems" / system / "scaffold" / "package-lock.json").read_bytes()).hexdigest()[:12]
        cache = Path.home() / "<workdir>" / ".cache" / f"{system}-{key}" / "node_modules"
        ws = Path.home() / "<workdir>" / "_demo-build" / v
        out = Path.home() / "<workdir>" / "_demo" / v / "walk"
        for d in (ws, out):
            if d.exists():
                shutil.rmtree(d)  # our own demo folders under <workdir>, rebuilt each time
        shutil.copytree(ROOT / "systems" / system / "scaffold", ws)
        shutil.copytree(ROOT / "specs" / SPEC / "data", ws / "src" / "api")
        for f in src.iterdir():
            if f.name != "system.txt":
                shutil.copy(f, ws / "src" / f.name)
        subprocess.run(["cp", "-al", str(cache), str(ws / "node_modules")], check=True)
        b = subprocess.run(["npm", "run", "-s", "build"], cwd=ws, capture_output=True, text=True)
        if b.returncode:
            print(f"{v}: build failed\n{b.stdout[-500:]}{b.stderr[-500:]}")
            continue
        p = subprocess.run(["node", str(ROOT / "harness" / "screenshot.mjs"), str(ws), str(out), SPEC, "--walkthrough"],
                           cwd=ROOT / "harness", capture_output=True, text=True, timeout=900)
        print(f"{v}: {p.stdout.strip().splitlines()[-6:] if p.stdout else p.stderr[-300:]}")
        shutil.rmtree(ws)


if __name__ == "__main__":
    main()
