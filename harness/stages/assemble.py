"""Assemble the workspace (harness/prepare.py, driven by the condition's declared context), keep a copy of the context
it placed, and fix the agent's prompt: the brief, verbatim."""
import json, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
INPUTS = ("spec", "system", "condition", "out", "repo")
OUTPUTS = ("placed", "base", "prompt")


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
    return {"placed": out / "placed.json", "base": base, "prompt": text}
