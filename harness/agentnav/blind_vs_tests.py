#!/usr/bin/env python3
"""Agentnav vs test-scored completion on a blind batch, aggregate counts only (never by arm, never by id).

Usage: python3 -I harness/agentnav/blind_vs_tests.py <runs/batch dir> <tests file name, e.g. tests.json>

NOT RUN by the 2026-12-23 blind agentnav session: its brief allowed reading only each run's manifest.json. This reads,
per run, manifest.json (run_id -> opaque id) and the named tests file, and from that only the outcome of the rules the
navigator was run on (triage B1, B2, B4, B6; invoicing B1). Prints a job x (navigator, tests) cross-tab and completion
counts over those jobs. It never prints or writes an id, run name, condition or system.
"""
import json, sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from run_batch import blind_id  # noqa: E402

BASE = Path.home() / "<workdir>" / "agentnav-blind"
JOBS = {"triage": ["B1", "B2", "B4", "B6"], "invoicing": ["B1"]}


def main():
    bd, tests_name = Path(sys.argv[1]), sys.argv[2]
    batch = bd.name
    spec = "invoicing" if "-inv-" in batch else "triage"
    cross, comp, missing = Counter(), Counter(), 0
    for m in sorted(bd.glob("*/manifest.json")):
        bid = blind_id(json.loads(m.read_text())["run_id"])
        nf, tf = BASE / batch / f"{bid}.json", m.parent / tests_name
        if not nf.exists() or not tf.exists():
            missing += 1
            continue
        n, t = json.loads(nf.read_text()), json.loads(tf.read_text())
        nav_all, test_all = True, True
        for job in JOBS[spec]:
            np_ = n["jobs"].get(job, {}).get("pass")
            to = (t.get(job) or {}).get("outcome", "missing")
            cross[(job, {True: "nav pass", False: "nav no", None: "nav unscored"}[np_], f"tests {to}")] += 1
            nav_all &= bool(np_)
            test_all &= to == "pass"
        comp[(nav_all, test_all)] += 1
    print(f"{batch}: builds joined {sum(comp.values())}, missing {missing}")
    for k, v in sorted(cross.items()):
        print(" ", *k, v)
    print("  completion over these jobs (navigator, tests):", {f"{'nav complete' if a else 'nav not'} / {'tests complete' if b else 'tests not'}": v for (a, b), v in sorted(comp.items())})


if __name__ == "__main__":
    main()
