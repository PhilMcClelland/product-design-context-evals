"""Assemble the workspace (harness/prepare.py, driven by the condition's declared context), keep a copy of the context
it placed, and fix the agent's prompt: the brief, verbatim."""
import json, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
INPUTS = ("spec", "system", "condition", "out", "repo")
OUTPUTS = ("placed", "base", "prompt", "context_size")
# What each condition hands the agent, by context input. Token counts are ESTIMATES: bytes / 4, rounded (no Claude
# tokenizer is available offline; for English prose and code it's within roughly ±25%). Available, not necessarily read:
# what the agent actually read is in its transcript.
TOKEN_METHOD = "bytes/4, rounded (estimate; no offline Claude tokenizer)"
CONDITION_INPUTS = ("claude_md", "system_kit", "guidance", "design_docs", "flat_requirements", "canonical_code")


def category(rel: str, scaffold: set) -> str:
    if rel == "CLAUDE.md":
        return "claude_md"          # the pointers: system, guidance, product/requirements (composed per condition)
    if rel.startswith("src/api/"):
        return "api"                # the spec's mock API and data: the same in every arm
    if rel.startswith("src/canonical/"):
        return "canonical_code"
    if rel == "docs/design/requirements.md":
        return "flat_requirements"
    if rel.startswith("docs/design/"):
        return "design_docs"
    if rel.startswith("docs/") and rel.split("/")[1].endswith("-guidelines"):
        return "guidance"
    if rel in scaffold:
        return "scaffold"           # the system's starter project
    return "system_kit"             # the system's own agent files (systems/<s>/c1, cited skills)


def context_size(repo: Path, files: dict, system: str, prompt_text: str) -> dict:
    scaffold = {str(p.relative_to(ROOT / "systems" / system / "scaffold")) for p in (ROOT / "systems" / system / "scaffold").rglob("*") if p.is_file()}
    sizes = {}
    for rel in files:
        c = sizes.setdefault(category(rel, scaffold), {"files": 0, "bytes": 0})
        c["files"] += 1
        c["bytes"] += (repo / rel).stat().st_size
    sizes["brief"] = {"files": 1, "bytes": len(prompt_text.encode())}
    for c in sizes.values():
        c["est_tokens"] = round(c["bytes"] / 4)
    return {"method": TOKEN_METHOD, "inputs": dict(sorted(sizes.items())),
            "total_est_tokens": sum(sizes[k]["est_tokens"] for k in CONDITION_INPUTS if k in sizes),
            "total_means": "condition context only: " + ", ".join(CONDITION_INPUTS) + " (not scaffold, api or brief)"}


def prepare(spec: str, system: str, cond: str, dest: Path, install: bool = True) -> dict:
    p = subprocess.run([sys.executable, "-I", str(ROOT / "harness" / "prepare.py"), spec, system, cond, str(dest),
                        *([] if install else ["--no-install"])], capture_output=True, text=True)
    if p.returncode:
        raise RuntimeError(p.stderr)
    return json.loads(p.stdout)


def prompt(spec: str) -> str:
    return (ROOT / "specs" / spec / "brief.md").read_text()


def run(state: dict, params: dict, d: Path) -> dict:
    out, repo, system = state["out"], state["repo"], state["system"]
    try:
        placed = prepare(state["spec"], system, state["condition"]["id"], repo)
    except RuntimeError as e:
        (out / "prepare-error.txt").write_text(str(e))
        sys.exit(f"prepare failed: {str(e)[-500:]}")
    (out / "placed.json").write_text(json.dumps(placed, indent=1) + "\n")
    base = subprocess.run(["git", "rev-parse", "HEAD"], cwd=repo, capture_output=True, text=True).stdout.strip()  # before the agent runs

    # The exact context the condition placed (everything that isn't scaffold or data).
    scaffold = {str(p.relative_to(ROOT / "systems" / system / "scaffold")) for p in (ROOT / "systems" / system / "scaffold").rglob("*") if p.is_file()}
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

    text = prompt(state["spec"])
    (out / "prompt.md").write_text(text)
    size = context_size(repo, placed["files"], system, text)
    (out / "context-size.json").write_text(json.dumps(size, indent=1) + "\n")
    return {"placed": out / "placed.json", "base": base, "prompt": text, "context_size": size}
