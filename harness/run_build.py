#!/usr/bin/env python3
"""One build, end to end. Usage:
  python3 -I harness/run_build.py <batch> <spec> <system> <condition> <rep> [--model haiku] [--allow-dirty]

Workspace: <workdir>/<batch>/<run-id>/{repo,home} (outside the repo; kept so the run can be re-measured).
Artefacts: runs/<batch>/<run-id>/ per docs/outputs.md. Never overwrites an existing run directory.
C3/C4 run the verification loop (harness/verify_loop.py) after the build: every pass is measured and kept.
"""
import argparse, datetime, hashlib, json, re, shutil, subprocess, sys, uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent_env  # noqa: E402
import verify_loop  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
BUDGET_USD = 3.0  # equivalent cost cap per agent turn; recorded, not spend (subscription)


def sh(args, cwd, timeout=600):
    p = subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout + p.stderr


def git_state():
    sha = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    # Only what defines a run counts. Outputs (runs/, docs/: validation results, reviews, the notebook) must not
    # block the next run; that mistake stopped two batches (2026-12-12).
    defining = ["harness", "specs", "systems", "conditions", "scripts"]
    dirty = bool(subprocess.run(["git", "status", "--porcelain", "--", *defining], cwd=ROOT, capture_output=True, text=True).stdout.strip())
    return sha, dirty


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
            "usage_since_last_result": since or None,
            **{k: result.get(k) for k in ("usage", "num_turns", "duration_ms", "is_error", "subtype")}, "seconds": seconds}


def session_id(stream: Path):
    init, result = parse_stream(stream)
    return result.get("session_id") or init.get("session_id")


