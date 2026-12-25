# Phase 1 — The methodology I would use (written before reading Phil's plan)

Date: 2026-12-24. Author: independent research-design pass. Nothing in ~/code/dme-dev,
~/code/design-memory-evals, ~/code/product-design-context-evals or ~/code/skills was
opened before this file was finished.

## 0. Restating the goal as estimands

Two different questions hide inside "know how best to instruct coding agents":

1. **Efficacy.** For a product P (with design system D) and a UI task t, does adding
   instruction package I to the agent's context raise the quality of the build, and on
   which dimension? Estimand: the within-task difference in quality between builds under
   I and builds under the control, averaged over tasks drawn from a stated task
   population, and over agent runs (seeds).
2. **Authoring.** Given I helps, which *form* of I (length, structure, examples,
   placement) gives the most lift per token of context and per hour of writing?

Phil already orders these correctly (efficacy first). I keep that and add a question
zero that must come before either:

0. **Measurement.** Can "fits the product" be measured reliably and validly at a cost
   that fits one rater? If not, nothing downstream is interpretable.

"Quality" is not one thing. I would pre-register four outcome dimensions and, for each
rung, say *in advance* which dimension it should move:

| Dimension | What it is | Primary measure |
|---|---|---|
| **Product fit** (the thesis) | UI reflects the product's objects, jobs, relationships, roles and rules; right states, right vocabulary, right affordances for this product rather than a generic CRUD screen | Pre-written per-task semantic checklist (human, then model-assisted) |
| **DS conformance** | Uses the DS's components/tokens/patterns rather than hand-rolled equivalents | Deterministic (import/token/class analysis) + a few checklist items |
| **Functional correctness** | Builds, renders, no runtime errors, basic interactions work | Deterministic gates + scripted smoke checks |
| **Craft / preference** | Would a designer pick this one | Blind pairwise human preference |

A design-system doc should move DS conformance and perhaps craft; a product-semantics
doc should move product fit and craft; a critique loop should move craft and
correctness. Pre-stating the expected dimension is what turns "it got better" into a
test of the thesis and protects against outcome-switching.

## 1. Order of questions

I would run these in order, each gated by the previous one:

**Q0 — Measurement validation (first, non-negotiable).**
Build ~40 pairs from a pilot batch spanning obviously-different conditions. Phil rates
each pair twice, a week apart, blind, with sides re-randomised (test–retest). Two or
three outside designers rate a 20–30 pair subset (inter-rater). A model judge rates all
pairs with both orderings. Outputs: Phil's test–retest agreement, human–human
agreement, judge–human agreement, position-bias rate. Decision rule written in advance:
if Phil's test–retest < ~0.75 on craft, shorten the rating form or change the medium
(screenshots vs. live) before spending rating hours on treatments. If judge–human
agreement is below human–human agreement, the judge is a screening tool only.

**Q1 — Does a DS usage doc beat no doc?** (sanity rung; small; probably positive on DS
conformance). Needed to anchor the ladder, not to learn something new.

**Q2 — Does product semantics beat DS-only at matched context length?** The thesis.
This is the headline experiment and gets the most rating time.

