"""Snapshot the build as it stands after the build and its gates: pass-0/ (diff against the base commit, typecheck,
lint, build, the AI-tells scan, screenshots). Measures; never patches."""
from pathlib import Path

import runlib

INPUTS = ("repo", "out", "spec", "base")
OUTPUTS = ("measures",)


def run(state: dict, params: dict, d: Path) -> dict:
    return {"measures": [runlib.measure(state["repo"], state["out"] / "pass-0", state["spec"], state["base"])]}
