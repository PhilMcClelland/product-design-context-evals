#!/usr/bin/env python3
"""Trace efficiency per build: EXPLORATORY (docs/prereg.md amendment 2026-12-23d; labelled *supported* at most).
Frozen before any pick was unblinded (tag analysis-frozen-h3).

Usage: python3 -I analysis/trace_efficiency.py runs/<batch> [--aggregate-only] [--json] [--boot N] [--seed S]

Per build, the builder's effort before the gates passed:
  builder_turns  sum of num_turns over the builder's agent invocations (build, gate-* resumes, fix-*; not review-*
                 or adversary invocations, which are another agent);
  tool_calls     tool_use blocks (unique by id) in the builder's transcripts: transcript.jsonl, and under stages/ every
                 resume.jsonl (a gate's resume) and fix.jsonl (a review loop's fix turn);
  gate_resumes   invocations whose turn is gate-<check>;
  wall_s         manifest finished - started; without both, the sum of stages/*/stage.json seconds;
  cost_usd       equivalent cost (what the API would have charged; subscription, not spend) over every invocation.
Invocations come from stages/*/stage.json `agent.invocations`; a run with no stage records falls back to cost.json's
`turns` (same fields).

Per arm: median with a 95% percentile-bootstrap interval (resampling builds within the arm, --boot 4000 draws, fixed
--seed 20261223 so a rerun gives the same interval), and for C2 against C1 the difference of medians (C2 - C1) with
its bootstrap interval. Excluded runs (manifest `excluded`) are left out.

Blindness: the same rule as analysis/costs.py (per_condition_allowed): per-arm figures only for a batch that is
protocol development or unblinded; otherwise it refuses, unless --aggregate-only (every build pooled, no arm named).
It never prints run names.
"""
import datetime, json, random, re, statistics, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from costs import per_condition_allowed  # noqa: E402

MEASURES = ["builder_turns", "tool_calls", "gate_resumes", "wall_s", "cost_usd"]
BUILDER_TRANSCRIPTS = ("resume.jsonl", "fix.jsonl")


def invocations(d: Path) -> list[dict]:
    recs = sorted((d / "stages").glob("*/stage.json")) if (d / "stages").exists() else []
    if recs:
        out = []
        for f in recs:
            agent = json.loads(f.read_text()).get("agent") or {}
            out += agent.get("invocations") or []
        return out
    if (d / "cost.json").exists():
        return json.loads((d / "cost.json").read_text()).get("turns", [])
    return []


def is_builder(turn: str) -> bool:
    return not re.match(r"(review|adversary)", turn or "")


def tool_calls(d: Path) -> int:
    files = [d / "transcript.jsonl"] if (d / "transcript.jsonl").exists() else []
    if (d / "stages").exists():
        files += sorted(f for f in (d / "stages").rglob("*.jsonl") if f.name in BUILDER_TRANSCRIPTS)
    total = 0
    for f in files:
        seen = set()
        for line in f.read_text(errors="replace").splitlines():
            try:
                e = json.loads(line)
            except json.JSONDecodeError:
                continue
            if e.get("type") != "assistant":
                continue
            for block in (e.get("message") or {}).get("content") or []:
                if isinstance(block, dict) and block.get("type") == "tool_use":
                    seen.add(block.get("id") or id(block))
        total += len(seen)
    return total


def wall_seconds(d: Path, man: dict):
    if man.get("started") and man.get("finished"):
        t0 = datetime.datetime.fromisoformat(man["started"].replace("Z", "+00:00"))
        t1 = datetime.datetime.fromisoformat(man["finished"].replace("Z", "+00:00"))
        return (t1 - t0).total_seconds()
    recs = sorted((d / "stages").glob("*/stage.json")) if (d / "stages").exists() else []
    return sum(json.loads(f.read_text())["seconds"] for f in recs) if recs else None


def build_metrics(d: Path, man: dict) -> dict:
    inv = invocations(d)
    m = {"builder_turns": sum(t.get("num_turns") or 0 for t in inv if is_builder(t.get("turn"))),
         "tool_calls": tool_calls(d),
         "gate_resumes": sum(1 for t in inv if (t.get("turn") or "").startswith("gate-")),
         "cost_usd": sum(t.get("total_cost_usd") or 0 for t in inv)}
    w = wall_seconds(d, man)
    if w is not None:
        m["wall_s"] = w
    return m


