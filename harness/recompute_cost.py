#!/usr/bin/env python3
"""Recompute a run's cost from its transcripts (per invocation, from `model_usage_since_last_result`).

Usage: python3 -I harness/recompute_cost.py runs/<batch>/<run-id> [...]
Writes cost.recomputed.json beside the original cost.json, which is never overwritten.
Needed for runs scored before 2026-12-12's fix: they summed resumed sessions' running totals (a C4 overcount).
"""
import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_build import parse_stream, turn_cost  # noqa: E402

for d in map(Path, sys.argv[1:]):
    turns = []
    _, r = parse_stream(d / "transcript.jsonl"); turns.append({"turn": "build", **turn_cost(r, None)})
    for g in sorted((d / "stages").glob("*-check-*/resume.jsonl")) if (d / "stages").exists() else []:  # a gate's one resume
        _, r = parse_stream(g); turns.append({"turn": "gate-" + g.parent.name.split("-check-", 1)[1], **turn_cost(r, None)})
    for pd in sorted((d / "review").glob("pass-*")) if (d / "review").exists() else []:
        for name, kind in (("reviewer.jsonl", "review"), ("fix.jsonl", "fix")):
            if (pd / name).exists():
                _, r = parse_stream(pd / name); turns.append({"turn": f"{kind}-{pd.name.split('-')[1]}", **turn_cost(r, None)})
    total = round(sum(t["total_cost_usd"] or 0 for t in turns), 6)
    (d / "cost.recomputed.json").write_text(json.dumps({"label": "equivalent API cost, recomputed per invocation", "total_cost_usd": total, "turns": turns}, indent=1) + "\n")
    print(f"{d.name}: {total}")
