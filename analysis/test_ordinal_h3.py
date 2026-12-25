#!/usr/bin/env python3
"""Worked examples for analysis/ordinal_h3.py (run: python3 -I analysis/test_ordinal_h3.py). Made-up picks with
closed-form answers worked out by hand below; nothing is recomputed the way the code does it."""
import contextlib, io, json, shutil, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ordinal_h3 as O  # noqa: E402

bad = []


def near(name, got, want, tol=1e-3):
    if got is None or abs(got - want) > tol:
        bad.append((name, got, want))


def check(name, got, want):
    if got != want:
        bad.append((name, got, want))


def rows(scores, left=None, pairs=None):
    left = left or [True] * len(scores)
    pairs = pairs or [f"P{i:02d}" for i in range(len(scores))]
    return [{"set": "s", "pair": p, "score": s, "treatment_left": l, "contrast": "C2 vs C1", "author": True}
            for s, l, p in zip(scores, left, pairs)]


# Gauss-Hermite: E[Z^0] = 1, E[Z^2] = 1, E[Z^4] = 3 for a standard normal.
near("GH weights sum", sum(w for _, w in O.NORMAL_NODES), 1.0, 1e-9)
near("GH E[Z^2]", sum(w * z * z for z, w in O.NORMAL_NODES), 1.0, 1e-9)
near("GH E[Z^4]", sum(w * z ** 4 for z, w in O.NORMAL_NODES), 3.0, 1e-9)

# 1. No ties, one level: the model is a logistic intercept, so P = 6/8 = 0.75. beta = ln 3, SE = sqrt(1/6 + 1/2) =
#    0.8165, so the interval is expit(1.0986 -/+ 1.96 * 0.8165) = expit(-0.5017), expit(2.6989) = 0.3771, 0.9370.
o = O.ordinal_fit(rows([1] * 6 + [-1] * 2))
near("no-tie P", o["p_c2_preferred_untied"], 0.75)
near("no-tie CI low", o["ci95"][0], 0.3771)
near("no-tie CI high", o["ci95"][1], 0.9370)
check("no-tie model", o["model"], "cumulative logit (plain)")

# 2. Ties and one level: three categories, two parameters, saturated: P(+) = 6/12, P(-) = 2/12, so P(C2 | untied) = 6/8.
near("tie, one level P", O.ordinal_fit(rows([1] * 6 + [0] * 4 + [-1] * 2))["p_c2_preferred_untied"], 0.75)
# 3. Only "much better" and ties: saturated again, 3 of 4 untied favour C2 -> 0.75.
near("strong only P", O.ordinal_fit(rows([2] * 3 + [0] * 2 + [-2]))["p_c2_preferred_untied"], 0.75)
# 4. Symmetric counts on all five levels: no shift, P = 0.5 exactly, beta = 0.
o = O.ordinal_fit(rows([-2, -1, -1, 0, 0, 0, 1, 1, 2]))
near("symmetric P", o["p_c2_preferred_untied"], 0.5)
near("symmetric beta", o["beta"], 0.0)
check("symmetric levels", (o["levels_used"], o["tie_level"]), ([1, 2], True))
# 5. Every untied pick favours C2: the shift's MLE is infinite, so the model says so instead of reporting a number.
check("one-sided not estimable", O.ordinal_fit(rows([1, 2, 0]))["estimable"], False)

# 6. Two raters per pair, agreeing within pairs (+,+), (-,-), (+,+), (-,-), split (+,-): a pair random effect is used,
#    and by symmetry P = 0.5.
sc = [1, 1, -1, -1, 1, 1, -1, -1, 1, -1]
pp = ["A", "A", "B", "B", "C", "C", "D", "D", "E", "E"]
o = O.ordinal_fit(rows(sc, pairs=pp))
check("RE model chosen", o["model"], "cumulative logit, pair random intercept")
near("RE symmetric P", o["p_c2_preferred_untied"], 0.5)
check("RE sigma reported", o["sigma_pair"] is not None and o["sigma_pair"] > 0.1, True)
# 7. Two raters per pair, always split: within-pair correlation is negative, so sigma goes to 0 and the plain model is
#    reported with a note.
o = O.ordinal_fit(rows([1, -1] * 4, pairs=["A", "A", "B", "B", "C", "C", "D", "D"]))
check("RE fallback model", (o["model"], o["note"] is not None), ("cumulative logit (plain)", True))

# 8. Bradley-Terry with a position term. C2 on the left in 3 pairs, wins 2: logit(2/3) = ln 2. C2 on the right in 5
#    pairs, wins 4: logit(4/5) = ln 4. Saturated, so beta = (ln 2 + ln 4)/2 = ln sqrt 8, P(C2) = sqrt8/(1+sqrt8) = 0.7388;
#    delta = (ln 2 - ln 4)/2 = -ln sqrt 2, P(left | equal) = 1/(1 + sqrt 2) = 0.4142.
b = O.bt_fit(rows([1, 1, -1, 1, 1, 1, 1, -1], left=[True] * 3 + [False] * 5))
near("BT P(C2)", b["p_c2_preferred"], 0.7388)
near("BT P(left)", b["p_left_wins_equal_builds"], 0.4142)
# 9. Without a position imbalance (C2 left in 4 pairs winning 3, right in 4 winning 3), P(C2) = 0.75 = the binomial share.
b = O.bt_fit(rows([1, 1, 1, -1, 1, 1, 1, -1], left=[True] * 4 + [False] * 4))
near("BT equals share", b["p_c2_preferred"], 0.75)
near("BT no position bias", b["p_left_wins_equal_builds"], 0.5)

# 10. The driver: refuses a file that isn't tally_h3's, keeps the author's picks by default.
tmp = Path(tempfile.mkdtemp(prefix="dme-test-ordinal-"))
try:
    (tmp / "x.json").write_text(json.dumps({"picks": []}))
    try:
        O.main([str(tmp / "x.json")])
        check("refuses a non-tally file", "ran", "refused")
    except SystemExit:
        pass
    picks = rows([1] * 6 + [-1] * 2) + [{**r, "author": False, "score": -1} for r in rows([1] * 4)]
    (tmp / "h3-picks.json").write_text(json.dumps({"unblind": {"force_partial": False}, "picks": picks}))
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        O.main([str(tmp / "h3-picks.json"), "--json"])
    got = json.loads(buf.getvalue())
    near("author only by default", got["ordinal"]["p_c2_preferred_untied"], 0.75)
    check("labelled exploratory", got["label"], "EXPLORATORY")
finally:
    shutil.rmtree(tmp)

for name, got, want in bad:
    print(f"FAIL {name}\n  got:  {got!r}\n  want: {want!r}")
print(f"{'FAILED' if bad else 'ok'}: {len(bad)} failing")
sys.exit(1 if bad else 0)
