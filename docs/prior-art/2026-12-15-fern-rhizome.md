# Fern's Rhizome: a design review agent in production (2026-12-15)

[Rhizome: The Agentic Design System](https://buildwithfern.com/post/rhizome-design-system), Kapil Gowru and Mathieu Legault (Fern, part of Postman), 2026-12-15. Read in full (rendered page), 2026-12-16. System: design.buildwithfern.com.

**What they built**
- Two designers, no PMs; almost all UI written by Claude Code or Devin. Aug 1–Oct 21: 182 UI PRs; of the 94 written by others, designers reviewed 4 ("96% … merged without a designer").
- Rules as Markdown next to the code: a review skill (`SKILL.md`), `DESIGN.md` (rules), `AGENTS.md` (PR checklist), `TOKENS.md`, icon `GUIDELINES.md`. The writing agents read the same files and run the review on their own diff before opening a PR.
- **Deterministic first:** `check:design-system` fingerprints 71 entries (components, icons, fonts, DESIGN.md, token groups) and names design-system pages now out of date; tests fail on contrast < 4.5:1, off-ramp colours, retired tokens.
- **Design Review agent** in CI (claude-code-action, Claude Opus 5.5, read-only, max 40 turns): comments with file/line findings in three groups: *needs changes* (author fixes; no designer), *for a designer* (new component, token, icon, motion, layout; never blocks), *advisory*. The first version made every rule break blocking and pinged both designers; they changed it two days later.
- Devin answers the review ("healing loop"); a Fern Admin page aggregates flags.

**Their numbers (Oct 22–Dec 14)**
- 264 of 274 merged PRs reviewed before merge; 1,207 review comments over 315 PRs; median 4 min 39 s per review.
- 173 fixes, median 22.2 h from flag to fix; 24% of flags fixed (dashboard).
- No measure of whether the UI got better: coverage and throughput only.

**Cited by them, to check:** Atlassian, one task: agents given a single DESIGN.md picked up ~30% of the design context vs ~80% from a skill (cuts against Vercel's AGENTS.md 100% vs skills 79%). Ramp (Ryu; Review Buddy reads code, Testo uses the running product), Expedia (fewer custom layers), Fin (>90% of PRs agent-written).

**Bearing on this experiment**
- Same lesson as our pilot's reviewer finding (the reviewer enforces whatever BLOCKING is defined as): they moved from "every break blocks" to three tiers in two days. Our skill's fix: BLOCKING must name a job from the brief.
- Their motivating failure, an onboarding change whose screen order no longer matched the new logic, is a **product-model** failure. Their rules (tokens, icons, motion, components) can't catch it; that's the layer product-design-context adds and H3 tests.
- Their review measures rule compliance and coverage; whether it makes UI better is what our C3/C4 arms (and the exploratory C4 vs C2) measure.
- "The agent has never seen the dashboard run" (next step: its own VM). Our C3/C4 reviewer sees screenshots; CAT's finding (browser-grounded review) points the same way.
