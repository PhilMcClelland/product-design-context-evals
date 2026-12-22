#!/usr/bin/env python3
"""Run a batch of builds (one at a time by default; --jobs up to 4 on the shared VM) and keep a batch log.

Usage: python3 -I harness/run_batch.py <batch> <spec> <plan> [--max-minutes N] [--shard k/n] [--jobs N]
  --jobs: builds at once (1-4). Each start waits for the memory floor in harness/memguard.py.
  --max-minutes: don't START a build after N minutes; stop cleanly so a supervisor's time limit never kills one
  mid-build. Re-running the same command resumes (finished builds are skipped).
  plan: "inv-shakedown" (20) / "inv-batch" (208) / "inv-shakedown-v2" (29) for invoicing; "shakedown" = C0 once + each pilot system × C1, C2, C2-flat, C3, C4 once (16 builds)
Writes runs/<batch>/batch.md (purpose, plan, start/end, per-run line) and appends as builds finish.
A failing build is recorded and the batch continues; nothing is retried here (score-sheet rule 8).
"""
import datetime, json, subprocess, sys, threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "harness"))
import memguard  # noqa: E402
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
    # Phil 2026-12-16: C1 and C2 at 17 per system (51 C2-vs-C1 pairs toward H3's 103), C2-flat at 17 too (51 C2-vs-C2-flat
    # pairs decide H3b; fourth crit); other arms at 5. Ordered by repetition, so a batch cut short stays balanced. 208 builds.
    "inv-batch": [cell for rep in range(1, 18) for cell in
                  ([("none", "C0", rep), ("primer-react", "C1-api", rep)] if rep <= 5 else []) +
                  [(s, c, rep) for s in INV_SYSTEMS for c in INV_CONDS if rep <= 5 or c in ("C1", "C2", "C2-flat")]],    # Issue triage shakedown (2026-12-17): the four registered systems x the two registered arms, one build each.
    "tri-shakedown": [(s, c, 1) for s in ["primer-react", "atlassian", "carbon", "shadcn"] for c in ["C1", "C2"]],
    # 2026-12-18: the reworded brief + the staged pipeline with the API-coverage gate. 3 systems x {C1, C2, C2-flat} x n=3,
    # ordered by repetition, then one Primer React C3 and C4 so the gate's overlap with the review loop is seen. 29 builds.
    "inv-shakedown-v2": [(s, c, rep) for rep in range(1, 4) for s in INV_SYSTEMS for c in ["C1", "C2", "C2-flat"]]
                        + [("primer-react", "C3", 1), ("primer-react", "C4", 1)],
    # Issue-triage batch (registered 2026-12-16: 13 per system for C1 and C2 = 104), on pipeline v3.1 after the accepted
    # tri-shakedown-v31 (24/24 by eye, 2026-12-22). Ordered by repetition, so a batch cut short stays balanced.
    "tri-batch": [(s, c, rep) for rep in range(1, 14) for s in ["primer-react", "atlassian", "carbon", "shadcn"] for c in ["C1", "C2"]],
    # 2026-12-21b: issue triage on pipeline v3.1 (lint gate, render gate 1.1), the same 24 cells (prereg amendment 2026-12-21b).
    "tri-shakedown-v31": [(s, c, rep) for rep in range(1, 4) for s in ["primer-react", "atlassian", "carbon", "shadcn"] for c in ["C1", "C2"]],
    # 2026-12-21: issue triage on pipeline v3, 4 systems x {C1, C2} x n=3 (24), ordered by repetition (prereg amendment 2026-12-21).
    "tri-shakedown-v3": [(s, c, rep) for rep in range(1, 4) for s in ["primer-react", "atlassian", "carbon", "shadcn"] for c in ["C1", "C2"]],
    # 2026-12-19: pipeline v3 (the render gate added to every arm); the same 29 cells as v2, scored on invoicing tests v1.3.
    "inv-shakedown-v3": [(s, c, rep) for rep in range(1, 4) for s in INV_SYSTEMS for c in ["C1", "C2", "C2-flat"]]
                        + [("primer-react", "C3", 1), ("primer-react", "C4", 1)],
}
PURPOSE = {"tri-batch": "Issue-triage batch on base pipeline v3.1: {Primer React, Atlassian, Carbon, shadcn} x {C1, C2} x n=13 (104 builds); "
                        "Haiku. Scored on triage tests frozen before any score is read (v1.1, or later, developed only on shakedown builds). "
                        "52 C2-vs-C1 pairs toward H3, pooled with invoicing. Accepted shakedown: tri-shakedown-v31.",
           "tri-shakedown-v31": "Protocol development, not evidence. Issue triage on base pipeline v3.1 (typecheck-and-lint gate; render gate "
                                "1.1), the same 24 cells as tri-shakedown-v3, scored on triage tests v1.1. Acceptance as registered 2026-12-21. "
                                "Excluded from all hypothesis results.",
           "tri-shakedown-v3": "Protocol development, not evidence. Issue triage on base pipeline v3, {Primer React, Atlassian, Carbon, shadcn} x "
                               "{C1, C2} x n=3 (24 builds), scored on triage tests v1.0. Acceptance as registered 2026-12-21. Excluded from all "
                               "hypothesis results.",
           "inv-shakedown-v3": "Protocol development, not evidence. The same 29 invoicing cells as inv-shakedown-v2, on base pipeline v3 "
                               "(the v2 pipeline plus the render gate in every arm: harness/checks/render_gate.py), scored on invoicing "
                               "tests v1.3. Registered acceptance: docs/prereg.md, amendment 2026-12-19. Expectations go in the notebook "
                               "before results are read. Excluded from all hypothesis results.",
           "inv-shakedown-v2": "Protocol development, not evidence. Invoicing, {Primer React, Carbon, shadcn} x {C1, C2, C2-flat} x n=3 "
                               "plus Primer React C3 x1 and C4 x1 (29 builds), to test two base-pipeline fixes applied to every arm: "
                               "the brief's reworded build line ('Build the app ... covers every job above') and the API-coverage gate "
                               "(harness/checks/api_gate.py; one resume if a job's API function is never referenced), on the staged "
                               "pipeline (conditions/*.json). Expectations go in the notebook before results are read. Excluded from all "
                               "hypothesis results.",
           "tri-shakedown": "Protocol development, not evidence. Issue triage, one build per registered cell (8: four systems x C1, C2), "
                            "on tests v1.0-rc5 (validated 31/31), with the IssueStatus canonical still awaiting approval; to find test and "
                            "harness gaps on real builds before freezing. Excluded from all hypothesis results.",
           "shakedown": "Protocol development, not evidence. One build per cell, to find test gaps on real builds before "
                        "freezing the test protocol. Excluded from all hypothesis results.",
           "inv-shakedown": "Protocol development, not evidence. Invoicing, one build per cell (20), on frozen tests v1.0, to find "
                            "harness and arm problems before the batch. Excluded from all hypothesis results.",
           "inv-shakedown-rest": "Protocol development, not evidence. The 8 invoicing shakedown cells the first shakedown batch "
                                 "didn't finish. Excluded from all hypothesis results.",
           "inv-batch": "Invoicing batch on base pipeline v3 (2026-12-19, after the accepted inv-shakedown-v3: 28/29 by eye): {Primer React, "
                        "Carbon, shadcn} x {C1, C2, C2-flat} x n=17 and {C2-struct, C3, C4} x n=5, plus C0 x5 and Primer React C1-api x5 "
                        "(208 builds); Haiku. Scored on the invoicing tests frozen before any score is read (v1.4, developed only on "
                        "shakedown builds). Tests H3 (with issue triage), H3b, R1-R4 and A1 as registered in docs/prereg.md; exploratory "
                        "H3c, H8, H9. (The 2026-12-17 batch under this plan is protocol development: amendment 2026-12-18.)",
           "pilot": "Pilot (README): 1 spec x {Primer React, Primer tokens + HTML, shadcn} x {C1, C2, C2-flat, C3, C4} x n=5, "
                    "plus 5 C0 builds; Haiku. Exploratory: checks harness, metrics and judge; estimates effect sizes. "
                    "No confirmatory hypothesis verdicts (score-sheet E)."}


