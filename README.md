# product-design-context-evals

A pre-registered experiment on one question: **when a coding agent builds UI, does knowing the product make the UI fit the product, beyond what a design system gives it?**

> Design systems make agent UI correct. Only product semantics make it specific.

That's the claim under test. It's also the bet behind [product-design-context](https://github.com/PhilMcClelland/skills/tree/main/skills/product-design-context), a public agent skill that writes down a product's objects, jobs, relationships, component roles and approved patterns for agents to read before they build. What's tested is that context as the skill ships it, so a gain can't be pinned on product semantics alone. The repo reports the answer either way.

Two example outputs via Sonnet, from the inventory brief with shadcn. First is component layer guidance only, while the second also had product semantic guidance.

| ![Component layer guidance only](docs/findings/img/example-C1-typo.png) | ![Also product semantic guidance](docs/findings/img/example-C2-typo.png) |
|---|---|

Typo examples (300 entered where the shelf had 30, then Save). This one was only caught by the build with product semantics.

**So far (pilot, 80 builds, one builder model, Claude Haiku): the context changed what agents built, but not clearly which build a designer preferred.** Against the design system's docs alone, the designer preferred the context-fed build in 3 of 9 blind pairs; across every context-versus-no-context pair, 12 of 24. A model judge preferred the context-fed build every time.

| No product context (C1) | With the skill's context (C2) |
|---|---|
| ![C1](docs/findings/img/P13-C1-counting-top.png) | ![C2](docs/findings/img/P13-C2-counting-top.png) |
| The designer, blind, preferred this one | The model judge preferred this one: a counting mode, "was N" beside every input |

One pilot pair, same design system (Primer React), same brief, the top of the counting screen. More in [`docs/findings/pilot.md`](docs/findings/pilot.md).

## The bigger question: which practices make agent UI better

Today most teams hand an agent a repo with a design system in it and ask for a UI. The results are generic. This experiment tests the practices that are emerging to fix that, one rung at a time, each added to the one below and measured against it with numbers (hidden tests, blind human preference with intervals, run-to-run spread, cost) and with matched screens.

| Rung | Practice | Condition |
|---|---|---|
| 0 | Components only | C1-api |
| 1 | + the system's usage guidance | C1 |
| 2 | + the rationale behind that guidance | not yet built |
| 3 | + examples (shipped canonical code) | not yet built |
| 4 | + the product's domain model | C2 (C2-flat and C2-struct test how it's written) |
| 5 | + the new design described in the domain model's language before building | not yet built |
| 6 | + checks that feed back into the build | C3, C4 |

Deterministic checks (API coverage, types, lint, tokens) run under every rung, as base practice.

