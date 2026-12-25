# Phase 1 — How to find out how best to instruct coding agents to build product UI with a product's design system

Written cold from the brief, before reading anyone else's plan. Opinionated on purpose; every "do" has a "don't" next to it.

## 0. The one-paragraph position

"Knowing how best to instruct" is a causal claim: *instruction variant X, given to agent A, on product P with design system D, produces better UI than variant Y, and the gap survives a change of P, D or A.* Three things make that hard for one person: coding agents are stochastic (the same prompt gives different builds, so every cell needs repeats); "better UI" is several outcomes, not one, and the one people care about most (design judgement) is the one only a human can score; and that human is the bottleneck. So the method is built backwards from the human's time. Decompose the outcome so that the part instructions most plausibly move — *conformance to the design system* — is scored by machine, validate that machine score against a small blind human sample once, then spend human minutes only where the machine can't see (visual/UX judgement) and only on pairs the machine can't separate. The deliverable is not a paper; it is an instruction template plus a generator that turns any design system into that template, with evidence for each line in it and a list of the things that turned out not to matter.

## 1. What "knowing how best to instruct" requires

1. **A treatment taxonomy.** "Instructions" is not one variable. Separate at least: (a) *where* the instruction lives (system/CLAUDE.md-style prose, a repo-local skill, an MCP tool the agent can query, a lint/test the agent gets feedback from); (b) *what* it contains (token names and semantics, a component inventory with when-to-use, anti-patterns/forbidden things, worked examples, product-specific voice/layout rules); (c) *how much* (length/dose). A result like "instructions help" without saying which cell moved is not reusable.
2. **An outcome that is valid and mostly automatic.** Decompose (section 3). If the primary outcome needs a human for every build, the study cannot afford power.
3. **Power against agent noise.** A pilot measuring within-cell variance (same prompt, same task, 8–10 runs) *before* committing to a design. If two runs of the same condition differ as much as two conditions do, the study is sized wrong. Vendor benchmarks that run each task once (Design System Bench v1 admits it can only separate scores ~10 points apart) show the failure mode.
4. **Generalisation.** At least two design systems and two task families; ideally two agent versions. Without this the result is "how to instruct agent A on product P", which is fine for P but not what the goal says.
5. **A pre-registered analysis** with a small number of pre-named contrasts, because the designer is also the rater and the agent operator; blinding and pre-registration are what stop motivated reading of noise.
6. **A path from finding to artifact.** Each supported finding must map onto a line in a template others can fill in.

## 2. The questions, in the order they pay off

Q0 (gate). **How noisy is the agent?** Pilot: 1 task × 1 condition × 10 runs; score with the automatic conformance metrics. Gives the SD to size everything else. ~1 evening. Don't skip; it decides whether the rest is 30 builds or 300.

Q1. **Does any instruction beat none?** Baseline (agent gets repo + ticket, no DS guidance) vs a strong "kitchen sink" instruction. This bounds the effect size available. If the ceiling is small, stop and report that; the agents already read the repo well (Design System Bench reports ~76% reuse of existing components with *no* guidance, hand-built markup ~7%). The interesting residual may be the hard 25%, which steers task choice (Q1 also tells you which tasks are too easy).

Q2. **Which content moves the needle?** Ablate the kitchen sink: tokens-only, component-inventory-only, anti-patterns-only, examples-only. Factorial if the pilot variance allows, otherwise one-at-a-time against the full set (remove-one design is more informative than add-one when interactions are likely).

Q3. **Which channel?** Same content delivered as static prose vs queryable (MCP/skill) vs enforced (lint + "fix until green"). The hypothesis I'd bet on: *enforcement beats description* for mechanical conformance, and *examples beat rules* for judgement-level quality. This is the question with the most transferable answer because channels are agent-portable; content is product-specific.

Q4. **Dose.** Does a 40-line instruction do what a 400-line one does? Cost here is the agent's context and attention, and the maintainer's. Answer: shortest version that is not statistically worse than the longest.

Q5. **Does it transfer?** Re-run the winner and the baseline on the second design system and a different agent/model version. Only this earns the word "best".

Deliberately later or never: tuning of wording within a cell; prompt-engineering folklore ("be concise", "you are a senior designer") — treat as noise unless Q2 leaves budget.

## 3. What to build, compare and measure

