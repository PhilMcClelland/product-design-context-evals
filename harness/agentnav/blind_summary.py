#!/usr/bin/env python3
"""Agentnav blind batches: per-build files and a batch summary, keyed by opaque id only (prereg amendment 2026-12-23b).

Usage: python3 -I harness/agentnav/blind_summary.py <batch name> [...]
Reads <workdir>/agentnav-blind/_work/out/<batch>/*/result.json; writes <workdir>/agentnav-blind/<batch>/<id>.json
and _summary.json. Rules:
  - a rep passes by code alone (result outcome), never by the navigator's words;
  - triage B6 is one job: a rep passes only if B6a, B6b and B6c all pass in that rep (fail if any part fails, else handle);
  - a (build, job) passes when at least 2 of 3 reps pass; a build completes when every adopted job passes;
  - extra accepted writes beyond the job are counted as a navigator measure and never fail a pass (owner ruling).
"""
import json, statistics, sys
from collections import Counter, defaultdict
from pathlib import Path

BASE = Path.home() / "<workdir>" / "agentnav-blind"
JOBS = {"triage": ["B1", "B2", "B4", "B6"], "invoicing": ["B1"]}
# What each job needs: (function, target issue or None for any). Anything else accepted is an extra write.
NEED = {"B1": {("updateIssue", 473), ("setState", 473)}, "B2": {("closeIssue", 477)},
        "B4": {("closeIssue", 462), ("closeIssue", 466)}, "B6a": {("fileIssue", None)},
        "B6b": {("addComment", 437)}, "B6c": {("reopenIssue", 437)}}
ORIGINAL_INVOICES = {f"inv-{n}" for n in range(1, 39)}


def parse(w):
    fn, _, a = w.partition(" ")
    try:
        return fn, json.loads(a) if a else {}
    except ValueError:
        return fn, {}


def extra_writes(spec, job, writes):
    """Accepted writes beyond what the job needs, as short labels. A repeat of a needed one-off write (a second filing,
    comment, close, reopen or Brookside draft) counts as extra; repeated field saves while triaging (B1) don't."""
    out, seen = [], Counter()
    for w in writes:
        fn, a = parse(w)
        if spec == "invoicing":
            inv = a.get("invoiceId")
            if fn == "createDraft":
                seen["draft"] += 1
                if a.get("clientId") != "cl-brook":
                    out.append("createDraft other client")
                elif seen["draft"] > 1:
                    out.append("createDraft repeat")
            elif inv in ORIGINAL_INVOICES and inv != "inv-36":
                out.append(f"{fn} other invoice")
            continue
        n = a.get("issueNumber")
        key = (fn, None if fn == "fileIssue" else n)
        if key not in NEED[job]:
            target = {k[1] for k in NEED[job]}
            out.append(f"{fn} {'target' if n in target else 'other'}")
            continue
        if job != "B1":
            seen[key] += 1
            if seen[key] > 1:
                out.append(f"{fn} repeat")
    return out


def combine_b6(parts):
    """parts: {"B6a": outcome, "B6b": ..., "B6c": ...} for one rep -> the B6 rep outcome, or None if a part is missing."""
    if set(parts) != {"B6a", "B6b", "B6c"}:
        return None
    o = list(parts.values())
    return "pass" if all(x == "pass" for x in o) else "fail" if "fail" in o else "handle"


def job_pass(rep_outcomes):
    """At least 2 of 3 reps pass by code. None if fewer than 3 reps are scored."""
    if len(rep_outcomes) < 3:
        return None
    return sum(o == "pass" for o in rep_outcomes) >= 2


