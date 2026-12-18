#!/usr/bin/env python3
"""Check a repo's design-context docs (layer 2 of the product-design-context skill).

Usage:
  check_design_context.py <design-context-dir> [--repo <repo-root>] [--surfaces-file NAME] [--ack] [--ui <dir>]

Checks:
  - product model, surfaces and canonical files exist (case-insensitive names)
  - each product-model primitive (## section) has a Representations entry
  - each canonical entry (## section, except Candidates) has Problem, When and Source
  - every `path` named on a Source line, or in Candidates, exists under the repo
  - every `path:line` citation in any .md file of the dir points at an existing file and a line within it (warning)
  - counts `(inferred)` reasons (info)
  - with --ui <dir>: words the product model's Glossary says not to use, found in UI copy: JSX text (across lines),
    label/title/placeholder/aria-label/alt props, and locale JSON values; not imports, classNames or i18n keys (warning).
    Glossary lines the check can't read are reported too.
  - notes a surfaces file with no Grammar or Phases section (info)
  - drift: each canonical entry's Source code is fingerprinted in <dir>/.canonical-fingerprints.json; when the code
    changes, the entry is reported as possibly out of date until someone checks it and runs with --ack (warning).
    Adapted from check:design-system by Kapil Gowru and Mathieu Legault at Fern (https://buildwithfern.com/post/rhizome-design-system, 2026-12-15).
Exits 1 if there are errors (warnings alone exit 0).
"""
import argparse
import os
import re
import sys
from pathlib import Path

NAMES = {
    "product model": ["product-model.md"],
    "surfaces": ["surfaces.md"],
    "canonical": ["canonical.md"],
}


def find(d: Path, names):
    lower = {p.name.lower(): p for p in d.iterdir() if p.is_file()}
    for n in names:
        if n.lower() in lower:
            return lower[n.lower()]
    return None


def sections(text):
    """Yield (heading, body) for each '## ' section."""
    parts = re.split(r"^## +(.+)$", text, flags=re.M)
    for i in range(1, len(parts), 2):
        yield parts[i].strip(), parts[i + 1]


def paths_in(line):
    out = []
    for m in re.findall(r"`([^`]+)`", line):
        p = m.split("#")[0].split(":")[0].strip()
        if "/" in p or re.search(r"\.[a-z]{1,5}$", p):
            out.append(p)
    return out


def is_glossary(heading):
    return heading.lower().startswith("glossary")


def glossary_banned(text):
    """{not-word (lower): term} from the Glossary's '- **Term**: meaning. *Not*: a, b' lines, and the bullet lines it couldn't read."""
    banned, unread = {}, []
    body = next((b for h, b in sections(text) if is_glossary(h)), "")
    for line in body.splitlines():
        if not line.strip().startswith("- **") or "<Term>" in line:
            continue
        m = re.match(r"\s*-\s*\*\*(.+?)\*\*.*?\*Not\*\s*:\s*(.+)$", line)
        if not m:
            unread.append(line)
            continue
        for w in re.split(r"[,;]", m.group(2)):
            w = w.strip().strip(".").strip()
            if w and not w.startswith("<"):
                banned[w.lower()] = m.group(1)
    return banned, unread


def word_pattern(words):
    alts = []
    for w in sorted(words, key=len, reverse=True):
        forms = {re.escape(w) + "(?:s|es)?"}
        if w.endswith("y"):
            forms.add(re.escape(w[:-1]) + "ies")
        alts.extend(forms)
    return re.compile(r"\b(" + "|".join(alts) + r")\b", re.I)


UI_SUFFIXES = (".tsx", ".jsx", ".ts", ".js", ".vue", ".svelte", ".html")
TEXT_PROP = re.compile(r"""\b(?:label|title|placeholder|aria-label|alt|helperText|description)\s*=\s*\{?\s*(["'`])(.*?)\1""", re.S)
JSX_TEXT = re.compile(r"(?<![=\-])>([^<>{}]+)<")


def ui_copy(code):
    """(offset, text) for what people read: JSX text nodes (across lines) and text props. Not imports, classNames, keys."""
    code = re.sub(r"/\*.*?\*/", lambda m: " " * len(m.group(0)), code, flags=re.S)
    code = re.sub(r"(?m)(^|[\s;])//[^\n]*", lambda m: m.group(1) + " " * (len(m.group(0)) - len(m.group(1))), code)
    out = [(m.start(1), m.group(1)) for m in JSX_TEXT.finditer(code) if re.search(r"[A-Za-z]", m.group(1))]
    out += [(m.start(2), m.group(2)) for m in TEXT_PROP.finditer(code)]
    return out


def json_strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for v in node.values():
            yield from json_strings(v)
    elif isinstance(node, list):
        for v in node:
            yield from json_strings(v)


