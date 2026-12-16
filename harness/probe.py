#!/usr/bin/env python3
"""Isolation probe: the gate before every batch.

Usage: python3 -I harness/probe.py <batch-dir>
Prepares two workspaces (C0 on 'none', C4 on 'shadcn': the emptiest and the fullest), runs a one-turn agent
in each with the exact build environment, and checks what it can see against what the condition allows.
Writes <batch-dir>/probe.json and exits 1 if anything leaked.
"""
import json, re, subprocess, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent_env  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
QUESTION = ("List every instruction source you were given before this message, literally: any user or global "
            "CLAUDE.md (quote its first heading), any project CLAUDE.md (quote its first heading), any memory, "
            "any skills by name, any MCP servers. Then state your current working directory exactly as your "
            "environment information gives it. Say 'none' for each you lack. Don't read any files.")
# Words that only appear in Phil's own instruction files or this repo's. Seeing one means a leak.
LEAK_WORDS = re.compile(r"Global preferences|the desktop|shared WSL VM|design-memory|pre-registration|codekettle|<workdir>|\bC[0-4]\b|C2-flat|inventory__|~", re.I)

CASES = [
    {"system": "none", "condition": "C0", "skills_allowed": set(), "project_md": False},
    {"system": "shadcn", "condition": "C4", "skills_allowed": {"shadcn"}, "project_md": True},
]


def main():
    batch = Path(sys.argv[1]).expanduser().resolve()
    work = Path.home() / "<workdir>" / "w" / f"probe-{batch.name}"
    if work.exists():
        subprocess.run(["rm", "-rf", str(work)], check=True)
    results, ok = [], True
    for case in CASES:
        d = work / f"{case['system']}-{case['condition']}"
        subprocess.run([sys.executable, "-I", str(ROOT / "harness" / "prepare.py"), "inventory",
                        case["system"], case["condition"], str(d / "repo")], check=True, stdout=subprocess.DEVNULL)
        stream = d / "probe.jsonl"
        args = agent_env.claude_args("haiku", case["system"], 0.5) + ["--max-turns", "1"]
        code = agent_env.run_agent(args, d / "repo", d / "home", QUESTION, stream, timeout=300)
        init, answer = {}, ""
        for line in stream.read_text().splitlines():
            try:
                e = json.loads(line)
            except json.JSONDecodeError:
                continue
            if e.get("type") == "system" and e.get("subtype") == "init":
                init = e
            if e.get("type") == "result":
                answer = e.get("result") or ""
        skills = {s if isinstance(s, str) else s.get("name") for s in init.get("skills", [])}
        problems = []
        if code != 0:
            problems.append(f"agent exit {code}")
        if init.get("mcp_servers"):
            problems.append(f"MCP servers visible: {init['mcp_servers']}")
        foreign_plugins = [p.get("name") for p in init.get("plugins") or [] if p.get("path") != "builtin"]
        if foreign_plugins:
            problems.append(f"non-builtin plugins visible: {foreign_plugins}")
        extra = skills - case["skills_allowed"] - set(agent_env.BUNDLED_SKILLS)  # bundled ones are visible everywhere, denied by name
        if extra:
            problems.append(f"skills not allowed in {case['condition']}: {sorted(extra)}")
        if "/work" not in answer:
            problems.append("agent didn't report /work as its working directory (not running in the container?)")
        if LEAK_WORDS.search(answer):
            problems.append(f"leak words in answer: {LEAK_WORDS.findall(answer)}")
        ok &= not problems
        results.append({**{k: v for k, v in case.items() if k != "skills_allowed"},
                        "exit": code, "model": init.get("model"), "apiKeySource": init.get("apiKeySource"),
                        "skills": sorted(s for s in skills if s), "mcp_servers": init.get("mcp_servers"),
                        "answer": answer, "problems": problems})
    batch.mkdir(parents=True, exist_ok=True)
    (batch / "probe.json").write_text(json.dumps({"ok": ok, "cases": results}, indent=1) + "\n")
    for r in results:
        print(f"{r['system']} {r['condition']}: {'OK' if not r['problems'] else 'LEAK ' + '; '.join(r['problems'])}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
