# 2026-12-12: Astryx vibe tests, and the score-sheet draft

Looking for Astryx's "six dimensions" (from Kaelig's dataset) turned up its whole harness, which is MIT-licensed: `meta/astryx/internal/vibe-tests`. It is the closest prior work to this project, closer than Sam Rose's:
- Four targets that vary only the system, **including raw HTML**: Phil's idea from earlier today, already in their design. Raw HTML scored lowest on a good night (82 against 95–98).
- Target-neutral deterministic scoring on five dimensions, plus a **design** dimension that is still "work in progress", scored from screenshots against reference images.
- A written checker protocol (fair evaluators, only the system varies, never leak the answer, representative environment, context-free agents).

What changed in our plan as a result:
1. **The score sheet draft (v0.1) uses Astryx's five deterministic dimensions**, so our numbers can sit beside their ledger. Our design-quality axis is the missing sixth.
2. **C1 now means the system's own published agent artifacts**, not documentation we write. Astryx invariant 4: "Test the actual delivery mechanism… not hand-written skill docs". This also removes a confound: the only hand-written context left is the semantics treatment itself.
3. **We can adapt their scorer** (`universal-eval.ts`) with attribution, because it's MIT. That means less to build if Sam's license doesn't come through.
4. **Headline scores are declared now**: correctness, design quality, spread, cost. So we can't pick favourable ones afterwards.

Still to read: `universal-eval.ts`, the wiki rubrics, and `setup-test/PLAN.md`, which has a decision rule worth copying.
