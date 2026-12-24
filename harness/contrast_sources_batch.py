#!/usr/bin/env python3
"""Where colour-contrast failures come from, per build of a finished batch (exploratory; notebook
docs/notebook/2026-12-23-contrast-failure-sources.md).

Usage: python3 -I harness/contrast_sources_batch.py runs/<batch> <screens folder> <out_dir> [--jobs 1|2] [--shard k/n] [--detail] [--resume]
       python3 -I harness/contrast_sources_batch.py --variants <out_dir> <spec>/<variant> ...   (hand-written pages in harness/variants
         or harness/contrast_pages, --detail on)
       python3 -I harness/contrast_sources_batch.py --reclassify runs/<batch> <out_dir>   (from stored facts, no browser)
       python3 -I harness/contrast_sources_batch.py --summary <out_dir>
Only the screens that already failed axe `color-contrast` in <screens folder>/screens.json are re-run, with the spec's own
capture STATES (harness/contrast_sources.mjs; screens reached by a recorded by-eye path are skipped: no navigation of our
own). Each failing node's colours are attributed by analysis/contrast_sources.py from the build's workspace
(<workdir>/w/<workspace_id>/repo, refused if its diff no longer matches the manifest's diff_sha256).
Per build writes <out_dir>/<id>.json (classes per node) and <out_dir>/facts/<id>.json (the collected declarations), where <id>
is the opaque blind_id when the batch has a batch-key.json (only its existence is checked; it is never opened). From the
manifest only spec, system, workspace_id, diff_sha256 and excluded are read. Never writes under runs/.
--summary: shares per source class, over failing nodes and over builds, over all design systems and by system. Never by
condition (the files don't hold it). Builds with no design system are left out of every figure: that system is one
condition's arm, and an overall figure that held them would report them by subtraction.
"""
import json, os, shutil, signal, subprocess, sys, tempfile
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(ROOT / "analysis"))
import memguard  # noqa: E402
from contrast_sources import CLASSES, Context, classify_facts, files_from_git, files_from_scaffold, make_context  # noqa: E402
from recapture import shown, workspace_digest  # noqa: E402

RULE = "color-contrast"
MAIN = ("system", "agent", "mixed", "unknown")  # `default` (browser defaults on both sides) is reported apart


def failing_states(screens: dict) -> tuple[list, int]:
    st = screens.get("states", {})
    hit = [k for k, v in st.items() if v.get("reached") and RULE in ((v.get("axe") or {}).get("rules") or [])]
    eye = [k for k in hit if st[k].get("captured_by") == "by-eye path"]
    return [k for k in hit if k not in eye], len(eye)


def collect(ws: Path, spec: str, states: list | None, out: Path, detail: bool) -> str | None:
    cmd = ["node", str(HERE / "contrast_sources.mjs"), str(ws), str(out), spec]
    cmd += ["--states", ",".join(states)] if states else []
    cmd += ["--detail"] if detail else []
    p = subprocess.Popen(cmd, cwd=HERE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, start_new_session=True)
    try:
        err = p.communicate(timeout=1500)[1][-300:]
    except subprocess.TimeoutExpired:  # take its vite server and browser down with it (own process group)
        os.killpg(p.pid, signal.SIGKILL)
        p.communicate()
        err = "timed out"
    return None if out.exists() else (err or "no output")


def record(sid: str, spec: str, system: str, facts: dict, ctx: Context, extra: dict) -> dict:
    res = classify_facts(ctx, facts)
    reproduced = sum(1 for s in facts["states"].values() if s.get("nodes"))
    return {"id": sid, "spec": spec, "system": system, **extra, "states_rerun": len(facts["states"]),
            "states_reproduced": reproduced, "counts": res["counts"], "nodes": res["nodes"], "states": res["states"]}


