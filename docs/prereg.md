# Pre-registration (as maintained)

> This is the pre-registration: thesis, hypotheses and score sheet, committed on 2026-12-12 (commit `da25cef`) before the first build. It was the README until 2026-12-16, when the README became a front page. Every change after the first build is logged in `docs/notebook/` with its date and reason; git keeps the original. Which hypotheses are confirmatory and which exploratory: `docs/decisions.md` (2026-12-16).


A controlled test of what makes coding agents build UI that is **correct** and UI that is **specific to the product**, and whether those are the same thing.

This document is the **pre-registration**. The thesis, hypotheses and score sheet are committed before the first build exists, so the results count as evidence rather than a story fitted afterwards. Changes after the first build are logged in `docs/notebook/` with the date and reason. The original stays recoverable in git history.

Status at pre-registration (2026-12-12): **setting up**; nothing built or scored yet. Current status: the README.

## Thesis

Agents building UI fail in two separate ways:

1. **Wrong**: off-system values, invented props, broken behaviour, inaccessible markup.
2. **Generic**: on-system and working, but the median interface. Everything is a card, the structure ignores what the product is, and the same screen comes out whatever the domain. Yesenia Perez-Cruz calls it "the plateau of sad gray icons".

Prior work measures the first and shows it is cheap to fix: documentation and deterministic checks take even a small model close to full compliance. **Our claim is that fixing wrong does not fix generic.** A component library may make generic worse, because it hands the agent ready-made shapes to default to. What fixes generic is **product semantics**: the product's objects, surfaces, relationship grammar and vetted examples. Verification helps with generic only when the reviewer knows the product. Without that, it rewards polish.

> Design systems make agent UI correct. Only product semantics make it specific.

