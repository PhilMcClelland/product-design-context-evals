# Build: docker build -t dme-agent:2.1.333-git harness/agent-image
# The image every builder and reviewer agent runs in. Only the run's workspace and its empty HOME are mounted,
# so an agent can't see the repo, other runs, the hidden tests, or Phil's files, and its cwd is a neutral /work.
# Claude Code is pinned to 2.1.333, the version behind Sam Rose's published matrix, so the calibration run
# and the pilot share it. pnpm (via corepack) is there for the calibration run, which uses Sam's own tooling.
FROM node:22-slim
# Corepack's cache lives in the image (not a user's HOME), so the non-root run user finds the pinned pnpm offline.
ENV COREPACK_HOME=/opt/corepack COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN npm install -g @anthropic-ai/claude-code@2.1.333 && npm cache clean --force \
 && corepack enable && corepack prepare pnpm@12.18.0 --activate && pnpm -v && chmod -R a+rX /opt/corepack
# git (2026-12-18, tag 2.1.333-git): builders' read-only `git status`/`git diff` were allowed but failed "command not
# found", a wasted turn each. Same for every arm. Claude Code also adds the workspace's git status to its context
# (one "base" commit by "builder", identical across arms). Commits and other writes stay outside the allowlist.
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
ENV DISABLE_AUTOUPDATER=1 CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 LANG=C.UTF-8
WORKDIR /work
