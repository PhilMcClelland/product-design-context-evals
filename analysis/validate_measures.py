#!/usr/bin/env python3
"""Do the cheap measures track the author's picks? (docs/prereg.md, amendment 2026-12-24 item 2.) Written, with its pass
rule, before any pick was unblinded; run only after.

Usage:
  python3 -I analysis/validate_measures.py <out>/h3-picks.json --pairs <set>=<pairs.json> [...]
                                           --measure <name>=<file> [...] [--json] [--out <file>]

  h3-picks.json  written only by `tally_h3.py --unblind`: the author's overall picks, oriented so score > 0 favours the
                 contrast's treatment. It must carry the `unblind` record; without it this script refuses, because the
                 batch isn't unblinded. Only the contrasts the tally released are in it (H3 always; H3b once its own
                 guard passed; the exploratory review-loop contrasts).
  --pairs        harness/draw_pairs.py's pairs.json for each rating set named in the picks (pair ids are per batch), to
                 find each pair's treatment and control run. Read only after the unblind check.
  --measure      one JSON object {run id: value} per measure and batch; the same name may be given once per batch.
                 Only the frozen measures below are accepted (amendment 2026-12-24 item 3: no new measures this round).
                 A run that is absent or null has no value; a pair with a missing value is counted as missing.

The frozen measures (name: type, which build is better, source):
  completion_tests        binary, true better   brief-level complete as the hidden tests score it (amendment 2026-12-21c)
  completion_byeye        binary, true better   the same with the blind by-eye verdicts applied (amendment 2026-12-21c)
  completion_navigator    binary, true better   every job the navigator was validated on passes 2 of 3 reps (2026-12-23b)
  d_rules                 share, higher better  share of the spec's D-rules passing, handle = not passing (prereg R2)
  contrast_screens        share, lower better   reached screens failing axe color-contrast / screens reached
                                                (analysis/contrast_failures.py; amendment 2026-12-23 item 3a)
  inline_dialogs          count, lower better   dialogs placed in the page's flow (amendment 2026-12-23 item 3b)
  inline_closable_panels  count, lower better   the add-on outside 3b's definition (amendment 2026-12-23 item 6)
  builder_turns, tool_calls, gate_resumes, wall_s, cost_usd
                          number, lower better  analysis/trace_efficiency.py (amendment 2026-12-23d)
The model judge isn't here: it keeps its own registered rule (reported only at kappa >= 0.4 against the human raters on
the same pairs, docs/judge/).

The pass rule, fixed before any data (docs/notebook/2026-12-24-h3b-and-measure-validation.md):
  Unit: a pair with an untied overall pick from the author. A tied pick can't agree or disagree, so it's left out.
  For each measure, on each such pair, the measure's better build is the one with the better value; equal values are
  a measure tie and the pair is left out of that measure's agreement (counted as "not separated"). Continuous measures
  are reduced to the same within-pair direction, so one rule covers every measure.
  A measure tracks the picks, and may be used to screen later rungs, only if all three hold, pooled over every pair:
    1. at least 20 pairs separated by the measure (below that, kappa and the interval are too loose to trust);
    2. the share of separated pairs where the measure's better build is the author's pick has a 95% Wilson interval
       whose lower bound is above 0.5;
    3. Cohen's kappa between the measure's side and the pick's side, both coded as treatment or control, is at least
       0.2. A measure that always names the same arm gets kappa 0 and fails; undefined kappa (the measure and the
       picks both always name the same arm) fails too.
  Why kappa coded by arm, and why both: if C2 wins most pairs, a measure that just favours C2 (the D-rules do: C2 is
  told them) agrees with most picks without saying anything about which build a person prefers. Coding both sides by
  arm puts that arm-level agreement into chance, so kappa is only above zero when the measure picks the preferred
  build within the arm pattern. 0.2 is the bottom of "fair" agreement (Landis and Koch); a screen only decides where
  rating time goes, and a later rated sample checks it, so it needs less than the judge's 0.4, which would be reported
  as evidence.
  Otherwise the measure doesn't screen; later rungs get a small rated sample (about 40 pairs) instead (item 2).
  Twelve measures are tested with no correction for multiplicity. On the interval alone each null measure passes about
  2.5% of the time, so up to about one null set in four would pass something by chance (less, since the trace measures
  move together). The kappa floor and the 20-pair minimum cut that, and a measure that passes is named in the next
  study's registration, which checks it again on that study's rated sample.
  Per contrast figures are description only, never a decision.

It reads no screens and no measures from the blind batches itself; whoever runs it after unblinding prepares the
{run id: value} files from each measure's own output and the batch key.
"""
import argparse, hashlib, json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kappa import cohen_kappa  # noqa: E402
from tally_h3 import wilson  # noqa: E402

