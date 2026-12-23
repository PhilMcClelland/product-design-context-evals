#!/usr/bin/env python3
"""Worked examples for the board's derived steps, the pipeline.json agreement check and the per-condition view's
blinding (run: python3 -I harness/test_pipeline_view.py). Temp dirs only; every expected value is written out by hand."""
import json, subprocess, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pipeline_view as pv  # noqa: E402
import condition_grid as cg  # noqa: E402

bad = []


def check(name, got, want):
    if got != want:
        bad.append((name, got, want))


MODES = {"api_gate": "gate", "ai_tells": "measure"}
BASE = [{"stage": "assemble"}, {"stage": "build", "budget_usd": 3.0}, {"stage": "check", "check": "api_gate"},
        {"stage": "check", "check": "ai_tells"}, {"stage": "measure"}]
CONDS = {
    "C1": {"id": "C1", "check_modes": MODES, "stages": BASE + [{"stage": "score"}]},
    "C3": {"id": "C3", "check_modes": {"api_gate": "gate", "ai_tells": "gate"},
           "stages": BASE + [{"stage": "review_loop", "treatment": True}, {"stage": "score"}]},
}

# 1. Steps, order, who runs each and how: all from the conditions.
steps = pv.derive_steps(CONDS)
check("order", [s["id"] for s in steps], ["assemble", "build", "check-api_gate", "check-ai_tells", "measure", "review_loop", "score"])
check("review_loop only in C3", steps[5]["conditions"], ["C3"])
check("review_loop is a treatment", steps[5]["treatment"], True)
check("ai_tells modes", steps[3]["modes"], {"C1": "measure", "C3": "gate"})
check("grid cells", {k: v for k, v in cg.grid(CONDS)[2].items() if k[1] in ("check-ai_tells", "review_loop", "build")},
      {("C1", "build"): "runs", ("C1", "check-ai_tells"): "measure", ("C1", "review_loop"): "absent",
       ("C3", "build"): "runs", ("C3", "check-ai_tells"): "gate", ("C3", "review_loop"): "treatment"})

# 2. pipeline.json must match the conditions exactly, and keep only prose.
ok = {k: {"title": k, "kind": "computational", "summary": "x"} for k in
      ["assemble", "build", "check-api_gate", "check-ai_tells", "measure", "review_loop", "score"]}
check("clean contracts", pv.contract_problems({"per_build": ok, "per_batch": []}, CONDS), [])
missing = {k: v for k, v in ok.items() if k != "review_loop"}
check("missing contract", pv.contract_problems({"per_build": missing, "per_batch": []}, CONDS),
      ["step 'review_loop' runs in conditions but has no contract in pipeline.json per_build"])
extra = ok | {"tests": {"title": "Hidden tests", "kind": "computational", "summary": "x"}}
check("contract for a step no condition runs", pv.contract_problems({"per_build": extra, "per_batch": []}, CONDS),
      ["pipeline.json per_build has a contract for 'tests', which no condition runs"])
only = ok | {"review_loop": {"title": "Review loop", "kind": "agent", "summary": "x", "only": ["C3", "C4"]}}
check("derived key in a contract", pv.contract_problems({"per_build": only, "per_batch": []}, CONDS),
      ["contract 'review_loop' declares ['only']: which conditions run a step, and its mode, come from conditions/*.json"])
named = ok | {"review_loop": {"title": "Review loop (C3, C4)", "kind": "agent", "summary": "x"}}
check("condition named in prose", pv.contract_problems({"per_build": named, "per_batch": []}, CONDS),
      ["contract 'review_loop' names condition C3 in its title or summary; the board derives that from conditions/*.json"])
lookalike = ok | {"build": {"title": "Build", "kind": "agent", "summary": "C1-api, XC1 and C10 aren't condition ids here"}}
check("ids only as whole words", pv.contract_problems({"per_build": lookalike, "per_batch": []}, CONDS), [])
moded = ok | {"check-api_gate": {"title": "API check", "kind": "computational", "summary": "As a gate, a miss gets one resume."}}
check("a mode stated in a check's summary", pv.contract_problems({"per_build": moded, "per_batch": []}, CONDS),
      ["contract 'check-api_gate': a check's contract mustn't state its mode (that's check_modes in conditions/*.json)"])
check("bad kind", pv.contract_problems({"per_build": ok | {"build": {"title": "Build", "kind": "robot", "summary": "x"}}, "per_batch": []}, CONDS),
      ["contract 'build': kind 'robot' not one of ['agent', 'computational', 'human']"])
check("the real files agree", pv.contract_problems(pv.PIPE, pv.CONDS), [])


# 3. Blinding: a batch whose pairs aren't all rated is pooled, and batch-key.json is never opened.
CFG = {"C1": {"id": "C1", "check_modes": {"api_gate": "gate"}, "stages": [{"stage": "build"}, {"stage": "check", "check": "api_gate"}]},
       "C2": {"id": "C2", "check_modes": {"api_gate": "gate"}, "stages": [{"stage": "build"}, {"stage": "check", "check": "api_gate"}]}}


