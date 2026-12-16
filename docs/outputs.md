# Outputs: what we keep, and where

The point of this project is a write-up: an essay, a revised design-memory skill and visual results. So **every run is kept**, including failures, aborted runs and runs from harness bugs. A failed or excluded run is marked, never deleted. Exclusions are listed in `results/exclusions.md` with the reason, so the choice can be audited.

## Per run: `runs/<batch>/<run-id>/`

`run-id` = `<spec>__<system>__<condition>__<model>__r<NN>`. A batch is one launch of the runner: `YYYY-MM-DD-<slug>`.

| File | What |
|---|---|
| `manifest.json` | Run ID, spec, system, condition, model, harness git SHA, design-memory skill SHA, agent image, workspace id (not its host path), start and end times, exit status, failure class (infra or agent), integrity check, outside-workspace audit, excluded flag and reason |
| `prompt.md` | The exact prompt the agent got |
| `context/` | A copy of the exact context files the condition placed in the workspace |
| `transcript.jsonl` | The full agent stream (`--output-format stream-json`) |
| `cost.json` | Tokens (input, output, cache), dollars, turns, wall time, for the build and for each review pass |
| `diff.patch` | The workspace diff against the scaffold |
| `screens/` | The six judged states (`hidden/acceptance.md`) as full-page PNG at 1× from a 1280×800 viewport, plus `screens.json` (reached or not, native dialog messages, axe violations by impact) |
| `checks/` | Raw output of every deterministic check (typecheck, lint, build, ai_tells, screenshots, hidden tests) |
| `pass-<k>/` | The measurement after the initial build (`pass-0`) and after each fix round (C3/C4): diff, checks, screens. The run's top-level copies are the final pass |
| `tests.json` | Hidden-test outcomes per rule (pass, fail, handle, skip) with evidence |
| `review/pass-<k>/` | For verification arms: the reviewer's input list, its review and the diff after the fixes, per pass |
| `judge/` | Judge outputs, one file per judge and rubric version |
| `scores.json` | Every score for this run, with the score-sheet version that produced it |

## Per batch: `runs/<batch>/`

- `batch.md`: what was run and why, the pre-registered expectation, and anything odd seen during the run.
- The harness and skill SHAs, and the model IDs reported by the CLI.

## Across the project

- `docs/notebook/YYYY-MM-DD-<slug>.md`: the lab notebook. Write an entry when a decision is made, a plan changes, something surprises us, a bug is found, or a batch is run. Include what was expected *before* seeing results.
- `results/`: aggregates are always regenerated from `runs/` by a script, never edited by hand.
- `results/exclusions.md`: every excluded run, with the reason.
- `analysis/`: chart code and its outputs. Every chart in the write-up can be regenerated from `runs/`.

## Size

Text artefacts (transcripts, diffs, scores) stay in git. Screenshots are committed as 1× PNG; if a batch's images grow past ~50 MB, they move to a release asset per batch, linked from `batch.md`. A check script (to come with the harness) fails if a run directory is missing any required file.