def boot_median(xs: list[float], rng: random.Random, n_boot: int):
    meds = sorted(statistics.median(rng.choices(xs, k=len(xs))) for _ in range(n_boot))
    return [meds[int(0.025 * (n_boot - 1))], meds[int(round(0.975 * (n_boot - 1)))]]


def boot_diff(a: list[float], b: list[float], rng: random.Random, n_boot: int):
    ds = sorted(statistics.median(rng.choices(a, k=len(a))) - statistics.median(rng.choices(b, k=len(b))) for _ in range(n_boot))
    return [ds[int(0.025 * (n_boot - 1))], ds[int(round(0.975 * (n_boot - 1)))]]


def summarize(batch: Path, aggregate_only: bool = False, n_boot: int = 4000, seed: int = 20261223) -> dict:
    if not aggregate_only:
        ok, why = per_condition_allowed(batch)
        if not ok:
            raise SystemExit(f"refusing per-arm trace efficiency for this batch ({why}): it may still be rated. "
                             "Use --aggregate-only for pooled figures.")
    groups: dict[str, list[dict]] = {}
    for d in sorted(p for p in batch.iterdir() if (p / "manifest.json").exists()):
        man = json.loads((d / "manifest.json").read_text())
        if man.get("excluded"):
            continue
        groups.setdefault("all" if aggregate_only else man["condition"], []).append(build_metrics(d, man))
    rng = random.Random(seed)
    out = {"arms": {}, "label": "EXPLORATORY", "boot": n_boot, "seed": seed}
    for g, runs in sorted(groups.items()):
        out["arms"][g] = {"builds": len(runs)}
        for k in MEASURES:
            xs = [r[k] for r in runs if k in r]
            out["arms"][g][k] = {"n": len(xs), "median": statistics.median(xs) if xs else None,
                                 "ci95": boot_median(xs, rng, n_boot) if xs else None}
    if not aggregate_only and "C2" in groups and "C1" in groups:
        out["c2_minus_c1"] = {}
        for k in MEASURES:
            a = [r[k] for r in groups["C2"] if k in r]
            b = [r[k] for r in groups["C1"] if k in r]
            if a and b:
                out["c2_minus_c1"][k] = {"median_diff": statistics.median(a) - statistics.median(b), "ci95": boot_diff(a, b, rng, n_boot)}
    return out


def fmt(k, v):
    return "n/a" if v is None else f"{v:.4f}" if k == "cost_usd" else f"{v:.0f}"


def render(s: dict) -> str:
    L = ["# Trace efficiency (EXPLORATORY, prereg amendment 2026-12-23d; supported at most)", "",
         "| Arm | Builds | " + " | ".join(f"{k} median [95% CI]" for k in MEASURES) + " |",
         "|---|---|" + "---|" * len(MEASURES)]
    for g, a in s["arms"].items():
        cells = [f"{fmt(k, a[k]['median'])} [{fmt(k, a[k]['ci95'][0]) if a[k]['ci95'] else 'n/a'}-"
                 f"{fmt(k, a[k]['ci95'][1]) if a[k]['ci95'] else 'n/a'}]" for k in MEASURES]
        L.append(f"| {g} | {a['builds']} | " + " | ".join(cells) + " |")
    if "c2_minus_c1" in s:
        L += ["", "| C2 - C1 | Median difference | 95% CI |", "|---|---|---|"]
        for k, v in s["c2_minus_c1"].items():
            L.append(f"| {k} | {fmt(k, v['median_diff'])} | {fmt(k, v['ci95'][0])} to {fmt(k, v['ci95'][1])} |")
    L += ["", f"Percentile bootstrap, {s['boot']} draws, seed {s['seed']}. Equivalent cost in USD (subscription; not spend)."]
    return "\n".join(L) + "\n"


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if not argv or argv[0].startswith("-"):
        sys.exit(__doc__)
    n_boot = int(argv[argv.index("--boot") + 1]) if "--boot" in argv else 4000
    seed = int(argv[argv.index("--seed") + 1]) if "--seed" in argv else 20261223
    s = summarize(Path(argv[0]), "--aggregate-only" in argv, n_boot, seed)
    print(json.dumps(s, indent=1) if "--json" in argv else render(s))


if __name__ == "__main__":
    main()
