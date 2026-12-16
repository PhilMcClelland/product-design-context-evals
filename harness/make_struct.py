#!/usr/bin/env python3
"""Make specs/<spec>/semantics-struct/ (C2-struct: the semantics' structure without their reasons) from semantics/.

Usage: python3 -I harness/make_struct.py <spec> [--check]
Applies specs/<spec>/hidden/reasons.json: exact-text removals, plus two forms of edit: "WHOLE_LINE:<prefix>" drops lines
starting with the prefix, and "TABLE_DROP_LAST_COLUMN:<header start>" drops the last column of that table. Every listed
text must exist (a stale entry fails). --check regenerates in memory and fails if semantics-struct/ differs (CI).
"""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def build(spec):
    sdir = ROOT / "specs" / spec
    edits = json.loads((sdir / "hidden" / "reasons.json").read_text())["edits"]
    out = {}
    for f in sorted({e[0] for e in edits} | {"canonical.md", "product-model.md", "surfaces.md"}):
        out[f] = (sdir / "semantics" / f).read_text()
    for f, text, repl in edits:
        d = out[f]
        if text.startswith("WHOLE_LINE:"):
            pre = text.split(":", 1)[1]
            lines = d.split("\n")
            keep = [l for l in lines if not l.startswith(pre)]
            if len(keep) == len(lines):
                raise SystemExit(f"stale reason entry in {f}: no line starts with {pre!r}")
            d = "\n".join(keep)
        elif text.startswith("TABLE_DROP_LAST_COLUMN:"):
            head = text.split(":", 1)[1]
            lines, inside, n = d.split("\n"), False, 0
            for i, l in enumerate(lines):
                if l.startswith(head):
                    inside = True
                if inside and l.startswith("|"):
                    cells = l.strip().strip("|").split("|")
                    lines[i] = "|" + "|".join(cells[:-1]) + "|"
                    n += 1
                elif inside:
                    inside = False
            if not n:
                raise SystemExit(f"stale reason entry in {f}: no table starting {head!r}")
            d = "\n".join(lines)
        else:
            if d.count(text) != 1:
                raise SystemExit(f"stale or ambiguous reason entry in {f}: {text[:60]!r} found {d.count(text)} times")
            d = d.replace(text, repl)
        out[f] = d
    return out


def main():
    spec = sys.argv[1]
    out, dest = build(spec), ROOT / "specs" / spec / "semantics-struct"
    if "--check" in sys.argv:
        bad = [f for f, d in out.items() if not (dest / f).exists() or (dest / f).read_text() != d]
        if bad:
            raise SystemExit(f"{spec}/semantics-struct drifted from make_struct.py: {bad}")
        print(f"{spec}: semantics-struct matches"); return
    dest.mkdir(exist_ok=True)
    for f, d in out.items():
        (dest / f).write_text(d)
    print(f"wrote {dest}")


if __name__ == "__main__":
    main()
