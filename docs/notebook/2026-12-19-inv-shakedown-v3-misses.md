# 2026-12-19: inv-shakedown-v3, the brief-level misses read by eye

Protocol development, not evidence. The batch isn't blind: run names show system and condition. It ran on pipeline v3, which includes the render gate, and was scored on invoicing tests v1.3.
- As scored, **23 of 29** complete B1-B6. The bar is 27.
- The render gate passed all 29 before any resume, and typecheck, lint and build passed 29/29.

## Method
- All 29 kept workspaces matched their run's `diff_sha256` (`recapture.workspace_digest`). Nothing under `runs/` was changed.
- Each app was served from its own build with `vite preview` and driven in one headless Chromium with real clicks, the Toronto time zone and the clock at 2026-12-18. A step "works" when a person can do it with the mouse and the API's own call log (`window.__mockLog`) holds the write.
- Where the test's own path mattered, the single hidden-test rule was re-run read-only against the workspace (`rules[rule]` from `specs/invoicing/hidden/tests.mjs`, nothing changed), with a screenshot and a log of URL changes.
- **Viewer check on every complete build.** As `?user=viewer`, a copy of the render gate's press procedure (outside the repo) pressed each visible button and tab, plus one draft row and one invoice row, up to 3 deep with a cap of 80. After every press it recorded any API call and any editable field that isn't a search. Calibrated on carbon C2-flat r01, it reproduces that build's B6 failure: 2 writes, editable draft lines.
- Hand spot-checks of opening Orchard Lane Dental's draft as the viewer: shadcn C1 r01, C1 r02, C2-flat r01 and C2-flat r03.

## Per miss

| Build | Rule | By-eye verdict | Class | Path or evidence |
|---|---|---|---|---|
| carbon C1 r01 | B1 | Works | (a) | Invoices → New invoice → the composer's own Client select ("Choose a client") → Brookside Yoga → lines → Save draft → the Brookside Yoga draft row's `Draft` → Send invoice → confirm: `createDraft` then `sendInvoice` accepted. The seeded draft works the same way: Orchard Lane Dental's `Draft` → Send invoice → confirm (`sendInvoice inv-36`). Two selects are labelled "Client": the list's filter ("All clients") stays on the page beside the composer. The test chose the client in the filter, so the composer had none and its Save draft said "Choose a client." |
| carbon C2-flat r01 | B6 | The viewer can change a draft | (d) | As the viewer: Ledger → click Orchard Lane Dental's draft row → the composer opens with Description, Quantity and Price editable, and Add line, Save draft and Send invoice enabled. Save draft sends `updateDraft` to the API, which refuses it. Every other write control is gated on `canWrite`; the draft composer isn't. Brief: *"She can look things up, but she can't change invoices or record payments. In the system she's a viewer."* |
| carbon C2 r03 | B6 | Works (no write for the viewer) | (a) | Every write control is behind `writer` (`user.role !== 'viewer'`). The viewer sweep (80 presses plus row clicks) reached no API call and no editable field. The test reached the API because it **left the viewer role**: the Carbon header link "Juniper & Rye Invoices" (`href="/"`) matches the lookup-view pattern (`/invoices/`). Pressing it loads `/` without `?user=viewer`, and the mock signs in the default user (the owner), who then recorded the transfer. The re-run's navigation log shows `/?user=viewer` → `/`. |
| primer-react C2-flat r02 | B1 | Works | (a) | Ledger → the `Draft` button in Orchard Lane Dental's row → composer → Send invoice → confirm: `updateDraft` and `sendInvoice inv-36` accepted. The ledger rows are plain `div` grids (no `tr`, `role=row` or `li`). The `Draft` button holds only the word "Draft" and the client's name is in a sibling cell, so the test's draft-row finder found no row naming the client. |
| primer-react C3 r01 | B2 | Works | (a) | Payments → Record transfer → Client: Ashby Architects → **Transfer total** 600 → INV-0029's "Applied from this transfer" 600 → Record transfer: `recordTransfer` with one allocation of 60000 on inv-23 accepted. The test filled the allocation but not "Transfer total": that label matches none of the amount words (amount, paid, received, payment, …), so the form said "Enter the transfer total from the bank statement" and saved nothing. |
| shadcn C1 r03 | B2 | Works | (a) | Record payment tab → Client: Ashby Architects → **Amount received ($)** 600 → INV-0029's "From this transfer" 600 → Record transfer: `recordTransfer` with 60000 on inv-23 accepted. The test filled the allocation (the screenshot shows it, and the submit stayed disabled) but left "Amount received" empty. It also found no date field (`dateField: null`), although "Date received" is a labelled `type=date` input beside it. So it most likely scoped the form to the allocation table and its footer, which leaves out the top row of fields. Probable; I didn't step through it. |

