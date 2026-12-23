#!/usr/bin/env python3
"""Draw blind pairs for a batch, as pre-registered (docs/notebook/2026-12-14-pilot-pairs-prereg.md).

Usage: python3 -I harness/draw_pairs.py runs/<batch> --plan pilot [--seed N]
Writes runs/<batch>/pairs.json (refuses to overwrite: a draw is made once). Each pair gets an opaque id (P01…),
left/right runs, which side is the treatment, and the contrast. Nothing shown to a rater may come from this file
except the opaque id; rater tools read it to know which screenshots to show where.
"""
import json, random, secrets, sys
from pathlib import Path

PLANS = {
    # contrast name -> (treatment condition, control condition, pairs per system)
    "pilot": [("C2 vs C1", "C2", "C1", 3), ("C2 vs C2-flat", "C2", "C2-flat", 2), ("C4 vs C3", "C4", "C3", 5)],
    # Invoicing (registered 2026-12-16 before the batch, docs/prereg.md "Invoicing pair plan"): 17 per system for C2 vs C1
    # (51 toward H3's 103) and C2 vs C2-flat (51 decide H3b); 5 per system for C4 vs C3 (H5) and C4 vs C2 (exploratory). 132 pairs.
    "invoicing": [("C2 vs C1", "C2", "C1", 17), ("C2 vs C2-flat", "C2", "C2-flat", 17), ("C4 vs C3", "C4", "C3", 5),
                  ("C4 vs C2", "C4", "C2", 5)],
    # Issue triage (registered 2026-12-16 with the invoicing plan, docs/prereg.md "Issue-triage batch (registered now,
    # built later)"): C1 and C2 at 13 per system, 52 C2-vs-C1 pairs (H3's other 52 of 103). No other contrast.
    "triage": [("C2 vs C1", "C2", "C1", 13)],
}
PLAN_SYSTEMS = {"pilot": ["primer-react", "primer-tokens-html", "shadcn"], "invoicing": ["primer-react", "carbon", "shadcn"],
                "triage": ["primer-react", "atlassian", "carbon", "shadcn"]}
# Independence: "pilot" uses each build at most once in the whole draw; from "invoicing" on, at most once per contrast
# (each contrast's binomial test stays independent; a C2 build may appear in C2 vs C1 and in C2 vs C2-flat).
PER_CONTRAST = {"invoicing", "triage"}
PREREG = {"pilot": "docs/notebook/2026-12-14-pilot-pairs-prereg.md", "invoicing": "docs/prereg.md (Invoicing pair plan)",
          "triage": "docs/prereg.md (Issue-triage batch)"}


def main():
    batch = Path(sys.argv[1]).resolve()
    plan_name = sys.argv[sys.argv.index("--plan") + 1]
    plan, SYSTEMS = PLANS[plan_name], PLAN_SYSTEMS[plan_name]
    seed = int(sys.argv[sys.argv.index("--seed") + 1]) if "--seed" in sys.argv else secrets.randbelow(2**31)
    out = batch / "pairs.json"
    if out.exists():
        raise SystemExit(f"{out} exists; a draw is made once")
    rng = random.Random(seed)
    cells = {}
    for d in sorted(p for p in batch.iterdir() if (p / "manifest.json").exists()):
        m = json.loads((d / "manifest.json").read_text())
        if m.get("excluded"):  # integrity or token exclusions are dropped here too, as in analysis/summarize_batch.py
            continue
        cells.setdefault((m["spec"], m["system"], m["condition"]), []).append(d.name)
    pairs, used, shortfall = [], set(), []
    for spec in sorted({k[0] for k in cells}):
        for system in SYSTEMS:
            pools = {}  # condition -> shuffled list, consumed in order so each build is used at most once
            for _, treat, ctrl, n in plan:
                for c in (treat, ctrl):
                    if c not in pools:
                        pools[c] = sorted(cells.get((spec, system, c), []))
                        rng.shuffle(pools[c])
            for name, treat, ctrl, n in plan:
                if plan_name in PER_CONTRAST:  # fresh shuffled pools for each contrast
                    for c in (treat, ctrl):
                        pools[c] = sorted(cells.get((spec, system, c), [])); rng.shuffle(pools[c])
                    used = set()
                for k in range(n):
                    if not pools[treat] or not pools[ctrl]:
                        # A build that failed still has a manifest and is paired (the rater sees what it rendered, or a
                        # "did not render" frame); only excluded or never-started builds are missing. The shortfall is
                        # recorded, never filled from another cell (score-sheet rule 8: missing cells don't shrink silently).
                        shortfall.append({"spec": spec, "system": system, "contrast": name, "planned": n, "drawn": k})
                        break
                    t, c = pools[treat].pop(0), pools[ctrl].pop(0)
                    assert t not in used and c not in used
                    used |= {t, c}
                    left_is_treatment = rng.random() < 0.5
                    pairs.append({"spec": spec, "system": system, "contrast": name, "treatment": t, "control": c,
                                  "left": t if left_is_treatment else c, "right": c if left_is_treatment else t,
                                  "treatment_side": "left" if left_is_treatment else "right"})
    rng.shuffle(pairs)
    for i, p in enumerate(pairs, 1):
        p["id"] = f"P{i:02d}"
    out.write_text(json.dumps({"plan": sys.argv[sys.argv.index("--plan") + 1], "seed": seed,
                               "prereg": PREREG[plan_name],
                               "shortfall": shortfall, "pairs": pairs}, indent=1) + "\n")
    # counts only: a shortfall names a system and contrast, so its detail stays in pairs.json (blind batches)
    print(f"drew {len(pairs)} pairs (seed {seed}) -> {out}" + (f"; SHORTFALL in {len(shortfall)} cells (see pairs.json)" if shortfall else ""))


if __name__ == "__main__":
    main()
