"""The builder: a fresh agent in its container, prompted with the brief alone (params: budget_usd per agent turn)."""
import datetime
from pathlib import Path

import agent_env
import runlib

INPUTS = ("repo", "home", "prompt", "model", "system", "out")
OUTPUTS = ("init", "result", "agent_exit", "agent_seconds", "session", "cost_turns")


def run(state: dict, params: dict, d: Path) -> dict:
    out = state["out"]
    t0 = datetime.datetime.now(datetime.timezone.utc)
    code = agent_env.run_agent(agent_env.claude_args(state["model"], state["system"], params["budget_usd"]),
                               state["repo"], state["home"], state["prompt"], out / "transcript.jsonl")
    seconds = (datetime.datetime.now(datetime.timezone.utc) - t0).total_seconds()
    init, result = runlib.parse_stream(out / "transcript.jsonl")
    return {"init": init, "result": result, "agent_exit": code, "agent_seconds": seconds,
            "session": runlib.session_id(out / "transcript.jsonl"),
            "cost_turns": [{"turn": "build", **runlib.turn_cost(result, seconds)}]}
