#!/usr/bin/env python3
"""Agentnav on a blind batch (prereg amendment 2026-12-23b), frozen config only.

Usage: python3 -I harness/agentnav/blind.py <runs/batch dir> [<runs/batch dir> ...] [--workers 4] [--reps 3]

Blind rules: reads only each run's manifest.json, and from it only run_id (to make the opaque id, run_batch.blind_id)
and workspace_id (to find the repo to build). Never reads batch-key.json. Workspace ids and run names stay in memory:
plans, paths, results and logs are keyed by opaque id. Each workspace is built with `vite build --outDir` into
<workdir>/agentnav-blind/_work/builds (its own dist/ is never touched).

Resumable: an attempt with a result.json is skipped. An attempt with a non-zero exit or no RESULT line is re-run by
nav.attempt_scored (up to max_tries) and never scored; one still failing after that is logged INFRA and left without a
result.json, so the next launch tries it again. Waits while `free -m` available is under the floor.
"""
import json, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent))
import nav  # noqa: E402
from run_batch import blind_id  # noqa: E402

OUT = Path.home() / "<workdir>" / "agentnav-blind"
FLOOR_MB = 6000
SPEC_OF = {"inv": "invoicing", "tri": "triage"}  # from the batch dir name, never from a manifest


def spec_of(batch):
    return next(v for k, v in SPEC_OF.items() if f"-{k}-" in batch)


def builds(batch_dir):
    """[(opaque id, repo)] for every run in the batch, sorted by opaque id."""
    out = []
    for m in sorted(Path(batch_dir).glob("*/manifest.json")):
        j = json.loads(m.read_text())
        out.append((blind_id(j["run_id"]), Path.home() / "<workdir>" / "w" / j["workspace_id"] / "repo"))
    return sorted(out)


def avail_mb():
    return int(subprocess.run(["free", "-m"], capture_output=True, text=True).stdout.splitlines()[1].split()[6])


def main():
    args = sys.argv[1:]
    workers = int(args[args.index("--workers") + 1]) if "--workers" in args else 4
    reps = int(args[args.index("--reps") + 1]) if "--reps" in args else 3
    batch_dirs = [a for i, a in enumerate(args) if not a.startswith("--") and (i == 0 or not args[i - 1].startswith("--"))]
    assert workers <= 4, "at most 4 browsers on the shared VM"
    f = nav.frozen()  # refuses on a hash mismatch
    nav.SCRATCH = OUT / "_work"
    for d in ("builds", "out", "dead", "tmp"):
        (nav.SCRATCH / d).mkdir(parents=True, exist_ok=True)
    plan = []
    for bd in batch_dirs:
        batch = Path(bd).name
        spec = spec_of(batch)
        bl = builds(bd)
        assert len({b for b, _ in bl}) == len(bl), "opaque id collision"
        for bid, repo in bl:
            nav.BLIND_REPOS[bid] = repo
            for job in f["adopted_jobs"][spec]:
                for rep in range(1, reps + 1):
                    plan.append((batch, spec, bid, job, rep))
        (OUT / batch).mkdir(parents=True, exist_ok=True)
        (OUT / batch / "_plan.json").write_text(json.dumps([[s, b, j, r] for (bt, s, b, j, r) in plan if bt == batch]))
    log = open(OUT / "run.log", "a", buffering=1)
    log.write(f"{time.strftime('%F %T')} START {len(plan)} attempts, {workers} workers, floor {FLOOR_MB} MB\n")
    locks, glock, failed = {}, threading.Lock(), set()

    def one(p):
        batch, spec, bid, job, rep = p
        label = batch
        target = f"blind:{bid}"
        rdir = nav.SCRATCH / "out" / label / f"{spec}--blind-{bid}--{job}--{f['model']}--{f['variant']}--r{rep}"
        if (rdir / "result.json").exists():
            return
        with glock:
            lk = locks.setdefault(bid, threading.Lock())
        with lk:  # one build per workspace, even with several workers on its attempts
            if bid in failed or (nav.SCRATCH / "builds" / f"{spec}-blind-{bid}.FAILED").exists():
                return
            try:
                nav.build(spec, target)
            except (SystemExit, Exception) as e:
                failed.add(bid)
                (nav.SCRATCH / "builds" / f"{spec}-blind-{bid}.FAILED").write_text(str(e)[-4000:])
                log.write(f"{time.strftime('%F %T')} BUILD-FAIL {batch} {bid}\n")
                return
        while (a := avail_mb()) < FLOOR_MB:
            log.write(f"{time.strftime('%F %T')} WAIT memory {a} MB\n"); time.sleep(60)
        try:
            r = nav.attempt_scored(spec, job, target, rep, label)
        except Exception as e:  # noqa: BLE001
            log.write(f"{time.strftime('%F %T')} ERROR {batch} {bid} {job} r{rep}: {str(e)[:200]}\n"); return
        tag = "INFRA" if r["outcome"] == "infra-error" else r["outcome"]
        log.write(f"{time.strftime('%F %T')} {tag:7} nav={r['nav']:9} {r['secs']:6}s ${r['cost_usd'] or 0:.4f} {batch} {bid} {job} r{rep}\n")

    # attempts grouped by build, so a build's attempts run close together and its dist is built once
    with ThreadPoolExecutor(workers) as ex:
        list(ex.map(one, plan))
    log.write(f"{time.strftime('%F %T')} DONE\n")


if __name__ == "__main__":
    main()