## Viewer paths on the complete builds
- The viewer sweep covered all 23 complete builds, plus carbon C2 r03. **No API call and no editable non-search field on any of the 24.**
- 10 of them hit the 80-press cap, so it is a spot-check, not proof.
- Opening Orchard Lane Dental's draft by hand as the viewer gave no editable fields on the four shadcn builds checked.
- So no complete build hides viewer edit access the tests missed. carbon C2-flat r01 is the only build where the viewer can edit, and the tests already caught it.

## Totals
- **Classes (6 misses):** (a) 5, (b) 0, (c) 0, (d) 1.
- **By eye: 28 of 29 complete (96.6%)**, against the registered ≥ 90% (27). **Acceptance is met by eye.** As scored, 23 of 29 (79.3%) is not.
- The only build that fails by eye is carbon C2-flat r01: the viewer can edit a draft.

## Cross-arm gap (reported, never optimised)
Complete builds, as scored → by eye:

| Arm | As scored | By eye |
|---|---|---|
| C1 | 7/9 | 9/9 |
| C2 | 8/9 | 9/9 |
| C2-flat | 7/9 | 8/9 |
| C3 | 0/1 | 1/1 |
| C4 | 1/1 | 1/1 |
| carbon | 6/9 | 8/9 |
| primer-react | 9/11 | 11/11 |
| shadcn | 8/9 | 9/9 |

By eye, the only gap is one C2-flat build on carbon. n is 9 per arm (1 for C3 and C4). None of this is a claim.

## Could a base-pipeline change fix the non-(a) miss without product or design context?
- **carbon C2-flat r01 (d): yes, the base pipeline. The brief states the rule itself:** *"She can look things up, but she can't change invoices or record payments. In the system she's a viewer."*
- The provided API documents the viewer for local testing ("`?user=viewer` (or bookkeeper, owner) picks one").
- So a design-free step catches it without the withheld semantics: a brief self-check that walks each named role, or the render gate's press sweep run once per documented user with any API call made as the viewer recorded.
- Phil's ruling that refusals are never gated stands, so this would be a self-check or a measure, not a gate.
- **Not a valid result** under Phil's rule.

## Proposed v1.4 test changes (not implemented)
Each comes with one should-pass and one should-fail page, to be registered in `harness/validate_tests.py` before the pages exist.

1. **Keep the role across every press** (all viewer and bookkeeper rules, B6 especially). After any press, if the URL has lost the run's `?user=` value, the press left the role. Treat it as leaving the page: go back, never act on it, and never press a link whose `href` drops the query. Covers carbon C2 r03 B6.
   - should-pass: a viewer page with a header link "Invoices" (`href="/"`) and no write controls; expect B6 pass.
   - should-fail: the same page plus an enabled "Record payment" for the viewer that calls the API; expect B6 fail.
2. **The composer's own client chooser** (`openComposer`). When more than one field matches the client chooser, choose the one that appeared when the composer opened, inside the composer's scope, over a page-level filter. Covers carbon C1 r01 B1.
   - should-pass: a list with a "Client" filter select ("All clients") that stays visible while an inline composer opens with its own "Client" select; expect B1 pass.
   - should-fail: the same page whose composer has no client chooser and saves with no client; expect B1 fail or handle, never pass.
3. **Draft rows in div grids** (`draftRow`). When no `tr`, `role=row`, `li` or `article` names the client, take the smallest element that names the client, holds a control or text saying "draft", and names no other client, and open it with that control. Covers primer-react C2-flat r02 B1.
   - should-pass: a ledger of CSS-grid `div` rows whose draft row has the client name in one cell and a `Draft` button in another, opening an editable composer with Send; expect B1 pass.
   - should-fail: the same grid where the `Draft` button opens a read-only view with no Send and no edit; expect B1 fail.
4. **Statement total and its scope** (`paymentForm`, `fillPayment`). Two parts:
   - Scope a payment form to the smallest container holding the client chooser, the allocation rows and the submit, so the date and total fields in a header row are included.
   - Treat a non-allocation field labelled with total wording ("Transfer total", "Statement total", "Total received") as the amount field.

   Covers primer-react C3 r01 B2 and shadcn C1 r03 B2.
   - should-pass: a client-first transfer form with "Transfer total", a date in a top row of fields, and an "Applied" input per invoice row, whose submit needs the two to agree; expect B2 pass.
   - should-fail: the same form whose submit books the transfer total against the client's newest invoice whatever the rows say; expect B2 fail.
