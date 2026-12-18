"""API-coverage check (2026-12-18). Registered conditions all run it as a gate.

For each job the brief names, the builder's own code must reference at least one of the API functions that job goes
through (harness/spec_config/<spec>.json "gate_api": the brief's own words for the job, and the functions). As a gate,
a missing job gets one resume with a fixed, brief-level message naming only the missing jobs and the function names:
no product rules, no hints about how. A job only the withheld context could get right is still a valid failure; a job
the builder never started is a base-pipeline gap.

Builder's code: every .ts/.tsx/.js/.jsx/.mjs file under src/, except src/api/ (the provided API) and src/canonical/
(placed by some conditions, so counting it would make the check differ by arm). Comments are stripped; any other
reference counts (a call, an import, an alias such as `import { recordPayment as pay }` or `api.recordPayment`), as
analysis/incomplete.py does for triage. An import the code never uses fails typecheck/lint, which the builder is told
to pass, so counting imports doesn't let an unused one through in practice.
Known looseness: triage's `setState` is also a common React name; a component calling its own `setState` would count.
"""
import json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
NOT_BUILDER = ("src/api/", "src/canonical/")
SUFFIXES = {".ts", ".tsx", ".js", ".jsx", ".mjs"}


def config(spec: str) -> list[dict] | None:
    """[{"job": <the brief's words>, "functions": [...]}, ...], or None when the spec has no gate."""
    f = ROOT / "harness" / "spec_config" / f"{spec}.json"
    return json.loads(f.read_text()).get("gate_api") if f.exists() else None


def strip_comments(code: str) -> str:
    code = re.sub(r"/\*.*?\*/", "", code, flags=re.S)  # block comments (JSX {/* */} included)
    return re.sub(r"(^|[^:])//[^\n]*", r"\1", code)     # line comments, not URLs


def builder_code(repo: Path) -> str:
    src = repo / "src"
    files = sorted(p for p in src.rglob("*") if p.is_file() and p.suffix in SUFFIXES and "node_modules" not in p.parts
                   and not p.relative_to(repo).as_posix().startswith(NOT_BUILDER)) if src.exists() else []
    return "\n".join(strip_comments(p.read_text(errors="replace")) for p in files)


def missing_jobs(repo: Path, jobs: list[dict]) -> list[str]:
    code = builder_code(repo)
    return [j["job"] for j in jobs if not any(re.search(rf"\b{re.escape(f)}\b", code) for f in j["functions"])]


def message(jobs: list[dict], missing: list[str]) -> str:
    """One sentence per missing job, then the checks. Nothing else."""
    lines = [f"The brief asks for {j['job']}, but the app never calls {' or '.join(j['functions'])}."
             for j in jobs if j["job"] in missing]
    return " ".join(lines) + f" Add {'it' if len(lines) == 1 else 'them'}, then run `npm run typecheck` and `npm run lint` again."


def skip(repo: Path, spec: str) -> str | None:
    return None if config(spec) else f"{spec} has no gate_api in harness/spec_config"


def run(repo: Path, spec: str) -> dict:
    missing = missing_jobs(repo, config(spec))
    return {"pass": not missing, "findings": missing, "output": "missing: " + (", ".join(missing) or "none")}


def resume_message(result: dict, spec: str) -> str:
    return message(config(spec), result["findings"])
