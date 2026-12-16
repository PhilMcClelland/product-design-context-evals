# 2026-12-14: Pilot blind pairs, pre-registered before the draw

**Status:** written before any pair is drawn. The pilot is exploratory (pilot pre-registration): these pairs calibrate the judges against Phil and estimate effect sizes. No verdict on H3/H3b comes from them.

## Design
- **Within one system and one spec, never across** (score-sheet rule 7). Spec: inventory. Systems: primer-react, primer-tokens-html, shadcn (C0/`none` has no pair partner).
- **Each build appears in at most one pair** (§E independence). With 5 reps per cell, the C2 builds are split between the two C2 contrasts:

| Contrast | Question | Pairs per system | Total |
|---|---|---|---|
| C2 vs C1 | H3: do semantics help? | 3 | 9 |
| C2 vs C2-flat | H3b: does the structure/reasons matter, or only the facts? | 2 | 6 |
| C4 vs C3 | H5-ish: semantics under the verification loop | 5 | 15 |
| | | **10** | **30** |

- **The draw** (`harness/draw_pairs.py`, seed recorded in the output): per system, shuffle the 5 C2 reps and give the first 3 to C2-vs-C1, the last 2 to C2-vs-C2-flat; shuffle the C1 reps and take 3, shuffle the C2-flat reps and take 2; pair C4 and C3 reps by two independent shuffles. Left/right is a coin flip per pair, recorded. Pair order is shuffled across systems and contrasts so Phil doesn't see a system's pairs in a block.
- **Drawn from all builds** (no survivor bias). All 80 pilot builds rendered, so no "did not render" frames are expected; if a state isn't reached it is shown as "not reached", same as the judge.
- **What Phil sees:** the brief, then per pair the six judged screenshots side by side (re-captured, `screens-v1.3/`), with the judge's neutral captions. No system/condition names, no run ids, no file names that carry them. He picks left, right or tie, with an optional reason.
- **The pairwise judge** answers exactly the same pairs in exactly the same left/right order (rubric v1.1 decision: "which of these two pages better serves Dana, the staff and the part-timers?").

## Reported (no verdict)
- Per contrast: Phil's preference rate for the treatment (C2 / C2 / C4) with a 95% CI, ties reported.
- Judge–Phil agreement: pairwise judge vs Phil; absolute judge (higher overall wins, equal = tie) vs Phil.
- My viewing: I have looked at some pilot screenshots during the judge review. The draw is seeded and mechanical, so that can't steer which builds are paired.

## Addendum before any pilot rating (2026-12-14, Phil approved)
- **The question on the buttons now matches the pre-registered one:** "Left/Right serves them better", not "is better". The header already asked "Which page better serves Dana, her staff and the part-timers?". The buttons are what the rater reads, and a bare "better" invites "prettier".
- **A secondary question, optional, pilot only:** "Which looks made for this shop rather than a template?" (left / same / right). It's never part of a decision rule. Its purpose is to see whether "specific" and "serves them better" come apart, which is the thesis's central claim. If the two agree on nearly every pair, it's dropped from the full grid. Reported: agreement between the two answers, and the specific-rate per contrast.
- **Kept as is:** the primary question. It's the outcome that matters and the one H3's decision rule is defined on. A narrower question would point at the treatment, since Phil wrote the semantics.
- **Known limit, for the write-up:** the rater judges six still moments, not the page in use. The keyboard-driven count can't be felt from stills. The hidden tests cover whether the flows work; nothing yet measures how the flow feels. A recorded count flow per build is a possible full-grid addition.
- Phil tried the page on 3 demo pairs made from test-page screenshots. Nothing was saved, and no pilot build was shown.
