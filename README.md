# product-design-context-evals

Which design-system practices make agent-built UI better? Most teams hand a coding agent a repo with a design system in it, ask for a UI, and get something generic. This pre-registered experiment tests the practices emerging to fix that, one rung of a ladder at a time, measured by hidden tests and blind human ratings. Results are reported whichever way they go.

![This round's two questions. H3: does telling a coding agent about the product (its objects, jobs and rules) make the UI it builds better than the design system's own guidance alone? H3b: does the way that description is written matter, or would the same statements as a flat list do as well? C1 is the design system and its usage docs (rung 1). C2 adds a description of the product, with reasons, and example code for the product (rung 4). C2-flat adds the same statements as a flat list and the same example code, with no reasons or structure. H3 compares C1 with C2; H3b compares C2 with C2-flat. The ladder: 0 components only, 1 usage guidance, 2 rationale, 3 the design system's own examples, 4 the product's domain model plus product examples, 5 designing in the domain model's language before building, 6 checks fed back. Rungs 1 and 4 are compared this round; 0 and 6 are built and reported as exploratory; 2, 3 and 5 come later, rung 3 first. Later rungs are screened cheaply before any rating, a measure screens only once it agrees with this round's blind picks, and how to write a rung is studied only once it helps. Each rung names whose practice it follows: usage guidance after each system's published docs and Sam Rose; rationale closest to Yesenia Perez-Cruz; examples after Gusto (Jay Johnson); the domain model and designing in its language after the product-design-context skill, by the study's author, drawing on Yesenia Perez-Cruz; checks fed back closest to Kaelig's isolated-critic loops and Fern's design-review agent in CI.](docs/findings/img/ladder.svg)

