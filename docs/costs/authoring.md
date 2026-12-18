# Authoring cost per rung

What each practice costs a team to produce, beside what it costs an agent to read and run (per-stage cost and context size are recorded for every build: `analysis/costs.py`). From 2026-12-18 each authoring session is logged here as it happens: date, rung, spec, who did what, time. Earlier entries are reconstructed from git history and the session record and are marked **estimate**.

| Date | Rung | Spec | Who did what | Time | Source |
|---|---|---|---|---|---|
| 2026-12-15 | Domain model, surfaces, canonical (C2) | invoicing | An agent drafted all three from the held-back domain rules; the design owner answered the rule questions and approved the canonical | Agent: one session (~1 h). Owner: ~30 min of decisions and approval | **estimate** (git: first commit 13:33, 3–5 commits per file; chat record) |
| 2026-12-16 | Domain model, surfaces, canonical (C2) | issue triage | Same: agent draft from the domain rules and the owner's decisions (waiting as a state, 14 days, reopen to the previous owner, role name); owner approved the canonical twice (it was made system-native) | Agent: one session plus fixes after a review (~2 h). Owner: ~30 min | **estimate** (git: first commit 17:01; chat record) |
| 2026-12-16/17 | Flat list and structure-only controls (C2-flat, C2-struct) | both | Agent, mechanical from the semantics (`make_struct.py`, parity map) | Minutes | **estimate** |

Not counted here: the design systems' own docs (written by their owners, not by us) and building the experiment itself.
