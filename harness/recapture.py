#!/usr/bin/env python3
"""Re-capture a batch's judged screenshots with the current STATES code, into a NEW folder (originals are kept).

Usage: python3 -I harness/recapture.py runs/<batch> <label> [--tests <tests_label>] [--resume] [--check-only] [--shard k/n]
  --shard k/n: this process takes runs i with i % n == k (up to 4 at once on the shared VM; harness/memguard.py)
  writes runs/<batch>/<run>/screens-<label>/ (PNGs + screens.json) and screens-<label>/consistency.json
  --tests   which tests-<tests_label>.json to check the screens against (default: the same label). Run rescore first.
  --check-only  capture nothing; rewrite each consistency.json from the screens already in screens-<label>/
  --tests-file <name>  check against this file in the run directory instead (e.g. tests.json, the build-time score)
  --paths <dir>  after capturing a run in --only, follow <dir>/<shown id>.json with harness/pathcap.mjs for the states the
                 capture didn't reach (a recorded by-eye click path); each is marked "captured_by": "by-eye path"
  --from screens  (with --only) copies the build-time `screens/` capture rather than a screens-<label> one
  --keep-unless-overlay  (with --from <label>) capture every run, then keep the new image of a state only where the
                 overlay rule applied to it ("capture": "viewport (overlay open)", harness/overlay_capture.mjs) and the
                 source reached it too; every other state's image and entry are copied unchanged from the source
                 folder, as is its resolved.json, so the new label differs from the source only in its overlay shots
  --fresh-shots  (with --keep-unless-overlay) also keep the new image of every state both reached, so the settle part of
                 capture h2 (mouse parked, transitions finished) reaches every shot; reach still comes from the source
  --only <file>  capture only the runs named in this JSON file (a list of shown ids, or of objects with an "id"), so a
                 blind batch is driven from a worklist of opaque ids; with --from <label>, every other run gets a copy of
                 its screens-<label> (if it has none yet) and only has its consistency.json recomputed, so the new label
                 is one complete set
Why: the pilot's screenshots were taken at build time by the v1.1 STATES code, which missed states the later tests
reach (docs/notebook/2026-12-14-judge-review.md). The judge must see what the tests saw.

consistency.json (judge.py refuses a run unless screens_consistent_with_tests is true):
  - a state the matching test passed but the screenshot didn't reach (02/B2, 03/B3, 04/B4, 05/B5) is a mismatch;
  - state 04's `asked` must equal B4's notes.asked (both latch "the press visibly asked something");
  - no tests file -> null (unknown), never true.
Per spec (screen capture v1.2, 2026-12-17): invoicing's states map to B1 (01-04), B2 (05-06), B4 (08) and B5 (09-10);
its 03 `asked` is checked against B1's notes.send.asked only when 03 was reached by B1's own path. A batch with a
batch-key.json (a rated, blind batch) is logged by opaque id, never by run name.
Safety (v1.3 gate crit, findings 7-8): a capture a judgment already rests on is never overwritten (use a new label);
the workspace's current diff must match the build's diff_sha256 (score-sheet rule 9), or the run is skipped.
"""
import hashlib, json, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OVERLAY = "viewport (overlay open)"  # overlay_capture.mjs OVERLAY_CAPTURE
STATE_TEST = {"02-search-tea-towel": "B2", "03-counting-3-rows": "B3", "04-typo-after-save": "B4", "05-reorder-view": "B5"}
SPEC_STATE_TEST = {"invoicing": {"01-compose-empty": "B1", "02-compose-filled": "B1", "03-before-send": "B1", "04-after-send": "B1",
                                 "05-payment-before": "B2", "06-payment-after": "B2", "08-chase-view": "B4",
                                 "09-viewer-lookup-number": "B5", "10-viewer-lookup-client": "B5"},
                   # triage: the same state->rule map as export_rating_set.STATE_RULE (the rules whose own helpers reach them)
                   "triage": {"01-triage-pile": "B1", "02-triage-deciding": "B1", "03-triage-after": "B1",
                              "04-duplicate-before": "B2", "05-mine": "B3", "06-issue-detail": "D5", "07-wont-do-before": "B4",
                              "08-monday-review": "D2", "09-support-search": "B5", "10-support-reopen": "D7"}}


def shown(batch: Path, run: Path) -> str:  # same opaque id as run_batch.py's blind log
    return "b-" + hashlib.sha256(run.name.encode()).hexdigest()[:8] if (batch / "batch-key.json").exists() else run.name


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


