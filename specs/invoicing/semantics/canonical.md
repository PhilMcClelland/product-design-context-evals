# Canonical solutions: Juniper & Rye invoices

Trusted, shipped solutions. Follow them closely when the problem matches; if you diverge, say why.

## Amount left
- **Problem**: showing what's left to pay so that "is this a problem?" is answered at a glance, without colour alone.
- **When**: anywhere an invoice's amount left appears: ledger rows, the chase list, payment entry.
- **Not when**: inside the composer's line rows. There, a line total is just an amount.
- **Source**: `src/canonical/AmountLeft.tsx` (`AmountLeft`, `AmountLeftHeader`)
- **How it sits**: in a money column of the ledger, the chase list or payment entry, right-aligned on the column's baseline, with the state word after the amount (draft, part-paid, overdue, paid). Nothing for a sent invoice that isn't due yet. One word only: overdue, then part-paid (see the product model). It ships with `AmountLeftHeader`: use it as that column's header so the label sits over the amounts, not over the word slot.
- **Why it works**: the amount is what Theo and Priya scan down a column; a fixed slot keeps amounts aligned whatever the word. Unlike stock, most invoices end up paid, so "paid" is a word too: Priya reads it back to a client. It shows the state it's given and never works one out, so every surface agrees on what "overdue" means: the page decides once.
- **Approved**: 2026-12-15 (chat; Phil, design owner: "approved")
