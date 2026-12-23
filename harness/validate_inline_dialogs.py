#!/usr/bin/env python3
"""Validate the inline-dialog measure on hand-written test pages (docs/notebook/2026-12-23-contrast-and-inline-dialogs.md).

Usage: python3 -I harness/validate_inline_dialogs.py <out_dir> [<spec>/<variant>[=<extra css>] ...]
Each page is built exactly as validate_tests.py and capture_catch_screens.py build it (capture_catch_screens.build), measured
with harness/measure_inline_dialogs.mjs --detail --shots, and the build folder removed. One browser at a time.
`=<extra css>` adds candidate selectors for that page (an inline panel that carries no dialog role or class).
With no pages, runs the registered validation set below. Writes <out_dir>/<spec>-<variant>.json and shots/.
"""
import shutil, subprocess, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import capture_catch_screens  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
# Picked by reading each page's source (the notebook lists why): modal overlays, then inline panels.
DEFAULT = [
    "invoicing/w3-dialogs", "invoicing/w15-carbon", "invoicing/w5-shadcn", "triage/w4-primer-react", "triage/w5-shadcn",
    "triage/w9-atlassian", "inventory/v2-count-mode-dialog",
    "inventory/v10-full-stocktake", "triage/w1-tabs-side-panel=aside.panel", "invoicing/w16-carbon-sidepanel=aside.w16-side",
    "invoicing/w20-draft-detail-then-edit=.inline-panel",
]


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    out = Path(sys.argv[1]).resolve()
    if (ROOT / "runs") in out.parents:
        raise SystemExit("refusing to write under runs/")
    out.mkdir(parents=True, exist_ok=True)
    for item in sys.argv[2:] or DEFAULT:
        page, _, extra = item.partition("=")
        spec, v = page.split("/")
        ws = capture_catch_screens.build(spec, v)
        if ws is None:
            continue
        try:
            cmd = ["node", str(ROOT / "harness" / "measure_inline_dialogs.mjs"), str(ws), str(out / f"{spec}-{v}.json"), spec,
                   "--detail", "--shots", str(out / "shots" / f"{spec}-{v}")] + (["--extra", extra] if extra else [])
            p = subprocess.run(cmd, cwd=ROOT / "harness", capture_output=True, text=True, timeout=900)
            print(f"== {spec}/{v}\n{p.stdout.strip()}{p.stderr[-400:]}", flush=True)
        finally:
            shutil.rmtree(ws)


if __name__ == "__main__":
    main()
