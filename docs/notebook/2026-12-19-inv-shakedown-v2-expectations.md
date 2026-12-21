# 2026-12-19: inv-shakedown-v2, expectations before any result

Written before the first build of `2026-12-19-inv-shakedown-v2` (plan `inv-shakedown-v2`, 29 builds). Protocol development, not evidence.

## What runs
- Pipeline v2 as registered 2026-12-18: the reworded build line, the API-coverage gate (one resume), the staged pipeline, agent image `dme-agent:2.1.333-git`.
- Scored on invoicing tests v1.2, frozen 2026-12-19 (tag `invoicing-tests-v1.2`; validated 43/43 at `--jobs 4`).
- Four builds at once (`--jobs 4`, 6 GB memory floor). The batch runs four at a time and validation ran at the same setting, so builds are scored under the load the tests were validated with.

## Acceptance (registered, docs/prereg.md)
At least 90% of the 29 builds, counted across all arms together, complete every brief-level job (B1-B6 pass, or a by-eye verdict that the step works); typecheck, lint and build stay at 100%; nothing that passed before regresses. The cross-arm gap is reported, never optimised.

## What I expect, and what each outcome would tell us
- The protocol-development batch's 62 brief-level misses split, by the 2026-12-18 diagnosis, into: 25 "this page" scope, 16 no per-client owed figure, 11 test misses on B3 and 4 send-after-save misses (both since fixed in the tests: v1.2 re-scores 9 and 4 of them as passes), and small causes.
- The reworded line should remove most of the scope misses, and the gate the never-called-API ones. My guess: 85-95% complete. Below 90% most likely means the per-client owed figure is still missing.
- If the misses concentrate in one arm, that's reported, not fixed. If they're on a job the brief names, that's a base-pipeline problem, and the next change is registered before another shakedown. If only the withheld semantics could have prevented them, that's a valid result, but it still counts against acceptance, which is arm-blind by design.
- Cost and time: about the same per build as the 12-17 batch (median 9.4 min wall, 4.4 min agent), plus at most one gate resume. Wall time for the batch: about 1.5-2 h at four at a time, if rate limits allow.
