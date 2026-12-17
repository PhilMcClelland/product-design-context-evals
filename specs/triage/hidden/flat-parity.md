# Flat parity: issue triage (source statement → flat requirement)

Every statement in `semantics/` maps to a flat requirement, or is listed as dropped on purpose. Reasons ("Why: …") are dropped by design: C2-flat is the same statements without reasons or structure. `scripts/check_specs.py` checks every flat requirement has a row.

| Source | Statement | Flat # |
|---|---|---|
| product-model › Issue › Anatomy | number, title, state, priority, owner, label, type, reporter, filed, last activity; number and title identify it | 1, 2 |
| product-model › Issue › States | new; open; in progress; waiting a state with a reason, keeps priority; closed has an outcome shown | 3, 4, 5, 6 |
| product-model › Issue › Relationships | duplicate points at original, original lists duplicates and studios; duplicate isn't done; one timeline; one label and owner | 7, 8, 9, 10 |
| product-model › Issue › Rules | urgent means owned (triage, Monday); every change on the timeline; reasons for waiting, won't do, reopen; reopen to previous owner; support can reopen | 11, 12, 13, 14, 15, 16 |
| product-model › Issue › Representations | row; detail from the row | 17, 18 |
| product-model › Issue › Context signals | who does what | 19 |
| product-model › Triage pile | new state, oldest first; four decisions or wait, leaves when decided or closed; look for the original | 20, 21, 22 |
| product-model › Gone quiet | 14 days, owned, not closed or waiting; days shown; Monday section longest first | 23, 24, 25 |
| product-model › Monday review | order of sections; unowned marked; waiting with reasons | 12, 26 |
| product-model › Person and access | team powers; support files, comments, reopens, controls not offered; support can't own | 27, 28, 29 |
| surfaces › Queue | edit in place; decide and next, wait and duplicate at hand; possible originals; no urgent left unowned; oldest first with age | 30, 31, 32, 11, 20 |
| surfaces › Index | search by words or number, narrows, finds closed with outcome; assigned to me; density | 33, 34, 35 |
| surfaces › Detail | content; edit where shown, comment box; support sees only file, comment, reopen | 18, 36, 37 |
| surfaces › Overview | no editing, no charts; order | 38, 26 |
| surfaces › Composer | title, body, studio; similar titles while typing; no triage fields | 39, 40, 41 |
| surfaces › Confirmation | reasons in place, required; duplicate asks for and shows the original | 42, 43 |
| surfaces › Cross-surface rules | one presentation; same edit same way; never colour alone; colour only with a role | 44, 45, 46, 47 |
| surfaces › Component roles | view switch with its views; a button acts on what's beside it; no control read as acting on an input it doesn't; ways in and out; panels edit, modals confirm | 48, 49, 50, 51, 52 |
| surfaces › Grammar | device order; priority and age columns; duplicates under original; timeline as one list | 53, 54, 55, 56 |
| surfaces › Motion | feedback only | 57 |
| canonical › Issue status | use wherever state appears, display only; outcome not bare closed, priority separate; not in the timeline | 58, 59, 60 |
| (dropped on purpose) | surfaces' type table and "Phases of work": structure, restated by the rules above. canonical "Why it works": a reason | — |
