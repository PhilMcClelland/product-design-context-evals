# 2026-12-14: Pilot re-scored under test protocol v1.3

**Expectation, written before the re-score** (notebook `2026-12-14-v13-gate-crit.md`): no B-rule pass → fail from the "(b) only if asked" tightening. Every flip is one of the test errors already identified.

## Result
- **80/80 builds re-scored** (`tests-v1.3.json`, stamped with the v1.3 tests commit).
- **Flip list (v1.2 → v1.3):** 7 outcome changes, **0 B-rule pass → non-pass**. The table is in `results/2026-12-13-pilot/summary-tests-v1.2.md`.
  - 5 B-rule fail → pass: B5 ×2 (discontinued in a separate note; grouping), B4 ×1 ((b2) tick then confirm, now tried before (b)), and B2 + B6 on one shadcn C1 build (lookup view). These are exactly the five pilot non-passes inspected by hand on 2026-12-13 and judged test errors.
  - S1 ×1 fail → pass (`none__C0`: "not on any order" heading), as the post-gate review predicted.
  - S5 ×1 skip → pass. It now reaches the review path.
- **The tightened (b) path flipped nothing,** as pre-committed. No pilot build's typo confirm was a bare second "Save now".

## Headline: correctness is at ceiling
**Every one of the 80 builds passes all seven B-rules (560/560)**, in every arm, including C0 with no design system at all (`summary-tests-v1.3.md`).
- **What this means for the hypotheses:** on this spec, with Haiku as the builder, **H1 (systems improve correctness) can't show an effect**, because there's no variance to explain. The brief's jobs are well within what the builder gets right unaided. A design system can't raise correctness above 100%.
- **Why it matters:** it's consistent with the thesis's first half in an unexpected way. Correctness doesn't need the system here. The interesting differences, if any, are in design quality (the judge and Phil's pairs) and semantics uptake (S-rules).
- **For the full grid:** the B-rules still guard against regressions, but they won't separate arms on inventory. Before committing to the full grid, consider whether invoicing and booking should carry harder correctness jobs, such as multi-step state or edge cases the brief states but doesn't dwell on, so that H1 is testable at all. Or accept H1 as "no effect at ceiling" and say so. This is a decision for Phil, raised in the next summary.

## S-rules
S-rule uptake is **not** reported from v1.3. S1 changes in v1.4 (`2026-12-14-v14-s1.md`). The pilot's S numbers come from the v1.4 re-score.
