# 2026-12-12: Shakedown batch, pre-registered

**Phil approved** a shakedown before the pilot: one build per cell (C0 once, plus 3 systems × C1, C2, C2-flat, C3, C4) = 16 builds, batch `2026-12-12-shakedown`, scored with test protocol **v1.1-rc**.

**Purpose: protocol development, not evidence.** These builds are **excluded from every hypothesis result** (H1–H7), whatever they show. Why it's needed: the two smoke builds each exposed a test gap that 13 hand-made variants missed, so variants alone can't certify the tests.

**Procedure:**
1. Run the 16 builds one at a time.
2. Inspect **every** handle and every B-rule fail by hand (screenshots, diff, test evidence).
3. Classify each: (a) a real build defect, the test right; (b) a test gap; (c) an infrastructure fault.
4. Fix only (b) and (c), in the tests and the harness. Every (b) fix gets a matching variant in validation.
5. Re-run validation, then the adversarial crit Phil asked for, then freeze v1.1. Only then the pilot.

**What I expect** (written before running): mostly passes; perhaps 1–3 new handle patterns, most likely in shadcn (CLI-added components) and the tokens-only arm (hand-built controls). C3/C4 will cost roughly 10× C0.

Rule: no fix may be chosen because it changes a *score* in a direction we'd like. Every classification is written down with its evidence before any fix is made.

## Start, take two
- **Validation round 8 (v1.1-rc): 14/14**, including `v10-full-stocktake`.
- The first shakedown start failed **all 16 builds instantly**: validation had just written its results into `docs/`, so the repo was "dirty" and every build refused to run. No build directories were created, and the attempt stays in `batch.md`. This is the same class of bug as the `runs/` one. The dirty check now covers only the paths that define a run (`harness`, `specs`, `systems`, `conditions`, `scripts`), so outputs can never block a run again. Restarted.

## Incident: shakedown run directories found moved, and a false "all pass" (2026-12-13)
1. **The first v1.1-rc2 re-score printed "all pass" for all 14 builds**, including S-rules a C1 build can't pass. That was false. `rescore.py` gave `run_tests` a *relative* output path while running it from `harness/`, so nothing was written, and then read "no result file" as an empty, all-passing result. Caught because "all pass on everything" was implausible. *Fixed:* absolute paths, and a missing result is an error with its stderr, never a pass.
2. **The 14 run directories had vanished from `runs/2026-12-12-shakedown/`.** They were found *inside* `inventory__shadcn__C3__haiku__r01.aborted-1/`, with their original timestamps, so they'd been moved, not copied. The aborted directory's timestamp matches my rename of the aborted C3 run, but the commit made after that rename still tracked them at the right paths, so I can't fully reconstruct how it happened. I'm not guessing. **No data was lost:** they were committed, restored from git, and all 14 inner copies were verified byte-identical before being moved to `<workdir>/quarantine/2026-12-13-nested-runs/` (outside the repo, kept).
3. **Mechanical guard (Phil's rule):** `scripts/check_runs.py` fails if any tracked run file is missing on disk, if any commit since the first deleted or moved anything under `runs/`, or if a run is nested inside another run. It runs in CI over the full history and before every batch (`run_batch.py` refuses to start otherwise). Mutation-tested: a deleted `cost.json` and a nested manifest both fail it.

## Shakedown classification so far (v1.1-rc2 → rc4)
Every non-pass on a B-rule was inspected on the live page before any fix (debug replays under `/tmp`, not committed). **All of them were test gaps; none was a build defect.** They also clustered in the **semantics arms**, so the tests were penalising builds for following their docs:
1. **Review-first commit** (Primer React C4, Primer tokens C2): counting ends in "Review count" or "Review N changes", not "Save". The semantics say "one save for the whole count, after the review". *rc3:* the save handle accepts `/review|done|finish|apply/` after `/save/`.
2. **"Keep editing" clicked as a confirm** (shadcn C3): the confirm pattern included `keep`. *rc3:* strong confirms (save, confirm, yes) go first, and going-back words are never clicked unless also a strong confirm ("Save and close").
3. **Button snapshot taken after the press** (B3; also S5): the review's own "Save 17 counts" counted as pre-existing, so attempt (b) skipped it. *rc4:* snapshot before the press. B4 already did this.
4. **Index-based locators** (shadcn C2-flat): clicking a per-line "Confirm" re-rendered the dialog, and the locator meant for "Save counts" then pointed at "Close". *rc4:* candidates are element handles, re-checked just before each click. Attempt (a) also now checks every visible dialog.
5. **A tension inside the frozen semantics**, worth the essay: surfaces says "one save for the whole count, *after the review*" (always review), while the product model says small changes "shouldn't nag" (S5). A build that reviews every save obeys the first and would fail the old S5. The content stays frozen (it's the treatment). S5 now measures what it means: 2 → 8 takes no more steps than a ±1 change on the same build.

**Also:** my debug scripts left `vite preview` servers orphaned twice (crashes, and a `| head` pipe killing node before its cleanup). Killed each time. The harness's own scripts launch vite directly with cleanup, and showed no orphans.

## rc4 results
- **Shakedown re-scored under rc4: all 16 builds pass B1–B7.** The remaining non-passes are S-rules only, all plausible (e.g. S3, suggested quantity, fails exactly in the C0/C1/C3 builds, which have no semantics). That pattern is **not evidence**: these builds are excluded from results by pre-registration, at n = 1 per cell.
- **Validation round 9 (rc4): 16/16** variants match their pre-registered expectations, with all six screenshot states reached on every valid design.
- Next: an independent crit of the shakedown fixes and the protocol, then the freeze at v1.1.

## Frozen: test protocol v1.1 (2026-12-13)
- rc6 re-score: identical to rc5 on all 16 shakedown builds (all pass B1–B7). Validation round 11: 16/16. Micro-tests: 19/19.
- **Gate condition checked:** no shakedown B4 pass used attempt (d) (paths: dialog or alertdialog buttons 11, a new button 4, a row checkbox 1). The pilot report will list every B4 pass by path, and any (d) pass gets audited by hand.
- **The shakedown's tally:** 16 builds, about $1.2 equivalent, and **every B-rule non-pass turned out to be a test gap** (7 distinct patterns), never a build defect, clustered in the semantics arms. Without the shakedown, the pilot would have systematically under-scored the arms that follow their docs.
- Tagged `inventory-tests-v1.1`. Next: the calibration, then the pilot.
