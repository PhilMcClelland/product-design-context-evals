"""The skill's AI-tells scan (vendored ai_tells.py of the spec's skill version, harness/verify_loop.skill_vendor).
Registered conditions run it in measure mode; the per-pass snapshot (runlib.measure -> checks/ai_tells.txt, which the
C3/C4 reviewer reads) uses the same scan(). As a gate (exploratory only) it would resume with the CONCERN lines."""
import sys
from pathlib import Path

import runlib
import verify_loop

VENDORED = ("src/components/ui/", "src/canonical/", "src/api/")  # not the builder's code


def scan(repo: Path, spec: str) -> tuple[int, str]:
    ui = [str(p) for p in (repo / "src").rglob("*") if p.suffix in {".tsx", ".ts", ".css"}
          and not str(p.relative_to(repo)).startswith(VENDORED)]
    return runlib.sh([sys.executable, "-I", str(verify_loop.skill_vendor(spec) / "ai_tells.py"), *ui], repo) if ui else (0, "no UI files")


def skip(repo: Path, spec: str) -> str | None:
    return None


def run(repo: Path, spec: str) -> dict:
    _, text = scan(repo, spec)
    findings = [l for l in text.splitlines() if l.startswith(("CONCERN ", "STACK "))]
    return {"pass": not any(l.startswith("CONCERN ") for l in findings), "findings": findings, "output": text}


def resume_message(result: dict, spec: str) -> str:
    return ("A scan of the UI code flagged these possible AI tells. For each, give it a role or cut it, then run "
            "`npm run typecheck` and `npm run lint` again.\n\n" + "\n".join(result["findings"]))
