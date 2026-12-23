#!/usr/bin/env python3
"""Spike: tabulate navigator attempts. Usage: python3 -I harness/agentnav/summarize.py [label ...]
Reads <workdir>/spike-nav/out/<label>/*/result.json. Prints validity, agreement, repeatability and cost tables (markdown)."""
import json, statistics, sys
from collections import defaultdict
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from validate_tests import EXPECTED  # noqa: E402

S = Path.home() / "<workdir>" / "spike-nav"
labels = sys.argv[1:] or [p.name for p in (S / "out").iterdir()]
R = [json.loads(f.read_text()) for l in labels for f in (S / "out" / l).glob("*/result.json")]
meta = json.loads((S / "ws-meta.json").read_text()) if (S / "ws-meta.json").exists() else {}
TRI = Path.home() / "<workdir>" / "tri11-runs"
INV = Path.home() / "code" / "design-memory-evals" / "runs" / "2026-12-19-inv-shakedown-v3"


def short(o):
    return {"pass": "P", "fail": "F", "handle": "H", "invalid": "X", "error": "E"}.get(o, "?")


def expected(spec, target, job):
    kind, name = target.split(":", 1)
    if kind == "variant":
        rule = "B6" if job in ("B6d", "B6e") else job
        e = EXPECTED[spec].get(name, {}).get(rule)
        if job == "B6" and name in ("y9-support-sees-triage-controls", "y19-support-gating-misses-triage", "y28-support-detail-state-select"):
            return "pass"  # their defect is B6 (d), which the B6 job (a-c) doesn't ask for; B6d probes it
        return e
    m = meta.get(name)
    if m:  # triage by-eye: v3 notebook, everything works except carbon C2 r03 (tabs render nothing); v31: no by-eye yet
        if m["batch"].endswith("v3"):
            return "fail" if (m["run"] == "triage__carbon__C2__haiku__r03" and job == "B4") else "pass"
        return None
    if spec == "invoicing":
        return "pass"  # inv-shakedown-v3 by-eye: B1 works on all 29
    return None


def scripted(spec, target, job):
    kind, name = target.split(":", 1)
    if kind != "ws":
        return None
    rule = "B6" if job in ("B6d", "B6e") else job
    m = meta.get(name)
    if m:
        f = TRI / m["batch"] / m["run"] / ("tests-tri-v1.1.json" if m["batch"].endswith("v31") else "tests-tri-v1.1-rc4.json")
        return json.loads(f.read_text()).get(rule, {}).get("outcome") if f.exists() else None
    for d in INV.glob("invoicing__*"):
        if json.loads((d / "manifest.json").read_text()).get("workspace_id") == name:
            return json.loads((d / "tests.json").read_text()).get(rule, {}).get("outcome")
    return None


def run_name(target):
    kind, name = target.split(":", 1)
    if kind == "variant":
        return name
    if name in meta:
        return meta[name]["batch"][-3:].replace("-", "") + " " + meta[name]["run"].replace("triage__", "").replace("__haiku", "")
    for d in INV.glob("invoicing__*"):
        if json.loads((d / "manifest.json").read_text()).get("workspace_id") == name:
            return "inv3 " + d.name.replace("invoicing__", "").replace("__haiku", "")
    return name


groups = defaultdict(list)
for r in R:
    groups[(r["spec"], r["job"], r["target"], r["model"])].append(r)
print(f"attempts: {len(R)}\n")
print("| spec | job | target | model | outcomes (reps) | nav | expected | scripted | evidence (first) |\n|---|---|---|---|---|---|---|---|---|")
for k in sorted(groups, key=lambda k: (k[0], k[1], run_name(k[2]), k[3])):
    g = sorted(groups[k], key=lambda r: r["rep"])
    e = expected(k[0], k[2], k[1])
    print(f"| {k[0]} | {k[1]} | {run_name(k[2])} | {k[3]} | {''.join(short(r['outcome']) for r in g)} | {','.join(r['nav'] for r in g)} | {e or '-'} | {scripted(k[0], k[2], k[1]) or '-'} | {g[0]['evidence'][:110].replace('|', '/')} |")

print("\n## validity / agreement (per attempt)")
cnt = defaultdict(lambda: defaultdict(int))
for r in R:
    e = expected(r["spec"], r["target"], r["job"])
    if e is None:
        continue
    src = "variant" if r["target"].startswith("variant:") else "build"
    want = "pass" if e == "pass" else "not pass"
    cnt[(r["spec"], src, r["model"], r["job"], want)][r["outcome"]] += 1
for k in sorted(cnt):
    print(k, dict(cnt[k]))

print("\n## repeatability")
multi = [g for g in groups.values() if len(g) > 1]
flips = [g for g in multi if len({r["outcome"] for r in g}) > 1]
print(f"(target, job, model) with >1 rep: {len(multi)}; outcome differs across reps: {len(flips)}")
for g in flips:
    print(" ", g[0]["job"], run_name(g[0]["target"]), g[0]["model"], [r["outcome"] for r in sorted(g, key=lambda r: r["rep"])])

print("\n## cost and time per attempt")
by = defaultdict(list)
for r in R:
    by[(r["model"], r["spec"], r["job"])].append(r)
for k in sorted(by):
    g = by[k]
    c = [r["cost_usd"] or 0 for r in g]; t = [r["secs"] for r in g]; tu = [r["turns"] or 0 for r in g]
    print(f"{k}: n={len(g)} cost median ${statistics.median(c):.4f} max ${max(c):.4f}; secs median {statistics.median(t):.0f} max {max(t):.0f}; turns median {statistics.median(tu):.0f}")
for m in sorted({r["model"] for r in R}):
    g = [r for r in R if r["model"] == m]
    print(f"{m}: n={len(g)} total ${sum(r['cost_usd'] or 0 for r in g):.2f}, mean {statistics.mean(r['secs'] for r in g):.0f}s, timeouts {sum(r['exit'] == 124 for r in g)}, left role {sum(r['outcome'] == 'invalid' for r in g)}")
