#!/usr/bin/env python3
"""Worked examples for analysis/tally_h3.py (run: python3 -I analysis/test_tally_h3.py). Made-up sets in a temp dir;
every expected value is written out by hand below (or quoted from docs/prereg.md), never recomputed the way the code
does it."""
import contextlib, io, json, shutil, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tally_h3 as T  # noqa: E402

bad = []


def check(name, got, want):
    if got != want:
        bad.append((name, got, want))


def near(name, got, want, tol=1e-4):
    if got is None or abs(got - want) > tol:
        bad.append((name, got, want))


# ---- the registered numbers, quoted from docs/prereg.md ----
check("threshold at the planned 103 (prereg: needs >= 61 of 103)", T.threshold(103), 61)
check("H3b's bar at 51 (prereg: needs >= 32 of 51)", T.threshold(51), 32)
check("no threshold exists at n = 4 (1/16 > 0.05)", T.threshold(4), None)
check("threshold at n = 5 is 5 (1/32 <= 0.05)", T.threshold(5), 5)
# R1 (prereg): ruled out at <= 59 of 103; 60 is neither.
check("R1: 59/103 upper Wilson < 2/3", T.summary([1] * 59 + [-1] * 44)["upper_below_bar"], True)
check("R1: 60/103 upper Wilson not < 2/3", T.summary([1] * 60 + [-1] * 43)["upper_below_bar"], False)
check("60/103 is the middle band", T.h3_decision(T.summary([1] * 60 + [-1] * 43)), "not confirmed, not ruled out (middle band)")
check("61/103 confirms", T.h3_decision(T.summary([1] * 61 + [-1] * 42)), "confirmed by the author's ratings")
check("59/103 fires R1", T.h3_decision(T.summary([1] * 59 + [-1] * 44)), "not confirmed; R1 fires (the data rule out a 2/3 preference)")
# R3 (prereg): ruled out at <= 25 of 51 against 0.64; 26-31 neither.
check("R3: 25/51 upper < 0.64", T.summary([1] * 25 + [-1] * 26, T.Fraction(64, 100))["upper_below_bar"], True)
check("R3: 26/51 upper not < 0.64", T.summary([1] * 26 + [-1] * 25, T.Fraction(64, 100))["upper_below_bar"], False)
# Exact binomial by hand: P(X >= 3 | 4) = (C(4,3) + C(4,4)) / 16 = 5/16.
check("binomial tail 3 of 4", T.binom_sf(3, 4), T.Fraction(5, 16))
# Threshold recomputed for an untied n, by hand: P(X >= 9 | 10) = (10 + 1)/1024 = 0.0107; P(X >= 8 | 10) = 56/1024 = 0.0547.
check("threshold at n = 10 is 9", T.threshold(10), 9)

# ---- H3b, confirmatory again (amendment 2026-12-24); bars quoted from docs/prereg.md ----
def h3b(w, l, t=0):
    return T.h3b_decision(T.summary([1] * w + [-1] * l + [0] * t, T.R3_BAR))
check("H3b: 32/51 confirms", h3b(32, 19), "confirmed by the author's ratings")
check("H3b: 31/51 is the middle band", h3b(31, 20), "not confirmed, not ruled out (middle band)")
check("H3b: 26/51 is the middle band (prereg: 26-31 is neither)", h3b(26, 25), "not confirmed, not ruled out (middle band)")
check("H3b: 25/51 fires R3", h3b(25, 26), "not confirmed; R3 fires (the data rule out a 64% preference over the flat list)")
check("H3b: ties dropped, 32 of 51 untied plus 5 ties still confirms", h3b(32, 19, 5), "confirmed by the author's ratings")
# 9 of 10 untied: the threshold at n = 10 is 9 (above), so it confirms; 8 of 10 doesn't, and its upper Wilson bound
# (0.943) is above 0.64, so R3 doesn't fire.
check("H3b: 9/10 confirms at its own threshold", h3b(9, 1), "confirmed by the author's ratings")
check("H3b: 8/10 is the middle band", h3b(8, 2), "not confirmed, not ruled out (middle band)")
check("H3b: no untied picks", h3b(0, 0, 3), "no untied picks: nothing to decide")


