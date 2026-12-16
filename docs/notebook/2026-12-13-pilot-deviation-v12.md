# 2026-12-13: Pilot deviation, test protocol v1.2 developed during the pilot

**What happened:** segment 1 of the pilot (12 builds) produced three new handle and fail patterns, all in the **Primer tokens + HTML** arm. On the live pages, every one is a **test gap**, not a build defect:
1. **Location detection thrown off by a two-level header** (C2-flat, C4): the inputs are correctly named ("Balloon whisk, Shop floor" / "…, Back room"), but `rowInputs` appends the column-header text, and under an "On hand" header with "Floor | Back room" sub-columns (colspan), the header lookup is misaligned, so both inputs read as "back room". B3/B4 become handles, and B6 cascades to a handle. (The rc4 crit flagged colspan as minor; it isn't.)
2. **Search in a separate lookup view** (C3): the build opens in counting mode, and its search box (`type="search"`, "Search by product name or SKU") lives in another view. B2 looks only on first load, so it's a handle, not a pass.
3. **Confirmation by checkbox in a non-dialog review** (C2): an inline review region with a per-line "This count is right" checkbox, and Save disabled until it's ticked. The confirm attempts tick checkboxes only inside dialogs or in the product's *count* row. B4 fails.

**What I'm doing, and why it's a deviation:**
- The pilot keeps running under the **frozen v1.1** (pre-registered). Editing the tests in the main checkout mid-pilot would mix protocol versions across builds.
- **v1.2 is developed in a separate git worktree** (`<workdir>/v12`, branch `protocol-v1.2`), with a variant per new pattern (written by the variant author, who doesn't see the tests), validation, micro-tests and an independent crit.
- **After the pilot finishes**, every pilot build is re-scored offline under v1.2 (`rescore.py`, label `v1.2`); the original v1.1 `tests.json` is kept untouched in each run.
- **Reporting:** both v1.1 and v1.2 results are shown. **v1.2 is the primary score only if it passes validation and the crit.** The reason: the v1.1 gaps cluster in one system's arm, so v1.1 scores would understate that arm in ways that have nothing to do with design.
- This was not pre-registered. It's written here, during the pilot and before any pilot result is analysed, so the choice can't be fitted to the results.

What I expect: the three patterns will recur in later pilot builds, mostly in the tokens arm, where Haiku hand-builds its own controls.

## After the v1.2 crit (PASS, with should-fixes; all addressed in v1.2-rc2)
**What exactly was looked at before v1.2** (the crit asked for this to be stated): the per-build, per-rule **B-rule outcomes and evidence** of the 12 segment-1 builds, to find handles and fails, plus the live pages of the four affected Primer tokens + HTML builds. **No aggregate** (per arm, per condition, per hypothesis) was computed or looked at, and no S-rule or design-quality result was used.

**Pre-committed rules for the v1.1 → v1.2 re-score (written before it runs):**
1. **Every outcome that changes** between `tests.json` (v1.1) and `tests-v1.2.json` is listed: build, system, condition, rule, old → new, the confirm path or evidence, and the reason.
2. The v1.2 changes are meant to be **additive** (new ways to find a control or a confirmation), with two deliberate tightenings: (b2) needs a visible question, and B6 re-checks the lookup view. A **pass → non-pass flip** in B1–B7 is therefore either one of those tightenings working, which gets named, or unexpected, which gets investigated and reported. Neither is silently taken.
3. **Per-arm B-rule pass and handle tables are reported under both protocols**, whichever is primary.
4. v1.2 is primary only if its validation (including the new should-fail variants x9–x11) and micro-tests all pass.

**Crit fixes in rc2:** (b2) word-bounded labels and only after a visible question; B6 re-checks any view B2's navigation opened; snapshots of visible elements only (a pre-rendered hidden review counts as new); results stamped with `_protocol` (version and tests commit). The crit's 7 synthetic cases are now `harness/test_rules_v12.mjs` (7/7). Should-fail variants x9 (lookup search filters nothing), x10 (viewer edits in a list view), x11 (unrelated checkbox gates the save) were requested from the variant author.

## Expectation corrected after a run (x9), and the v1.2 gate review
- **x9 (lookup search filters nothing):** the expectation registered before the rc2 run was "B2 fail, everything else pass". The run gave **B2 fail and B6 fail**. I corrected the expectation to include B6 *after* seeing the result, and I'm recording that here. It is a wrong expectation, not a fitted one. B6 has required "Lookup (B2) still works" for the viewer since v1.0 (verbatim in the v1.0 and v1.1 acceptance text), and the code has always returned B2's non-pass as B6's outcome. A viewer whose search doesn't filter fails B6 by its own pre-existing definition. (The gate reviewer independently judged the correction justified.)
- **x10 (viewer edits behind a "Stock list" toggle)** was a real gap: B6 passed it. rc3 added viewer exploration of every view switch.
- **Gate review of rc3: PASS**, with three one-line fairness fixes landed in rc4: B6 view switches include `aria-current` and `<nav>` controls (Primer React's UnderlineNav emits `aria-current`; checked in the installed package, where SegmentedControl emits `aria-pressed`, already covered); (b2) accepts a broader confirmation vocabulary ("I have reviewed this count" failed); and inherited disabling (`<fieldset disabled>`) counts as not editable. All are pre-committed rule-2 changes: they can only flip non-pass → pass for correct builds, or catch a leniency.
