# Independent critique: inventory spec v0.1 (2026-12-12)

**Reviewer:** a fresh agent session on a different model from the author's, requested by Phil. It had read-only access and was told not to read `docs/notebook/`, to avoid anchoring on the author's reasoning. Its brief: critique validity, fairness across arms, the hidden tests, the S-rules, leaks, the semantics docs, and threats to the thesis.

## Its findings (condensed; ranked as it ranked them)
**BLOCKING**
1. **B5 contradicts S1.** B5 expected "exactly" the reorder set from facts.json, which leaves out the discontinued items. The brief has no such exception, so brief-following arms would fail headline correctness. *Fixed:* discontinued items may be present or absent in B5, and only S1 scores them.
2. **B3's "exactly those 20 updates" is a solution, not a need.** A full-snapshot save is a legitimate reading of the brief. *Fixed:* extra updates must equal current values.
3. **Enter is arm-dependent.** The C2 semantics say Enter moves between inputs, while in C0/C1 a `<form>` submits on Enter. So the test's own keystrokes would leak the treatment into correctness. *Fixed:* Tab and typing only; Enter only on the save control.
4. **The canonical doc leaked framing.** Its HTML comment said the page is "the answer", it used the lab word "arm", and it pointed at code that doesn't exist yet. *Fixed:* comment removed, path is now `src/canonical/`. The code must exist before freeze.
5. **Role handles were too narrow.** shadcn's command search is a `combobox`, and inputs usually lack accessible names. *Fixed:* `combobox` accepted, inputs found within their product's row, and handle failures recorded separately.

**SHOULD FIX**
6. **The semantics are a UI spec in prose, so H3 risks meaning "a detailed spec beats no spec".** The "how it is drawn" column and the surface rules are close to a wireframe, and the spec-specific judge list rewards compliance with them. *Partly fixed:* the judge list is now a reader's guide that is not given to the judge, and Phil's blind pairs decide H3. **Still open (Phil's call):** trim the layout prescriptions, or add a flat-requirements control arm.
7. **Most S-rules aren't knowable *only* from the semantics.** S2 is in the API's comment; S1, S6 and S7 can be guessed; S5 passes for builds that never check. *Fixed:* uptake is the C2/C4 rate minus the C1 rate, and S5 is scored only when B4 passes.
8. **B1 vs pagination.** *Fixed:* the test pages as well as scrolls; paging is a design matter.
9. **B4's confirming action was undefined.** *Fixed:* three ordered attempts are specified; save is matched by `/save/` first and never by a confirm button. A confirm-every-save step is explicitly allowed to pass.

**CONSIDER**
10. The brief's voice ("sign in as viewers", "*the* reorder list") sounds like the system. *Open.*
11. Difficulty is about right for Haiku. Expect B3/B4 to separate arms; report correctness per rule, not as a mean.
12. The mock log name announced inspection. *Fixed:* renamed to `__mockLog`.
13. There's no count history, so "previous" means current on-hand. *Fixed:* stated in the product model.
14. On this task the "correct" and "specific" shapes coincide (a dense table). *Fixed:* pre-registered that the design axis is expected to separate arms on confirmation and grouping, and that a null on the table's grammar isn't evidence against H2.

**Its overall verdict:** "Not yet, but close… Item 6 is the one that decides whether the write-up survives."

## Found by the author while applying fixes
- The product model's "2 → 7" example was the exact S5 test value. The test now uses 2 → 8.
