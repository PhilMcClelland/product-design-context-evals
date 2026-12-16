# Inventory semantics, tagged by layer (hidden; builders never see this file)

**Why (2026-12-15, Phil):** "are we testing the right things at the right layers?" The C2 semantics mix three layers:
- **Product**: domain meaning, rules and the objects people work with.
- **Component**: how a need is expressed in interface parts and interaction, e.g. a view switch is navigation, an input pairs with the value it changes.
- **Visual**: how parts are drawn, e.g. alignment, the role of colour.

A C2 − C1 difference on an S-rule can come from any of them, so uptake is reported **per layer**. Tagging is by the statement's job, not its file. The builder-facing files are unchanged (content v1.1).

## S-rules by layer
| Rule | What it checks | Layer | Why that layer |
|---|---|---|---|
| S1 | Discontinued products aren't reordered | **Product** | A domain rule about which products are ordered |
| S2 | Counts are whole numbers ≥ 0 | **Product** | A domain invariant (the API could also enforce it) |
| S3 | Suggested quantity = 2 × reorder point − total | **Product** | A domain formula |
| S4 | Lead time in the reorder list, longest first | **Product** | Domain reasoning: long lead times are ordered first |
| S5 | Small changes don't nag | **Product** | The typo threshold is a domain rule; how the check is expressed is component-layer, but S5 tests the threshold |
| S6 | State isn't colour alone | **Visual** (accessibility) | How state is drawn. Arguably the design system's job (C1) |
| S7 | Previous count beside each input when counting | **Component** | Interaction pattern: an input paired with the value it modifies |

## Semantics statements by layer (summary)
- **Product:** product-model.md (Product, Supplier and Count: states, rules, relationships, context signals). From surfaces.md: which surfaces exist and their jobs (index = lookup, bulk edit = counting, confirmation, overview), the reorder list's content and order, the confirmation's content ("only what will change"), phases of work, and "a product has one presentation".
- **Component:** inline editing in the row, one save for the whole count after the review, keyboard Tab/Enter in shelf order, no saving per row or modal per product, the previous value beside the input, no detail page or modal for one product, and **that counting is a mode of the list ("in counting mode") without saying what kind of control enters it** (the pilot's mode-switch failure sits exactly in this gap).
- **Visual:** density, no per-row cards, the grammar table (aligned numeric columns, grouping drawn by space, then line, then container), state never by colour alone, colour, containers and icons only with a role, and motion only as feedback.

## Reporting
`analysis/summarize_batch.py` reports S-rule uptake grouped as product (S1–S5), component (S7) and visual (S6). For the pilot, product-layer uptake carries most of the C2 − C1 difference (S3); the component and visual rules move too (S6, S7).
