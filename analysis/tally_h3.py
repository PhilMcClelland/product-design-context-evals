#!/usr/bin/env python3
"""The registered H3 tally (docs/prereg.md: "Unit, ties, raters, handles", amendments 2026-12-23, -23c, -23e).
Frozen before any pick was unblinded (tag analysis-frozen-h3).

Usage:
  python3 -I analysis/tally_h3.py --set <name> ratings=<f> blocks=<f> manifest=<f> pairs=<f> (raters=<f> | author=<code>)
                                  [--set ...] [--unblind [--force-partial]] [--out <dir>]

One --set per critique rating set (inv-3 for invoicing, tri-1 for triage):
  ratings   the critique export ratings.jsonl: {"rater", "item", "job", "answer", "at", ...}; `answer` is in the
            item's own orientation (A = left = pairs.json's left), one of left-2 left-1 tie right-1 right-2; `at` is
            an ISO-8601 UTC time. The latest answer per (rater, item, job) counts. Only job "overall" is read here.
  blocks    the critique export blocks.json ({"set", "raters": {code: {"items": [...]}}}); checked against the set name.
  manifest  the uploaded set's manifest.json (critique-set/1). The author's queue is every item in the set (critique
            gives the author the whole set in a fixed order), so the queue comes from here; only id, kind, pair,
            repeat_of and correct are read, never the screens.
  pairs     harness/draw_pairs.py's pairs.json for the set's batch (pair ids are per batch, so per set).
  raters    the critique export raters.json; only `code` and `author` are read (exactly one author per set). Or give
            author=<code> instead.

Without --unblind (blind mode) it prints coverage and the author's reliability disclosure only. It reads from
pairs.json nothing but each pair's id, contrast, spec and system (load_layout), so it can say how many H3 items have
an overall pick without learning a side.

With --unblind it first checks that every H3 item (a pair item whose pair is "C2 vs C1") in the author's queue has an
overall pick, and refuses otherwise, unless --force-partial is given; a forced run says so in its output and in the
JSON it writes. Only after that gate does it read which side was the treatment (load_sides). This is the only script
in analysis/ that reads treatment sides.

Rules applied (each from the prereg, cited in place):
  * The author's overall picks are the measure (23e). Eligibility is never read and vetting is never required for the
    author, so no author pick is dropped for eligibility. Other raters' picks are counted, not analysed (23e: a later,
    separately registered replication).
  * Direction only, ties dropped, every statistic recomputed on the untied n (prereg "Ties are dropped").
  * Registered test: exact binomial, one-sided, alpha 0.05, on C2 wins among untied H3 picks, invoicing and triage
    pooled. Threshold = the smallest k with P(X >= k | n, 1/2) <= 0.05 for the untied n (103 planned -> 61).
  * Decision: wins >= threshold -> "confirmed by the author's ratings"; else the upper 95% Wilson bound < 2/3 -> R1
    fires ("ruled out a 2/3 preference"); else "not confirmed, not ruled out" (prereg "Early looks and the middle band").
  * Per spec and per system: description only, never a decision ("Every rule is evaluated on all systems pooled").
  * Recap split (23, item 5): each counted overall pick is stamped before or after 2026-12-23T01:42:26Z by the `at` of
    the answer that counts (the latest); H3 is reported on each part with its own threshold, as a sensitivity check.
    Neither part is dropped.
  * Reliability disclosure (23e; judged on the overall pick per 23 item 4): catch accuracy (a tie is wrong) and swapped-
    repeat consistency (the two overall picks name the same build, i.e. opposite sides; a repeat where either pick is a
    tie isn't counted, as in analysis/vet_raters.py). Each against chance = 1/2, exact binomial one-sided.
  * Every other contrast (C2 vs C2-flat = H3b, C4 vs C3, C4 vs C2) is reported with the same statistics and labelled
    EXPLORATORY (23c). H3b's and R3's registered bars are shown for reference, not applied.

Outputs (--out, only with --unblind): h3-tally.json (every figure above, input sha256s, the unblind record) and
h3-picks.json (one row per counted overall pick, oriented so a positive score favours the contrast's treatment; read by
analysis/ordinal_h3.py).
"""
import argparse, datetime, hashlib, json, math
from fractions import Fraction
from pathlib import Path
from statistics import NormalDist