def run(batch: Path, name: str, cond: str, build_s: float, build_usd: float, gate_agent: bool):
    d = batch / name
    for n, (stage, secs, agent) in enumerate([("build", build_s, {"cost_usd": build_usd}), ("check-api_gate", 0.0, {"cost_usd": 0.02} if gate_agent else None)]):
        (d / "stages" / f"{n}-{stage}").mkdir(parents=True)
        (d / "stages" / f"{n}-{stage}" / "stage.json").write_text(json.dumps({"n": n, "stage": stage, "seconds": secs, "agent": agent}))
    (d / "manifest.json").write_text(json.dumps({"condition": cond, "excluded": False, "pipeline": {"condition_config": CFG[cond]}}))


with tempfile.TemporaryDirectory() as t:
    runs = Path(t)
    blind = runs / "blind"; blind.mkdir()
    run(blind, "s__x__C1__m__r01", "C1", 100.0, 0.10, False)
    run(blind, "s__x__C2__m__r01", "C2", 300.0, 0.30, True)
    run(blind, "s__x__C2__m__r02", "C2", 200.0, 0.20, False)
    (blind / "pairs.json").write_text(json.dumps({"pairs": [{"id": "p1"}, {"id": "p2"}]}))  # drawn
    (blind / "phil-pairs.jsonl").write_text(json.dumps({"pair": "p1"}) + "\n" + json.dumps({"pair": "catch-1"}) + "\n")
    (blind / "batch-key.json").mkdir()  # a directory: opening it as a file would raise, so any read fails this test
    check("a catch-pair row doesn't count as a rated pair", pv.labels_allowed(blind), (False, "1 of 2 pairs rated here"))
    st = cg.batch_stats(blind)
    check("blind batch pooled", (st["pooled"], sorted(st["steps"]), st["n_runs"]), (True, ["all"], {"all": 3}))
    check("pooled build median", (st["steps"]["all"]["build"]["median_s"], st["steps"]["all"]["build"]["median_usd"]), (200.0, 0.20))
    check("pooled gate: agent in 1 of 3, median $0", cg.stat_text(st["steps"]["all"]["check-api_gate"]), "0.0 s · $0, agent in 1/3")
    check("agent in every run is shown too", cg.stat_text({"n": 3, "median_s": 5.0, "median_usd": 0.1, "agent_ran": 3}), "5.0 s · $0.100, agent in 3/3")
    check("the batch's own conditions, from its records", sorted(cg.batch_conditions(blind)), ["C1", "C2"])
    md = cg.markdown([blind])
    check("no run name in the markdown", [r for r in ("s__x__C1__m__r01", "s__x__C2__m__r01", "s__x__C2__m__r02", "__C2__") if r in md], [])
    check("the batch table lists only its conditions", ("| C1 | runs | gate |" in md, "| C4 |" in md.split("### blind")[1]), (True, False))
    svg = cg.batch_svg(blind)
    check("no run name in the svg", [r for r in ("s__x__C1", "s__x__C2") if r in svg], [])
    check("pooled batch's figures in the svg", ("3m20s · $0.200" in svg, "agent in 1/3" in svg), (True, True))
    review = {c: {"id": c, "check_modes": {}, "stages": [{"stage": "build"}] + ([{"stage": "review_loop", "treatment": True}] if c in ("C3", "C4") else [])}
              for c in ("C1", "C3", "C4")}
    check("a step only some conditions run is named as theirs combined", cg.subset_note(review),
          "The review loop figure is C3 and C4 combined, the only conditions that run it.")

    open_ = runs / "open"; open_.mkdir()
    run(open_, "s__x__C1__m__r01", "C1", 100.0, 0.10, False)
    run(open_, "s__x__C2__m__r01", "C2", 300.0, 0.30, True)
    (open_ / "unblinded").write_text("")
    st = cg.batch_stats(open_)
    check("unblinded batch per condition", (st["pooled"], sorted(st["steps"])), (False, ["C1", "C2"]))
    check("per-condition medians", (st["steps"]["C1"]["build"]["median_s"], st["steps"]["C2"]["build"]["median_usd"]), (100.0, 0.30))
    check("per-condition figures sit in the cells", ("5m00s · $0.300" in cg.batch_svg(open_), "All, pooled" in cg.batch_svg(open_)), (True, False))

    # Refuses to regenerate (and drop the cost tables) where there are no runs.
    empty = runs / "empty"; empty.mkdir()
    r = subprocess.run([sys.executable, "-I", str(Path(__file__).with_name("condition_grid.py")), "--runs", str(empty), "--out", str(runs / "out")],
                       capture_output=True, text=True)
    check("no staged batches: refuses", (r.returncode != 0, (runs / "out" / "condition-grid.md").exists()), (True, False))

    # Blind board: cards sorted by salted opaque id, never plan order.
    cols = pv.board(blind, False)
    ids = [pv.opaque(c[0]) for c in cols["recorded"]]
    check("blind cards in opaque-id order", ids, sorted(ids))
    check("opaque ids are salted", pv.opaque("s__x__C1__m__r01") != "b-" + __import__("hashlib").sha256(b"s__x__C1__m__r01").hexdigest()[:6], True)

    # The board's column for a run is the highest finished step on disk, and "recorded" once manifest.json exists.
    d = blind / "s__x__C1__m__r01"
    check("recorded", pv.run_stage(d)[0], "recorded")
    (d / "manifest.json").unlink()
    check("last finished step", pv.run_stage(d)[0], "check-api_gate")

if bad:
    print(f"{len(bad)} worked example(s) failed:")
    for n, g, w in bad:
        print(f"  {n}: got {g!r}, want {w!r}")
    sys.exit(1)
print("pipeline view worked examples OK")
