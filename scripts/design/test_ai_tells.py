#!/usr/bin/env python3
"""Worked examples for ai_tells.py's copy checks on Markdown (run: python3 -I test_ai_tells.py). Exits 1 on failure.

The first two are a design owner's catches (2026-12-17), verbatim. When a reviewer flags AI-sounding copy the check
missed, add their words here with the rule that should catch them, then widen or add a rule until this passes.
Expected rule names are written by hand, never recomputed from the rules.
"""
import subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
HITS = {
    "Demo: same brief, two builds.": "paired-slogan",
    "One spec, three systems.": "paired-slogan",
    "**Demo, not part of the results.** Sonnet built both pages.": "label-disclaimer",
    "The left build saved it; the right one asked first.": "mirrored-clauses",
    "Waiting isn't a priority; it's a decision.": "not-x-but-y",
    "It shows the state it's given, not a guess.": "x-not-y-ending",
    "The pilot — and this matters — was small.": "em-dash",
    "It was fast—very fast—and cheap.": "em-dash",
    "We leverage a robust harness.": "hype-word",
    "It's worth noting that ties are dropped.": "throat-clear",
    "The result: nobody preferred it.": "colon-reveal",
    "It works seamlessly with your tools.": "hedge-copy",
}
CLEAN = [
    "Someone typed 300 for a shelf of 30 and pressed Save. The build with the semantics stopped to check the number.",
    "Both builds pass every brief rule.",
    "```\nsame brief, two builds\n```",
    "> The left build saved it; the right one asked first.",
    "Run `same x, two y` as a test.",
    "See [the guide](https://example.com/a—b).",
    'Kaelig: "Off-brand code looks fine in review — and ships."',
    'A reviewer called it “same brief, two builds”.',
    "| Work in progress | <skeletons> | — | Loops only while running |",
    "The client is a script tag. No SDK, no build step.",
    "One launcher, one pin per note, at most one toast.",
    "On a public page with no key, one visitor can fill the store.",
    "| Elevation | raised parts, the preview |",
    "Increased density—more apps in the same window.",
]


def run(text):
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "doc.md"
        f.write_text(text + "\n")
        out = subprocess.run([sys.executable, "-I", str(HERE / "ai_tells.py"), str(f)], capture_output=True, text=True).stdout
    return [l.split()[1].rstrip(":") for l in out.splitlines() if l.startswith("CONCERN")]


bad = [(t, r, got) for t, r in HITS.items() if r not in (got := run(t))]
bad += [(t, "clean", got) for t in CLEAN if (got := run(t))]
for b in bad:
    print("MISMATCH", b)
if bad:
    sys.exit(1)
print(f"OK: {len(HITS)} copy tells caught in Markdown, {len(CLEAN)} clean lines left alone")