The product description (the "semantics" in the pre-registration) is what [product-design-context](https://github.com/PhilMcClelland/skills/tree/main/skills/product-design-context) writes down: a public agent skill for a product's objects, jobs, relationships, component roles and approved patterns. What's tested is that context as the skill ships it.

## Where it stands (2026-12-24)

- **Pre-registration.** Committed 2026-12-12, before the first build: [`docs/prereg.md`](docs/prereg.md). Every later change is dated and reasoned in [`docs/decisions.md`](docs/decisions.md).
- **Invoicing.** 208 builds, blind. A thin brief whose domain rules are held back, so only the product description carries them. Rating opened 2026-12-21.
- **Issue triage.** 104 builds of C1 and C2, blind, on Primer React, Atlassian, Carbon and shadcn: does the product description help less on a design system's home turf? Rating set prepared.
- **Rating.** H3 pairs first, then H3b. Nothing has been tallied.

## This round

**Two confirmatory tests.**
- **H3: does the product description help?** C2 builds against C1 builds, invoicing and triage pooled. C1 is the design system and its usage guidance (rung 1). C2 adds the product's domain model and example code for the product (rung 4).
- **H3b: does the way it's written help?** C2 against C2-flat, which gets the same statements as a flat list, with the same example code and no reasons or structure. If C2-flat does as well, the description is working as a detailed spec, and the skill should say so.

Each is tested at α 0.05, as first registered. Both rest on the author's blind picks, so a pass is reported as confirmed by the author's ratings. Other raters come later, as a separate replication registered before they start. It can strengthen or weaken the author's result, and doesn't replace it.

**Deferred.** C2-struct (the structure without the reasons) and whether a review loop helps (C3, C4). Their builds are kept, and any picks are reported as exploratory. The next study adds rung 3, the design system's own examples (shadcn blocks, Carbon patterns, Primer and Atlassian pattern pages), to C1, with C2 alongside.

**Exploratory.** On the triage set, raters also answer "Which is more specific to this product?" after the overall pick. That's the thesis's own claim, measured apart from overall quality.

**Cheap measures have to earn their place.** Completion, contrast, inline dialogs, the agent navigator and build effort cost no rating time. Each one may screen later rungs only if it agrees with the author's picks on this round's pairs, by a rule written before the tally. A measure that doesn't agree screens nothing, and later rungs get a small rated sample instead.

Claims are labelled by their evidence: **confirmed** (a registered test passed), **supported** (an exploratory result with a clear interval) or **suggested** (a direction we haven't tested).

## How it works

Each build is a fresh agent in an isolated container, given the brief and its condition's files, and run once through the same steps. Conditions differ only in the context they place, and a CI check enforces that. Hidden tests decide whether each job works, and they're tested against hand-written pages first. Blind raters then compare screens of two builds, job by job, with no labels. Diagrams, the full condition list, whose practice each rung follows and the reasons for each step: [`docs/process/methods.md`](docs/process/methods.md).

A model judge is reported only where it agrees with the human raters (κ ≥ 0.4 on the same pairs), and never decides anything ([`docs/judge/`](docs/judge/)).

## So far (pilot, exploratory, including the nulls)

Two example outputs via Sonnet, from the inventory brief with shadcn. First is component layer guidance only, while the second also had product semantic guidance.

| ![Component layer guidance only](docs/findings/img/example-C1-reorder.png) | ![Also product semantic guidance](docs/findings/img/example-C2-reorder.png) |
|---|---|

Reorder lists. Only the build with product semantics says how many of each to order.

The pilot ran 80 builds of one spec across three design systems, all with Claude Haiku. **The context changed what agents built, but not clearly which build a designer preferred.**

| No product context (C1) | With the skill's context (C2) |
|---|---|
| ![C1](docs/findings/img/P13-C1-counting-top.png) | ![C2](docs/findings/img/P13-C2-counting-top.png) |
| The designer, blind, preferred this one | The model judge preferred this one: a counting mode, "was N" beside every input |

1. **Context didn't make builds more correct.** Every pilot build passed all seven brief-derived hidden tests, even builds with no design system, after five failures were reclassified as test errors by someone who knew each build's condition (disclosed in [`docs/prereg.md`](docs/prereg.md)). Correctness was at ceiling, so the question moved to design quality.
2. **Blind picks didn't favour the semantics.** In 9 blind pairs against the design system's docs alone, the author preferred the semantics build 3 times (95% CI 0.12–0.65).
3. **A model judge didn't track the designer.** It picked the semantics build in all 9, and agreed with the designer at κ 0.08 overall. Its reasons echoed the context rather than the brief, so the judge rubric was rebuilt to credit only features that serve a job the brief names.
4. **Agents don't know component roles.** Mode switches were plain buttons in 55 of 59 builds, and about a third of semantics builds put them beside the search box, where they read as a filter. That finding went back into the skill.

Pairs with screens: [`docs/findings/pilot.md`](docs/findings/pilot.md). All pairs and agreement statistics: [`results/2026-12-13-pilot/pairs.md`](results/2026-12-13-pilot/pairs.md).

## What would falsify the claim

Pre-registered, from [`docs/prereg.md`](docs/prereg.md):

- **H3 (confirmatory):** semantics builds are no better than system-only builds in blind human ratings.
- **A1 (harm check):** semantics conditions leave more builds unfinished than their system-only pairs. Reported with its interval next to any gain.
- **H3b (confirmatory):** structured semantics are no better than the same statements as a flat list. Its pairs are rated after H3's.

**What would make the author rewrite the skill** is registered too (R1–R4). The headline: if the data rule out a designer preferring the semantics builds 2 times in 3 (at most 59 of the 103 pairs), the skill stops claiming to improve design and becomes a requirements tool. If they rule out a 64% preference over the flat list (at most 25 of 51), the skill's templates become plain requirement lists. The skill version is pinned for the whole test.

Correctness, docs versus package, and run-to-run spread come from the hidden tests at no rating cost.

## Limits

- **One builder model.** Every build is Claude Haiku, so results speak for that model, not for coding agents in general.
- **Our framing.** Product semantics is the hypothesis this study chose to test. An independent designer given only the goal framed it around design-system conformance, where instructions live, and existing product code instead. Later studies add those angles.
- **Usage guidance differs by system.** Primer, Carbon and Atlassian publish guidance on which part to use for which job, and C1 gets it. shadcn ships components and an agent skill but little of that guidance, so for shadcn C1 sits close to components alone. Results are reported per system as well as pooled.
- **Public design systems only.** Primer, Carbon, shadcn and Atlassian are all in the models' training data. A private system isn't, which is where usage guidance should matter most ([Gusto's eval-driven design systems posts](docs/prior-art/README.md)), so the difference between components alone and components with usage guidance may understate it.
- **Hidden tests miss some working steps.** On builds they weren't developed on, they score steps a person can complete as unfinished. Completion is always reported two ways: as the tests score it, and with blind by-eye verdicts applied.

## Record

Decisions and who made them ([`docs/decisions.md`](docs/decisions.md)), the lab notebook ([`docs/notebook/`](docs/notebook/)), independent reviews at each gate ([`docs/reviews/`](docs/reviews/)) and prior work ([`docs/prior-art/`](docs/prior-art/)).

## How this repo is published

It's an allowlisted export of a private working repo. Raw build records and the build-to-condition mappings for unrated batches stay private until every rater has finished. Third-party design-system guidance is cited, never copied.

By Phil McClelland. MIT licence.
