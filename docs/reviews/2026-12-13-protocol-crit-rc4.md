# Adversarial crit: test protocol v1.1-rc4 (2026-12-13)

**Reviewer:** a fresh agent on a different model, read-only. It reproduced its main finding with a Playwright micro-test on a synthetic 58-row page. **Verdict: FAIL.**

## BLOCKING: fixed (rc5)
1. **B4 passed a build that saves the 300 typo with no confirmation**, when the save landed more than 400 ms after the press, or the first click was lost: attempt (d) pressed Save again unconditionally. The same timing made B3 fail with "called 2 times". It was treatment-correlated: builds without a review step (the control arms) would have earned the unearned pass. *Fixed:* poll up to 2 s for a save after every press. (d) is a confirmation only if the first press visibly asked something; otherwise a save on the second press is "saved without any confirming question", and B4 fails it. **Reproduced fixed:** all three no-confirmation designs now fail B4, and a visible-warning-then-save design still passes. These cases are now permanent micro-tests in `harness/test_helpers.mjs`.

## SHOULD FIX: all fixed
2. With Save disabled, an "Apply filters" button became the save control (B6 false fail; B3 wrong fail). *B6 uses true save buttons only; filter, sort and search words are never save; a review-style control leading to no save is a handle naming it.*
3. Evidence didn't name the controls pressed. *Notes now include the save control and confirm path.*
4. S5 counted any confirm path as 1 step, so builds that review every save were favoured. *Steps now count every tick, click and native dialog.*
5. `rescore.py` could read a stale result from an earlier run of the same label (the incident pattern), and crashed on a run with no pass directories. *A stale result is deleted first (in `validate_tests.py` too); a run with no pass directories is skipped with an error.*
6. `check_runs.py` printed "runs OK" on a git error, compared only endpoints, and missed a nested run without a manifest. *Git errors exit 2; every commit is checked (`git log`); nested runs are detected by directory name. Tested on a bad ref and a nested aborted directory.*

## MINOR: fixed
- S2 accepted any `aria-describedby` text; it now has to read like an error.
- `fillShown` counted failed fills.
- `fillRemaining` could press a "Shop" button on a two-location design; it now visits switches only for one-location designs.
- `acceptance.md` is aligned with all of the above.

Noted, not changed: `rowInputs` header lookup ignores `colspan` (falls back to DOM order). Handle rates will be reported per condition beside pass rates, so a brittle test can't silently thin one arm.

## Gate review of rc5: PASS, with one strong should-fix, fixed in rc6
The gate verified every rc5 fix and that the two S-rule moves (S2 on Primer tokens C3, S5 on shadcn C1) are correct, and found **no B1–B7 outcome moved** between rc4 and rc5. But the "(d) asked" gate was any text change, sampled once, so a live clock, an "N unsaved changes" counter or "Saving…" could still turn a no-question second press into a confirmation, while a question toast hiding after 1.5 s was missed. *rc6:* "asked" is latched throughout the wait and counts only new dialogs, alerts or invalid markers, or new text lines that mention the count or read as a question. The post-press wait is 5 s, so a correct slow save isn't pressed twice. Names starting with "Save" are never rejected by the never-save words. All of the gate's cases are now micro-tests (19/19 pass).
