# Invoicing shakedown: what real builds showed (2026-12-16)

Batches `runs/2026-12-15-inv-shakedown` (12 of 20 cells; stopped, see its batch.md) and `runs/2026-12-16-inv-shakedown-rest` (the other 8). Protocol development, not evidence: excluded from every result. Tests v1.0 (frozen 2026-12-15 after 33/33 on hand-made pages).

## Harness bugs (fixed)
1. `run_build.py` crashed writing the manifest (`NameError: spec`, from the skill pin), after tests and scores but before `manifest.json` and before the token scan. Token scan run by hand: no token in any file. **Check added:** CI runs pyflakes and fails on any undefined name (it flags the old line).
2. `b_pass_rate` counted invoicing's Bdate as a B rule (rates of 1.14). Now B1–B7 only.
3. The batch was started without `--max-minutes` and hit the session's 2-hour background limit, killing `carbon C3` mid-review. The rest runs with `--max-minutes 95`.

## Test errors real builds exposed (the hand-made pages didn't have these designs)
Diagnosed by rebuilding each run (prepare + its diff) and running one rule with screenshots (`<workdir>/_dbg/tools/replay.sh`, `one.mjs`).

| Build | Rule | What the build does | What the test did |
|---|---|---|---|
| Primer C1, Carbon C1 (likely C1-api) | B1 | After "Save draft" the composer closes; each draft row in the list has its own "Send" (→ confirm dialog) | Pressed the **first** "Send" on the page: another client's draft (Orchard Lane Dental, which is also the seeded draft B1 reopens later), so both halves of B1 failed |
| Primer C2 | B2, B6, Dsplit | Payment dialog's submit is "Review" (→ a review step) | "review" isn't a submit word: no submit found |
| Carbon C2 | B2, Dsplit | Side panel's submit is "Review payment" (→ "Record this payment?" modal) | Found no submit in the panel, pressed the **row's** "Record payment" instead (reopening the panel); "saved nothing" scored as a fail |
| Primer C2 (also C2-flat, C2-struct) | B1 | A draft row's button opens a read-only detail with "Edit draft" | Resume stopped at the detail ("lines aren't editable") |
| C0 | B1 | The composer lives in a client's view ("New invoice for {client}") | Looked only for a page-level new-invoice control |
| Carbon C2-struct | B1 | (to diagnose: draft control read as "Draft", send asked but not sent) | |

## Real defects (the tests were right)
- **Primer C4 built only a ledger**: no composer, no payment entry, no late view (209 lines). Its reviewer flagged "no way into any surface that writes" BLOCKING on two of three passes; the builder added 15 lines and never built them. Relevant to C3/C4 (H5): a review loop can name a missing surface and still not get it built.
- Scoring question for Phil: a page with **no way at all** to do a job is reported `handle` ("no new-invoice control and no composer"), which the analysis may read as "test couldn't tell". It should probably be `fail` when the whole surface is absent (the reviewer's own words), and `handle` only when something exists that the test can't drive.

## Next
Fix the test errors as tests **v1.1** (logged), add should-pass pages for each new design (row Send per draft; "Review" submit; detail-then-edit resume; client-scoped composer) from the blind writer, re-validate all pages, then re-score the shakedown runs on v1.1 and look again before the batch.
