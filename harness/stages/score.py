"""Score the final snapshot: copy it to the run folder, run the hidden tests (from the repo; nothing is written into the
workspace), check integrity (measuring must never change what was measured), write scores.json and cost.json."""
import hashlib, json, re, shutil
from pathlib import Path

import runlib

ROOT = Path(__file__).resolve().parent.parent.parent
INPUTS = ("repo", "out", "spec", "base", "measures", "cost_turns", "agent_seconds")
OUTPUTS = ("final_checks", "screens", "diff_sha256", "integrity_ok", "scores", "cost")


def run(state: dict, params: dict, d: Path) -> dict:
    out, repo, spec, base = state["out"], state["repo"], state["spec"], state["base"]
    final = state["measures"][-1]
    for name in ("diff.patch", "checks", "screens"):
        src = final / name
        if src.is_dir():
            shutil.copytree(src, out / name)
        elif src.exists():
            shutil.copy(src, out / name)
    checks = json.loads((final / "checks.json").read_text())
    screens = json.loads((final / "screens" / "screens.json").read_text()) if (final / "screens" / "screens.json").exists() else {}
    digest = hashlib.sha256((out / "diff.patch").read_bytes()).hexdigest()

    # Score the final state with the hidden tests (run from the repo; nothing is written into the workspace).
    protocol = re.search(r"Test protocol (v[\d.]+(?:-rc\d+)?)", (ROOT / "specs" / spec / "hidden" / "acceptance.md").read_text())
    tests = {}
    if checks.get("build") == 0:
        rc, text = runlib.sh(["node", str(ROOT / "harness" / "run_tests.mjs"), str(repo), spec, str(out / "tests.json"), str(final / "checks.json")],
                             ROOT / "harness", timeout=1800)
        (out / "checks" / "tests.txt").write_text(text)
        if (out / "tests.json").exists():
            tests = json.loads((out / "tests.json").read_text())
    else:
        tests = {"B7": {"outcome": "fail", "evidence": f"build failed {checks}"}}
    # Measuring must never change what was measured: re-take the diff after testing and compare (score-sheet rule 9).
    runlib.sh(["git", "add", "-A"], repo)
    _, diff_after = runlib.sh(["git", "diff", "--cached", base], repo)
    integrity_ok = hashlib.sha256(diff_after.encode()).hexdigest() == digest
    b_rules = [r for r in tests if re.fullmatch(r"B[1-7]", r)]  # the seven brief rules; Bdate (invoicing) is reported, not in the rate
    scores = {
        "protocol": protocol.group(1) if protocol else None,
        "b_pass_rate": round(sum(tests[r]["outcome"] == "pass" for r in b_rules) / 7, 4) if tests else 0.0,
        "per_rule": {r: v["outcome"] for r, v in tests.items() if not r.startswith("_")},
        "handles": [r for r, v in tests.items() if not r.startswith("_") and v["outcome"] == "handle"],
        "tests_commit": (tests.get("_protocol") or {}).get("tests_commit"),
    }
    (out / "scores.json").write_text(json.dumps(scores, indent=1) + "\n")

    cost_turns = state["cost_turns"]
    cost = {"label": "equivalent API cost (subscription; not spend)", "turns": cost_turns,
            "total_cost_usd": round(sum(t.get("total_cost_usd") or 0 for t in cost_turns), 6),
            "num_turns": sum(t.get("num_turns") or 0 for t in cost_turns), "agent_seconds": state["agent_seconds"]}
    (out / "cost.json").write_text(json.dumps(cost, indent=1) + "\n")
    return {"final_checks": checks, "screens": screens, "diff_sha256": digest, "integrity_ok": integrity_ok,
            "scores": scores, "cost": cost}
