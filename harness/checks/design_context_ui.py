"""The skill's design-context check with --ui (harness/vendor/pdc-checks/check_design_context.py, product-design-context
skill at the SHA in SOURCE_SHA): words the product model's Glossary says not to use, found in the UI copy.
Runs only where the workspace's docs/design/product-model.md has a Glossary; skips cleanly otherwise (no design docs,
a flat requirements list, or a product model without a Glossary). Registered conditions run it in measure mode.
Read-only: never passes --ack (the only option that writes)."""
import re, sys
from pathlib import Path

import runlib

SCRIPT = Path(__file__).resolve().parent.parent / "vendor" / "pdc-checks" / "check_design_context.py"


def skip(repo: Path, spec: str) -> str | None:
    pm = repo / "docs" / "design" / "product-model.md"
    if not pm.exists():
        return "no docs/design/product-model.md"
    if not re.search(r"^#+\s*Glossary\b", pm.read_text(errors="replace"), re.M | re.I):
        return "product model has no Glossary"
    return None


def run(repo: Path, spec: str) -> dict:
    _, text = runlib.sh([sys.executable, "-I", str(SCRIPT), "docs/design", "--repo", ".", "--ui", "src"], repo)
    findings = [l for l in text.splitlines() if "Glossary" in l]
    return {"pass": not any("Not list" in l for l in findings), "findings": findings, "output": text}


def resume_message(result: dict, spec: str) -> str:
    return ("The product model's Glossary lists words not to use, and the UI uses some of them:\n\n" + "\n".join(result["findings"])
            + "\n\nFix them, then run `npm run typecheck` and `npm run lint` again.")
