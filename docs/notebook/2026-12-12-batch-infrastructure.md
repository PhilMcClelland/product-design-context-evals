# 2026-12-12: How to batch builds on the subscription

## What already exists on the desktop

**`~/evals/`: Phil's own design-memory snowlands eval (2026-12-08 to 10).** It already does what we need, and it's Phil's code, so there's no license question.
- `run.sh full|none`: rsyncs a base repo into `runs/<ts>-<arm>/repo` (node_modules hard-linked), strips the design context for the `none` arm, and git-inits it. Then it runs:
  `env -i HOME=$HOME PATH=... CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 claude -p --model haiku --setting-sources project --disable-slash-commands --strict-mcp-config --max-budget-usd 2 --output-format stream-json --verbose --allowedTools ...`
  After that it runs tsc and lint, and saves the stream, diff and timing.
- `probe.sh`: an **isolation probe**. It asks a clean `claude -p` to list every instruction source it can see, in an empty directory and in the full-arm copy. We adopt this as a required check before every batch.
- `score.py`: deterministic intent checks on the diff (expand in place, reuse the price component, …).
- `batch.sh`: N runs per arm, interleaved, **one at a time** (shared VM).
- Results: 37 runs across `runs`, `runs-round1..3`.
- **Subscription confirmed.** The init event shows `apiKeySource: 'none'`, so it's OAuth, not an API key. A Haiku run took about 200 s, 45 turns, and `total_cost_usd` of about 0.18 (equivalent cost).

**mtg-deck-sim batches on CI, not locally.** `sim.yml` is a `workflow_dispatch` on `[self-hosted, desktop]`. The runner is a Docker container on this VM (`github-runner-sim`); outputs come back as artifacts and the summary is shown on the run page. Locally, `local_lock.py` lets one heavy job run at a time, as a machine-wide flock, because prose limits in CLAUDE.md didn't hold.

**snowlands:** its `.claude/hooks` belong to an older Mac-era "subtask" worker setup. Not relevant.

**The runner containers** are github-runner-1..4, -sim, -health and -codekettle, each memory-capped at **3 GiB** (from `~/memlog`). Their definitions aren't in nas-infra; that repo holds the NAS runners.

## Plan: container agents on the subscription
- **Runner core:** take `~/evals/run.sh` and `probe.sh` (Phil's code) as the base rather than Sam's runner. Sam's repo remains the reference for task and intent formats, and for the scoring layout if he licenses it.
- **Isolation inside a container is stronger than `env -i`.** A fresh container has a clean HOME, so there's nothing to leak. The probe still runs per batch.
- **Auth:** `claude setup-token` produces a long-lived subscription OAuth token, passed as `CLAUDE_CODE_OAUTH_TOKEN` (an Actions secret, or an env file for a local container). **Don't mount `~/.claude/.credentials.json`**: containers refreshing the same token could race Phil's interactive sessions.
- **Rate limits are shared.** Every parallel agent and every interactive session on this subscription draws on the same usage windows. So: at most 2–3 concurrent containers, batches scheduled when Phil isn't working interactively, and rate-limit pauses logged in `batch.md`.
- **Memory:** a 3 GiB cap fits one build plus one headless Chromium for screenshots and axe. One build per container.

## Open
- This session can't reach Docker: `/var/run/docker.sock` is missing in this WSL distro, while the Docker Desktop context exists. Either Phil enables WSL integration for this distro, or we launch batches through a runner with `gh workflow run`, which is how deck-sim does it.
- Where are the desktop runner containers defined? Needed to add a `design-memory-evals` runner, or to reuse the `desktop` label.
