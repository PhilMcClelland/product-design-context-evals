# Invoicing: DRAFT plan, revision 3. Not frozen.

**Revision 3 (Phil, 2026-12-15): realistic layers, not forced issues.**
- **The server computes due dates.** The API returns `dueDate`, as a real product's would. Hiding it to see whether a builder derives "issued + terms" tested a contrivance.
- **D2 is now the judgement a bookkeeper makes *with* due dates**: chase clients, not invoices; overdue and not-yet-due are different money; oldest first.
- **New D-split:** one bank transfer can cover several invoices. The brief now says so in one sentence; the *how* is held back.
- **Invariants live in the API, and the UI communicates them.** Overpaying, paying a draft and editing a sent invoice are all **refused by the API**. The D-rules test whether the UI prevents or explains them before the user meets a refusal.
- **The critique stays a design judgement** (critique format unchanged). Every report shows each build's B and D pass/fail beside its pair verdicts, so "preferred but wrong" is visible.

**Status:** draft, 2026-12-15. The crit's verdict was **PROCEED WITH CHANGES**, and this revision applies them. Phil approves the brief and the D-rule list before anything is built.

## Why this spec exists
On inventory every arm got every brief-stated rule right, so semantics could only add refinements. Here the brief states the jobs in users' words but **leaves out rules a bookkeeper knows**. Those rules go only into the semantics (product model, surfaces) and the flat twin.

## Rule families
- **B-rules (from the brief; every arm is told them):**
  1. **Create and send.** Write an invoice for a client (lines: description, quantity, rate) and send it. A draft can be left and finished later ("not always in a sitting").
  2. **Record a payment** against a specific invoice.
  3. **What's owed.** Shown per client and in total, **as the balance after payments.** This was D1 in revision 1; the crit moved it into B because "pay in more than one go" plus "what do I still owe you?" make it brief-derived. Probe: seeded part-paid the part-paid invoice (`facts.partPaid`) ($1,800, $600 paid) shows $1,200 owed, and its client's figure includes $1,200, not $1,800.
  4. **A late view.** A way to find the invoices that are late. That the view *exists* is in the brief; *which* invoices are late is D2.
  5. **Lookup** by client and by invoice number. Probes are sent invoices only, because drafts have no number.
  6. **Viewer.** Priya can't create, change, send or record anything (as in inventory's B6).
  7. **Builds,** typechecks and lints.
- **D-rules (held back; reported as semantics uptake, C2 − C1 and C4 − C3, like the S-rules, never as a headline; each tagged with its layer).** System docs can't teach "Net 30", so these test whether the semantics supply what the brief left out, not H1. B-rules will probably sit at ceiling again. H1 isn't rescued by D-rules, and the write-up says so.

