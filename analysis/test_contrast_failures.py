#!/usr/bin/env python3
"""Worked examples for analysis/contrast_failures.py (run: python3 -I analysis/test_contrast_failures.py). Expected values
are counted by hand from the literal screens.json below."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from contrast_failures import contrast  # noqa: E402

SCREENS = {"capture": {"file": "capture.mjs", "version": "1.2"}, "states": {
    # fails color-contrast: 7 serious nodes (contrast plus any other serious rule)
    "01": {"reached": True, "axe": {"serious": 7, "moderate": 5, "rules": ["color-contrast", "region"]}},
    # serious nodes but no color-contrast: counts as reached, not failing, adds nothing to the bound
    "02": {"reached": True, "axe": {"serious": 3, "rules": ["label"]}},
    # fails color-contrast: 2 serious nodes
    "03": {"reached": True, "axe": {"serious": 2, "rules": ["color-contrast"]}},
    # not reached: no axe result, not counted at all
    "04": {"reached": False, "axe": None},
    # reached with a clean axe run (empty rules)
    "05": {"reached": True, "axe": {"rules": []}},
    # a stale axe result on an unreached state is ignored
    "06": {"reached": False, "axe": {"serious": 9, "rules": ["color-contrast"]}},
}}

bad = []
got = contrast(SCREENS)
# reached with axe: 01, 02, 03, 05 = 4; failing: 01, 03 = 2; bound: 7 + 2 = 9
want = {"screens_reached": 4, "screens_with_contrast": 2, "serious_nodes_bound": 9}
if got != want:
    bad.append(("worked example", got, want))
empty = contrast({"states": {}})
if empty != {"screens_reached": 0, "screens_with_contrast": 0, "serious_nodes_bound": 0}:
    bad.append(("no states", empty, "zeros"))
for b in bad:
    print("FAIL", *b)
print("contrast_failures: ok" if not bad else f"{len(bad)} failed")
sys.exit(1 if bad else 0)
