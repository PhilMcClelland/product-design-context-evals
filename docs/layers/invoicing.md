# Invoicing semantics and D-rules, tagged by layer (builders never see this file)

Layers as in `docs/layers/inventory.md`: **product** (domain meaning and rules), **component** (how a need is expressed in parts and interaction), **visual** (how parts are drawn).

## D-rules by layer
| Rule | Layer |
|---|---|
| D2. Chase clients, not invoices; overdue separate from not yet due | Product |
| D-split. One transfer across several invoices, oldest due first | Product (the allocation rule); component (showing it, changeable, before recording) |
| D-draft. Drafts aren't owed and can't take payment | Product |
| D4. Overpayment caught and explained before the API refuses it | Component |
| D3. Sent is read-only | Product (the rule); component (not offering edits) |
| D-age. Days past due, oldest first | Product |
| D-date. Payment dated by the bank date | Product |

## Semantics statements by layer (flat requirement numbers)
- **Product:** 3–14, 17–28 (states and precedence, balances, overdue, the chase, payments and transfers, roles, client anatomy).
- **Component:** 52–57 (component roles: view switch placement, button scope, ways in and out, panels vs modals; added with skill b074161), 16 (detail opens from the row), 27, 37–40 (allocation, too-much message, confirmations), 29, 31, 33–36 (search narrows, client total when narrowed, composer as rows, quiet drafts, terms visible, no wizard), 41 (one presentation), 48 (feedback in place), 49–51 (use the canonical; it doesn't decide state).
- **Visual:** 1–2, 15 (anatomy order), 30, 32 (density, no dashboard), 42–47 (state as a word, colour only with a role, device order, aligned money, client heading not card, payments under lines).

## Component roles are now supplied (skill b074161, Phil 2026-12-15)
Invoicing tests the current skill, whose surfaces template carries a Component roles section and inline layer tags. Unlike inventory, the semantics now say what kind of control moves between surfaces and where it sits. `harness/mode_controls.mjs` measures whether the pilot's mode-switch-beside-search failure goes away.