RECAP_STAMP = "2026-12-23T01:42:26Z"  # deploy of critique PR #180 (merge 3b3f507), prereg amendment 2026-12-23 item 5
H3 = "C2 vs C1"
ALPHA = Fraction(5, 100)
Z95 = NormalDist().inv_cdf(0.975)
SCORE = {"left-2": 2, "left-1": 1, "tie": 0, "right-1": -1, "right-2": -2}  # toward the left (A) build
# Registered bars for the exploratory contrasts, shown for reference only this round (amendment 2026-12-23c).
REFERENCE = {"C2 vs C2-flat": "H3b (deferred): registered bar 32 of 51 untied; R3 would fire if the upper Wilson bound < 0.64"}


# ---------- statistics ----------

def binom_sf(k: int, n: int) -> Fraction:
    """P(X >= k) for X ~ Binomial(n, 1/2), exact."""
    return Fraction(sum(math.comb(n, i) for i in range(max(k, 0), n + 1)), 2 ** n)


def threshold(n: int, alpha: Fraction = ALPHA):
    """Smallest k with P(X >= k | n, 1/2) <= alpha; None when no k qualifies (tiny n)."""
    for k in range(n + 1):
        if binom_sf(k, n) <= alpha:
            return k
    return None


def wilson(k: int, n: int, z: float = Z95):
    if n == 0:
        return None
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return [centre - half, centre + half]


def summary(scores: list[int], rule_bar=Fraction(2, 3)) -> dict:
    """Direction-only statistics for oriented scores (+ = treatment preferred)."""
    wins, losses = sum(s > 0 for s in scores), sum(s < 0 for s in scores)
    n = wins + losses
    k_needed = threshold(n)
    w = wilson(wins, n)
    return {"picks": len(scores), "ties": len(scores) - n, "untied_n": n, "treatment_wins": wins, "control_wins": losses,
            "share": wins / n if n else None, "p_one_sided": float(binom_sf(wins, n)) if n else None,
            "threshold": k_needed, "wilson95": w,
            "meets_threshold": k_needed is not None and wins >= k_needed,
            "upper_below_bar": w is not None and w[1] < float(rule_bar)}


def h3_decision(s: dict) -> str:
    if s["untied_n"] == 0:
        return "no untied picks: nothing to decide"
    if s["meets_threshold"]:
        return "confirmed by the author's ratings"
    if s["upper_below_bar"]:
        return "not confirmed; R1 fires (the data rule out a 2/3 preference)"
    return "not confirmed, not ruled out (middle band)"


def chance_test(right: int, n: int) -> dict:
    return {"right": right, "n": n, "share": right / n if n else None,
            "p_vs_half_one_sided": float(binom_sf(right, n)) if n else None, "wilson95": wilson(right, n)}


# ---------- inputs ----------

