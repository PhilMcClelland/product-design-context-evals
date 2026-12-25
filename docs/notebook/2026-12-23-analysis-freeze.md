# 2026-12-23: the H3 analysis froze before unblinding

The analysis code for this round is written, tested on made-up data only, and tagged `analysis-frozen-h3`. No pick was unblinded and nothing from the blind batches was read while writing it: `runs/2026-12-19-inv-batch-v3/`, `runs/2026-12-22-tri-batch/`, their `batch-key.json` and `pairs.json`, the rating-check folder and the critique exports were never opened. Every expected value in the worked examples comes from a literal, from docs/prereg.md, or from a closed form worked out by hand in the test's comments.

Why freeze now: the author's H3 tally will be the first preference result anyone sees. If the analysis were written afterwards, every choice in it (what counts as a tie, how the recap split is stamped, which model gives the strength figure) could drift toward the answer. With the tag in place, the tally that gets reported is the one this commit runs.

## Re-frozen 2026-12-24 as `analysis-frozen-h3-v2`
Prereg amendment 2026-12-24 made H3b confirmatory again and required cheap measures to agree with the author's picks before screening. Both change what the frozen code must report, so `tally_h3.py` gained H3b as a confirmatory output with its own guard, `validate_measures.py` was added, and TEMPLATE.md gained an H3b section. The new commit is tagged `analysis-frozen-h3-v2`; `analysis-frozen-h3` stays where it was. Why that's allowed: the amendment and the code change are outcome-blind. No pick had been tallied or unblinded, and nothing from the blind batches was opened. Details: [2026-12-24 entry](2026-12-24-h3b-and-measure-validation.md). The reported tally is the one `analysis-frozen-h3-v2` runs.

## What froze
- `analysis/tally_h3.py`: the registered test. Per rating set it takes the critique export (`ratings.jsonl`, `blocks.json`, `raters.json` or an author code), the uploaded set's `manifest.json` (the author's queue is the whole set) and the batch's `pairs.json`. Blind mode prints coverage and the author's reliability only, and reads nothing from `pairs.json` but each pair's id, contrast, spec and system. `--unblind` refuses unless every H3 item in the author's queue has an overall pick; `--force-partial` runs anyway and records it in the output and in `h3-tally.json`. Only after that check does it read treatment sides. It writes `h3-picks.json` (oriented picks) for the ordinal script.
- `analysis/ordinal_h3.py`: cumulative logit with symmetric cut points, a pair random effect only when some pair has more than one pick, and a Bradley-Terry check with a position term. Hand-written in the standard library: neither statsmodels nor scipy is installed on the machine holding the ratings, and statsmodels' ordinal model has no random effects anyway.
- `analysis/trace_efficiency.py`: builder turns, tool calls, gate resumes, wall time and equivalent cost per build, medians with seeded bootstrap intervals by arm, refused per arm on a batch that costs.py would also refuse.
- `docs/results/TEMPLATE.md`: the report skeleton, blanks only. `ai_tells.py --strict` now covers `docs/results` in CI.
- CI runs the three new worked-example files (`.github/workflows/checks.yml`).

## Choices made here that the prereg left open
Each was decided before any result exists, so none is chosen for its effect.
1. **The recap stamp** is read from the `at` of the overall answer that counts (the latest one). An overall pick revised after 01:42:26Z counts as after. Times are compared as datetimes, not strings: "01:42:26.500Z" sorts before "01:42:26Z" as text.
2. **Reliability chance level is 1/2** for both checks (a rater naming a side at random), tested with an exact one-sided binomial. A tie on a catch is wrong (as registered). A swapped repeat where either overall pick is a tie isn't counted, the same as `vet_raters.py`.
3. **Catches use the overall pick only.** `vet_raters.py` falls back to job picks when there's no overall pick; for the author that can't happen on a finished item (critique requires the overall pick), so the disclosure is on overall picks, as asked, and catches without one are listed as not reached.
4. **The author is named, never guessed**: exactly one `author: true` row in `raters.json`, or `author=<code>`. Eligibility is never read, so no author pick can be dropped for it.
5. **Per spec and per system** rows are description only. They carry no decision.
6. **The ordinal scale drops a level nobody used** (no ties: the middle cut is 0; no "much better": one cut pair), because that cut point's estimate would otherwise run to infinity. If every untied pick favours one side, the script says the model isn't estimable rather than printing a number.
7. **The ordinal figure is P(C2 preferred, ties excluded)**, averaged over pairs, so it sits on the same scale as the binomial share.
8. **Builder effort excludes the reviewer.** `review-*` and adversary invocations are another agent's; `build`, `gate-*` and `fix-*` are the builder's. Tool calls are counted from `transcript.jsonl` plus each `resume.jsonl` and `fix.jsonl`.

## Open item for the unblinding step
`trace_efficiency.py` and `costs.py` unlock per-arm figures through `pipeline_view.labels_allowed`, which knows about an `unblinded` marker and the old local `*-pairs.jsonl` ratings, not critique ratings. After the H3 tally, someone has to decide how a critique-rated batch is marked unblinded (for example, a record written when `tally_h3.py --unblind` runs), and record it here. Until then both scripts stay pooled-only on the blind batches, which is the safe failure.

## Tests
`analysis/test_tally_h3.py`, `analysis/test_ordinal_h3.py` and `analysis/test_trace_efficiency.py` pass locally alongside the existing analysis tests. A mutation check (flipping the treatment orientation in the tally; dropping the tie band in the ordinal model) made each file fail.
