"""How every agent process is launched: in a container that sees only its workspace (as /work) and an empty HOME.

Why a container: on the host, an agent's cwd path named its condition (…/C4/…), ancestor CLAUDE.md files load,
and Read/Glob/cat could reach sibling runs, the hidden tests and Phil's files. In the container the cwd is /work,
nothing else is mounted, and resource caps keep a runaway from freezing the shared VM.
Auth: the subscription token from `claude setup-token`, passed through the environment (never on a command line).
"""
import os
import subprocess
import uuid
from pathlib import Path

TOKEN_FILE = Path.home() / ".config" / "dme" / "claude-oauth-token"
IMAGE = "dme-agent:2.1.333-git"  # 2.1.333 + git (2026-12-18): builders ran `git status`/`git diff` and got "not found"
DOCKER_CONFIG = Path.home() / "<workdir>" / ".docker"  # credential-free; the host's config needs a Windows helper
MEMORY, CPUS = "3g", "2"

BASE_TOOLS = ["Read", "Edit", "Write", "Glob", "Grep", "Skill",
              "Bash(npm run typecheck)", "Bash(npm run lint)", "Bash(npm run build)",
              # Both orders, explicitly (2026-12-18). Claude Code 2.1.333 already splits `&&` and checks each part, so these
              # weren't denied before (0 of 65 tries in 2026-12-17-inv-batch); listed so the allowance doesn't hang on that.
              "Bash(npm run typecheck && npm run lint)", "Bash(npm run lint && npm run typecheck)"]  # Read/Glob cover ls/cat
EXTRA_TOOLS = {"shadcn": ["Bash(npx shadcn@latest:*)"]}  # shadcn's own skill drives its CLI (systems/README.md)
DENIED_TOOLS = ["Task", "Agent", "WebSearch", "WebFetch"]

# Skills bundled with Claude Code 2.1.333 (from the isolation probe's init event and the model's own skill list).
# They're visible in every arm but none may be invoked: `dataviz` is a design method and `code-review`/`simplify`
# are self-review, both uncontrolled treatments. A condition's own skills (shadcn's) stay usable.
BUNDLED_SKILLS = ["batch", "claude-api", "code-review", "dataviz", "debug", "deep-research", "design", "design-sync",
                  "doctor", "fewer-permission-prompts", "init", "keybindings-help", "loop", "plugin-authoring", "run",
                  "run-skill-generator", "schedule", "security-review", "simplify", "update-config", "verify",
                  "workflow-authoring"]
DENIED_SKILLS = [f"Skill({s})" for s in BUNDLED_SKILLS]


def token() -> str:
    if not TOKEN_FILE.exists():
        raise SystemExit(f"missing {TOKEN_FILE}: run `claude setup-token` and save the token there (chmod 600)")
    if TOKEN_FILE.stat().st_mode & 0o077:
        raise SystemExit(f"{TOKEN_FILE} must be chmod 600")
    return TOKEN_FILE.read_text().strip()


def claude_args(model: str, system: str, max_budget: float, resume: str | None = None) -> list[str]:
    args = ["claude", "-p", "--model", model, "--output-format", "stream-json", "--verbose",
            "--setting-sources", "project", "--strict-mcp-config",
            "--max-budget-usd", str(max_budget),
            "--disallowedTools", *DENIED_TOOLS, *DENIED_SKILLS,
            "--allowedTools", *BASE_TOOLS, *EXTRA_TOOLS.get(system, [])]
    if resume:
        args += ["--resume", resume]
    return args


def run_agent(args: list[str], cwd: Path, home: Path, prompt: str, stream_path: Path,
              fresh: bool = True, timeout: int = 1800) -> int:
    """Run one agent turn in a fresh container. cwd is mounted as /work, home as /home/agent.

    fresh=True (a new agent) requires home to be empty; a resumed session finds only its own state there.
    Returns the exit code, or 124 on timeout (the container is killed).
    """
    home.mkdir(parents=True, exist_ok=True)
    if fresh and any(home.iterdir()):
        raise SystemExit(f"run HOME {home} is not empty")
    name = f"dme-{uuid.uuid4().hex[:12]}"
    docker = ["docker", "run", "--rm", "-i", "--name", name,
              "--user", f"{os.getuid()}:{os.getgid()}", "--memory", MEMORY, "--cpus", CPUS,
              "-v", f"{cwd.resolve()}:/work", "-v", f"{home.resolve()}:/home/agent",
              "-e", "HOME=/home/agent", "-e", "CLAUDE_CODE_OAUTH_TOKEN", "-w", "/work", IMAGE, *args]
    env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "DOCKER_CONFIG": str(DOCKER_CONFIG),
           "CLAUDE_CODE_OAUTH_TOKEN": token()}
    with open(stream_path, "wb") as out, open(stream_path.with_name(stream_path.stem + ".stderr.txt"), "wb") as err:
        try:
            return subprocess.run(docker, env=env, input=prompt.encode(), stdout=out, stderr=err, timeout=timeout).returncode
        except subprocess.TimeoutExpired:
            subprocess.run(["docker", "kill", name], env=env, capture_output=True)
            return 124
