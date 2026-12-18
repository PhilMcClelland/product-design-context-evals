#!/usr/bin/env python3
"""Prepare one build workspace. Never touches the repo except to read.

Usage: python3 -I harness/prepare.py <spec> <system> <condition> <dest> [--no-install]
  e.g.  python3 -I harness/prepare.py inventory primer-react C2 <workdir>/run-001/repo

<dest> must be outside the repo (Claude Code loads CLAUDE.md from parent directories).
node_modules is hard-linked from a per-system cache (<workdir>/.cache/<system>/node_modules), built once by `npm ci`.
After assembling, the workspace is checked for leaks: any hidden file, hidden fact or lab word fails the prepare.
Prints a JSON manifest of what went in (file -> sha256) to stdout.
What a condition places is declared in conditions/<condition>.json "context" (2026-12-18; harness/conditions.py).
--no-install: stop after the manifest (no node_modules, no git): the equivalence dry-run (harness/check_equivalence.py).
"""
import hashlib, json, os, re, shutil, subprocess, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import conditions  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path.home() / "<workdir>" / ".cache"
# C2-struct (2026-12-15, Phil): the semantics' structure without their reasons (specs/<spec>/semantics-struct/, made by
# harness/make_struct.py from hidden/reasons.json). C2 − C2-struct = what reasons add; C2-struct − C2-flat = what structure adds.
# C1-api (2026-12-15, Phil: layers present or absent by design): C1 minus the system's published usage guidance, i.e.
# only what the package ships to agents. An ablation, offered only where a spec gives C1 the guidance.
GUIDANCE_POINTER = {
    "atlassian": "\n## Usage guidance\n\nBefore choosing components or a layout pattern, read `docs/atlassian-guidelines/index.md`: Atlassian's published guidance on when to use each component and how its foundations (writing, messages, colour, spacing, typography, tokens) work. Read only the pages your task needs.\n",
    "carbon": "\n## Usage guidance\n\nBefore choosing components or a layout pattern, read `docs/carbon-guidelines/index.md`: Carbon's published guidance on when to use each component and how its UI patterns work. Read only the pages your task needs.\n",
    "primer-react": "\n## Usage guidance\n\nBefore choosing components or a layout pattern, read `docs/primer-guidelines/index.md`: Primer's published guidance on when to use each component and how its UI patterns work. Read only the pages your task needs.\n",
    "primer-tokens-html": "\n## Usage guidance\n\nBefore choosing elements or a layout pattern, read `docs/primer-guidelines/index.md`: Primer's published guidance on when to use each component and how its UI patterns work. It describes Primer's components; with plain HTML, apply it to the equivalent elements you build. Read only the pages your task needs.\n",
}

PRODUCT_POINTER = "Before building, read the product design context in `docs/design/`. Reusable code for it is in `src/canonical/`.\n"
FLAT_POINTER = "Before building, read the requirements in `docs/design/requirements.md`. Reusable code for them is in `src/canonical/`.\n"


def fail(msg):
    print(f"prepare: {msg}", file=sys.stderr)
    sys.exit(1)


def node_modules(system: str) -> Path:
    """Install once per system from its lockfile; reuse by hard link."""
    scaffold = ROOT / "systems" / system / "scaffold"
    lock = (scaffold / "package-lock.json").read_bytes()
    key = hashlib.sha256(lock).hexdigest()[:12]
    cached = CACHE / f"{system}-{key}"
    if not (cached / "node_modules").exists():
        if cached.exists():
            shutil.rmtree(cached)
        cached.mkdir(parents=True)
        for f in ("package.json", "package-lock.json"):
            shutil.copy(scaffold / f, cached / f)
        subprocess.run(["npm", "ci", "--no-audit", "--no-fund", "--loglevel=error"], cwd=cached, check=True, stdout=sys.stderr)
        # Files read-only (directories stay writable so tsc can create node_modules/.tmp): workspaces hard-link
        # these files, so an in-place write by one run would otherwise corrupt every later run.
        subprocess.run(["find", str(cached / "node_modules"), "-type", "f", "-exec", "chmod", "a-w", "{}", "+"], check=True)
    return cached / "node_modules"


