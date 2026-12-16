# Product model: Larder & Loom stock

The objects people work with, and what the interface has to make understandable about them. This file is about meaning, not looks. Visual tokens come from the design system in use.

## Product
- **What it is**: one thing the shop sells, e.g. "Wool throw, moss".
- **Anatomy, in order of importance**: name (**identifies it at a glance**), SKU, stock on hand (shop floor + back room = total), reorder point, supplier, category. Unit cost is in the data but staff don't need it on the shop floor.
- **States**:
  - *In stock*: total above the reorder point.
  - *Low*: total **at or below** the reorder point, but above zero. "At" counts as low: the reorder point is the last safe level, not the first unsafe one.
  - *Out*: total is zero.
  - *Discontinued*: no longer reordered. It may still have stock to sell through.
- **Relationships**:
  - A product has stock in two locations. Those are **nested** (parts of one total) and **comparative** (where is it?).
  - A product belongs to one supplier, which is **nested**: the reorder list is grouped by supplier.
  - This week's count against the current on-hand figure (what the last count saved) is **changing**: the difference is what reveals a typo. There's no longer-term history to show; the current figure is the previous count.
- **Rules**:
  - Counts are whole numbers, zero or more. A shelf can't hold −2 or 3.5 tea towels.
  - **Discontinued products are not reordered**, even when low, because the supplier no longer makes them. They are still counted while stock remains, so the count stays honest, and they are set apart so nobody reorders them by habit.
  - **A count looks like a typo** when it is more than 3× or less than a third of the previous count for that location, and differs by at least 10. A count up from zero is a restock, not a typo. Why: weekly sales here never move a line that much, while a dropped or extra digit does. Small numbers (2 → 7) are normal week-to-week movement and shouldn't nag.
  - **Suggested order quantity** = twice the reorder point, minus the total on hand. Why: the shop orders "up to" double the reorder point, so one order covers about two weeks.
- **Representations**:
  - *List row*: name, SKU, floor, back room, total with its state word (see Stock level), reorder point. Dense: up to 60 rows on one screen during a count.
  - *Reorder line*: name, total on hand, reorder point, suggested quantity.
  - *Detail*: none. Everything staff need fits in the row. Don't build a detail page or a modal for a single product.
- **Context signals**:
  - Manager (Dana) and staff count and save.
  - Viewers look things up only.
  - The count happens weekly, with 40–60 rows in one sitting, keyboard-first. Lookups happen several times a day, one product at a time.
  - Reorder is weekly, after the count.
- **Canonical examples**: "Stock level" in `canonical.md`.

## Supplier
- **What it is**: a company the shop orders from.
- **Anatomy**: name (identifies it), lead time in days.
- **Relationships**: has many products (nested). It is the **unit of ordering**: one order per supplier.
- **Rules**: lead time belongs in the reorder list. Why: a supplier with a 21-day lead time needs ordering before one with 3 days.
- **Representations**: a group label in the reorder list, showing name, lead time, and the count of lines to order.

## Count (this week's entry)
- **What it is**: a new on-hand number for one product at one location, entered during the Monday count.
- **States**: untouched → entered → looks like a typo (needs confirming) → confirmed → saved.
- **Relationships**: replaces the previous count, which it is compared against (changing).
- **Rules**: one save for the whole count, not one per row. Why: the count is one job, and partial saves leave the stock half-updated if they're interrupted. Typo-looking entries are confirmed in a review of what will change, before the save.
