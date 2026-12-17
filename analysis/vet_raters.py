#!/usr/bin/env python3
"""Vet crowd raters, outcome-blind (docs/prereg.md, rater protocol; amended 2026-12-16 for raters who stop early).

Usage: python3 -I analysis/vet_raters.py <blocks.json> <ratings.jsonl> [--out vetted.json]

Reads only catch pairs, swapped repeats, eligibility and timings: never which side of a registered pair was the
treatment (blocks.json doesn't carry it, and this script refuses a file that does). The pair tally refuses to run
without the vetted.json this writes.

blocks.json   {"raters": {"<code>": {"eligible": true|false, "items": [
                  {"id": "i01", "kind": "pair",   "pair": "<pair id>"},
                  {"id": "i04", "kind": "catch",  "correct": {"<job>": "left"|"right"}},   # the job(s) the defect touches
                  {"id": "i09", "kind": "repeat", "repeat_of": "i02"}, ...]}}}
              Each item's builds are shown left/right; a repeat shows its original's builds swapped.
ratings.jsonl one line per answer: {"rater", "item", "job", "answer": "left-2" | "left-1" | "tie" | "right-1" | "right-2" (A is left), "ms"}
              The latest answer for a (rater, item, job) counts.

A rater passes when they are eligible (recorded before unblinding), reached at least one catch pair, got at least
two-thirds of the catch pairs they reached right (every job named in `correct` answered for that side; a tie is
wrong), and were consistent on every swapped repeat they reached (on each job where both answers name a side, the
same build; a repeat with no such job isn't counted either way). Timings are reported, not used.
"""
import json, statistics, sys
from fractions import Fraction
from pathlib import Path


def side(answer):
    return None if answer in (None, "tie") else answer.split("-")[0]


def flip(s):
    return {"left": "right", "right": "left"}.get(s)


def latest(ratings_lines):
    got = {}
    for line in ratings_lines:
        if line.strip():
            r = json.loads(line)
            got[(r["rater"], r["item"], r["job"])] = r
    return got


def vet(blocks, ratings_lines):
    for code, b in blocks["raters"].items():
        for it in b["items"]:
            if any(k in it for k in ("treatment", "treatment_side", "condition")):
                raise SystemExit(f"vet_raters: blocks.json names a treatment ({code}/{it['id']}); vetting must be outcome-blind")
    got = latest(ratings_lines)
    out = {}
    for code, b in sorted(blocks["raters"].items()):
        items = {it["id"]: it for it in b["items"]}
        answered = {i for (r, i, _j) in got if r == code}
        catches = [it for it in b["items"] if it["kind"] == "catch" and it["id"] in answered]
        right = 0
        for it in catches:
            if all(side(got.get((code, it["id"], job), {}).get("answer")) == want for job, want in it["correct"].items()):
                right += 1
        repeats, consistent = 0, 0
        for it in b["items"]:
            if it["kind"] != "repeat" or it["id"] not in answered or it["repeat_of"] not in answered:
                continue
            jobs = {j for (r, i, j) in got if r == code and i == it["id"]} & {j for (r, i, j) in got if r == code and i == it["repeat_of"]}
            comparable = [(side(got[(code, it["repeat_of"], j)]["answer"]), side(got[(code, it["id"], j)]["answer"])) for j in sorted(jobs)]
            comparable = [(a, b2) for a, b2 in comparable if a and b2]
            if not comparable:
                continue
            repeats += 1
            consistent += all(b2 == flip(a) for a, b2 in comparable)
        ms = [r["ms"] for (rc, _i, _j), r in got.items() if rc == code and isinstance(r.get("ms"), (int, float))]
        reasons = []
        if not b.get("eligible"):
            reasons.append("not eligible")
        if not catches:
            reasons.append("reached no catch pair")
        elif Fraction(right, len(catches)) < Fraction(2, 3):
            reasons.append(f"catch pairs {right}/{len(catches)}")
        if consistent < repeats:
            reasons.append(f"swapped repeats {consistent}/{repeats} consistent")
        out[code] = {"passed": not reasons, "reasons": reasons, "catch": [right, len(catches)], "repeats": [consistent, repeats],
                     "pairs_rated": sorted(items[i]["pair"] for i in answered if items.get(i, {}).get("kind") == "pair"),
                     "median_ms": statistics.median(ms) if ms else None}
    return out


def main():
    blocks = json.loads(Path(sys.argv[1]).read_text())
    res = vet(blocks, Path(sys.argv[2]).read_text().splitlines())
    dest = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else Path(sys.argv[2]).with_name("vetted.json")
    dest.write_text(json.dumps(res, indent=1) + "\n")
    for code, r in res.items():
        print(f"{code}: {'pass' if r['passed'] else 'FAIL'}  catch {r['catch'][0]}/{r['catch'][1]}  repeats {r['repeats'][0]}/{r['repeats'][1]}  "
              f"pairs {len(r['pairs_rated'])}  {'; '.join(r['reasons'])}")


if __name__ == "__main__":
    main()
