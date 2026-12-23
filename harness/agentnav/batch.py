#!/usr/bin/env python3
"""Spike: run a list of navigator attempts, 2 at a time (the VM's browser cap), and print one line per attempt.
Usage: python3 -I harness/agentnav/batch.py <label> <plan.json>   plan: [[spec, job, target, model, rep], ...]
Builds every target first, one at a time, then runs the attempts. Finished attempts (result.json) are skipped."""
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import nav  # noqa: E402

label, plan = sys.argv[1], json.loads(Path(sys.argv[2]).read_text())
FROZEN = "--frozen" in sys.argv  # plan entries [spec, job, target, rep]; model and prompt arm from frozen.json
if FROZEN:
    nav.frozen()
for spec, target in sorted({(p[0], p[2]) for p in plan}):
    try:
        nav.build(spec, target)
    except SystemExit as e:
        print(f"BUILD FAIL {spec} {target}: {str(e)[:300]}", flush=True)


def one(p):
    if FROZEN:
        spec, job, target, rep = p
        model, variant = "frozen", ""
    else:
        spec, job, target, model, rep = p[:5]
        variant = p[5] if len(p) > 5 else ""
    free = int(subprocess.run(["free", "-m"], capture_output=True, text=True).stdout.splitlines()[1].split()[6])
    if free < 3000:
        return f"SKIP low memory ({free} MB) {p}"
    try:
        r = nav.attempt_scored(spec, job, target, rep, label) if FROZEN else nav.attempt(spec, job, target, model, rep, label, variant)
    except SystemExit as e:
        return f"ERROR {p}: {str(e)[:200]}"
    return f"{r['outcome']:7} nav={r['nav']:9} {r['secs']:6}s ${r['cost_usd'] or 0:.4f} {spec} {job} {target} {model}{'/' + variant if variant else ''} r{rep} | {r['evidence'][:150]}"


with ThreadPoolExecutor(2) as ex:
    for line in ex.map(one, plan):
        print(line, flush=True)
