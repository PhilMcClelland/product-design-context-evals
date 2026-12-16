# 2026-12-12: Inventory spec, draft v0.1

The pilot spec is drafted: `specs/inventory/`. It is **not frozen**; it waits for Phil's review.

## What's in it
- **Brief**: Larder & Loom, a homewares shop. A Monday keyboard count for two locations, typo-looking entries confirmed before saving, lookup by name or SKU, a reorder list grouped by supplier, and a viewer role. It states only needs, never components.
- **Data**: 60 products and 3 suppliers, seeded and deterministic. The facts the tests depend on are placed on purpose: a typo target, a product exactly at its reorder point, discontinued-but-low products, a small change that must not nag, and a known suggested quantity. Every arm gets a mock API (`data/inventory.ts`) that records `saveCounts` calls for the tests.
- **Semantics (C2/C4 only)**: product model, surfaces with grammar and phases, and one canonical pattern ("Stock level"). That canonical deliberately covers a *part* of the page, never the page itself.
- **Hidden**: B-rules (what the brief asks for; headline correctness) and S-rules (knowable only from the semantics; "uptake", reported separately).

## Design choices worth remembering for the essay
- **Two kinds of correctness rule.** B-rules are fair to every arm. S-rules measure whether the semantics *reached* the build. They could look circular, since the S-rules come straight from the C2 docs, but that is what they're for: a C2 build failing an S-rule shows the docs didn't get through, which is Kaelig's "knew but the information didn't reach the step". They are never headline scores.
- **Leaks I caught while drafting:** the data generator's docstring and a `_facts` block in items.json both named the tests' answers, and both were heading into the workspace. They moved to `hidden/`. **Mechanical check to add with the harness:** a test that fails if any file under `specs/*/hidden/` (or any string from `hidden/facts.json`'s keys) appears in a prepared workspace.
- **B4's reading of "confirmed"**: an inline warning alone fails. The brief says typos "should be confirmed before it's saved", so the test requires an explicit confirming action before `saveCounts` receives 300. That's a deliberate, documented reading.
- **B3 uses typo-safe values** (±1), so it tests counting and the single save, not anyone's typo threshold.

## Open for Phil
- Read the brief as Dana would: is anything a real shop owner wouldn't say?
- Approve, or edit, the "Stock level" canonical. Per design-memory, a canonical is approved by Phil by name. Its code per system (Primer React, Primer tokens + HTML, shadcn) is still to write.
- Are the S-rules the right "only knowable from semantics" facts?
