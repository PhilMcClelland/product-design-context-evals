# Canonical: Larder & Loom stock

Vetted solutions to reuse. Each one says the problem it solves and when to use it, with its code in `src/canonical/`.

## Stock level
- **The problem it solves**: showing how much is on hand so that "is this low?" is answered at a glance, without colour alone.
- **When to use**: anywhere a product's total on hand appears: list rows and reorder lines.
- **What it looks like**: the total as a right-aligned number, then the state word for low, out or discontinued, in the system's status style. Nothing for in stock: the absence of a word *is* the "fine" state. The reorder point sits in its own column, not inside the cell.
- **Why this way**: most rows are fine, so marking only the exceptions keeps the column scannable. A badge on every row turns the column into noise.
- **Not when**: inside the count inputs. There, the previous count sits beside the input, not the state.
- **Header**: use `StockLevelHeader` as the column's header, so the label sits over the numbers, not over the word slot.
- **Code**: `src/canonical/StockLevel.tsx`

