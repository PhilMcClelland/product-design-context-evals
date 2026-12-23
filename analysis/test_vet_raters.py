#!/usr/bin/env python3
"""Worked examples for vet_raters.py (run: python3 -I analysis/test_vet_raters.py). Expected values are written out by
hand from the protocol, never recomputed the way the code does it."""
import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vet_raters import vet  # noqa: E402

ITEMS = [
    {"id": "i1", "kind": "pair", "pair": "P01"},
    {"id": "i2", "kind": "catch", "correct": {"triage": "left"}},
    {"id": "i3", "kind": "pair", "pair": "P02"},
    {"id": "i4", "kind": "catch", "correct": {"work": "right"}},
    {"id": "i5", "kind": "repeat", "repeat_of": "i1"},
    {"id": "i6", "kind": "catch", "correct": {"monday": "left"}},
]
BLOCKS = {"raters": {c: {"eligible": c != "noelig", "items": ITEMS} for c in ("full", "early", "tieonly", "flip", "noelig", "nocatch", "ovonly", "ovwrong", "ovrep")}}


def r(rater, item, job, answer, ms=40000):
    return json.dumps({"rater": rater, "item": item, "job": job, "answer": answer, "ms": ms})


LINES = [
    # full: every catch right, repeat consistent (left-2 on P01, then right-1 when swapped) -> pass, 3/3, 1/1
    r("full", "i1", "triage", "left-2"), r("full", "i2", "triage", "left-1"), r("full", "i3", "triage", "tie"),
    r("full", "i4", "work", "right-3"), r("full", "i5", "triage", "right-1"), r("full", "i6", "monday", "left-1"),
    # early: stopped after 2 items; its one catch right -> pass, 1/1, no repeats
    r("early", "i1", "triage", "right-1"), r("early", "i2", "triage", "left-2"),
    # tieonly: a tie on a catch is wrong; 1 of 2 reached right (1/2 < 2/3) -> fail
    r("tieonly", "i2", "triage", "tie"), r("tieonly", "i4", "work", "right-1"),
    # flip: catches right but picks the same SIDE on the swapped repeat (left both times = different builds) -> fail
    r("flip", "i1", "triage", "left-1"), r("flip", "i2", "triage", "left-1"), r("flip", "i5", "triage", "left-1"),
    # noelig: perfect answers, but not eligible -> fail
    r("noelig", "i2", "triage", "left-1"),
    # nocatch: rated a pair only -> fail (reached no catch pair)
    r("nocatch", "i1", "triage", "left-1"),
    # ovonly (amended 2026-12-23): overall picks only, no job picks; catches right on overall, repeat consistent -> pass
    r("ovonly", "i1", "overall", "left-1"), r("ovonly", "i2", "overall", "left-1"), r("ovonly", "i4", "overall", "right-2"),
    r("ovonly", "i5", "overall", "right-1"),
    # ovwrong: the job pick names the right side but the overall pick names the wrong one -> the overall decides: 0/1 -> fail
    r("ovwrong", "i2", "triage", "left-1"), r("ovwrong", "i2", "overall", "right-1"),
    # ovrep: job answers agree across the repeat, but the overall picks name the same SIDE (different builds) -> overall decides: fail
    r("ovrep", "i1", "triage", "left-1"), r("ovrep", "i5", "triage", "right-1"), r("ovrep", "i1", "overall", "left-1"),
    r("ovrep", "i5", "overall", "left-1"), r("ovrep", "i2", "overall", "left-2"),
    # a changed answer: the latest counts (full's i3 becomes right-1; doesn't affect vetting)
    r("full", "i3", "triage", "right-1"),
]

want = {
    "full": (True, [3, 3], [1, 1], ["P01", "P02"]),
    "early": (True, [1, 1], [0, 0], ["P01"]),
    "tieonly": (False, [1, 2], [0, 0], []),
    "flip": (False, [1, 1], [0, 1], ["P01"]),
    "noelig": (False, [1, 1], [0, 0], []),
    "nocatch": (False, [0, 0], [0, 0], ["P01"]),
    "ovonly": (True, [2, 2], [1, 1], ["P01"]),
    "ovwrong": (False, [0, 1], [0, 0], []),
    "ovrep": (False, [1, 1], [0, 1], ["P01"]),
}
got = vet(BLOCKS, LINES)
bad = [(c, (g["passed"], g["catch"], g["repeats"], g["pairs_rated"]), w) for c, w in want.items()
       for g in [got[c]] if (g["passed"], g["catch"], g["repeats"], g["pairs_rated"]) != w]
try:
    vet({"raters": {"x": {"eligible": True, "items": [{"id": "i", "kind": "pair", "pair": "P", "treatment_side": "left"}]}}}, [])
    bad.append(("treatment check", "no refusal", "refusal"))
except SystemExit:
    pass
if bad:
    for b in bad:
        print("MISMATCH", b)
    sys.exit(1)
print(f"OK: {len(want)} raters vetted as worked out by hand; treatment-bearing blocks refused")
