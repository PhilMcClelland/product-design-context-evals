# Conditions

What each condition puts in the workspace (`harness/prepare.py` builds it) and what the runner does around the build (`harness/run_build.py`). The brief is always the prompt, verbatim.

**The configs are the source of truth (2026-12-18):** `conditions/<id>.json` declares each condition's context inputs, its check modes and its ordered stages (`harness/stages/README.md`). `harness/conditions.py --check` (CI) fails unless the conditions differ only in those declared places. Every condition, C0 included, also runs the **API-coverage gate** after the build: if the builder's own code never references the API function for a job the brief names, its session is resumed once with a fixed message naming that job (`harness/checks/api_gate.py`). From base pipeline v3 (docs/prereg.md, "Amendment 2026-12-19") every condition also runs the **render gate** after it: the built app is opened headless and each visible button and tab pressed once; a blank page or a covered tab or nav control resumes the session once with a fixed message naming what was pressed and the error the page raised (`harness/checks/render_gate.py`). Page errors and API refusals are recorded as measures, never gated. From base pipeline v3.1 ("Amendment 2026-12-21b") the render gate also fails a selected tab whose panel is empty or missing, and a **typecheck-and-lint gate** runs last: the workspace's own `npm run typecheck` and `npm run lint`, one resume with a fixed message and the tool's output on failure (`harness/checks/checks_gate.py`).

| Condition | Scaffold | `CLAUDE.md` in the workspace | Extra files | After the build |
|---|---|---|---|---|
| **C0** | `systems/none` | none | none | none |
| **C1** | `systems/<s>` | the system pointer (`systems/<s>/c1/CLAUDE.md`) | the system's C1 files (e.g. the shadcn skill) | none |
| **C2** | `systems/<s>` | system pointer + product pointer | C1 files + `docs/design/{product-model,surfaces,canonical}.md` + `src/canonical/StockLevel.tsx` | none |
| **C2-flat** | `systems/<s>` | system pointer + requirements pointer | C1 files + `docs/design/requirements.md` + `src/canonical/StockLevel.tsx` | none |
| **C3** | `systems/<s>` | system pointer | C1 files | **verification loop**, with a reviewer that has no product docs |
| **C4** | `systems/<s>` | as C2 | as C2 | **verification loop**, with a reviewer that gets `docs/design/` |

**C0 has no design system, so it is one cell per spec, not one per system.** Pilot: 5 C0 builds + 3 systems × 5 conditions × 5 = **80 builds**.

**The pointer lines have the same shape in every arm:**
- System: "This project uses X. Before building UI, read/use Y."
- Product (C2, C4): "Before building, read the product design context in `docs/design/`. Reusable code for it is in `src/canonical/`."
- Requirements (C2-flat): "Before building, read the requirements in `docs/design/requirements.md`. Reusable code for them is in `src/canonical/`."

**The verification loop (C3, C4)** follows design-memory's Check step: machines first, then fresh eyes, at most 3 passes. After each pass:
1. Deterministic checks: typecheck, lint, `ai_tells.py`.
2. Screenshots.
3. A **fresh-context reviewer** (a new `claude -p`, no memory of the build) gets the one-line user goal, the diff, the screenshots, the check output and the review rubric. In C4 it also gets `docs/design/`.
4. If it reports BLOCKING findings, the builder's own session is resumed with them. Stop when a pass reports no BLOCKING finding, when the same finding repeats, or after pass 3.

Every pass is recorded (`review/pass-<k>/`), so quality can be plotted per pass.

**Every agent runs in a container** (`harness/agent-image/`, Claude Code 2.1.333; git added 2026-12-18 as `dme-agent:2.1.333-git`) that mounts only its workspace as `/work` and an empty HOME: no repo, no other runs, no hidden tests, no host files, a neutral cwd. Caps: 3 GB memory, 2 CPUs. After each run, a transcript audit flags any tool call that reached outside `/work`.

**Known coupling (pre-registered):** the reviewer's screenshots are the six judged states, reached by the hidden tests' own steps. If a build's counting can't be reached that way, the reviewer gets fewer screenshots and may ask the builder to change the page, which can incidentally make a hidden-test handle work: a small benefit only verification arms can get. To limit it, the reviewer sees neutral file names (`screen-1.png` …) and only typecheck, lint, build and ai_tells output, never the state names or test results. Handle outcomes are reported per arm so any such effect is visible.

**The C3 reviewer** gets design-memory's reviewer prompt unchanged apart from the inputs, so it still mentions surfaces, Grammar and canonical rules that C3 has no documents for. That is the treatment as written; expect the C3 reviewer to sometimes cite rules it doesn't have, and read its reviews with that in mind.

**Not in any arm:** MCP servers, subagents (the Task tool), web search. Allowed tools are the same in every arm: Read, Write, Edit, Glob, Grep, Skill, and Bash limited to `npm run typecheck|lint|build` (no `cat` or `ls`: Read and Glob cover them, and `cat /proc/self/environ` could print the token). shadcn arms also get `npx shadcn@latest` (network), because shadcn's own skill uses it (`systems/README.md`).
