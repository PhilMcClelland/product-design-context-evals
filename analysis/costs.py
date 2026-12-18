#!/usr/bin/env python3
"""Cost and time of a batch, per condition: median [IQR] of equivalent cost, tokens by type, agent turns, wall time per
stage and per agent turn kind, and the size of the context the condition hands the agent.

Usage: python3 -I analysis/costs.py runs/<batch> [--aggregate-only] [--json]

Blind-safe: never prints run names. Per-condition figures only for a batch that is protocol development (batch.md
purpose starts "Protocol development", or an `unblinded` marker) or fully rated (harness/pipeline_view.labels_allowed);
otherwise it refuses, unless --aggregate-only (every run pooled, no condition named).

Sources: cost.json (every run; tokens per invocation from each turn's `tokens`, or from `usage_since_last_result` /
`usage` for runs before 2026-12-18), stages/*/stage.json (wall time per stage; staged runs only), context-size.json
(estimated context tokens, bytes/4; staged runs only). Quartiles: Python's statistics.quantiles(n=4, method="inclusive").
Equivalent cost = what the API would have charged (subscription; not spend).
"""
import json, re, statistics, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "harness"))
import runlib  # noqa: E402
from pipeline_view import labels_allowed  # noqa: E402

TOKEN_TYPES = list(runlib.TOKEN_TYPES)


def per_condition_allowed(batch: Path) -> tuple[bool, str]:
    log = batch / "batch.md"
    m = re.search(r"\*\*Purpose:\*\*\s*(.*)", log.read_text()) if log.exists() else None
    if m and m.group(1).lower().startswith("protocol development"):
        return True, "protocol development"
    ok, why = labels_allowed(batch)
    return ok, why


def turn_tokens(t: dict) -> dict:
    tok = t.get("tokens") or runlib.tokens({"model_usage_since_last_result": t.get("usage_since_last_result"), "usage": t.get("usage")})
    return tok or {k: 0 for k in TOKEN_TYPES}


def run_metrics(d: Path) -> dict:
    cost = json.loads((d / "cost.json").read_text())
    turns = cost.get("turns", [])
    m = {"cost_usd": sum(t.get("total_cost_usd") or 0 for t in turns),
         "num_turns": sum(t.get("num_turns") or 0 for t in turns)}
    for k in TOKEN_TYPES:
        m[f"tokens_{k}"] = sum(turn_tokens(t)[k] for t in turns)
    for t in turns:  # agent seconds by turn kind: build, gate-<check>, review, fix
        kind = re.sub(r"-\d+$", "", t.get("turn", "?"))
        m[f"agent_s_{kind}"] = m.get(f"agent_s_{kind}", 0) + (t.get("seconds") or 0)
    for f in sorted((d / "stages").glob("*/stage.json")) if (d / "stages").exists() else []:
        s = json.loads(f.read_text())
        m[f"stage_s_{s['stage']}"] = s["seconds"]
    if (d / "context-size.json").exists():
        m["context_est_tokens"] = json.loads((d / "context-size.json").read_text())["total_est_tokens"]
    return m


def describe(xs: list[float]) -> dict:
    xs = sorted(xs)
    q1, med, q3 = (xs[0],) * 3 if len(xs) == 1 else statistics.quantiles(xs, n=4, method="inclusive")
    return {"n": len(xs), "median": med, "q1": q1, "q3": q3}


def summarize(batch: Path, aggregate_only: bool = False) -> dict:
    if not aggregate_only:
        ok, why = per_condition_allowed(batch)
        if not ok:
            raise SystemExit(f"refusing per-condition figures for this batch ({why}): it may still be rated. "
                             "Use --aggregate-only for pooled figures.")
    groups: dict[str, list[dict]] = {}
    for d in sorted(p for p in batch.iterdir() if (p / "manifest.json").exists() and (p / "cost.json").exists()):
        man = json.loads((d / "manifest.json").read_text())
        if man.get("excluded"):
            continue
        groups.setdefault("all" if aggregate_only else man["condition"], []).append(run_metrics(d))
    out = {}
    for g, runs in sorted(groups.items()):
        keys = sorted({k for r in runs for k in r})
        out[g] = {k: describe([r[k] for r in runs if k in r]) for k in keys}
        out[g]["runs"] = len(runs)
    return out


def fmt(k: str, v: float) -> str:
    return f"{v:.4f}" if k == "cost_usd" else f"{v:.0f}"


def render(summary: dict) -> str:
    lines = []
    for g, stats in summary.items():
        lines.append(f"## {g} ({stats['runs']} runs)\n\n| Measure | n | Median | IQR |\n|---|---|---|---|")
        for k, s in stats.items():
            if k == "runs":
                continue
            lines.append(f"| {k} | {s['n']} | {fmt(k, s['median'])} | {fmt(k, s['q1'])}-{fmt(k, s['q3'])} |")
        lines.append("")
    return "\n".join(lines) + "Equivalent cost in USD (subscription; not spend). Seconds are wall time. context_est_tokens: bytes/4, an estimate.\n"


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    s = summarize(Path(sys.argv[1]), "--aggregate-only" in sys.argv)
    print(json.dumps(s, indent=1) if "--json" in sys.argv else render(s))


if __name__ == "__main__":
    main()
