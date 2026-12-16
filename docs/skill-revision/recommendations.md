# Recommendations for the design-memory skill (living list)

Each entry cites its evidence and how strong it is. These come from the inventory pilot, so they're directions, not conclusions. Update as invoicing and the full grid report.

| # | Recommendation | Evidence | Strength |
|---|---|---|---|
| 1 | **Add a component-roles layer**, or a rule to supply one when the system lacks it. A view switch is navigation and sits with the views; a button acts on what's beside it; never place a control where it reads as acting on an input it doesn't act on. | Mode switches were tabs in 4/59 builds, and sat beside the search in 16/45 semantics builds vs 1/14 others (`results/2026-12-13-pilot/mode-controls.json`). Phil's critiques flagged it in P04 and D1. | Concrete pilot data |
| 2 | **When the semantics create a mode or surface, state how people enter and leave it,** or ask whether a mode is needed. | "The same list, in counting mode" created the switch with no guidance: the gap behind #1. | Reasoned from the pilot |
| 3 | **Tag statements by layer** (product, component, visual) inside the skill. | The largest uptake was visual (S6, state isn't colour alone, +0.6 to +1.0): accessibility the system docs should own (`docs/layers/inventory.md`, summary "by layer"). | Concrete pilot data |
| 4 | **Check canonical examples in context, with their companions.** | The StockLevel cell misaligned under its column header, only in semantics builds, and Phil spotted it (P06). Fixed in content v1.1 with `StockLevelHeader`. | Concrete pilot data |
| 5 | **Resolve "save after review" vs "don't nag"**: state the threshold and which rule wins. | Builders handled the trade-off inconsistently. The measured S5 effect was an artefact, but the textual tension is real. | Reasoned |
| 6 | **The reviewer (verification loop) credits only jobs the brief names**; everything else is optional. | The C3 reviewer found 0 BLOCKING in 14/15 builds vs 1–4 in C4. The pairwise judge picked the semantics side in 29/30 pairs vs Phil, κ 0.08. | Concrete pilot data on judges; inferred for the reviewer |
| 7 | **Possibly lighter:** keep reasons only where they change decisions. | C2-flat ≈ C2 on uptake. Whether reasons change quality is H3b, still open (pilot 4/6). | Hypothesis |
| 8 | **The core pitch: capture what the brief leaves out.** | Inventory's brief stated every rule, so the semantics could only refine. The invoicing spec tests domain knowledge the brief omits. | Hypothesis (invoicing tests it) |
