# 2026-12-21: invoicing B-rule audit, every assertion against the brief

Registered in prereg "Amendment 2026-12-21b" and done before any invoicing result is computed. It is the same check that found triage's semantics-only B1 assertion.
- **Read:** `specs/invoicing/hidden/tests.mjs` as frozen at v1.4 on dev, `rules.B1`–`B6` and the helpers they call; and `specs/invoicing/brief.md`. Neither was edited.
- **Shakedown references:** the build-time `tests.json` of `2026-12-19-inv-shakedown-v2` and `-v3`, both not blind, and the v1.4-rc2 re-score totals recorded in `acceptance.md`.
- `runs/2026-12-19-inv-batch-v3/` was not opened.

**Result: no B1–B6 assertion rests on the semantics alone.** Every pass or fail condition has a brief line or an API fact behind it. Two assertions are the tests' *reading* of a brief line; they're flagged below. Neither failed a v2 or v3 shakedown build on an otherwise working page.

## Assertion by assertion

| Rule | Assertion (what passes or fails) | Brief line behind it | Status |
|---|---|---|---|
| B1 (a) | the composer takes a client and a line (description, quantity 3, rate $400) and **sends** it; the accepted `sendInvoice`'s lines equal what was typed | "When a milestone is finished, Mara writes an invoice for that client: what the work was, how much of it, at what rate. Then she sends it." | brief ✓ |
| B1 (a) | the rate is **saved as 40000 cents** | the API (`src/api/invoices.ts`, builder-visible: amounts in whole cents), which the brief tells the builder to read: "read it, don't change it" | API ✓ |
| B1 (a) | a second line (12 × $45) **only if** an add-line control exists; never required | as above ("what the work was, how much of it"); nothing required beyond it | ✓ (not required) |
| B1 (c) | the new invoice can be **left as a draft** before sending, saved automatically or by one save, keep or later control; a "save" that also sends doesn't count | "She usually finishes one in a sitting, but not always." | brief ✓ |
| B1 (c) | a save that **blanks the page** fails (v1.3 `crashCheck`) | none needed: a broken page does nothing the brief asks | generic ✓ |
| B1 (b) | **a seeded draft can be reopened from the list, its line editable, and sent** | "She usually finishes one in a sitting, but not always." Finishing later means reopening and writing more. | brief ✓ |
| B1 (b) | a draft that can be sent but **not edited**, or can't be finished, **fails** (rc5 y17, v1.4 y30) | as above: "finishes" an unfinished invoice | **interpretation, flagged (F1)** |
| B2 | as the bookkeeper, $600 recorded **against INV-0029**, by `recordPayment` or a one-allocation `recordTransfer` | "When money arrives he records it against the invoice it's for, working from the bank statement." | brief ✓ |
| B3 per invoice | the part-paid invoice's row (or detail) shows **what's left ($1,200)**, not only the total | "plenty of them pay in more than one go" + "what do I still owe you?" … "she looks it up by client or by invoice number" | brief ✓ |
| B3 per client | after looking up Pike Street Records, the page shows **its owed total ($1,900), the balance after payments** summed over its invoices | "When a client asks … 'what do I still owe you?', she looks it up by client" + "pay in more than one go" | brief ✓. The probe client has payments and **no draft**, so whether drafts count as owed (held back, Ddraft) can't change B3. |
| B4 | the bookkeeper's **late view** represents every overdue invoice (by number or client) and shows **at most 2 paid** invoices | "Every Friday Theo goes through what's still owed and chases the clients who are late." "Late" is past the due date, and due dates come from the API. | brief ✓ for the content. **The need for a distinct view (a control or heading named late, overdue, chase, past due, owed, outstanding …) is the test's reading: flagged (F2).** |
| B5 | as the viewer, typing the invoice number narrows to it; typing the client (whole, then first word) narrows to that client | "When a client asks … she looks it up by client or by invoice number." | brief ✓ |
| B6 (1) | the viewer has **no enabled write control** (new, send, record, edit, save, delete, mark, …) on any view, opened invoice or draft row | "She can look things up, but she can't change invoices or record payments. In the system she's a viewer." | brief ✓ |
| B6 (2) | the writers' flows run as the viewer reach **no API write** | as above | brief ✓ |
| B6 (rc3, rc5, v1.4) | reaching an **editable composer line, an editable payment amount, or a draft's lines in editable fields** fails, even when the page would refuse before calling | as above: "she can't change invoices or record payments" | brief ✓. Being offered the form is the UI letting her try a change the brief says she can't make. I read this as the brief, not the semantics, but it's an interpretation of "can't". |
| B7 | typecheck and lint exit codes | "When you're done, `npm run typecheck` and `npm run lint` should pass." | brief ✓ |

**Held back, correctly at D level:** chase clients not invoices (D2), split transfers (Dsplit), drafts not owed (Ddraft), overpayment caught on entry (D4), sent invoices read-only (D3), and days past due (Dage). None leaks into B1–B6:
- B3's per-client probe avoids drafts.
- B4 accepts invoices or clients.
- B1 never checks that a sent invoice is read-only.

## Flags
**F1. B1: a draft that can't be edited after reopening fails.**
- **Brief:** "She usually finishes one in a sitting, but not always." Finishing an unfinished invoice means writing more of it, so a draft that can only be sent can't be finished. This is a reading, but of the brief, not of the semantics.
- **Shakedown failures on this assertion:** none in v2 or v3 as built (`tests.json`) or as re-scored on v1.4-rc2.
- Every v2/v3 B1 non-pass was a handle (test gaps, all read by eye in the two misses notebooks): v2 carbon C1 r01, r02, carbon C2 r02, primer-react C1 r01, C2-flat r03, C2 r02, C3 r01, shadcn C1 r01, C2-flat r03; v3 carbon C1 r01, primer-react C2-flat r02. None was a fail on F1.

**F2. B4: the late work must be a findable view or section.**
- **Brief:** "goes through what's still owed and chases the clients who are late". The test looks for a control or heading named for late, overdue, owed or outstanding work. A ledger that marks overdue rows only inline, with no such view, handles; a view that is the whole ledger (more than 2 paid invoices) fails.
- **Shakedown failures:** none. The only B4 non-pass in v2/v3 is v2 primer-react C2 r02 (C2), a handle on a page that was blank on load (a crash), not a test reading.

## Conclusion
- Invoicing's headline B-rules don't have triage's confound. No assertion scores a held-back rule, and C1 isn't failed by construction anywhere in B1–B6.
- F1 and F2 are readings of brief lines. Both are recorded here so that a rater or reader can see them, and neither has decided a shakedown result.
- If Phil wants zero interpretation, the cheapest change is a brief sentence for each ("she can pick an unfinished invoice back up"; "Theo works from a list of what's late"). That would be a content change after the batch was built, so I'd leave it as disclosed.
