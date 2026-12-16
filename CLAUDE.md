# design-memory-evals

A controlled eval of agent-built UI. Read README.md (the pre-registration) and docs/outputs.md first.

**Picking up the work? Read `docs/HANDOFF.md` first** (state of play, next steps with commands, Phil's standing instructions). Update it at the end of every session.

## Rules that protect the result
- **Never delete or overwrite a run.** Mark it excluded in `manifest.json` and list it in `results/exclusions.md` with the reason.
- **Write a notebook entry** (`docs/notebook/YYYY-MM-DD-<slug>.md`) for every decision, change of plan, surprise, harness bug or batch. Write down what you expect *before* looking at results. Add settled decisions to `docs/decisions.md`.
- **Don't change the README's hypotheses or the frozen score sheet in place** after the first build. Log the change in the notebook with its reason; git keeps the original.
- **Keep each build isolated**: an empty HOME/config, with only that condition's files in the workspace. A skill or CLAUDE.md from this machine leaking into a run invalidates the run.
- **Builders never see hidden checks or judge rubrics.** Keep them outside the workspace.
- `results/` is regenerated from `runs/` by script, never edited by hand.

## Machine limits (shared 20 GB WSL VM)
- At most 2 builds or browsers at a time locally. Large batches go to CI.
- Close browsers and stop any dev servers you started before finishing.
- Check `free -m` before a batch.
