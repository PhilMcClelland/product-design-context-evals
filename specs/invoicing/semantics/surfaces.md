# Surfaces: Juniper & Rye invoices

A surface is a region classified by the kind of work it supports. Classify the surface first; its rules then decide interaction, density and visuals. Each rule carries its reason, so it isn't misapplied, and a layer tag: `[product]` for meaning, `[component]` for which component expresses a role and where it attaches, `[visual]` for tokens, contrast and accessibility.

| Surface type | The work | Where |
|---|---|---|
| Index | Finding an invoice or a client's position | The ledger: every invoice, newest first |
| Composer | Writing an invoice | A draft, opened from the ledger (owner and bookkeeper only) |
| Entry | Recording money from the bank statement | From a client or an invoice (owner and bookkeeper only) |
| Overview | Deciding who to chase | The chase list (Friday) |
| Confirmation | Before sending, and before recording a transfer | In place, before the commit |

## Index (ledger)
- **Editing**: `[product]` none. It's a lookup.
- **Density**: `[visual]` medium. A dozen clients and a few months of invoices fit without paging.
- **Primary action**: `[component]` find by client name or invoice number. Results narrow as you type.
- **Content**: `[product]` when the list is narrowed to one client, that client's total owed heads it. The studio's total owed sits with the chase list.
- **Element roles allowed**: `[visual]` state is a status (draft, part-paid, overdue, paid). Client is the recognition marker.
- **Never here**: `[visual]` a dashboard of studio-wide figures above the list. Why: Priya is answering one client; a wall of numbers slows her down.

## Composer (draft)
- **Editing**: `[component]` lines as rows: description, quantity, price. The total updates as you type.
- **Primary action**: `[component]` send. Saving a draft is automatic or one quiet action; leaving a half-written draft is normal.
- **Content**: `[product]` the client and their terms are visible while writing, so the due date the client will see is no surprise.
- **Never here**: `[component]` a multi-step wizard. Why: an invoice is one short form, written between other things.

## Entry (recording a payment)
- **Editing**: `[product]` amount, the date it arrived (defaulting to today), reference.
- **Primary action**: `[component]` record.
- **Content**: `[product]` what the client owes on each unpaid invoice, oldest due first, so the amount can be matched. For a transfer, the proposed allocation per invoice, changeable before recording.
- **Too much**: `[component]` an amount above what's left on an invoice is said so where it's typed, with what's left, before anything is recorded.
- **Never here**: `[product]` recording against a draft; an allocation that takes any invoice below zero.

## Overview (chase list)
- **Editing**: `[product]` none.
- **Content**: `[product]` one line per client with anything overdue: overdue amount, total owed, oldest days past due. Their overdue invoices are listed under them.
- **Order**: `[product]` oldest overdue first. Why: those are the least likely to be paid.

## Confirmation
- **Before sending**: `[product]` client, total, and the client's payment terms. Sending can't be undone; it's the moment the client is asked for money. The due date comes back with the sent invoice.
- **Before recording a transfer**: `[product]` the allocation, per invoice, and what will be left on each.
- **Why it exists**: both are commits that leave a record outside the studio (the client's inbox, the books).

## Cross-surface rules
- `[product]` An invoice has one presentation: the row. The chase list and payment entry are derived from it, not redesigned.
- `[component]` The same kind of edit opens the same way everywhere.
- `[visual]` State is never colour alone. Draft, part-paid, overdue and paid carry a word. Why: accessibility, and a word is what Priya reads back to a client.
- `[visual]` Colour, containers and icons must carry a role (recognition marker, status, control, structural container, content); otherwise drop them.

## Component roles
Element roles say what a mark *is*. Component roles say which component expresses an interaction and what a control acts on, which it shows by where it sits.
- `[component]` A view or mode switch is navigation: it sits with the views it switches (tabs or a segmented control above them), not in a toolbar beside an input. *Why*: placed beside the search box, it reads as a search filter.
- `[component]` A button acts on what's beside it. *Why*: proximity is how people read scope.
- `[component]` Never place a control where it can be read as acting on an input it doesn't act on.
- `[component]` Every surface you open has a way in and a way out: the composer opens from "New invoice" or a draft's row and closes back to the ledger where you were; payment entry opens from a client or an invoice and returns there.
- `[component]` Panels and dialogs: a side panel or an inline panel edits one invoice or records one payment, beside the ledger it came from. A modal only confirms (sending, recording a transfer). *Why*: Mara and Theo check the ledger while they write; a modal hides it.

## Grammar
Device order: space, then line, then a container only when the group is something the person acts on as one thing.

| Relationship | Where it appears | How it is drawn | Why |
|---|---|---|---|
| Comparative | Amounts down the ledger; overdue against owed | Aligned money columns, right-aligned, on one baseline; the state word after the amount (see Amount left) | The task is scanning down a column |
| Nested | Invoices within a client (chase list) | A client row followed by its invoices, separated by space or a rule, not a card per client | A client is a heading you act on once (one email), not a box |
| Nested | Payments within an invoice | Listed under the invoice's lines, with the amount left after them | They add up to one number |

## Phases of work
- **Draft**: writing an invoice; may be left and resumed.
- **Commit**: sending; recording a transfer.
- **Refine**: matching the bank statement, one transfer at a time.
- Lookup (index) and the Friday chase (overview) are their own quick tasks.

## Motion
Only feedback: a recorded payment or a sent invoice acknowledges itself in place. Nothing animates on load.