**Q3 — Is it the *content* or just *more context*?** Semantics doc vs. a
length-matched, topically-plausible control (e.g. generic UX heuristics or a different
product's semantics). Without this, "more words helped" and "semantics helped" are
indistinguishable.

**Q4 — Does a critique/review pass add lift on top of semantics, or substitute for
it?** 2×2 (semantics × critique). Interaction is the interesting number.

**Q5 — Deterministic gates with retry.** Mostly a correctness lever; cheap to test
because the outcome is mostly automated.

**Q6+ — Authoring** (only for rungs that cleared Q2–Q4): format (prose vs. structured
schema vs. worked examples), length (quarter/half/full), placement (always-on file vs.
on-demand skill). Each a small factorial on the one product where the rung was
strongest, then replicated on the second product.

**Generalisation gates throughout.** Every rung is run on **two products with different
domains and two public design systems** (crossed as far as budget allows), and on
**two agent models** at least once. Nothing is labelled "confirmed" until it has
replicated on the second product. One product × one DS × one model is a case study,
not a best practice.

## 2. Materials

- **Products.** Two fictional-but-fully-specified products with rich semantics and
  distinct shapes (e.g. a B2B invoicing/AR tool with roles and state machines; a
  clinic scheduling tool with resources, conflicts and permissions). Written as a
  product spec *before* any condition docs, so the spec is the ground truth and the
  condition docs are derived from it, not the reverse.
- **Design systems.** Two off-the-shelf public ones with different philosophies (e.g.
  shadcn/Radix and Carbon or Material). Pinned versions.
- **Tasks.** 10–12 per product, sampled from a stated taxonomy so results don't hinge
  on one screen type: list/table, detail, create/edit form, dashboard, role-gated
  action, state transition with confirmation, empty/error states, bulk action,
  settings. Each task is a one-paragraph brief in the voice a PM would actually write
  (no hints about semantics the condition is supposed to supply).
- **Semantic checklist per task.** 6–12 binary items written from the product spec
  before builds run. Two tagged sub-sets: items *stated* in the semantics doc, and
  items *implied* by the spec but *not stated* in the doc (hold-out). The hold-out
  set is the only defence against "teaching to the test": if the semantics doc only
  helps on stated items, it is a lookup table; if it helps on implied items, the
  agent is reasoning from the product model.
- **Conditions** as additive context packages on a fixed base prompt and fixed agent
  harness. Pin agent model, tool set, max turns, temperature. Record token counts of
  every package.

## 3. Units, design and sample size

- **Unit of analysis is the build** (task × condition × seed). Agents are
  high-variance; ≥3 seeds per cell is the floor, 4–5 preferred.
- **Design:** every task gets every condition (fully crossed), batches interleave
  conditions so model-version or time drift can't align with condition.
- **Comparison structure:** within-task pairs. For a two-arm comparison with 10 tasks
  × 4 seeds that is 40 pairs per arm pair if seeds are matched 1:1, or up to 160 if
  all-vs-all within task (correlated, but useful for the model judge).
- **Power, pairwise preference.** Two-sided α=.05, power .8, against 50%:
  detect 70% win rate with ~50 pairs; 65% with ~90; 60% with ~200. Independent-pair
  numbers; task clustering inflates these (plan for ICC ≈ 0.1–0.2, design effect
  ~1.3–1.8), so budget ~60–120 human pairs for a headline comparison aiming at a
  "clearly useful" effect (≥65%). Anything under 60% is not worth a community
  recommendation anyway, so don't power for it.
- **Power, checklist.** Items per task × tasks × seeds gives hundreds of binary
  observations per arm; a mixed model (task random intercept, item random intercept)
  detects a 10-point pass-rate difference easily with 10 tasks × 3 seeds.
- **Sequential design.** Pre-register a group-sequential plan: analyse after ~40
  human pairs and again at ~80, with a spending function (or a simple e-value / mSPRT
  so any-time looks are legal). Big effects stop early and save rating time for the
  next rung; nulls get a futility stop.

## 4. Measurement, and how each measure is validated

Ladder of cost, cheapest first; each layer is validated against the one above it.

1. **Deterministic gates** (free): typecheck, lint, build, render-without-console-error,
   axe-core pass count, DS-import share, hard-coded colour/spacing count, schema check
   of props against the DS. These are *covariates and filters*, not outcomes — with
   one exception: DS conformance, where the deterministic measure is the outcome, but
   is validated once against a human DS-conformance judgement on ~30 builds.
2. **Semantic checklist, model-applied** (cheap): a judge model (different vendor from
   the builder, to dodge self-preference) marks each item pass/fail from screenshot +
   code, both orderings not needed (absolute). Validated on a 30–50 build calibration
   set human-marked by Phil: report per-item agreement and drop or rewrite items
   below ~0.8.
3. **Pairwise preference, model-judged** (cheap): both orderings; discard inconsistent
   pairs as "no preference". Validated against the human pairs below.
4. **Pairwise preference, human, blind** (expensive — the scarce resource): screenshot
   pairs (plus optional live link), left/right randomised, "no preference" allowed, no
   code shown, no condition names anywhere, filenames hashed. 10–15% of pairs are
   repeats (test–retest) and a few are near-identical decoys (attention). Rating
   sessions ≤ 45 min.
5. **Combine 3 and 4 with prediction-powered inference** (Angelopoulos et al., 2023):
   use the human-rated subset to debias the model-judged estimate on the full set,
   giving an unbiased effect with a tighter CI than humans alone. This is how a few
   hours of Phil's rating stretch across hundreds of pairs without the headline resting
   on a judge of unknown bias.

**Rating-time budget per headline comparison:** ~60–120 pairs × ~45 s ≈ 1–1.5 h, plus
~30 min calibration checklist marking. A rung replicated across two products ≈ 3 h.
The whole ladder (five rungs, two products) ≈ 15–20 h of Phil's rating, spread over
months. Everything above that goes to the model judge via PPI.

## 5. Confounds and their controls

| Confound | Control |
|---|---|
| Rater knows the thesis and may recognise semantics-informed builds | Blind pairs, no code, hashed names; outside raters on a subset to estimate Phil-specific bias; pre-registered checklist written before builds |
| More context helps regardless of content | Length-matched control arm (Q3) |
| Agent nondeterminism | ≥3 seeds; task as random effect; cluster bootstrap |
| Model drift / vendor-side changes | Pin model IDs; interleave conditions in the same batch; record dates |
| Judge shares a vendor with builder | Different-vendor judge, or two judges with agreement reported |
| Position bias in judge | Both orderings; inconsistent → tie |
| Teaching to the test | Hold-out checklist items; semantics doc authored from spec, checklist from spec, never from each other |
| Task leakage (DS examples resembling the task) | Audit DS docs for task-shaped examples; exclude or note |
| Cherry-picked visuals | Pre-registered exemplar rule: show the pair at the median preference margin plus the best and worst for each arm |
| Outcome switching | Pre-state expected dimension per rung; report all four dimensions every time |
| Rater fatigue / drift | Short sessions, repeats, decoys; monitor test–retest per session |

## 6. From results to recommendations

Pre-register the ladder's evidence labels so they are not assigned after the fact:

- **Confirmed:** pre-registered; human-rated effect with 95% CI excluding 0 on the
  predicted dimension; replicated on a second product (and ideally a second DS or
  model); model judge concordant; no regression on the other dimensions.
- **Supported:** pre-registered; one product; human-rated CI excludes 0; or two products
  with model-judge + PPI only.
- **Suggested:** exploratory, model-judged, or post-hoc.
- **Not supported:** pre-registered, adequately powered, CI includes 0 or crosses in the
  wrong direction. Published with equal prominence.

Each rung's page: the claim, the label, the effect size with CI per dimension,
pairs rated, the exemplar pairs chosen by rule, token cost of the package, and the
pre-registration link and any deviations. Keep a running decisions log.

## 7. What I would deliberately NOT do

- Not start with a bespoke rating UI or a general framework; spreadsheet + folder of
  screenshot pairs is enough until Q0 says what the form needs to be.
- Not use absolute Likert scores as the headline. They drift across sessions and
  across a single rater's mood; pairwise within task is robust and cheap.
- Not have Phil rate everything. His time goes to calibration sets and headline pairs;
  the judge + PPI covers the rest.
- Not accept a single-rater, single-product result as "confirmed", however clean.
- Not test authoring (format, length) before efficacy is shown for that rung.
- Not test many rungs in one batch; a 2×2 is the ceiling for one round.
- Not revise the condition docs mid-study. Freeze, run, then iterate in the next round.
- Not use the builder's own model family as sole judge.
- Not treat "DS component usage %" as quality without validating it once against a
  human judgement — a build can use the DS perfectly and still be the wrong UI.
- Not power for small effects. A practice worth recommending should win ≥65% of
  blind pairs; chasing 55% is where the rating hours go to die.

## 8. Effort estimate

| Phase | Calendar | Compute | Phil's rating |
|---|---|---|---|
| Infra: harness, two product specs, two DS pins, 20–24 tasks, checklists, screenshot pipeline, blind-pair export | 3–4 weeks part-time | ~$50 pilot | 0 |
| Q0 measurement validation | 1–2 weeks | ~$50 | ~3 h (incl. retest) + outside raters 2×1 h |
| Q1 (DS doc vs none), one product | 1 week | ~$60 | ~1 h |
| Q2 (semantics vs DS-only), two products | 2–3 weeks | ~$150 | ~3 h |
| Q3 (length-matched control), two products | 2 weeks | ~$150 | ~2 h |
| Q4 (2×2 critique × semantics), two products | 3 weeks | ~$250 | ~3 h |
| Q5 (gates + retry) | 1 week | ~$80 | ~0.5 h |
| Authoring studies for 1–2 surviving rungs | 4–6 weeks | ~$300 | ~4 h |
| **Total** | **~5–6 months part-time** | **~$1,100** | **~17 h** |

## 9. Prior art used

- WebDevJudge (arXiv 2510.18560): LLM judges of paired web builds fall short of
  expert agreement; rubric-guided humans agree >80%. Supports Q0 and judge-as-screen.
- DesignPref (arXiv 2511.20513): 12k pairwise UI comparisons from 20 designers;
  designers disagree substantially — human ground truth is noisy, hence outside raters
  and test–retest. https://arxiv.org/pdf/2511.20513v1
- MLLM as a UI Judge (arXiv 2510.08783): judge–human agreement is good only when the
  human margin is large. Supports using the judge for screening and PPI, not alone.
  https://arxiv.org/abs/2510.08783v1
- Interaction-as-a-Judge (arXiv 2610.17895): both-orderings protocol against position
  bias. https://arxiv.org/pdf/2610.17895
- UICrit (Duan et al., UIST 2024, arXiv 2407.08850) and PerceptUI (arXiv 2606.05697):
  human critiques still beat LLM critiques (0.75 vs 0.48). Critique-loop rungs should
  be treated as an open question, not an assumed win. https://arxiv.org/abs/2407.08850
- 21st.dev Design System Bench (https://21st.dev/benchmarks/design-system): vendor
  benchmark on whether agents reuse a repo's DS components (61% same component across
  ~280 runs). Shows deterministic DS-conformance measures are feasible; self-reported.
- VISTA (arXiv 2605.26144) and DesignBench (arXiv 2506.06251): end-to-end web-app
  benchmarks with prompt-information conditions; template for crossing information
  conditions with tasks. https://arxiv.org/html/2605.26144v2
- Chatbot-Arena-style Bradley-Terry aggregation of pairwise votes (summarised in arXiv
  2508.20410). https://arxiv.org/pdf/2508.20410
- Prediction-powered inference: Angelopoulos, Bates, Fannjiang, Jordan, Zrnic,
  *Science* 2023 — combine few gold labels with many model labels for valid CIs.
