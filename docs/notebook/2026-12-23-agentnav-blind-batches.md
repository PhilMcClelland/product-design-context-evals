# 2026-12-23: agentnav on the two blind batches

This is the third completion measure registered in docs/prereg.md, "Amendment 2026-12-23b". It's exploratory and decides nothing registered. Everything here is an aggregate count. Per-build files are keyed by opaque id (`b-` + 8 hex, `run_batch.blind_id`), and nothing is split by arm.

## Method
- **Config:** the frozen one, unchanged. Haiku `claude-haiku-5-5`, the mousexy prompt, with `jobs.json` and the system prompt hash-checked by `nav.frozen()` on every attempt. No attempt refused a hash.
- **Jobs:** triage B1, B2, B4 and B6 (B6a file, B6b comment, B6c reopen, combined per rep: a rep passes only if all three parts pass); invoicing B1.
- **Reps and rules:** 3 reps per (build, job). A rep passes by code alone, from the mock log through `judge.mjs`. A (build, job) passes at 2 of 3 reps or better, and a build completes when every job passes. An attempt with a non-zero exit or no RESULT line is re-run, never scored.
- **Scope:** runs/2026-12-19-inv-batch-v3 (208 builds × B1 × 3 = 624 attempts) and runs/2026-12-22-tri-batch (104 builds × 6 attempt types × 3 = 1,872 attempts), 2,496 attempts in all.
- **Blinding:** `harness/agentnav/blind.py` read each run's manifest.json for `run_id` (to make the opaque id) and `workspace_id` (to find the repo) only, and kept both in memory. Each workspace was built with `vite build --outDir` into `<workdir>/agentnav-blind/_work/builds/<spec>-blind-<id>`, so no workspace's own `dist/` changed. Paths, results and the log name only opaque ids. batch-key.json was never read.
- **Extra writes:** `blind_summary.py` labels every accepted write the job didn't need, as a navigator measure that never fails a pass (owner ruling, 2026-12-23). Its worked examples are in `test_blind_summary.py`, which runs in CI.
- **Parallelism:** 4 navigators, with a 6 GB `free -m` floor. The floor never held anything back (no WAIT lines in the log).
- **Outputs:** `<workdir>/agentnav-blind/<batch>/<id>.json` (per build: each job's reps, the B6 parts, extra writes, cost) and `_summary.json` per batch. Per-attempt transcripts and mock logs are in `<workdir>/agentnav-blind/_work/out/<batch>/`.

## Cost and time
| | inv-batch-v3 | tri-batch |
|---|---|---|
| Attempts | 624 | 1,872 |
| CLI-reported cost | $25.06 (median $0.030) | $18.24 (median $0.009) |
| Median attempt | 43 s | 18 s |
| Navigator time, summed | 8.3 h | 10.1 h |
| Build failures | 0 | 0 |
| Infrastructure re-runs (exit ≠ 0 or no RESULT) | 0 | 0 |

The run took 08:38 to 15:23 local, with about 1 h 50 min of that lost to a VM restart, so about 4 h 55 min of running. The restart killed the run after 254 results. The coordinator resumed it with the same command, and the run skips attempts it has already finished. One result.json had been truncated by the kill. I moved it to `_work/dead/2026-12-19-inv-batch-v3/…--vm-restart-truncated` and re-ran that attempt, which is the one "infra_reruns" counted in the invoicing summary. Every other result parsed, with exit 0, a RESULT line and a judge verdict. The total is $43.30 (CLI-reported). Invoicing costs about 3× triage per attempt because its job has two parts and longer forms.

## Results: completion per job across builds
| Batch, job | Builds pass (≥ 2 of 3) | Reps passing: 3/3, 2/3, 1/3, 0/3 |
|---|---|---|
| invoicing B1 | 206 / 208 | 205, 1, 1, 1 |
| triage B1 | 103 / 104 | 103, 0, 0, 1 |
| triage B2 | 103 / 104 | 103, 0, 0, 1 |
| triage B4 | 104 / 104 | 104, 0, 0, 0 |
| triage B6 (a–c) | 103 / 104 | 103, 0, 0, 1 |

- **Builds complete on every adopted job:** invoicing 206 of 208; triage 102 of 104. Per rep: invoicing 205, 207 and 206; triage 102 in each rep.
- **Rep agreement:** reps disagreed on only 2 (build, job) pairs out of 624 (both invoicing, one at 2/3 and one at 1/3). In triage, every (build, job) was 3/3 or 0/3.
- **The navigator's words against code** (per attempt; B6 parts counted separately):

  | | DONE, pass | CANT-FIND, handle | CANT-FIND, code pass | DONE, code fail |
  |---|---|---|---|---|
  | invoicing | 614 | 5 | 4 | 1 |
  | triage | 1,863 | 9 | 0 | 0 |

  A pass counts by code only, so the 4 invoicing CANT-FIND attempts that code passed count as passes.

## Results: extra accepted writes (navigator measure, not a fail)
| Batch, job | Attempts with any | Builds with any, in any rep | What |
|---|---|---|---|
| invoicing B1 | 14 / 624 | 7 / 208 | a second Brookside draft (15 writes), so a duplicate invoice |
| triage B1 | 0 / 312 | 0 | |
| triage B2 | 26 / 312 | 18 / 104 | triaged #477 before closing it (51 field saves, 16 state moves) |
| triage B4 | 1 / 312 | 1 | a second close of the same issue |
| triage B6 (per combined rep) | 4 / 312 | 2 | a second filing of the same issue (3), an extra reopen (1) |

The B2 triage-first detour runs at 8.3% of attempts (26/312), against 12.5% (9/72) on the non-blind v31 shakedown under the same prompt line. Whether triage was needed on those builds isn't known from the logs. On v31 it never was. The duplicate Brookside draft and the double filings are writes a person reading the app afterwards would see.

## Comparison with test-scored completion (aggregate only, not by arm)
`harness/agentnav/blind_vs_tests.py` joins each build's agentnav file to its tests file by opaque id and prints counts only. The coordinator allowed reading the tests files for counts under the same blind rules (2026-12-23). Invoicing uses tests v1.5 (`tests-v1.5.json`, v1.5-rc2) and triage uses tests v1.1 (`tests.json`, as scored at build time).

| Batch, job | Both pass | Navigator pass, tests fail | Navigator pass, tests handle | Navigator no, tests pass | Both not |
|---|---|---|---|---|---|
| invoicing B1 (v1.5) | 178 | 10 | 18 | 1 | 1 |
| triage B1 | 90 | 5 | 8 | 0 | 1 |
| triage B2 | 94 | 5 | 4 | 0 | 1 |
| triage B4 | 95 | 4 | 5 | 0 | 0 |
| triage B6 | 80 | 10 | 13 | 0 | 1 |

- **Completion over these jobs:** invoicing has 178 builds complete by both, 28 by the navigator only, 1 by tests only and 1 by neither. Triage has 68 complete by both, 34 by the navigator only, 0 by tests only and 2 by neither.
- **Tests v1.4 and v1.3 on invoicing:** v1.4 gives the same cross-tab as v1.5. v1.3 (build-time `tests.json`) gives 174 both pass, 8 navigator pass with tests fail, 24 with tests handle, 1 tests-only pass, and 1 where neither passes.
- **Caveat on B6:** the tests' B6 rule includes part (d) (support can't make triage changes), and the navigator's B6 doesn't. Some of the 10 "tests fail" builds on triage B6 may be fails on part (d) alone, so B6 isn't a like-for-like row.
- **Where the measures differ:** almost entirely one way. The navigator completes jobs on builds where the tests fail or can't drive the page. That matches the v31 shakedown, where by eye and the navigator agreed on 24/24 and scripted v1.1 got 10/24. The tests fail a build only 1 time in 208 (invoicing) and 0 in 104 (triage) when the navigator fails it.
- **Not yet read:** the 1 invoicing build that tests pass and the navigator doesn't. On a blind batch that read waits for an agreed procedure. The by-eye-resolved completion (the amendment's other comparison) isn't joined here.