def sha256(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def latest_overall(lines) -> dict:
    """(rater, item) -> the latest overall answer record (file order; critique exports ORDER BY id)."""
    got = {}
    for line in lines:
        if line.strip():
            r = json.loads(line)
            if r.get("job") == "overall":
                got[(r["rater"], r["item"])] = r
    return got


def load_layout(pairs_path: Path) -> dict:
    """pair id -> {contrast, spec, system}. Deliberately keeps nothing that names a side or a run."""
    data = json.loads(pairs_path.read_text())
    return {p["id"]: {"contrast": p["contrast"], "spec": p["spec"], "system": p["system"]} for p in data["pairs"]}


def load_sides(pairs_path: Path) -> dict:
    """pair id -> True when the treatment build is on the left (A). Called only after the --unblind gate."""
    data = json.loads(pairs_path.read_text())
    out = {}
    for p in data["pairs"]:
        treat_cond = p["contrast"].split(" vs ")[0]
        if p["treatment_side"] not in ("left", "right"):
            raise SystemExit(f"tally_h3: pair {p['id']} has treatment_side {p['treatment_side']!r}")
        if p[p["treatment_side"]] != p["treatment"]:
            raise SystemExit(f"tally_h3: pair {p['id']}: treatment_side doesn't point at the treatment run")
        if f"__{treat_cond}__" not in f"__{p['treatment']}__":
            raise SystemExit(f"tally_h3: pair {p['id']}: treatment run isn't a {treat_cond} build")
        out[p["id"]] = p["treatment_side"] == "left"
    return out


def parse_set(tokens: list[str]) -> dict:
    name, kv = tokens[0], {}
    for t in tokens[1:]:
        k, _, v = t.partition("=")
        if k not in ("ratings", "blocks", "manifest", "pairs", "raters", "author") or not v:
            raise SystemExit(f"tally_h3: --set {name}: bad argument {t!r}")
        kv[k] = v
    missing = [k for k in ("ratings", "blocks", "manifest", "pairs") if k not in kv]
    if missing or ("raters" in kv) == ("author" in kv):
        raise SystemExit(f"tally_h3: --set {name} needs ratings= blocks= manifest= pairs= and exactly one of raters= / author=")
    return {"name": name, **kv}


def read_set(cfg: dict) -> dict:
    blocks = json.loads(Path(cfg["blocks"]).read_text())
    manifest = json.loads(Path(cfg["manifest"]).read_text())
    for what, got in (("blocks.json", blocks.get("set")), ("manifest.json", manifest.get("set"))):
        if got is not None and got != cfg["name"]:
            raise SystemExit(f"tally_h3: --set {cfg['name']}: {what} is for set {got!r}")
    if "author" in cfg:
        author = cfg["author"]
    else:
        authors = [r["code"] for r in json.loads(Path(cfg["raters"]).read_text()) if r.get("author")]
        if len(authors) != 1:
            raise SystemExit(f"tally_h3: --set {cfg['name']}: raters.json names {len(authors)} authors, need exactly 1")
        author = authors[0]
    items = {i["id"]: {k: i.get(k) for k in ("id", "kind", "pair", "repeat_of", "correct")} for i in manifest["items"]}
    overall = latest_overall(Path(cfg["ratings"]).read_text().splitlines())
    unknown = sorted({i for (_r, i) in overall if i not in items})
    if unknown:
        raise SystemExit(f"tally_h3: --set {cfg['name']}: {len(unknown)} rated items aren't in manifest.json (wrong manifest?)")
    layout = load_layout(Path(cfg["pairs"]))
    stray = sorted({i["pair"] for i in items.values() if i["kind"] == "pair" and i["pair"] not in layout})
    if stray:
        raise SystemExit(f"tally_h3: --set {cfg['name']}: manifest pairs {stray[:5]} aren't in pairs.json (wrong batch?)")
    return {"name": cfg["name"], "author": author, "items": items, "overall": overall, "layout": layout,
            "pairs_path": Path(cfg["pairs"]), "raters_in_set": sorted(blocks.get("raters", {})),
            "inputs": {k: sha256(Path(cfg[k])) for k in ("ratings", "blocks", "manifest", "pairs", "raters") if k in cfg}}


# ---------- blind-safe parts ----------

def coverage(s: dict) -> dict:
    """Per contrast: pairs drawn, pair items in the set (the author's queue), how many carry an author overall pick."""
    out = {}
    queued = {i["pair"]: iid for iid, i in s["items"].items() if i["kind"] == "pair"}
    for pid, lay in s["layout"].items():
        c = out.setdefault(lay["contrast"], {"drawn": 0, "in_queue": 0, "picked": 0, "not_in_set": 0})
        c["drawn"] += 1
        if pid in queued:
            c["in_queue"] += 1
            c["picked"] += (s["author"], queued[pid]) in s["overall"]
        else:
            c["not_in_set"] += 1  # export_rating_set dropped it: no job showable on both sides (reported, never rated)
    return out


def reliability(sets: list[dict]) -> dict:
    """The author's catch accuracy and swapped-repeat consistency on overall picks (amendments 23 item 4, 23e)."""
    right = n_catch = unreached_catch = 0
    consistent = n_rep = rep_with_tie = unreached_rep = 0
    for s in sets:
        a = s["author"]
        for iid, it in s["items"].items():
            if it["kind"] == "catch":
                wants = set((it["correct"] or {}).values())
                if len(wants) != 1:
                    raise SystemExit(f"tally_h3: catch {iid} names {len(wants)} correct sides")
                pick = s["overall"].get((a, iid))
                if pick is None:
                    unreached_catch += 1
                    continue
                n_catch += 1
                right += SCORE[pick["answer"]] * (1 if wants == {"left"} else -1) > 0  # a tie is wrong
            elif it["kind"] == "repeat":
                p2, p1 = s["overall"].get((a, iid)), s["overall"].get((a, it["repeat_of"]))
                if p1 is None or p2 is None:
                    unreached_rep += 1
                    continue
                s1, s2 = SCORE[p1["answer"]], SCORE[p2["answer"]]
                if s1 == 0 or s2 == 0:
                    rep_with_tie += 1
                    continue
                n_rep += 1
                consistent += (s1 > 0) != (s2 > 0)  # the repeat shows the builds swapped: same build = opposite side
    return {"catch": {**chance_test(right, n_catch), "not_reached": unreached_catch},
            "repeat": {**chance_test(consistent, n_rep), "with_a_tie_not_counted": rep_with_tie, "not_reached": unreached_rep}}


# ---------- the unblinded tally ----------

def gate(sets: list[dict], force_partial: bool) -> dict:
    missing = 0
    queued = 0
    for s in sets:
        for iid, it in s["items"].items():
            if it["kind"] == "pair" and s["layout"][it["pair"]]["contrast"] == H3:
                queued += 1
                missing += (s["author"], iid) not in s["overall"]
    rec = {"h3_items_in_queue": queued, "h3_items_without_overall_pick": missing, "force_partial": bool(force_partial and missing)}
    if missing and not force_partial:
        raise SystemExit(f"tally_h3: refusing to unblind: {missing} of {queued} H3 items in the author's queue have no overall "
                         "pick. Finish them, or rerun with --force-partial (logged in the output).")
    return rec


def picks(sets: list[dict]) -> list[dict]:
    """Every counted overall pick on a pair item, oriented: score > 0 favours the contrast's treatment."""
    rows = []
    for s in sets:
        sides = load_sides(s["pairs_path"])
        for (rater, iid), r in sorted(s["overall"].items()):
            it = s["items"][iid]
            if it["kind"] != "pair":
                continue
            lay, left_is_t = s["layout"][it["pair"]], sides[it["pair"]]
            raw = SCORE[r["answer"]]
            rows.append({"set": s["name"], "pair": it["pair"], "item": iid, "contrast": lay["contrast"], "spec": lay["spec"],
                         "system": lay["system"], "rater": rater, "author": rater == s["author"], "answer": r["answer"],
                         "treatment_left": left_is_t, "score": raw if left_is_t else -raw,
                         "at": r.get("at"), "recap": recap_part(r.get("at"))})
    return rows


def when(at: str) -> datetime.datetime:
    return datetime.datetime.fromisoformat(at.replace("Z", "+00:00"))


def recap_part(at):
    """'after' when the counted answer was made at or after the recap deploy; None when `at` is unusable."""
    if not stamp_ok(at):
        return None
    return "after" if when(at) >= when(RECAP_STAMP) else "before"


def stamp_ok(at: str) -> bool:
    try:
        datetime.datetime.fromisoformat(at.replace("Z", "+00:00"))
        return at.endswith("Z")
    except (AttributeError, ValueError):
        return False


def tally(sets: list[dict], force_partial: bool = False) -> dict:
    g = gate(sets, force_partial)
    rows = picks(sets)
    bad_at = [r["item"] for r in rows if r["author"] and not stamp_ok(r["at"])]
    if bad_at:
        raise SystemExit(f"tally_h3: {len(bad_at)} author picks lack an ISO-8601 UTC `at`; the recap split can't be made")
    mine = [r for r in rows if r["author"]]
    h3 = [r for r in mine if r["contrast"] == H3]
    pooled = summary([r["score"] for r in h3])
    out = {"unblind": {**g, "at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")},
           "h3": {"pooled": {**pooled, "decision": h3_decision(pooled)}},
           "recap_split": {}, "per_spec": {}, "per_system": {}, "exploratory": {},
           "reliability": reliability(sets),
           "other_raters": {"raters": len({(r["set"], r["rater"]) for r in rows if not r["author"]}),
                            "picks": sum(not r["author"] for r in rows),
                            "note": "not analysed: additional raters are a separate, pre-registered replication (amendment 2026-12-23e)"}}
    for part in ("before", "after"):
        s = summary([r["score"] for r in h3 if r["recap"] == part])
        out["recap_split"][part] = {**s, "decision_if_alone": h3_decision(s)}
    for key, dest in (("spec", "per_spec"), ("system", "per_system")):
        for v in sorted({r[key] for r in h3}):
            out[dest][v] = summary([r["score"] for r in h3 if r[key] == v])
    for c in sorted({r["contrast"] for r in mine} - {H3}):
        bar = Fraction(64, 100) if c == "C2 vs C2-flat" else Fraction(2, 3)
        out["exploratory"][c] = {**summary([r["score"] for r in mine if r["contrast"] == c], bar), "label": "EXPLORATORY",
                                 **({"reference": REFERENCE[c]} if c in REFERENCE else {})}
    out["coverage"] = {s["name"]: coverage(s) for s in sets}
    return {"tally": out, "picks": rows}


