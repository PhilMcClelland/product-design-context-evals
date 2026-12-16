"""Literal worked examples for analysis/kappa.py (expected values computed by hand, not by the code's formula)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kappa import cohen_kappa  # noqa: E402

# Textbook 2x2 example: 50 items; both "yes" 20, A yes/B no 5, A no/B yes 10, both "no" 15.
# Observed agreement 35/50 = 0.70. A says yes 25/50, B says yes 30/50: chance = 0.5*0.6 + 0.5*0.4 = 0.50.
# kappa = (0.70 - 0.50) / 0.50 = 0.40.
a = ["y"] * 20 + ["y"] * 5 + ["n"] * 10 + ["n"] * 15
b = ["y"] * 20 + ["n"] * 5 + ["y"] * 10 + ["n"] * 15
assert abs(cohen_kappa(a, b) - 0.40) < 1e-9, cohen_kappa(a, b)

# The ceiling trap: 8 items, 7 agree (87.5%), but both raters say "6" almost always.
# A: seven 6s and one 5; B: eight 6s. Observed 7/8. Chance = (7/8)(8/8) + (1/8)(0) = 0.875. kappa = 0.
assert cohen_kappa([6] * 7 + [5], [6] * 8) == 0.0

# Undefined: one category only.
assert cohen_kappa([6, 6, 6], [6, 6, 6]) is None
# None entries dropped.
assert abs(cohen_kappa(["y", "n", None, "y"], ["y", "n", "y", None]) - 1.0) < 1e-9
print("ok   kappa: 4 worked examples")
