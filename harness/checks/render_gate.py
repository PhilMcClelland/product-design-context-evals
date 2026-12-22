"""Render gate (base pipeline v3, registered in docs/prereg.md, "Amendment 2026-12-19: base pipeline v3", change 1).

The built app is loaded headless and every visible, enabled button and tab is pressed once, each on a fresh load
(harness/render_gate.mjs has the procedure and the cap). It fails ONLY on a blank page (the app root empty, or no visible
text, after the load or after a press: what React leaves when a render throws), a tab or navigation control whose
centre point is covered by another element, or (v1.1, base pipeline v3.1, prereg "Amendment 2026-12-21b") a selected tab
whose panel is empty or missing. Page errors, console errors and role=alert text are recorded as measures
(result["measures"]) and never decide pass/fail: a validation message or a shown API refusal is correct behaviour, and a
correct refusal can surface as an unhandled rejection while the page carries on (Phil, 2026-12-19). As a gate, a
failure gets one resume with a fixed message naming what was pressed and, for a blank page, the error the page raised as
it went blank: no product or design rule, nothing about any spec. Identical for every arm.

Measures, never gated (approved by Phil, 2026-12-19): uncaught_exceptions, unhandled_rejections and silent_refusals (a
press after which the provided API refused a call and nothing visible changed), with every refusal listed under the
pressed control's name; render_gate.mjs says how each is detected. The stage also writes them, before and after any
resume, to render-measures.json (MEASURES_FILE) for analysis.

Read-only: the app is built with the workspace's own vite into a temporary directory outside the workspace (never its
dist/), and served from there. The builder's typecheck and lint are not run here.
"""
import json, subprocess, tempfile, time
from pathlib import Path

HARNESS = Path(__file__).resolve().parent.parent
MEASURES_FILE = "render-measures.json"  # written by stages/check.py next to result.json
MEASURE_KEYS = ("uncaught_exceptions", "unhandled_rejections", "silent_refusals", "refusals")
BUILD_TIMEOUT = 300
GATE_TIMEOUT = 900


def skip(repo: Path, spec: str) -> str | None:
    if not (Path(repo) / "index.html").exists():
        return "no index.html in the workspace (not a web app)"
    if not (Path(repo) / "node_modules" / ".bin" / "vite").exists():
        return "no vite in the workspace's node_modules"
    return None


def run(repo: Path, spec: str) -> dict:
    t0 = time.monotonic()
    try:
        return _run(repo, t0)
    except (subprocess.TimeoutExpired, OSError, json.JSONDecodeError) as e:  # the check failed, not the build
        return {"pass": False, "harness_error": f"{type(e).__name__}: {e}"[:400], "findings": [], "output": "harness error",
                "seconds": round(time.monotonic() - t0, 1)}


def _run(repo: Path, t0: float) -> dict:
    with tempfile.TemporaryDirectory(prefix="render-gate-") as tmp:
        dist, out = Path(tmp) / "dist", Path(tmp) / "result.json"
        b = subprocess.run([str(Path(repo) / "node_modules" / ".bin" / "vite"), "build", "--outDir", str(dist), "--emptyOutDir", "--sourcemap", "--logLevel", "error"],
                           cwd=repo, capture_output=True, text=True, timeout=BUILD_TIMEOUT)
        if b.returncode != 0:
            err = (b.stderr or b.stdout).strip().splitlines()
            f = [{"where": "building the app", "pressed": [], "kind": "build error", "error": (err[0] if err else f"exit {b.returncode}")[:300]}]  # no page at all
            return {"pass": False, "findings": f, "output": "build failed", "seconds": round(time.monotonic() - t0, 1)}
        p = subprocess.run(["node", str(HARNESS / "render_gate.mjs"), str(repo), str(dist), str(out)],
                           cwd=HARNESS, capture_output=True, text=True, timeout=GATE_TIMEOUT)
        if not out.exists():  # the harness failed, not the build: never a pass, and the builder is never resumed on it
            return {"pass": False, "harness_error": f"render_gate.mjs wrote no result (exit {p.returncode}): {(p.stderr or p.stdout)[-400:]}",
                    "findings": [], "output": "harness error", "seconds": round(time.monotonic() - t0, 1)}
        r = json.loads(out.read_text())
    if r.get("harness_error"):  # the gate couldn't look at the page (server never answered): never a finding, never a resume
        return {"pass": False, "harness_error": r["harness_error"], "findings": [], "output": "harness error", "seconds": round(time.monotonic() - t0, 1)}
    stats = {k: r[k] for k in ("version", "controls", "pressed", "cap", "skippedByCap", "notPressable", "paths")}
    return {"pass": r["pass"], "findings": r["findings"], "output": f"{len(r['findings'])} finding(s); pressed {r['pressed']} of cap {r['cap']}",
            "measures": r["measures"], "stats": stats, "seconds": round(time.monotonic() - t0, 1)}


def measures(result: dict) -> dict | None:
    """The small per-run record analysis reads: the three counts and every refusal, nothing about pass/fail."""
    m = result.get("measures")
    return None if m is None else {k: m[k] for k in MEASURE_KEYS} | {"pressed": (result.get("stats") or {}).get("pressed")}


def line(f: dict) -> str:
    if f["kind"] == "covered control":
        return f"On load, the control \"{f['control']}\" is covered by another element at its centre, so it can't be clicked."
    if f["kind"] in ("empty tab panel", "tab without panel"):  # v1.1
        where = f["where"][0].upper() + f["where"][1:]
        what = "shows an empty panel" if f["kind"] == "empty tab panel" else "has no panel to show"
        return f"{where}, the \"{f['control']}\" tab {what}."
    if f["kind"] == "build error":
        return f"The app didn't build: \"{f['error']}\"."
    where = f["where"][0].upper() + f["where"][1:]
    return f"{where}, the page went blank" + (f" after throwing \"{f['error']}\"." if f.get("error") else ".")


def resume_message(result: dict, spec: str) -> str:
    """Fixed text, plus what was pressed and the page's own error text. Nothing else."""
    found = " ".join(line(f) for f in result["findings"])
    return ("The app was built and opened in a headless browser, and each visible button and tab was pressed once, "
            f"each on a fresh load. {found} Fix the cause, then run `npm run typecheck` and `npm run lint` again.")