# ---------- report ----------

def pct(x):
    return "n/a" if x is None else f"{100 * x:.1f}%"


def ci(w):
    return "n/a" if w is None else f"{100 * w[0]:.1f}% to {100 * w[1]:.1f}%"


def line(label, s):
    p = "n/a" if s["p_one_sided"] is None else f"{s['p_one_sided']:.4f}"
    return (f"| {label} | {s['untied_n']} | {s['treatment_wins']} | {s['control_wins']} | {s['ties']} | {pct(s['share'])} | "
            f"{p} | {ci(s['wilson95'])} | {'none at this n' if s['threshold'] is None else s['threshold']} |")


HEAD = "| | Untied n | First-named arm wins | Control wins | Ties | Share | p (one-sided) | Wilson 95% | Needed |\n|---|---|---|---|---|---|---|---|---|"


def render(t: dict) -> str:
    h = t["h3"]["pooled"]
    u = t["unblind"]
    L = ["# H3 tally (unblinded)", ""]
    if u["force_partial"]:
        L += [f"**FORCED PARTIAL RUN:** {u['h3_items_without_overall_pick']} of {u['h3_items_in_queue']} H3 items had no overall pick.", ""]
    L += ["## H3, registered test (C2 vs C1, invoicing and triage pooled; the author's overall picks)", "", HEAD,
          line("Pooled", h), "", f"**Decision:** {h['decision']}.", "",
          "## Recap split (sensitivity, amendment 2026-12-23 item 5)", "", HEAD]
    L += [line(f"{p} {RECAP_STAMP}", t["recap_split"][p]) for p in ("before", "after")]
    L += ["", "## Per spec and per system (description only)", "", HEAD]
    L += [line(k, v) for k, v in t["per_spec"].items()] + [line(k, v) for k, v in t["per_system"].items()]
    r = t["reliability"]
    L += ["", "## Reliability disclosure (the author; overall picks; chance = 1/2)", "",
          f"- Catch pairs right: {r['catch']['right']} of {r['catch']['n']} (p vs chance {r['catch']['p_vs_half_one_sided']}; "
          f"{r['catch']['not_reached']} not reached)",
          f"- Swapped repeats consistent: {r['repeat']['right']} of {r['repeat']['n']} (p vs chance {r['repeat']['p_vs_half_one_sided']}; "
          f"{r['repeat']['with_a_tie_not_counted']} with a tie not counted, {r['repeat']['not_reached']} not reached)",
          "", "## EXPLORATORY contrasts (amendment 2026-12-23c: not confirmatory this round)", "", HEAD]
    L += [line(c, v) for c, v in t["exploratory"].items()]
    L += [f"- {c}: {v['reference']}" for c, v in t["exploratory"].items() if "reference" in v]
    L += ["", f"Other raters: {t['other_raters']['raters']} ({t['other_raters']['picks']} picks), {t['other_raters']['note']}.", ""]
    return "\n".join(L)


