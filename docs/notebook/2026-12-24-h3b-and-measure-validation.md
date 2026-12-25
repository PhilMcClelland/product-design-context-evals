# 2026-12-24: H3b back in the frozen analysis, and the rule for validating cheap measures

Prereg amendment 2026-12-24 (after the independent methodology review) made H3b confirmatory again and required every cheap measure to agree with the author's picks before it may screen anything. This entry records the analysis changes and the pass rule, both written before any pick was tallied or unblinded. Nothing from the blind batches was opened: not `runs/2026-12-19-inv-batch-v3/`, not `runs/2026-12-22-tri-batch/`, no `batch-key.json` or their `pairs.json`, no rating export. Every test uses made-up data with hand-worked expected values.

## H3b in `analysis/tally_h3.py`
- **The test, as first registered.** Exact binomial, one-sided, α 0.05, on C2 wins among the author's untied C2-vs-C2-flat overall picks; threshold recomputed for the untied n (32 of 51 planned). No correction across H3 and H3b (prereg "What counts": separate claims, separate rewrites).
- **Decision.** At or over the threshold: confirmed by the author's ratings. Else, upper 95% Wilson bound under 0.64: R3 fires (25 of 51 or fewer at the planned n). Else the middle band (26 to 31 of 51). R3 is triggered again, since amendment 2026-12-24 reverses 2026-12-23c item 2 for H3b, and R3 depends only on H3b.
- **Its own guard.** H3b is reported only when every C2-vs-C2-flat item in the author's queue has an overall pick. If one is missing, the unblinded run still reports H3, but no H3b pick appears in the report, `h3-tally.json` or `h3-picks.json`; only the count left to rate. `--force-partial-h3b` reports on the picks made and is logged, as `--force-partial` is for H3. Withholding rather than refusing keeps H3's guard as it was.
- **Order risk, for Phil.** H3b's pairs come after H3's in inv-3, so unblinding H3 before H3b is finished means the last H3b picks are made knowing H3's result. The tally allows it and says so; HANDOFF asks to finish H3b first.
- **Description only.** H3b's recap split and per-system rows, like H3's.
- The review-loop contrasts stay in the exploratory block.

## The pass rule for `analysis/validate_measures.py` (fixed now, before any data)
Unit: a pair with an untied author overall pick. On each pair, a measure's better build is the one with the better value (direction fixed per measure in the script); equal values leave the pair out of that measure. A measure may screen later rungs only if, pooled over all released pairs:
1. it separates at least 20 pairs;
2. the share of separated pairs where its better build is the author's pick has a 95% Wilson lower bound above 0.5;
3. Cohen's κ between its side and the pick's side, both coded treatment or control, is at least 0.2 (undefined fails; a measure that always names one arm gets κ 0 and fails).

Why each part:
- **Coding by arm** is the important choice. If C2 wins most pairs, a measure that always favours C2 agrees with most picks while saying nothing about which build a person prefers. The D-rules are the obvious case, because C2 is told them. With both sides coded by arm, that agreement counts as chance, so κ rises above zero only when the measure tracks the pick past the arm pattern. The worked example has a measure at 18 of 25 (Wilson lower bound 0.524) that fails on κ = 0.
- **0.2** is the bottom of "fair" (Landis and Koch). A screen only decides where rating time goes, and the next study's rated sample checks it again, so it needs less than the judge's 0.4, which would be reported as evidence.
- **20 pairs**: below that, κ and the interval swing too much to trust.
- **No multiplicity correction** across the 12 measures. On the interval alone, a null measure passes about 2.5% of the time, so up to one null set in four would pass something (less in practice, since the trace measures move together). The κ floor and the minimum cut that, and a passing measure is named and checked again in the next registration. Stated now so it can't be argued after the fact.
- **Frozen list** (amendment item 3): completion by tests, by eye and by navigator; D-rule share; contrast-failing screen share; inline dialogs; the inline closable side panel add-on; builder turns, tool calls, gate resumes, wall time, equivalent cost. Unknown names are refused. The model judge keeps its own registered κ ≥ 0.4 rule.
- **Unblind gate.** It refuses a picks file without the `unblind` record that only `tally_h3.py --unblind` writes, and reads pairs.json run names only after that check.

Expected results: none. No measure has been compared with any pick.

## Open
- The `{run id: value}` input files come from each measure's own output plus the batch key. They're built on unblinding day; no assembler exists, since one couldn't be tested without opening blind data.
- The specificity tally landed on dev at the same time ([2026-12-24 specific question](2026-12-24-specific-question.md)) and is part of the v2 freeze. Merged here with one change: while H3b is withheld, "specific" answers on C2-vs-C2-flat items are left out too, so they can't leak a partial H3b direction. TEMPLATE.md's specificity section points at it.

## Tests
`analysis/test_tally_h3.py` (H3b decisions at 32, 31, 26 and 25 of 51 and at 9 and 8 of 10; a worked H3b tally; the withheld and forced cases) and the new `analysis/test_validate_measures.py` (a measure that passes, one that fails on κ, one that fails on agreement, one with too few pairs; set-keyed pair ids; the gate, frozen names and value types). Mutation checks: R3's bar at 2/3, the H3b guard disabled, and a measure's direction flipped each made a file fail.
