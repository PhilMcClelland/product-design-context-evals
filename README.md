# product-design-context-evals

A pre-registered experiment on one question: **when a coding agent builds UI, does knowing the product make the UI fit the product, beyond what a design system gives it?**

> Design systems make agent UI correct. Only product semantics make it specific.

That's the claim under test. It's also the bet behind [product-design-context](https://github.com/PhilMcClelland/skills/tree/main/skills/product-design-context), a public agent skill that writes down a product's objects, jobs, relationships, component roles and approved patterns for agents to read before they build. What's tested is that context as the skill ships it, so a gain can't be pinned on product semantics alone. The repo reports the answer either way.

**So far (pilot, 80 builds): the context changed what agents built, but not which build a designer preferred.** A model judge preferred the context-fed builds every time; the designer did a third of the time.

| No product context (C1) | With the skill's context (C2) |
|---|---|
| ![C1](docs/findings/img/P13-C1-03-counting-3-rows.png) | ![C2](docs/findings/img/P13-C2-03-counting-3-rows.png) |
| The designer, blind, preferred this one | The model judge preferred this one: a counting mode, "was N" beside every input |

One pilot pair, same design system (Primer React), same brief. More in [`docs/findings/pilot.md`](docs/findings/pilot.md).

## Where it stands (2026-12-16)

| Stage | Status |
|---|---|
| Pre-registration (thesis, hypotheses, score sheet) | Committed 2026-12-12, before the first build: [`docs/prereg.md`](docs/prereg.md) |
| **Inventory pilot**: 80 builds, 1 spec, 3 design systems (Primer React, Primer tokens + HTML, shadcn), 5 arms | Done, exploratory |
| **Invoicing spec**: a thin brief whose domain rules are held back, so product semantics carry information the brief doesn't | Hidden tests validated against 41 hand-written pages and re-scored on a 20-build shakedown of real agent builds; 172-build batch next (C1 and C2 at 17 per system, giving 51 of H3's 100 pairs) |
| Issue-triage spec (tests whether semantics help less on a design system's home turf; supplies H3's other ~49 pairs) | Planned. **H3 is decided only after it**; invoicing alone gives an estimate and can trigger R1 early |
| Raters | One blind rater so far (the author); additional raters forthcoming |

## Findings so far (pilot, exploratory, including the nulls)

1. **Context didn't make builds more correct.** Every pilot build passed every hidden test, with or without product semantics. Correctness was at ceiling, so the question moves to design quality.
2. **Blind picks didn't favour the semantics.** In 9 blind pairs of a semantics build against a system-docs build, the author preferred the semantics build 3 times (95% CI 0.12–0.65).
3. **A model judge didn't track the designer.** The pairwise judge picked the semantics build in every one of those 9 pairs, and agreed with the designer at κ 0.08 overall. Its reasons echoed the context's prescriptions rather than the brief. The judge rubric for invoicing was rebuilt to credit only features that serve a job the brief names.
4. **Agents don't know component roles.** Mode switches were plain buttons in 55 of 59 builds, and about a third of semantics builds put them beside the search box, where they read as a filter. That finding went back into the skill.

Two pairs, with screens: [`docs/findings/pilot.md`](docs/findings/pilot.md). All pairs and agreement statistics: [`results/2026-12-13-pilot/pairs.md`](results/2026-12-13-pilot/pairs.md).

## What would falsify the claim

Pre-registered, from [`docs/prereg.md`](docs/prereg.md):

- **H3 (primary):** semantics builds are no better than system-only builds in blind human ratings.
- **H3b (primary):** structured semantics (with reasons) are no better than the same statements as a flat list. If so, the semantics work as a detailed spec and nothing more.
- **A1 (harm check):** semantics arms leave more builds unfinished than their system-only pairs. A cost reported next to any gain.

**What would make the author rewrite the skill** is registered too, with the pair plan behind it (R1–R5 in [`docs/prereg.md`](docs/prereg.md)). The headline: if blind raters prefer the semantics builds in fewer than 2 of 3 of the ~100 C2-vs-C1 pairs (or invoicing's 51 already rule 2/3 out), the skill stops claiming to improve design and becomes a requirements tool.

Post-hoc choices are disclosed there too: the test fixes from the shakedown were written seeing which arm each build came from, and the harm check was added after two context-fed shakedown builds came out unfinished.

The invoicing batch tests H3 where it should be strongest: the brief leaves the domain rules out, and only the semantics carry them.

## Which results count

- **Primary (confirmatory):** H3, H3b, and the A1 harm check.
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
