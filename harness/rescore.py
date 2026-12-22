#!/usr/bin/env python3
"""Re-score a batch's kept workspaces with the current hidden tests, without rebuilding.

Usage: python3 -I harness/rescore.py runs/<batch> <label> [--resume] [--shard k/n]
  --resume: skip a run whose tests-<label>.json is already stamped with the CURRENT tests commit (so an interrupted
  re-score can continue). A result from any other commit, or unstamped, is still deleted and redone.
Writes tests-<label>.json in each run directory (the original tests.json is never touched). B7 comes from the
run's FINAL pass checks (pass-<k> with the highest k). One run at a time.
"""
import hashlib, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
batch, label = Path(sys.argv[1]).resolve(), sys.argv[2]  # absolute: run_tests runs with cwd=harness/
def current_commit(spec):  # must match run_tests.mjs's stamp: last commit touching specs/<spec>/hidden
    return subprocess.run(["git", "log", "-1", "--format=%H", "--", f"specs/{spec}/hidden"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
def shown(run):  # a blind batch (batch-key.json) is logged by opaque id, never by run name (as recapture.py, run_batch.py)
    return "b-" + hashlib.sha256(run.name.encode()).hexdigest()[:8] if (batch / "batch-key.json").exists() else run.name
SHARD = tuple(map(int, sys.argv[sys.argv.index("--shard") + 1].split("/"))) if "--shard" in sys.argv else (0, 1)  # k/n: runs i with i % n == k
for i, d in enumerate(sorted(p for p in batch.iterdir() if (p / "manifest.json").exists())):
    if i % SHARD[1] != SHARD[0]:
        continue
    m = json.loads((d / "manifest.json").read_text())
    ws = Path.home() / "<workdir>" / "w" / m["workspace_id"] / "repo"
    passes = list(d.glob("pass-*"))
    if not passes:
        print(f"{shown(d)}: ERROR, no pass-* directory; not re-scored", flush=True)
        continue
    final = max(passes, key=lambda p: int(p.name.split("-")[1]))
    out = d / f"tests-{label}.json"
    if "--resume" in sys.argv and out.exists():
        try:
            if json.loads(out.read_text()).get("_protocol", {}).get("tests_commit") == current_commit(m["spec"]):
                print(f"{shown(d)}: already scored at the current tests commit, skipped", flush=True)
                continue
        except json.JSONDecodeError:
            pass
    out.unlink(missing_ok=True)  # a stale file from an earlier run of this label must never read as this run's result
    p = subprocess.run(["node", str(ROOT / "harness" / "run_tests.mjs"), str(ws), m["spec"], str(out), str(final / "checks.json")],
                       cwd=ROOT / "harness", capture_output=True, text=True, timeout=1800)
    if not out.exists():  # never read a missing result as a pass
        print(f"{shown(d)}: ERROR, no result written (exit {p.returncode}): {(p.stderr or p.stdout)[-400:]}", flush=True)
        continue
    t = json.loads(out.read_text())
    odd = {k: v["outcome"] for k, v in t.items() if not k.startswith("_") and v["outcome"] != "pass"}
    print(f"{shown(d)}: {len(t)} rules; not passing: {odd or 'none'}", flush=True)