# ---- a made-up world: two sets, pair ids that collide across batches (both have a P01) ----
def run(spec, system, cond, r):
    return f"{spec}__{system}__{cond}__haiku__r{r:02d}"


def pair(pid, contrast, spec, system, side, r):
    t, c = contrast.split(" vs ")
    tr, cr = run(spec, system, t, r), run(spec, system, c, r)
    return {"id": pid, "spec": spec, "system": system, "contrast": contrast, "treatment": tr, "control": cr,
            "left": tr if side == "left" else cr, "right": cr if side == "left" else tr, "treatment_side": side}


def ans(rater, item, job, answer, at):
    return json.dumps({"rater": rater, "item": item, "job": job, "answer": answer, "why": None, "ms": 1000, "at": at, "flipped": False})


BEFORE, AFTER, EDGE = "2026-12-22T10:00:00.000Z", "2026-12-23T09:00:00.000Z", "2026-12-23T01:42:26.500Z"  # EDGE: half a second after the stamp

INV_PAIRS = [pair("P01", "C2 vs C1", "invoicing", "carbon", "left", 1),
             pair("P02", "C2 vs C1", "invoicing", "carbon", "right", 2),
             pair("P03", "C2 vs C1", "invoicing", "shadcn", "left", 3),
             pair("P04", "C2 vs C2-flat", "invoicing", "shadcn", "right", 4),
             pair("P05", "C2 vs C1", "invoicing", "shadcn", "right", 5),  # P05 dropped by the exporter: not in the set
             pair("P06", "C2 vs C2-flat", "invoicing", "carbon", "left", 6),
             pair("P07", "C2 vs C2-flat", "invoicing", "carbon", "right", 7),
             pair("P08", "C4 vs C3", "invoicing", "shadcn", "left", 8)]
INV_ITEMS = [{"id": "a1", "kind": "pair", "pair": "P01"}, {"id": "a2", "kind": "pair", "pair": "P02"},
             {"id": "a3", "kind": "pair", "pair": "P03"}, {"id": "a4", "kind": "pair", "pair": "P04"},
             {"id": "a6", "kind": "pair", "pair": "P06"}, {"id": "a7", "kind": "pair", "pair": "P07"},
             {"id": "a8", "kind": "pair", "pair": "P08"},
             {"id": "c1", "kind": "catch", "correct": {"chase": "left"}}, {"id": "r1", "kind": "repeat", "repeat_of": "a1"}]
INV_RATINGS = [
    ans("AU", "a1", "overall", "right-1", BEFORE.replace("10:", "09:")),  # superseded by the next line
    ans("AU", "a1", "chase", "right-2", BEFORE),                          # a job pick: never read by the tally
    ans("AU", "a1", "overall", "left-2", BEFORE),   # P01, C2 left: C2 much better (+2), before the recap
    ans("AU", "a2", "overall", "left-1", EDGE),     # P02, C2 right: C1 better (-1), after (by half a second)
    ans("AU", "a3", "overall", "tie", BEFORE),      # P03: tie
    ans("AU", "a4", "overall", "right-2", AFTER),   # P04 (H3b), C2 right: C2 much better (+2), after
    ans("AU", "a6", "overall", "tie", BEFORE),      # P06 (H3b): tie, before
    ans("AU", "a7", "overall", "left-1", AFTER),    # P07 (H3b), C2 right: C2-flat better (-1), after
    ans("AU", "a8", "overall", "right-1", AFTER),   # P08 (C4 vs C3), C4 left: C3 better (-1): exploratory
    ans("AU", "c1", "overall", "left-1", AFTER),    # catch, correct left: right
    ans("AU", "r1", "overall", "right-1", AFTER),   # repeat of a1 (left-2): opposite side = same build: consistent
    ans("OT", "a1", "overall", "right-2", AFTER),   # another rater: counted, not analysed
]
TRI_PAIRS = [pair("P01", "C2 vs C1", "triage", "atlassian", "right", 1),
             pair("P02", "C2 vs C1", "triage", "atlassian", "left", 2)]
TRI_ITEMS = [{"id": "b1", "kind": "pair", "pair": "P01"}, {"id": "b2", "kind": "pair", "pair": "P02"},
             {"id": "c2", "kind": "catch", "correct": {"work": "right"}}, {"id": "r2", "kind": "repeat", "repeat_of": "b2"}]
