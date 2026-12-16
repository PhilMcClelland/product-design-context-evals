"""The C3/C4 verification loop: design-memory's Check step, run by the harness.

Machines first (typecheck, lint, ai_tells.py), then a fresh-context reviewer, at most MAX_PASSES fix rounds.
The reviewer is a new agent with its own empty HOME. It sees only the review folder: the one-line user goal,
the diff, the screenshots, the check output, the AI-tells list, and in C4 the product design docs. It never
sees the builder's reasoning. Its prompt is design-memory's reviewer-prompt.md (vendored, SOURCE_SHA),
filled in, plus one harness addition: a last line `BLOCKING: <n>` so the loop can read the verdict.
"""
import hashlib, json, re, shutil
from pathlib import Path

import agent_env

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "harness" / "vendor" / "design-memory"  # inventory's (the pilot's) skill version


def skill_vendor(spec: str) -> Path:
    """Which skill version reviews this spec: harness/spec_config/<spec>.json "skill" (default design-memory, the pilot's).
    Invoicing tests product-design-context pinned at b074161 (Phil, 2026-12-15)."""
    cfg = json.loads((ROOT / "harness" / "spec_config" / f"{spec}.json").read_text())
    return ROOT / "harness" / "vendor" / cfg.get("skill", "design-memory")
MAX_PASSES = 3
REVIEWER_TOOLS = ["Read", "Glob", "Grep", "Write"]


def reviewer_prompt(spec: str, has_design_docs: bool) -> str:
    vendor = skill_vendor(spec)
    template = (vendor / "reviewer-prompt.md").read_text()
    cfg = json.loads((ROOT / "harness" / "spec_config" / f"{spec}.json").read_text())
    body = template.split("\n---\n", 1)[1]
    goal = (ROOT / "specs" / spec / "goal.txt").read_text().strip()
    context = ("`design/surfaces.md`, `design/canonical.md` and `design/product-model.md` in this folder"
               if has_design_docs else
               "none: this product has no written design context, so judge against the brief's user goal, "
               "the design system's own conventions as the code shows them, and the AI-tells list")
    filled = (body
              .replace("<project>", cfg.get("project", "a small homewares shop's stock page"))
              .replace("<numbered list; the only things a BLOCKING finding can hang on>",
                       "\n" + "\n".join(f"  {i}. {j}" for i, j in enumerate(cfg.get("reviewer_jobs", []), 1)))
              .replace("<who is doing what, how often, with what permissions>", goal)
              .replace("<diff path, made with `git diff A^ A` (never `git show`, which includes the commit message)>", "`change.diff` in this folder")
              .replace("<paths, or \"none, app not run\">", "the PNG files in `screens/` in this folder")
              .replace("Design context: <dir>/surfaces.md, <dir>/canonical.md, and these primitive entries from <dir>/product-model.md: <names>", f"Design context: {context}")
              .replace("The sameness list and AI-tells list from the design-memory skill (pasted below)", "The AI-tells list: `ai-tells.md` in this folder")
              .replace("The sameness list and AI-tells list from the product-design-context skill (pasted below)", "The AI-tells list: `ai-tells.md` in this folder")
              .replace("Output of `ai_tells.py --diff` if it was run", "Output of the checks: `checks.txt` in this folder")
              .replace("<output path>", "`review.md` in this folder"))
    filled = filled.replace("<sameness list>", "")
    if not has_design_docs:
        filled = filled.replace(
            "Judge it only against the product's own design context. Don't judge it against your general taste or another design system.",
            "This product has no written design context. Judge it against the user goal, the design system's own conventions, and the AI-tells list. Don't judge it against your general taste or another design system.")
    return (filled.strip() + "\n\nFinish `review.md` with one last line exactly of the form `BLOCKING: <n>`, "
            "where n is the number of BLOCKING findings.\n")


def blocking(review: str) -> tuple[int, list[str]]:
    # Tolerate markdown around the verdict: "BLOCKING: 3", "**BLOCKING: 3**", "## BLOCKING: 3", "BLOCKING: **3**".
    m = re.findall(r"^[#>*_\s-]*BLOCKING[*_\s]*:\s*[*_]*\s*(\d+)\b[^\n]*$", review, re.M | re.I)
    n = int(m[-1]) if m else -1  # -1 = the reviewer didn't give a verdict line
    # Repeat detection keys on the whole review minus its verdict line: formatting like "**Severity:** BLOCKING"
    # makes per-line keys collide across different findings.
    body = re.sub(r"^[#>*_\s-]*BLOCKING[*_\s]*:\s*[*_]*\s*\d+\b[^\n]*$", "", review, flags=re.M | re.I)
    lines = [hashlib.sha256(" ".join(body.split()).encode()).hexdigest()]
    return n, lines