MEASURES = {
    "completion_tests": ("binary", "higher"), "completion_byeye": ("binary", "higher"),
    "completion_navigator": ("binary", "higher"), "d_rules": ("share", "higher"),
    "contrast_screens": ("share", "lower"), "inline_dialogs": ("count", "lower"),
    "inline_closable_panels": ("count", "lower"), "builder_turns": ("number", "lower"),
    "tool_calls": ("number", "lower"), "gate_resumes": ("number", "lower"), "wall_s": ("number", "lower"),
    "cost_usd": ("number", "lower"),
}
MIN_SEPARATED = 20
KAPPA_FLOOR = 0.2


def check_value(name: str, run: str, v):
    if v is None:
        return None
    kind = MEASURES[name][0]
    if kind == "binary":
        if v in (True, False) or v in (0, 1):
            return int(bool(v))
    elif isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0 and (kind != "share" or v <= 1):
        return v
    raise SystemExit(f"validate_measures: {name} for {run}: {v!r} isn't a valid {kind}")


def load_measures(specs: list[str]) -> dict:
    """name -> {run: value}. Unknown names are refused (the measure set is frozen); a run given twice must agree."""
    out, shas = {}, {}
    for spec in specs:
        name, _, f = spec.partition("=")
        if name not in MEASURES:
            raise SystemExit(f"validate_measures: {name!r} isn't a frozen measure (amendment 2026-12-24 item 3); "
                             f"known: {', '.join(MEASURES)}")
        if not f:
            raise SystemExit(f"validate_measures: --measure {spec!r} needs name=file")
        data = json.loads(Path(f).read_text())
        if not isinstance(data, dict):
            raise SystemExit(f"validate_measures: {f} must be a JSON object {{run id: value}}")
        got = out.setdefault(name, {})
        for run, v in data.items():
            v = check_value(name, run, v)
            if run in got and got[run] != v:
                raise SystemExit(f"validate_measures: {name} gives {run} two values")
            got[run] = v
        shas.setdefault(name, []).append(hashlib.sha256(Path(f).read_bytes()).hexdigest())
    return out, shas


def load_picks(path: Path) -> tuple[dict, list[dict]]:
    data = json.loads(path.read_text())
    rec = data.get("unblind") if isinstance(data, dict) else None
    if not rec or not rec.get("at"):
        raise SystemExit("validate_measures: refusing: the picks file has no unblind record. Run "
                         "`tally_h3.py --unblind --out <dir>` first; measures are validated only after unblinding.")
    rows = [r for r in data["picks"] if r.get("author") and r["score"] != 0]
    return rec, rows


def load_runs(specs: list[str]) -> dict:
    """(set, pair id) -> (treatment run, control run). Called only after the unblind check."""
    out = {}
    for spec in specs:
        name, _, f = spec.partition("=")
        if not f:
            raise SystemExit(f"validate_measures: --pairs {spec!r} needs set=file")
        for p in json.loads(Path(f).read_text())["pairs"]:
            out[(name, p["id"])] = (p["treatment"], p["control"])
    return out


