# 2026-12-23: agentnav on the two blind batches (in progress)

Registered in docs/prereg.md "Amendment 2026-12-23b". Exploratory third completion measure; decides nothing registered.

## Status: running
Started 2026-12-23 08:38 (local), 2,496 attempts. The VM restarted overnight and killed the run after 254 results; the coordinator resumed it with the same command. One result.json had been truncated by the kill: it was moved to `_work/dead/2026-12-19-inv-batch-v3/...--vm-restart-truncated` so the attempt re-runs, and no other result was unparseable or had a non-zero exit, missing RESULT or judge error.

## Handoff: how to check on it and finish
```
P=$(cat <workdir>/agentnav-blind/blind.pid); kill -0 $P && echo running
ls <workdir>/agentnav-blind/_work/out/*/*/result.json | wc -l        # of 2496
tr -d '\000' < <workdir>/agentnav-blind/run.log | tail                # DONE at the end when finished
# if it died (VM restart): resume, it skips finished attempts
cd ~/code/dme-dev && R=~/code/design-memory-evals/runs && setsid nohup python3 -I harness/agentnav/blind.py $R/2026-12-19-inv-batch-v3 $R/2026-12-22-tri-batch --workers 4 --reps 3 >> <workdir>/agentnav-blind/blind.out 2>&1 < /dev/null &
#   (setsid forks: the real PID is the python3 process, find it with ps, not $!)
#   before resuming, check every result.json parses; move unparseable ones to _work/dead/<batch>/
# when finished:
python3 -I harness/agentnav/blind_summary.py 2026-12-19-inv-batch-v3 2026-12-22-tri-batch
python3 -I harness/agentnav/blind_vs_tests.py ~/code/design-memory-evals/runs/2026-12-19-inv-batch-v3 tests-v1.5.json
python3 -I harness/agentnav/blind_vs_tests.py ~/code/design-memory-evals/runs/2026-12-22-tri-batch tests.json
```