def measure(batch: Path, run: Path, folder: str, out: Path, detail: bool) -> str:
    sid = shown(batch, run)
    m = json.loads((run / "manifest.json").read_text())
    spec, system, excluded = m["spec"], m["system"], bool(m.get("excluded"))
    sj = run / folder / "screens.json"
    if not sj.exists():
        return f"{sid}: no {folder}/screens.json"
    states, eye = failing_states(json.loads(sj.read_text()))
    base = {"excluded": excluded, "screens_folder": folder, "failing_screens_stored": len(states) + eye, "by_eye_skipped": eye}
    dest = out / f"{sid}.json"
    if not states:
        dest.write_text(json.dumps({"id": sid, "spec": spec, "system": system, **base, "states_rerun": 0, "states_reproduced": 0,
                                    "counts": {c: 0 for c in CLASSES}, "nodes": 0, "states": {}}, indent=1) + "\n")
        return f"{sid}: no failing screens"
    ws = Path.home() / "<workdir>" / "w" / m["workspace_id"] / "repo"
    if not (ws / "dist").is_dir():
        err = "no workspace dist"
    elif m.get("diff_sha256") and workspace_digest(ws) != m["diff_sha256"]:
        err = "workspace diff no longer matches diff_sha256"
    else:
        with tempfile.TemporaryDirectory(prefix="dme-csrc-") as td:
            tmp = Path(td) / "f.json"
            err = collect(ws, spec, states, tmp, detail)
            if not err:
                facts = json.loads(tmp.read_text())
                (out / "facts").mkdir(exist_ok=True)
                shutil.copy(tmp, out / "facts" / f"{sid}.json")
                ctx = make_context(system, ws, files_from_git(ws))
                rec = record(sid, spec, system, facts, ctx, base)
                dest.write_text(json.dumps(rec, indent=1) + "\n")
                return f"{sid}: {rec['nodes']} nodes over {rec['states_reproduced']}/{len(states)} screens " + json.dumps({k: v for k, v in rec["counts"].items() if v})
    dest.write_text(json.dumps({"id": sid, "spec": spec, "system": system, **base, "error": err}, indent=1) + "\n")
    return f"{sid}: {err}"


def reclassify(batch: Path, out: Path):
    """Re-attribute from the stored facts (after a classifier change), without re-running any browser."""
    for run in sorted(p for p in batch.iterdir() if (p / "manifest.json").exists()):
        sid = shown(batch, run)
        f, dest = out / "facts" / f"{sid}.json", out / f"{sid}.json"
        if not f.exists() or not dest.exists():
            continue
        old = json.loads(dest.read_text())
        m = json.loads((run / "manifest.json").read_text())
        ws = Path.home() / "<workdir>" / "w" / m["workspace_id"] / "repo"
        ctx = make_context(m["system"], ws, files_from_git(ws))
        keep = {k: old[k] for k in ("excluded", "screens_folder", "failing_screens_stored", "by_eye_skipped")}
        rec = record(sid, m["spec"], m["system"], json.loads(f.read_text()), ctx, keep)
        dest.write_text(json.dumps(rec, indent=1) + "\n")
        print(f"{sid}: " + json.dumps({k: v for k, v in rec["counts"].items() if v}), flush=True)


def build_page(spec: str, v: str, src: Path):
    """capture_catch_screens.build for a page outside harness/variants (harness/contrast_pages: planted validation pages)."""
    import capture_catch_screens
    if src.parent.parent.name == "variants":
        return capture_catch_screens.build(spec, v)
    tmp = ROOT / "harness" / "variants" / spec / v
    if tmp.exists():
        raise SystemExit(f"{v} exists in harness/variants too")
    shutil.copytree(src, tmp)  # build() reads harness/variants/<spec>/<v>; removed right after
    try:
        return capture_catch_screens.build(spec, v)
    finally:
        shutil.rmtree(tmp)


def variants(out: Path, pages: list):
    out.mkdir(parents=True, exist_ok=True)
    for page in pages:
        spec, v = page.split("/")
        src = ROOT / "harness" / "variants" / spec / v
        if not src.is_dir():
            src = ROOT / "harness" / "contrast_pages" / spec / v
        system = (src / "system.txt").read_text().strip() if (src / "system.txt").exists() else "none"
        ws = build_page(spec, v, src)
        if ws is None:
            continue
        try:
            f = out / "facts" / f"{spec}-{v}.json"
            f.parent.mkdir(parents=True, exist_ok=True)
            f.unlink(missing_ok=True)
            err = collect(ws, spec, None, f, True)
            if err:
                print(f"{page}: {err}", flush=True)
                continue
            facts = json.loads(f.read_text())
            ctx = make_context(system, ws, files_from_scaffold(ws, system))
            rec = record(f"{spec}-{v}", spec, system, facts, ctx, {"excluded": False})
            (out / f"{spec}-{v}.json").write_text(json.dumps(rec, indent=1) + "\n")
            print(f"{page} ({system}): {rec['nodes']} nodes " + json.dumps({k: n for k, n in rec["counts"].items() if n}), flush=True)
        finally:
            shutil.rmtree(ws)