Every recommendation is labelled by its evidence: **confirmed** (a registered test passed), **supported** (an exploratory result with a clear interval) or **suggested** (a direction we haven't tested). Once the rungs that matter most are clear, the next step is how best to author each one, for example which way of writing a domain model works.

The whole process is logged: the plan and its dated amendments, every decision, the notebook, independent reviews, frozen tests with their validation, and for every build each stage's inputs, prompts and outputs.

## Where it stands (2026-12-18)

| Stage | Status |
|---|---|
| Pre-registration (thesis, hypotheses, score sheet) | Committed 2026-12-12, before the first build: [`docs/prereg.md`](docs/prereg.md); every later change dated and reasoned in [`docs/decisions.md`](docs/decisions.md) |
| **Inventory pilot**: 80 builds, 1 spec, 3 design systems (Primer React, Primer tokens + HTML, shadcn), 5 arms | Done, exploratory |
| **Invoicing**: a thin brief whose domain rules are held back, so product semantics carry information the brief doesn't | Hidden tests frozen and validated. The first 208-build batch is kept as protocol development: 41% of its builds missed a job the brief names, mostly because our instruction "Build this page" read as one screen among several. Pipeline v2 (a clearer brief, an API-coverage gate, a staged pipeline) is registered; a shakedown, then a rebuild |
| **Issue triage** (Primer React, Atlassian, Carbon, shadcn; H3's other 52 pairs; does semantics help less on a design system's home turf?) | Content and hidden tests frozen 2026-12-17 after matching 37 of 37 hand-written pages, three independent test reviews and an 8-build shakedown; the brief's scope sentence changed for pipeline v2. Built on v2 |
| Raters | Blind, pairwise, job by job, on a five-point A/B scale, asked only about jobs both builds can show. The author, who wrote the semantics, rates through the same site as crowd raters, who are vetted on check pairs that never reveal a build's condition. The rating site is live; rating starts after the rebuild |

## Findings so far (pilot, exploratory, including the nulls)

1. **Context didn't make builds more correct.** Every pilot build passed all seven brief-derived hidden tests, with or without product semantics, after five failures were reclassified as test errors by someone who knew each build's arm (disclosed in [`docs/prereg.md`](docs/prereg.md)). Correctness was at ceiling, so the question moves to design quality.
2. **Blind picks didn't favour the semantics.** In 9 blind pairs of a semantics build against a system-docs build, the author preferred the semantics build 3 times (95% CI 0.12–0.65).
3. **A model judge didn't track the designer.** The pairwise judge picked the semantics build in every one of those 9 pairs, and agreed with the designer at κ 0.08 overall. Its reasons echoed the context's prescriptions rather than the brief. The judge rubric for invoicing was rebuilt to credit only features that serve a job the brief names.
4. **Agents don't know component roles.** Mode switches were plain buttons in 55 of 59 builds, and about a third of semantics builds put them beside the search box, where they read as a filter. That finding went back into the skill.

Two pairs, with screens: [`docs/findings/pilot.md`](docs/findings/pilot.md). All pairs and agreement statistics: [`results/2026-12-13-pilot/pairs.md`](results/2026-12-13-pilot/pairs.md).

## What would falsify the claim

Pre-registered, from [`docs/prereg.md`](docs/prereg.md):

- **H3 (primary):** semantics builds are no better than system-only builds in blind human ratings.
- **H3b (primary):** structured semantics (with reasons) are no better than the same statements as a flat list. If so, the semantics work as a detailed spec and nothing more.
- **A1 (harm check, not a significance test):** semantics arms leave more builds unfinished than their system-only pairs. Reported with its interval next to any gain.

**What would make the author rewrite the skill** is registered too, with the pair plan behind it (R1–R4 in [`docs/prereg.md`](docs/prereg.md)). The headline: if the data rule out a designer preferring the semantics builds 2 times in 3 (the upper 95% bound below 2/3: at most 59 of the 103 pairs), the skill stops claiming to improve design and becomes a requirements tool. The skill version is pinned for the whole test.

Post-hoc choices are disclosed there too: the test fixes from the shakedown were written seeing which arm each build came from, and the harm check was added after two context-fed shakedown builds came out unfinished.

The invoicing batch tests H3 where it should be strongest: the brief leaves the domain rules out, and only the semantics carry them.

## Which results count

- **Primary (confirmatory):** H3 and H3b, each a one-sided exact binomial at α 0.05. The A1 harm check (unfinished builds by arm) is reported with its interval beside them.
- **Secondary (pre-registered on 2026-12-12):** H1, H2, H4–H7.
- **Exploratory (added after the pilot, each logged before its data existed):** H3c (do the reasons matter?), H8 (home turf), H9 (sameness across domains), the C2-struct and C1-api arms, analyses A2–A3. Reported, never used to rescue a primary null.

## How it works

- **Arms.** C0 no system · C1 the design system as published · C1-api its package only · C2 C1 + product semantics · C2-flat the same statements as a flat list · C2-struct structure without reasons · C3 C1 + a review loop · C4 C2 + a review loop. [`conditions/`](conditions/), [`systems/`](systems/)
- **Builds.** A fresh agent in an isolated container with an empty home gets the brief and only its arm's context. Failures are never retried away. [`harness/`](harness/)
- **Hidden tests.** Playwright, by role and accessible name only, so they're design-neutral and accessibility is part of correctness. Every test version is validated against hand-written should-pass and should-fail pages, written by an agent that never sees the tests, with expectations registered first. [`specs/`](specs/), [`harness/variants/`](harness/variants/), [`docs/reviews/test-validation/`](docs/reviews/test-validation/)
- **Judgement.** Blind human pairs, judged per job the brief names. A model judge is reported only where it agrees with the human raters (κ ≥ 0.4 on the same pairs), and is never a decision rule. [`docs/judge/`](docs/judge/)
- **Record.** Every decision and who made it: [`docs/decisions.md`](docs/decisions.md). The lab notebook: [`docs/notebook/`](docs/notebook/). Independent reviews at each gate: [`docs/reviews/`](docs/reviews/). Prior work: [`docs/prior-art/`](docs/prior-art/).

## How this repo is published

It's an allowlisted export of a private working repo. Raw build records and the build-to-arm mappings for unrated batches stay private until every rater has finished, so ratings stay blind. Third-party design-system guidance is cited, never copied.

By Phil McClelland. MIT licence.