BLIND = {"inv-batch", "tri-batch"}  # batches whose pairs a human rates: the log shows opaque ids; the key is batch-key.json


def blind_id(run_id):
    import hashlib
    return "b-" + hashlib.sha256(run_id.encode()).hexdigest()[:8]


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%SZ")


def main():
    batch, spec, plan = sys.argv[1:4]
    max_minutes = float(sys.argv[sys.argv.index("--max-minutes") + 1]) if "--max-minutes" in sys.argv else None
    # --shard k/n: this process builds cells i with i % n == k (two processes at once halve wall time; each build is
    # isolated: own container, workspace and ports). Both append to the same batch.md, one line per build.
    shard = tuple(map(int, sys.argv[sys.argv.index("--shard") + 1].split("/"))) if "--shard" in sys.argv else (0, 1)
    jobs = memguard.check_jobs(int(sys.argv[sys.argv.index("--jobs") + 1]) if "--jobs" in sys.argv else 1)
    if not (0 <= shard[0] < shard[1]):
        sys.exit(f"--shard k/n needs 0 <= k < n (got {shard[0]}/{shard[1]}); shards are 0-indexed")
    t_start = datetime.datetime.now(datetime.timezone.utc)
    if subprocess.run([sys.executable, "-I", str(ROOT / "scripts" / "check_runs.py")]).returncode:
        sys.exit("refusing to start: runs/ isn't intact (scripts/check_runs.py)")
    out = ROOT / "runs" / batch
    out.mkdir(parents=True, exist_ok=True)
    # The queue, for harness/pipeline_view.py: the planned run ids in order (written once; re-runs resume the same plan).
    plan_file = out / "plan.json"
    if not plan_file.exists():
        plan_file.write_text(json.dumps({"plan": plan, "spec": spec, "runs": [f"{spec}__{s}__{c}__haiku__r{r:02d}" for s, c, r in PLANS[plan]]}, indent=1) + "\n")
    if plan in BLIND:  # the key the rater commits not to open until every pair is rated
        key = out / "batch-key.json"
        if not key.exists():
            key.write_text(json.dumps({blind_id(f"{spec}__{s}__{c}__haiku__r{r:02d}"): f"{spec}__{s}__{c}__haiku__r{r:02d}" for s, c, r in PLANS[plan]}, indent=1) + "\n")
    log = out / "batch.md"
    if not log.exists():
        log.write_text(f"# Batch {batch}\n\n**Purpose:** {PURPOSE.get(plan, plan)}\n\n**Plan:** {plan}, {len(PLANS[plan])} builds, " + ("one at a time" if jobs == 1 else f"{jobs} at a time") + ".\n\n"
                       f"| Started | Run | Exit | B pass | Handles | Cost (equiv.) | Seconds |\n|---|---|---|---|---|---|---|\n")
    lock = threading.Lock()
    paused = threading.Event()

    def build(cell):
        system, cond, rep = cell
        run_id = f"{spec}__{system}__{cond}__haiku__r{rep:02d}"
        shown = blind_id(run_id) if plan in BLIND else run_id  # rated batches log opaque ids (fourth crit)
        if (out / run_id / "manifest.json").exists():
            return  # already done in an earlier invocation of this batch
        if paused.is_set() or (max_minutes and (datetime.datetime.now(datetime.timezone.utc) - t_start).total_seconds() / 60 > max_minutes):
            with lock:
                if not paused.is_set():
                    paused.set()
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
        with lock:
            with log.open("a") as f:
                f.write(f"| {t0} | `{shown}` | {p.returncode} | {sc.get('b_pass_rate', '-')} | {','.join(sc.get('handles', [])) or '-'} | "
                        f"{co.get('total_cost_usd', '-')} | {secs:.0f} |\n")
            if p.returncode:
                (out / f"{shown}.runner-error.txt").write_text(p.stdout[-3000:] + "\n" + p.stderr[-3000:])
            print(f"{now()} {shown} exit {p.returncode} B {sc.get('b_pass_rate', '-')}", flush=True)

    cells = [c for idx, c in enumerate(PLANS[plan]) if idx % shard[1] == shard[0]
             and not (out / f"{spec}__{c[0]}__{c[1]}__haiku__r{c[2]:02d}" / "manifest.json").exists()]  # resume: skip finished builds
    memguard.run_jobs(cells, build, jobs)
    if paused.is_set():
        return
    with log.open("a") as f:
        f.write(f"\nFinished {now()}" + (f" (shard {shard[0]}/{shard[1]})" if shard[1] > 1 else "") + ".\n")


if __name__ == "__main__":
    main()
