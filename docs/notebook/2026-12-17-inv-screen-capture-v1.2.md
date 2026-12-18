# 2026-12-17: Invoicing screen capture v1.2 (before any rating)

Written blind: counts here are aggregate only; no run, arm or system is named.

## The problem
Across the 208 invoicing batch builds, 325 rating screens were "not reached" at build time (tests v1.1, `screens/`). Split by the outcome of the rule for that flow (state → rule: 01-04 B1, 05-06 B2, 07-08 B4, 09-10 B5):

| Rule outcome | Unreached screens |
|---|---|
| pass | 86 (all 03-before-send and 04-after-send: 43 builds × 2) |
| handle | 111 |
| fail (incl. absent) | 128 |

The 86 are the problem: the build's own test sent the invoice, but the capture didn't. They are spread unevenly across arms, so a rater (or the coverage gate) would read "not reached" against the arms that happened to put Send on the saved draft. Same shape as the pilot's state 04 (`2026-12-14-judge-review.md`).

## Cause
No harness errors were recorded on those screens: the v1.1 `reach` returned false. Stepped through in the kept workspaces (`recapture.py` checks each one's diff digest against its manifest before capturing):
- v1.1's 03/04 compose and fill, then look for a send control **in the composer**. In these builds the composer has only "Save draft"/"Create draft"; Send lives on the saved draft's row or opened detail.
- With the composer open, the only Send buttons on the page are on other clients' draft rows, which `sendControl` rightly never takes, so it returns nothing.
- Rule B1 saves the draft first, then sends from the composer if it still holds the invoice, else reopens the saved draft (`resumeDraft`) and sends from there. In the 43 builds, B1 sent from a reopened draft in 31 and from the composer in 12, each after a draft-save step (or an autosave wait) that v1.1's state skipped.

No other state misses where its rule passed.

## Fix (registered in `specs/invoicing/hidden/acceptance.md`, "Screen capture v1.2")
`specs/invoicing/hidden/capture.mjs`, preferred by `harness/screenshot.mjs`. 03/04 run the frozen `rules.B1` itself and suspend it at the send (04: at its next page load, if this run's invoice was sent; 03: just after its first send press, confirms declined). B1's path is used for both states only when it sends; otherwise v1.1's path. Every state waits for the page text to settle (1 s unchanged, 4 s cap) before the photo, after a trial build showed a stale "Draft" row at 400 ms that had become the sent invoice 3 s later.

**Why a separate module rather than editing STATES in tests.mjs:** with the module, `tests.mjs` is byte-identical to the tag (`git rev-parse invoicing-tests-v1.1:specs/invoicing/hidden/tests.mjs` = `git hash-object specs/invoicing/hidden/tests.mjs` = `b99e1fe5…`), a one-line check anyone can run. Editing STATES inside the file would have needed a diff argument ("only lines after ORDER changed") and would have copied B1's draft-then-send logic into a second place to drift. Running B1 itself also makes "the same path its rule uses" true by construction rather than by imitation. Cost: two small mirrors in `capture.mjs` (the send-name regexes and `askedSince`, used only to spot B1's press and to fill 03's `asked` flag; they decide no rule).

`harness/recapture.py` gained the invoicing state→rule map (it only knew inventory's), `--tests-file tests.json` (check against the build-time score), and logs a blind batch by opaque id.

## Expected before recapturing
- The 86 rule-passed misses go to 0 or near it (any left get a cause each).
- Handle/fail misses barely move: B1's path is only used when it sends, so a few B1-handle builds (B1 sent the new invoice but couldn't resume the seeded draft) may gain 03/04; nothing v1.1 reached should be lost.
- Run time roughly 3 min a build (B1 now runs twice more per build), about 10-11 h for 208, one build at a time.

## Results
(appended after the recapture)
