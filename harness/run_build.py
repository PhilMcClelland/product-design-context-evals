#!/usr/bin/env python3
"""One build, end to end. Usage:
  python3 -I harness/run_build.py <batch> <spec> <system> <condition> <rep> [--model haiku] [--allow-dirty]

A thin runner: the condition's config (conditions/<condition>.json) lists its context and its stages; harness/pipeline.py
runs them (harness/stages/) and records each under runs/<batch>/<run-id>/stages/. Every registered condition: assemble,
build, the API-coverage gate, the ai_tells and design-context checks (measure only), measure, score; C3/C4 add the
verification loop (harness/verify_loop.py) as a declared treatment stage. harness/conditions.py --check keeps the rest equal.

Workspace: <workdir>/w/<opaque id>/{repo,home} (outside the repo; kept so the run can be re-measured).
Artefacts: runs/<batch>/<run-id>/ per docs/outputs.md. Never overwrites an existing run directory.
"""
import argparse, datetime, json, subprocess, sys, uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent_env  # noqa: E402
import conditions  # noqa: E402
import pipeline  # noqa: E402
import verify_loop  # noqa: E402
from runlib import audit, failure_class  # noqa: E402
from runlib import parse_stream, turn_cost  # noqa: E402,F401  (re-exported: recompute_cost.py imports them from here)

ROOT = Path(__file__).resolve().parent.parent


def git_state():
    sha = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    # Only what defines a run counts. Outputs (runs/, docs/: validation results, reviews, the notebook) must not
    # block the next run; that mistake stopped two batches (2026-12-12).
    defining = ["harness", "specs", "systems", "conditions", "scripts"]
    dirty = bool(subprocess.run(["git", "status", "--porcelain", "--", *defining], cwd=ROOT, capture_output=True, text=True).stdout.strip())
    return sha, dirty


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("batch"); ap.add_argument("spec"); ap.add_argument("system"); ap.add_argument("condition")
    ap.add_argument("rep", type=int); ap.add_argument("--model", default="haiku"); ap.add_argument("--allow-dirty", action="store_true")
    a = ap.parse_args()

    sha, dirty = git_state()
    if dirty and not a.allow_dirty:
        sys.exit("repo has uncommitted changes; commit first so the run maps to an exact SHA (or --allow-dirty for a smoke test)")
    condition = conditions.load(a.condition)

    agent_env.token()  # fail before anything is written if auth isn't set up
    run_id = f"{a.spec}__{a.system}__{a.condition}__{a.model}__r{a.rep:02d}"
    out = ROOT / "runs" / a.batch / run_id
    if out.exists():
        sys.exit(f"{run_id} already exists in this batch; runs are never overwritten")
    # Opaque host path (agents see only /work in their container; this is defence in depth). Mapping kept in the manifest.
    work = Path.home() / "<workdir>" / "w" / uuid.uuid4().hex[:12]
    out.mkdir(parents=True)
    started = datetime.datetime.now(datetime.timezone.utc)

    state = {"spec": a.spec, "system": a.system, "condition": condition, "model": a.model, "out": out, "work": work,
             "repo": work / "repo", "home": work / "home"}
    stages = pipeline.run(state, condition)

    init, result, gate = state["init"], state["result"], state.get("checks", {}).get("api_gate")
    rgate = state.get("checks", {}).get("render_gate")
    cgate = state.get("checks", {}).get("checks_gate")
    manifest = {
        "run_id": run_id, "batch": a.batch, "spec": a.spec, "system": a.system, "condition": a.condition,
        "rep": a.rep, "model_requested": a.model, "model_reported": init.get("model"),
        "claude_version": init.get("claude_code_version"), "apiKeySource": init.get("apiKeySource"),
        "skills_visible": init.get("skills"), "mcp_servers_visible": init.get("mcp_servers"),
        "session_id": result.get("session_id") or init.get("session_id"),
        "harness_sha": sha, "repo_dirty": dirty,
        "started": started.isoformat(), "finished": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "agent_exit": state["agent_exit"], "failure_class": failure_class(state["agent_exit"], result, out / "transcript.stderr.txt"),
        "checks": state["final_checks"], "screens": {k: v["reached"] for k, v in state["screens"].get("states", {}).items()},
        "passes": len(state.get("passes", [])), "diff_sha256": state["diff_sha256"],
        "audit_outside_workspace_attempts": audit([out / "transcript.jsonl", *sorted((out / "stages").rglob("*.jsonl")),
                                                   *sorted((out / "review").rglob("*.jsonl"))]),
        "integrity_ok": state["integrity_ok"],
        "design_memory_sha": (lambda f: f.read_text().strip() if f.exists() else None)(ROOT / "harness" / "vendor" / "design-memory" / "SOURCE_SHA"),  # optional: the public mirror leaves out the old private skill
        "skill_vendor": verify_loop.skill_vendor(a.spec).name, "skill_sha": (verify_loop.skill_vendor(a.spec) / "SOURCE_SHA").read_text().strip(),
        "agent_image": agent_env.IMAGE, "workspace_id": work.name,  # host path kept out of published artefacts (rule 11)
        "pipeline": {"condition_config": condition, "stages": stages},
        "api_gate": None if gate is None else {"before": gate["before"], "resumed": gate["resumed"], "after": gate["after"],
                                               "skipped": gate["skipped"], "mode": gate["mode"]},
        "render_gate": None if rgate is None else {"before": rgate["before"], "resumed": rgate["resumed"], "after": rgate["after"],
                                                   "skipped": rgate["skipped"], "mode": rgate["mode"]},
        "checks_gate": None if cgate is None else {"before": cgate["before"], "resumed": cgate["resumed"], "after": cgate["after"],
                                                   "skipped": cgate["skipped"], "mode": cgate["mode"]},
        "excluded": not state["integrity_ok"],
        "exclusion_reason": None if state["integrity_ok"] else "workspace changed during measurement (diff digest mismatch)",
    }
    # The token must never be stored: scan every artefact, redact, and exclude the run if it appears anywhere.
    tok, leaked = agent_env.token(), []
    for f in out.rglob("*"):
        if f.is_file() and f.suffix != ".png":
            t = f.read_text(errors="replace")
            if tok in t:
                f.write_text(t.replace(tok, "[REDACTED-TOKEN]")); leaked.append(str(f.relative_to(out)))
    if leaked:
        manifest.update(excluded=True, exclusion_reason=f"token appeared in {leaked} (redacted)")
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    print(json.dumps({k: manifest[k] for k in ("run_id", "agent_exit", "checks", "screens", "model_reported")}))
    print(f"B-rule pass rate {state['scores']['b_pass_rate']:.2f}  {state['scores']['per_rule']}")
    print(f"equivalent cost ${state['cost']['total_cost_usd']}, {state['cost']['num_turns']} turns, {state['agent_seconds']:.0f}s")


if __name__ == "__main__":
    main()
