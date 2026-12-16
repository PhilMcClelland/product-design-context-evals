#!/usr/bin/env python3
"""Re-capture a batch's judged screenshots with the current STATES code, into a NEW folder (originals are kept).

Usage: python3 -I harness/recapture.py runs/<batch> <label> [--tests <tests_label>] [--resume]
  writes runs/<batch>/<run>/screens-<label>/ (PNGs + screens.json) and screens-<label>/consistency.json
  --tests   which tests-<tests_label>.json to check the screens against (default: the same label). Run rescore first.
Why: the pilot's screenshots were taken at build time by the v1.1 STATES code, which missed states the later tests
reach (docs/notebook/2026-12-14-judge-review.md). The judge must see what the tests saw.

consistency.json (judge.py refuses a run unless screens_consistent_with_tests is true):
  - a state the matching test passed but the screenshot didn't reach (02/B2, 03/B3, 04/B4, 05/B5) is a mismatch;
  - state 04's `asked` must equal B4's notes.asked (both latch "the press visibly asked something");
  - no tests file -> null (unknown), never true.
Safety (v1.3 gate crit, findings 7-8): a capture a judgment already rests on is never overwritten (use a new label);
the workspace's current diff must match the build's diff_sha256 (score-sheet rule 9), or the run is skipped.
"""
import hashlib, json, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATE_TEST = {"02-search-tea-towel": "B2", "03-counting-3-rows": "B3", "04-typo-after-save": "B4", "05-reorder-view": "B5"}


def workspace_digest(ws: Path) -> str:
    subprocess.run(["git", "add", "-A"], cwd=ws, capture_output=True, check=True)  # the same snapshot run_build takes
    diff = subprocess.run(["git", "diff", "--cached", "HEAD"], cwd=ws, capture_output=True, text=True, check=True).stdout
    return hashlib.sha256(diff.encode()).hexdigest()


def judged_on(run: Path, folder: str) -> list[str]:
    hits = []
    for f in (run / "judge").glob("*.json") if (run / "judge").exists() else []:
        try:
            if json.loads(f.read_text()).get("screens_folder") == folder:
                hits.append(f.name)
        except (json.JSONDecodeError, AttributeError):
            pass
    return hits


def main():
    batch, label = Path(sys.argv[1]).resolve(), sys.argv[2]
    tests_label = sys.argv[sys.argv.index("--tests") + 1] if "--tests" in sys.argv else label
    folder = f"screens-{label}"
    for run in sorted(p for p in batch.iterdir() if (p / "manifest.json").exists()):
        out = run / folder
        if "--resume" in sys.argv and (out / "screens.json").exists():
            continue
        if out.exists():
            used = judged_on(run, folder)
            if used:
                print(f"{run.name}: REFUSED: {folder} is what {used} judged; capture under a new label", flush=True)
                continue
            shutil.rmtree(out)  # our own derived folder for this label only, not yet judged; screens/ is never touched
        m = json.loads((run / "manifest.json").read_text())
        ws = Path.home() / "<workdir>" / "w" / m["workspace_id"] / "repo"
        if m.get("diff_sha256") and workspace_digest(ws) != m["diff_sha256"]:
            print(f"{run.name}: SKIPPED: workspace diff no longer matches the build's diff_sha256", flush=True)
            continue
        try:
            p = subprocess.run(["node", str(ROOT / "harness" / "screenshot.mjs"), str(ws), str(out), m["spec"]],
                               cwd=ROOT / "harness", capture_output=True, text=True, timeout=900)
            err = (p.stderr or p.stdout)[-300:]
        except subprocess.TimeoutExpired:
            err = "timed out after 900 s"
        if not (out / "screens.json").exists():
            print(f"{run.name}: ERROR no screens.json ({err})", flush=True)
            continue
        states = json.loads((out / "screens.json").read_text())["states"]
        tf = run / f"tests-{tests_label}.json"
        if not tf.exists():
            print(f"{run.name}: WARNING no {tf.name}; consistency unknown (run rescore first)", flush=True)
            consistent, mismatch = None, []
        else:
            tests = json.loads(tf.read_text())
            mismatch = [f"{sid} not reached but {rule} passed" for sid, rule in STATE_TEST.items()
                        if not states.get(sid, {}).get("reached") and (tests.get(rule) or {}).get("outcome") == "pass"]
            b4_asked = ((tests.get("B4") or {}).get("notes") or {}).get("asked")
            s4 = states.get("04-typo-after-save", {})
            if s4.get("reached") and b4_asked is not None and s4.get("asked") is not None and bool(s4["asked"]) != bool(b4_asked):
                mismatch.append(f"04 asked={s4['asked']} but B4 asked={b4_asked}")
            consistent = not mismatch
        (out / "consistency.json").write_text(json.dumps({"tests": tf.name if tf.exists() else None,
                                                          "screens_consistent_with_tests": consistent,
                                                          "mismatches": mismatch}, indent=1) + "\n")
        unreached = [k for k, v in states.items() if not v["reached"]]
        print(f"{run.name}: unreached {unreached or 'none'}{' MISMATCH ' + str(mismatch) if mismatch else ''}", flush=True)


if __name__ == "__main__":
    main()
