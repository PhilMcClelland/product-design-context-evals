<!-- The pre-registration exactly as first committed (private repo, commit da25cef, 2026-12-12), before the first build. Kept verbatim so it can be compared with docs/prereg.md; the private history itself isn't public. H3b (C2 vs C2-flat) isn't in this text: it was added the same day, before any build, after the first spec crit (docs/notebook/2026-12-12-inventory-crit.md). -->

# design-memory-evals

A controlled test of what makes coding agents build UI that is **correct** and UI that is **specific to the product**, and whether those are the same thing.

This README is the **pre-registration**. The thesis, hypotheses and score sheet are committed before the first build exists, so the results count as evidence rather than a story fitted afterwards. Changes after the first build are logged in `docs/notebook/` with the date and reason. The original stays recoverable in git history.

Status: **setting up** (2026-12-12). Nothing has been built or scored yet.

## Thesis

Agents building UI fail in two separate ways:

1. **Wrong**: off-system values, invented props, broken behaviour, inaccessible markup.
2. **Generic**: on-system and working, but the median interface. Everything is a card, the structure ignores what the product is, and the same screen comes out whatever the domain. Yesenia Perez-Cruz calls it "the plateau of sad gray icons".

Prior work measures the first and shows it is cheap to fix: documentation and deterministic checks take even a small model close to full compliance. **Our claim is that fixing wrong does not fix generic.** A component library may make generic worse, because it hands the agent ready-made shapes to default to. What fixes generic is **product semantics**: the product's objects, surfaces, relationship grammar and vetted examples. Verification helps with generic only when the reviewer knows the product. Without that, it rewards polish.

> Design systems make agent UI correct. Only product semantics make it specific.

The [design-memory](https://github.com/PhilMcClelland/design-memory) skill (private) bets on this claim. Its `references/inspection.md` describes exactly this controlled eval as something to "run only as a deliberate project, once". This repo is that project.

## Hypotheses

| # | Claim | Source | Falsified if |
|---|---|---|---|
| H1 | System docs raise correctness, and checks raise it further, on real systems and page-level specs | Sam Rose (replication) | No gain over baseline on real systems |
| H2 | A system alone doesn't raise design quality, and component arms score worse on grammar than tokens-only | Yesenia | Component arms match or beat tokens-only |
| H3 | Semantics raises design quality beyond the system alone, with canonical examples carrying most of the gain | Yesenia ("examples beat prose") | Semantics arm no better than system-only in blind human ratings |
| H4 | Deterministic checks raise correctness but not design quality. A reviewer that has the product model raises both; without it, it rewards polish | Kaelig, Sagray, design-memory | Checks alone also raise design quality, or the product model makes no difference to the reviewer |
| H5 | Semantics and verification together beat either alone | design-memory | Both is no better than the better single layer |
| H6 | Each layer reduces run-to-run spread, not just the average | Sagray ("repeatable results") | Spread flat across conditions |
| H7 | Haiku with the full stack matches or beats Opus with nothing, on design quality as well as correctness | Sam Rose (extended) | Holds for correctness only |

H3 failing is the most consequential outcome: it would mean the semantics half of design-memory costs effort without changing results at this scale. The analysis reports it plainly whichever way it goes.

## Design

**Conditions** (`conditions/`). Each build is a fresh headless agent in an isolated workspace. Its `HOME`/config is empty apart from that condition's files, so no installed skill or CLAUDE.md leaks into the baseline.

| ID | Agent gets |
|---|---|
| C0 | The brief only (no system) |
| C1 | Brief + system docs |
| C2 | C1 + product semantics (product model, surfaces, grammar, canonical examples) |
| C3 | C1 + verification (deterministic checks, then a fresh-context reviewer loop) |
| C4 | C1 + semantics + verification (≈ the whole design-memory skill) |

**Systems** (`systems/`):
- **Component libraries:** shadcn/ui, MUI, Mantine.
- **Published design systems:** GitHub Primer, Atlassian, IBM Carbon.
- **Matched control:** Primer **tokens + plain semantic HTML** (same visual language as Primer React, no components). This separates "has a visual language" from "has components".
- **Unseen system:** a small synthetic one, to separate reading the docs from recalling training data.

**Specs** (`specs/`): three small *products*, not generic pages. Each brief describes the user's intent and never names components, and comes with a product model and surfaces written once and frozen before any build. At least one spec has no canonical example, to test judgment rather than reuse.

**Pilot first**: one spec × {Primer React, Primer tokens + HTML, shadcn} × C0–C4 × n=5, on Haiku. The pilot checks the harness, the metrics and the judge before the full grid is paid for.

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
- **Cost:** tokens, dollars, turns and wall time for every build and every review pass.

**Circularity rule.** Any check an arm can see while building (for example `ai_tells.py` in the verification loop) is reported, but never used as a headline score for comparing arms.

## Prior work, and what this adds

Details and quotes are in `docs/prior-art/`.

| Work | Measured | This project adds |
|---|---|---|
| Sam Rose, [ds-harness](https://samrose.me/blog/ds-harness/) (2026-12-07) | Correctness, deterministic, toy design system, single components, 3 models, n=5 | Real systems, product pages, a design-quality axis, a semantics arm, n≥10, spread |
| Atlassian benchmark, via [Sagray](https://sagray.com/articles/a-design-stack-that-produces-repeatable-results) (2026-11-10) | Delivery format; tokens, time and turns only; one login screen | Correctness and quality, not just cost |
| Aaron Sagray's essay (reposted by Kaelig) | A stack and checklist arguing for repeatability | "Repeatable" measured as spread per condition |
| Kaelig Deloumeau-Prigent: [8-agent pipeline](https://www.kaelig.fr/design-system-components-with-ai-agent-teams/), Mercury council of models | Production pipelines with internal scores. He has asked people to "post evidence comparing ui quality results with design.md and without" | That evidence, with quality judged rather than assumed |
| Yesenia Perez-Cruz: payroll prototype, Into Design Systems 2026 talk | The thesis plus one demo; she says it isn't proven at scale | As far as we've found, the first controlled test of the primitives-and-surfaces idea |
| Mercury Builder Mode ([Lauren LoPrete](https://www.linkedin.com/posts/laurenloprete_designers-and-pms-at-mercury-have-built-over-ugcPost-7528263703679356928-9kfW/)), [Sanity design-system evals](https://sanity.io/engineering/design-system-evals) | Internal eval loops, one system each | Many systems; the method and data are published |
| design-memory stumble tests (snowlands) | n=1–8, one product, no control | The controlled version |

## Known weaknesses

- **Experimenter bias.** The semantics were written by the skill's author. Mitigations: freeze them before any build, keep ratings blind, and publish them.
- **One human rater.** The quality axis is partly one practitioner's taste. A second rater on a subset would help.
- **Claude-only builders, and possibly Claude judges.** A judge from another model family is preferred where available.
- **Small specs aren't real products.** That is why the snowlands arm exists.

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

- The harness approach (headless `claude -p` builds and deterministic intent checks) follows Sam Rose's [design-system-harness](https://github.com/sam-b-rose/design-system-harness). That repo has no license, so this one reimplements the approach rather than copying code.
- The semantics follow Yesenia Perez-Cruz; the verification approach follows Kaelig Deloumeau-Prigent and Aaron Sagray.
