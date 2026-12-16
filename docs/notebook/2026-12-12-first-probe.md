# 2026-12-12: First isolation probe in the container

The token is in place. **Probe attempt 1 FAILED, and rightly.** The container itself worked: cwd `/work`, no user CLAUDE.md (the leak in Phil's old `~/evals` runs is gone), no memory, no MCP, auth by token (`apiKeySource: none`), model `claude-haiku-5-5`, and C4 saw exactly its `CLAUDE.md` plus the shadcn skill. But every agent also saw **about 22 skills bundled with Claude Code itself.** The model-visible ones include `dataviz` (a full design method: palette, KPI rows, "elegant, accessible", triggered by "dashboard") and `code-review` and `simplify` (self-review). Those are an uncontrolled *design* treatment and an uncontrolled *verification* treatment, available to every arm including C0.

Options considered:
- `--disable-slash-commands`, as Sam's runs used: it kills all skills, including shadcn's C1 skill, so it would change shadcn's real delivery mechanism.
- Denying each bundled skill by name: `Skill(<name>)` in `--disallowedTools`. **Chosen.** A test showed a denied call returns "Skill execution blocked by permission rules". The skills stay *visible* in every arm (a constant, with the CLI pinned) but can't be invoked. The audit flags any attempt.

Also checked: the "empty" HOME gets `remote-settings.json` (empty) and `policy-limits.json` (computer-use and web-search flags) synced from Phil's account. Harmless, but recorded.

**Probe attempt 2: OK** for C0 and C4. (Attempt 1's output had been deleted before the re-run, a slip against the keep-everything rule. It's restored from git as `probe-attempt1.json`.)

**Calibration caveat (pre-registered here, before it runs):** Sam's runs used `--disable-slash-commands`, and his own harness is what the calibration runs, so the calibration keeps his flags exactly (no skills at all). The pilot denies bundled skills but keeps the condition's own skills. That's a small difference between the calibration and pilot configurations, and it's acknowledged.
