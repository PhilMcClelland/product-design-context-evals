# Three analyses pre-registered before the invoicing batch (2026-12-16)

Registered before any invoicing batch build exists, after checking the Dec 2026 practices research against its sources (`docs/prior-art/2026-12-16-research-doc-verification.md`). Phil: "ship". None changes the builds; each uses data the harness already records. Results are reported whatever they show.

## A1. Build completion by arm (from Dhuri; Huq)
**Why:** context can cost correctness, and the cost is agent-specific: a 278-word rules file took Codex from 99% to 68% on hidden tests, and a general accessibility skill cut functional correctness by 19 points. In our shakedown the two builds that never wired up writing or payments were both semantics arms (Primer C4, shadcn C2).
**Measure:** a build is *incomplete* if any rule scores `absent` (tests v1.1 `ABSENT`: the build never calls what B1 or the payment rules need). Report the incomplete share per arm, with the C2 − C1 and C4 − C3 differences and their 95% intervals (Wilson; Newcombe for the difference).
**Expectation registered:** none; this is a harm check. A semantics arm with a higher incomplete share than its non-semantics pair is reported as a cost of the context, next to any quality gain.

## A2. Did the builder read the semantics? (from Design Theater)
**Why:** generated UIs leave about 25% of stated rationale unbuilt, 34% for functional requirements. Non-uptake means different things if the builder never opened the files.
**Measure:** from each C2-family and C4 transcript, which files under `docs/design/` were read (Read tool calls, or a `cat`/`grep` in Bash). Per build: read all / some / none. Then S-rule and D-rule uptake split by read status.
**Reported against:** Design Theater's 25% / 34% unimplemented as the external baseline for statements that were read.

## A3. Does the judge reward looks over working? (from VISTA)
**Why:** in VISTA the agent with the best visual match had the worst behaviour score.
**Measure:** per build, the absolute judge's overall score (rubric v1.2) against the hidden-test outcome (B-rule pass rate; any absent). Spearman correlation, and the judge's mean score for builds with any failed or absent B-rule versus builds with none.
**Bar:** if builds with a failed or absent B-rule score no lower than builds with none, the judge's design-quality scores are reported as unrelated to whether the page works, and its results are qualified accordingly.

## After the batch, in order (not pre-registered yet)
1. A second builder model on a subset (~20 builds, C1 and C2 on one system) to separate context effects from one agent's response to context.
2. A skill-delivered C2 arm: semantics reachable only through the skill, measuring activation and effect together.
3. A reviewer that drives the page with Playwright (CAT's hybrid setup) for the C3/C4 loop.
