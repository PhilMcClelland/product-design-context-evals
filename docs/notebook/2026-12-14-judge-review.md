# 2026-12-14: Judge review: FAIL before any counted judgment, and what's pre-declared now

The judge (`harness/judge.py`, rubric v1.0, Opus) had an adversarial review after a two-build trial and **before** the 80-build run. **Verdict: FAIL**, and rightly so.

**F1, blocking: the screenshots the judge relies on were missing in a way that correlates with condition.** In 13 of 80 pilot builds a judged state was "not reached" at capture time, although the hidden test for that state passed in 12 of them. The 7 missing typo-review screenshots (the state the rubric's P item weighs most) are all in **semantics arms** (C2, C2-flat, C4), and the 6 missing search screenshots are all in **C1/C3**. Cause: the pilot was captured at build time by the v1.1 `STATES` code, which reaches those states by older paths than B2/B4's later ones. The judge would have read "not reached" as "no review", which penalises exactly the arms that built one. **Fix:** `STATES` reuse B2's and B4's own flows (in test protocol v1.3), and all 80 pilot builds are **re-captured into a new folder** (the originals in `screens/` stay), with a flag recording whether screens and tests agree per run. **Only then** does judging run.

**Fixed in the judge now:**
- The model is pinned to `claude-opus-5-5` and verified per judgment.
- Cost and time are summed across retries.
- Captions are included in the prompt hash.
- The judge gets the AI-tells list **without** its design-memory provenance lines, and that file is covered by the lab-vocabulary guard too.
- Judge folders are cleaned up.
- The test-retest sample is drawn and written to `runs/2026-12-13-pilot/batch.md` before any counted judgment.
- The two trial judgments stay where they were written (`judge/opus-v1.0.json`), not counted. I first tried to move them to `judge/trial/`; `scripts/check_runs.py` refused the move, as it should (runs are never moved), so they were put back. Counted judgments are named `opus-v1.1`.

**Pre-declared now, before any counted judgment (finding S1: the rubric's school):** the rubric's G, P and D items use the **same vocabulary as the semantics docs** ("before → after", "grouping by supplier", "space before line before container", phases of work). "The judge sees no design docs" is true of *files*, not of *criteria*. So:
1. **Judge scores are a secondary measure for H3/H3b, and may lean toward the semantics arms.** Phil's blind pairs decide H3/H3b, as already pre-registered.
2. **S (sameness / AI tells) and the overall score are reported separately from G/P/D.**
3. If a judge effect on an item **vanishes in the pairwise judge or in Phil's pairs**, it's read as rubric compliance, not quality.
4. Whether to reword D and P in the brief's own terms (a rubric v1.1, before any counted judgment) is **Phil's call**: asked 2026-12-14.

Still to build before Phil's pairs are drawn: the **pairwise judge** promised in the rubric (same pairs as Phil, randomised order recorded).

## Phil's call: rubric v1.1, reworded in the brief's words (2026-12-14)
Phil chose to reword the rubric before any counted judgment. In v1.1 the items are **G. Structure** (does the layout make clear how the things on a screen relate?), **P. Fit to the tasks** (each job quoted from the brief: "mostly with the keyboard", "in one go", "confirmed before it's saved", "one order per supplier", part-timers "can't change any counts"), **D. The information shown** ("as the brief describes the shop and its data") and **S. Generic or specific**. A mechanical scan of the v1.1 table finds none of the semantics vocabulary ("before → after", grammar, phase, refine, commit, container, space-before-line, nested, surface, canonical, ledger, density, lead time). Frozen as `judge-rubric-v1.1`. The pre-declared safeguards above still apply.
