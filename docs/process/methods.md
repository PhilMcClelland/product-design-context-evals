# Methods

How a build is made, scored and rated, in more detail than the [README](../../README.md). The registered rules are in [`docs/prereg.md`](../prereg.md); every later change is dated in [`docs/decisions.md`](../decisions.md).

## The conditions

Each condition is a config file in [`conditions/`](../../conditions/). A CI check fails unless conditions differ only where declared: the context placed, a check's mode and the review loop.

| Condition | The builder gets | This round |
|---|---|---|
| C1 | The design system as it ships: its scaffold, its agent files and its published usage guidance | **Compared (H3)**, rung 1 |
| C2 | C1, plus the product description (objects, jobs, rules and surfaces, with the reason for each rule) and example code for the product | **Compared (H3)**, rung 4 |
| C0 | The brief alone, no design system | Exploratory |
| C1-api | C1 without the usage guidance | Exploratory |
| C2-flat | C1, plus the same rules as C2 as a flat list, and the example code | **Compared (H3b)**, against C2 |
| C2-struct | C1, plus C2's structure without its reasons, and the example code | Deferred (authoring) |
| C3 | C1, then a review loop whose reviewer has no product description | Deferred (authoring) |
| C4 | C2, then a review loop whose reviewer has the product description | Deferred (authoring) |

## Whose practices

Each rung, and each step that differs, stands for a practice someone in the community uses. The figures mark it "after:" where ours follows theirs and "closest to:" where ours only approximates it. Fuller notes and sources: [`docs/prior-art/`](../prior-art/README.md).

In Birgitta Böckeler's terms ([harness engineering](https://martinfowler.com/articles/harness-engineering.html)), rungs 0 to 5 are guides, given before the agent works; the gates, review loops and rating are sensors, applied after.