def keep_unless_overlay(src: Path, out: Path, fresh_shots: bool = False) -> str:
    """Merge a fresh capture in `out` with the source folder: a state keeps its new image only when the overlay rule
    applied to it and the source reached it too; otherwise the source's image and entry come back unchanged. With
    fresh_shots, every state both reached keeps its new image (the settle part of capture h2 changes every shot); the
    source still decides which states are reached. Returns counts only."""
    old = json.loads((src / "screens.json").read_text())
    new = json.loads((out / "screens.json").read_text())
    merged, n = {}, {"overlay": 0, "fresh": 0, "kept": 0, "kept_new_missed": 0, "kept_new_extra": 0}
    for sid in sorted(set(old["states"]) | set(new["states"])):
        o, w = old["states"].get(sid), new["states"].get(sid, {})
        if o and o.get("reached") and w.get("reached") and w.get("capture") == OVERLAY:
            merged[sid] = w
            n["overlay"] += 1
            continue
        if fresh_shots and o and o.get("reached") and w.get("reached"):
            merged[sid] = w
            n["fresh"] += 1
            continue
        if o and o.get("reached") and not w.get("reached"):
            n["kept_new_missed"] += 1  # the fresh capture missed a state the source has: the source's shot stays
        elif w.get("reached") and not (o and o.get("reached")):
            n["kept_new_extra"] += 1   # the fresh capture reached one the source didn't: the source's verdict stays
        else:
            n["kept"] += 1
        png = out / f"{sid}.png"
        if (src / f"{sid}.png").exists():
            shutil.copyfile(src / f"{sid}.png", png)
        else:
            png.unlink(missing_ok=True)
        if o is not None:
            merged[sid] = o
    for extra in ("resolved.json",):
        if (src / extra).exists():
            shutil.copyfile(src / extra, out / extra)
    new["states"] = merged
    new["capture"]["kept_unless_overlay_from"] = src.name
    (out / "screens.json").write_text(json.dumps(new, indent=1) + "\n")
    return ("overlay shots " + str(n["overlay"]) + (f", fresh full-page shots {n['fresh']}" if fresh_shots else "") +
            ", copied unchanged " + str(n["kept"]) +
            (f", copied (fresh capture missed) {n['kept_new_missed']}" if n["kept_new_missed"] else "") +
            (f", copied (fresh capture reached, source didn't) {n['kept_new_extra']}" if n["kept_new_extra"] else ""))


