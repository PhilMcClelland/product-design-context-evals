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

Draft in `docs/score-sheet.md`. It is finalised and committed before the pilot's first build.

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
| `docs/score-sheet.md` | Metrics and rubrics, frozen before the pilot |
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

A first version of the decision rules was registered earlier the same day; an adversarial crit found it didn't match H3's test, had no sample plan behind it and left terms undefined. This version replaces it, still before any batch data exists (git keeps the first).

**Batch:** C1 and C2 at 17 builds per system (Primer React, Carbon, shadcn); C2-flat, C2-struct, C3, C4 at 5; C0 and Primer React C1-api at 5. 172 builds (`harness/run_batch.py`, plan `inv-batch`).

**Pairs** (`harness/draw_pairs.py`, plan `invoicing`), drawn at random from completed builds before anyone looks at them, within one system:

| Contrast | Pairs | Tests |
|---|---|---|
| C2 vs C1 | 51 (17 per system) | H3 (with issue triage's ~49, toward the registered 100) and R1 |
| C2 vs C2-flat | 15 | H3b (accumulates across specs toward 50) and R3 |
| C4 vs C3 | 15 | H5 |
| C4 vs C2 | 15 | R5 |

**Independence (amended):** each build appears at most once *within a contrast* (each contrast's binomial test stays independent); a build may appear in two contrasts. The pilot used at most once overall.

**Unit and raters:** one overall pick per pair, made after walking every job (per-job picks are reported, never a rule). Ties dropped and thresholds recomputed for the remaining n, as for H3. The confirmatory test uses Phil's picks, as registered; additional raters' picks on the same pairs are reported beside them, with agreement (κ), and a rule that fires on Phil's picks but not on the pooled raters' is reported as contested. A null from Phil (who wrote the semantics) is the stronger evidence.

**Decision rules.** Thresholds are cost bars: would a team's hours of writing pay off? Each says when it can fire.

| # | Fires when | Rewrite |
|---|---|---|
| R1 | Over the full H3 set (~100 C2-vs-C1 pairs), C2 is preferred in **fewer than 2/3**. Early, on invoicing's 51 alone: if the **upper** bound of the 95% Wilson interval is below 2/3 | Reposition as a requirements tool; drop the design-quality claim from README and SKILL.md |
| R2 | R1 fires **and** C2's mean D-rule pass rate (D2, Dsplit, Ddraft, D3, D4, Dage; per build) is **≥ 30 points** above C1's | Cut what claims to teach taste (convictions, AI tells, canonical rationale); keep the product model and rules; shorten |
| R3 | H3b fails: C2 preferred over C2-flat in **fewer than 32 of 50**. Early, on invoicing's 15: if the upper Wilson bound is below 0.64 | Templates become plain requirement lists; reasons kept only where rules conflict |
| R4 | The share of **incomplete** builds (any rule `absent`) is higher in C2 than C1 (51 vs 51), or in C4 than C3 (15 vs 15), with the 95% Newcombe interval of the difference **entirely above zero** | Progressive disclosure: a short core, per-job files the agent opens as needed |
| R5 | C4 is preferred over C2 in **fewer than 8 of 15** pairs | Drop the reviewer loop for small builders; keep deterministic checks only |

Not triggers: the model judge (reported only where it agrees with the human raters at κ ≥ 0.4 on the same pairs); correctness at ceiling. Every rule is evaluated on all systems pooled; per-system results are reported, never used to excuse a pooled result.

**Disclosed post-hoc choices:** the shakedown that set tests v1.1 used builds whose arm was known (excluded from all results, but the test fixes were written seeing them); A1/R4 and "absent is fail" were registered after seeing two incomplete shakedown builds, both in semantics arms. Since skill b074161, C2's semantics include component roles, so C2 − C1 measures the skill's context as shipped, not product semantics in isolation.
