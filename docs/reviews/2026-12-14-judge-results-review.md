# 2026-12-14: Adversarial review of the pilot judge results (opus-v1.1 @ screens-v1.3)

**Scope.** 80 absolute judgments (`<run>/judge/opus-v1.1@screens-v1.3.json`), 8 test–retest repeats, 30 pairwise judgments (`pairwise/P??.opus-v1.1@screens-v1.3.json`). Read-only analysis of the JSON plus the prompts, `tests-v1.4.json`, `screens-v1.3/screens.json`, `cost.json`, and two screenshots opened to verify specific judge claims. Phil's pairs were not read or created; nothing was written outside this file. Per-arm numbers are in §2 below and nowhere else.

## Verdict: USABLE WITH CAVEATS

The absolute judge is clean (no leakage, pinned model, one prompt hash for all 80, no failed or retried judgments) but **does not discriminate**: 72 of 80 builds get overall 6 and the other 8 get 5. Nothing it produces can rank arms, and its test–retest "agreement" is mostly the ceiling. The pairwise judge does discriminate, very hard, and in one direction: it picks the treatment build in 29 of 30 pairs, and its reasons cite exactly the features the semantics docs prescribe. That is either a large real effect or a judge whose taste coincides with the treatment; the pilot can't tell them apart, and only Phil's pairs can. So: report the pairwise judge as a calibration input for Phil's pairs and the absolute scores as a near-constant, not as a design-quality measure. Do not use the absolute overall as headline score 2 for this pilot; the pre-declared fallback in the judge-review notebook (judge scores secondary, Phil's pairs decide) is what remains.

## Findings

### F1 (high): the absolute judge is at ceiling and carries almost no information
- Overall: 72 × 6, 8 × 5; mean 5.90, sd 0.30. No 1–4 and no 7 in 80 judgments, despite "Use the whole scale" in the prompt.
- Items: G {2: 54, 3: 26}, P {3: 64, 2: 16}, D {3: 60, 2: 20}, S {3: 70, 2: 10}. No 0s or 1s anywhere, and no `null` ("can't tell") in 320 item scores, although every judgment lists on average 4.2 `cant_tell` entries.
- The overall is effectively a P readout: r(P, overall) = 0.67; G 0.14, D 0.29, S 0.38.
- The same model, judging the same builds pairwise, writes "LEFT 4/7, RIGHT 5/7" (P06, P18) and "LEFT 5/7, RIGHT 5/7" (P01) for builds it had scored 6 and 6 absolutely. The 1–7 scale is not anchored: "6" means "good with a list of flaws", and 25 of 80 `overall_reason` strings are of the form "falls short of 7 because …".
- Why: the correctness floor is high (all 80 builds pass all seven B-rules in `tests-v1.4.json`; see F7), the builder is competent, and the rubric's P item lists five jobs that nearly every build visibly covers. The judge scores "every job served" = 3 and then has no room above it.
- **Caveat/fix:** report the absolute overall as a constant for this pilot, not as headline score 2. For the full grid either (a) re-anchor the scale with the judge asked to place each build against a fixed pair of reference pages, or (b) drop the absolute scale and use pairwise only (the rubric already allows "both"). Also enforce rule 1: if `cant_tell` names a job (keyboard flow) the P score for that job should not be 3 (see F4).

