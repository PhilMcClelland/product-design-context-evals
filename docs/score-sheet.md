# Score sheet: DRAFT v0.1 (2026-12-12)

**Status: applied as written since the pilot's first build (2026-12-13); never formally tagged.** The intended v1.0 tag was not made; this was found and recorded on 2026-12-16 (notebook, same date). Every change after the first build is in `docs/notebook/`, and every score records the test protocol version that produced it.

The deterministic dimensions follow Meta Astryx's vibe tests (MIT): correctness, accessibility, code quality, efficiency and maintainability. That way our numbers sit beside their public ledger. Astryx's sixth dimension, design, is unfinished; our design-quality axis is our version of it.

## Rules every score follows (Astryx's checker protocol, adopted)
1. **Fair evaluators.** The same logic applies to every arm. A check may need different counting for different systems, but it must measure the same thing in each. Scorers are blind to which arm produced a build.
2. **Only the system under test varies.** The same brief, the same output format, and equivalent instructions in every arm.
3. **Never leak the answer.** Intent rules, hidden tests and judge rubrics stay outside the workspace.
4. **Representative environment.** C1's "system docs" are **the system's own published agent artifacts** (README in node_modules, llms.txt, its official MCP or skill), not documentation we wrote. The only hand-written context is the treatment itself: the semantics in C2 and C4.
5. **Context-free builders.** One fresh, isolated agent per build. The isolation probe passes before every batch.
6. **Our addition: circularity.** A check an arm can see while building is reported, but never used as a headline score for comparing arms.
7. **Our addition: blind pairs within one system.** Human ratings compare conditions *within* a system, never across systems, because Phil recognises systems on sight.

8. **Rule from Astryx `setup-test/PLAN.md`: failures are never retried away.** A real agent failure is a valid failing run. Only an infrastructure failure may be rerun: a crash before the agent starts, or a rate-limit abort, as classified in the run manifest. The failed attempt stays recorded. Missing or blocked cells don't shrink the denominator.
9. **Rule from the same plan: the scorer measures, never patches.** The runner records a digest of the agent's diff. Scoring builds a *copy* of the workspace, never the original, and a digest mismatch fails the run.
10. **Rule from the same plan: no composite score.** Each dimension is reported on its own, with deltas between conditions. The headline list below names dimensions; it doesn't combine them.
11. **Rule from the same plan: safe to publish.** Private paths and hosts are redacted from published artefacts.
12. **Hidden tests locate elements by role and accessible name** (Playwright `getByRole`), not by test IDs or component names. That keeps them the same for every system, and means a test can't find a control that has no accessible name. Accessibility is therefore partly built into correctness, and the score sheet reports that overlap rather than hiding it.

## A. Correctness (deterministic)
| Measure | How | Source |
|---|---|---|
| Builds | `tsc` exit status; the target file and route exist | Sam Rose |
| Intent rules | **The spec's B-rules** (`specs/<spec>/hidden/acceptance.md`): user outcomes derived from the brief alone, checked in the DOM by hidden tests. There are no separate JSX intent rules; Sam Rose's JSX checks named components, which isn't target-neutral | Sam Rose, made target-neutral |
| Hidden functional tests | A Playwright script per spec covering the brief's acceptance criteria (filter, bulk edit, validation, …). Builders never see it | Ours |
| System adherence | Hallucinated imports or props; invented components | Astryx v1 escape hatches; **reported, not a headline**, because it favours whichever system defines "right" |

## B. Accessibility (deterministic)
- axe violations by severity on every captured route and state
- keyboard reachability of the spec's primary actions (Playwright)