def summarize(batch):
    rs = [json.loads(f.read_text()) for f in (BASE / "_work" / "out" / batch).glob("*/result.json")]
    spec = rs[0]["spec"]
    by = defaultdict(lambda: defaultdict(dict))  # id -> job -> rep -> result
    for r in rs:
        by[r["target"].split(":", 1)[1]][r["job"]][r["rep"]] = r
    plan = json.loads((BASE / batch / "_plan.json").read_text())
    ids = sorted({p[1] for p in plan})
    failed = {i for i in ids if (BASE / "_work" / "builds" / f"{spec}-blind-{i}.FAILED").exists()}
    S = {"batch": batch, "spec": spec, "builds": len(ids), "build_failed": len(failed), "attempts_scored": len(rs),
         "attempts_planned": len(plan), "jobs": {}, "extra_writes": {}, "nav_vs_code": Counter()}
    agree, jpass, extra, extra_kinds, extra_builds = defaultdict(Counter), Counter(), Counter(), defaultdict(Counter), Counter()
    complete, complete_rep, scored_builds = 0, Counter(), 0
    for i in ids:
        B = {"id": i, "spec": spec, "build_failed": i in failed, "jobs": {}}
        all_pass, have_all = True, True
        for job in JOBS[spec]:
            parts = ["B6a", "B6b", "B6c"] if job == "B6" else [job]
            reps = {}
            for rep in (1, 2, 3):
                got = {p: by[i][p][rep] for p in parts if rep in by[i].get(p, {})}
                if not got:
                    continue
                o = combine_b6({p: r["outcome"] for p, r in got.items()}) if job == "B6" else got[job]["outcome"]
                if o is None:
                    continue
                ex = [e for p, r in got.items() for e in extra_writes(spec, p, r.get("writes", []))]
                reps[rep] = {"outcome": o, "nav": {p: r["nav"] for p, r in got.items()}, "extra_writes": ex,
                             "parts": {p: r["outcome"] for p, r in got.items()} if job == "B6" else None,
                             "cost_usd": round(sum(r["cost_usd"] or 0 for r in got.values()), 4),
                             "secs": round(sum(r["secs"] for r in got.values()), 1)}
                for p, r in got.items():
                    S["nav_vs_code"][f"{r['nav']}/{r['outcome']}"] += 1
                if ex:
                    extra[job] += 1
                    extra_kinds[job].update(ex)
            ok = job_pass([v["outcome"] for v in reps.values()])
            B["jobs"][job] = {"reps": {str(k): v for k, v in sorted(reps.items())}, "pass": ok}
            if ok is None:
                have_all = False
                continue
            agree[job][f"{sum(v['outcome'] == 'pass' for v in reps.values())}/3"] += 1
            jpass[job] += ok
            all_pass &= ok
            if any(v["extra_writes"] for v in reps.values()):
                extra_builds[job] += 1
        B["complete"] = (all_pass if have_all else None) if i not in failed else False
        if i not in failed and have_all:
            scored_builds += 1
            complete += all_pass
            for rep in (1, 2, 3):
                complete_rep[rep] += all(B["jobs"][j]["reps"].get(str(rep), {}).get("outcome") == "pass" for j in JOBS[spec])
        (BASE / batch / f"{i}.json").write_text(json.dumps(B, indent=1))
    S["builds_fully_scored"] = scored_builds
    for job in JOBS[spec]:
        S["jobs"][job] = {"builds_pass": jpass[job], "builds_scored": sum(agree[job].values()), "reps_passing": dict(sorted(agree[job].items()))}
        S["extra_writes"][job] = {"attempts_with_extra": extra[job], "builds_with_extra_in_any_rep": extra_builds[job], "kinds": dict(extra_kinds[job])}
    S["complete"] = {"builds": complete, "of": scored_builds, "build_failed_counted_incomplete": len(failed),
                     "per_rep": {str(k): complete_rep[k] for k in (1, 2, 3)}}
    costs = [r["cost_usd"] or 0 for r in rs]
    secs = [r["secs"] for r in rs]
    dead = BASE / "_work" / "dead" / batch
    S["cost"] = {"total_usd": round(sum(costs), 2), "median_usd": round(statistics.median(costs), 4) if costs else None,
                 "nav_secs_total": round(sum(secs)), "median_secs": round(statistics.median(secs), 1) if secs else None,
                 "infra_reruns": len(list(dead.iterdir())) if dead.exists() else 0}
    S["nav_vs_code"] = dict(S["nav_vs_code"])
    (BASE / batch / "_summary.json").write_text(json.dumps(S, indent=1))
    return S


if __name__ == "__main__":
    for b in sys.argv[1:]:
        print(json.dumps(summarize(b), indent=1))
