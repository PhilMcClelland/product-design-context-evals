#!/usr/bin/env python3
"""Both exploratory measures of docs/prereg.md Amendment 2026-12-23 item 3, per build of a finished batch.

Usage: python3 -I harness/measure_batch.py runs/<batch> <screens folder> <out_dir> [--jobs 1|2] [--shard k/n] [--detail] [--shots] [--resume]
       python3 -I harness/measure_batch.py --summary <out_dir>
  <screens folder>  the capture the raters see (screens-v1.4b for inv-batch-v3, screens-tri1 for tri-batch, screens for a shakedown)
Per build writes <out_dir>/<id>.json, where <id> is the batch's shown id: the opaque blind_id (harness/run_batch.py) when the
batch has a batch-key.json (only its existence is checked; it is never opened), else the run name. Never writes under runs/.
  (a) contrast: analysis/contrast_failures.py on the stored <screens folder>/screens.json (no axe re-run).
  (b) dialogs:  harness/measure_inline_dialogs.mjs on the build's workspace (<workdir>/w/<workspace_id>/repo, refused if its
      diff no longer matches the manifest's diff_sha256), for the states that capture reached with the spec's own STATES
      (states marked "captured_by": "by-eye path" are skipped: the measure has no navigation of its own).
--detail and --shots (shakedowns only: class names and labels can name a system) keep per-candidate detail and boxed screenshots.
--summary prints distributions over the builds in <out_dir>: never by arm, system or run (the files don't hold them).
"""
import json, os, signal, subprocess, sys, tempfile
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(ROOT / "analysis"))
import memguard  # noqa: E402
from contrast_failures import contrast  # noqa: E402
from recapture import shown, workspace_digest  # noqa: E402


def dialogs_summary(meas: dict) -> dict:
    """Registered candidates (role, class) are counted apart from 'panel' (closable asides, outside the definition)."""
    sts = meas.get("states", {})
    reached = [v for v in sts.values() if v.get("reached")]
    dlg = lambda v: [c for c in v["candidates"] if c["kind"] != "panel"]
    pan = lambda v: [c for c in v["candidates"] if c["kind"] == "panel"]
    cands = [c for v in reached for c in dlg(v)]
    pans = [c for v in reached for c in pan(v)]
    return {"states_probed": len(sts), "states_reached": len(reached), "candidates": len(cands),
            "inline": sum(c["placement"] == "inline" for c in cands), "overlay": sum(c["placement"] == "overlay" for c in cands),
            "states_with_inline": sum(any(c["placement"] == "inline" for c in dlg(v)) for v in reached),
            "states_with_candidate": sum(bool(dlg(v)) for v in reached),
            "inline_by_kind": dict(Counter(c["kind"] for c in cands if c["placement"] == "inline")),
            "overlay_by_reason": dict(Counter(c["reason"] for c in cands if c["placement"] == "overlay")),
            "panels": len(pans), "panels_inline": sum(c["placement"] == "inline" for c in pans),
            "states_with_inline_panel": sum(any(c["placement"] == "inline" for c in pan(v)) for v in reached)}


def measure(batch: Path, run: Path, folder: str, out: Path, detail: bool, shots: bool) -> str:
    sid = shown(batch, run)
    dest = out / f"{sid}.json"
    m = json.loads((run / "manifest.json").read_text())
    sj = run / folder / "screens.json"
    if not sj.exists():
        return f"{sid}: no {folder}/screens.json"
    screens = json.loads(sj.read_text())
    rec = {"id": sid, "spec": m["spec"], "excluded": bool(m.get("excluded")), "screens_folder": folder, "contrast": contrast(screens)}
    states = [k for k, v in screens["states"].items() if v.get("reached") and v.get("captured_by") != "by-eye path"]
    rec["states_by_eye_skipped"] = sum(1 for v in screens["states"].values() if v.get("captured_by") == "by-eye path")
    ws = Path.home() / "<workdir>" / "w" / m["workspace_id"] / "repo"
    if not (ws / "dist").is_dir():
        rec["dialogs"] = {"error": "no workspace dist"}
    elif m.get("diff_sha256") and workspace_digest(ws) != m["diff_sha256"]:
        rec["dialogs"] = {"error": "workspace diff no longer matches diff_sha256"}
    elif not states:
        rec["dialogs"] = dialogs_summary({"states": {}})
    else:
        with tempfile.TemporaryDirectory(prefix="dme-meas-") as td:
            tmp = Path(td) / "m.json"
            cmd = ["node", str(HERE / "measure_inline_dialogs.mjs"), str(ws), str(tmp), m["spec"], "--states", ",".join(states)]
            cmd += ["--detail"] if detail else []
            cmd += ["--shots", str(out / "shots" / sid)] if shots else []
            p = subprocess.Popen(cmd, cwd=HERE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, start_new_session=True)
            try:
                err = p.communicate(timeout=1500)[1][-300:]
            except subprocess.TimeoutExpired:  # take its vite server and browser down with it (own process group)
                os.killpg(p.pid, signal.SIGKILL)
                p.communicate()
                err = "timed out"
            if tmp.exists():
                meas = json.loads(tmp.read_text())
                rec["dialogs"] = dialogs_summary(meas)
                rec["states"] = meas["states"]
            else:
                rec["dialogs"] = {"error": f"measure failed: {err}"}
    dest.write_text(json.dumps(rec, indent=1) + "\n")
    d = rec["dialogs"]
    return f"{sid}: contrast {rec['contrast']['screens_with_contrast']}/{rec['contrast']['screens_reached']}; " + (
        d["error"] if "error" in d else f"dialogs {d['candidates']} ({d['inline']} inline) over {d['states_reached']}/{d['states_probed']} states")


