"""Typecheck-and-lint gate (base pipeline v3.1, docs/prereg.md "Amendment 2026-12-21b", change 1).

Runs the workspace's own `npm run -s typecheck` and `npm run -s lint`, exactly as B7 scores them (runlib.measure runs
the same commands, in the same directory, for pass-<k>/checks.json). As a gate, a failure gets one resume with a fixed
message plus the failing tool's own output (its last lines), nothing about any spec, product or design. Identical for
every arm. Why: a builder edited App.tsx after its last lint run and reported lint passing (tri-shakedown-v3,
docs/notebook/2026-12-21-tri-shakedown-v3-misses.md).

It runs as the LAST gate, after api_gate and render_gate, so it checks the code as it stands after any earlier resume.
Read-only in the sense the check contract means: it never edits source; the tools write only their own caches
(tsc's build info under node_modules/.tmp), as the measure stage's runs do.
"""
import time
from pathlib import Path

import runlib

TOOLS = ("typecheck", "lint")
OUTPUT_LINES = 60     # the tail of each failing tool's output given to the builder
OUTPUT_CHARS = 6000


def skip(repo: Path, spec: str) -> str | None:
    return None if (Path(repo) / "package.json").exists() else "no package.json in the workspace"


def tail(text: str) -> str:
    lines = [ln for ln in text.splitlines() if ln.strip() and "npm notice" not in ln]
    return "\n".join(lines[-OUTPUT_LINES:])[-OUTPUT_CHARS:]


def run(repo: Path, spec: str) -> dict:
    t0 = time.monotonic()
    exits, findings = {}, []
    for name in TOOLS:
        rc, text = runlib.sh(["npm", "run", "-s", name], repo)
        exits[name] = rc
        if rc != 0:
            findings.append({"tool": name, "exit": rc, "output": tail(text)})
    return {"pass": not findings, "findings": findings, "exits": exits,
            "output": ", ".join(f"{k} {'ok' if v == 0 else f'exit {v}'}" for k, v in exits.items()),
            "seconds": round(time.monotonic() - t0, 1)}


def resume_message(result: dict, spec: str) -> str:
    """Fixed text, then each failing command and its own output. Nothing else."""
    failed = [f["tool"] for f in result["findings"]]
    parts = [f"{' and '.join(f'`npm run {t}`' for t in failed)} {'fails' if len(failed) == 1 else 'fail'} on the app as it stands. "
             "Both `npm run typecheck` and `npm run lint` have to pass."]
    for f in result["findings"]:
        parts.append(f"\n\n`npm run {f['tool']}` (exit {f['exit']}):\n```\n{f['output']}\n```")
    parts.append("\n\nFix the cause, then run `npm run typecheck` and `npm run lint` again.")
    return "".join(parts)