| Rung or step | After | How close ours is |
|---|---|---|
| 1, usage guidance | Each design system's own published docs. Sam Rose's harness found "the docs accounted for most of the improvement" ([post](https://samrose.me/blog/ds-harness/)) | Close. His docs were generated for a toy six-component system; ours are what Primer, Carbon, shadcn and Atlassian publish |
| 2, rationale | Norihiko Suehiro (Rakus): with the reasons cut from their component and token rules, the agent misjudged where each rule applies; short rules, always with the reason ([note, 2026-12-07](https://note.com/magic_iguana5826/n/nc8214dc8f0de); anecdote, one informal trial, no runs or model reported). Yesenia Perez-Cruz: "I had documented the output, but not the reasoning that led to it" ([plateau post](https://yeseniaperezcruz.substack.com/p/the-plateau-of-sad-gray-icons)) | Close to Suehiro: his reasons were on design-system rules, as ours would be, but for his team's own new system, not a public one. Approximate to Yesenia: her reasoning was about one product's density, and her fix was structural. Not built |
| 3, the design system's own examples | The examples and patterns each system publishes (shadcn blocks, Carbon patterns, Primer and Atlassian pattern pages). As practice, Gusto, Jay Johnson: validated, copy-ready examples in each component's schema, "copy from .meta().examples. Don't invent." ([part 1](https://engineering.gusto.com/eval-driven-design-systems-8f781dc2dacb)) | Not built; the next study. Ours would use what each public system already publishes, not examples validated against a schema |
| 4, the product: domain model plus product examples (C2) | The [product-design-context](https://github.com/PhilMcClelland/skills/tree/main/skills/product-design-context) skill, by the study's author, drawing on Yesenia Perez-Cruz's product semantics writing ([*Beyond Consistency*](https://yeseniaperezcruz.substack.com/)), including her finding that "real product examples had a bigger impact than any design principle or UI rule I wrote". Fern's own motivating failure ([Fern, Rhizome](https://buildwithfern.com/post/rhizome-design-system)), an onboarding change whose screen order no longer matched the new logic, is the kind of product-model failure token and component rules can't catch | Ours as the skill ships it. The author wrote both the skill and the study, which is why the author's picks are labelled. Some of the skill's rules are its own, not hers: the cheapest-first grammar ladder is one ([notes](../prior-art/yesenia-substack.md)) |
| 5, designing in the domain model's language | The skill's build step: decide the object and the work, then the surface, roles and relationships, before code | Not built |
| 6, checks fed back (C3, C4) | Kaelig Deloumeau-Prigent's hill climbing: several isolated critic agents grade the UI against criteria, "design crits over and over", until they agree within a point ([The Loop, 30:00](https://www.youtube.com/watch?v=DvGqknVOVEQ)). Fern's design-review agent in CI comments on each PR in three tiers (needs changes, for a designer, advisory), and agents fix the findings themselves ([Fern, Rhizome](https://buildwithfern.com/post/rhizome-design-system)) | Closest to. Ours is one fresh reviewer per round, for up to three rounds, with no score to agree on, before the build is scored. Fern reports coverage and throughput, not whether the UI got better |
| Learnings back into the rules | GitHub's Replica, an open-source design harness, keeps a person in charge of which review learnings become rules ([announcement](https://github.blog/open-source/maintainers/the-best-things-in-open-source-are-built-together/)) | Closest to. The skill's rules change only between rounds, by the author, through the registered rewrite rules and the failure reading |
| Gates, under every rung | Gusto's deterministic scorers (prop, enum and import validity, [part 2](https://engineering.gusto.com/eval-driven-design-systems-part-2-5b989d492281)), Sam Rose's `ds check` (tsc, ESLint, audits), Fern's deterministic `check:design-system` and tests that fail on contrast under 4.5:1 and on retired tokens ([Fern, Rhizome](https://buildwithfern.com/post/rhizome-design-system); direct practice support for the accessibility gates planned for phase 2, decisions 2026-12-23), and Kaelig's "reinforcement loops or coercion loops that tell the agents what not to do" (The Loop, 7:57) | Close to Sam Rose and Kaelig; closest to Gusto. Our gate makes the final build's component use correct, so it can't show what the agent knew. Gusto instead measures first drafts, before any fix-up, which is how they see whether their schema context works. The evidence: the measure adapted from their scorers gave every kept build 1.0, because each had passed `tsc`, which refuses an undeclared prop, an illegal literal for a union prop and a bad import ([notebook](../notebook/2026-12-22-component-correctness.md)) |
| Phase-2 accessibility gates (planned) | The W3C [ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/): expected keyboard and focus behaviour per widget; WCAG 2.2 for contrast and target size | After, once built. Code checks every condition alike, with an exception for a design system's own defaults (decisions, 2026-12-23) |

## The pipeline

Two figures. Each box says who runs it, what it does, and what it's told or sees. They're regenerated by `python3 -I docs/process/study_diagram.py`, and CI fails if they stop matching `conditions/*.json`.

![How the study works, 1 of 2: developing the hidden tests, then the shakedown that gates each pipeline version](../findings/img/how-it-works-method.svg)

![How the study works, 2 of 2: a batch, scoring and rating](../findings/img/how-it-works-batch.svg)

## Detail the boxes leave out

- **Hidden tests.** Playwright, by role and accessible name only, so they're design-neutral and accessibility is part of correctness ([`specs/`](../../specs/)). Each version is validated against hand-written should-pass and should-fail pages, with expected results registered before the run ([`docs/reviews/test-validation/`](../reviews/test-validation/)). Since 2026-12-22 a version also freezes only after a re-score on builds it wasn't written on. The versions these batches use froze on in-sample validation, before that rule.
- **Shakedown and acceptance.** 24 to 29 builds through the whole pipeline. The registered rule: at least 90% of builds complete (by the tests, or by eye where they miss), typecheck, lint and build at 100%, and nothing that passed before regresses. The agent applies the rule. The owner rules on borderline by-eye cases and approves each pipeline change. Each fix is registered before the next shakedown.
- **Batches.** Invoicing: 208 builds, all eight conditions, base pipeline v3. Issue triage: 104 builds, C1 and C2 only, v3.1, which added the typecheck-and-lint gate and empty-panel detection in the render check.
- **Build.** A fresh agent in an isolated container with an empty home. The brief, verbatim, is its only prompt; the condition's files sit in its workspace ([`harness/`](../../harness/)). Every step's inputs, prompts and outputs are recorded.
- **Gates.** A failing gate resumes the builder once with a fixed message naming only what failed, then checks again. Two more checks only measure: an AI-tells scan and the skill's own UI check.
- **Review loop** (C3 and C4 only). A fresh reviewer sees the one-line user goal, the diff, screenshots, check output and an AI-tells list, plus the product description in C4. The builder fixes what it marks blocking, for up to three rounds.
- **Is each job done?** The hidden tests are the registered measure. A blind agent checks, by clicking through the running app, only the screens the tests failed or couldn't reach; its verdicts are applied on top, and completion is reported both ways. An agent navigator, told who it is and the job, tries each job it was validated on (triage B1, B2, B4 and B6 a to c; invoicing B1). It's exploratory and decides nothing registered.
- **Rating.** Pairs are drawn at random within one design system before anyone looks. A rating set is checked by code first: a job is asked only if both builds can show it, and a set with any gap our pipeline caused is refused. Raters see the screens of two builds side by side, with no labels. Job picks are optional; one overall pick per pair, on a five-point A/B scale, is required, and only its direction counts. Catch pairs and repeats are mixed in.
- **Second question on triage.** After the overall pick, the triage set also asks "Which is more specific to this product?" on the same scale. It's exploratory, and the overall question is unchanged, so H3 still pools both sets.
- **Whose picks count.** The author's. This round rests on the author's blind overall picks, labelled as the author's, with his catch-pair and repeat results shown beside them ([amendment 2026-12-23e](../prereg.md)). Other raters, if recruited, rate the same pairs later as a separate replication with its own registration. That can strengthen or weaken the author's result, and never replaces it after the fact: switching measures once a tally is seen would let the result pick its own test.
- **Tally.** Two registered tests on the author's overall picks, ties dropped: H3 (C2 vs C1) and H3b (C2 vs C2-flat), each an exact binomial at α 0.05 with no correction across them. Each needs every one of its pairs picked before it's reported. Both are also split before and after the overall-pick recap went live.
- **Do the cheap measures agree with people?** After the tally, each measure that needs no rating (completion three ways, D-rules, contrast, inline placement, the navigator, build effort) is checked against the author's picks on the same pairs. On each pair, does the measure's better build match the pick? A measure passes if it separates at least 20 pairs, the share that match has a 95% interval above one half, and κ is at least 0.2, with both sides coded by arm so a measure that just favours C2 can't pass. The rule was written before the tally ([`analysis/validate_measures.py`](../../analysis/validate_measures.py)).

## Why the steps are there

- **Tests are tested first** because they decide correctness. A test that fails a working page would count against whichever condition builds that shape more often.
- **Shakedown misses fix the pipeline for every condition alike.** A failure only the withheld context could fix is a result. A failure better plumbing could fix is our bug.
- **Completion is reported two ways** because the tests miss some steps a person can do. Neither figure is picked after seeing results.
- **The author wrote the semantics**, so the author's blind picks are labelled as the author's. More raters come after, as a replication.
- **Cheap measures are checked against people first**, because a screen nobody validated could route rating time away from the rung that actually helps.
- **A model judge** is reported only where it agrees with the human raters (κ ≥ 0.4 on the same pairs), and never decides anything ([`docs/judge/`](../judge/)).

## Presence first, then authoring

Each rung is asked two questions, in order ([prereg amendment 2026-12-23c](../prereg.md)):

1. **Does it help?** This round that's H3: C2 (rung 4, the product's domain model plus example code for the product) against C1 (rung 1). The next study is rung 3, the design system's own published examples and patterns: C1 against C1 plus those examples, with C2 alongside ([amendment 2026-12-23c](../prereg.md), item 5). Later rungs (rationale, designing in the domain model's language) are screened one at a time on measures that need no rating, but only on measures that agreed with this round's blind picks. Without one, a later rung gets a small rated sample, about 40 pairs. Rating is spent only on comparisons a screen moves.
2. **How best to write it?** Only once a rung shows value. One exception runs this round: H3b, C2 against C2-flat. It asks whether the description's structure adds anything beyond the same statements as a flat list, which decides whether the skill is a design tool or a requirements tool, and its 51 pairs were already in the queue ([amendment 2026-12-24](../prereg.md)). C2-struct, the review-loop contrasts and splitting the product examples from the domain model wait for a later authoring study. Their builds are kept, and any picks are reported as exploratory.

Rating time is the binding cost, and comparing ways to write a rung means little until the rung is known to help.

## Cost

Each build records its agent cost, tokens, turns and time per step, and the size of the context it was handed. What each rung takes a team to write is logged in [`docs/costs/authoring.md`](../costs/authoring.md).

## Record

Decisions and who made them ([`docs/decisions.md`](../decisions.md)), the lab notebook ([`docs/notebook/`](../notebook/)), independent reviews at each gate ([`docs/reviews/`](../reviews/)) and prior work ([`docs/prior-art/`](../prior-art/)).