def measure(repo: Path, dest: Path, spec: str) -> Path:
    """Snapshot the workspace: diff against base, checks, AI tells, screenshots. Measures; never patches."""
    dest.mkdir(parents=True)
    sh(["git", "add", "-A"], repo)
    _, diff = sh(["git", "diff", "--cached", "HEAD"], repo)
    (dest / "diff.patch").write_text(diff)
    (dest / "checks").mkdir()
    checks = {}
    for name in ("typecheck", "lint", "build"):
        rc, text = sh(["npm", "run", "-s", name], repo)
        (dest / "checks" / f"{name}.txt").write_text(text)
        checks[name] = rc
    vendored = ("src/components/ui/", "src/canonical/", "src/api/")  # not the builder's code
    ui = [str(p) for p in (repo / "src").rglob("*") if p.suffix in {".tsx", ".ts", ".css"}
          and not str(p.relative_to(repo)).startswith(vendored)]
    rc, text = sh([sys.executable, "-I", str(verify_loop.skill_vendor(spec) / "ai_tells.py"), *ui], repo) if ui else (0, "no UI files")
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("batch"); ap.add_argument("spec"); ap.add_argument("system"); ap.add_argument("condition")
    ap.add_argument("rep", type=int); ap.add_argument("--model", default="haiku"); ap.add_argument("--allow-dirty", action="store_true")
    a = ap.parse_args()

    sha, dirty = git_state()
    if dirty and not a.allow_dirty:
        sys.exit("repo has uncommitted changes; commit first so the run maps to an exact SHA (or --allow-dirty for a smoke test)")

    agent_env.token()  # fail before anything is written if auth isn't set up
    run_id = f"{a.spec}__{a.system}__{a.condition}__{a.model}__r{a.rep:02d}"
    out = ROOT / "runs" / a.batch / run_id
    if out.exists():
        sys.exit(f"{run_id} already exists in this batch; runs are never overwritten")
    # Opaque host path (agents see only /work in their container; this is defence in depth). Mapping kept in the manifest.
    work = Path.home() / "<workdir>" / "w" / uuid.uuid4().hex[:12]
    out.mkdir(parents=True)
    repo, home = work / "repo", work / "home"
    started = datetime.datetime.now(datetime.timezone.utc)

    prep = subprocess.run([sys.executable, "-I", str(ROOT / "harness" / "prepare.py"), a.spec, a.system, a.condition, str(repo)],
                          capture_output=True, text=True)
    if prep.returncode:
        (out / "prepare-error.txt").write_text(prep.stderr)
        sys.exit(f"prepare failed: {prep.stderr[-500:]}")
    placed = json.loads(prep.stdout)
    (out / "placed.json").write_text(json.dumps(placed, indent=1) + "\n")

    # The exact context the condition placed (everything that isn't scaffold or data).
    scaffold = {str(p.relative_to(ROOT / "systems" / a.system / "scaffold")) for p in (ROOT / "systems" / a.system / "scaffold").rglob("*") if p.is_file()}
    # Cited third-party material (system guidance, shipped agent skills) is never copied into the run record: placed.json
    # already holds each file's sha256, and the citation manifests in systems/_guidance say where it came from.
    cited = {v["sha256"] for m in (ROOT / "systems" / "_guidance").glob("*.sources.json") for v in json.loads(m.read_text())["files"].values()}
    for rel in placed["files"]:
        if placed["files"][rel] in cited:
            continue
        if rel not in scaffold and not rel.startswith("src/api/"):
            dst = out / "context" / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(repo / rel, dst)

    prompt = (ROOT / "specs" / a.spec / "brief.md").read_text()
    (out / "prompt.md").write_text(prompt)

    t0 = datetime.datetime.now(datetime.timezone.utc)
    code = agent_env.run_agent(agent_env.claude_args(a.model, a.system, BUDGET_USD), repo, home, prompt, out / "transcript.jsonl")
    agent_seconds = (datetime.datetime.now(datetime.timezone.utc) - t0).total_seconds()
    init, result = parse_stream(out / "transcript.jsonl")

    measures = [measure(repo, out / "pass-0", a.spec)]
    passes, cost_turns = [], [{"turn": "build", **turn_cost(result, agent_seconds)}]
    if a.condition in {"C3", "C4"}:
        has_docs = a.condition == "C4"
        seen = set()
        current_session = session_id(out / "transcript.jsonl")
        for k in range(1, verify_loop.MAX_PASSES + 1):
            pd = out / "review" / f"pass-{k}"
            pd.mkdir(parents=True)
            tr = datetime.datetime.now(datetime.timezone.utc)
            rv = verify_loop.run_review(pd, work / "review" / f"pass-{k}", a.spec, has_docs, repo, measures[-1], a.model)
            _, rres = parse_stream(pd / "reviewer.jsonl")
            cost_turns.append({"turn": f"review-{k}", **turn_cost(rres, (datetime.datetime.now(datetime.timezone.utc) - tr).total_seconds())})
            rec = {"pass": k, **rv}
            if "adversary" in rv and (pd / "adversary.jsonl").exists():
                # measurement overhead: recorded here, never added to the build's cost (H7 compares what the arm costs)
                _, ares = parse_stream(pd / "adversary.jsonl")
                rec["adversary"]["cost_usd"] = (ares or {}).get("total_cost_usd")
            key = tuple(sorted(rv["blocking_lines"]))
            if rv["blocking"] == 0:
                rec["stop"] = "no blocking findings"; passes.append(rec); break
            if rv["blocking"] < 0:
                rec["stop"] = "reviewer gave no verdict line"; passes.append(rec); break
            if key and key in seen:
                rec["stop"] = "same findings repeated"; passes.append(rec); break
            seen.add(key)
            t1 = datetime.datetime.now(datetime.timezone.utc)
            fcode = agent_env.run_agent(agent_env.claude_args(a.model, a.system, BUDGET_USD, resume=current_session),
                                        repo, home, verify_loop.fix_prompt((pd / "review.md").read_text()), pd / "fix.jsonl", fresh=False)
            _, fres = parse_stream(pd / "fix.jsonl")
            current_session = fres.get("session_id") or current_session
            cost_turns.append({"turn": f"fix-{k}", **turn_cost(fres, (datetime.datetime.now(datetime.timezone.utc) - t1).total_seconds())})
            rec["fix_exit"] = fcode
            measures.append(measure(repo, out / f"pass-{k}", a.spec))
            if k == verify_loop.MAX_PASSES:
                rec["stop"] = "pass limit"
            passes.append(rec)
        (out / "review" / "passes.json").write_text(json.dumps(passes, indent=1) + "\n")
    final = measures[-1]
    for name in ("diff.patch", "checks", "screens"):
        src = final / name
        if src.is_dir():
            shutil.copytree(src, out / name)
        elif src.exists():
            shutil.copy(src, out / name)
    checks = json.loads((final / "checks.json").read_text())
    screens = json.loads((final / "screens" / "screens.json").read_text()) if (final / "screens" / "screens.json").exists() else {}
    digest = hashlib.sha256((out / "diff.patch").read_bytes()).hexdigest()

    # Score the final state with the hidden tests (run from the repo; nothing is written into the workspace).
    protocol = re.search(r"Test protocol (v[\d.]+(?:-rc\d+)?)", (ROOT / "specs" / a.spec / "hidden" / "acceptance.md").read_text())
    tests = {}
    if checks.get("build") == 0:
        rc, text = sh(["node", str(ROOT / "harness" / "run_tests.mjs"), str(repo), a.spec, str(out / "tests.json"), str(final / "checks.json")],
                      ROOT / "harness", timeout=1800)
        (out / "checks" / "tests.txt").write_text(text)
        if (out / "tests.json").exists():
            tests = json.loads((out / "tests.json").read_text())
    else:
        tests = {"B7": {"outcome": "fail", "evidence": f"build failed {checks}"}}
    # Measuring must never change what was measured: re-take the diff after testing and compare (score-sheet rule 9).
    sh(["git", "add", "-A"], repo)
    _, diff_after = sh(["git", "diff", "--cached", "HEAD"], repo)
    integrity_ok = hashlib.sha256(diff_after.encode()).hexdigest() == digest
    b_rules = [r for r in tests if re.fullmatch(r"B[1-7]", r)]  # the seven brief rules; Bdate (invoicing) is reported, not in the rate
    scores = {
        "protocol": protocol.group(1) if protocol else None,
        "b_pass_rate": round(sum(tests[r]["outcome"] == "pass" for r in b_rules) / 7, 4) if tests else 0.0,
        "per_rule": {r: v["outcome"] for r, v in tests.items() if not r.startswith("_")},
        "handles": [r for r, v in tests.items() if not r.startswith("_") and v["outcome"] == "handle"],
        "tests_commit": (tests.get("_protocol") or {}).get("tests_commit"),
    }
    (out / "scores.json").write_text(json.dumps(scores, indent=1) + "\n")

    cost = {"label": "equivalent API cost (subscription; not spend)", "turns": cost_turns,
            "total_cost_usd": round(sum(t.get("total_cost_usd") or 0 for t in cost_turns), 6),
            "num_turns": sum(t.get("num_turns") or 0 for t in cost_turns), "agent_seconds": agent_seconds}
    (out / "cost.json").write_text(json.dumps(cost, indent=1) + "\n")

    manifest = {
        "run_id": run_id, "batch": a.batch, "spec": a.spec, "system": a.system, "condition": a.condition,
        "rep": a.rep, "model_requested": a.model, "model_reported": init.get("model"),
        "claude_version": init.get("claude_code_version"), "apiKeySource": init.get("apiKeySource"),
        "skills_visible": init.get("skills"), "mcp_servers_visible": init.get("mcp_servers"),
        "session_id": result.get("session_id") or init.get("session_id"),
        "harness_sha": sha, "repo_dirty": dirty,
        "started": started.isoformat(), "finished": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "agent_exit": code, "failure_class": failure_class(code, result, out / "transcript.stderr.txt"), "checks": checks, "screens": {k: v["reached"] for k, v in screens.get("states", {}).items()},
        "passes": len(passes), "diff_sha256": digest, "audit_outside_workspace_attempts": audit([out / "transcript.jsonl", *sorted((out / "review").rglob("*.jsonl"))]),
        "integrity_ok": integrity_ok,
        "design_memory_sha": (lambda f: f.read_text().strip() if f.exists() else None)(ROOT / "harness" / "vendor" / "design-memory" / "SOURCE_SHA"),  # optional: the public mirror leaves out the old private skill
        "skill_vendor": verify_loop.skill_vendor(a.spec).name, "skill_sha": (verify_loop.skill_vendor(a.spec) / "SOURCE_SHA").read_text().strip(),
        "agent_image": agent_env.IMAGE, "workspace_id": work.name,  # host path kept out of published artefacts (rule 11)
         "excluded": not integrity_ok, "exclusion_reason": None if integrity_ok else "workspace changed during measurement (diff digest mismatch)",
    }
    # The token must never be stored: scan every artefact, redact, and exclude the run if it appears anywhere.
    tok, leaked = agent_env.token(), []
    for f in out.rglob("*"):
        if f.is_file() and f.suffix != ".png":
            t = f.read_text(errors="replace")
            if tok in t:
                f.write_text(t.replace(tok, "[REDACTED-TOKEN]")); leaked.append(str(f.relative_to(out)))
    if leaked:
        manifest.update(excluded=True, exclusion_reason=f"token appeared in {leaked} (redacted)")
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    print(json.dumps({k: manifest[k] for k in ("run_id", "agent_exit", "checks", "screens", "model_reported")}))
    print(f"B-rule pass rate {scores['b_pass_rate']:.2f}  {scores['per_rule']}")
    print(f"equivalent cost ${cost['total_cost_usd']}, {cost['num_turns']} turns, {agent_seconds:.0f}s")


if __name__ == "__main__":
    main()
