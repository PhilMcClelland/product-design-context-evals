#!/usr/bin/env python3
"""Run a batch of builds one at a time (shared VM) and keep a batch log.

Usage: python3 -I harness/run_batch.py <batch> <spec> <plan> [--max-minutes N]
  --max-minutes: don't START a build after N minutes; stop cleanly so a supervisor's time limit never kills one
  mid-build. Re-running the same command resumes (finished builds are skipped).
  plan: "inv-shakedown" (20) / "inv-batch" (100) for invoicing; "shakedown" = C0 once + each pilot system × C1, C2, C2-flat, C3, C4 once (16 builds)
Writes runs/<batch>/batch.md (purpose, plan, start/end, per-run line) and appends as builds finish.
A failing build is recorded and the batch continues; nothing is retried here (score-sheet rule 8).
"""
import datetime, json, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SYSTEMS = ["primer-react", "primer-tokens-html", "shadcn"]
CONDS = ["C1", "C2", "C2-flat", "C3", "C4"]
INV_SYSTEMS = ["primer-react", "carbon", "shadcn"]
INV_CONDS = ["C1", "C2", "C2-flat", "C2-struct", "C3", "C4"]
PLANS = {
    "shakedown": [("none", "C0", 1)] + [(s, c, 1) for s in SYSTEMS for c in CONDS],
    # Pilot: 80 builds, ordered by repetition (all 16 cells for r01, then r02, …) so a batch cut short at any point
    # is still balanced across arms.
    "pilot": [cell for rep in range(1, 6) for cell in [("none", "C0", rep)] + [(s, c, rep) for s in SYSTEMS for c in CONDS]],
    # Invoicing (2026-12-15): Primer React, Carbon, shadcn (tokens-only dropped for the new specs); C2-struct added (H3c);
    # C1-api is the Primer React ablation (C1 minus the published guidance).
    "inv-shakedown": [("none", "C0", 1), ("primer-react", "C1-api", 1)] + [(s, c, 1) for s in INV_SYSTEMS for c in INV_CONDS],
    # The 8 cells the first invoicing shakedown didn't finish (2026-12-15-inv-shakedown: time limit; see its batch.md).
    "inv-shakedown-rest": [("carbon", "C3", 1), ("carbon", "C4", 1)] + [("shadcn", c, 1) for c in INV_CONDS],
    # Phil 2026-12-16 (after the second crit): C1 and C2 at 17 per system so invoicing gives 51 C2-vs-C1 pairs toward H3;
    # other arms at 5. Ordered by repetition, so a batch cut short stays balanced. 172 builds.
    "inv-batch": [cell for rep in range(1, 18) for cell in
                  ([("none", "C0", rep), ("primer-react", "C1-api", rep)] if rep <= 5 else []) +
                  [(s, c, rep) for s in INV_SYSTEMS for c in INV_CONDS if rep <= 5 or c in ("C1", "C2")]],
}
PURPOSE = {"shakedown": "Protocol development, not evidence. One build per cell, to find test gaps on real builds before "
                        "freezing the test protocol. Excluded from all hypothesis results.",
           "inv-shakedown": "Protocol development, not evidence. Invoicing, one build per cell (20), on frozen tests v1.0, to find "
                            "harness and arm problems before the batch. Excluded from all hypothesis results.",
           "inv-shakedown-rest": "Protocol development, not evidence. The 8 invoicing shakedown cells the first shakedown batch "
                                 "didn't finish. Excluded from all hypothesis results.",
           "inv-batch": "Invoicing batch: {Primer React, Carbon, shadcn} x {C1, C2} x n=17 and {C2-flat, C2-struct, C3, C4} x n=5, plus C0 x5 and "
                        "Primer React C1-api x5 (172 builds); Haiku; tests v1.0 (tag invoicing-tests-v1.0). Hypotheses as pre-registered "
                        "in the notebook (H3 by job type, H3c, H8, H9).",
           "pilot": "Pilot (README): 1 spec x {Primer React, Primer tokens + HTML, shadcn} x {C1, C2, C2-flat, C3, C4} x n=5, "
                    "plus 5 C0 builds; Haiku. Exploratory: checks harness, metrics and judge; estimates effect sizes. "
                    "No confirmatory hypothesis verdicts (score-sheet E)."}


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%SZ")


def main():
    batch, spec, plan = sys.argv[1:4]
    max_minutes = float(sys.argv[sys.argv.index("--max-minutes") + 1]) if "--max-minutes" in sys.argv else None
    t_start = datetime.datetime.now(datetime.timezone.utc)
    if subprocess.run([sys.executable, "-I", str(ROOT / "scripts" / "check_runs.py")]).returncode:
        sys.exit("refusing to start: runs/ isn't intact (scripts/check_runs.py)")
    out = ROOT / "runs" / batch
    out.mkdir(parents=True, exist_ok=True)
    # The queue, for harness/pipeline_view.py: the planned run ids in order (written once; re-runs resume the same plan).
    plan_file = out / "plan.json"
    if not plan_file.exists():
        plan_file.write_text(json.dumps({"plan": plan, "spec": spec, "runs": [f"{spec}__{s}__{c}__haiku__r{r:02d}" for s, c, r in PLANS[plan]]}, indent=1) + "\n")
    log = out / "batch.md"
    if not log.exists():
        log.write_text(f"# Batch {batch}\n\n**Purpose:** {PURPOSE.get(plan, plan)}\n\n**Plan:** {plan}, {len(PLANS[plan])} builds, one at a time.\n\n"
                       f"| Started | Run | Exit | B pass | Handles | Cost (equiv.) | Seconds |\n|---|---|---|---|---|---|---|\n")
    for system, cond, rep in PLANS[plan]:
        run_id = f"{spec}__{system}__{cond}__haiku__r{rep:02d}"
        if (out / run_id / "manifest.json").exists():
            continue  # already done in an earlier invocation of this batch
        if max_minutes and (datetime.datetime.now(datetime.timezone.utc) - t_start).total_seconds() / 60 > max_minutes:
            with log.open("a") as f:
                f.write(f"\nPaused {now()} (time budget {max_minutes:.0f} min); re-run to resume.\n")
            print(f"{now()} paused: time budget reached; re-run to resume", flush=True)
            return
        t0 = now()
        p = subprocess.run([sys.executable, "-I", str(ROOT / "harness" / "run_build.py"), batch, spec, system, cond, str(rep)],
                           capture_output=True, text=True, timeout=7200)
        d = out / run_id
        sc = json.loads((d / "scores.json").read_text()) if (d / "scores.json").exists() else {}
        co = json.loads((d / "cost.json").read_text()) if (d / "cost.json").exists() else {}
        secs = sum((t.get("seconds") or 0) for t in co.get("turns", []))
        with log.open("a") as f:
            f.write(f"| {t0} | `{run_id}` | {p.returncode} | {sc.get('b_pass_rate', '-')} | {','.join(sc.get('handles', [])) or '-'} | "
                    f"{co.get('total_cost_usd', '-')} | {secs:.0f} |\n")
        if p.returncode:
            (out / f"{run_id}.runner-error.txt").write_text(p.stdout[-3000:] + "\n" + p.stderr[-3000:])
        print(f"{now()} {run_id} exit {p.returncode} B {sc.get('b_pass_rate', '-')}", flush=True)
    with log.open("a") as f:
        f.write(f"\nFinished {now()}.\n")


if __name__ == "__main__":
    main()
