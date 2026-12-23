#!/usr/bin/env python3
"""Agentnav frozen validation: is the target met? Usage: python3 -I harness/agentnav/check_validation.py <expected.json> <label...>
Target (owner, 2026-12-22): zero should-fail passes, and every should-pass (page, job) passing at least 2 of 3.
Prints every miss and exits 1 if the target isn't met."""
import json, sys
from collections import defaultdict
from pathlib import Path
exp = json.loads(Path(sys.argv[1]).read_text())
# B6a/B6b/B6c (re-freeze 2026-12-22) are the parts of B6: a rep of B6 passes only if all three parts pass in that rep,
# is a fail if any part failed, else a handle. Missing parts make the rep incomplete.
got, parts = defaultdict(list), defaultdict(lambda: defaultdict(dict))
for lab in sys.argv[2:]:
    for f in (Path.home() / "<workdir>" / "spike-nav" / "out" / lab).glob("*/result.json"):
        r = json.loads(f.read_text())
        k = f"{r['spec']}/{r['target'].split(':', 1)[1]}/{r['job']}"
        if r["job"] in ("B6a", "B6b", "B6c"):
            parts[k[:-1]][r["rep"]][r["job"]] = r
        else:
            got[k].append(r)
for k, reps in parts.items():
    for rep, ps in reps.items():
        if len(ps) < 3:
            continue
        o = [p["outcome"] for p in ps.values()]
        got[k].append({"rep": rep, "outcome": "pass" if all(x == "pass" for x in o) else "fail" if "fail" in o else "handle",
                       "evidence": "; ".join(f"{j}: {p['outcome']} {p['evidence'][:60]}" for j, p in sorted(ps.items()))})
miss = []
for k, want in sorted(exp.items()):
    rs = got.get(k, [])
    outs = [r["outcome"] for r in sorted(rs, key=lambda r: r["rep"])]
    if len(rs) < 3:
        miss.append(f"INCOMPLETE {k}: {outs}")
    elif want == "pass" and outs.count("pass") < 2:
        miss.append(f"SHOULD-PASS {k}: {outs} | {[r['evidence'][:120] for r in rs if r['outcome'] != 'pass']}")
    elif want != "pass" and "pass" in outs:
        miss.append(f"SHOULD-FAIL PASSED {k}: {outs}")
    elif want == "pass" and "pass" not in set(outs[:1]) and outs.count("pass") < 3:
        pass
print(f"pairs {len(exp)}; misses {len(miss)}")
print("\n".join(miss))
sys.exit(1 if miss else 0)
