# Calibration: Sam Rose's published result, re-run on our isolation

**Question:** does running agents our way (a container with only the workspace mounted, an empty HOME, the subscription token, Claude Code 2.1.333) change the results Sam's harness produces? If our harness distorted results, his headline wouldn't reproduce.

**Setup (nothing of Sam's changes except where the agent runs):**
- Sam's repo at **54b0418**, the harness commit behind his published matrix (`evals/results/2026-12-01-matrix.md`, committed in f513c2a), MIT since 2026-12-12. Checked out at `<workdir>/vendor/dsh-54b0418`, dependencies from his lockfile, pnpm 12.18.0.
- One local change: `evals/config.ts` points the agent command at `harness/calibration/claude-in-container` (`sam-config.patch`). His workspace setup, prompts, allowed tools (`Bash(pnpm *)`, `acceptEdits`), flags, edit hook and scoring are untouched.
- The wrapper runs the identical `claude` command inside `dme-agent:2.1.333`, mounting the workspace and his repo (read-only) at their own paths, plus a fresh empty HOME per call.
- Known and kept for fidelity: his workspaces are named `/tmp/ds-<variant>-…`, so the agent can see "none" or "full" in its cwd, as it could under his own runs.

**Command** (from his checkout, with the pnpm shim on PATH; concurrency 2 is the shared VM's limit, against his default of 4):
```
PATH=<workdir>/bin:$PATH pnpm evals:matrix --models claude-haiku-5-5 --variants none,full --runs 5 --concurrency 2
```
That's 8 tasks × 2 variants × 5 runs = 80 builds. Results go to his `evals/results/`; copy them to `runs/calibration-sam/`.

**His published Haiku numbers** (pass = ds check + every intent): none **26/40**, full **36/40**. Also: ds check 32/40 → 40/40; intent 31/40 → 36/40.

**Pre-registered reading (written before any run):**
- **Reproduced** if, for each variant, our pass count is within the 95% interval of a two-proportion comparison with his (two-sided p > 0.05; at n = 40 that is about ±8 passes near 65% and ±5 near 90%, checked), **and** full beats none, as in his result.
- If it isn't reproduced, the difference is a finding to explain before the pilot (CLI version, isolation, model drift since 2026-12-01). It is not a reason to tune anything to match.
