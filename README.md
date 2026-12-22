# product-design-context-evals

Which design-system practices make agent-built UI better? Most teams hand a coding agent a repo with a design system in it, ask for a UI, and get something generic. This pre-registered experiment tests the practices emerging to fix that, one at a time, measured by hidden tests and blind human ratings and shown in screens. Results are reported whichever way they go.

The central claim under test is that product semantics make agent UI specific to the product, beyond what a design system gives. It's the bet behind [product-design-context](https://github.com/PhilMcClelland/skills/tree/main/skills/product-design-context), a public agent skill that writes down a product's objects, jobs, relationships, component roles and approved patterns for agents to read before they build. What's tested is that context as the skill ships it.

Two example outputs via Sonnet, from the inventory brief with shadcn. First is component layer guidance only, while the second also had product semantic guidance.

| ![Component layer guidance only](docs/findings/img/example-C1-reorder.png) | ![Also product semantic guidance](docs/findings/img/example-C2-reorder.png) |
|---|---|

Reorder lists. Only the build with product semantics says how many of each to order.

## So far (pilot, exploratory, including the nulls)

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

## The practices, as a ladder

Each rung adds one practice to the one below. Built rungs are measured against the one below: hidden tests, blind human preference with intervals, run-to-run spread, and cost, alongside matched screens.

| Rung | Practice | Condition |
|---|---|---|
| 0 | Components only | C1-api |
| 1 | + the system's usage guidance | C1 |
| 2 | + the rationale behind that guidance | not yet built |
| 3 | + examples (shipped canonical code) | not yet built |
| 4 | + the product's domain model | C2 (C2-flat and C2-struct test how it's written) |
| 5 | + the new design described in the domain model's language before building | not yet built |
| 6 | + checks that feed back into the build | C3, C4 |

- **Context or step.** Rungs 0 to 4 are what the agent knows; rungs 5 and 6 will be steps that turn one output into another.
- **Base practice under every rung.** Deterministic checks run for every condition: typecheck, lint, a gate that sends a build back once if it never calls the API a job in the brief needs, and a render check that sends it back once if the page goes blank or a tab can't be clicked.
- **Claims are labelled by their evidence:** **confirmed** (a registered test passed), **supported** (an exploratory result with a clear interval) or **suggested** (a direction we haven't tested).
- **Next.** Once the rungs that matter most are clear, the next question is how best to author each one.
- **Cost beside every result.** Each build records its agent cost, tokens, turns and time per step, and the size of the context it was handed. What each rung takes a team to write is logged in [`docs/costs/authoring.md`](docs/costs/authoring.md).

## Where it stands (2026-12-21)

| Stage | Status |
|---|---|
| Pre-registration | Committed 2026-12-12, before the first build: [`docs/prereg.md`](docs/prereg.md). Every later change is dated and reasoned in [`docs/decisions.md`](docs/decisions.md) |
| **Invoicing**: a thin brief whose domain rules are held back, so only the semantics carry them | Built: 208 builds on pipeline v3, blind. Getting there took two pipeline fixes, each registered before its shakedown. v2 clarified the brief and added the API gate. v3 added a render check, because 3 builds in a 29-build shakedown crashed at runtime on props their types allowed, and the builder had no browser to see it. The v3 shakedown passed: 28 of 29 complete by eye, against a 90% bar. Hidden tests are at v1.4, validated against 66 hand-written pages. They still miss some steps that work, so correctness numbers wait for v1.5. The first 208-build batch is kept as protocol development |
| **Issue triage** (Primer React, Atlassian, Carbon, shadcn; does semantics help less on a design system's home turf?) | Content and hidden tests frozen after matching 37 of 37 hand-written pages, three independent test reviews and an 8-build shakedown. Built on pipeline v2 |
| **Rating** | Blind, pairwise, job by job, on a five-point A/B scale, asked only about jobs both builds can show. The author, who wrote the semantics, rates through the same site as crowd raters, who are vetted on check pairs that never reveal a build's condition. Set inv-3 (132 pairs, 10 repeats, 4 check pairs) opened 2026-12-21, after a code check that no pair shows a build against a blank screen. Unless vetted raters cover at least 90% of the pairs, the author's own picks are the confirmatory ones, and a result from them is reported as confirmed by the author's ratings |

## What would falsify the claim

Pre-registered, from [`docs/prereg.md`](docs/prereg.md):

- **H3 (primary):** semantics builds are no better than system-only builds in blind human ratings.
- **H3b (primary):** structured semantics are no better than the same statements as a flat list. If so, the semantics work as a detailed spec and nothing more.
- **A1 (harm check):** semantics conditions leave more builds unfinished than their system-only pairs. Reported with its interval next to any gain.

**What would make the author rewrite the skill** is registered too (R1–R4). The headline: if the data rule out a designer preferring the semantics builds 2 times in 3 (at most 59 of the 103 pairs), the skill stops claiming to improve design and becomes a requirements tool. The skill version is pinned for the whole test.

Ratings go first where prior work has no answer: H3, then whether review loops improve design quality (H4, H5), then H3b. Correctness, docs versus package, and run-to-run spread come from the hidden tests at no rating cost.

## Limits

- **One builder model.** Every build is Claude Haiku, so results speak for that model, not for coding agents in general.
- **Public design systems only.** Primer, Carbon, shadcn and Atlassian are all in the models' training data. A private system isn't, which is where usage guidance should matter most ([Gusto's eval-driven design systems posts](docs/prior-art/README.md)), so the difference between components alone and components with usage guidance may understate it.
- **Hidden tests miss some working steps.** On builds they weren't developed on, they score steps a person can complete as unfinished. Completion is always reported two ways: as the tests score it, and with blind by-eye verdicts applied.

## How it works

- **Conditions** are config files, one per condition ([`conditions/`](conditions/)): what context the agent gets, which steps run, and whether each check only measures or sends the build back. A CI check fails unless conditions differ only where declared.
- **Builds.** A fresh agent in an isolated container with an empty home gets the brief and its condition's context. A build is never retried or picked from several: each runs once through the same steps ([`harness/`](harness/)), and every step's inputs, prompts and outputs are recorded.
- **Hidden tests.** Playwright, by role and accessible name only, so they're design-neutral and accessibility is part of correctness. Every version is validated against hand-written should-pass and should-fail pages, written by an agent that never sees the tests, with expectations registered first ([`specs/`](specs/), [`docs/reviews/test-validation/`](docs/reviews/test-validation/)).
- **Rating sets** are checked by code before anyone sees them: a pair is shown only for jobs both builds can show, and a set with any gap our pipeline caused is refused.
- **Judgement.** Blind human pairs, judged per job. A model judge is reported only where it agrees with the human raters (κ ≥ 0.4 on the same pairs), and never decides anything ([`docs/judge/`](docs/judge/)).
- **Record.** Decisions and who made them ([`docs/decisions.md`](docs/decisions.md)), the lab notebook ([`docs/notebook/`](docs/notebook/)), independent reviews at each gate ([`docs/reviews/`](docs/reviews/)) and prior work ([`docs/prior-art/`](docs/prior-art/)).

## How this repo is published

It's an allowlisted export of a private working repo. Raw build records and the build-to-condition mappings for unrated batches stay private until every rater has finished. Third-party design-system guidance is cited, never copied.

By Phil McClelland. MIT licence.
