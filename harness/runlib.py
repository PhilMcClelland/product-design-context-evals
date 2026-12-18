"""Helpers shared by the build stages (harness/stages/) and older scripts (recompute_cost.py imports parse_stream and
turn_cost through run_build). Moved out of run_build.py unchanged on 2026-12-18; `measure` gained `base`."""
import json, re, subprocess
from pathlib import Path

import agent_env

ROOT = Path(__file__).resolve().parent.parent


def sh(args, cwd, timeout=600):
    p = subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout + p.stderr


def parse_stream(path: Path):
    init, result = {}, {}
    for line in path.read_text(errors="replace").splitlines():
        try:
            e = json.loads(line)
        except json.JSONDecodeError:
            continue
        if e.get("type") == "system" and e.get("subtype") == "init":
            init = e
        elif e.get("type") == "result":
            result = e
    return init, result


def turn_cost(result: dict, seconds):
    """Cost of ONE invocation. In a resumed session, `total_cost_usd` is the session's running total (verified on the
    C4 smoke run: the deltas equal `model_usage_since_last_result`), so the per-invocation cost comes from
    `model_usage_since_last_result`. Fresh sessions report the same number either way."""
    since = result.get("model_usage_since_last_result") or {}
    cost = round(sum((m or {}).get("costUSD") or 0 for m in since.values()), 8) if since else result.get("total_cost_usd")
    return {"total_cost_usd": cost, "session_cumulative_cost_usd": result.get("total_cost_usd"),
            "usage_since_last_result": since or None, "tokens": tokens(result),
            **{k: result.get(k) for k in ("usage", "num_turns", "duration_ms", "is_error", "subtype")}, "seconds": seconds}


TOKEN_TYPES = {"input": ("inputTokens", "input_tokens"), "output": ("outputTokens", "output_tokens"),
               "cache_read": ("cacheReadInputTokens", "cache_read_input_tokens"),
               "cache_creation": ("cacheCreationInputTokens", "cache_creation_input_tokens")}


def tokens(result: dict) -> dict | None:
    """Tokens of ONE invocation by type, summed over models: from `model_usage_since_last_result` (per invocation, also
    when resumed), else the result's `usage` (per invocation too; `modelUsage` is the session's running total, so never
    that). None when the turn produced no result."""
    since = result.get("model_usage_since_last_result") or {}
    if since:
        return {t: sum((m or {}).get(camel) or 0 for m in since.values()) for t, (camel, _) in TOKEN_TYPES.items()}
    usage = result.get("usage")
    return {t: usage.get(snake) or 0 for t, (_, snake) in TOKEN_TYPES.items()} if usage else None


def totals(turns: list[dict]) -> dict:
    """Sum of cost, tokens by type, turns and seconds over cost-turn records (turn_cost's shape)."""
    tok = {t: sum(((x.get("tokens") or {}).get(t) or 0) for x in turns) for t in TOKEN_TYPES}
    return {"agent_invocations": len(turns), "cost_usd": round(sum(x.get("total_cost_usd") or 0 for x in turns), 8),
            "tokens": tok, "num_turns": sum(x.get("num_turns") or 0 for x in turns),
            "seconds": round(sum(x.get("seconds") or 0 for x in turns), 1)}


def session_id(stream: Path):
    init, result = parse_stream(stream)
    return result.get("session_id") or init.get("session_id")


def measure(repo: Path, dest: Path, spec: str, base: str = "HEAD") -> Path:
    """Snapshot the workspace: diff against base, checks, AI tells, screenshots. Measures; never patches.
    base: prepare's commit. The agent image has git (2026-12-18), so diff against that SHA, not whatever HEAD is now."""
    dest.mkdir(parents=True)
    sh(["git", "add", "-A"], repo)
    _, diff = sh(["git", "diff", "--cached", base], repo)
    (dest / "diff.patch").write_text(diff)
    (dest / "checks").mkdir()
    checks = {}
    for name in ("typecheck", "lint", "build"):
        rc, text = sh(["npm", "run", "-s", name], repo)
        (dest / "checks" / f"{name}.txt").write_text(text)
        checks[name] = rc
    from checks import ai_tells  # the same scan the ai_tells check stage runs (imported here: it imports runlib)
    rc, text = ai_tells.scan(repo, spec)
    (dest / "checks" / "ai_tells.txt").write_text(text)
    if checks["build"] == 0:
        rc, text = sh(["node", str(ROOT / "harness" / "screenshot.mjs"), str(repo), str(dest / "screens"), spec], ROOT / "harness", timeout=600)
        (dest / "checks" / "screenshot.txt").write_text(text)
    (dest / "checks.json").write_text(json.dumps(checks) + "\n")
    return dest


def failure_class(code: int, result: dict, stderr_path: Path) -> str | None:
    """Score-sheet rule 8: only an infrastructure failure may be re-run; an agent failure is a valid failing run.

    infra = the agent never produced a result (container or CLI error, timeout before any result, auth or rate limit).
    agent = it ran and produced a result, whatever that result was. None = no failure.
    """
    err = stderr_path.read_text(errors="replace") if stderr_path.exists() else ""
    if code == 0 and result and not result.get("is_error"):
        return None  # completed: a transient retry line in stderr doesn't make it a failure
    if not result:
        return "infra"  # never produced a result: container, CLI, auth or rate-limit failure
    if re.search(r"rate.?limit|usage limit|overloaded|\b(401|403)\b.*(auth|token|forbidden)|Cannot connect to the Docker", err, re.I):
        return "infra"
    if code != 0 or result.get("is_error"):
        return "agent"
    return None


def audit(streams: list[Path]) -> list[str]:
    """Flag any tool call that reached outside the workspace (/work): a mechanical check that isolation held."""
    hits = []
    for st in streams:
        if not st.exists():
            continue
        for line in st.read_text(errors="replace").splitlines():
            try:
                e = json.loads(line)
            except json.JSONDecodeError:
                continue
            msg = e.get("message")
            for c in (msg.get("content") if isinstance(msg, dict) else None) or []:
                if not isinstance(c, dict) or c.get("type") != "tool_use":
                    continue
                inp = c.get("input") or {}
                if c.get("name") == "Skill" and inp.get("skill") in agent_env.BUNDLED_SKILLS:
                    hits.append(f"{st.name}: bundled skill invoked: {inp.get('skill')}")  # should be denied; flagged if tried
                keys = ("file_path", "path", "command") + (("pattern",) if c.get("name") == "Glob" else ())  # Grep patterns are regexes
                for key in keys:
                    v = str(inp.get(key) or "")
                    for m in re.findall(r"(?<![\w.:/])(/[\w.~-][^\s'\"`]*|~/[^\s'\"`]*|\$HOME[^\s'\"`]*|\.\.(?:/[^\s'\"`]*)?)", v):
                        if not (m.startswith(("/work/", "/home/agent/", "/dev/", "/tmp/")) or m in ("/", "/work", "/home/agent", "/dev/null")):
                            hits.append(f"{st.name}: {c.get('name')} {key}={v[:160]}")
                            break
    return hits
