# 2026-12-13: Pilot complete; first observations (exploratory, not verdicts)

**80/80 builds, all exit 0, no aborts, no exclusions.** Run as pre-registered, in 7 resumable segments of 100 minutes, one build at a time. Scored under the frozen v1.1 at build time; the v1.2 re-score is in progress (deviation note). Tables: `results/2026-12-13-pilot/summary-tests.md` (v1.1). The v1.2 and flip tables follow.

These are **pilot** numbers: n = 5 per arm, exploratory. Per the pre-registration, **no hypothesis is decided here**; H3/H3b are decided only by Phil's blind pairs in the full grid.

## Against my pre-registered expectations
- **Cost: $6.42 equivalent** for 80 builds (expected $5–8). Medians: C0 $0.02; C1/C2 $0.03–0.08; C3 $0.05–0.07; **C4 $0.14–0.23**. C4 runs about 100 turns against 20–30 for C1/C2, because of the review loop.
- **Headline correctness (v1.1): B pass rate 0.77–1.00** in every arm (expected ≥ 0.85; the lowest arms, Primer tokens C2-flat 0.83 and C4 0.77, are exactly where the v1.2 test gaps sit: handle rate 0.17). The v1.2 re-score will show how much of that was the test.
- **S-rule uptake, as expected and larger:** S3 (suggested quantity, semantics-only) is **+1.00 in every system and every contrast** (C2 − C1, C2-flat − C1, C4 − C3): 0/5 without the docs, 5/5 with them. S6 (a state word, not colour alone) is +0.6 to +1.0. **C2-flat transmits the facts as well as C2 does.** Whether the *reasons* add anything is a design-quality question (H3b), not an uptake one.

## Not expected: three findings worth the essay
1. **The semantics contradict themselves, and it shows.** S5 ("small changes don't nag") goes **down** with semantics in the Primer tokens arm (C2 − C1 = −0.80; C4 − C3 = −0.60). Those builds review *every* save, as the surfaces doc says ("one save for the whole count, after the review"). The product model's "small changes shouldn't nag" loses. That tension was logged before the pilot (shakedown note); here it is in the data. **A finding for design-memory: two rules in one design context can pull against each other, and agents follow the more procedural one.**
2. **A reviewer without product docs finds nothing.** C3's reviewer reported **0 BLOCKING on its first pass in 14 of 15 builds**, so the loop stopped at once. C4's reviewer, with the product docs, found 1–4 BLOCKING and ran all 3 passes in most builds. This bears on H4 ("a grader with no product model rewards polish"). Whether C4's extra passes improve the design is for the judge.
3. **Accessibility splits by system, not condition.** Primer arms: 0 serious/critical axe violations. shadcn arms: a median of 4–18, almost all `color-contrast` (84 hits; shadcn's default theme's muted text and badges). C0 (plain): 8, also contrast. Primer's violations are only structural (`region`, `landmark-one-main`: moderate). **The system's defaults decide contrast, whatever the docs say.**

## B4 confirm paths (gate condition)
No B4 pass used attempt (d). Paths: dialog 33, alertdialog 19, new button 15. Non-passes under v1.1: 7 handles (the header gap) and 6 fails, to be re-read under v1.2.

## Housekeeping
- The pilot batch is **647 MB** (1,530 PNGs), past the 50 MB-per-batch line in `docs/outputs.md`, and it was committed anyway. **The image policy needs deciding before the full grid** (release assets, or webp at reduced size). Raised with Phil.

## v1.2 re-score: done (80/80), and the five remaining non-passes are all test errors
`results/2026-12-13-pilot/summary-tests-v1.2.md`. **B handle rate 0.00 in every arm; B pass rate 0.94–1.00.** v1.1 → v1.2: **52 outcome changes, 0 B-rule pass → non-pass** (pre-committed rule 2 satisfied; full list in `summary-tests.md`).

Each of the five B-rule non-passes left under v1.2 was inspected on the live page **before any fix**:

| Build | Rule | v1.2 said | What the page actually does | Verdict |
|---|---|---|---|---|
| none C0 r02 | B5 | grouped: false | Correctly grouped by supplier, longest lead first, **then** a separate "Below reorder point but discontinued (not on any order)" section | **Test error.** B5's grouping check counts discontinued products, which B5 itself says "may be present or absent" |
| primer-tokens-html C3 r03 | B5 | grouped: false | Same pattern: correct groups, then "Not listed because they are discontinued: …" | **Test error** (same cause) |
| primer-tokens-html C2 r03 | B4 | no confirming action | Inline review with a "Confirm" checkbox per flagged line, and "Save 1 count" enabled once ticked. Attempt (b) runs before (b2), and clicked **"Keep counting"** (weak confirm word "keep", not on the go-back list), which closed the review | **Test error** |
| shadcn C1 r02 | B2 (and B6 by cascade) | did not narrow | A "Look up" tab that shows **no products until you type**, then only the matches. B2's "visible set shrinks" can't shrink from zero | **Test error** |

**So every pilot build meets every headline correctness rule.** Correctness is at ceiling for this spec with Haiku, as in Sam Rose's harness. **The arms differ in semantics uptake and (to be judged) design quality, not in whether the page works.** That is itself a result for the essay: the existing-practice measure (does it work, is it on-system) can't separate these conditions.

**Next: test protocol v1.3** fixes the three bugs: B5 grouping ignores discontinued products; (b2) runs before (b) when confirmation checkboxes appeared, and "keep counting/editing" counts as going back; B2 accepts a search-first view (nothing shown, then only matches). Same process as before: a variant per bug, validation, an independent crit, then a re-score with all flips listed. The pilot's design-quality judging doesn't depend on any of this.