def table(recs: list, label: str) -> list:
    nodes = Counter()
    builds = Counter()
    for r in recs:
        nodes.update(r["counts"])
        for c, n in r["counts"].items():
            builds[c] += n > 0
    total = sum(nodes.values())
    failing = sum(r["nodes"] > 0 for r in recs)
    pct = lambda a, b: f"{a} ({100 * a / b:.0f}%)" if b else f"{a}"
    lines = [f"{label}: {len(recs)} builds, {failing} with a reproduced failing node, {total} failing nodes"]
    for c in MAIN + ("default",):
        if c == "default" and not nodes[c]:
            continue
        lines.append(f"  {c:8s} nodes {pct(nodes[c], total):>12s}   builds with >=1: {pct(builds[c], failing):>10s} of failing builds")
    # mixed nodes whose system text colour fails on the page's own background too (the agent's background didn't cause it)
    allnodes = [n for r in recs for st in r["states"].values() for n in st["nodes"]]
    mx = [n for n in allnodes if n.get("class") == "mixed" and n.get("fg") == "system"]
    known = [n for n in mx if n.get("fg_fails_on_page") is not None]
    lines.append(f"  mixed with the system's text colour: {len(mx)}; of those, failing on the page background too: "
                 f"{sum(bool(n['fg_fails_on_page']) for n in known)} of {len(known)} checked")
    tr = [n for n in allnodes if n.get("transient")]
    lines.append(f"  caught mid-transition (axe's background differs from the resting one): {len(tr)} "
                 + json.dumps(dict(Counter(n["class"] for n in tr))))
    return lines


def summary(out: Path) -> str:
    recs = [json.loads(f.read_text()) for f in sorted(out.glob("*.json"))]
    inc = [r for r in recs if not r.get("excluded")]
    nosys = [r for r in inc if r["system"] == "none"]
    inc = [r for r in inc if r["system"] != "none"]
    ok = [r for r in inc if "error" not in r]
    stored = sum(r.get("failing_screens_stored", 0) for r in inc)
    rerun = sum(r["states_rerun"] for r in ok)
    repro = sum(r["states_reproduced"] for r in ok)
    lines = [f"builds: {len(recs)} ({len(recs) - len(inc) - len(nosys)} excluded, left out)",
             f"left out: {len(nosys)} builds with no design system (that system is one condition's arm, so even a subtraction"
             " from an overall figure would report it)",
             f"errors: {len(inc) - len(ok)} {dict(Counter(r['error'] for r in inc if 'error' in r))}",
             f"stored failing screens {stored}: by-eye path skipped {sum(r.get('by_eye_skipped', 0) for r in inc)}, re-run {rerun}, failing again {repro}",
             f"builds with a stored failing screen: {sum(r.get('failing_screens_stored', 0) > 0 for r in inc)}"]
    lines += table(ok, "all design systems")
    for system in sorted({r["system"] for r in ok}):
        lines += table([r for r in ok if r["system"] == system], system)
    return "\n".join(lines)


def main():
    a = sys.argv[1:]
    if a[:1] == ["--summary"]:
        print(summary(Path(a[1]).expanduser()))
        return
    if a[:1] == ["--reclassify"]:  # --reclassify runs/<batch> <out_dir>
        reclassify(Path(a[1]).resolve(), Path(a[2]).expanduser().resolve())
        return
    if a[:1] == ["--variants"]:
        variants(Path(a[1]).expanduser().resolve(), a[2:])
        return
    shard = (0, 1)
    if "--shard" in a:
        shard = tuple(map(int, a[a.index("--shard") + 1].split("/")))
        a = a[:a.index("--shard")] + a[a.index("--shard") + 2:]
    jobs = 1
    if "--jobs" in a:
        jobs = memguard.check_jobs(int(a[a.index("--jobs") + 1]))
        if jobs > 2:
            raise SystemExit("at most 2 browsers on the shared VM")
        a = a[:a.index("--jobs")] + a[a.index("--jobs") + 2:]
    flags = {x for x in a if x.startswith("--")}
    pos = [x for x in a if not x.startswith("--")]
    if len(pos) != 3:
        raise SystemExit(__doc__)
    batch, folder, out = Path(pos[0]).resolve(), pos[1], Path(pos[2]).expanduser().resolve()
    if "runs" in out.parts:
        raise SystemExit("refusing to write under runs/")
    out.mkdir(parents=True, exist_ok=True)
    blind = (batch / "batch-key.json").exists()
    if blind and "--detail" in flags:
        raise SystemExit("--detail is for non-blind batches only")
    runs = [p for i, p in enumerate(sorted(p for p in batch.iterdir() if (p / "manifest.json").exists())) if i % shard[1] == shard[0]]
    if "--resume" in flags:
        runs = [r for r in runs if not (out / f"{shown(batch, r)}.json").exists()]
    print(f"{len(runs)} builds ({'blind ids' if blind else 'run names'})", flush=True)
    memguard.run_jobs(runs, lambda r: print(measure(batch, r, folder, out, "--detail" in flags), flush=True), jobs)


if __name__ == "__main__":
    main()