def main():
    batch, label = Path(sys.argv[1]).resolve(), sys.argv[2]
    tests_label = sys.argv[sys.argv.index("--tests") + 1] if "--tests" in sys.argv else label
    folder = f"screens-{label}"
    shard = tuple(map(int, sys.argv[sys.argv.index("--shard") + 1].split("/"))) if "--shard" in sys.argv else (0, 1)
    if not (0 <= shard[0] < shard[1] <= 4):
        sys.exit(f"--shard k/n needs 0 <= k < n <= 4, got {shard[0]}/{shard[1]}")
    only = None
    if "--only" in sys.argv:
        raw = json.loads(Path(sys.argv[sys.argv.index("--only") + 1]).read_text())
        only = {x["id"] if isinstance(x, dict) else x for x in raw}
    src = sys.argv[sys.argv.index("--from") + 1] if "--from" in sys.argv else None
    src_dir = None if src is None else ("screens" if src == "screens" else f"screens-{src}")  # `--from screens`: the build-time capture
    for i, run in enumerate(sorted(p for p in batch.iterdir() if (p / "manifest.json").exists())):
        if i % shard[1] != shard[0]:
            continue
        out = run / folder
        check_only = "--check-only" in sys.argv
        if only is not None and shown(batch, run) not in only:
            if not src:
                continue
            if not (out / "screens.json").exists():
                if not (run / src_dir / "screens.json").exists():
                    print(f"{shown(batch, run)}: ERROR no {src_dir} to copy", flush=True)
                    continue
                shutil.copytree(run / src_dir, out, dirs_exist_ok=True)
            check_only = True  # copied, not captured: only its consistency is recomputed
        if check_only:  # recompute consistency.json from the screens already captured
            if not (out / "screens.json").exists():
                continue
        elif "--resume" in sys.argv and (out / "screens.json").exists():
            continue
        if out.exists() and not check_only:
            used = judged_on(run, folder)
            if used:
                print(f"{shown(batch, run)}: REFUSED: {folder} is what {used} judged; capture under a new label", flush=True)
                continue
            shutil.rmtree(out)  # our own derived folder for this label only, not yet judged; screens/ is never touched
        m = json.loads((run / "manifest.json").read_text())
        ws = Path.home() / "<workdir>" / "w" / m["workspace_id"] / "repo"
        if check_only:
            pass
        elif m.get("diff_sha256") and workspace_digest(ws) != m["diff_sha256"]:
            print(f"{shown(batch, run)}: SKIPPED: workspace diff no longer matches the build's diff_sha256", flush=True)
            continue
        err = ""
        try:
            if not check_only:
                p = subprocess.run(["node", str(ROOT / "harness" / "screenshot.mjs"), str(ws), str(out), m["spec"]],
                                   cwd=ROOT / "harness", capture_output=True, text=True, timeout=900)
                err = (p.stderr or p.stdout)[-300:]
        except subprocess.TimeoutExpired:
            err = "timed out after 900 s"
        if not (out / "screens.json").exists():
            print(f"{shown(batch, run)}: ERROR no screens.json ({err})", flush=True)
            continue
        plan = Path(sys.argv[sys.argv.index("--paths") + 1]) / f"{shown(batch, run)}.json" if "--paths" in sys.argv else None
        if plan and plan.exists() and not check_only:
            got = json.loads((out / "screens.json").read_text())["states"]
            todo = {k: v for k, v in json.loads(plan.read_text()).items() if not got.get(k, {}).get("reached")}
            if todo:
                tmp = out / ".pathplan.json"; tmp.write_text(json.dumps(todo))
                p = subprocess.run(["node", str(ROOT / "harness" / "pathcap.mjs"), str(ws), str(out), str(tmp), m["spec"]],
                                   cwd=ROOT / "harness", capture_output=True, text=True, timeout=900)
                tmp.unlink(missing_ok=True)
                print(f"{shown(batch, run)}: by-eye paths: {p.stdout.strip().replace(chr(10), '; ')}", flush=True)
        if "--keep-unless-overlay" in sys.argv and not check_only:
            if not src_dir or not (run / src_dir / "screens.json").exists():
                print(f"{shown(batch, run)}: ERROR --keep-unless-overlay needs --from and a {src_dir}/screens.json", flush=True)
                continue
            print(f"{shown(batch, run)}: {keep_unless_overlay(run / src_dir, out, '--fresh-shots' in sys.argv)}", flush=True)
        states = json.loads((out / "screens.json").read_text())["states"]
        tf = run / (sys.argv[sys.argv.index("--tests-file") + 1] if "--tests-file" in sys.argv else f"tests-{tests_label}.json")
        if not tf.exists():
            print(f"{shown(batch, run)}: WARNING no {tf.name}; consistency unknown (run rescore first)", flush=True)
            consistent, mismatch = None, []
        else:
            tests = json.loads(tf.read_text())
            mismatch = [f"{sid} not reached but {rule} passed" for sid, rule in SPEC_STATE_TEST.get(m["spec"], STATE_TEST).items()
                        if not states.get(sid, {}).get("reached") and (tests.get(rule) or {}).get("outcome") == "pass"]
            if m["spec"] == "invoicing":
                # 03's `asked` means "the first press asked and didn't send" (v1.1's definition); B1's notes.send.asked
                # also latches a "sent" toast. So compare 03 with whether B1 needed a confirm step after its first
                # press. A native confirm is skipped: B1 accepts it within the first press, 03 declines it.
                send = (((tests.get("B1") or {}).get("notes") or {}).get("send") or {})
                s3 = states.get("03-before-send", {})
                if s3.get("reached") and str(s3.get("via", "")).startswith("rule B1") and send.get("how") and not s3.get("native"):
                    b1_confirmed = send["how"] != "first press"
                    if bool(s3.get("asked")) != b1_confirmed:
                        mismatch.append(f"03 asked={s3.get('asked')} but B1 {'confirmed' if b1_confirmed else 'sent at its first press'} ({send['how']})")
            elif m["spec"] != "triage":  # triage's states carry no `asked` latch to cross-check
                b4_asked = ((tests.get("B4") or {}).get("notes") or {}).get("asked")
                s4 = states.get("04-typo-after-save", {})
                if s4.get("reached") and b4_asked is not None and s4.get("asked") is not None and bool(s4["asked"]) != bool(b4_asked):
                    mismatch.append(f"04 asked={s4['asked']} but B4 asked={b4_asked}")
            consistent = not mismatch
        (out / "consistency.json").write_text(json.dumps({"tests": tf.name if tf.exists() else None,
                                                          "screens_consistent_with_tests": consistent,
                                                          "mismatches": mismatch}, indent=1) + "\n")
        unreached = [k for k, v in states.items() if not v["reached"]]
        print(f"{shown(batch, run)}: unreached {unreached or 'none'}{' MISMATCH ' + str(mismatch) if mismatch else ''}", flush=True)


if __name__ == "__main__":
    main()
