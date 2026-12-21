"""One check (harness/checks/<params.check>.py) in the mode the condition declares (check_modes):
  measure: run it and record; never touch the build.
  gate:    run it; on failure resume the builder's session once with the check's fixed message, then re-check and
           record before and after. The resume is the same mechanism C3/C4's fix turns use (claude --resume).
Either mode skips cleanly, and records why, where the check doesn't apply (checks.<name>.skip)."""
import datetime, json
from pathlib import Path

import agent_env
import runlib
import checks as checks_pkg

INPUTS = ("repo", "home", "spec", "model", "system", "condition", "session", "cost_turns")
OUTPUTS = ("checks", "session", "cost_turns")


def run(state: dict, params: dict, d: Path) -> dict:
    name = params["check"]
    mode = state["condition"]["check_modes"][name]
    chk = checks_pkg.get(name)
    repo, spec, session, cost_turns = state["repo"], state["spec"], state["session"], list(state["cost_turns"])
    rec = {"check": name, "mode": mode, "skipped": chk.skip(repo, spec), "before": None, "resumed": False, "after": None}
    if not rec["skipped"]:
        rec["before"] = chk.run(repo, spec)
        if mode == "gate" and not rec["before"]["pass"] and rec["before"].get("harness_error"):
            rec["resume_skipped"] = "the check itself failed (harness_error), not the build"
        elif mode == "gate" and not rec["before"]["pass"]:
            if session:
                msg = chk.resume_message(rec["before"], spec)
                (d / "prompt.md").write_text(msg + "\n")
                t0 = datetime.datetime.now(datetime.timezone.utc)
                rec["resume_exit"] = agent_env.run_agent(
                    agent_env.claude_args(state["model"], state["system"], params["budget_usd"], resume=session),
                    repo, state["home"], msg, d / "resume.jsonl", fresh=False)
                _, res = runlib.parse_stream(d / "resume.jsonl")
                session = res.get("session_id") or session
                cost_turns.append({"turn": f"gate-{name}", **runlib.turn_cost(res, (datetime.datetime.now(datetime.timezone.utc) - t0).total_seconds())})
                rec["resumed"] = True
                rec["after"] = chk.run(repo, spec)
            else:
                rec["resume_skipped"] = "no session to resume"
    final = rec["after"] or rec["before"] or {}
    rec["summary"] = ("skipped" if rec["skipped"] else "harness error" if final.get("harness_error") else
                      f"{'pass' if rec['before']['pass'] else 'fail'}" + (f" -> {'pass' if final['pass'] else 'fail'} after resume" if rec["resumed"] else ""))
    (d / "result.json").write_text(json.dumps(rec, indent=1) + "\n")
    if hasattr(chk, "MEASURES_FILE") and not rec["skipped"]:  # a check's measures, apart from its pass/fail, for analysis
        (d / chk.MEASURES_FILE).write_text(json.dumps({"check": name, "before": chk.measures(rec["before"]),
                                                       "after": chk.measures(rec["after"]) if rec["after"] else None}, indent=1) + "\n")
    return {"checks": {**state.get("checks", {}), name: rec}, "session": session, "cost_turns": cost_turns}