### F2 (high): the pairwise judge prefers the treatment in 29/30 pairs, and its reasons are the semantics' feature list
- Treatment preferred 29/30 (C2 vs C1: 9/9; C4 vs C3: 15/15; C2 vs C2-flat: 5/6, P16 is the exception). Ties: 0/30. Two-sided binomial P ≈ 3 × 10⁻⁸ against 50/50.
- Strength: 21 × 2, 8 × 1, 1 × 3 (P03). C2 vs C2-flat pairs are all strength 1 except P12; C4 vs C3 are 14 × strength 2.
- Reason vocabulary across the 30 reasons: "Suggested order" 28, "lead time" 29, "review" 28, "discontinued" 26, "Enter" 26, "was N" 21, "disabled" 22. In the absolute evidence these features appear in 15/15 C2, 15/15 C2-flat and 15/15 C4 judgments ("Suggested order") vs 5/15 C1 and 2/5 C0; "disabled until confirmed" 15/15, 15/15, 14/15 vs 1/15 C1. Each of these is a line in `specs/inventory/semantics/surfaces.md` or `product-model.md` (previous value beside the input; before → after; "Suggested order"; discontinued excluded; one save after review; Tab/Enter in shelf order). None of them is in the brief.
- What this means: the pairwise judge is, operationally, a detector of "did this build adopt the semantics' prescriptions". That is what a real H3 effect would look like too, so this is not evidence of a flaw. It is evidence that the judge cannot be used to *confirm* the semantics help, because its criteria for "serves Dana better" are the same as the treatment's. The notebook's pre-declared rule 3 ("if a judge effect vanishes in Phil's pairs, read it as rubric compliance") covers this, but note the symmetric risk: if Phil's pairs agree with the judge, the shared-taste explanation (rater wrote the semantics; judge and semantics share a model family's sense of good practice) is still open and must be stated.
- **Caveat/fix:** report judge–Phil agreement, never the judge's treatment rate on its own. For the full grid, add a control contrast the judge should *not* prefer (e.g. C2 vs a C2 with the canonical's features deliberately removed but the same look) to see whether it is reading features or quality. The Gemini judge subset would also help here: a different family with the same 29/30 would weaken the shared-taste story.

### F3 (medium): the absolute and pairwise judges disagree about whether these pairs are separable
- In 22 of 30 pairs the absolute judge gave both builds the same overall (6 = 6); the pairwise judge gave a tie in 0 of 30 and strength 2 or 3 in 22.
- Where the absolute judge did separate the pair (8 pairs), the pairwise pick agreed 7 times and disagreed once: **P02** (primer-tokens-html, C4 r02 vs C3 r01): absolute overall L6 (C3) R5 (C4), pairwise prefers RIGHT (C4) at strength 2. The pairwise reason praises C4's "was 30" hints and disabled-until-confirmed save; the absolute judgment of C4 r02 docks it for a cramped count table.
- So "absolute judge (higher overall wins) vs Phil" will be a tie on ~73% of pairs by construction. That agreement figure is uninformative and should be reported as such.

### F4 (medium): the P item is scored 3 while the judge says it can't see the keyboard job
- 62 of the 64 judgments with P = 3 list keyboard flow (tab order, Enter behaviour) in `cant_tell`. The brief says the count is done "mostly with the keyboard" and the rubric's anchor for 3 is "every job in the brief is well served". The judge applies "nothing visible gets in the way" = 3, which contradicts rule 1 ("can't tell is better than a guess") and is part of why P saturates.
- `null` was never used for any item in 80 judgments.
- **Fix:** the prompt should say explicitly that a job that cannot be assessed from stills caps the item at 2, or should split P into visible sub-jobs. Or capture the count flow (the notebook already names a recorded count flow as a possible full-grid addition).

### F5 (medium): a shared visual defect marks the semantics arms, and it is visible to any rater
- The judge reports a misaligned "Total" column header (header right-aligned, values sitting left of it under the "On hand" group) in 19 of 45 semantics-arm judgments (C2 5/15, C2-flat 9/15, C4 5/15) and in 0 of 35 non-semantics judgments (C0, C1, C3). It also comes up in 5 pairwise reasons (P02, P08, P16, P20, P29), each time as a flaw of the treatment side, and it did not change any pick.
- Verified by eye on `inventory__shadcn__C2-flat__haiku__r02/screens-v1.3/01-manager-initial.png`: the "Total" header sits above the state-word space, the numbers sit ~100 px to its left. The cause is the canonical `StockLevel` cell ("the total as a right-aligned number, then the state word", `canonical.md` line 8) inside a header that doesn't reserve the word's width.
- Why it matters: it's a treatment signature. Phil wrote the canonical and will recognise it; the README's "blinding hides the condition, not the design" caveat now has a concrete instance. It also means the semantics arms carry a real layout bug that the judge forgave (no G score below 2 cites it as decisive).
- **Caveat/fix:** state it in the write-up; fix the canonical before the full grid and log it; when Phil's reasons mention the Total column, note whether the pair was still picked for the treatment.

