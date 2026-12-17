#!/usr/bin/env python3
"""R4 / A1: which builds are incomplete, read from the build's own code, whatever the hidden tests scored.

Usage: python3 -I analysis/incomplete.py runs/<batch> [--json]
A build is incomplete when the lines it added (its saved diff.patch, excluding the provided api/ and comments) never
call what a job needs (docs/prereg.md, R4): createDraft or sendInvoice (writing and sending), or neither recordPayment
nor recordTransfer (recording a payment). Registered 2026-12-16, before the invoicing batch; independent of the tests'
handle/absent outcomes, so a build whose test failed directly is counted too.
"""
import json, re, sys
from pathlib import Path

NEEDS = [("write", ["createDraft"]), ("send", ["sendInvoice"]), ("pay", ["recordPayment", "recordTransfer"])]
# Issue triage (prereg R4 amendment 2026-12-16): the brief's writes, counted as any reference (builds call through aliases).
NEEDS_TRIAGE = [("triage", ["updateIssue"]), ("move", ["setState"]), ("close", ["closeIssue"]), ("file", ["fileIssue"]), ("comment", ["addComment"])]


def added_code(diff: str) -> str:
    out, keep = [], False
    for line in diff.splitlines():
        if line.startswith("+++ "):
            keep = "/src/" in line and "/src/api/" not in line and re.search(r"\.(tsx?|jsx?)$", line) is not None
            continue
        if keep and line.startswith("+") and not line.startswith("+++"):
            out.append(line[1:])
    code = "\n".join(out)
    code = re.sub(r"/\*.*?\*/", "", code, flags=re.S)          # block comments
    code = re.sub(r"(^|[^:])//[^\n]*", r"\1", code)            # line comments (not URLs)
    return "\n".join(l for l in code.splitlines() if not re.match(r"\s*import\b", l))


def missing(code: str, spec: str = "invoicing"):
    if spec == "triage":
        return [job for job, fns in NEEDS_TRIAGE if not any(re.search(rf"\b{f}\b", code) for f in fns)]
    return [job for job, fns in NEEDS if not any(re.search(rf"\b{f}\s*\(", code) for f in fns)]


def main():
    batch = Path(sys.argv[1])
    rows = {}
    for d in sorted(p for p in batch.iterdir() if (p / "manifest.json").exists()):
        m = json.loads((d / "manifest.json").read_text())
        if m.get("excluded"):
            continue
        diff = (d / "diff.patch").read_text(errors="replace") if (d / "diff.patch").exists() else ""
        rows[d.name] = {"condition": m["condition"], "system": m["system"], "missing": missing(added_code(diff), m.get("spec", "invoicing"))}
    if "--json" in sys.argv:
        print(json.dumps(rows, indent=1))
        return
    by = {}
    for r in rows.values():
        b = by.setdefault(r["condition"], [0, 0]); b[0] += bool(r["missing"]); b[1] += 1
    for c, (k, n) in sorted(by.items()):
        print(f"{c:10} incomplete {k}/{n}")


if __name__ == "__main__":
    main()