def validate(rows: list[dict], runs: dict, measures: dict) -> dict:
    lost = sorted({(r["set"], r["pair"]) for r in rows if (r["set"], r["pair"]) not in runs})
    if lost:
        raise SystemExit(f"validate_measures: picks on {lost[:5]} have no --pairs entry (wrong or missing pairs.json?)")
    res = {}
    for name in MEASURES:
        if name not in measures:
            continue
        vals, better = measures[name], MEASURES[name][1]
        m_side, p_side, by_contrast = [], [], {}
        missing = tied = 0
        for r in rows:
            t_run, c_run = runs[(r["set"], r["pair"])]
            vt, vc = vals.get(t_run), vals.get(c_run)
            if vt is None or vc is None:
                missing += 1
                continue
            if vt == vc:
                tied += 1
                continue
            ms = "treatment" if (vt > vc) == (better == "higher") else "control"
            ps = "treatment" if r["score"] > 0 else "control"
            m_side.append(ms)
            p_side.append(ps)
            c = by_contrast.setdefault(r["contrast"], [0, 0])
            c[0] += ms == ps
            c[1] += 1
        n, agree = len(m_side), sum(a == b for a, b in zip(m_side, p_side))
        w, k = wilson(agree, n), cohen_kappa(m_side, p_side)
        if n < MIN_SEPARATED:
            verdict = f"too few separated pairs to validate (fewer than {MIN_SEPARATED}): doesn't screen"
        elif w[0] > 0.5 and k is not None and k >= KAPPA_FLOOR:
            verdict = "tracks the picks: may screen"
        else:
            verdict = "doesn't track the picks: doesn't screen"
        res[name] = {"type": MEASURES[name][0], "better": better, "untied_picks": len(rows), "missing": missing,
                     "not_separated": tied, "separated": n, "agree": agree, "share": agree / n if n else None,
                     "wilson95": w, "kappa": k,
                     "measure_favours_treatment": m_side.count("treatment"), "pick_favours_treatment": p_side.count("treatment"),
                     "by_contrast": {c: {"agree": a, "separated": s} for c, (a, s) in sorted(by_contrast.items())},
                     "verdict": verdict}
    return res


def render(rec: dict, res: dict) -> str:
    L = ["# Do the cheap measures track the author's picks? (amendment 2026-12-24 item 2)", "",
         f"Unblinded {rec['at']}" + (" (FORCED PARTIAL H3 run)" if rec.get("force_partial") else "")
         + ("; H3b withheld, its pairs aren't here" if rec.get("h3b_reported") is False else "") + ".", "",
         f"Pass: at least {MIN_SEPARATED} separated pairs, Wilson 95% lower bound above 0.5, and kappa (by arm) at least {KAPPA_FLOOR}.", "",
         "| Measure | Better | Separated | Agree | Share | Wilson 95% | Kappa | Not separated | Missing | Verdict |",
         "|---|---|---|---|---|---|---|---|---|---|"]
    for name, v in res.items():
        share = "n/a" if v["share"] is None else f"{100 * v['share']:.1f}%"
        w = "n/a" if v["wilson95"] is None else f"{100 * v['wilson95'][0]:.1f}% to {100 * v['wilson95'][1]:.1f}%"
        k = "undefined" if v["kappa"] is None else f"{v['kappa']:.3f}"
        L.append(f"| {name} | {v['better']} | {v['separated']} | {v['agree']} | {share} | {w} | {k} | {v['not_separated']} | "
                 f"{v['missing']} | {v['verdict']} |")
    L += ["", "By contrast (description only):", ""]
    for name, v in res.items():
        parts = "; ".join(f"{c} {x['agree']} of {x['separated']}" for c, x in v["by_contrast"].items()) or "none separated"
        L.append(f"- {name}: {parts}")
    return "\n".join(L) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("picks")
    ap.add_argument("--pairs", action="append", required=True)
    ap.add_argument("--measure", action="append", required=True)
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--out")
    a = ap.parse_args(argv)
    rec, rows = load_picks(Path(a.picks))  # the unblind check comes first: nothing else is read before it passes
    measures, shas = load_measures(a.measure)
    res = validate(rows, load_runs(a.pairs), measures)
    doc = {"unblind": rec, "rule": {"min_separated": MIN_SEPARATED, "wilson_lower_above": 0.5, "kappa_floor": KAPPA_FLOOR},
           "measures": res, "inputs": {"picks": hashlib.sha256(Path(a.picks).read_bytes()).hexdigest(), "measures": shas}}
    if a.out:
        Path(a.out).write_text(json.dumps(doc, indent=1) + "\n")
    print(json.dumps(doc, indent=1) if a.json else render(rec, res))


if __name__ == "__main__":
    main()