The design-memory skill (then private; now public as [product-design-context](https://github.com/PhilMcClelland/skills/tree/main/skills/product-design-context)) bets on this claim. Its `references/inspection.md` describes exactly this controlled eval as something to "run only as a deliberate project, once". This repo is that project.

## Hypotheses

| # | Claim | Source | Falsified if |
|---|---|---|---|
| H1 | System docs raise correctness, and checks raise it further, on real systems and page-level specs | Sam Rose (replication) | No gain over baseline on real systems |
| H2 | A system alone doesn't raise design quality, and component arms score worse on grammar than tokens-only | Yesenia | Component arms match or beat tokens-only |
| H3 | Semantics raises design quality beyond the system alone, with canonical examples carrying most of the gain | Yesenia: "real product examples had a bigger impact than any design principle or UI rule I wrote" (Substack, 2026-07-31; for domain-specific shapes) | Semantics arm no better than system-only in blind human ratings |
| H4 | Deterministic checks raise correctness but not design quality. A reviewer that has the product model raises both; without it, it rewards polish | Kaelig (separate creation from evaluation), Sagray (enforcement/feedback); the product-model condition is design-memory's | Checks alone also raise design quality, or the product model makes no difference to the reviewer |
| H3b | C2 beats C2-flat on design quality, with content held constant: the framing and the reasons add something beyond the requirements themselves | Yesenia: "I had documented the output, but not the reasoning that led to it" (Substack); design-memory conviction 4 | C2 ≈ C2-flat, which would mean the semantics work as a detailed spec and nothing more |
| H5 | Semantics and verification together beat either alone | design-memory | Both is no better than the better single layer |
| H6 | Each layer reduces run-to-run spread, not just the average | Sagray (hold the harness constant "and the distribution narrows to something a team can rely on") | Spread flat across conditions |
| H7 | Haiku with the full stack matches or beats Opus with nothing, on design quality as well as correctness | Sam Rose (extended) | Holds for correctness only |

H3 failing is the most consequential outcome: it would mean the semantics half of design-memory costs effort without changing results at this scale. The analysis reports it plainly whichever way it goes.

## Design

**Conditions** (`conditions/`). Each build is a fresh headless agent in an isolated workspace. Its `HOME`/config is empty apart from that condition's files, so no installed skill or CLAUDE.md leaks into the baseline.

| ID | Agent gets |
|---|---|
| C0 | The brief only (no system) |
| C1 | Brief + the system's own published agent artifacts (README in node_modules, llms.txt, official MCP or skill), not docs we write |
| C2 | C1 + product semantics (product model, surfaces, grammar, canonical examples), with the reason for each rule |
| C2-flat | C1 + **the same statements as C2** as a flat requirements list: no reasons, and no product-model or surface structure. The canonical code is kept; its prose is cut to requirement lines |
| C3 | C1 + verification (deterministic checks, then a fresh-context reviewer loop) |
| C4 | C1 + semantics + verification (≈ the whole design-memory skill) |

**Systems** (`systems/`):
- **Component libraries:** shadcn/ui, MUI, Mantine.
- **Published design systems:** GitHub Primer, Atlassian, IBM Carbon.
- **Matched control:** Primer **tokens + plain semantic HTML** (same visual language as Primer React, no components). This separates "has a visual language" from "has components".
- **Unseen system:** a small synthetic one, to separate reading the docs from recalling training data.

**Specs** (`specs/`): three small *products*, not generic pages. Each brief describes the user's intent and never names components, and comes with a product model and surfaces written once and frozen before any build. At least one spec has no canonical example, to test judgment rather than reuse.

**Pilot first**: one spec × {Primer React, Primer tokens + HTML, shadcn} × {C1, C2, C2-flat, C3, C4} × n=5, plus 5 C0 builds (C0 has no system, so it is one cell, not one per system) = **80 builds**, on Haiku. The pilot checks the harness, the metrics and the judge before the full grid is paid for.

**Side experiments** (after the main grid, each pre-registered in its own notebook entry before running):
- canonical examples vs prose
- one rule as prose vs as code
- quality after each reviewer pass
- rubric reviewer vs a council of models
- delivery format: MCP vs single file vs skill
- the user's own products (snowlands) as a fourth spec family

## Scoring

Draft in `docs/score-sheet.md`. It is finalised and committed before the pilot's first build. *(As it turned out: applied as written from the pilot's first build but never formally tagged; recorded 2026-12-16.)*

- **Correctness (deterministic):**
  - intent rules per spec
  - tsc/lint
  - tokens vs raw values
  - axe
  - hidden Playwright functional tests that no agent sees
- **Design quality (judged):** a grammar, phase-of-work, domain-fidelity and sameness rubric, applied to screenshots by a judge that sees no design docs, ideally from another model family.
- **Human ground truth:** blind pairwise ratings by Phil on a subset, used to calibrate the judge and to settle H3.
- **Spread:** score variance and screenshot similarity across the n runs of each cell.
- **Cost:** tokens, equivalent API dollars (builds run on a subscription, so cost is data, not spend), turns and wall time for every build and every review pass.

**Circularity rule.** Any check an arm can see while building (for example `ai_tells.py` in the verification loop) is reported, but never used as a headline score for comparing arms.

## Prior work, and what this adds

Details and quotes are in `docs/prior-art/`.

| Work | Measured | This project adds |
|---|---|---|
| Meta [Astryx](https://github.com/facebook/astryx) "vibe tests" (MIT; harness in `internal/vibe-tests/`, blog post "Vibe Test", 2026-07-27, cixzhang and ernest) and its nightly benchmark ledger | Agent-built UI in Astryx, Astryx + Tailwind, a shadcn/Tailwind baseline and raw HTML, scored on five deterministic dimensions (design is unfinished). It moved from adherence to target-neutral scoring to ask "is Astryx actually better, or do we just prefer it?"; the baseline has won 50 of 91 nights (per Kaelig's dataset). Closest prior work: our score sheet's dimensions and checker rules follow it | Product semantics and a review loop as separate layers, several systems, design quality judged by people blind |
| Sam Rose, [ds-harness](https://samrose.me/blog/ds-harness/) (2026-12-07) | Correctness, deterministic, toy design system, single components, 3 models, n=5 | Real systems, product pages, a design-quality axis, a semantics arm, n≥10, spread |
| Atlassian benchmark, via [Sagray](https://sagray.com/articles/a-design-stack-that-produces-repeatable-results) (2026-11-10) | Delivery format; tokens, time and turns only; one login screen | Correctness and quality, not just cost |
| Aaron Sagray's essay (reposted by Kaelig) | A stack and checklist arguing for repeatability | "Repeatable" measured as spread per condition |
| Kaelig Deloumeau-Prigent: [8-agent pipeline](https://www.kaelig.fr/design-system-components-with-ai-agent-teams/), [State of AI in Design Systems](https://state-of-ai-in-design-systems.netlify.app/) | Production pipelines with internal scores. His study rates "surface area rather than quality: there is not enough public measurement to rank anyone", and of one-shot design.md claims he asks "in reality, what actually happened?" ([Wake Up Excited ep. 32](https://wakeupexcited.show/episodes/32-kaelig-deloumeau-prigent/transcript/)) | That measurement, with quality judged rather than assumed |
| Yesenia Perez-Cruz: payroll prototype, Into Design Systems 2026 talk | The thesis plus one demo; she says it isn't proven at scale | As far as we've found, the first controlled test of the primitives-and-surfaces idea |
| Mercury Builder Mode ([Lauren LoPrete](https://www.linkedin.com/posts/laurenloprete_designers-and-pms-at-mercury-have-built-over-ugcPost-7528263703679356928-9kfW/)), [Sanity design-system evals](https://sanity.io/engineering/design-system-evals) | Internal eval loops, one system each | Many systems; the method and data are published |
| design-memory stumble tests (snowlands) | n=1–8, one product, no control | The controlled version |

## Known weaknesses

- **Experimenter bias.** The semantics were written by the skill's author. Mitigations: freeze them before any build, keep ratings blind, and publish them.
- **One human rater.** The quality axis is partly one practitioner's taste. A second rater on a subset would help.
- **Claude-only builders, and possibly Claude judges.** A judge from another model family is preferred where available.
- **Small specs aren't real products.** That is why the snowlands arm exists.
- **The rater wrote the semantics.** Blind pairs hide the condition but not the design, and Phil may recognise his own prescriptions. The H3 decision rule is pre-registered in `docs/score-sheet.md` §E.
- **C2-flat is shorter than C2** (under half the length: about 670 vs 1,550 words). Length is part of what reasons and structure add, so it's part of the treatment, not a confound to remove. It is reported.
- **Lower spread in semantics arms is partly mechanical.** They share the canonical `StockLevel` code, so some of any H6 effect is shared code rather than shared understanding. It's reported as such.
- **H3's "canonical examples carry most of the gain" isn't tested by the main grid**, because every semantics arm has the same canonical. That's the canonical-vs-prose side experiment.

## Repo layout

| Path | What |
|---|---|
| `docs/notebook/` | Dated lab notebook. Every decision, surprise, failure and change of plan, written as it happens |
| `docs/decisions.md` | Settled decisions with reasons (an index into the notebook) |
| `docs/prior-art/` | Notes on each source, with quotes and URLs |
| `docs/score-sheet.md` | Metrics and rubrics, applied as written from the pilot (never formally tagged) |
| `specs/` | Briefs, product models, surfaces, hidden tests |
| `systems/` | Per-system scaffold and docs bundle |
| `conditions/` | What each condition adds to the workspace |
| `harness/` | Runner, isolation, scoring, judging |
| `runs/` | **Every** run's artefacts (see `docs/outputs.md`). Never deleted |
| `results/` | Aggregated tables built from `runs/` |
| `analysis/` | Notebooks and charts |

## Credits

- The harness approach (headless `claude -p` builds and deterministic intent checks) follows Sam Rose's [design-system-harness](https://github.com/sam-b-rose/design-system-harness), which Sam licensed MIT on 2026-12-12 at our request. Our runner is our own. His toy design system (`@acme/ds`) and his 8 tasks are vendored, with his license, for the unseen-system arm and a calibration run.
- The semantics follow Yesenia Perez-Cruz; the verification approach follows Kaelig Deloumeau-Prigent and Aaron Sagray.

## Invoicing pair plan and decision rules for the skill (registered 2026-12-16, before the invoicing batch's first build)

Revised twice the same day after adversarial crits (git keeps each version); all revisions are before any batch data exists. The pre-registration as first committed on 2026-12-12 is in [`prereg-original-2026-12-12.md`](prereg-original-2026-12-12.md).

**Treatment pinned:** every H3 pair (invoicing and issue triage) uses product-design-context at commit **b074161**. The skill is not rewritten mid-test, even if a rule fires early on invoicing; any rewrite waits for H3.

**Invoicing batch:** C1, C2 and C2-flat at 17 builds per system (Primer React, Carbon, shadcn); C2-struct, C3, C4 at 5; C0 and Primer React C1-api at 5. 208 builds, one builder model (Claude Haiku). Hidden tests v1.1, frozen and tagged on the exact commit whose full 41-page validation passed, before the first build. Repetitions run in order (all arms for r01–r05, then C1, C2, C2-flat for r06–r17), so C3/C4 builds fall in the batch's first window.

**Issue-triage batch (registered now, built later):** Primer React, Atlassian, Carbon, shadcn; C1 and C2 at 13 per system: 52 C2-vs-C1 pairs. With invoicing's 51, H3 has 103 pairs (needs ≥ 61 of 103 untied; recomputed for the final untied n by the registered exact binomial, one-sided, α 0.05). **Phil rates invoicing pairs only after issue triage's content (brief, semantics, data, hidden tests) is frozen, and its results aren't tallied before then**, so the second half isn't designed knowing the first half's result. **Until he has rated every pair, Phil doesn't open `runs/` or the batch's `batch-key.json`;** the batch log shows opaque ids and the pipeline board stays blind (code-enforced: `run_batch.py` BLIND, `pipeline_view.py`).

**Pairs** (`harness/draw_pairs.py`, plan `invoicing`), drawn at random from completed, non-excluded builds before anyone looks at them, within one system:

| Contrast | Pairs | Tests |
|---|---|---|
| C2 vs C1 | 51 (17 per system) | H3, R1 |
| C2 vs C2-flat | 51 (17 per system) | H3b (needs ≥ 32 of 51), R3 |
| C4 vs C3 | 15 | H5 |
| C4 vs C2 | 15 | reported only (exploratory) |

C2-struct builds aren't paired: H3c is measured by uptake in the hidden tests only. **Independence (amended):** each build appears at most once *within a contrast*; a build may appear in several contrasts, so a rater can meet the same build more than once (pairs are shown in random order with opaque ids). A failed build is still paired (the rater sees what it rendered); an excluded or never-started build is missing, and the draw records the shortfall instead of filling it.

**Unit, ties, raters, handles:**
- One overall pick per pair, made after walking every job; per-job picks are reported, never a rule. *Amended 2026-12-17, before any rating (Phil: "we shouldn't be asking people to rate something against nothing"):* a job is asked only when both builds have every one of its screens; the overall pick is made over the jobs asked. A pair with no such job isn't rated and is reported with its count, and H3 and H3b are recomputed on the pairs rated, as for ties. A screen may be missing only when the build genuinely can't do that step (its rule failed, or a person checked it by eye and recorded why); `harness/export_rating_set.py` refuses a rating set with any other gap (a capture miss on a build whose rule passed, or a can't-drive gap nobody checked). Missing jobs are counted by R4/A1 (incomplete builds), never in preference. Why: the first export showed raters "didn't reach this screen" for builds that work, and those gaps fell very unevenly across arms. *Scale (registered 2026-12-17, before any rating):* every pick, per job and overall, is one of five: A much better · A better · can't separate · B better · B much better (builds named A and B by position, A first; stored as left-2 … right-2). Confirmatory tallies use only the direction (ties dropped, as defined above); strength is exploratory. Five rather than seven: the registered analysis uses direction only, a "clearly vs strongly" step adds rater disagreement without information the tests use, and reliability gains flatten beyond five to seven points.
- Ties are dropped, and every statistic (exact binomial cutoffs, Wilson bounds) is recomputed on the untied n; a count stated here is for the planned n.
- The confirmatory test uses Phil's picks, as registered. Additional raters' picks on the same pairs are reported beside them, with κ. "Contested" (a rule fires on Phil's picks but not on the pooled raters') is a label only: the decision follows Phil's picks, and the contest is reported with it. A null from Phil (who wrote the semantics and approved the canonicals) is the stronger evidence, and a positive from Phil alone the weakest: no non-author rater is committed yet, so a confirmed H3 on Phil's picks is reported as "confirmed by the author's ratings".
- In the hidden tests a `handle` counts as not passing; `absent` is a fail.

**Additional raters (registered 2026-12-16, before the batch):**
- **Eligibility:** professional experience in product, UX or interaction design, or running the kind of business the spec serves, and known to or vouched for by the author. Each rater's eligibility is recorded (in the batch's `raters.json`, with the reason) **before any of their picks is unblinded**, and isn't revised afterwards.
- **Fixed sets:** each rater gets a pre-assigned block of about 20 pairs drawn from the registered pairs, plus 3 catch pairs (a correct hand-written test page against a should-fail one, with the same job narratives) and 2 repeats with left and right swapped. Blocks are assigned so each pair gets at least 3 ratings. Raters see the same blind, job-by-job critique page as the author.
- **Quality check (outcome-blind):** a rater's picks count if they get at least 2 of 3 catch pairs right and pick the same build on both swapped repeats. *Amended 2026-12-16, before any rating (raters may stop any time, Phil):* one catch pair falls within each rater's first five pairs, one within the first ten, one within the first fifteen; the swapped repeats come after their originals. A rater who stops early is checked on what they reached: at least two-thirds of the catch pairs they reached right (and at least one reached), and the same build on every swapped repeat they reached. Only pairs they rated count. A catch pair is right when every job its defect touches is answered for the correct page (a tie is wrong); a swapped repeat is consistent when, on every job where both answers name a side, they name the same build (a repeat with no such job isn't counted). Implemented and tested in `analysis/vet_raters.py`. The check reads only catch pairs, repeats and timings, never which side was the treatment (`analysis/vet_raters.py`, to be written before any rating; the tally refuses to run without its output).
- **Which picks are confirmatory:** if eligible raters who pass the check rate at least 90% of the H3 pairs with at least 3 ratings each, the **pooled vetted raters' majority pick per pair** is the confirmatory measure for H3 and H3b (ties dropped), with the author's picks reported beside it. Otherwise the author's picks stay confirmatory and the raters' are reported beside them. This is decided by the coverage rule, before any preference is tallied.

**Decision rules** (cost bars: would a team's hours of writing pay off?):

| # | Fires when | Rewrite |
|---|---|---|
| R1 | The data **rule out a 2/3 preference**: the upper bound of the 95% Wilson interval of C2's preference over C1 is below 2/3. At 103 pairs that is ≤ 59 of 103 (H3 needs ≥ 61, so the two can't both hold; 60 is neither) | Reposition as a requirements tool; drop the design-quality claim from README and SKILL.md |
| R2 | R1 fires **and** C2's mean D-rule pass rate (D2, Dsplit, Ddraft, D3, D4, Dage per build; handle = not passing) exceeds C1's by ≥ 30 points with the 95% interval of the difference excluding zero. Not a test of the skill on its own (the C2 family and C4 are told those rules; C1 isn't): it diagnoses *why* R1 fired, rules transmitted but taste didn't | Cut what claims to teach taste (convictions, AI tells, canonical rationale); keep the product model and rules; shorten |
| R3 | The data **rule out a 64% preference** for C2 over C2-flat (the H3b bar): the upper 95% Wilson bound is below 0.64. At 51 pairs that is ≤ 25 of 51 (H3b needs ≥ 32; 26–31 is neither) | Templates become plain requirement lists; reasons kept only where rules conflict |
| *R2, R4 for issue triage (amended 2026-12-16, before any triage build; pooled with invoicing since H3 pools both)* | R2's D-rule pass rate for a triage build is over D1–D7; R4's incomplete build for triage has no call, outside comments and as any reference, to `updateIssue`, `setState`, `closeIssue`, `fileIssue` or `addComment` (the brief's writes: triage, moving work, closing, filing, commenting). Both pool the two specs' C2 and C1 builds (51 + 52 each) | as R2 and R4 |
| R4 | The share of **incomplete** builds (the source scan finds no call, outside comments, to `createDraft`, `sendInvoice`, or `recordPayment`/`recordTransfer`, whatever the tests scored) is higher in C2 than C1 (51 each), or in C4 than C3 (15 each), with the 95% Newcombe interval of the difference entirely above zero. A missing late view isn't detectable this way and doesn't count | Progressive disclosure: a short core, per-job files the agent opens as needed |

**Early looks and the middle band:** any look at invoicing's pairs before the final n is report-only; rules are decided on the final data. A result between a hypothesis's cutoff and its rule's cutoff (H3 60 of 103; H3b 26–31 of 51) means "not confirmed, not ruled out": the skill keeps its claim but the README states it as unconfirmed, and no rewrite follows.

**What counts:** H3 and H3b are the confirmatory tests, each at α 0.05 with no correction across them: they test separate claims and lead to separate rewrites. A1 (incomplete share by arm, the same measure as R4) is a pre-registered harm check reported with its interval, not a significance test. C4 vs C2 (the old R5) is exploratory: 15 pairs can't decide it, so no rewrite rests on it. Not triggers: the model judge (reported only where it agrees with the human raters at κ ≥ 0.4 on the same pairs; that validates agreement with those raters, not with users); correctness at ceiling. Every rule is evaluated on all systems pooled; per-system results are reported, never used to excuse a pooled result.

**Disclosed post-hoc choices and limits:**
- The shakedown that set tests v1.1 used builds whose arm was known (excluded from all results, but the fixes were written seeing them). In the pilot, five failures were reclassified as test errors, also not blind to arm (`docs/notebook/`).
- A1/R4 and "absent is fail" were registered after seeing two incomplete shakedown builds, both in semantics arms.
- Since skill b074161, C2's semantics include component roles, so C2 − C1 measures the skill's context as shipped, not product semantics in isolation.
- One builder model (Claude Haiku): results speak for that model, not coding agents in general.


## Amendment 2026-12-18: base pipeline v2 (before any rating; registered before the shakedown runs)
**Why:** 41% of the first invoicing batch's main-arm builds (62 of 153) failed at least one job the brief names, with no limit hit; the main cause was our instruction "Build this page", read as one screen among several (docs/notebook/2026-12-18-brief-failure-diagnosis.md). The mix of causes differed sharply across arms. Owner's rule: a failure only the withheld context could fix is a result; one a better base pipeline could fix must be fixed first, equally for every arm, without adding context.
**Changes, identical for every arm:** (1) the invoicing and issue-triage briefs say "Build the app in `src/App.tsx`: one app that covers every job above, for each person named" (brief-level scope only; no product rule added); (2) an API-coverage code gate: if the build never references the API function a brief job needs, the builder is resumed once with a fixed brief-level message naming that job; (3) the builder may run typecheck and lint as one command, and git is available. Invoicing hidden tests v1.2 widen B3 to client figures behind a tab or picker (a scoring error; validated before use). Held-back rules are never gates or prompts.
**Acceptance (arm-blind):** a shakedown of 29 builds (3 per system for C1, C2 and C2-flat; one C3, one C4) is accepted if at least 90% of builds, counted across all arms together, complete every brief-level job (B1–B6 pass, or a by-eye verdict that the step works), typecheck/lint/build stay at 100%, and nothing that passed before regresses. The cross-arm gap is reported, never optimised. If it fails, the next change is registered before another shakedown.
**Consequence:** the 2026-12-17 invoicing batch (208 builds) becomes protocol development: kept, never rated for H3/H3b. The invoicing batch is rebuilt on pipeline v2 after an accepted shakedown; issue triage is built on v2 from the start (its brief changes only in that sentence: content v1.1).

## Amendment 2026-12-19: base pipeline v3 (before any rating; registered before the shakedown runs)
**Why:** the v2 shakedown (`2026-12-19-inv-shakedown-v2`, 29 builds) missed acceptance: 19 of 29 complete as scored, 24 of 29 by eye (docs/notebook/2026-12-19-inv-shakedown-v2-misses.md). Of the 5 builds that fail by eye, 3 crash at runtime (Primer components that throw on props their types allow; typecheck, lint and build passed), 1 hides its tabs under a fixed header so a mouse can't reach them, and 1 never shows a per-client owed figure. The builder has no browser, so it never saw any of these. 9 further misses were test gaps.
**Changes, identical for every arm:** (1) a render code gate after the API gate: the built app is loaded headless, every visible enabled button and tab is pressed once on a fresh load, and the gate fails only on a blank page (the app root empty, or no visible text after load or after a press: what a render that throws leaves) or a tab or navigation control whose centre is covered by another element. Validation messages, shown API refusals, console errors and uncaught rejections are recorded as measures, never gated: pressing every button on an empty form is meant to produce them (owner, 2026-12-19). Recorded per build: uncaught exceptions, unhandled rejections, and silent refusals (the API refused a call and nothing visible changed within about a second). They're reported by arm beside the scores and decide nothing: telling people why an action failed is general usability practice, which the UX-principles candidate would test, so gating it would hand it to every arm. On failure the builder is resumed once with a fixed message naming what was pressed and the error text the page produced at that moment; no product or design rule is added. (2) Invoicing hidden tests v1.3, fixing the nine test gaps (one shared "try each view" search for every rule, draft rows opened by a named button, Send on the detail view, search fields recognised by name, a statement amount split by invoice) and counting a save that blanks the page as a fail. Validated against new should-pass and should-fail pages registered before they exist. The one missing per-client figure is left alone: a brief self-check stage for one build in 29 doesn't earn its place and would blur what C3 and C4 test.
**Acceptance:** unchanged from v2 (at least 90% of a 29-build shakedown complete every brief-level job, arm-blind), on a new shakedown `inv-shakedown-v3`, scored on tests v1.3. The v2 shakedown stays protocol development.

## Amendment 2026-12-21: issue triage on base pipeline v3 (before any triage batch build)
Issue triage is built on base pipeline v3 (the render gate included), like invoicing. Before its batch, a shakedown of 24 builds (Primer React, Atlassian, Carbon, shadcn x C1, C2 x n=3; `tri-shakedown-v3`) is accepted on the same rule as invoicing's: at least 90% complete every brief-level job (B1-B6 pass, or a by-eye verdict that the step works), all arms together; typecheck, lint and build at 100%. Test gaps found by eye are fixed as triage tests v1.1 (pages registered first, written blind) before the batch is scored. The registered batch (13 per system for C1 and C2) is unchanged.

## Amendment 2026-12-21b: triage shakedown result, and the changes before the next one (before any triage batch build)
**Result:** `tri-shakedown-v3` is 23/24 complete by eye (7/24 as scored), but lint passed on 23/24, and acceptance needs 100%, so it is not accepted (docs/notebook/2026-12-21-tri-shakedown-v3-misses.md).
**A brief-level test scored a held-back rule.** B1 asserted that triage moves an issue out of *new*; the brief never says so (it's in the semantics). It failed 3 builds, all C1. Held-back rules are scored only as D-rules, never at brief level, so this assertion moves to a D-rule in triage tests v1.1. Every invoicing B-rule assertion is audited the same way before any invoicing result is computed.
**Changes, identical for every arm, for triage (base pipeline v3.1):** (1) a deterministic typecheck-and-lint gate after the build, one resume on failure (the builder edited after its last lint and reported lint passing); (2) the render gate also fails a pressed tab whose panel is empty (a build rendered four tabs and one panel). Invoicing's batch, already built on v3, is not rebuilt; the difference is disclosed, and both specs keep every arm identical within the spec, which is what H3's comparison needs.
**Then:** triage tests v1.1 (the test gaps found by eye, registered pages first, written blind), and a new 24-build shakedown, `tri-shakedown-v31`, on the same acceptance rule.

## Amendment 2026-12-21c: invoicing correctness is reported two ways (before any invoicing result is computed)
Test fixes come only from non-blind builds and hand-written pages. A blind by-eye pass on the rated batch found 32 screens the tests couldn't drive but a person could; some of those shapes appear in no non-blind build, so no registered test fix can target them. Invoicing brief-level completion (and A1/R4) is therefore reported both as test-scored and as test-scored with the blind by-eye verdicts applied, with the difference disclosed. Neither is chosen after seeing results: both are always shown.

## Amendment 2026-12-22: three additions that touch no H3 decision (registered before any batch score is read)
1. **Exploratory measure: component correctness.** For every build in both batches, a static check of each design-system component the build uses: does every prop exist on that component (prop validity, fractional, unknown components counted against it), is every enum value legal (enum validity), and is the import path one the package exports (import match). The schemas come from each package's own TypeScript types, extracted by code; nothing is judged by a model. Computed blind (opaque ids), reported by arm beside the scores as exploratory evidence on the component rungs (C1-api vs C1, C1 vs C2), and never a gate. Adapted from Gusto's schema scorers (docs/prior-art/README.md).
2. **Disclosed limit: public design systems.** All four systems are public and in the builder model's training data. A private system isn't, which is where usage guidance should matter most, so C1-api vs C1 may understate what guidance does. A private or unfamiliar system is a phase-2 candidate condition.
3. **Test-freezing rule (for every test version from now on).** A hidden-test version can't freeze until it has been re-scored on builds it wasn't developed on, and the gap between its scores and a by-eye check on those builds is reported in its acceptance file. Why: triage tests v1.1 scored 23/24 on the builds they were developed on and 10/24 on new builds where a person completed 24/24. This rule governs future test versions; it changes no frozen version and no H3 decision.

## Amendment 2026-12-23: rating effort and two exploratory measures (before any preference is tallied)
Decided on effort alone, by the owner, partway through rating set inv-3 and before any pick was tallied or read by anyone ("the first wave rating is seriously labor intensive"):
1. **Per-job picks become optional.** The rater still walks every job's screens before the one overall pick, as registered; a per-job pick is offered, not required. Per-job picks were never a rule, so no hypothesis changes. Job picks already made stay as data.
2. **H3 pairs first.** A rater's remaining items come in this order: C2-vs-C1 pairs (H3), then C2-vs-C2-flat (H3b), then the review-loop contrasts, with repeats and check pairs spread through as before. A rater may stop after any block; H3 is decided on the pairs rated, with ties dropped as registered.
3. **Exploratory measures, computed blind by opaque id and reported by arm, never a rule:** (a) colour-contrast failures from the axe run already stored for every captured screen; (b) dialogs placed inline: elements with role dialog (or a design system's dialog or side-panel component) that sit in the page's normal flow instead of overlaying it, counted per build from the running app. The owner noticed both while rating (an illegible field; modals placed alongside the main table, mostly sizing and responsive problems in the builds, not the capture); the measures are defined before any count by arm is seen.
4. **Catch pairs and repeats are judged on the overall pick** (consequence of item 1). A catch is right when the overall pick names the correct page's side (a tie is wrong); without an overall pick, the old rule applies (every job the defect touches answered for that side). A repeat is consistent when its two overall picks name the same build. `analysis/vet_raters.py` and its worked examples are updated; the two-thirds and every-repeat thresholds are unchanged.
5. **Recap on the overall-pick step** (owner, mid-set: "I keep forgetting"). From the deploy of critique PR #180 on (2026-12-23T01:42:26Z, merge 3b3f507), the overall step shows the rater's own job picks and notes for that item only, with thumbnails to re-look. It may pull the overall pick toward the job picks, so every overall pick is stamped before or after that deploy, and H3 is also reported on each part separately as a sensitivity check. Neither part is dropped.
6. **Add-on to measure 3(b), outside its registered definition** (2026-12-23, before any count by arm): agent-made side panels placed beside the main content, with a Close, Hide or Dismiss button (or a lone x) but no dialog role or design-system class, counted separately as `inline closable side panels`. Found on non-blind shakedown builds while validating 3(b), which can't see them. It is reported apart from the registered measure, labelled as an add-on, and decides nothing.

## Amendment 2026-12-23b: agent-driven navigation as a third, exploratory completion measure (before any batch score from it exists)
The navigation spike (branch spike-nav, docs/notebook/2026-12-22-spike-agent-navigation.md) passed its validation with a frozen config (Haiku claude-haiku-5-5, the mouse-first prompt as re-frozen 2026-12-23, jobs.json as hashed in harness/agentnav/frozen.json): 0 should-fail passes in 69 attempts, every should-pass pair at least 2 of 3, and 0 disagreements with the by-eye verdicts on the 24-build triage v3.1 shakedown. It is run on both blind batches, 3 reps per (build, job), for the jobs it was validated on (triage B1, B2, B4, B6 parts a-c combined per rep; invoicing B1), and reported beside the test-scored and by-eye-resolved completion as a third measure, by opaque id until unblinding. It decides nothing registered; absence checks (B6 part d, the viewer rule) and D-rules stay with the scripted tests. A rep counts as a pass by code alone, never by the navigator's words; a (build, job) passes when at least 2 of 3 reps pass. Owner ruling (2026-12-23, "yes"): a pass whose route includes an unneeded but harmless step (triaging before a close the build didn't require) still counts; extra writes are recorded as a navigator measure.

## Amendment 2026-12-23c: presence first; authoring questions deferred (before any preference is tallied)
Owner, 2026-12-23, partway through rating and before any pick was tallied or read: the study confirms whether a rung is worth having before asking how to write it. So:
1. **H3 (C2 vs C1, invoicing and triage pooled) is the only confirmatory test of this round.**
2. **Deferred to a later authoring study, builds kept:** H3b (C2 vs C2-flat), C2-struct (H3c), and the review-loop contrasts (C4 vs C3, C4 vs C2). Their pairs stay in the rating queue after the H3 pairs; any picks made are kept and reported as exploratory, and the R-rules that depend on H3b are reported, not triggered, this round.
3. **Later rungs (rationale, examples, designing in the domain model's language, the judgement-only UX principles) are tested one at a time against the rung below, screened first on measures that need no rating** (completion three ways, contrast, inline placement, the navigator), with rating spent only on comparisons a screen moves. Only once a rung shows value is its authoring compared.
4. **What C2 vs C1 tests this round, stated plainly** (owner, 2026-12-23): C2 gives the product's domain model and example code for the product (the approved canonical compositions), so H3 tests ladder rungs 3 and 4 together. Separating them is the first later study.
5. **Rung 3 redefined** (owner, 2026-12-24, before any tally): rung 3 is the design system's own published examples and patterns (shadcn blocks, Carbon patterns, Primer and Atlassian pattern pages), which every team can get and which carry no product knowledge. Product example code belongs with the product, so C2 is rung 4 as a whole (domain model plus product examples), and this round's H3 is C1 (rung 1) vs C2 (rung 4). This supersedes item 4's "rungs 3 and 4 together". Splitting product examples from the domain model inside rung 4 is an authoring question for later; the next study tests rung 3 as redefined.
Why: the conditions mixed two kinds of question, whether a practice helps and how best to author it; the second only makes sense after the first, and rating time is the binding cost.

## Amendment 2026-12-23d: two exploratory analyses beside the registered H3 test (before any preference is tallied)
Registered before any pick is tallied or read, so neither can be chosen for its result. Neither replaces or overrides the registered binomial test on overall picks (ties dropped).
1. **Strength of preference.** The overall picks on the five-point A/B scale are also fitted with an ordinal model (cumulative logit, pair as a random effect where more than one rater rated it; a Bradley-Terry fit on the untied picks as a check), reporting the estimated probability that the C2 build is preferred, with its interval. Why: the registered test treats "slightly" and "clearly" alike; the field's usual practice for preference data uses the strength.
2. **Trace efficiency.** Per build, from the transcripts and stage records already kept: builder turns, tool calls, gate resumes, wall time and equivalent cost, reported by arm after unblinding, as medians with intervals. Why: better context may show up as fewer fix-ups before the gates pass, which the final-output measures can't see (Kaelig; Gusto's first-draft framing).
Both are reported as exploratory, labelled *supported* at most, whatever they show.

## Amendment 2026-12-23e: the author rates H3 first; additional raters are a later, separate replication (before any preference is tallied)
Owner, 2026-12-23: "I want to complete the arc first and then add strength with more raters once I've demonstrated to myself that I won't be wasting anyone's time." So this round's H3 rests on the author's overall picks and is reported as **confirmed by the author's ratings** (or not), with the conflict of interest stated. Because the author's tally will be seen before any additional rater joins, the coverage rule that would have made pooled vetted raters confirmatory doesn't apply this round: switching the confirmatory measure after a tally is seen would let the result choose its own test. Additional raters, if recruited, rate the same H3 pairs as a **separate, pre-registered replication** with its own registration written before they start; it can strengthen or weaken the author's result but never replaces it retroactively. The author is exempt from vetting (vetting is for additional raters, and the author's picks are the measure this round), but the author's catch-pair accuracy and swapped-repeat consistency are reported beside H3 as a reliability disclosure. Analysis code must not drop the author's picks for missing eligibility. Outcome-blind queue change (2026-12-23): the author's 4 catch pairs and ready repeats were moved to the front of the remaining queue, interleaved with H3 pairs, after an outcome-blind check found none had been reached yet.

## Amendment 2026-12-24: after an independent methodology review (before any preference is tallied)
An independent reviewer designed its own methodology without seeing ours, then compared (review notes kept with the decisions). Adopted by the owner:
1. **H3b is confirmatory again,** beside H3, each at α 0.05 as originally registered: C2 vs C2-flat (51 built pairs, already in the author's queue after the H3 pairs). It tests whether the skill's structure adds anything beyond the same statements as a flat list, the registered "requirements tool" question. This reverses amendment 2026-12-23c item 2 for H3b only; C2-struct and the review-loop contrasts stay deferred.
2. **Cheap measures are validated against human picks before they may screen anything.** After unblinding, each automated measure (completion three ways, D-rules, contrast, inline placement, navigator, trace efficiency, any model judge) is tested for agreement with the author's overall picks on the same pairs. Only a measure that tracks the picks may be used to screen later rungs; otherwise later rungs get a small rated sample (about 40 pairs) instead of a screen.
3. **The exploratory measure set is frozen for this round:** no new measures.
4. **A second question on the triage set,** exploratory: after the overall pick, "Which is more specific to this product?" on the same five-point A/B scale. The overall question is unchanged, so H3 still pools across sets. It measures the thesis's own claim (specific vs generic) apart from overall quality.
5. **For the next study** (noted, registered there): pinned builder model ID; a small second-model subset; when rung 4 is split, a length-matched non-product control arm, held-out semantics rules, and a fixed rule for choosing write-up visuals.

## Amendment 2026-12-24b: reading the failures, registered before unblinding (exploratory)
After a second independent review given only the goal (no thesis), which noted that neither design budgeted time to read failures, the step that turns picks into instructions:
1. **Failure reading.** After unblinding, the author reads the 10 most clearly lost pairs per contrast (largest overall-pick margins against each arm; ties broken by job-pick margin), in a fixed random order, and codes each losing build's main failure with this sheet, chosen now: *wrong object or data shown* · *wrong surface* (job on the wrong screen, or split across screens) · *wrong component role* (a control that reads as another kind) · *missing or wrong state* (empty, error, confirmation, permission) · *layout and sizing* · *polish only*. One primary code per pair, one optional secondary. The tally of codes by arm, plus a short cut, keep and add list for the skill, is reported as exploratory and labelled *suggested*.
2. **Framing disclosed.** A designer given only the goal never named product semantics as a variable; it framed the problem around design-system conformance, where instructions live (always-on file, on-demand skill, MCP, enforced lint), and existing product code. Product semantics is the hypothesis this study chose to test, not the only lens; the README's limits say so.
3. **For the next study** (registered there): a *delivered as shipped* arm (the skill installed as a user would, measuring from transcripts whether the agent reads it, plus semantics uptake, no rating), a per-round C1 control build as a drift canary, and a *brownfield* arm (C1 vs C2 on top of a few vetted on-system screens of the same product) next or after.

## Framing, 2026-12-18 (no hypothesis changes)
The hypotheses sit on a ladder of design-system practices for agent-built UI, each rung adding one practice to the one below: components only (C1-api), usage guidance (C1), rationale for that guidance (not yet built), examples (not yet built), the product's domain model (C2, with C2-flat and C2-struct as controls on its form), the new design described in the domain model's language before building (not yet built), and checks that feed back into the build (C3, C4). Deterministic checks run under every rung as base practice. Recommendations are labelled confirmed (a registered test passed), supported (an exploratory result with a clear interval) or suggested (untested). Rating time goes first where prior work has no answer: H3, then the review loop's effect on design quality (H4/H5), then H3b, then H2 if rated pairs are added. **Future work:** once the rungs that matter most are known, test how best to author each (for example, which form of domain model works), rather than only whether it's present.

