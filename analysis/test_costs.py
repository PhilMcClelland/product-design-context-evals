#!/usr/bin/env python3
"""Worked examples for analysis/costs.py (run: python3 -I analysis/test_costs.py). A fake batch in a temp dir; every
expected value is worked out by hand in the comments."""
import contextlib, io, json, shutil, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import costs  # noqa: E402

bad = []


def check(name, got, want):
    if got != want:
        bad.append((name, got, want))


def run(batch: Path, name: str, cond: str, turns: list, stages=None, context=None, excluded=False):
    d = batch / name
    d.mkdir(parents=True)
    (d / "manifest.json").write_text(json.dumps({"condition": cond, "excluded": excluded}))
    (d / "cost.json").write_text(json.dumps({"turns": turns}))
    for n, (stage, secs) in enumerate(stages or []):
        (d / "stages" / f"{n}-{stage}").mkdir(parents=True)
        (d / "stages" / f"{n}-{stage}" / "stage.json").write_text(json.dumps({"stage": stage, "seconds": secs}))
    if context is not None:
        (d / "context-size.json").write_text(json.dumps({"total_est_tokens": context}))


def new_turn(turn, cost, inp, out, cr, cc, n, secs):  # a staged run's turn record (tokens already split)
    return {"turn": turn, "total_cost_usd": cost, "num_turns": n, "seconds": secs,
            "tokens": {"input": inp, "output": out, "cache_read": cr, "cache_creation": cc}}


def old_turn(turn, cost, inp, out, cr, cc, n, secs):  # a run from before 2026-12-18: tokens only in usage_since_last_result
    return {"turn": turn, "total_cost_usd": cost, "num_turns": n, "seconds": secs, "usage_since_last_result": {
        "claude-haiku-5-5": {"inputTokens": inp, "outputTokens": out, "cacheReadInputTokens": cr, "cacheCreationInputTokens": cc, "costUSD": cost}}}


tmp = Path(tempfile.mkdtemp(prefix="dme-test-costs-"))
try:
    batch = tmp / "proto"
    batch.mkdir()
    (batch / "batch.md").write_text("# Batch x\n\n**Purpose:** Protocol development, not evidence. Testing.\n")
    # C1: three staged runs; the third also had a gate resume.
    run(batch, "invoicing__carbon__C1__haiku__r01", "C1", [new_turn("build", 0.10, 10, 1000, 50000, 4000, 20, 100)],
        stages=[("assemble", 2), ("build", 101)], context=1000)
    run(batch, "invoicing__carbon__C1__haiku__r02", "C1", [new_turn("build", 0.20, 20, 2000, 60000, 5000, 30, 200)],
        stages=[("assemble", 4), ("build", 201)], context=1000)
    run(batch, "invoicing__carbon__C1__haiku__r03", "C1", [new_turn("build", 0.30, 30, 3000, 70000, 6000, 30, 300),
                                                           new_turn("gate-api_gate", 0.10, 4, 400, 9000, 700, 5, 40)],
        stages=[("assemble", 6), ("build", 301), ("check-api_gate", 41)], context=1000)
    # C2: two old-style runs (no stage records), and one excluded run that must not count.
    run(batch, "invoicing__carbon__C2__haiku__r01", "C2", [old_turn("build", 1.0, 1, 100, 1000, 10, 10, 50)])
    run(batch, "invoicing__carbon__C2__haiku__r02", "C2", [old_turn("build", 3.0, 3, 300, 3000, 30, 30, 150)])
    run(batch, "invoicing__carbon__C2__haiku__r03", "C2", [old_turn("build", 99.0, 9, 9, 9, 9, 9, 9)], excluded=True)

    s = costs.summarize(batch)
    # C1 cost per run: 0.10, 0.20, 0.30 + 0.10 = 0.40. Median 0.20; inclusive quartiles of [0.1, 0.2, 0.4]:
    # q1 = 0.1 + 0.5 * (0.2 - 0.1) = 0.15, q3 = 0.2 + 0.5 * (0.4 - 0.2) = 0.30.
    c = s["C1"]["cost_usd"]
    check("C1 cost", (c["n"], round(c["median"], 6), round(c["q1"], 6), round(c["q3"], 6)), (3, 0.2, 0.15, 0.3))
    # C1 output tokens: 1000, 2000, 3000 + 400 = 3400 -> median 2000, q1 1500, q3 2700.
    check("C1 output tokens", s["C1"]["tokens_output"], {"n": 3, "median": 2000, "q1": 1500.0, "q3": 2700.0})
    # C1 turns: 20, 30, 35 -> median 30, q1 25, q3 32.5.
    check("C1 turns", s["C1"]["num_turns"], {"n": 3, "median": 30, "q1": 25.0, "q3": 32.5})
    # The gate's own time and stage appear only where a gate resumed: n = 1.
    check("C1 gate agent seconds", s["C1"]["agent_s_gate-api_gate"], {"n": 1, "median": 40, "q1": 40, "q3": 40})
    check("C1 assemble stage seconds", s["C1"]["stage_s_assemble"], {"n": 3, "median": 4, "q1": 3.0, "q3": 5.0})
    check("C1 context", s["C1"]["context_est_tokens"], {"n": 3, "median": 1000, "q1": 1000.0, "q3": 1000.0})
    # C2, old-style tokens from usage_since_last_result; the excluded run is left out: cache_read 1000, 3000.
    check("C2 cache read (old runs)", s["C2"]["tokens_cache_read"], {"n": 2, "median": 2000.0, "q1": 1500.0, "q3": 2500.0})
    check("C2 runs (excluded left out)", s["C2"]["runs"], 2)
    check("C2 has no stage or context rows", sorted(k for k in s["C2"] if k.startswith(("stage_", "context"))), [])

    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        sys.argv = ["costs.py", str(batch)]
        costs.main()
    text = buf.getvalue()
    check("no run names in the output", "haiku__r0" in text or "invoicing__" in text, False)
    check("table row, literal", "| cost_usd | 3 | 0.2000 | 0.1500-0.3000 |" in text, True)

    # A batch that may still be rated: refused per condition, allowed pooled.
    rated = tmp / "rated"
    shutil.copytree(batch, rated)
    (rated / "batch.md").write_text("# Batch y\n\n**Purpose:** Invoicing batch for H3.\n")
    try:
        costs.summarize(rated)
        check("unrated batch refused", "no refusal", "refusal")
    except SystemExit as e:
        check("unrated batch refused", "refusing per-condition figures" in str(e), True)
    pooled = costs.summarize(rated, aggregate_only=True)
    check("aggregate-only: one pooled group", sorted(pooled), ["all"])
    # Pooled cost over 5 runs: 0.1, 0.2, 0.4, 1.0, 3.0 -> median 0.4, q1 0.2, q3 1.0.
    check("aggregate-only cost", {k: round(v, 6) for k, v in pooled["all"]["cost_usd"].items()}, {"n": 5, "median": 0.4, "q1": 0.2, "q3": 1.0})
    (rated / "unblinded").write_text("")
    check("unblinded marker allows per condition", sorted(costs.summarize(rated)), ["C1", "C2"])
finally:
    shutil.rmtree(tmp)

for name, got, want in bad:
    print(f"FAIL {name}\n  got:  {got!r}\n  want: {want!r}")
print(f"{'FAILED' if bad else 'ok'}: {len(bad)} failing")
sys.exit(1 if bad else 0)