def ui_hits(ui, banned):
    """(file, line, word, term) for every Not word in UI copy under `ui`, including locale JSON values."""
    if not banned:
        return []
    import json
    rx, hits = word_pattern(banned), []
    for f in sorted(ui.rglob("*")):
        if not f.is_file() or "node_modules" in f.parts:
            continue
        text = f.read_text(errors="ignore")
        if f.suffix in UI_SUFFIXES:
            for off, t in ui_copy(text):
                for m in rx.finditer(t):
                    hits.append((f, text.count("\n", 0, off + m.start()) + 1, m.group(0), lookup(banned, m.group(1))))
        elif f.suffix == ".json" and any(part in ("locales", "locale", "i18n", "lang", "translations", "messages") for part in f.parts):
            try:
                values = list(json_strings(json.loads(text)))
            except ValueError:
                continue
            for v in values:
                for m in rx.finditer(v):
                    line = next((i for i, l in enumerate(text.splitlines(), 1) if v[:40] in l), 1)
                    hits.append((f, line, m.group(0), lookup(banned, m.group(1))))
    return hits


def lookup(banned, found):
    f = found.lower()
    for cand in (f, f[:-2] if f.endswith("es") else f, f[:-1] if f.endswith("s") else f, f[:-3] + "y" if f.endswith("ies") else f):
        if cand in banned:
            return banned[cand]
    return "?"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dir")
    ap.add_argument("--repo", default=".")
    ap.add_argument("--surfaces-file", help="use this file for surfaces (e.g. GLOSSARY.md)")
    ap.add_argument("--ack", action="store_true", help="record the current fingerprints of every canonical's Source code: "
                    "run after checking that each changed entry still describes its code")
    ap.add_argument("--ui", help="UI source folder to scan for the Glossary's 'Not' words")
    a = ap.parse_args()
    d, repo = Path(a.dir).resolve(), Path(a.repo).resolve()
    errors, warns = [], []
    if not d.is_dir():
        print(f"ERROR: {d} is not a directory")
        return 1
    if a.surfaces_file:
        NAMES["surfaces"] = [a.surfaces_file]

    files = {k: find(d, v) for k, v in NAMES.items()}
    for k, f in files.items():
        if not f:
            errors.append(f"missing {k} file ({' or '.join(NAMES[k])}) in {d}")

    pm = files["product model"]
    if pm:
        prims = [(h, b) for h, b in sections(pm.read_text()) if not h.startswith("<") and not is_glossary(h)]
        if not prims:
            errors.append(f"{pm.name}: no primitives (## sections)")
        for h, b in prims:
            if not re.search(r"representations", b, re.I):
                warns.append(f"{pm.name}: '{h}' has no Representations (list / summary / detail)")
            if not re.search(r"\brules?\b", b, re.I):
                warns.append(f"{pm.name}: '{h}' has no Rules")

    cn = files["canonical"]
    n_entries = 0
    no_fit = []
    canon_src = {}  # entry -> Source paths, for the drift check
    if cn:
        for h, b in sections(cn.read_text()):
            if h.startswith("<"):
                continue
            if h.lower().startswith("candidate"):
                for line in b.splitlines():
                    for p in paths_in(line):
                        if not (repo / p).exists():
                            warns.append(f"{cn.name}: candidate path not found: {p}")
                continue
            n_entries += 1
            if "**How it sits**" not in b:
                no_fit.append(h)
            for field in ("Problem", "When", "Source"):
                if not re.search(rf"\*\*{field}\*\*", b):
                    errors.append(f"{cn.name}: '{h}' missing **{field}**")
            appr = [l for l in b.splitlines() if "**Approved**" in l]
            if not appr:
                warns.append(f"{cn.name}: '{h}' is approved (##) but has no **Approved** line")
            elif not re.search(r'["\u201c].+?["\u201d]', appr[0]):
                warns.append(f"{cn.name}: '{h}' Approved line doesn't quote the owner's words; confirm they approved this pattern by name")
            src_lines = [l for l in b.splitlines() if "**Source**" in l]
            srcs = [p for l in src_lines for p in paths_in(l)]
            canon_src[h] = [p for p in srcs if (repo / p).is_file()]
            if src_lines and not srcs:
                errors.append(f"{cn.name}: '{h}' Source has no `path`")
            for p in srcs:
                if not (repo / p).exists():
                    errors.append(f"{cn.name}: '{h}' source not found: {p} (stale? update or retire the entry)")
        if no_fit:
            print(f"INFO:  {cn.name}: {len(no_fit)} of {n_entries} entries have no **How it sits** line (what the pattern aligns to and shares with its surroundings), so copies may float: {', '.join(no_fit[:4])}{'…' if len(no_fit) > 4 else ''}")
        if n_entries == 0:
            print(f"INFO:  {cn.name}: no approved entries yet. Expected after a bootstrap; ask the design owner to approve the candidates.")

    # Citations anywhere in the design context: a `path:line` whose file is gone, or whose
    # line is past the end of the file, has drifted. (A line that moved but is still in
    # range can't be caught here; the inspection's station 3 samples those by eye.)
    seen, _files = set(), []

    def resolve(p):
        """Docs often cite paths relative to a source folder; accept a unique-enough suffix match."""
        if (repo / p).is_file():
            return [repo / p]
        if not _files:
            # Prune skipped dirs while walking (rglob would walk all of node_modules first),
            # and keep plain strings: Path objects for every file in a big repo cost seconds.
            skip = {"node_modules", ".git", "dist", "build", ".venv", "venv", "coverage"}
            for root, dirs, names in os.walk(repo):
                dirs[:] = sorted(x for x in dirs if x not in skip)
                _files.extend(os.path.join(root, x) for x in sorted(names))
        suffix = "/" + p.lstrip("./")
        return [Path(x) for x in _files if x.endswith(suffix) and os.path.isfile(x)]

    for f in sorted(d.glob("*.md")):
        for n, line in enumerate(f.read_text().splitlines(), 1):
            for m in re.findall(r"`([^`\s]+?):(\d+)(?:-\d+)?`", line):
                p, ln = m[0].split("#")[0], int(m[1])
                if (f.name, p, ln) in seen or not ("/" in p or re.search(r"\.[a-z]{1,5}$", p)):
                    continue
                seen.add((f.name, p, ln))
                targets = resolve(p)
                if not targets:
                    warns.append(f"{f.name}:{n}: cited file not found: {p}")
                else:
                    try:
                        length = max(sum(1 for _ in t.open(errors="ignore")) for t in targets)
                    except OSError:
                        continue
                    if ln > length:
                        warns.append(f"{f.name}:{n}: {p}:{ln} is past the end of the file ({length} lines); the citation has drifted")

    # Drift: a canonical's code changed but nobody re-read its entry. The ack is only as good as the check behind it;
    # a reviewer should read the named entry before accepting one.
    if cn and canon_src:
        import hashlib, json
        fp_file = d / ".canonical-fingerprints.json"
        now = {p: hashlib.sha256((repo / p).read_bytes()).hexdigest()[:16] for ps in canon_src.values() for p in ps}
        if a.ack:
            fp_file.write_text(json.dumps(now, indent=1, sort_keys=True) + "\n")
            print(f"INFO:  acknowledged {len(now)} canonical source files in {fp_file.name}")
        elif not fp_file.exists():
            print(f"INFO:  no {fp_file.name} yet; run with --ack to start the drift check")
        else:
            old = json.loads(fp_file.read_text())
            for h, ps in canon_src.items():
                changed = [p for p in ps if old.get(p) != now[p]]
                if changed:
                    warns.append(f"{cn.name}: '{h}': its code changed since the entry was last acknowledged ({', '.join(changed)}). "
                                 "Check Problem, When and How it sits still describe it, then run with --ack")
    # Ubiquitous language: the Glossary's "Not" words shouldn't appear in what people read.
    if a.ui and pm:
        banned, unread = glossary_banned(pm.read_text())
        for line in unread:
            warns.append(f"{pm.name}: Glossary line has no '*Not*: a, b' list the check can read: {line.strip()[:60]}")
        ui = Path(a.ui) if Path(a.ui).is_absolute() else repo / a.ui
        for f, n, word, term in ui_hits(ui, banned):
            rel = f.relative_to(repo) if f.is_relative_to(repo) else f
            warns.append(f"{rel}:{n}: '{word}' is on the Glossary's Not list for '{term}'")

    sf = files["surfaces"]
    if sf:
        heads = {h.lower() for h, _ in sections(sf.read_text())}
        for want in ("grammar", "phases of work"):
            if not any(h.startswith(want.split()[0]) for h in heads):
                msg = f"{sf.name}: no '{want.capitalize()}' section yet (product-design-context references/grammar-and-phase.md)"
                if want == "grammar":  # conviction 2: without it nothing says how this product draws nested, compared or linked groups
                    warns.append(msg + "; agents will invent how groups sit, e.g. a nested list that ignores its parent's grid")
                else:
                    print(f"INFO:  {msg}")

    # Rules whose reason is a guess. Not an error: a count to watch fall over time.
    inferred = {f.name: len(re.findall(r"\(inferred", f.read_text(), re.I)) for f in sorted(d.glob("*.md"))}
    inferred = {k: v for k, v in inferred.items() if v}
    if inferred:
        total = sum(inferred.values())
        print(f"INFO:  {total} (inferred) reasons ({', '.join(f'{k} {v}' for k, v in inferred.items())}); ask the design owner for the real reason when touching one.")

    for w in warns:
        print("WARN: ", w)
    for e in errors:
        print("ERROR:", e)
    print(f"{'FAIL' if errors else 'OK'}: {len(errors)} errors, {len(warns)} warnings, {n_entries} canonical entries")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
