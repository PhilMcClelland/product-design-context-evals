# Pre-registration (as maintained)

> This is the pre-registration: thesis, hypotheses and score sheet, committed on 2026-12-12 (commit `da25cef`) before the first build. It was the README until 2026-12-16, when the README became a front page. Every change after the first build is logged in `docs/notebook/` with its date and reason; git keeps the original. Which hypotheses are confirmatory and which exploratory: `docs/decisions.md` (2026-12-16).


A controlled test of what makes coding agents build UI that is **correct** and UI that is **specific to the product**, and whether those are the same thing.

This README is the **pre-registration**. The thesis, hypotheses and score sheet are committed before the first build exists, so the results count as evidence rather than a story fitted afterwards. Changes after the first build are logged in `docs/notebook/` with the date and reason. The original stays recoverable in git history.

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

## Decision rules for the skill (added 2026-12-16, before the invoicing batch's first build)

Phil's commitments, registered before any invoicing batch data exists: which results make him rewrite product-design-context, and how. Thresholds are cost bars (would a team's hours of writing pay off?), not significance tests. Raters: Phil and the additional raters as they come; where only Phil's ratings clear a bar, that is reported as weak evidence (he wrote the semantics), and a null from Phil as strong evidence.

| # | Trigger (invoicing batch) | Rewrite |
|---|---|---|
| R1 | On the domain-specific jobs (spec_config `job_type`), blind raters prefer C2 over C1 in **fewer than 2 of 3** comparisons | Reposition as a requirements tool; drop the design-quality claim from README and SKILL.md |
| R2 | D-rule pass rate clearly higher in C2 than C1, **and** R1 triggers | Cut what claims to teach taste (convictions, AI tells, canonical rationale); keep the product model and rules; shorten |
| R3 | C2 does not beat C2-flat: preferred in **half or fewer** of comparisons, with no D-rule gain | Templates become plain requirement lists; reasons kept only where rules conflict |
| R4 | Semantics arms leave **2 or more more** builds unfinished (absent rules, A1) than C1, out of 15 | Progressive disclosure: a short core, per-job files the agent opens as needed |
| R5 | C4 does not beat C2, or most of C4's BLOCKING findings go unfixed | Drop the reviewer loop for small builders; keep deterministic checks only |

Not triggers: the model judge's preferences (κ 0.08 with the designer in the pilot); a result on one system only; correctness at ceiling.
