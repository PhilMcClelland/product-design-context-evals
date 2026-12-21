# 2026-12-19: inv-shakedown-v3, expectations before any result

Written before the first build of `2026-12-19-inv-shakedown-v3` (plan `inv-shakedown-v3`, the same 29 cells as v2). Protocol development, not evidence.

## What runs
Base pipeline v3 (docs/prereg.md, amendment 2026-12-19): pipeline v2 plus the render gate in every arm (blank pages and covered tabs or nav fail; one resume). Scored on invoicing tests v1.3. Four builds at once, as validated.

## Acceptance (registered)
At least 27 of 29 builds (90%, all arms together) complete every brief-level job, B1-B6 or by eye; typecheck, lint and build at 100%; nothing that passed before regresses. The cross-arm gap is reported, never optimised.

## What I expect
- On v2 by eye, 23 of 29 completed (after the shadcn C2-flat r03 viewer correction). The misses were 3 runtime crashes, 1 covered tab layout, 1 missing per-client owed figure and 1 viewer who could edit a draft.
- The render gate should catch crashes and covered tabs at about v2's rate (4 in 29), and the one resume should fix most of them. The gate can't catch a missing figure or a viewer permission gap. Those stay at about 1-2 in 29 and are random across arms, unless the semantics carry them: the viewer rule is in the brief, and the per-client figure is asked for in the brief's own words.
- My guess: 25-28 of 29. Under 27 most likely means the resume didn't fix a crash, or the viewer and figure misses recur. If the misses are brief-level and the base pipeline could fix them, the next change is registered before another shakedown. If they recur in one arm only, that's reported.
- Time per build up about 2.5 minutes (the gate), plus a resume where it fires. Wall time about 2-2.5 h at four at a time.