TRI_RATINGS = [
    ans("AU2", "b1", "overall", "right-1", AFTER),  # P01, C2 right: C2 better (+1)
    ans("AU2", "b2", "overall", "left-2", AFTER),   # P02, C2 left: C2 much better (+2)
    ans("AU2", "c2", "overall", "tie", AFTER),      # catch: a tie is wrong
    ans("AU2", "r2", "overall", "tie", AFTER),      # repeat with a tie: not counted
]


def write_set(d: Path, name, pairs, items, ratings, raters=None):
    d.mkdir(parents=True)
    (d / "pairs.json").write_text(json.dumps({"plan": "x", "pairs": pairs}))
    (d / "manifest.json").write_text(json.dumps({"format": "critique-set/1", "set": name, "items": items}))
    (d / "blocks.json").write_text(json.dumps({"set": name, "raters": {"AU": {"eligible": False, "items": items}}}))
    (d / "ratings.jsonl").write_text("\n".join(ratings) + "\n")
    if raters is not None:
        (d / "raters.json").write_text(json.dumps(raters))
    return d


def set_args(d: Path, name, who):
    return ["--set", name, f"ratings={d / 'ratings.jsonl'}", f"blocks={d / 'blocks.json'}", f"manifest={d / 'manifest.json'}",
            f"pairs={d / 'pairs.json'}", who]


def quiet(fn, *a):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        fn(*a)
    return buf.getvalue()


