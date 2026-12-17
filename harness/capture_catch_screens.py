#!/usr/bin/env python3
"""Capture build-time screens of hand-written test pages, for the rating site's catch pairs (docs/prereg.md, rater protocol:
"a correct hand-written test page against a should-fail one").

Usage: python3 -I harness/capture_catch_screens.py <out_dir> <variant> [<variant> ...] [--spec invoicing]
Writes <out_dir>/screens-<variant>/ (the same screenshot.mjs call, without --walkthrough, that run_build.py makes for a
batch's build-time `screens/`, so catch pairs look like real pairs). validate_tests.py only captures should-pass (w…)
pages, so the should-fail (y…) pages need this. Each workspace is built exactly as validate_tests.py builds it (same
scaffold, spec data, lockfile-keyed node_modules cache linked with cp -al) and removed afterwards. One browser at a time.
"""
import hashlib, json, shutil, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def build(spec, v):
    """validate_tests.py's workspace, built the same way. Returns the workspace, or None if the build failed."""
    src = ROOT / "harness" / "variants" / spec / v
    if not src.is_dir():
        raise SystemExit(f"no variant {spec}/{v}")
    system = (src / "system.txt").read_text().strip() if (src / "system.txt").exists() else "none"
    key = hashlib.sha256((ROOT / "systems" / system / "scaffold" / "package-lock.json").read_bytes()).hexdigest()[:12]
    cache = Path.home() / "<workdir>" / ".cache" / f"{system}-{key}" / "node_modules"
    if not cache.is_dir():
        raise SystemExit(f"no node_modules cache for {system} (run prepare.py or validate_tests.py once)")
    ws = Path.home() / "<workdir>" / "_catch" / v
    if ws.exists():
        shutil.rmtree(ws)  # our own build folder, rebuilt each time
    shutil.copytree(ROOT / "systems" / system / "scaffold", ws)
    shutil.copytree(ROOT / "specs" / spec / "data", ws / "src" / "api")
    for f in src.iterdir():
        if f.name != "system.txt":
            shutil.copy(f, ws / "src" / f.name)
    subprocess.run(["cp", "-al", str(cache), str(ws / "node_modules")], check=True)
    b = subprocess.run(["npm", "run", "-s", "build"], cwd=ws, capture_output=True, text=True)
    if b.returncode:
        print(f"{v}: build failed\n{b.stdout[-500:]}{b.stderr[-500:]}")
        shutil.rmtree(ws)
        return None
    return ws


def main():
    args = sys.argv[1:]
    spec = "invoicing"
    if "--spec" in args:
        i = args.index("--spec")
        spec = args[i + 1]
        del args[i:i + 2]
    if len(args) < 2:
        raise SystemExit(__doc__)
    out, variants = Path(args[0]).resolve(), args[1:]
    if (ROOT / "runs") in out.parents:
        raise SystemExit("refusing to write under runs/")
    out.mkdir(parents=True, exist_ok=True)
    bad = 0
    for v in variants:
        t0 = time.time()
        ws = build(spec, v)
        if ws is None:
            bad += 1
            continue
        dest = out / f"screens-{v}"
        if dest.exists():
            shutil.rmtree(dest)
        p = subprocess.run(["node", str(ROOT / "harness" / "screenshot.mjs"), str(ws), str(dest), spec],
                           cwd=ROOT / "harness", capture_output=True, text=True, timeout=900)
        shutil.rmtree(ws)
        if p.returncode or not (dest / "screens.json").exists():
            print(f"{v}: capture failed\n{p.stdout[-500:]}{p.stderr[-500:]}")
            bad += 1
            continue
        states = json.loads((dest / "screens.json").read_text())["states"]
        unreached = [k for k, st in states.items() if not st.get("reached")]
        print(f"{v}: {len(states) - len(unreached)}/{len(states)} states reached"
              f"{' (not reached: ' + ', '.join(unreached) + ')' if unreached else ''}  {time.time() - t0:.0f}s")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
