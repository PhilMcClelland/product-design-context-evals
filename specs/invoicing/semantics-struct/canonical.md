# Canonical solutions: Juniper & Rye invoices

Trusted, shipped solutions. Follow them closely when the problem matches; if you diverge, say why.

## Amount left
- **Problem**: showing what's left to pay so that "is this a problem?" is answered at a glance, without colour alone.
- **When**: anywhere an invoice's amount left appears: ledger rows, the chase list, payment entry.
- **Not when**: inside the composer's line rows. There, a line total is just an amount.
- **Source**: `src/canonical/AmountLeft.tsx` (`AmountLeft`, `AmountLeftHeader`)
- **How it sits**: in a money column of the ledger, the chase list or payment entry, right-aligned on the column's baseline, with the state word after the amount (draft, part-paid, overdue, paid). Nothing for a sent invoice that isn't due yet. One word only: overdue, then part-paid (see the product model). It ships with `AmountLeftHeader`: use it as that column's header so the label sits over the amounts, not over the word slot.
- **Approved**: 2026-12-15 (chat; Phil, design owner: "approved")