### F6 (medium): test–retest agreement is mostly the ceiling
- 8 repeats, same screenshot hashes and same prompt hash each time, all on `claude-opus-5-5`. Overall exact 7/8, within-1 8/8; G 6/8, P 7/8, D 6/8, S 6/8 exact; all 8/8 within-1. The one overall change: `inventory__shadcn__C3__haiku__r05` 5 → 6 (P 2 → 3, S 2 → 3).
- With 13 of the 16 repeat scores being 6, chance agreement is ~0.70 (κ ≈ 0.6 on these 8; using the full-run marginal of 90% sixes, chance agreement is 0.82 and κ ≈ 0.3). Item κ is lower: G flipped 3 → 2 twice.
- **Caveat:** report κ or at least chance-corrected agreement, not raw "7/8". It says the judge is stable, not that it is informative.

### F7 (low, context): the correctness axis is also at ceiling in v1.4
- `tests-v1.4.json`: B1–B7 pass in 80/80 builds (the earlier `batch.md` B-pass column and handles came from older protocol versions). Secondary S-rules do vary (S3 fails 35/80, S6 26/80, S4 15/80, S7 12/80, S1 9/80, S2 8/80).
- Not a judge problem, but it explains F1: H1's "correctness" has nothing to separate in this spec at n = 80 either. The spec may be too easy for Haiku with a system doc, which makes a design-quality ceiling likely whatever the judge.

### F8 (low): overall tracks screenshot height, direction ambiguous
- r(overall, screen-1 height) = −0.35; r(overall, mean height) = −0.38. The 8 fives average 3,676 px on screen 1 vs 2,775 px for the sixes. Axe counts (r = −0.02), cost (0.13), turns (0.06) and native dialogs (none captured in v1.3) do not track overall.
- The judge's own reasons for the fives often are "everything lives on one long page" (`primer-react__C1__r05`, 5,079 px; `primer-tokens-html__C1__r01`, `__r02`), which is a legitimate design criticism, so part of this is real. But a 1,280 × 5,079 image is downscaled roughly 3× before the model reads it, so row text in tall captures is less legible, and the judge may be reacting to that too.
- Two builds scroll inside a container, so the full-page capture is only the 800 px viewport: `inventory__primer-react__C3__haiku__r01` (all six screens 800 px; verified: 14 of 60 rows visible, no footer or Save state) and `inventory__shadcn__C2-flat__haiku__r05` (five of six). Both scored 6; the C3 one is the control in **P22** and lost. The judge did not remark on seeing only 14 rows.
- **Caveat/fix:** record capture height per screen in `screens.json` and report it beside the score; for inner-scroll pages capture the scroll container or expand it before the shot. Mention the height correlation in the write-up as a possible confound.

### F9 (low): leakage scan is clean; one vocabulary note
- Prompts: one hash for all 80 absolute judgments and one caption set (no "not reached", no dialog captions in v1.3). Pairwise prompt carries no lab vocabulary (`judge.LAB` guard ran). The filtered `ai-tells.md` keeps 50 of 55 lines; the dropped lines are the provenance/scanner ones. What remains still says "AI", "agent", "model" 13 times, so the judge knows the pages are agent-built. That is intended by the S item but worth stating.
- Evidence strings: no system or library names (no Primer, shadcn, GitHub, Radix, Tailwind, React, MUI), no condition labels, no "semantics", "reviewer", "canonical". The word "ledger" appears in 47/80 judgments; it comes from the kept ai-tells.md line ("lists, tables and ledgers where the data has that shape"), not from the semantics docs. No sign the judge inferred a system; `cant_tell` and evidence never speculate about tooling.
- Pairwise: left preferred 9/30 overall, but 9/10 when the treatment was left and 0/20 when it was right, so position cannot be separated from treatment here. No position bias is detectable, and none can be ruled out, because the treatment effect saturates the picks. The 20/10 split itself is a fair coin-flip outcome (P ≈ 0.10).

### F10 (low): no misreadings found against the hidden tests
- Every absolute judgment that mentions the typo check says one was shown; B4 passed in 80/80, consistent. Every mention of the viewer says no inputs/no save; B6 passed in 80/80. "Grouped by supplier" claims match B5 `grouped true` everywhere. Claims that discontinued items are listed for reorder (e.g. `primer-react__C1__r01`, `shadcn__C3__r01` via P01) match S1 failures. The "Total header" claim (F5) was verified by eye. The judge reads the stills accurately; the problem is scoring, not perception.
- One soft mismatch to be aware of: the judge sometimes counts "Save anyway" one-click dialogs as a weakness (9 C1 judgments, 3 C3) and "disabled until confirmed" as a strength, while B4 treats both as a pass. That's a design judgment, not an error, but it is the single most frequent reason the pairwise judge gives, and it is a semantics prescription (surfaces.md "Confirmation").

