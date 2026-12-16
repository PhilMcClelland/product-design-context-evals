# C2-flat parity map (hidden)

Every prescriptive statement in `semantics/` and its flat requirement. Rule: **same content, no reasons, no product-model/surface/phase structure.** Reasons ("Why: …", "because …") are dropped on purpose. Framing-only content is dropped on purpose and listed at the end. Update this table whenever `semantics/` changes, and re-check every row.

| Source (file › section) | Statement | Flat # |
|---|---|---|
| product-model › Product › Anatomy | name (identifies), SKU, on hand floor + back room = total, reorder point, supplier, category | 1 |
| product-model › Product › Anatomy | unit cost: staff don't need it | 2 |
| product-model › States | in stock / low (at or below, >0) / out (0) / discontinued (may still have stock) | 3, 4, 5, 6 |
| product-model › Relationships | two locations, parts of one total | 1, 38 |
| product-model › Relationships | belongs to one supplier; reorder grouped by supplier | 31 |
| product-model › Relationships | count compared with current on-hand; no longer-term history | 9, 25, 29 |
| product-model › Rules | whole numbers ≥ 0 | 7 |
| product-model › Rules | discontinued not reordered; still counted; set apart | 8, 31 |
| product-model › Rules | typo rule (3×, ⅓, ≥ 10); up from zero is a restock | 9 |
| product-model › Rules | suggested quantity = 2·RP − total | 10 |
| product-model › Representations | list row fields; dense, up to 60 rows on one screen | 1, 11 |
| product-model › Representations | reorder line fields | 12 |
| product-model › Representations | no detail page or modal for one product | 13 |
| product-model › Context signals | manager and staff count and save; viewers look up | 14 |
| supplier › Rules / Representations | lead time in reorder list; group label: name, lead time, line count | 15, 16 |
| count › States | untouched → entered → typo → confirmed → saved | 17 |
| count › Rules | one save for the whole count | 18 |
| count › Rules | typo entries confirmed in a review before save | 19 |
| surfaces › Index | no editing | 20 |
| surfaces › Index | high density, 60 rows | 11 |
| surfaces › Index | search by name or SKU narrows as you type | 21 |
| surfaces › Index | state is a status; name is the recognition marker | 34, 35 |
| surfaces › Index | never per-row cards | 22 |
| surfaces › Bulk edit | inline, in the row, both locations | 23 |
| surfaces › Bulk edit | density as high as the index | 24 |
| surfaces › Bulk edit | previous count beside each input | 25 |
| surfaces › Bulk edit | one save for the whole count, after the review | 18, 19 |
| surfaces › Bulk edit | Tab and Enter order: floor, back room, down the list | 26 |
| surfaces › Bulk edit | never per-row save or a modal per product | 27 |
| surfaces › Confirmation | confirm or correct flagged counts, nothing else | 28 |
| surfaces › Confirmation | only what will change; flagged before → after; total updating | 29 |
| surfaces › Overview | no editing | 30 |
| surfaces › Overview | at or below RP, grouped by supplier, lead time and line count; discontinued excluded | 31, 16 |
| surfaces › Overview | suppliers by lead time, longest first | 32 |
| surfaces › Cross-surface | one presentation; reorder lines derived from the row | 33 |
| surfaces › Cross-surface | state never colour alone: word, or icon with text label | 34 |
| surfaces › Cross-surface | colour, containers, icons need a role (recognition marker, status, control, structural container, content) | 35 |
| surfaces › Grammar | device order: space → line → container only around something acted on as one | 36 |
| surfaces › Grammar › Comparative | aligned numeric columns, one baseline, right-aligned, state word after total | 37, 41 |
| surfaces › Grammar › Nested (locations) | adjacent columns under "On hand", total after | 38 |
| surfaces › Grammar › Nested (suppliers) | group label row then lines; space or rule; no card per supplier | 39 |
| surfaces › Grammar › Changing | previous value beside input; flag shows before → after | 25, 29 |
| surfaces › Phases › Commit | show what will change, flagged first | 29 |
| surfaces › Motion | saved count acknowledged in place; nothing animates on load | 40 |
| canonical › Stock level | total right-aligned, then state word only for low, out or discontinued, in status style; none for in stock | 41 |
| canonical › Stock level | reorder point in its own column | 42 |
| canonical › Stock level | use wherever total appears: list rows and reorder lines; code at `src/canonical/StockLevel.tsx` | 43 |
| canonical › Stock level › Header (content v1.1) | use `StockLevelHeader` as the column header so the label sits over the numbers | 45 |
| canonical › Stock level › Not when | no state inside count inputs; previous count beside input | 44, 25 |

**Dropped on purpose (framing, not content):**
- the surface-type names (Index, Bulk edit, Confirmation, Overview) and their table
- phase names (explore, draft, refine, commit) and "none" lines
- relationship-type names (comparative, nested, changing)
- every "Why"
- the frequency context (weekly, several times a day, keyboard-first because hands are full), which is already in the brief
- canonical's "problem it solves", "when to use" and "why this way"

**Also dropped, judged not to be prescriptions:**
- "There's no longer-term history to show; the current figure is the previous count". This explains the data; flat #9, #25 and #29 already say "current figure".
- The "2 → 7 shouldn't nag" example. It illustrates the rule's reason; the rule itself is flat #9.

**Not a statement:** "Supplier: what it is"; "Count: what it is". These are definitions, and the flat list uses the same terms.
