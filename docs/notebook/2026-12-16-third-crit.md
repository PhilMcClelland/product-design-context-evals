# Third crit and its fixes (2026-12-16, before the invoicing batch)

A third fresh adversarial reviewer read the public mirror, ran the batch and pair plans on fake data and checked the arithmetic (thresholds, power and intervals all confirmed). Findings and what changed:

- **Tests not frozen; batch stamped "tests v1.0".** rc5 validated 41/41 (results now published); rc6 (one B3 fix) is validating; v1.1 is frozen and tagged before any build. `run_batch.py` now stamps v1.1.
- **H3 and R1 contradicted each other at 59–66/100, and R1 as a point estimate fired by chance.** R1 now fires only when the upper 95% Wilson bound is below 2/3 (≤ 57/100; ≤ 27/51 early), which can't co-occur with H3 passing (≥ 59).
- **H3's second half unspecified and on a different skill version.** Skill pinned at b074161 for all H3 pairs; issue triage registered (4 systems, C1/C2 at 13 per system, 52 pairs); invoicing preferences aren't tallied until issue triage's content is frozen; no rewrite mid-test.
- **`draw_pairs.py` aborted on one missing build and ignored exclusions.** Now skips excluded runs, pairs failed-but-valid builds, records shortfalls (tested: one missing, one excluded → 94 pairs, two shortfalls).
- **Wiggle room:** ties (proportion of untied picks), handles (= not passing), "contested" (a label; Phil's picks decide), R2's role (diagnoses why R1 fired), R4's "incomplete" (ABSENT only) now defined. R5 (15 pairs, near coin-flip) made report-only.
- **A1 called primary without a test:** now a harm check reported with its interval; H3 and H3b each at α 0.05, uncorrected, stated.
- **Contradictions across documents:** superseded decision rows marked; score-sheet independence amended in place with a dated note.
- **Auditability:** the original 2026-12-12 pre-registration is published verbatim (`docs/prereg-original-2026-12-12.md`); the public commit is tagged before the batch.
- **Disclosures added:** pilot test-error reclassifications not blind to arm; judge validity is agreement with these raters, not users; builds recur across contrasts; C2-struct unpaired (H3c uptake-only); one builder model (Haiku), named on the front page.
- **Presentation:** the front page's "a third" now shows both 3/9 (vs C1) and 12/24 (all context-vs-none pairs).