## Small numbers
- Costs: absolute judge $16.86 total ($0.21 and 34 s per build), pairwise $9.74 for 30 pairs.
- n = 5 per arm, n = 15 per condition pooled. With sd ≤ 0.55 and a 2-point scale in use, no arm difference here is distinguishable from noise; see §2.

## 2. Per-arm means (kept out of the reply text on purpose)
Overall 1–7, mean (sd) over n = 5, then G/P/D/S item means.

| System | Cond | Overall | G | P | D | S |
|---|---|---|---|---|---|---|
| none | C0 | 6.00 (0.00) | 2.4 | 3.0 | 2.4 | 3.0 |
| primer-react | C1 | 5.60 (0.55) | 2.4 | 2.6 | 2.2 | 2.8 |
| primer-react | C2 | 6.00 (0.00) | 2.2 | 2.8 | 3.0 | 2.6 |
| primer-react | C2-flat | 6.00 (0.00) | 2.2 | 3.0 | 2.8 | 3.0 |
| primer-react | C3 | 5.80 (0.45) | 2.6 | 2.8 | 3.0 | 3.0 |
| primer-react | C4 | 6.00 (0.00) | 2.2 | 2.8 | 2.8 | 2.8 |
| primer-tokens-html | C1 | 5.60 (0.55) | 2.4 | 2.2 | 2.8 | 2.6 |
| primer-tokens-html | C2 | 6.00 (0.00) | 2.0 | 2.8 | 2.8 | 2.8 |
| primer-tokens-html | C2-flat | 6.00 (0.00) | 2.0 | 3.0 | 3.0 | 3.0 |
| primer-tokens-html | C3 | 6.00 (0.00) | 2.6 | 3.0 | 3.0 | 2.8 |
| primer-tokens-html | C4 | 5.80 (0.45) | 2.6 | 2.6 | 2.8 | 3.0 |
| shadcn | C1 | 5.80 (0.45) | 2.6 | 2.8 | 2.6 | 2.8 |
| shadcn | C2 | 6.00 (0.00) | 2.2 | 3.0 | 2.8 | 3.0 |
| shadcn | C2-flat | 6.00 (0.00) | 2.0 | 2.8 | 2.8 | 3.0 |
| shadcn | C3 | 5.80 (0.45) | 2.2 | 2.6 | 2.6 | 2.8 |
| shadcn | C4 | 6.00 (0.00) | 2.6 | 3.0 | 2.6 | 3.0 |

Pooled by condition: C0 6.00 (n=5), C1 5.67 (sd 0.49, n=15), C2 6.00 (0.00), C2-flat 6.00 (0.00), C3 5.87 (0.35), C4 5.93 (0.26). By system: primer-react 5.88, primer-tokens-html 5.88, shadcn 5.92. All 8 fives are C1 (5), C3 (2) or C4 (1); none in C0, C2 or C2-flat. Reading anything into a 0.33-point gap on a scale the judge uses as binary, with n = 5, would be a mistake; the honest statement is "C1 got five of the eight 5s, and the judge otherwise gave everyone a 6". S by condition: C2-flat 15/15 threes, C4 14/15, C3 13/15, C2 12/15, C1 11/15, C0 5/5. The S item (the one the C3/C4 reviewer could be coached on) shows no C3/C4 advantage over C2-flat or C0, so there's no sign of score-sheet rule 6 circularity in S; the circularity risk is in P and the pairwise picks (F2), not S.

Pairwise by contrast (treatment picked / pairs): C2 vs C1 9/9, C2 vs C2-flat 5/6, C4 vs C3 15/15. Item picks: G right 17 / left 8 / tie 5; P 20/9/1; D 12/10/8; S 6/4/20 (S is a tie in two-thirds of pairs, so the "specific" question barely moves the pairwise judge either).

## What I did not check
- Phil's pairs (not rated yet, not read).
- Whether the pairwise judge's picks hold with left/right swapped (no reversed-order run exists). A reversed re-judge of the 30 pairs would settle position bias directly and is cheap (~$10).
- Gemini: not run for the pilot.
