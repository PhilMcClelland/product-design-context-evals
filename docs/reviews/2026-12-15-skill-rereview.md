# Re-review: product-design-context (formerly design-memory) against the pilot recommendations

**Date:** 2026-12-15. **Reviewed:** `PhilMcClelland/skills` → `skills/product-design-context` at 6956659 ("Initial public version"). Corrections were made in **b074161**: Phil, wording only. He kept the numbers out of the public text and added a note on the pilot's scale (n≈5 per arm, one spec, one builder model).
**Against:** `docs/skill-revision/recommendations.md`, recommendations 1–8 from the inventory pilot.

## Verdict
All eight recommendations landed, in the right places: templates, the Build/Check/Harden loop, the reviewer prompt and the CLAUDE.md block. Four pilot citations overstated or misstated the evidence. They're corrected in b074161.

## How each recommendation landed
| # | Recommendation | Where it landed | Verdict |
|---|---|---|---|
| 1 | Component roles | `assets/templates/surfaces.md` (new "Component roles" section with defaults written as the right result in place); SKILL.md Build step 2; `claude-md-block.md`; the reviewer prompt's per-control check | Landed well |
| 2 | Modes need a way in and out | `product-model.md` template States; Build step 2; component roles | Landed |
| 3 | Layer tags | surfaces template and setup, with "component and visual rules patch gaps in the system's docs; push them upstream" | Landed; the upstream framing improves on the recommendation |
| 4 | Canonical checked in context | Canonical approval: "render it in a real layout together with the pieces it's used with" | Landed |
| 5 | Name the winner when rules conflict | Harden | Landed; evidence line corrected (below) |
| 6 | The reviewer credits only named jobs | Reviewer input "the jobs the brief names"; BLOCKING only for a named job; following the context where no job depends on it is optional | Landed well. The most consequential change |
| 7 | Possibly lighter | Not added | Right: it's a hypothesis (H3b open) |
| 8 | The value is in what the brief omits | `references/verification.md`, as an open question | Right placement; invoicing tests it |

## The four claims corrected in b074161
1. **Mode-switch placement.** The text said "most builds put the mode switch beside the search box". The data: beside the search in 17 of the 59 builds with a mode switch. Split by arm, it was **16/45 builds with the design context vs 1/14 without**, and tabs were used in 4/59 (`results/2026-12-13-pilot/mode-controls.json`).
2. **Conflicting rules.** The text said "agents follow the more procedural rule". That isn't supported. After the test fixes (v1.3/v1.4), small changes rarely nagged in any arm (S5 uptake 0 to +0.2). The tension in the text was real; the measured effect was a test artefact.
3. **The judge's setup.** The text said "a model judge holding the design context". The pilot judge saw **only the brief and the screenshots**. It still picked the context-following build in 29/30 pairs, while Phil's blind picks barely agreed (κ 0.08). It rewards completeness and feature richness without being told the rules.
4. **Why the reviewer blocked.** The claim that the BLOCKING findings were the context's own prescriptions holds, but the cause is the **old prompt's definition**: BLOCKING = "breaks a surface rule or canonical presentation". Without the context, reviewers said outright that nothing could be blocking ("no surfaces.md, so none can be confirmed as broken"), and found 0 across those builds. With the context, every block was a context rule. Some protected real jobs (a confirmation that miscounted the products to update); others didn't (row density, where a header sits). The new definition, BLOCKING = breaks a named job, removes the cause.

## Consequence for the experiment (Phil, 2026-12-15)
- **Invoicing tests the current skill, pinned to b074161.** Its semantics gain a Component roles section and layer tags in the surfaces file. The review-loop arms (C3/C4) use the new reviewer prompt, vendored at b074161, with the brief's named jobs as input.
- **Inventory stays as the record of the old version** (design-memory, reviewer vendored at 7606eaaf). The specs differ, so nothing is compared across them.
- **This makes a direct test of recommendation 1 possible:** does the mode-switch-by-search failure disappear when the semantics include component roles? `harness/mode_controls.mjs` measures it.
