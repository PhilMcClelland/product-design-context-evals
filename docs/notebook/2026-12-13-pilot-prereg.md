# 2026-12-13: Pilot, pre-registered

Written **before any pilot build exists**. Phil approved running overnight ("proceed and monitor through to completion").

## What runs
- **Batch `2026-12-13-pilot`, plan `pilot`:** 80 builds (C0 × 5, plus Primer React, Primer tokens + HTML and shadcn × C1, C2, C2-flat, C3, C4 × 5). Haiku, Claude Code 2.1.333 in `dme-agent:2.1.333`.
- **Order:** one full round of all 16 cells per repetition, so if the batch is cut short, every arm has the same number of builds.
- **One build at a time** (shared VM). Interrupted batches resume and skip finished builds.
- **Scoring:** test protocol **v1.1** (frozen after the rc5 gate; tag `inventory-tests-v1.1`). Scores record their protocol version.
- **Exclusions:** only by pre-registered rules, never for being inconvenient:
  - an infrastructure failure, which may be re-run (rule 8)
  - an integrity mismatch
  - a token found in the artefacts
  - an outside-workspace audit hit that actually *executed* (attempts are reported, not excluded)

## What the pilot is for (README; score-sheet §E)
Exploratory. It checks the harness, the metrics and the judge, and estimates effect sizes. **No confirmatory verdict on any hypothesis comes from the pilot.** H3 and H3b are decided only by Phil's blind pairs in the full grid.

## Reported per arm, before any judging
- B-rule pass rate **and handle rate**: per rule, per condition, per system.
- S-rule uptake: C2/C2-flat/C4 minus C1, and C4 minus C3.
- Equivalent cost (per invocation), turns and wall time.
- The number of verification passes (C3/C4), and BLOCKING counts per pass.
- Axe violations by impact.

## What I expect (written before any data, so it can be checked)
- **H1 (correctness):** B-rule pass rates high everywhere: the shakedown builds all passed B1–B7 under rc4, at n = 1 per cell. Mean pass rate ≥ 0.85 in every arm. Too little headroom to separate arms on correctness at n = 5. The interesting correctness signal will be in the handle rates and in B4, the typo confirmation.
- **S-rule uptake:** S3 (suggested quantity) and S4 (lead-time order) passing mostly in C2/C2-flat/C4 and rarely in C0/C1/C3. I expect S3's uptake delta to be large (≥ 0.6).
- **Cost:** C0/C1/C2 at about $0.02–0.05 per build; C3 at about $0.06–0.10; C4 at about $0.15–0.25 (from the shakedown, per-invocation costing). Total pilot about $5–8 equivalent.
- **Design quality** (H2–H5) can't be read until the judge rubric is frozen and the judge has run. That comes after the pilot builds. Phil's blind pairs come later still.

## Order of work tonight
1. rc5 re-score and validation, then a gate crit, then the **freeze at v1.1**.
2. The **calibration** against Sam Rose's published numbers (`harness/calibration/README.md`).
3. The **pilot**.

If the gate crit fails, or anything looks broken (a leak, a lost run, implausible results), work **stops** and the problem is written up here instead.