def leak_check(ws: Path, spec: str):
    """Fail if anything from hidden/ or the lab reached the workspace."""
    hidden = ROOT / "specs" / spec / "hidden"
    problems = []
    hidden_names = {p.name for p in hidden.iterdir()} if hidden.exists() else set()
    facts = json.loads((hidden / "facts.json").read_text()) if (hidden / "facts.json").exists() else {}
    needles = set()
    def walk(o):
        if isinstance(o, dict):
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
        elif isinstance(o, str) and " " in o and o[:1].isupper():
            needles.add(o)
    walk(facts)
    lab = re.compile(r"\b(arms?|condition C\d|C2-flat|hidden tests?|S-rules?|B-rules?|judge[ds]?|rubrics?|treatments?|facts\.json|pre-?registration|design-memory-evals)\b", re.I)
    for p in ws.rglob("*"):
        if "node_modules" in p.parts or not p.is_file():
            continue
        rel = p.relative_to(ws)
        if p.name in hidden_names:
            problems.append(f"hidden file name in workspace: {rel}")
        if p.suffix in {".md", ".ts", ".tsx", ".json", ".css", ".html"} and p.name != "items.json":
            text = p.read_text(errors="replace")
            for n in needles:
                if n in text:
                    problems.append(f"hidden fact {n!r} in {rel}")
            # Lab words only in text we author and place (not lockfiles, scaffolds or vendored skills).
            ours = str(rel) == "CLAUDE.md" or str(rel).startswith(("docs/design/", "src/canonical/", "src/api/"))
            if ours:
                for m in lab.finditer(text):
                    problems.append(f"lab word {m.group(0)!r} in {rel}")
    if problems:
        fail("leak check failed:\n  " + "\n  ".join(sorted(set(problems))))


