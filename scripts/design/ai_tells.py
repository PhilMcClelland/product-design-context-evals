#!/usr/bin/env python3
"""Flag common AI-tell styling in UI source (product-design-context skill, Check step).

Usage:
  ai_tells.py <path> [<path> ...] [--diff <git-range>] [--strict]

Scans .css .scss .svelte .vue .tsx .jsx .ts .js .html files under the given paths for styling and copy tells, and
.md/.mdx files (docs, READMEs, captions, PR text saved to a file) for copy tells only, skipping code blocks, quotes,
inline code and link targets.
With --diff, only lines added in that git range are checked (run inside the repo).
Findings are CONCERNs (exit 0), because a tell can be legitimate when it carries a role.
With --strict, any finding exits 1.
Files with three or more distinct kinds of tell are listed as STACK lines before the summary.
Silence a line by adding the comment `ai-tell: ok <role>` on it.
Skip a whole file (a specimen or token showcase page, where monospace token names are the content)
with `ai-tell: ok-file <role>` in a comment within its first 20 lines.
"""
import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

UI_EXTS = {".css", ".scss", ".svelte", ".vue", ".tsx", ".jsx", ".ts", ".js", ".html"}
MD_EXTS = {".md", ".mdx"}
EXTS = UI_EXTS | MD_EXTS
SKIP_DIRS = {"node_modules", ".git", "dist", "build", "coverage", "htmlcov", ".svelte-kit"}

# (name, regex, why). Patterns are deliberately conservative.
RULES = [
    ("edge-highlight",
     re.compile(r"border-(left|inline-start|top)\s*:\s*([3-9]|\d{2,})px\s+solid|border-(l|s|t)-(\[?[3-9]px\]?|4|8)\b", re.I),
     "thick coloured edge stripe; keep it only if it is the status channel, used consistently"),
    ("caps-label",
     re.compile(r"text-transform\s*:\s*uppercase|\buppercase\b(?=[^\"'`]*\btracking-)|\btracking-(wide|wider|widest)\b[^\"'`]*\buppercase\b", re.I),
     "uppercase label; is this a real abbreviation or key, or an eyebrow?"),
    ("mono-label",
     re.compile(r"font-family\s*:[^;]*\bmono(space)?\b|\bfont-mono\b", re.I),
     "monospace; only for literal code or aligned data (prices, IDs, set codes)"),
    ("gradient-text",
     re.compile(r"background-clip\s*:\s*text|\bbg-clip-text\b|\btext-transparent\b[^\"'`]*\bbg-gradient", re.I),
     "gradient text"),
    ("gradient-decor",
     re.compile(r"\b(from|via|to)-(purple|violet|indigo|fuchsia)-\d{3}\b|linear-gradient\([^)]*(purple|violet|indigo|#8b5cf6|#7c3aed|#6366f1)", re.I),
     "purple/indigo gradient decoration"),
    ("glass",
     re.compile(r"backdrop-filter\s*:\s*blur|\bbackdrop-blur(-\w+)?\b", re.I),
     "glassmorphism blur; use elevation tokens only for real layering"),
    ("sparkle-emoji",
     re.compile("[✨\U0001F680\U0001F389\U0001F525\U0001F4A1⚡]"),
     "sparkle/rocket/party emoji in UI"),
    ("hedge-copy",
     re.compile(r"\b(quietly|seamlessly|effortlessly|supercharge|unlock your|at your fingertips|dive in)\b", re.I),
     "hedging or hype copy"),
    ("fake-liveness",
     re.compile(r"\banimate-(ping|pulse)\b|animation\s*:[^;]*\b(ping|pulse|blink)\b|all systems operational", re.I),
     "pinging/pulsing indicator; is something actually live, or is this decoration?"),
    ("serif-accent",
     re.compile(r"instrument\s*serif|\bfont-serif\b[^\"'`]*\bitalic\b|\bitalic\b[^\"'`]*\bfont-serif\b", re.I),
     "italic serif accent word in a sans headline"),
    ("beam-border",
     re.compile(r"conic-gradient\(|\bshimmer\b|\bborder-beam\b", re.I),
     "rotating conic border or shimmer sweep; motion with no state change"),
    ("fake-proof",
     re.compile(r"\bsarah chen\b|trusted by (innovative|leading) teams|it'?s not just (a|an|the)?\s*\w+\s*[,—–-]+\s*it'?s", re.I),
     "generated social proof or 'not just X, it's Y' copy"),
    ("placeholder-copy",
     re.compile(r"\blorem ipsum\b|\b(item)(\s+item){2,}\b", re.I),
     "placeholder text left in shipped UI or diagrams"),
]

