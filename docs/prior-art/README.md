# Prior art

Notes taken 2026-12-12. Numbers are as each source reports them; caveats are ours.

## Where each practice sits on the ladder

The figures label each rung, and the steps that differ, with whose practice it stands for: "after:" where ours follows theirs, "closest to:" where ours only approximates it. The table with quotes and how close each is: [`docs/process/methods.md`, "Whose practices"](../process/methods.md#whose-practices).

- **Rung 1, usage guidance:** each system's published docs; Sam Rose (below).
- **Rung 2, rationale:** closest to Yesenia Perez-Cruz's "the reasoning that led to it" ([`yesenia-quote-check.md`](yesenia-quote-check.md), item 5).
- **Rung 3, the design system's own examples:** what each system publishes (shadcn blocks, Carbon patterns, Primer and Atlassian pattern pages); as practice, Gusto, Jay Johnson (below). Not built; the next study.
- **Rung 4, the product (domain model plus product examples):** the product-design-context skill, by the study's author, drawing on Yesenia Perez-Cruz ([`yesenia-substack.md`](yesenia-substack.md)). Fern's motivating failure (screen order no longer matching new logic) is a product-model failure.
- **Rung 5, designing in the domain model's language:** the skill's build step.
- **Rung 6, checks fed back:** closest to Kaelig's hill climbing with isolated critics ([`the-loop-kaelig-2026-11-18.md`](the-loop-kaelig-2026-11-18.md)) and Fern's design-review agent in CI ([`2026-12-15-fern-rhizome.md`](2026-12-15-fern-rhizome.md); coverage and throughput only, no measure of whether the UI got better).
- **Gates:** after Sam Rose's `ds check`, Fern's `check:design-system` and contrast and retired-token tests, and Kaelig's reinforcement loops; closest to Gusto's scorers. Our gate makes the final build's component use correct, so it can't show what the agent knew. Gusto instead measures first drafts, before any fix-up, which is how they see whether their schema context works. The measure adapted from their scorers gave every kept build 1.0 ([notebook](../notebook/2026-12-22-component-correctness.md)).

## Sam Rose, "Teaching agents your design system" (2026-12-07)
https://samrose.me/blog/ds-harness/ · repo https://github.com/sam-b-rose/design-system-harness

**License status (checked 2026-12-12).** The repo has no LICENSE file, no `license` field in package.json and no reuse wording in its README. His site (home, post, /about, /uses, /colophon) has no license statement either. The nearest wording is /about: "sharing openly what is learned", which is not a license. Contact: the email on his homepage ("Say hey"), plus GitHub, LinkedIn and Bluesky. His homepage also says he's looking for a design engineering or design systems role. **Until he grants a license, we reimplement rather than copy.** His README also lists "An LLM grader" under "What this example leaves out": "Intent checks are deterministic matches on JSX. They can't judge copy or visual hierarchy." That is exactly the gap our design-quality axis fills.

- **Setup.** A toy React design system `@acme/ds` with 6 components (Alert, Button, Card, Heading, Stack, TextField). 8 tasks in `evals/tasks/*.json`, each with an `intent` list (element, props, rule). Each run is `claude -p` in a temp copy of the playground. 3 models (Haiku, Sonnet and Opus 5.5): 5 runs × 8 tasks × 2 variations (with/without) × 3 models = 240 runs.
- **Harness layers, added one at a time.** Generated docs (`llms.txt`, per-component md), then a `ds` CLI (docs get/search, exports, tokens list), then AGENTS.md (under 60 lines) plus skills (`build-ui`, `review-ui`), then an edit hook. An MCP server was available but not measured.
- **Scoring.** Deterministic, no LLM judge. A run passes if it exits cleanly, the file exists, `ds check` passes (tsc, ESLint, audits) and every intent rule is met (checked against the parsed JSX). A task is flagged as regressed if its pass rate drops by more than one run against `evals/baseline.json`.
- **Results, passes out of 40.** Haiku 26 → 36, Sonnet 35 → 40, Opus 32 → 40. Cost per run: Haiku $0.007/$0.006, Sonnet $0.09/$0.09, Opus $0.18/$0.16. Haiku with the harness passed "about as many runs as Sonnet without it (36 to 35), at about a sixteenth of the cost per run".
- **Haiku ablation.**

  | Setup | Pass | Median turns | Cost/run |
  |---|---|---|---|
  | none | 26 | 11 | $0.007 |
  | docs | 35 | 10 | $0.007 |
  | docs-cli | 34 | 11 | $0.007 |
  | docs-cli-agents | 38 | 8 | $0.005 |
  | full | 36 | 8 | $0.006 |

  "The docs accounted for most of the improvement." The CLI only helped once AGENTS.md told the agent to use it, and the hook made no difference. One failure remained: `import-results` wrote plain text where an `Alert` was required.
- **Our reading.** Correctness only. Sonnet and Opus hit the ceiling. n=5 per cell can't separate close variants (36 vs 38). He credits Robin Di Capua's "A design system harness" (https://brandstructure.design/articles/a-design-system-harness/) and Kaelig's State of AI in Design Systems data.

## Aaron Sagray, "A Design Stack That Produces Repeatable Results" (2026-11-10)
https://sagray.com/articles/a-design-stack-that-produces-repeatable-results. Reposted by Kaelig.

- An essay and checklist; it reports no experiment of its own. Its thesis, in Sagray's LinkedIn post sharing it: "inconsistent output isn’t a tool problem. It’s a harness problem. … Agents read literally". Kaelig re-shared it ("Aaron is on point"). The article itself says "Inconsistent output is a harness problem."
- **Atlassian's login-screen benchmark, as cited.** Sagray drops Atlassian's "context available" column; it's restored here from Atlassian's post.

  | Setup | Context available (Atlassian) | Avg tokens | Avg time | Avg turns |
  |---|---|---|---|---|
  | No context | ~5% | 4.20M | 6m19s | 43 |
  | MCP | ~80% | 3.75M | 5m01s | 35.1 |
  | Skill | ~80% | 4.43M | 5m23s | 36 |
  | DESIGN.md alone | ~30% | 7.21M | 6m46s | 45.3 |

  In Atlassian's words, DESIGN.md "was more likely to re-create components rather than use the existing system". Their own caveat: "These results should not be seen as conclusive; this blog is not a research paper." **No correctness measure.**
- **Verification tooling he cites.** Primer MCP (`lint_css`); Primer Brand's server reviews JSX/CSS for unknown components, invalid props and hardcoded values. The Storybook MCP accessibility fix-and-retest loop. Meta Astryx's gap-report, "vibe tests" and `doctor`. v0's rule: "If a component, prop, or token cannot be verified from the sources, v0 should not use it."
- **Checklist items we're adopting.** A stored reference set (three sample inputs with known-good outputs, and the eval owner's rubric), re-run whenever the model or the design system changes.

## Kaelig Deloumeau-Prigent
- 8-agent pipeline for the Intuit Design System: https://www.kaelig.fr/design-system-components-with-ai-agent-teams/ (2026-04-22). Compliance fix loop with the exit criterion "zero [TOKEN_MISMATCH] markers". An accessibility auditor inside the build phase. Iteration budgets: visual review up to 5 passes, stopping when gains fall under 2%. A quality score with a hard stop below 80%.
- State of AI in Design Systems: https://state-of-ai-in-design-systems.netlify.app/. Validation loops are the most common technique (31), followed by prohibitions (28), curated context (23) and tool-gating (22).
- At Mercury by autumn 2026 (no start date published). On The Loop (2026-11-18, https://www.youtube.com/watch?v=DvGqknVOVEQ, 30:00) he describes **hill climbing**: while one agent writes the code, several agents grade the UI against criteria (accessibility, consistency, layout flow, density), repeating "design crits over and over" until they agree "within one point" on a 0–10 scale. He also says evals are "not completely automated… evals need to be human reviewed" (20:17). The episode's "human designers versus AI judges" segment (37:28) is the host Cris Morales's experiment, not Kaelig's. Notes: `the-loop-kaelig-2026-11-18.md`. An earlier note here, a "council of models" grading 800+ screenshots, isn't in the episode or any other source found, so it's dropped.
- His study rates "surface area rather than quality: there is not enough public measurement to rank anyone", and of one-shot design.md claims he asks "in reality, what actually happened?" (Wake Up Excited ep. 32). This project is partly an answer to that gap. (An earlier note quoted him asking people to "post evidence comparing ui quality results with design.md and without"; no source was found, so it's dropped until the original post turns up.)
- Fuller notes are in design-memory `references/verification.md`.

## Yesenia Perez-Cruz
- Into Design Systems 2026 talk on product primitives. Substack posts from 2025–26 ("The plateau of sad gray icons", "A design language is more than…", "When the output becomes the material", "Beyond the plateau of sameness").
- Thesis: component-first systems plus agents give you the median interface. Document product objects, surfaces, roles and grammar; examples beat prose. Prompt with intent, not component names.
- Evidence: one payroll prototype and a talk demo. She says it isn't proven at scale.
- Fuller notes, with sources, are in design-memory `references/philosophy.md` and `references/grammar-and-phase.md`.

## Mercury Builder Mode, Lauren LoPrete (LinkedIn, ~late Nov 2026)
https://www.linkedin.com/posts/laurenloprete_designers-and-pms-at-mercury-have-built-over-ugcPost-7528263703679356928-9kfW/

- "We had agents play designers, run a standard set of prototyping tasks, and show us where they got stuck. Hundreds of eval runs shaped the next versions, from helping agents pick Mercury's components to catching bugs with visual checks they would miss reading just the code."
- No numbers. Probably the same work as the hill climbing Kaelig described on The Loop (30:00); that's our inference, the post doesn't say so.

## Meta Astryx vibe tests: the closest prior work (MIT)
Repo https://github.com/facebook/astryx (redirects to meta/astryx), MIT. Harness in `internal/vibe-tests/`. Blog post "Vibe Test" (2026-07-27, cixzhang and ernest), `apps/docsite/src/content/blog/posts/vibe-tests.md`. Wiki pages: Vibe-Evaluation, Vibe-Test-Scores, Night-Watch-*, Designing-Vibe-Tests.

- **Arms ("targets").** Astryx, Astryx + Tailwind, a shadcn/Tailwind baseline, and **raw HTML** (plain elements with inline CSS). This is close to our bare-HTML arm, but ours holds tokens constant and theirs doesn't.
- **Scoring.** Target-neutral static analysis in `src/universal-eval.ts`, with five deterministic dimensions: **correctness, accessibility, code quality, efficiency, maintainability**. A sixth, **design**, is "scored from rendered screenshots against reference images and is still a work-in-progress dimension". Overall score out of 100. A separate judge agent compares outcomes, because "self-judging minimizes the ability to spot differences".
- **History.** v1 scored "escape hatches" against expected components, which measures *adherence*. That "assumed Astryx was the right answer and couldn't fairly compare us against anything else". v2 switched to target-neutral properties, to ask "is Astryx actually better, or do we just prefer it?"
- **Results.** One good night (2026-07-10): Astryx 98, Astryx+Tailwind 97, shadcn baseline 95, raw HTML 82. One bad night (2026-06-28): Astryx 77, with correctness at 2 because of hallucinated imports and props. Across the ledger, the baseline wins the plurality of nights. Kaelig's dataset gives 50 of 91.
- **Checker protocol: five invariants we adopt as-is.**
  1. Fair evaluators, blind to the configuration.
  2. Only the system under test varies.
  3. Never leak the answer: expected components are for evaluation only.
  4. Representative environment: test the actual delivery mechanism, e.g. the README in node_modules, "not hand-written skill docs".
  5. Context-free sub-agents, a fresh agent per prompt.
- **Prompts.** These describe the user experience, not components ("Build an FAQ page where the user opens each question"). Ten categories, three complexity levels. File: `test-sets/default.json`.
- **Also there.** A night-watch debugger agent classifies failures and opens fix PRs, and is told to look for *recurring* patterns rather than one bad night. An execution-provenance sidecar schema (`docs/execution-provenance.md`) labels cost data as measured, derived or estimated. A `setup-test/` with a written PLAN (controls, pilot stages, decision rule).
- **What we add.** Their design dimension is unfinished, and our design-quality axis (grammar, phase, domain fidelity, sameness, judged and checked against a human) is that missing dimension. Their arms vary only the *system*; ours also vary *product semantics* and *verification*.
- **Reuse.** MIT, so we can adapt `universal-eval.ts` (with attribution) as our deterministic scorer. That puts our five deterministic dimensions on the same footing as their ledger.
- Phil's `~/evals/impeccable/` suggests he has already tried the impeccable skills that Astryx also vibe-tested (issue #1000).

## Kaelig, State of AI in Design Systems: dataset (CC BY 4.0)
https://state-of-ai-in-design-systems.netlify.app/ ; data at `/data/design-systems.json` and `/data/state-of-ai.sqlite`

- **License.** CC BY 4.0, per the footer and every page's front matter. We can reuse the data with attribution. Citation: "Deloumeau-Prigent, K. (2026). State of AI in Design Systems." Snippets quoted inside it keep their upstream projects' licenses.
- **Scope.** A snapshot from 2026-07-26/28, made by research agents with every claim checked against its source. 21 open-source systems, 165 techniques in 11 categories. The headline category counts are in the Kaelig section above. Systems rated ai-native include Atlassian, Carbon, Primer, shadcn/ui, Polaris, Chakra and Astryx; MUI and Mantine are rated "invested".
- **Most relevant prior result: Astryx's nightly benchmark.** It scores agent-written UI against a **shadcn/Tailwind baseline** on six dimensions and appends every run to a public ledger, losses included. "The baseline has won 50 of 91 nights" (Astryx 19, Astryx+Tailwind 9, ties 13). This is a running public experiment in which a heavily agent-tooled design system mostly **loses** to the plain default. It bears on H2. Read the ledger and its six dimensions before freezing our score sheet.
- **Others.** shadcn ships `evals.json` for its skill rules. PatternFly gates skills on evals with a "1.0 no-false-positive gate". Polaris runs compiler-in-the-loop validation with bounded retry. Fluent UI uses Storybook and Playwright screenshot checks.
- **How we use it.** Pick systems and the "system's own verification tools" from its technique records rather than from memory, and cite it.

## Robin Di Capua, "A design system harness" (2026-11-07)
https://brandstructure.design/articles/a-design-system-harness/ (© 2026 Brand Structure, no reuse license). Robin is on the design system team at GetYourGuide. The page renders client-side; we read it via headless Chromium `--dump-dom`.

- A concept piece, with no experiment and no numbers. Sam Rose's post calls itself "a concrete companion example" to it.
- **The model.** "The design system provides the what… The harness provides the how": it delivers knowledge, constrains choices and verifies output. Two mechanisms: **progressive disclosure**, where an index plus interfaces such as MCP load contracts on demand, and **guardrails** (lint, allowed-component lists, token-only styling). Parts: AGENTS.md and index files ("the map"), skills ("recipes"), structured data ("ingredients"), and tools and hooks ("equipment").
- **Verification has two tiers.** Deterministic checks give in-session feedback. Evals scored against team baselines "measure consistency, design intent, and agent judgment over time".
- **The line closest to our thesis:** "readiness is not judgment. The system defines what good decisions look like; the harness makes sure the agent applies them". Also, "To be successful a design system needs a point of view… otherwise it's just a component library used to build whatever." He has the harness deliver judgment that system and product teams define ("Product teams own what's true in their flow"). We test whether that product layer, which most systems lack, is what changes the output. That is the line to draw in the essay.
- **References.** Brad Frost ("the official story of how an organization designs and builds digital products", as Robin quotes him; Brad's own 2024 wording is "…how an organization builds user interfaces"), Katie Dill (Stripe), The Loop podcast (Cris and Pegah), Design System Doc Spec, Spectacular.

## Florian Gampert, "My 2027 design system stack, in six parts" (LinkedIn, ~2026-12-14)
https://www.linkedin.com/posts/florian-gampert_my-2027-design-system-stack-in-six-parts-share-7538151298848677888-_Uet/ (paraphrased; no reuse license).

- A practitioner outline, with no experiment, numbers, repo or tools named. The stack is tokens (layered from core to component) plus **component contracts** (parts, slots, variants, states, each with its tokens) as the one source. Platform outputs, including a Figma library, are generated from them, and an agent writes each component from its contract. Token-rule checks and screenshot tests stop the build. A CLI builds, checks and tests, and a usage scan measures the tokens a product actually uses.
- **Agents in this frame** read the same contracts and fail the same checks as people. The post's closing hook is an agent "picking the wrong button".
- **Where it sits against our thesis.** Contracts answer *how a component goes together*. They don't answer *which component this product's task needs*. That is our C2 semantics layer (product model, surfaces). "Wrong button" is our H3 question, and his stack addresses it with system-side rules, not product-side reasons. His checks run on the contract and the tokens, not on the built UI (follow-ups below), so they aren't a version of our C3/C4 loop.
- **Method caveat from the comments** (Eduardo Mota): screenshot tests drift unless fonts, animations and browser version are pinned. We pin the browser via Playwright in the image. Fonts are whatever each system ships. Noted for H6 (spread).
- **Follow-ups, read in full 2026-12-25** (public pages, paraphrased): "The component contract: what an agent needs besides your tokens" (2026-12-13, https://www.linkedin.com/pulse/component-contract-what-agent-needs-besides-your-tokens-gampert-bkpwe) and "How to check a component contract: one schema and eight checks" (2026-12-16, https://www.linkedin.com/pulse/how-check-component-contract-one-schema-eight-checks-florian-gampert-0gvae).
  - **Claims.** One platform-neutral data file per component: parts, slots (required or not, settings passed down), closed variant lists, states kept apart from variants, token paths and layout. No values, and no usage or accessibility rules, which go in a companion file. At ordeo, React and Flutter code has been built from contract plus tokens since September, partly by an agent. A closed JSON Schema, then eight checks of the contract against itself and the tokens: token paths exist in every theme, slots name real parts, no unused or single-value variants, slots pass values the child accepts, examples use real variants, only interactive parts list states, no duplicate part names.
  - **Evidence.** One team's practice and a cut-down Button. No numbers, no failure counts, no agent run with and without a contract, so the agent claim (a contract leaves "a lot less to guess") is *suggested*.
  - **Against Gusto and our setup.** New: the platform-neutral framing and states as their own list. He says contracts don't pay for a small system on one platform. On one platform the component's TypeScript types already are the contract, and our typecheck gate enforces closed variant lists, unknown props and required props, which is why the measure adapted from Gusto scored 1.0 ([notebook](../notebook/2026-12-22-component-correctness.md)).
  - **No gate candidates.** All eight checks test a contract file the system team writes, not the UI an agent builds, and we don't author the four systems' contracts. None covers keyboard behaviour, accessible names or ARIA, which he moves out of the contract. Phase-2 accessibility gates come from axe and the ARIA Authoring Practices, not from here.
  - **Overclaims.** A contract leaves out usage rules on purpose, so it can't stop the failure his stack post ends on, an agent "picking the wrong button". That's a usage (rung 1) or product (rung 4) question. Gusto's misses that passed every static scorer were content rules, also outside a contract. His three output checks (screenshots per variant and state, a contract/library/code comparison, a design round trip) are proposals. He doesn't report any of them running.
  - **Taken.** Check 6, "examples are real", as a rung 3 rule: read each system's examples at the version the builds install, so they can't teach props that version lacks (draft appendix on draft-rung34, section 2).
  - **Dropped.** The contract-only arm floated earlier: with typed components on one platform it's C1-api. The token-file checks, because every arm uses each system's tokens as shipped. His "Nine layers deep" token post, unread, because token architecture doesn't bear on the study.

## Others to read before the essay
- Sanity design-system evals: https://sanity.io/engineering/design-system-evals
- Atlassian DESIGN.md post (2026-06-15, Kylor Hall and Andrew Campbell): https://www.atlassian.com/blog/how-we-build/atlassians-design-md-is-here-what-we-learned-testing-portable-design-context-in-practice
- The Astryx nightly benchmark ledger and its six dimensions
- Design System Doc Spec; Spectacular
- Derek Niedringhaus, "Context isn't compliance" (cited in design-memory)

## Jay Johnson (Gusto Builder Enablement), "Eval-Driven Design Systems", parts 1 and 2 (2026-07-27, 2026-08-03)
https://engineering.gusto.com/eval-driven-design-systems-8f781dc2dacb · https://engineering.gusto.com/eval-driven-design-systems-part-2-5b989d492281. Read 2026-12-22 from text Phil pasted (the site refuses automated fetches).

- **Problem.** Gusto's design system is private, so models have never seen it and write "the average of every button it has ever seen": the right component with invented props, raw HTML in place of a component, or missed content and accessibility rules.
- **Context format (part 1).** One Zod schema per component, with `.meta({ examples, contentGuidelines, accessibilityGuidelines, importStatement, figmaUrl })`. Examples are validated against the schema. Unions with `.strict()` branches make illegal prop combinations unrepresentable. It's published over MCP, with a short prompt: "copy from .meta().examples. Don't invent." They say the import statement alone "killed an entire category of hallucinations".
- **Evaluation (part 2).** 167 hand-written plain-English prompts across 25 components, plus a separate track of real engineer requests captured verbatim from production. The model gets the component's schema and meta and returns JSX. There are three deterministic scorers checked against the schema, not against golden answers: `prop-validity` (fractional; unknown tags count against it), `enum-validity` and `import-match`. Human ratings cover "intent" (did it solve the problem) and "idiom" (is this how a fluent author would write it), each with a rationale, meant to seed an LLM judge later. It runs on Braintrust.
- **Results.** No aggregate numbers, by choice: "Aggregate scores swing around based on model versions, dataset additions, and schema revisions". They report failure categories with examples instead. Invented props stop once the model reads the schema, "on every component with more than three props, across every model we've tried". Content-guideline misses ("Confirm and continue" where the guidelines say one verb, three words max) pass every static scorer, and only the idiom rating catches them.
- **Their 7-step recipe.** The five most-used components; a schema each, with three validated examples and the import; expose it the way your tools read context; ten prompts per component; one deterministic check (prop-validity); run on schema change; mine real requests.
- **Our reading.**
  - It's a practitioner report, not a controlled test. There's no without-schema baseline, no ablation of the meta fields, and no numbers, so by our labels its claims are *suggested*. Its human ratings are described as rubric ratings with rationales. Blinding and pairwise comparison aren't mentioned, and our pilot found a model judge agreed with the designer at κ 0.08, so seeding a judge from rationales needs the agreement check we use.
  - The tasks are single components from a sentence, not whole apps from a brief, and product or domain context isn't part of the test. It's evidence about the component rungs (0-3 on our ladder), not rung 4.
  - **A scope limit it exposes in our design.** Our systems (Primer, Carbon, shadcn, Atlassian) are public and in the models' training data, which Gusto's argument says hides much of the value of component guidance. Our C1-api vs C1 difference may understate what usage guidance does for a private system. Worth stating as a limit; a private or unfamiliar system is a candidate condition for later.
  - **What we could borrow:** schema-checked component correctness (prop, enum and import validity) as a static measure on our builds. It needs no navigation, so it avoids the brittleness our hidden tests have, and it would measure rungs 0-1 directly. Prop schemas could come from each package's TypeScript types. It would be a measure, never a gate. Their "copy the validated examples" practice also supports building rung 3 (examples).

## Two items from a link roundup (Derek Bender, LinkedIn, read 2026-12-27)
- **"Design harness" and rationale (rung 2), anecdote only.** The roundup relays, from Alonso Arias's post on X (which returned HTTP 402 and couldn't be read), that one Japanese team cut its design-system docs from about 10,500 to 4,100 lines and the agent built the same components, then cut the reasons behind the rules and the agent "began applying rules wrongly". The original team or write-up wasn't found by search. Second-hand, unverified, no method: *suggested* at most. It's the only reported test we know of that removes rationale while holding the rules, which is exactly ladder rung 2; worth a primary source if one turns up, and a reason to keep rung 2 on the list.
- **OpenAI, "How we built Intelligent UI in ChatGPT" (Andrew Chen and Ethan Kay, 2026-12-18).** An engineering account of model-generated per-response UI from low-level primitives. The one point that bears on us: "Good defaults give the model fewer decisions to get right", with every component required to look good with no properties set. It's consistent with our contrast-source finding that a design system's own defaults carry straight into agent output (shadcn's destructive badge, docs/notebook/2026-12-23-contrast-failure-sources.md): defaults are a lever, in both directions. No UI-quality evals, design review or accessibility are reported. Taste is taught by post-training, which isn't available to design-system teams.