def hist(xs):
    return " ".join(f"{k}:{v}" for k, v in sorted(Counter(xs).items()))


def quantiles(xs):
    s = sorted(xs)
    if not s:
        return "n=0"
    q = lambda p: s[min(len(s) - 1, int(p * (len(s) - 1) + 0.5))]
    return f"n={len(s)} min {s[0]} q1 {q(.25)} median {q(.5)} q3 {q(.75)} max {s[-1]} mean {sum(s) / len(s):.2f}"


def summary(out: Path) -> str:
    recs = [json.loads(f.read_text()) for f in sorted(out.glob("*.json"))]
    inc = [r for r in recs if not r["excluded"]]
    c = [r["contrast"] for r in inc]
    d = [r["dialogs"] for r in inc if "error" not in r["dialogs"]]
    share = [x["screens_with_contrast"] / x["screens_reached"] for x in c if x["screens_reached"]]
    lines = [f"builds: {len(recs)} ({len(recs) - len(inc)} excluded, left out below)",
             "(a) contrast",
             f"  builds with >=1 screen failing color-contrast: {sum(x['screens_with_contrast'] > 0 for x in c)} of {len(c)}",
             f"  screens failing per build: {hist(x['screens_with_contrast'] for x in c)}",
             f"  screens failing per build: {quantiles([x['screens_with_contrast'] for x in c])}",
             f"  share of reached screens failing: {quantiles([round(s, 2) for s in share])}",
             f"  all screens: {sum(x['screens_with_contrast'] for x in c)} of {sum(x['screens_reached'] for x in c)} reached screens fail",
             f"  serious-node upper bound on failing screens, per build: {quantiles([x['serious_nodes_bound'] for x in c])}",
             "(b) dialogs placed inline (registered: role or class candidates)",
             f"  builds measured: {len(d)} (errors: {len(inc) - len(d)}); states probed {sum(x['states_probed'] for x in d)}, reached now {sum(x['states_reached'] for x in d)}"
             f"; by-eye-path screens not probed {sum(r['states_by_eye_skipped'] for r in inc)}",
             f"  builds with >=1 dialog candidate: {sum(x['candidates'] > 0 for x in d)}; with >=1 inline: {sum(x['inline'] > 0 for x in d)}",
             f"  inline candidates per build: {hist(x['inline'] for x in d)}",
             f"  states with an inline candidate per build: {hist(x['states_with_inline'] for x in d)}",
             f"  candidates per build: {hist(x['candidates'] for x in d)}",
             f"  totals: {sum(x['candidates'] for x in d)} candidates, {sum(x['inline'] for x in d)} inline, {sum(x['overlay'] for x in d)} overlay",
             f"  inline by kind: {dict(sum((Counter(x['inline_by_kind']) for x in d), Counter()))}",
             f"  overlay by reason: {dict(sum((Counter(x['overlay_by_reason']) for x in d), Counter()))}",
             "(b') closable side panels (<aside>/complementary with a Close/Hide/Dismiss/x button; outside the registered definition)",
             f"  builds with >=1 inline panel: {sum(x['panels_inline'] > 0 for x in d)}; inline panels per build: {hist(x['panels_inline'] for x in d)}",
             f"  states with an inline panel per build: {hist(x['states_with_inline_panel'] for x in d)}; panels overlaying: {sum(x['panels'] - x['panels_inline'] for x in d)}",
             f"  builds with an inline dialog or an inline panel: {sum(x['inline'] + x['panels_inline'] > 0 for x in d)}"]
    return "\n".join(lines)


def main():
    a = sys.argv[1:]
    if a[:1] == ["--summary"]:
        print(summary(Path(a[1])))
        return
    shard = (0, 1)
    if "--shard" in a:  # k/n: this process takes builds i with i % n == k (a second process can share a batch)
        shard = tuple(map(int, a[a.index("--shard") + 1].split("/")))
        a = a[:a.index("--shard")] + a[a.index("--shard") + 2:]
    flags = {x for x in a if x.startswith("--") and x != "--jobs"}
    jobs = 1
    if "--jobs" in a:
        jobs = memguard.check_jobs(int(a[a.index("--jobs") + 1]))
        if jobs > 2:
            raise SystemExit("at most 2 browsers on the shared VM")
        a = a[:a.index("--jobs")] + a[a.index("--jobs") + 2:]
    pos = [x for x in a if not x.startswith("--")]
    if len(pos) != 3:
        raise SystemExit(__doc__)
    batch, folder, out = Path(pos[0]).resolve(), pos[1], Path(pos[2]).expanduser().resolve()
    if "runs" in out.parts:
        raise SystemExit("refusing to write under runs/")
    out.mkdir(parents=True, exist_ok=True)
    blind = (batch / "batch-key.json").exists()
    if blind and ("--detail" in flags or "--shots" in flags):
        raise SystemExit("--detail/--shots are for non-blind batches only")
    runs = [p for i, p in enumerate(sorted(p for p in batch.iterdir() if (p / "manifest.json").exists())) if i % shard[1] == shard[0]]
    if "--resume" in flags:
        runs = [r for r in runs if not (out / f"{shown(batch, r)}.json").exists()]
    print(f"{len(runs)} builds to measure ({'blind ids' if blind else 'run names'})", flush=True)
    memguard.run_jobs(runs, lambda r: print(measure(batch, r, folder, out, "--detail" in flags, "--shots" in flags), flush=True), jobs)


if __name__ == "__main__":
    main()
