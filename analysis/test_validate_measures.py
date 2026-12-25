#!/usr/bin/env python3
"""Worked examples for analysis/validate_measures.py (run: python3 -I analysis/test_validate_measures.py). A made-up
unblinded tally in a temp dir; every expected value is counted or worked out by hand in the comments, never recomputed
the way the code does it."""
import contextlib, io, json, shutil, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import validate_measures as V  # noqa: E402

bad = []


def check(name, got, want):
    if got != want:
        bad.append((name, got, want))


def near(name, got, want, tol=1e-3):
    if got is None or abs(got - want) > tol:
        bad.append((name, got, want))


def run(i, arm):
    return f"invoicing__carbon__{arm}__haiku__r{i:02d}"


# inv-x: pairs P01..P26. P01-P20 are C2 vs C1, P21-P26 C2 vs C2-flat. The author's overall picks, oriented to C2:
#   P01-P18 C2 better (+1), P19-P25 the control better (-1), P26 a tie (0, left out of everything).
# tri-x: P01 again (pair ids are per batch), C2 vs C1, C2 better: its runs are triage runs, so a measure keyed by pair
# id alone would wrongly read inv-x P01's values.
PAIRS = {"inv-x": [{"id": f"P{i:02d}", "treatment": run(i, "C2"), "control": run(i, "C1" if i <= 20 else "C2-flat"),
                    "contrast": "C2 vs C1" if i <= 20 else "C2 vs C2-flat"} for i in range(1, 27)],
         "tri-x": [{"id": "P01", "treatment": "triage__shadcn__C2__haiku__r01", "control": "triage__shadcn__C1__haiku__r01",
                    "contrast": "C2 vs C1"}]}
PICKS = [{"set": "inv-x", "pair": f"P{i:02d}", "contrast": p["contrast"], "author": True,
          "score": 1 if i <= 18 else (-1 if i <= 25 else 0)} for i, p in enumerate(PAIRS["inv-x"], 1)]
PICKS += [{"set": "tri-x", "pair": "P01", "contrast": "C2 vs C1", "author": True, "score": 2},
          {"set": "inv-x", "pair": "P01", "contrast": "C2 vs C1", "author": False, "score": -2}]  # another rater: ignored
UNTIED = 26  # 25 untied inv-x picks + tri-x P01

# tool_calls (lower better), tracks the picks. Pairs C2 won (1-18): C2 fewer on 1-16 (agree), more on 17-18.
# Pairs the control won (19-25): control fewer on 19-24 (agree), C2 fewer on 25. tri-x runs absent (missing 1).
# Agree 16 + 6 = 22 of 25. Measure names C2 on 16 + 1 = 17, the control on 8; picks name C2 on 18, the control on 7.
# kappa: po = 22/25 = 0.88; pe = (18*17 + 7*8)/625 = 362/625 = 0.5792; kappa = 0.3008/0.4208 = 0.7148.
# Wilson 22/25: centre (0.88 + 0.07683)/1.15366 = 0.8294; half 1.96*sqrt(0.004224 + 0.0015366)/1.15366 = 0.1289.
tool = {}
for i in range(1, 27):
    c2_fewer = i <= 16 or i == 25 or i == 26
    tool[run(i, "C2")], tool[PAIRS["inv-x"][i - 1]["control"]] = (10, 20) if c2_fewer else (20, 10)

# d_rules (higher better): C2 higher on every pair. Agrees with all 18 C2 wins, none of the 7 control wins: 18 of 25.
# Wilson 18/25: centre (0.72 + 0.07683)/1.15366 = 0.6906; half 1.96*sqrt(0.008064 + 0.0015366)/1.15366 = 0.1665,
# so the lower bound 0.524 is above 0.5. But the measure always names C2: po = 18/25 = 0.72 and
# pe = (25*18 + 0*7)/625 = 0.72, so kappa = 0 and it fails.
drules = {}
for p in PAIRS["inv-x"]:
    drules[p["treatment"]], drules[p["control"]] = 1.0, 0.5

# contrast_screens (lower better), unrelated to the picks. C2 lower on 1-9 (agree) and 19-22 (disagree); the control
# lower on 10-18 (disagree) and 23-25 (agree). Agree 9 + 3 = 12 of 25. Measure names C2 on 13, the control on 12.
# kappa: po = 0.48; pe = (18*13 + 7*12)/625 = 318/625 = 0.5088; kappa = -0.0288/0.4912 = -0.0586.
contrast = {}
for i, p in enumerate(PAIRS["inv-x"], 1):
    c2_lower = i <= 9 or 19 <= i <= 22
    contrast[p["treatment"]], contrast[p["control"]] = (0.1, 0.3) if c2_lower else (0.3, 0.1)

# completion_tests (binary): C2 complete, control not on 1-10 (agree) and 19-22 (disagree), and on tri-x P01 (agree);
# both complete elsewhere (not separated). Separated 15, agree 11: under the 20-pair minimum.
compl = {}
for i, p in enumerate(PAIRS["inv-x"], 1):
    sep = i <= 10 or 19 <= i <= 22
    compl[p["treatment"]], compl[p["control"]] = (True, not sep)
compl["triage__shadcn__C2__haiku__r01"], compl["triage__shadcn__C1__haiku__r01"] = True, False

UNBLIND = {"h3_items_in_queue": 21, "h3_items_without_overall_pick": 0, "force_partial": False,
           "h3b_items_in_queue": 6, "h3b_items_without_overall_pick": 0, "h3b_reported": True, "force_partial_h3b": False,
           "at": "2027-01-10T12:00:00+00:00"}


