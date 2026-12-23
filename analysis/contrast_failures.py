#!/usr/bin/env python3
"""Colour-contrast failures per build, from the axe results already stored in screens.json (docs/prereg.md, Amendment
2026-12-23, item 3a). Exploratory measure, never a rule. axe is not re-run.

What screens.json keeps per reached state (harness/screenshot.mjs): node totals by impact, and the ids of the rules that
failed. It does NOT keep nodes per rule, so the colour-contrast node count can't be recovered. Reported per build:
  screens_reached         states with an axe result
  screens_with_contrast   of those, states where rule `color-contrast` failed
  serious_nodes_bound     serious-impact nodes summed over those states: an upper bound on contrast nodes (axe files
                          color-contrast as serious, but other serious rules add to the same total)
Usage: python3 -I analysis/contrast_failures.py <screens.json> [...]   (prints one JSON line per file)
"""
import json, sys

RULE = "color-contrast"


def contrast(screens: dict) -> dict:
    reached = hit = bound = 0
    for st in screens.get("states", {}).values():
        axe = st.get("axe")
        if not st.get("reached") or not axe:
            continue
        reached += 1
        if RULE in axe.get("rules", []):
            hit += 1
            bound += axe.get("serious", 0)
    return {"screens_reached": reached, "screens_with_contrast": hit, "serious_nodes_bound": bound}


if __name__ == "__main__":
    for f in sys.argv[1:]:
        with open(f) as fh:
            print(json.dumps(contrast(json.load(fh))))
