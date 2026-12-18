# Build stages

A run is the stages its condition lists, in order (`conditions/<id>.json`), run by `harness/pipeline.py`. Each stage is
a module here that declares its `INPUTS` and `OUTPUTS` (keys of the run's state) and returns exactly its outputs; the
runner checks both and records each stage as `runs/<batch>/<run>/stages/<n>-<name>/stage.json` (params, inputs, outputs,
seconds). `manifest.json` gets `pipeline.stages`, a summary, and `pipeline.condition_config`, the config the run used.

| Stage | What it does | Base or treatment |
|---|---|---|
| `assemble` | `harness/prepare.py` places the condition's declared `context`; the brief, verbatim, is the prompt | base (context differs, declared) |
| `build` | the builder agent in its container | base |
| `check` | one check from `harness/checks/`, in the condition's declared mode (below) | base (mode declared) |
| `measure` | `pass-0/`: diff, typecheck, lint, build, AI-tells scan, screenshots | base |
| `review_loop` | C3/C4's verification loop (`harness/verify_loop.py`) | treatment |
| `score` | hidden tests on the final snapshot, integrity, `scores.json`, `cost.json` | base |

**Check modes** (declared per condition in `check_modes`, never inside a stage): `measure` runs the check and records it,
never touching the build; `gate` resumes the builder's session once with the check's fixed message when it fails, then
re-checks and records before and after (`stages/<n>-check-<name>/result.json`, `prompt.md`, `resume.jsonl`).
Registered conditions: `api_gate` gates; `ai_tells` and `design_context_ui` measure (the latter skips cleanly unless
`docs/design/product-model.md` has a Glossary, which no current spec's semantics have).

**Equality gate:** `python3 -I harness/conditions.py --check` (CI) fails unless conditions differ only in `context`,
`check_modes` and stages marked `"treatment": true`; registered conditions may only use `review_loop` as a treatment
and the registered modes. Equivalence with the pre-stage pipeline: `harness/check_equivalence.py` (dry run of assemble
against recorded runs' `placed.json` and `prompt.md`).

## Candidates (not created; none is in a registered condition)

Each would be a new file under e.g. `conditions/exploratory/`, checked with
`harness/conditions.py --check --exploratory conditions/exploratory`, and registered before it's run.

| Candidate | Layer | Needs | What its result would tell us |
|---|---|---|---|
| **C1 + tells gate**: C1 with `"ai_tells": "gate"` | method (generic hygiene) | config only | Whether C2's gain over C1 is generic copy and styling hygiene a scan can force, rather than product knowledge. If C1 + tells gate closes the gap, the semantics aren't what's helping. |
| **C2 as the skill runs**: C2 with `ai_tells` and `design_context_ui` as gates | method (the skill's own checks) | config only (`design_context_ui` needs a Glossary in the spec's semantics to do anything) | Whether running the skill's checks beats reading the skill's docs: C2-as-run vs C2 isolates the checks' contribution. |
| **C1 + self-distilled model**: a `distill` treatment stage before `build` that has the builder write a product model from the brief alone, then build | method without the owner's knowledge | one new stage module (`stages/distill.py`: an agent turn, its prompt fixed in the config, writing `docs/design/` in the workspace), then config | Whether the skill's method helps without the owner's knowledge. If C1 + distill ≈ C2, the gain is the method; if C2 > C1 + distill, it's the owner's withheld context. |
| **Design-token validation gate** | design system (tokens) | one new check module (`checks/tokens.py`: raw colours, spacing and type values where the system has a token), then `check_modes` | Whether off-token styling is an agent-attention problem a gate fixes, separately from component choice and product semantics. |

The framework needs no change for any of these: a stage or check is a module plus a line of config, and the equality
gate makes the difference visible as a declared treatment or mode.