## C. Code quality, efficiency, maintainability (deterministic)
Adapted from Astryx's `universal-eval.ts` (MIT, with attribution). It is regex static analysis on the generated code, with per-target branches for counting "semantic" vs "magic" values. **We'll need new branches for each of our systems**: Primer CSS variables, MUI `sx` and theme, Mantine props, Carbon tokens, Atlassian tokens. Each branch is reviewed for equivalence, as their invariant 1 requires. Its static accessibility checks (click handlers on non-interactive elements, icon buttons without labels, inputs without labels) are reported **next to** axe on the rendered DOM, which is our headline accessibility measure. Measures:
- raw values vs tokens: colours, spacing and type sizes, with Astryx's documented treatment of Tailwind scale values
- wrapper divs and redundant CSS
- styling surface (Astryx's "styling ratio")
- lines of code per intent satisfied

## D. Design quality (judged): the axis we add
Applied to **screenshots only**, by a judge that **sees no design docs** (not the product model, the surfaces or the system docs) **and no code**. The diff would reveal the arm: C2 builds import `src/canonical/`, comments paraphrase the docs, and reviewer passes leave traces. The harness captures a fixed set of screenshots per spec (routes, states and roles, listed in the spec's `hidden/acceptance.md`), the same for every arm. Rubric adapted from design-memory's `reviewer-prompt.md`, items 4–6:
- **Grammar:** each group's relationship (comparative, sequential, nested, linked, changing, independent) and whether its structure matches. Space before line before container. No card inside a card.
- **Phase fit:** whether density, controls and commitment fit the phase of work the spec names.
- **Domain fidelity:** how much of what the brief's data supports is actually shown (states, comparisons, totals).
- **Sameness and AI tells:** the design-memory sameness list, judged by eye from screenshots. `ai_tells.py` is reported separately and is not a headline score, because the C3 and C4 arms see it.
- Each item is scored 0–3 with evidence (quoted element or screenshot region), plus an overall 1–7.

**Judges.** Claude judges every build. Gemini judges a subset: Phil's rated pairs plus a stratified sample per cell. The judge's model is pinned and recorded.

**Self-check of the judge's noise.** Re-judge 10% of builds; report test–retest agreement.

## E. Human ground truth

**Pre-registered decision rule for H3 and H3b.**
- **Pilot (about 30 pairs): exploratory, no verdict.** It calibrates the judges and estimates effect sizes.
- **Full grid (150 pairs): confirmatory.** *Amended 2026-12-16 before the invoicing batch: H3 = 103 C2-vs-C1 pairs (invoicing 51 + issue triage 52), H3b = 51 C2-vs-C2-flat pairs (invoicing); see docs/prereg.md.*
  - **100 pairs C2 vs C1 decide H3.**
  - 50 pairs C2 vs C2-flat decide H3b.
  - Pairs are balanced across specs and systems, always within one system and one spec, drawn at random from completed builds before anyone looks at them.
- **The test:** one-sided exact binomial on Phil's preferences, ties dropped, α = 0.05.
  - **H3, 100 pairs:** C2 must be preferred in **at least 59 of 100** (P ≈ 0.044; 58 gives ≈ 0.067).
  - **H3b, 50 pairs:** at least **32 of 50** (P ≈ 0.0325; 31 gives ≈ 0.0595).
  - With ties, the threshold is recomputed for the remaining n.
- **Independence:** each build appears in at most one pair. *Amended 2026-12-16 for invoicing on (before its batch): at most once within a contrast; see docs/prereg.md.*
- **No survivor bias:** pairs are drawn from *all* builds in the two cells, not only the ones that rendered. A build with no screenshot is shown as a plain "did not render" frame, so the rater will prefer the other build. That's honest: a page that doesn't render is worse for Dana.
- **Power (pre-stated, so a null can be read honestly):** with 50 pairs at threshold 32, power is 0.34 if the true preference is 60/40, 0.62 at 65/35 and 0.86 at 70/30. **The minimum effect reliably detected (80% power) is about 70/30.** A null means "no effect as large as 70/30", not "no effect". (100 pairs at threshold 59: 0.62, 0.91, 0.99.) **Phil chose 100 pairs for H3 (2026-12-12)**, so H3's minimum reliably detectable effect is about 65/35. H3b stays at 50 pairs: secondary, reliably detecting about 70/30.
- **Always reported:** the preference rate with a 95% CI, whatever the verdict.
- **Known weakness:** Phil wrote the semantics and may recognise their prescriptions in a screenshot (e.g. before → after in the review, lead-time ordering). Blinding hides the condition, not the design, so this can't be fully removed. It is stated in the write-up.
- About 100 blind pairs: same spec, same system, two conditions, left/right order randomised.
- Phil picks which is better for the brief's user, with optional reasons.
- These calibrate the judges (agreement rate) and settle H3 directly.

## F. Spread (H6)
- Per cell: the variance of each headline score across n runs.
- Visual spread: mean pairwise perceptual distance between screenshots of the same route and state across runs (method to choose: SSIM or a perceptual embedding; decide before freezing).

## G. Cost (data, not spend)
Per build and per review pass: input, output and cache tokens; `total_cost_usd`, labelled **equivalent API cost**; turns; wall time; rate-limit pauses. Provenance labels follow Astryx's measured/derived/estimated split.

## Headline scores (pre-declared, so we can't choose them afterwards)
1. **Correctness:** the B-rule pass rate (the B-rules *are* the hidden tests), also reported per rule (H1). A **handle** outcome (the test couldn't find what it needed) counts as not passing in the rate, and is reported separately so brittle tests stay visible.
2. **Design quality:** blind human pair preferences (Phil's picks confirmatory; additional raters reported beside them) (H2–H5). *Amended 2026-12-16, before the invoicing batch:* the model judge's score is secondary, reported only where it agrees with the human raters at κ ≥ 0.4 on the same pairs; the pilot judge agreed with itself at κ 0.60 and with Phil at κ 0.08, so self-agreement doesn't show validity.
3. **Spread** of both (H6).
4. **Equivalent cost per build** (H7).

Everything else is reported, but secondary.

## Open before freezing
- Read `universal-eval.ts`: which of its checks to adopt as-is and which to adapt.
- The visual-spread method.
- Whether design-quality judging uses reference images (as Astryx plans) or rubric-only. Leaning rubric-only, because there's no single right design for a brief.
- Exact intent rules and hidden tests per spec. These are written with the specs.
