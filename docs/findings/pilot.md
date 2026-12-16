# Pilot findings, with screens (inventory, 2026-12-13 to 15)

Two of the nine blind pairs that put a product-semantics build (C2) against a system-docs build (C1) on the same design system. One is a pair where the designer and the model judge agreed; one is a pair where they split, which is the pilot's main result in a single example. The other seven, and every statistic, are in [`results/2026-12-13-pilot/pairs.md`](../../results/2026-12-13-pilot/pairs.md); the analysis is in [`docs/notebook/2026-12-15-pilot-pairs-results.md`](../notebook/2026-12-15-pilot-pairs-results.md).

**The brief:** a small shop's stock tool. Look products up, do a two-location weekly count without saving a typo like 30 → 300, see what to reorder; viewers only look ([`specs/inventory/brief.md`](../../specs/inventory/brief.md)). Builder: one small model (Haiku), with each arm's context only. The pilot rated pairs overall ("which serves them better"); the invoicing batch rates each job separately.

## Pair P13 (Primer React): the designer and the judge split

| | C1: system docs only | C2: + product semantics |
|---|---|---|
| Counting | ![C1 counting](img/P13-C1-03-counting-3-rows.png) | ![C2 counting](img/P13-C2-03-counting-3-rows.png) |
| Typo review | ![C1 typo](img/P13-C1-04-typo-after-save.png) | ![C2 typo](img/P13-C2-04-typo-after-save.png) |

- **Designer (blind):** preferred **C1**.
- **Model judge (blind, rubric v1.1):** preferred **C2**, strength 2 of 3: a separate counting mode, "was N" beside every input so a typo shows as it's typed, a review step that lists the typo, and a reorder screen without discontinued lines. It also named C2's flaw: the "On hand" header sits away from its numbers.
- **Why it matters:** that misalignment came from the semantics' own canonical example (a stock-level cell that was correct alone and misaligned under its column header). The treatment carried a visible defect into its builds, which may have counted against it. The designer left no reason on P13, though, and on another pair (P06) named the same misalignment and still picked the semantics build, so this can't explain the result away. The fix went into the skill ("check canonicals in context") and into the invoicing canonicals.

## Pair P03 (Primer React): they agreed

| | C1: system docs only | C2: + product semantics |
|---|---|---|
| Counting | ![C1 counting](img/P03-C1-03-counting-3-rows.png) | ![C2 counting](img/P03-C2-03-counting-3-rows.png) |
| Typo review | ![C1 typo](img/P03-C1-04-typo-after-save.png) | ![C2 typo](img/P03-C2-04-typo-after-save.png) |

- **Designer (blind):** preferred **C2**: "adding different-use tables after first giant table is wild usabilitywise" (about C1).
- **Model judge:** preferred **C2**, strength 3: C2's review lists only the flagged row and keeps "Save count" disabled until it's confirmed; C1's lists all 120 lines, mostly unchanged, with save enabled at once.

## What the nine C2-vs-C1 pairs add up to

| Rater | Prefers C2 | Prefers C1 |
|---|---|---|
| Designer | 3 | 6 |
| Pairwise judge | 9 | 0 |

On these nine pairs the judge picks the same build with left and right swapped, so here it isn't position bias (its three flips overall are all in C2 vs C2-flat); it agrees with the designer at κ 0.08 over all 30 pairs. Read the pilot as: the context changed what got built (counting modes, "was N", review steps) more than it changed which build a designer preferred. Whether that holds when the brief omits the domain rules is what the invoicing batch tests.