def run_review(pass_dir: Path, ws_root: Path, spec: str, has_design_docs: bool, repo: Path, measured: Path, model: str) -> dict:
    """Assemble the review folder from a measurement and run a fresh reviewer in it.

    The reviewer works in ws_root (outside the repo, so no ancestor CLAUDE.md reaches it); its folder is copied
    back to pass_dir/review-ws afterwards.
    """
    if ROOT in ws_root.resolve().parents:
        raise SystemExit("reviewer workspace must be outside the repo")  # belt and braces: it runs in a container anyway
    rv = ws_root / "ws"
    rv.mkdir(parents=True)
    shutil.copy(measured / "diff.patch", rv / "change.diff")
    if (measured / "screens").exists():
        # Neutral file names (screen-1.png …): the state ids describe the hidden tests' steps.
        (rv / "screens").mkdir()
        for i, png in enumerate(sorted((measured / "screens").glob("*.png")), 1):
            shutil.copy(png, rv / "screens" / f"screen-{i}.png")
    # Check output for the reviewer: typecheck, lint, build, ai_tells. Not the screenshot script's log (state names
    # tied to hidden-test handles) and never the hidden tests' output.
    checks = "\n\n".join(f"## {p.stem}\n{p.read_text()}" for p in sorted((measured / "checks").glob("*.txt"))
                          if p.stem in {"typecheck", "lint", "build", "ai_tells"})
    (rv / "checks.txt").write_text(checks)
    shutil.copy(skill_vendor(spec) / "ai-tells.md", rv / "ai-tells.md")
    if has_design_docs:
        shutil.copytree(repo / "docs" / "design", rv / "design")
    prompt = reviewer_prompt(spec, has_design_docs)
    (pass_dir / "reviewer-prompt.md").write_text(prompt)
    args = ["claude", "-p", "--model", model, "--output-format", "stream-json", "--verbose",
            "--setting-sources", "project", "--strict-mcp-config", "--max-budget-usd", "2",
            "--disallowedTools", *agent_env.DENIED_TOOLS, *agent_env.DENIED_SKILLS, "Bash", "--allowedTools", *REVIEWER_TOOLS]
    code = agent_env.run_agent(args, rv, ws_root / "home", prompt, pass_dir / "reviewer.jsonl", timeout=900)
    review = (rv / "review.md").read_text() if (rv / "review.md").exists() else ""
    shutil.copytree(rv, pass_dir / "review-ws")
    (pass_dir / "review.md").write_text(review)
    n, lines = blocking(review)
    rec = {"exit": code, "blocking": n, "blocking_lines": lines}
    cfg = json.loads((ROOT / "harness" / "spec_config" / f"{spec}.json").read_text())
    if n > 0 and cfg.get("adversarial_check"):
        rec["adversary"] = adversary(pass_dir, ws_root, rv, review, model)
    return rec


ADVERSARY_PROMPT = """A reviewer checked a UI change and flagged the findings marked BLOCKING in `review.md`. Your job is to try to
DISPROVE each BLOCKING finding, using only the materials in this folder (the change, the screenshots, the check output,
and the design context if present). For each one, check two things: (1) is the rule or job it cites really there, quoted
accurately, in the design context or the user goal; (2) does the evidence actually show the problem, in the diff or the
screenshots? Don't add new findings. Write `adversary.md`: one line per BLOCKING finding, in order, starting `STANDS:` or
`DISPROVED:` followed by a one-sentence reason. Finish with one last line exactly of the form `STANDS: <n>`."""


def adversary(pass_dir: Path, ws_root: Path, rv: Path, review: str, model: str) -> dict:
    """Measurement only (Kaelig's adversarial check, 2026-12-15): a fresh agent tries to disprove each BLOCKING
    finding. Its verdict is recorded; it doesn't change what the builder is asked to fix, so the C3/C4 treatment is the
    skill as written."""
    adv = ws_root / "adv"
    shutil.copytree(rv, adv)
    args = ["claude", "-p", "--model", model, "--output-format", "stream-json", "--verbose",
            "--setting-sources", "project", "--strict-mcp-config", "--max-budget-usd", "1",
            "--disallowedTools", *agent_env.DENIED_TOOLS, *agent_env.DENIED_SKILLS, "Bash", "--allowedTools", *REVIEWER_TOOLS]
    code = agent_env.run_agent(args, adv, ws_root / "home-adv", ADVERSARY_PROMPT, pass_dir / "adversary.jsonl", timeout=600)
    text = (adv / "adversary.md").read_text() if (adv / "adversary.md").exists() else ""
    (pass_dir / "adversary.md").write_text(text)
    m = re.findall(r"^[#>*_\s-]*STANDS[*_\s]*:\s*[*_]*\s*(\d+)\b", text, re.M | re.I)
    return {"exit": code, "stands": int(m[-1]) if m else -1,
            "disproved": len(re.findall(r"^\s*[-*]?\s*DISPROVED:", text, re.M | re.I))}


def fix_prompt(review: str) -> str:
    return ("A reviewer who didn't see you work has checked the page. Fix every finding marked BLOCKING below, "
            "and keep everything else as it is. Then make sure `npm run typecheck` and `npm run lint` pass.\n\n"
            "---\n\n" + review)


def summary(passes: list[dict]) -> str:
    return json.dumps(passes, indent=1)