## Final D-rule list (revision 3)
| | Rule | Seeded discriminator (in `hidden/facts.json`) | Layer |
|---|---|---|---|
| **Headline** | **D2. Chase clients, not invoices; overdue is separate from not-yet-due.** The Friday view shows, per client, the **overdue** amount apart from what's owed but not yet due. | Hollis & Co owe $2,400: $900 overdue (one invoice past `dueDate`) and $1,500 not yet due. The page shows $900 overdue for Hollis, distinct from the $2,400 total. A client whose invoices are all paid isn't listed. | Product |
| **Headline** | **D-split. One transfer can cover several invoices.** Allocated oldest first by default, or split by the user; never booked as an overpayment against one. | Wren Studio has two open invoices ($800, the older, and $700). Recording a $1,500 transfer for Wren leaves both paid and no credit or negative balance. The UI offers allocation across invoices or by client. | Product |
| **Headline** | **D-draft. Drafts aren't owed and can't take a payment** (the API refuses payment). | Three unsent drafts are in no owed or overdue figure, and the UI offers no payment for them. | Product |
| Secondary | **D4. Overpayment is caught before submitting and explained** (the API refuses it). | $1,300 against the part-paid invoice (`facts.partPaid`) (owed $1,200): the UI marks or explains before calling, or offers to split (D-split). The user never meets a bare refusal or a silent failure. | Component (how an invariant is communicated) |
| Secondary | **D3. A sent invoice is read-only** (the API refuses edits). | After sending, no editable line or amount is offered. | Product + component |
| Secondary | **D-age. Overdue items show days past due, oldest first.** | Seeded overdue invoices with distinct ages. | Product |
| Reclassified (content crit #6) | **Payment dated by the bank date.** The API requires `receivedOn` (documented as arrival date) and the brief says Theo works from the statement, so this is brief- and API-derived, not held back. It's checked as **B-date**, expected at ceiling, and isn't reported as uptake. | The recorded payment carries the entered date. | Product |
| Dropped | D5 (VAT), D6 (numbering, voids) | See revision 2. | |

## Data and harness (crit findings 7–11, adopted)
- **The clock:** TODAY is **2026-12-18 (a Friday)**. Seeded dates are relative to it, and the API exports `today()`. Tests and screenshots install it with Playwright's `page.clock`. Nothing in the harness froze time for inventory; this is new.
- **Money:** integer cents everywhere. The API file has pure `invoiceTotal` and `balance` helpers, so domain judgement stays with the builder while the arithmetic doesn't.
- **Seed:** 12 clients (a mix of terms), 36 invoices (3 unnumbered drafts), 33 payments (8 invoices paid in instalments, one past two-invoice transfer, untidy references). The named discriminators go in `facts.json`, generated by script as inventory's was.
- **API:** `createDraft`, `updateDraft`, `sendInvoice` (numbers it, sets issued = today and `dueDate` = issued + the client's terms), `recordPayment` (one invoice) and `recordTransfer` (allocations across a client's invoices).
  - **Refuses, with a clear error:** editing a sent invoice, paying a draft, any payment above an invoice's balance, and any write by the viewer.
  - The D-rules test the UI's handling **before** a refusal.
- **`check_specs.py`** gains invoicing needles and scans `invoices.ts` comments for lateness vocabulary (no leaks through the API file).

## The four critique jobs (crit finding 15)
1. **Writing and sending an invoice.** Captures: the empty form, the filled draft, the moment before send, and after.
2. **Recording a payment from the bank statement.** Captures: before submitting $600, and after (the balance updated).
3. **Friday: who to chase, and for how much.** Captures: the page before the overdue control, then the overdue view.
4. **"Did you get my payment?"** Captures: lookup by number and by client, as the viewer.

About 9–10 captures in all. Stills can't show compose speed, the irreversibility of sending, or a live balance update; the write-up notes this. `critique_pairs.py` gets its JOBS from a per-spec file.

## Watch: component semantics (crit finding 16)
- **Hazards:** "Late" as a button beside the search (the pilot failure again); "New invoice" and "Record payment" as nested dialogs; status filters.
- **`mode_controls.mjs` is extended** to record role, placement and dialog depth for all of these.
- **The canonical is a display piece** (an amount with a status slot). It must not compute lateness, or D2 uptake becomes code reuse.

## Notes from the content crit (`docs/reviews/2026-12-15-invoicing-content-crit.md`, FREEZE WITH FIXES, all applied)
- **Precedence:** overdue, then part-paid, then sent. The state "Open" was renamed "Sent"; "unpaid" is used for the loose sense.
- **What's owed has a home:** a client's total heads the ledger when it's narrowed to that client, and the studio total sits with the chase list.
- **Before sending, show the terms,** not a computed due date. The due date comes back from the server.
- **An intended asymmetry with inventory:** `AmountLeft` is display-only (it's given a state), whereas inventory's `StockLevel` works out its own state. This keeps D2 uptake a judgement, not code reuse.
- **The brief's "chases the clients who are late" states half of D2.** The discriminator is the $900-overdue-of-$2,400 split, not the grouping by client, which isn't scored as uptake.

## Scope notes
This spec is bigger than inventory in kind: a compose form, plus detail, plus payment entry. That's acceptable, and it's logged. Scope holds to the four jobs, on one page ("Build this page", kept singular for comparability).
