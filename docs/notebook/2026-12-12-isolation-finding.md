# 2026-12-12: The isolation probe from Phil's earlier evals shows a leak

Phil's `~/evals/probe.sh` (2026-12-08) asked a "clean" `claude -p` (run with `env -i HOME=$HOME`, `--setting-sources project`, `--strict-mcp-config`, auto-memory off) to list its instruction sources. It answered that **the user's global `~/.claude/CLAUDE.md` was loaded** (headings "Global preferences" and "Memory on the desktop"). So `--setting-sources project` doesn't stop the user-level CLAUDE.md. Those runs were mildly contaminated. The content wasn't about design, but for us any instruction file reaching a C0 builder breaks the baseline.

**Fix: an empty HOME per run.** `--bare` would skip CLAUDE.md discovery, but under `--bare` auth is "strictly ANTHROPIC_API_KEY or apiKeyHelper", and Phil runs on a subscription. So each run gets a throwaway HOME containing nothing, with auth from `CLAUDE_CODE_OAUTH_TOKEN` (a long-lived subscription token from `claude setup-token`, kept outside the repo at `~/.config/dme/claude-oauth-token`). Copying `~/.claude/.credentials.json` into the run HOME is rejected, because a run refreshing that token could break Phil's live sessions. The same token is what container batches need.

**Second hazard: parent-directory CLAUDE.md.** Claude Code also loads CLAUDE.md from ancestor directories, and this repo's own CLAUDE.md describes the experiment. So workspaces live **outside the repo** (`<workdir>/<run-id>/`, with no CLAUDE.md in any ancestor: checked that `~` has none), and artefacts are copied back into `runs/` afterwards.

**The probe becomes a gate.** Before every batch, a probe run in a prepared C0 workspace with the run HOME must report no user CLAUDE.md, no skills, no MCP and no memory. Its answer is saved with the batch.
