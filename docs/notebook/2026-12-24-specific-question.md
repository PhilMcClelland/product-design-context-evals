# 2026-12-24: the specificity question on tri-1 (amendment 2026-12-24 item 4)

**Exporter.** `harness/export_rating_set.py --extra-question ID:TEXT` writes the manifest's `"questions"` list, which the critique site (codekettle `tools/critique`, PR "critique: optional second question") asks after the overall pick, on the same five-point A/B scale, as job id `specific`. The id must be job-shaped, not `overall`, not a job id, not repeated; the text is 1-200 characters and goes through the same blind check as the rest of the manifest. Without the flag the manifest is as before (no `questions` key), so inv-3 is untouched.

**tri-1 re-exported (not uploaded),** the 2026-12-23 command plus the question:
`export_rating_set.py ~/code/design-memory-evals/runs/2026-12-22-tri-batch --out <workdir>/tri-1-set --set tri-1 --tests tests.json --screens screens-tri1b --catch-dir docs/reviews/test-validation/tri-v1.1-catch-h2 --extra-question "specific:Which is more specific to this product?"`, gate on.
Coverage gate passed. 52 pairs, 10 repeats, 4 catch pairs, 1,286 images, 34 screens not reached (moves with the 10 random repeats), 0 pairs dropped, 1 extra question. Jobs asked unchanged: triage 44, work 48, Monday 52, support 40. The previous export is kept at `<workdir>/tri-1-set.pre-q2`.

**Tally.** `analysis/tally_h3.py` reports the author's `specific` answers on pair items after the unblind gate, oriented so + favours C2, per contrast: direction-only statistics, the five-point distribution, and agreement in direction with the overall pick on the same item. Labelled EXPLORATORY, no decision. It reads nothing the H3/H3b figures use; the worked example checks that adding `specific` rows leaves every other figure and `h3-picks.json` identical. `analysis/vet_raters.py` needs no change: catches and repeats read the overall pick when it exists, and `specific` only ever follows one.