### 3.1 Testbed
- **Two public design systems with code and tokens**, chosen to differ in shape: one token-heavy with a large component library (e.g. a shadcn-based system with a published theme, or a corporate one such as Atlassian/Carbon/Primer), one smaller and opinionated. Public, off-the-shelf, as the brief allows.
- **One small "product" per design system**: a seeded app (6–10 screens, routing, some data) that *already uses* the design system, so tasks are additive and the agent can learn from existing code — that's the realistic condition and it is the one the vendor benchmarks use.
- **Task bank: 12–16 tickets**, written like real tickets (2–4 sentences, no component names), in two families: *new screen* (settings page, list with filters, detail view, empty/error states) and *modify existing* (add a column, add a bulk action, redesign a form). Each ticket has a hidden checklist of what a maintainer would expect, written before any runs.
- **Harness**: one script that takes (condition, task, seed) → fresh worktree → run agent headless → build → screenshot at 2 viewports → store diff + screenshots + metrics. Deterministic outside the agent. This is the biggest engineering item and worth doing properly; everything downstream is batch jobs over its output.

### 3.2 Outcomes, three tiers

**Tier A — Conformance (automatic, primary).**
- Component reuse: share of UI nodes rendered by design-system components vs hand-rolled HTML; share of checklist components a maintainer's version would use that appear (the Design System Bench metric, adapted).
- Token discipline: count of raw colour/spacing/typography literals in the diff; use of non-semantic tokens where semantic ones exist.
- Lint/type/build pass; a11y checks (axe) as a cheap proxy for structural quality.
- Checklist coverage: did the build do what the ticket asked (scored against the hidden checklist by a model judge, with the human spot-checking 10%).
- *Validation*: take 30 builds spanning the metric range; the human blind-rates "is this on-system?" on a 3-point scale; report Spearman with the composite. If ρ < 0.6, fix the metric before running the main study, not after.

**Tier B — Functional correctness (automatic, gating).** A few Playwright assertions per task (route exists, primary action works). Builds that fail are scored, not dropped (dropping biases toward conditions that produce timid builds), but reported separately.

**Tier C — Design judgement (human, blind, pairwise, sparse).** "Which of these two is the one you'd merge / the one that looks like it belongs in this product?" Pairwise, not Likert: pairwise is the only format where the literature finds model judges approach humans, and professional designers' agreement on absolute UI quality is low (DesignPref: Krippendorff's α = 0.25 on binary preferences among 20 professionals). Fit a Bradley–Terry model over pairs.
- *Validation of the human*: 15% of pairs repeated with sides swapped, weeks apart, to get the rater's self-consistency. One rater's taste is the ceiling of this tier, so say so in the write-up.
- *Validation of a model judge*: run a multimodal judge on all pairs the human rated; report agreement overall and when human confidence is high. Expect moderate (κ ≈ 0.4–0.5 in comparable studies; MLLM-as-UI-judge work finds agreement mainly when humans strongly prefer one side). Use the model judge only for screening (which pairs to send to the human) and for Tier C claims only when human-validated on that design system.

### 3.3 Design and size
- Pilot gives σ. Working guess from vendor data: per-task conformance scores vary ±8–10 points between runs. For a 10-point effect at 80% power that is ~16 runs per arm on a single task, or fewer runs over more tasks with a mixed model (task as random effect — the right analysis, since tasks vary more than runs).
- Main study (Q1–Q3): 5–6 conditions × 12 tasks × 3 repeats ≈ 200 builds per design system. At the brief's price that is tens of dollars and a few overnight batches at 2 concurrent runs. Q5 adds ~100.
- Analysis: mixed-effects model, condition fixed, task and seed random, pre-named contrasts: baseline vs full; full vs each ablation; prose vs enforced. Everything else is exploratory and labelled so.

## 4. Spending the human's time

