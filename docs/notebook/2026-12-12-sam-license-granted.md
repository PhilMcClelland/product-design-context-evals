# 2026-12-12: Sam Rose added an MIT license

`sam-b-rose/design-system-harness` is now MIT ("Add MIT license", commit d79baf2, 2026-12-12T20:51Z), in response to Phil's email.

**Decision change: we keep our own harness rather than forking his.** The earlier plan ("fork if granted, rebuild if not") assumed the license would arrive before we'd built anything. Since then our runner has diverged: containers with only `/work` mounted, an empty HOME and token auth, the C3/C4 verification loop, six judged screenshot states with axe, and hidden tests validated against 13 hand-made builds across three systems. Forking now would replace validated code with unvalidated code. What we take from Sam's repo instead, both pinned to d79baf2 with his license and credit:
1. **His toy design system `@acme/ds` as the "unseen system" arm** the pre-registration calls for. It separates "read the docs" from "remembered training data". It will need its own scaffold and C1 docs (his `llms.txt` and per-component docs are its own agent artefacts, which fits the "real delivery mechanism" rule).
2. **A calibration run:** his 8 tasks and intent checks, run on our harness with Haiku, compared with his published 26/40 (no harness) and 36/40 (full harness). If our numbers land near his, that's evidence our harness doesn't distort results. If they don't, that's a finding to explain before the pilot.

Phil can override either. Suggested: thank Sam, and tell him the calibration result when we have it.

## Calibration prepared (needs the token to run)
- Sam's published matrix came from harness commit **54b0418** with Claude CLI **2.1.333**. We hadn't run anything yet, so the agent image is **repinned to 2.1.333** for the calibration and the pilot alike. The image also carries pnpm 12.18.0 (his `packageManager`), installed so the non-root run user can use it offline. That took three tries: corepack cached it under root's home, then pnpm 12 downloads a native binary on first use.
- His runner takes the agent command from config, so the calibration runs **his code unchanged** except for that one line, which points at `harness/calibration/claude-in-container`. Plan, exact command and the pre-registered reading are in `harness/calibration/README.md`. "Reproduced" = each variant within a two-proportion 95% interval of his counts (about ±8 passes near 65%), and full beats none.
- Fidelity note: his workspace names contain the variant ("ds-full-…"), so his agents could see it, and so will ours. We keep it to replicate his conditions, not ours.

## Calibration result (2026-12-13): reproduced
Sam's 8 tasks on his own harness at 54b0418, Haiku, with our container as the only change: **none 26/40 (his 26/40), full 37/40 (his 36/40)**, all for $0.61 equivalent. Same stubborn failure (`import-results` under the full harness). Our isolation doesn't distort results. Details: `runs/calibration-sam/README.md`. Worth telling Sam: an independent replication 12 days later, with matching numbers.

Getting there took one fix: his matrix runs `claude --version` from inside his repo, and the wrapper mounted that directory twice (as the cwd and as the read-only repo), which Docker rejects. The first launch failed before any build ran.
