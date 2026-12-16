# Flat parity: invoicing (source statement → flat requirement)

Every statement in `semantics/` maps to a flat requirement, or is listed as dropped on purpose. Reasons ("Why: …") are dropped by design: C2-flat is the same statements without reasons or structure. `scripts/check_specs.py` checks every flat requirement has a row. Layer tags are in `docs/layers/invoicing.md` (and, since skill b074161, inline in `surfaces.md`).

| Source | Statement | Flat # |
|---|---|---|
| product-model › Invoice › Anatomy | client, number, left, due, total, issued, lines; client identifies it | 1, 2 |
| product-model › Invoice › States › Draft | no number; not owed, not late, no payment | 3, 4 |
| product-model › Invoice › States › Sent / Part-paid / Overdue / Paid | definitions; show left not total; use the sent due date; paid never overdue | 5, 6, 7, 8, 9 |
| product-model › Invoice › States › precedence | overdue, then part-paid, then sent | 10 |
| product-model › Invoice › Relationships | left = total − payments; a client's sent invoices add up to what they owe | 11, 12 |
| product-model › Invoice › Rules | sent never edited; whole cents | 13, 14 |
| product-model › Invoice › Representations | ledger row; detail from the row | 15, 16 |
| product-model › Invoice › Context signals | who does what | 17 |
| product-model › Client › Anatomy | name, total owed, terms, email | 18 |
| product-model › Client › Relationships | unit of chasing | 19 |
| product-model › Payment and transfer › Anatomy | amount, arrival date, reference | 23 |
| product-model › Payment and transfer › Rules | dated by arrival; never below zero, unpaid oldest due first; above everything owed isn't recorded; transfer allocated oldest due first and shown; no payment on a draft | 24, 25, 26, 27, 28 |
| product-model › Owed and overdue › Rules | per client; overdue separate; oldest first with days; no drafts or paid | 19, 20, 21, 22 |
| surfaces › Index | newest first, search narrows; density; client total when narrowed, studio total with the chase list; no studio-wide dashboard | 29, 30, 31, 32 |
| surfaces › Composer | lines as rows, live total; primary action send, quiet draft saving; client and terms visible; no wizard | 33, 34, 35, 36 |
| surfaces › Entry | unpaid invoices oldest due first, primary action record; too much said where typed; no draft; no below zero | 37, 38, 28, 25 |
| surfaces › Overview | chase list content and order | 19, 20, 21 |
| surfaces › Confirmation | before send (terms; the due date comes back); before transfer | 39, 40, 8 |
| surfaces › Cross-surface rules | one presentation; the same edit opens the same way; state not colour alone; colour only with a role | 41, 52, 42, 43 |
| surfaces › Component roles (skill b074161) | view switch with its views; a button acts on what's beside it; no control read as acting on an input it doesn't; ways in and out; panels edit, modals confirm | 53, 54, 55, 56, 57 |
| surfaces › Grammar | device order; aligned money; client heading not card; payments under lines | 44, 45, 46, 47 |
| surfaces › Motion | feedback only | 48 |
| canonical › Amount left | use wherever the amount left appears; display only; one word with precedence; header; not in composer rows | 49, 10, 50, 51 |
| (dropped on purpose) | surfaces' type table and "Phases of work": structure, restated by the rules above. "Element roles allowed": restated by 42/43. canonical "Why this way": a reason | — |