tmp = Path(tempfile.mkdtemp(prefix="dme-test-tally-"))
try:
    # The author is marked NOT eligible in raters.json and blocks.json: the tally must not drop their picks (23e).
    inv = write_set(tmp / "inv", "inv-x", INV_PAIRS, INV_ITEMS, INV_RATINGS,
                    raters=[{"code": "AU", "author": True, "eligible": False}, {"code": "OT", "author": False, "eligible": True}])
    tri = write_set(tmp / "tri", "tri-x", TRI_PAIRS, TRI_ITEMS, TRI_RATINGS)
    args = set_args(inv, "inv-x", f"raters={inv / 'raters.json'}") + set_args(tri, "tri-x", "author=AU2")

    # Blind mode never reads a side.
    real = T.load_sides
    T.load_sides = lambda *_: (_ for _ in ()).throw(AssertionError("blind mode read a side"))
    try:
        text = quiet(T.main, args)
        check("blind: coverage line", "- C2 vs C1: 3 of 3 queued pairs have the author's overall pick (4 drawn, 1 not in the set)" in text, True)
        check("blind: no wins printed", "wins" in text.lower(), False)
    except AssertionError as e:
        bad.append(("blind mode", str(e), "no side read"))
    finally:
        T.load_sides = real

    out = tmp / "out"
    text = quiet(T.main, args + ["--unblind", "--out", str(out)])
    t = json.loads((out / "h3-tally.json").read_text())
    p = t["h3"]["pooled"]
    # H3 author picks: inv +2, -1, tie; tri +1, +2 -> untied 4, C2 wins 3, C1 wins 1, ties 1.
    check("pooled counts", (p["untied_n"], p["treatment_wins"], p["control_wins"], p["ties"]), (4, 3, 1, 1))
    near("pooled p = 5/16", p["p_one_sided"], 0.3125)
    check("pooled threshold at n=4", p["threshold"], None)
    # Wilson 3/4 by hand: centre (0.75 + 3.8415/8)/(1 + 3.8415/4) = 0.6275; half 1.96*sqrt(0.046875 + 0.060024)/1.9604 = 0.3269.
    near("Wilson lower", p["wilson95"][0], 0.3006)
    near("Wilson upper", p["wilson95"][1], 0.9544)
    check("decision", p["decision"], "not confirmed, not ruled out (middle band)")
    # Recap: before = a1 (+2), a3 (tie); after = a2 (-1, half a second after the stamp), b1 (+1), b2 (+2).
    b, a = t["recap_split"]["before"], t["recap_split"]["after"]
    check("recap before", (b["untied_n"], b["treatment_wins"], b["ties"]), (1, 1, 1))
    check("recap after", (a["untied_n"], a["treatment_wins"], a["control_wins"]), (3, 2, 1))
    check("per spec", {k: (v["untied_n"], v["treatment_wins"], v["ties"]) for k, v in t["per_spec"].items()},
          {"invoicing": (2, 1, 1), "triage": (2, 2, 0)})
    check("per system", {k: (v["untied_n"], v["treatment_wins"], v["ties"]) for k, v in t["per_system"].items()},
          {"atlassian": (2, 2, 0), "carbon": (2, 1, 0), "shadcn": (0, 0, 1)})
    # H3b author picks: +2 (P04), tie (P06), -1 (P07) -> untied 2, C2 wins 1, C2-flat wins 1, ties 1.
    hb = t["h3b"]["pooled"]
    check("H3b counts", (hb["untied_n"], hb["treatment_wins"], hb["control_wins"], hb["ties"]), (2, 1, 1, 1))
    near("H3b p = P(X >= 1 | 2) = 3/4", hb["p_one_sided"], 0.75)
    check("H3b threshold at n=2", hb["threshold"], None)
    # Wilson 1/2 by hand: centre (0.5 + 0.9604)/(1 + 1.9207) = 0.5; half 1.96*sqrt(0.125 + 0.2401)/2.9207 = 0.4055.
    near("H3b Wilson lower", hb["wilson95"][0], 0.0945)
    near("H3b Wilson upper", hb["wilson95"][1], 0.9055)
    check("H3b decision", hb["decision"], "not confirmed, not ruled out (middle band)")
    check("H3b recap split", {k: (v["untied_n"], v["treatment_wins"], v["ties"]) for k, v in t["h3b"]["recap_split"].items()},
          {"before": (0, 0, 1), "after": (2, 1, 0)})
    check("H3b per system", {k: (v["untied_n"], v["treatment_wins"], v["ties"]) for k, v in t["h3b"]["per_system"].items()},
          {"carbon": (1, 0, 1), "shadcn": (1, 1, 0)})
    check("H3b not in the exploratory block", sorted(t["exploratory"]), ["C4 vs C3"])
    e = t["exploratory"]["C4 vs C3"]
    check("exploratory C4 vs C3", (e["label"], e["untied_n"], e["treatment_wins"]), ("EXPLORATORY", 1, 0))
    check("H3b guard record", (t["unblind"]["h3b_items_in_queue"], t["unblind"]["h3b_items_without_overall_pick"],
                               t["unblind"]["h3b_reported"], t["unblind"]["force_partial_h3b"]), (3, 0, True, False))
    # Catches: c1 right, c2 tie = wrong -> 1 of 2, P(X >= 1 | 2) = 3/4. Repeats: r1 consistent, r2 has a tie.
    r = t["reliability"]
    check("catch", (r["catch"]["right"], r["catch"]["n"]), (1, 2))
    near("catch p vs chance", r["catch"]["p_vs_half_one_sided"], 0.75)
    check("repeat", (r["repeat"]["right"], r["repeat"]["n"], r["repeat"]["with_a_tie_not_counted"]), (1, 1, 1))
    check("other raters counted, not analysed", (t["other_raters"]["raters"], t["other_raters"]["picks"]), (1, 1))
    check("coverage inv-x", t["coverage"]["inv-x"]["C2 vs C1"], {"drawn": 4, "in_queue": 3, "picked": 3, "not_in_set": 1})
    check("not forced", t["unblind"]["force_partial"], False)
    picks = json.loads((out / "h3-picks.json").read_text())["picks"]
    check("picks oriented to the treatment", sorted((x["set"], x["pair"], x["score"]) for x in picks if x["author"]),
          [("inv-x", "P01", 2), ("inv-x", "P02", -1), ("inv-x", "P03", 0), ("inv-x", "P04", 2), ("inv-x", "P06", 0),
           ("inv-x", "P07", -1), ("inv-x", "P08", -1), ("tri-x", "P01", 1), ("tri-x", "P02", 2)])
    check("report states the decision", "**Decision:** not confirmed, not ruled out (middle band)." in text, True)
    check("report has an H3b section", "## H3b, registered test" in text and "WITHHELD" not in text, True)

    # H3b's own guard: drop the author's pick on a7 -> H3 still reported, H3b withheld everywhere.
    inv3 = write_set(tmp / "inv3", "inv-x", INV_PAIRS, INV_ITEMS, [l for l in INV_RATINGS if '"a7"' not in l],
                     raters=[{"code": "AU", "author": True}])
    args3 = set_args(inv3, "inv-x", f"raters={inv3 / 'raters.json'}") + set_args(tri, "tri-x", "author=AU2")
    out3 = tmp / "out3"
    text = quiet(T.main, args3 + ["--unblind", "--out", str(out3)])
    t3 = json.loads((out3 / "h3-tally.json").read_text())
    check("H3b withheld: no H3b figures", t3["h3b"], None)
    check("H3b withheld: H3 still decided", (t3["h3"]["pooled"]["untied_n"], t3["h3"]["pooled"]["treatment_wins"]), (4, 3))
    check("H3b withheld: guard record", (t3["unblind"]["h3b_items_without_overall_pick"], t3["unblind"]["h3b_reported"]), (1, False))
    p3 = json.loads((out3 / "h3-picks.json").read_text())["picks"]
    check("H3b withheld: no H3b pick written", [x["pair"] for x in p3 if x["contrast"] == "C2 vs C2-flat"], [])
    check("H3b withheld: report says so", "**WITHHELD:** 1 of 3 H3b items have no overall pick." in text, True)
    check("H3b withheld: no H3b pick in the report", "Recap split and per system" in text, False)
    # --force-partial-h3b: reported on P04 (+2) and P06 (tie), and logged.
    out4 = tmp / "out4"
    text = quiet(T.main, args3 + ["--unblind", "--force-partial-h3b", "--out", str(out4)])
    t4 = json.loads((out4 / "h3-tally.json").read_text())
    check("forced H3b counts", (t4["h3b"]["pooled"]["untied_n"], t4["h3b"]["pooled"]["treatment_wins"], t4["h3b"]["pooled"]["ties"]), (1, 1, 1))
    check("forced H3b logged", t4["unblind"]["force_partial_h3b"], True)
    check("forced H3b says so", "FORCED PARTIAL H3b" in text, True)
    check("forced H3b leaves H3's flag alone", t4["unblind"]["force_partial"], False)

    check("no specificity section without specific answers", ("exploratory_specific" in t, "more specific" in text), (False, False))

    # The specificity question (amendment 2026-12-24 item 4): the same two sets plus "specific" answers. H3, H3b and
    # every other figure are unchanged; the new section is oriented so + favours C2.
    inv5 = write_set(tmp / "inv5", "inv-x", INV_PAIRS, INV_ITEMS, INV_RATINGS + [
        ans("AU", "a4", "specific", "tie", AFTER)],  # P04 (C2 vs C2-flat): tie
        raters=[{"code": "AU", "author": True, "eligible": False}, {"code": "OT", "author": False, "eligible": True}])
    tri5 = write_set(tmp / "tri5", "tri-x", TRI_PAIRS, TRI_ITEMS, TRI_RATINGS + [
        ans("AU2", "b1", "specific", "tie", AFTER),       # superseded by the next line
        ans("AU2", "b1", "specific", "right-2", AFTER),   # P01, C2 right: C2 clearly (+2); overall was C2 better: agree
        ans("AU2", "b2", "specific", "right-1", AFTER),   # P02, C2 left: C1 slightly (-1); overall was C2 much better: disagree
        ans("AU2", "c2", "specific", "left-1", AFTER),    # a catch: not a pair, not read
        ans("OT2", "b2", "specific", "left-2", AFTER)])   # another rater: not read
    out5 = tmp / "out5"
    text5 = quiet(T.main, set_args(inv5, "inv-x", f"raters={inv5 / 'raters.json'}") + set_args(tri5, "tri-x", "author=AU2")
                  + ["--unblind", "--out", str(out5)])
    t5 = json.loads((out5 / "h3-tally.json").read_text())
    strip = lambda d: {k: v for k, v in d.items() if k not in ("unblind", "inputs", "exploratory_specific")}
    check("specific answers change no registered figure", strip(t5), strip(t))
    check("h3-picks.json unchanged", json.loads((out5 / "h3-picks.json").read_text())["picks"], picks)
    sp = t5["exploratory_specific"]
    c = sp["C2 vs C1"]
    check("specific C2 vs C1 counts", (c["label"], c["oriented_to"], c["picks"], c["untied_n"], c["treatment_wins"], c["control_wins"], c["ties"]),
          ("EXPLORATORY", "C2", 2, 2, 1, 1, 0))
    near("specific C2 vs C1 p = P(X >= 1 | 2) = 3/4", c["p_one_sided"], 0.75)
    check("specific C2 vs C1 distribution", c["distribution"],
          {"C2 clearly": 1, "C2 slightly": 0, "tie": 0, "other slightly": 1, "other clearly": 0})
    check("specific vs overall direction", c["same_direction_as_overall"], {"agree": 1, "n": 2})
    f = sp["C2 vs C2-flat"]
    check("specific C2 vs C2-flat: one tie", (f["picks"], f["ties"], f["untied_n"], f["distribution"]["tie"], f["same_direction_as_overall"]),
          (1, 1, 0, 1, {"agree": 0, "n": 0}))
    check("report labels it", "## EXPLORATORY: which is more specific to this product? (amendment 2026-12-24 item 4; + favours C2)" in text5, True)
    check("report line", "- C2 vs C1: C2 clearly 1, C2 slightly 0, tie 0, other slightly 1, other clearly 0; same direction as the overall pick on 1 of 2 (both untied)" in text5, True)

    # While H3b is withheld, a "specific" answer on an H3b item isn't reported either.
    inv6 = write_set(tmp / "inv6", "inv-x", INV_PAIRS, INV_ITEMS, [l for l in INV_RATINGS if '"a7"' not in l] + [
        ans("AU", "a4", "specific", "right-2", AFTER)], raters=[{"code": "AU", "author": True}])
    out6 = tmp / "out6"
    quiet(T.main, set_args(inv6, "inv-x", f"raters={inv6 / 'raters.json'}") + set_args(tri5, "tri-x", "author=AU2") + ["--unblind", "--out", str(out6)])
    t6 = json.loads((out6 / "h3-tally.json").read_text())
    check("specific on a withheld H3b item not reported", sorted(t6["exploratory_specific"]), ["C2 vs C1"])

    # The gate: drop the author's pick on b2 -> refused; with --force-partial, run and logged.
    tri2 = write_set(tmp / "tri2", "tri-x", TRI_PAIRS, TRI_ITEMS, [l for l in TRI_RATINGS if '"b2"' not in l])
    args2 = set_args(inv, "inv-x", f"raters={inv / 'raters.json'}") + set_args(tri2, "tri-x", "author=AU2")
    try:
        quiet(T.main, args2 + ["--unblind"])
        check("gate refuses a missing H3 pick", "ran", "refused")
    except SystemExit as ex:
        check("gate message", "1 of 5 H3 items" in str(ex), True)
    out2 = tmp / "out2"
    text = quiet(T.main, args2 + ["--unblind", "--force-partial", "--out", str(out2)])
    t2 = json.loads((out2 / "h3-tally.json").read_text())
    check("forced run logged", (t2["unblind"]["force_partial"], t2["unblind"]["h3_items_without_overall_pick"]), (True, 1))
    check("forced run says so", "FORCED PARTIAL RUN" in text, True)
    check("forced pooled n", t2["h3"]["pooled"]["untied_n"], 3)
    try:
        quiet(T.main, args2 + ["--force-partial"])
        check("--force-partial without --unblind refused", "ran", "refused")
    except SystemExit:
        pass

    # A wrong pairs.json (a set's manifest names a pair the file lacks) is refused.
    try:
        quiet(T.main, set_args(inv, "inv-x", "author=AU")[:5] + [f"pairs={tri / 'pairs.json'}", "author=AU"])
        check("wrong batch refused", "ran", "refused")
    except SystemExit as ex:
        check("wrong batch message", "aren't in pairs.json" in str(ex), True)
    # raters.json with no author is refused (the author must be named, never guessed).
    (tmp / "noauth.json").write_text(json.dumps([{"code": "AU", "author": False}]))
    try:
        quiet(T.main, set_args(inv, "inv-x", f"raters={tmp / 'noauth.json'}"))
        check("no author refused", "ran", "refused")
    except SystemExit:
        pass
finally:
    shutil.rmtree(tmp)

for name, got, want in bad:
    print(f"FAIL {name}\n  got:  {got!r}\n  want: {want!r}")
print(f"{'FAILED' if bad else 'ok'}: {len(bad)} failing")
sys.exit(1 if bad else 0)
