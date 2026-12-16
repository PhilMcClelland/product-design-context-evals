# Surfaces: Larder & Loom stock

A surface is a region classified by the kind of work it supports. Classify the surface first; its rules then decide interaction, density and visuals. Each rule carries its reason.

| Surface type | The work | Where |
|---|---|---|
| Index | Finding one product: "do we have any…?" | The stock list, with search |
| Bulk edit | Entering 40–60 counts in one sitting | The same list, in counting mode (managers and staff only) |
| Confirmation | Reviewing what will change before it's saved | Before the save, when a count looks like a typo |
| Overview | Deciding what to order | The reorder list |

## Index
- **Editing**: none. It's a lookup.
- **Density**: high. Every product should be scannable without paging; 60 rows fit.
- **Primary action**: search by name or SKU. Results narrow as you type.
- **Element roles allowed**: state is a status (low, out, discontinued). Name is the recognition marker.
- **Never here**: per-row cards. Why: products are compared down a column (whose stock is low?), and cards break the column.

## Bulk edit (counting)
- **Editing**: inline, in the row, for both locations. Why: this is a refine-phase job done 40–60 times in a row, and opening anything per row multiplies that cost.
- **Density**: as high as the index. The previous count sits beside each input, because comparing against it is how a person catches their own typo.
- **Primary action**: one save for the whole count, after the review.
- **Keyboard**: Tab and Enter move through the inputs in shelf order (floor, then back room, down the list) without the mouse.
- **Never here**: saving per row; a modal per product. Why: one job means one save, and modals break the keyboard flow.

## Confirmation
- **Editing**: confirm or correct each flagged count. Nothing else.
- **Content**: only what will change, with before → after for the flagged lines, and how many products in total will update.
- **Why it exists**: a commit with no review of what will change is where costly mistakes happen. Here, that's the 300-for-30 typo.

## Overview (reorder list)
- **Editing**: none.
- **Content**: products at or below their reorder point, grouped by supplier. Each group shows lead time and line count. Discontinued products are excluded.
- **Order**: suppliers by lead time, longest first. Why: they must be ordered first.

## Cross-surface rules
- A product has one presentation: the row. Summaries (reorder lines) are derived from it, not redesigned.
- State is never colour alone. Low, out and discontinued carry a word or an icon with a text label. Why: accessibility, and a stockroom laptop screen in daylight.
- Colour, containers and icons must carry a role (recognition marker, status, control, structural container, content); otherwise drop them.

## Grammar
Device order: space, then line, then a container only when the group is something the person acts on as one thing.

| Relationship | Where it appears | How it is drawn | Why |
|---|---|---|---|
| Comparative | Products down the list; stock against the reorder point | Aligned numeric columns on one baseline, right-aligned numbers, the state word after the total (see Stock level) | The task is scanning down a column |
| Nested | Floor and back room within a product's total | Adjacent columns under one "On hand" header, with the total after them | Parts of one number |
| Nested | Products within a supplier in the reorder list | A group label row followed by its lines, separated by space or a rule, not a card per supplier | A supplier is a heading, not an object you act on |
| Changing | This week's count against last week's | Previous value beside the input; the flag shows before → after | The difference is the signal |

## Phases of work
- **Explore**: none. Nobody browses stock idly.
- **Refine**: the Monday count. Dense, keyboard-first, every field in place.
- **Commit**: saving the count. Show what will change, flagged lines first.
- **Draft**: none.
- Lookup is its own quick task (index), and so is deciding what to order (overview).

## Motion
Only feedback: a saved count acknowledges itself in place. Nothing animates on load.