def render_blind(sets: list[dict]) -> str:
    L = ["# H3 tally, blind mode (no side read)", ""]
    for s in sets:
        L.append(f"## Set {s['name']}")
        for c, v in sorted(coverage(s).items()):
            L.append(f"- {c}: {v['picked']} of {v['in_queue']} queued pairs have the author's overall pick "
                     f"({v['drawn']} drawn, {v['not_in_set']} not in the set)")
        L.append("")
    r = reliability(sets)
    L += ["## Reliability disclosure (blind-safe)", f"- Catch pairs right: {r['catch']['right']} of {r['catch']['n']}",
          f"- Swapped repeats consistent: {r['repeat']['right']} of {r['repeat']['n']}", ""]
    return "\n".join(L)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--set", action="append", nargs="+", required=True, dest="sets")
    ap.add_argument("--unblind", action="store_true")
    ap.add_argument("--force-partial", action="store_true")
    ap.add_argument("--out")
    a = ap.parse_args(argv)
    if a.force_partial and not a.unblind:
        raise SystemExit("tally_h3: --force-partial only means something with --unblind")
    cfgs = [parse_set(t) for t in a.sets]
    if len({c["name"] for c in cfgs}) != len(cfgs):
        raise SystemExit("tally_h3: a set is given twice")
    sets = [read_set(c) for c in cfgs]
    if not a.unblind:
        print(render_blind(sets))
        return
    res = tally(sets, a.force_partial)
    res["tally"]["inputs"] = {s["name"]: s["inputs"] for s in sets}
    if a.out:
        out = Path(a.out)
        out.mkdir(parents=True, exist_ok=True)
        (out / "h3-tally.json").write_text(json.dumps(res["tally"], indent=1) + "\n")
        (out / "h3-picks.json").write_text(json.dumps({"unblind": res["tally"]["unblind"], "picks": res["picks"]}, indent=1) + "\n")
    print(render(res["tally"]))


if __name__ == "__main__":
    main()
