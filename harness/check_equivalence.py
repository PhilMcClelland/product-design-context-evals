#!/usr/bin/env python3
"""Equivalence proof for the staged pipeline (2026-12-18): for recorded runs, the new pipeline's dry run, given the
inputs as they were at the run's commit, places the same workspace (every file's sha256, as placed.json recorded) and
builds the same agent prompt (prompt.md) as the old path did.

Usage: python3 -I harness/check_equivalence.py <batch-dir> [--all]
  default: one run per system (the first, by a hash of its name, whose condition hasn't been picked yet, so the three
  cover different context paths); --all: every non-excluded run. Prints opaque ids only (never run names).

How: `git archive <run's harness_sha>` of specs/, systems/, harness/, conditions/ into a temp dir, overlay the new
pipeline code (prepare.py, conditions.py, pipeline.py, runlib.py, stages/, checks/, conditions/*.json), run
`pipeline.py dry-run` (assemble only: no install, no git, no agent) and compare. Light: no node_modules, no build.
"""
import hashlib, json, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OVERLAY = ["harness/prepare.py", "harness/conditions.py", "harness/pipeline.py", "harness/runlib.py", "harness/stages", "harness/checks"]


def opaque(name: str) -> str:
    return "e-" + hashlib.sha256(("equivalence:" + name).encode()).hexdigest()[:8]


def tree_at(sha: str, dest: Path):
    dest.mkdir(parents=True)
    arc = subprocess.run(["git", "archive", sha, "specs", "systems", "harness", "conditions"], cwd=ROOT, capture_output=True, check=True).stdout
    subprocess.run(["tar", "-x", "-C", str(dest)], input=arc, check=True)
    for rel in OVERLAY:
        src, dst = ROOT / rel, dest / rel
        if src.is_dir():
            shutil.rmtree(dst, ignore_errors=True)
            shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__"))
        else:
            shutil.copy(src, dst)
    for f in (ROOT / "conditions").glob("*.json"):
        shutil.copy(f, dest / "conditions" / f.name)


def pick(runs: list[tuple[Path, dict]], everything: bool):
    if everything:
        return runs
    chosen, conds = {}, set()
    for d, m in sorted(runs, key=lambda r: opaque(r[0].name)):
        if m["system"] not in chosen and m["condition"] not in conds and m["system"] != "none":
            chosen[m["system"]] = (d, m); conds.add(m["condition"])
    return list(chosen.values())


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    batch = Path(sys.argv[1])
    runs = [(d, json.loads((d / "manifest.json").read_text())) for d in sorted(batch.iterdir()) if (d / "manifest.json").exists()]
    runs = [(d, m) for d, m in runs if not m.get("excluded") and not m.get("repo_dirty")]
    todo = pick(runs, "--all" in sys.argv)
    tmp = Path(tempfile.mkdtemp(prefix="dme-eqv-"))
    trees, results = {}, []
    try:
        for d, m in todo:
            sha = m["harness_sha"]
            if sha not in trees:
                trees[sha] = tmp / f"tree-{len(trees)}"
                tree_at(sha, trees[sha])
            ws = tmp / f"ws-{opaque(d.name)}"
            p = subprocess.run([sys.executable, "-I", str(trees[sha] / "harness" / "pipeline.py"), "dry-run", m["spec"], m["system"], m["condition"], str(ws)],
                               capture_output=True, text=True)
            if p.returncode:
                results.append((opaque(d.name), m["system"], False, f"dry run failed: {p.stderr.strip()[-300:]}"))
                continue
            new = json.loads(p.stdout)
            old_files = json.loads((d / "placed.json").read_text())["files"]
            old_prompt = hashlib.sha256((d / "prompt.md").read_bytes()).hexdigest()
            diffs = sorted(k for k in set(new["files"]) | set(old_files) if new["files"].get(k) != old_files.get(k))
            same_prompt = new["prompt_sha256"] == old_prompt
            ok = not diffs and same_prompt
            results.append((opaque(d.name), m["system"], ok, f"{len(new['files'])} files identical, prompt identical" if ok else
                            f"{len(diffs)} files differ {diffs[:5]}; prompt {'same' if same_prompt else 'differs'}"))
            shutil.rmtree(ws, ignore_errors=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    for oid, system, ok, note in results:
        print(f"{'OK  ' if ok else 'DIFF'} {oid} ({system}): {note}")
    n_ok = sum(r[2] for r in results)
    print(f"{n_ok}/{len(results)} runs reproduced exactly, from {len(trees)} recorded commit(s)")
    sys.exit(0 if results and n_ok == len(results) else 1)


if __name__ == "__main__":
    main()
