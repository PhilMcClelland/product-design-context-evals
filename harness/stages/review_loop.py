"""C3/C4's verification loop (harness/verify_loop.py), a declared treatment stage. Each pass: a fresh reviewer on the
latest snapshot; if it reports BLOCKING findings the builder's session is resumed with them, then re-measured.
params: reviewer_gets_design_docs (C4 true, C3 false), max_passes, budget_usd for the fix turns."""
import datetime, json
from pathlib import Path

import agent_env
import runlib
import verify_loop

INPUTS = ("repo", "home", "work", "out", "spec", "model", "system", "base", "measures", "session", "cost_turns")
OUTPUTS = ("measures", "passes", "session", "cost_turns")


def run(state: dict, params: dict, d: Path) -> dict:
    out, repo, work, spec, model = state["out"], state["repo"], state["work"], state["spec"], state["model"]
    measures, cost_turns, current_session = list(state["measures"]), list(state["cost_turns"]), state["session"]
    passes, seen = [], set()
    for k in range(1, params["max_passes"] + 1):
        pd = out / "review" / f"pass-{k}"
        pd.mkdir(parents=True)
        tr = datetime.datetime.now(datetime.timezone.utc)
        rv = verify_loop.run_review(pd, work / "review" / f"pass-{k}", spec, params["reviewer_gets_design_docs"], repo, measures[-1], model)
        _, rres = runlib.parse_stream(pd / "reviewer.jsonl")
        cost_turns.append({"turn": f"review-{k}", **runlib.turn_cost(rres, (datetime.datetime.now(datetime.timezone.utc) - tr).total_seconds())})
        rec = {"pass": k, **rv}
        if "adversary" in rv and (pd / "adversary.jsonl").exists():
            # measurement overhead: recorded here, never added to the build's cost (H7 compares what the arm costs)
            _, ares = runlib.parse_stream(pd / "adversary.jsonl")
            rec["adversary"]["cost_usd"] = (ares or {}).get("total_cost_usd")
            rec["adversary"]["tokens"] = runlib.tokens(ares or {})
            rec["adversary"]["num_turns"] = (ares or {}).get("num_turns")
        key = tuple(sorted(rv["blocking_lines"]))
        if rv["blocking"] == 0:
            rec["stop"] = "no blocking findings"; passes.append(rec); break
        if rv["blocking"] < 0:
            rec["stop"] = "reviewer gave no verdict line"; passes.append(rec); break
        if key and key in seen:
            rec["stop"] = "same findings repeated"; passes.append(rec); break
        seen.add(key)
        t1 = datetime.datetime.now(datetime.timezone.utc)
        fcode = agent_env.run_agent(agent_env.claude_args(model, state["system"], params["budget_usd"], resume=current_session),
                                    repo, state["home"], verify_loop.fix_prompt((pd / "review.md").read_text()), pd / "fix.jsonl", fresh=False)
        _, fres = runlib.parse_stream(pd / "fix.jsonl")
        current_session = fres.get("session_id") or current_session
        cost_turns.append({"turn": f"fix-{k}", **runlib.turn_cost(fres, (datetime.datetime.now(datetime.timezone.utc) - t1).total_seconds())})
        rec["fix_exit"] = fcode
        measures.append(runlib.measure(repo, out / f"pass-{k}", spec, state["base"]))
        if k == params["max_passes"]:
            rec["stop"] = "pass limit"
        passes.append(rec)
    (out / "review" / "passes.json").write_text(json.dumps(passes, indent=1) + "\n")
    return {"measures": measures, "passes": passes, "session": current_session, "cost_turns": cost_turns}