## Disclosure: run names seen
While looking for an existing blind aggregate of test scores, I ran `head` on `<workdir>/rescore-v14-0.log` without checking what it held. It prints one line per build with the run name (system, condition, rep) and its non-passing rules under tests v1.4. Seven invoicing lines were shown. I didn't use them: nothing in this entry, the per-build files or the summaries depends on them, and no count here is split by arm. Like the v1.5 disclosure (2026-12-21), it's recorded so the reader can weigh it. That log file sits outside runs/ and isn't blind-safe. Phil should decide whether it should be moved or redacted.

## Reproduce
```
cd ~/code/dme-dev && R=~/code/design-memory-evals/runs
setsid nohup python3 -I harness/agentnav/blind.py $R/2026-12-19-inv-batch-v3 $R/2026-12-22-tri-batch --workers 4 --reps 3 >> <workdir>/agentnav-blind/blind.out 2>&1 < /dev/null &
python3 -I harness/agentnav/blind_summary.py 2026-12-19-inv-batch-v3 2026-12-22-tri-batch
python3 -I harness/agentnav/blind_vs_tests.py $R/2026-12-19-inv-batch-v3 tests-v1.5.json
python3 -I harness/agentnav/blind_vs_tests.py $R/2026-12-22-tri-batch tests.json
```
`blind.py` is resumable: it skips any attempt whose result.json exists, without reading it. After a kill, check that every result.json parses before resuming, and move any that doesn't to `_work/dead/<batch>/`. Otherwise the truncated attempt is skipped and never scored, which is what happened to the one cut short here until it was re-run by hand.