# Copy tells that only make sense in prose (Markdown). Added 2026-12-17 from a design owner's catches on README
# captions ("same brief, two builds"; "The left build saved it; the right one asked first."): each catch is a worked
# example in test_ai_tells.py, so a miss becomes a test before it becomes a rule.
PROSE_RULES = [
    # a contrast between two counts ("same brief, two builds"); plain repeated lists ("no SDK, no build step") are fine
    ("paired-slogan", re.compile(r"\b(same|one|two|three)\s+\w+,\s+(?!\1\b)(two|three|one|different|many)\s+\w+\b", re.I),
     "number/sameness slogan (\"same brief, two builds\"): say what happened"),
    ("mirrored-clauses", re.compile(r"\b(the|this|one)\s+(left|right|first|second|former|latter|old|new)\b[^.;]{3,80}[;,]\s+(the|this|that)\s+(other|left|right|second|latter|new|old)\b", re.I),
     "mirrored contrast (\"the left …; the right one …\"): state the one fact that matters"),
    ("not-x-but-y", re.compile(r"\b(isn't|is not|wasn't|not)\s+(just\s+|only\s+|merely\s+)?(a|an|the|about)?\s*\w+(\s\w+)?[,;]\s+(it's|it is|but|it was)\b", re.I),
     "\"not X, it's Y\" reframe: say Y"),
    ("x-not-y-ending", re.compile(r",\s+not\s+(a|an|the)\s+\w+[.!]", re.I),
     "\"…, not a Y.\" tagline ending"),
    # a label with a qualifier tacked on ("Demo, not part of the results."): say the fact plainly instead
    ("label-disclaimer", re.compile(r"(^|\*\*|\.\s)\s*[A-Z]\w*(\s\w+){0,2},\s+not\s+[^.!?]{2,40}[.!]"),
     "label + \"not X\" disclaimer: here's a thing, it's not that other thing"),
    # A chain (two or more in one line) is the tell; a single em dash is house style for many writers.
    ("em-dash", re.compile(r"(?<!\|)\s?—\s?(?!\|).*\S\s?—"),
     "em-dash chain: two or more in one line; break it into sentences"),
    ("hype-word", re.compile(r"\b(delve|leverag\w*|robust|pivotal|crucial|tapestry|testament|landscape|realm|elevat(e|es|ed|ing)\b|empower\w*|game.?changer|cutting.edge|holistic)\b", re.I),
     "inflated vocabulary"),
    ("throat-clear", re.compile(r"\b(it'?s worth noting|here'?s the thing|here'?s what you need to know|let'?s dive|at its core|in today'?s|the key (takeaway|insight) is)\b", re.I),
     "throat-clearing opener: announce less, say it"),
    ("colon-reveal", re.compile(r"^(The (result|answer|catch|twist|kicker|upshot)|Bottom line|Spoiler):\s", re.I),
     "colon reveal"),
]
COPY_RULES = {"hedge-copy", "fake-proof", "placeholder-copy", "sparkle-emoji"}  # UI rules that also apply to prose


def prose_lines(lines):
    """Markdown lines with code, block quotes, quoted text, inline code and link targets removed (they're not our prose)."""
    fence = False
    for f, i, l in lines:
        if l.strip().startswith(("```", "~~~")):
            fence = not fence
            continue
        if fence or l.lstrip().startswith(">"):
            continue
        # Direct quotes are someone else's words and stay unaltered, so they're never flagged.
        l = re.sub(r'"[^"\n]*"|“[^”\n]*”', '""', re.sub(r"`[^`]*`", "", re.sub(r"\]\([^)]*\)", "]", l)))
        yield f, i, l