Rough budget: **~25–30 hours over the whole programme**, allocated:
- 6 h — writing tickets and hidden checklists (do this *before* any build so they can't drift toward what agents produce).
- 3 h — Tier A validation (30 builds, blind, 3-point on-system rating).
- 10 h — Tier C pairwise. Target ~250 pairs at ~2 min each, chosen adaptively: never rate pairs the automatic metrics already separate by > 1 SD; concentrate on the contrasts that are pre-registered; repeats for self-consistency. Rate in sessions of ≤ 40 pairs; fatigue shows up as side bias, check for it.
- 3 h — spot-checking model-judge checklist scores (10% sample).
- Remainder — reading failure cases from the worst cells. This is the most informative use of human time of all and the one everyone cuts; budget it.

What the human should *not* do: rate every build; write absolute scores; look at condition labels before rating (keys stay in a sealed file the rating UI never reads); iterate instructions mid-study based on peeking.

## 5. From results to instructions others can use

Deliverable is three files, not a report:
1. **`DESIGN-SYSTEM-INSTRUCTIONS.template.md`** — the winning structure with slots: tokens (semantic names, when to use), component inventory (name → use for / don't use for), forbidden patterns, 2–3 worked examples from the product, and the enforcement hook. Every section cites the contrast that earned it ("removing the inventory cost −12 points, CI 95% [−18, −6], on both design systems"). Sections that didn't earn their place are listed at the bottom as "didn't matter (n, CI)" — that list is as valuable as the template.
2. **A generator** that builds the template from a design system's token file and component source (most public systems expose both), so the method survives a change of product.
3. **A conformance lint** (the Tier A metrics as a CLI) so a team can enforce rather than describe, if Q3 goes the way I expect.

Report the Tier C result honestly as one rater's preference with a measured self-consistency, not as "design quality".

## 6. What I would deliberately not do

- **Not build a general benchmark or leaderboard.** The question is "how to instruct", not "which agent". One agent (maybe two for Q5), fixed version, logged.
- **Not evaluate aesthetics as the primary outcome.** Low inter-designer agreement makes it a weak instrument; conformance is where instructions act and where measurement is cheap.
- **Not use a model judge for primary claims** until validated on these exact pairs against this human.
- **Not use Figma files or private design systems.** Public code-based systems only; Figma→code is a different research question (fidelity to a mock, not use of a system).
- **Not run one build per cell.** Ever.
- **Not many design systems, many agents, many tasks at once.** Two of each, well-powered, beats six of each, unpowered.
- **Not fine-tune or train anything.** Out of budget and out of scope — the goal is instructions anyone can write.
- **Not iterate instructions during the main study.** Pilot freely, then freeze, then run.
- **Not drop failed builds.** Score them.

## 7. Effort estimate

| Step | Compute/agent cost | Human hours | Calendar (spare time) |
|---|---|---|---|
| Testbed: 2 DS × seeded app, harness, metrics CLI | small | 20–25 (engineering, can be agent-assisted) | 3–4 weeks |
| Tickets + hidden checklists | — | 6 | 1 week |
| Q0 pilot (10 runs) + Tier A validation (30 ratings) | ~$5 | 4 | 3 days |
| Main study Q1–Q4, DS #1 (~200 builds) | ~$60–100 | 2 (batching) + 10 (pairs) | 2–3 weeks |
| Q5 transfer, DS #2 + second agent (~120 builds) | ~$40–60 | 1 + 4 | 1–2 weeks |
| Analysis + template + generator + "didn't matter" list | — | 8 | 1–2 weeks |
| **Total** | **~$150** | **~55 h** (≈30 h judging/design, ≈25 h engineering) | **~3 months** |

The schedule risk is the harness, not the study. If the harness slips, cut DS #2 before cutting repeats.

## Sources used

- Design System Bench v1 (21st.dev, Nov 2026): 20 tasks from six OSS products, 14 agents, one run per task, automated component-reuse metric; headline 61% same-component reuse, 15% other DS component, 7% hand-built; authors note one run/task only separates ~10-point gaps. https://21st.dev/benchmarks/design-system
- DesignPref (arXiv 2511.20513): 12k pairwise UI comparisons from 20 professional designers, Krippendorff's α = 0.25 on binary preference; personalised judges beat aggregated ones. https://arxiv.org/abs/2511.20513v1
- MLLM as a UI Judge (arXiv 2510.08783): MLLMs approximate human UI perception on some dimensions, diverge on others; pairwise agreement mainly when human preference is strong. https://arxiv.org/abs/2510.08783v1
- UI-Bench (arXiv 2508.20410) — blinded expert pairwise preference for text-to-app tools; WebDevJudge (arXiv 2510.18560) — gap between LLM judges and human experts on paired web implementations. https://arxiv.org/pdf/2508.20410 , https://arxiv.org/html/2510.18560v2
- Figma, "Design systems and AI: why MCP servers are the unlock" (vendor position on queryable design context / Code Connect). https://www.figma.com/blog/design-systems-ai-mcp/
