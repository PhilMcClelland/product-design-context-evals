# Build stages

## What makes something a stage (Phil, 2026-12-18)
A stage is defined by the transformation it makes: the goal for how it turns its input into a different output (brief → design spec in the domain model's terms; build → findings; findings → a fixed build). A kind of information is never a stage of its own: components, usage guidance, rationale, examples and the domain model are context for the stage that uses them. Splitting information into steps would make each step work with incomplete information because of how we classified it, and would add prompts we wrote to the treatment. Information rungs are compared as context under identical orchestration; process rungs are stages, each with registered instructions, an output schema and code validations of its output.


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

**Cost and size are recorded per stage.** Every stage that runs the agent (build, a gate's resume, the review loop's
review and fix turns) puts its own equivalent cost, tokens by type (input, output, cache read, cache creation, from the
CLI's per-invocation `model_usage_since_last_result`) and turns in `stage.json` under `agent`, and the manifest's stage
summary carries the totals. `assemble` writes `context-size.json`: files, bytes and estimated tokens (bytes/4; no Claude
tokenizer offline) for each context input (CLAUDE.md pointers, system kit, guidance, design docs, flat requirements,
canonical code) plus the brief, the API and the scaffold. `analysis/costs.py` summarizes a batch per condition (median,
IQR), blind-safe.

**Check modes** (declared per condition in `check_modes`, never inside a stage): `measure` runs the check and records it,
never touching the build; `gate` resumes the builder's session once with the check's fixed message when it fails, then
re-checks and records before and after (`stages/<n>-check-<name>/result.json`, `prompt.md`, `resume.jsonl`).
Registered conditions: `api_gate`, `render_gate` and `checks_gate` gate (`checks_gate`: base pipeline v3.1, prereg "Amendment 2026-12-21b", the workspace's own `npm run typecheck` and `npm run lint` as B7 scores them, run last so it checks the code after any earlier resume; `render_gate`: base pipeline v3, docs/prereg.md "Amendment 2026-12-19"; the built app loaded headless, each visible button and tab pressed once, failing on a blank page, a covered tab or nav control, or (v1.1) a selected tab whose panel is empty or missing); `ai_tells` and `design_context_ui` measure (the latter skips cleanly unless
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
| **C1 + UX principles** (and C2 + UX principles): a new context input `ux_principles`, a short file of general usability practice we write, citing sources rather than copying them | context (generic usability; neither the design system nor the product) | one context file + config | Whether general practice helps on its own, and whether C1 + UX principles gets most of C2's gain (if so, the gain was generic hygiene, not product knowledge). Traps: principles like "label every control" make builds easier for role/name tests to drive, so compare on ratings and axe and check test-pass changes by eye; keep the file free of anything the semantics already say, with a parity map as for C2-flat. Authoring time goes in docs/costs/authoring.md. Sources: Practical UI (Dannaway; free preview read in full) and Refactoring UI (Wathan and Schoger; chapter titles plus reader summaries), both paid, plus WCAG 2.2 and the WAI tutorials, Nielsen Norman Group, Baymard, GOV.UK, Shneiderman and Wroblewski, all cited and paraphrased, never copied, each rule tagged standard, research, consensus or opinion; notes, comparison and a draft outline in [docs/prior-art/ux-principles-sources.md](../../docs/prior-art/ux-principles-sources.md). C2's triage and invoicing semantics prescribe panels beside the list, so a principle about panels must not say overlay vs inline. |
| **C2 as the skill runs**: C2 with `ai_tells` and `design_context_ui` as gates | method (the skill's own checks) | config only (`design_context_ui` needs a Glossary in the spec's semantics to do anything) | Whether running the skill's checks beats reading the skill's docs: C2-as-run vs C2 isolates the checks' contribution. |
| **C1 + self-distilled model**: a `distill` treatment stage before `build` that has the builder write a product model from the brief alone, then build | method without the owner's knowledge | one new stage module (`stages/distill.py`: an agent turn, its prompt fixed in the config, writing `docs/design/` in the workspace), then config | Whether the skill's method helps without the owner's knowledge. If C1 + distill ≈ C2, the gain is the method; if C2 > C1 + distill, it's the owner's withheld context. |
| **Design-token validation gate** | design system (tokens) | one new check module (`checks/tokens.py`: raw colours, spacing and type values where the system has a token), then `check_modes` | Whether off-token styling is an agent-attention problem a gate fixes, separately from component choice and product semantics. |

The framework needs no change for any of these: a stage or check is a module plus a line of config, and the equality
gate makes the difference visible as a declared treatment or mode.