def rules_for(f):
    if Path(f).suffix in MD_EXTS:
        return [r for r in RULES if r[0] in COPY_RULES] + PROSE_RULES
    return RULES


STACK_KINDS = 3  # distinct tell kinds in one file before it is reported as a stack

ALLOW = re.compile(r"ai-tell:\s*ok", re.I)
ALLOW_FILE = re.compile(r"ai-tell:\s*ok-file", re.I)
_skip = {}


def file_opted_out(f):
    if f not in _skip:
        try:
            head = Path(f).read_text(errors="ignore").splitlines()[:20]
        except OSError:
            head = []
        _skip[f] = any(ALLOW_FILE.search(l) for l in head)
    return _skip[f]


def files_under(paths):
    for p in map(Path, paths):
        if p.is_file() and p.suffix in EXTS:
            yield p
        elif p.is_dir():
            # Prune skipped dirs while walking: rglob("*") would descend all of node_modules first.
            for root, dirs, names in os.walk(p):
                dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
                for name in sorted(names):
                    if os.path.splitext(name)[1] in EXTS:
                        yield Path(root, name)


def added_lines(rng, paths):
    out = subprocess.run(["git", "diff", "-U0", rng, "--", *paths], capture_output=True, text=True).stdout
    cur, ln = None, 0
    for line in out.splitlines():
        if line.startswith("+++ "):
            cur = line[6:] if line.startswith("+++ b/") else None
        elif line.startswith("@@"):
            m = re.search(r"\+(\d+)", line)
            ln = int(m.group(1)) if m else 0
        elif line.startswith("+") and cur and Path(cur).suffix in EXTS:
            yield cur, ln, line[1:]
            ln += 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("paths", nargs="+")
    ap.add_argument("--diff")
    ap.add_argument("--strict", action="store_true")
    a = ap.parse_args()

    if a.diff:
        lines = added_lines(a.diff, a.paths)
    else:
        def gen():
            for f in files_under(a.paths):
                try:
                    for i, l in enumerate(f.read_text(errors="ignore").splitlines(), 1):
                        yield str(f), i, l
                except OSError:
                    pass
        lines = gen()

    lines = list(lines)
    md = [x for x in lines if Path(x[0]).suffix in MD_EXTS]
    lines = [x for x in lines if Path(x[0]).suffix not in MD_EXTS] + list(prose_lines(md))
    counts, n, per_file = {}, 0, {}
    for f, i, l in lines:
        if ALLOW.search(l) or len(l) > 2000 or file_opted_out(f):
            continue
        for name, rx, why in rules_for(f):
            if rx.search(l):
                n += 1
                counts[name] = counts.get(name, 0) + 1
                per_file.setdefault(f, {}).setdefault(name, 0)
                per_file[f][name] += 1
                print(f"CONCERN {name}: {f}:{i}: {l.strip()[:140]}  # {why}")
    # One tell proves little; several kinds stacked in one file is the signature of
    # unreviewed generated UI (adapted from the "stack" in Brad Frost's vibe-killer).
    # Report the stacks.
    stacks = sorted(((f, k) for f, k in per_file.items() if len(k) >= STACK_KINDS),
                    key=lambda fk: (-len(fk[1]), fk[0]))
    for f, k in stacks:
        kinds = ", ".join(f"{name} {c}" for name, c in sorted(k.items()))
        print(f"STACK {len(k)} kinds: {f} ({kinds})")
    summary = ", ".join(f"{k} {v}" for k, v in sorted(counts.items())) or "none"
    print(f"{n} possible AI tells ({summary}). Each must carry a role, or be cut; mark real ones with `ai-tell: ok <role>`.")
    return 1 if (a.strict and n) else 0


if __name__ == "__main__":
    sys.exit(main())