def quiet(fn, *a):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        fn(*a)
    return buf.getvalue()


def refused(name, argv, needle):
    try:
        quiet(V.main, argv)
        bad.append((name, "ran", "refused"))
    except SystemExit as ex:
        check(name, needle in str(ex), True)


tmp = Path(tempfile.mkdtemp(prefix="dme-test-validate-"))
try:
    def put(name, obj):
        f = tmp / name
        f.write_text(json.dumps(obj))
        return str(f)

    picks = put("h3-picks.json", {"unblind": UNBLIND, "picks": PICKS})
    pairs = [f"inv-x={put('inv-pairs.json', {'pairs': PAIRS['inv-x']})}", f"tri-x={put('tri-pairs.json', {'pairs': PAIRS['tri-x']})}"]
    base = [picks, "--pairs", pairs[0], "--pairs", pairs[1]]
    meas = ["--measure", f"tool_calls={put('tool.json', tool)}", "--measure", f"d_rules={put('drules.json', drules)}",
            "--measure", f"contrast_screens={put('contrast.json', contrast)}",
            "--measure", f"completion_tests={put('compl.json', compl)}"]
    out = tmp / "v.json"
    text = quiet(V.main, base + meas + ["--out", str(out)])
    m = json.loads(out.read_text())["measures"]

    t = m["tool_calls"]
    check("tool_calls counts", (t["untied_picks"], t["separated"], t["agree"], t["missing"], t["not_separated"]), (UNTIED, 25, 22, 1, 0))
    near("tool_calls kappa", t["kappa"], 0.7148)
    near("tool_calls Wilson lower", t["wilson95"][0], 0.7004)
    near("tool_calls Wilson upper", t["wilson95"][1], 0.9583)
    check("tool_calls passes", t["verdict"], "tracks the picks: may screen")
    # By contrast: C2 vs C1 = P01-P20: agree 1-16 and 19-20 = 18 of 20; C2 vs C2-flat = P21-P25: agree 21-24 = 4 of 5.
    check("tool_calls by contrast", t["by_contrast"], {"C2 vs C1": {"agree": 18, "separated": 20},
                                                       "C2 vs C2-flat": {"agree": 4, "separated": 5}})

    d = m["d_rules"]
    check("d_rules counts", (d["separated"], d["agree"], d["measure_favours_treatment"]), (25, 18, 25))
    near("d_rules Wilson lower above 0.5", d["wilson95"][0], 0.5242)
    near("d_rules kappa 0", d["kappa"], 0.0)
    check("d_rules fails: it only tracks the arm", d["verdict"], "doesn't track the picks: doesn't screen")

    c = m["contrast_screens"]
    check("contrast counts", (c["separated"], c["agree"], c["measure_favours_treatment"]), (25, 12, 13))
    near("contrast kappa", c["kappa"], -0.0586)
    check("contrast fails", c["verdict"], "doesn't track the picks: doesn't screen")

    k = m["completion_tests"]
    check("completion counts (tri-x P01 keyed by set)", (k["separated"], k["agree"], k["not_separated"], k["missing"]), (15, 11, 11, 0))
    check("completion: too few", k["verdict"], "too few separated pairs to validate (fewer than 20): doesn't screen")
    check("measures not given are not reported", sorted(m), ["completion_tests", "contrast_screens", "d_rules", "tool_calls"])
    check("report names the rule", "Pass: at least 20 separated pairs, Wilson 95% lower bound above 0.5, and kappa (by arm) at least 0.2." in text, True)
    check("report by contrast", "- tool_calls: C2 vs C1 18 of 20; C2 vs C2-flat 4 of 5" in text, True)

    # A measure given in two files (one per batch) merges; the same run with two values is refused.
    half1 = {k_: v for k_, v in tool.items() if int(k_[-2:]) <= 13}
    half2 = {k_: v for k_, v in tool.items() if int(k_[-2:]) > 13}
    m2 = json.loads(quiet(V.main, base + ["--measure", f"tool_calls={put('t1.json', half1)}",
                                         "--measure", f"tool_calls={put('t2.json', half2)}", "--json"]))["measures"]
    check("split measure files merge", (m2["tool_calls"]["separated"], m2["tool_calls"]["agree"]), (25, 22))
    refused("conflicting values refused", base + ["--measure", f"tool_calls={put('t3.json', tool)}",
                                                   "--measure", f"tool_calls={put('t4.json', {run(1, 'C2'): 99})}"], "two values")

    # The gate: no unblind record -> refused before anything else is read.
    refused("blind picks refused", [put("blind.json", {"picks": PICKS})] + base[1:] + meas, "no unblind record")
    # The measure set is frozen.
    refused("unknown measure refused", base + ["--measure", f"judge={put('j.json', {})}"], "isn't a frozen measure")
    # Types: a binary measure takes true/false (or 0/1), a share stays in [0, 1].
    refused("bad binary refused", base + ["--measure", f"completion_byeye={put('b.json', {run(1, 'C2'): 3})}"], "valid binary")
    refused("bad share refused", base + ["--measure", f"d_rules={put('s.json', {run(1, 'C2'): 1.5})}"], "valid share")
    # A pick whose set has no pairs.json is refused.
    refused("missing pairs.json refused", [picks, "--pairs", pairs[0]] + meas, "no --pairs entry")
finally:
    shutil.rmtree(tmp)

for name, got, want in bad:
    print(f"FAIL {name}\n  got:  {got!r}\n  want: {want!r}")
print(f"{'FAILED' if bad else 'ok'}: {len(bad)} failing")
sys.exit(1 if bad else 0)