def main():
    install = "--no-install" not in sys.argv
    argv = [a for a in sys.argv if a != "--no-install"]
    if len(argv) != 5:
        fail(__doc__)
    spec, system, cond, dest = argv[1], argv[2], argv[3], Path(argv[4]).expanduser().resolve()
    if not (conditions.DIR / f"{cond}.json").exists():
        fail(f"unknown condition {cond}")
    config = conditions.load(cond)
    ctx = config["context"]
    if not ctx["system_kit"] and system != "none":
        fail(f"{cond} has no system kit, so it uses system 'none'")
    if ctx["system_kit"] and system == "none":
        fail(f"system 'none' is only for a condition without the system kit (C0); {cond} has one")
    if ROOT in dest.parents or dest == ROOT:
        fail("dest must be outside the repo")
    for anc in dest.parents:
        for f in ("CLAUDE.md", "AGENTS.md", "CLAUDE.local.md"):
            if (anc / f).exists():
                fail(f"an ancestor of dest has {anc / f}; Claude Code would load it")
    if dest.exists():
        fail(f"{dest} exists; workspaces are never reused")

    spec_dir = ROOT / "specs" / spec
    sys_dir = ROOT / "systems" / system
    cfg_file = ROOT / "harness" / "spec_config" / f"{spec}.json"
    guidance = (json.loads(cfg_file.read_text()).get("guidance", {}) if cfg_file.exists() else {}).get(system)
    if ctx["usage_guidance"] == "ablated" and not guidance:
        fail(f"{cond} is an ablation of the usage guidance; {spec} gives {system} none")
    shutil.copytree(sys_dir / "scaffold", dest)
    shutil.copytree(spec_dir / "data", dest / "src" / "api")

    claude_md = []
    if ctx["system_kit"]:
        c1 = sys_dir / "c1"
        for p in c1.rglob("*"):
            if p.is_file() and p.name not in {"CLAUDE.md", "SKILL_SOURCE_SHA", "cited.json"}:
                target = dest / p.relative_to(c1)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(p, target)
        # Third-party agent material the system ships (e.g. shadcn's official skill): cited in systems/_guidance, kept
        # outside the repo, verified file by file, placed where the system's docs expect it.
        for name in (json.loads((c1 / "cited.json").read_text())["place"] if (c1 / "cited.json").exists() else []):
            man = json.loads((ROOT / "systems" / "_guidance" / f"{name}.sources.json").read_text())
            src_dir = Path.home() / "<workdir>" / "guidance" / name
            for rel, meta in man["files"].items():
                f = src_dir / rel
                if not f.exists() or hashlib.sha256(f.read_bytes()).hexdigest() != meta["sha256"]:
                    fail(f"{name}/{rel} missing or differs from its citation; re-collect it")
                target = dest / man["place_at"] / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(f, target)
        claude_md.append((c1 / "CLAUDE.md").read_text())
        if guidance and ctx["usage_guidance"] is True:  # the system's own published usage guidance (component semantics)
            cited = ROOT / "systems" / "_guidance" / f"{guidance}.sources.json"
            if cited.exists():
                # Collected outside the repo (not redistributed); verified file by file against the citation manifest.
                src_dir = Path.home() / "<workdir>" / "guidance" / guidance
                files = json.loads(cited.read_text())["files"]
                for rel, meta in files.items():
                    f = src_dir / rel
                    if not f.exists() or hashlib.sha256(f.read_bytes()).hexdigest() != meta["sha256"]:
                        fail(f"guidance {guidance}/{rel} missing or differs from {cited.name}; re-collect with harness/vendor_guidance.py")
                    target = dest / "docs" / f"{guidance}-guidelines" / rel
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy(f, target)
            else:
                shutil.copytree(ROOT / "systems" / "_guidance" / guidance, dest / "docs" / f"{guidance}-guidelines",
                                ignore=shutil.ignore_patterns("SOURCE_SHA"))
            claude_md.append(GUIDANCE_POINTER[system])
    if ctx["design_docs"]:
        design = dest / "docs" / "design"
        design.mkdir(parents=True)
        if ctx["design_docs"] == "semantics-flat":
            shutil.copy(spec_dir / "semantics-flat" / "requirements.md", design / "requirements.md")
            claude_md.append("\n## Requirements\n\n" + FLAT_POINTER)
        else:
            src_sem = spec_dir / ctx["design_docs"]
            if not src_sem.exists():
                fail(f"{spec} has no {src_sem.name}/")
            for f in ("product-model.md", "surfaces.md", "canonical.md"):
                shutil.copy(src_sem / f, design / f)
            claude_md.append("\n## Product\n\n" + PRODUCT_POINTER)
    if ctx["canonical"]:
        (dest / "src" / "canonical").mkdir(parents=True)
        for f in sorted((sys_dir / "canonical" / spec).iterdir()):  # every canonical file for this spec (StockLevel, AmountLeft, ...)
            shutil.copy(f, dest / "src" / "canonical" / f.name)
    if claude_md:
        (dest / "CLAUDE.md").write_text("".join(claude_md))

    leak_check(dest, spec)

    manifest = {}
    for p in sorted(dest.rglob("*")):
        if p.is_file():
            manifest[str(p.relative_to(dest))] = hashlib.sha256(p.read_bytes()).hexdigest()
    if not install:
        print(json.dumps({"spec": spec, "system": system, "condition": cond, "files": manifest}, indent=1))
        return
    nm = node_modules(system)
    subprocess.run(["cp", "-al", str(nm), str(dest / "node_modules")], check=True)
    subprocess.run(["git", "init", "-q"], cwd=dest, check=True)
    subprocess.run(["git", "add", "-A"], cwd=dest, check=True)
    subprocess.run(["git", "-c", "user.name=builder", "-c", "user.email=builder@localhost", "commit", "-qm", "base"], cwd=dest, check=True)
    # Which layers this workspace actually has (checked from what was placed, not declared)
    layers = {
        "tokens": cond != "C0",
        "component_library": cond != "C0" and system != "primer-tokens-html",
        "component_guidance": (dest / "docs" / f"{guidance}-guidelines" / "index.md").exists() if guidance else False,
        "product_semantics": (dest / "docs" / "design" / "product-model.md").exists() or (dest / "docs" / "design" / "requirements.md").exists(),
        "reasons": ctx["design_docs"] == "semantics",
        "skill_component_roles": "## Component roles" in ((dest / "docs" / "design" / "surfaces.md").read_text() if (dest / "docs" / "design" / "surfaces.md").exists() else ""),
        "validation_gate": conditions.has_treatment(config, "review_loop"),
    }
    print(json.dumps({"spec": spec, "system": system, "condition": cond, "layers": layers, "files": manifest}, indent=1))


if __name__ == "__main__":
    main()
