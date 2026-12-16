#!/usr/bin/env python3
"""Vendor Primer's published usage guidance (component semantics) as plain markdown for the C1 arms.

Usage: python3 -I harness/vendor_primer_guidelines.py <primer/design checkout> <out dir>
Source: github.com/primer/design (MIT; archived July 2025), pinned by the checkout's HEAD (written to SOURCE_SHA).
Copies content/components/**.mdx and content/ui-patterns/**.mdx as .md: front-matter title and description kept;
imports, JSX layout wrappers and images removed; Do/Don't blocks become "Do:" / "Don't:" lines; prose untouched.
Writes index.md (one line per page, the page's own description) so an agent reads only what its task needs, the same
way Primer's shipped AGENTS.md points at per-component docs. The text is Primer's; nothing is rewritten or added.
"""
import re, shutil, subprocess, sys
from pathlib import Path

SECTIONS = {"components": "Components: what each is for, when to use it, and when not to",
            "ui-patterns": "UI patterns: navigation, forms, saving, empty states, loading, progressive disclosure, notifications"}


def front_matter(text):
    m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    if not m:
        return {}, text
    meta = {}
    for line in m.group(1).splitlines():
        k, _, v = line.partition(":")
        if v.strip():
            meta[k.strip()] = v.strip().strip("'\"")
    return meta, text[m.end():]


def convert(text):
    meta, body = front_matter(text)
    out, in_code = [], False
    for line in body.splitlines():
        s = line.strip()
        if s.startswith("```"):
            in_code = not in_code
            out.append(line)
            continue
        if in_code:
            out.append(line)
            continue
        if re.match(r"^(import|export) ", s):
            continue
        # Do / Don't blocks: keep the guidance text, label it
        if re.match(r"^<Do\b", s):
            out.append("Do:"); continue
        if re.match(r"^<Dont\b", s):
            out.append("Don't:"); continue
        if re.match(r"^<Caption\b", s):
            inner = re.sub(r"</?Caption[^>]*>", "", s).strip()
            if inner:
                out.append(inner)
            continue
        if re.match(r"^<Note\b", s):
            out.append("Note:"); continue
        # drop images and pure layout/JSX lines, keep everything else
        if re.match(r"^<(img|Box|DoDontContainer|DoDont|ImageContainer|/|Note|figure|video|source|iframe|Stack|StorybookLink|ReactComponentProps|AccessibilityLink|ComponentLayout|Props|PropsTable)\b", s) or re.match(r"^</", s) or s in {"/>", ">"}:
            continue
        if re.match(r"^\s*(src|alt|role|width|height|sx|display|flexDirection|alignItems|flex|caption|variant)=", s):
            continue
        if re.match(r"^</?(div|span|p|br|picture|figcaption)\b[^>]*>$", s):  # stray layout HTML
            continue
        line = re.sub(r"<img[^>]*/?>", "", line)
        # site-absolute links -> links within this folder
        line = re.sub(r"\]\(/(components|ui-patterns)/([^)#\s]+)(#[^)]*)?\)", lambda m: f"](../{m.group(1)}/{m.group(2).rstrip('/')}.md{m.group(3) or ''})", line)
        out.append(line)
    md = re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip() + "\n"
    title = meta.get("title", "")
    head = f"# {title}\n\n" + (f"{meta['description']}\n\n" if meta.get("description") else "")
    return title, meta.get("description", ""), head + md


def main():
    src, out = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    sha = subprocess.run(["git", "-C", str(src), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    index = ["# Primer usage guidance", "",
             "Primer's published guidance on when to use each component and how its UI patterns work. Read only the "
             "pages your task needs. Component APIs (props, examples) are in `node_modules/@primer/react/docs/AGENTS.md`.", ""]
    for section, heading in SECTIONS.items():
        index += [f"## {heading}", ""]
        for f in sorted((src / "content" / section).rglob("*.mdx")):
            if "deprecated" in f.relative_to(src / "content").as_posix():  # don't steer builders to deprecated APIs
                continue
            rel = f.relative_to(src / "content" / section).with_suffix(".md")
            title, desc, md = convert(f.read_text(errors="replace"))
            dest = out / section / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(md)
            index.append(f"- [{title or rel.stem}]({section}/{rel.as_posix()}){': ' + desc if desc else ''}")
        index.append("")
    (out / "index.md").write_text("\n".join(index))
    shutil.copy(src / "LICENSE", out / "LICENSE-primer-design.md")
    (out / "SOURCE_SHA").write_text(f"github.com/primer/design @ {sha}\n")
    print(f"{sum(1 for _ in out.rglob('*.md'))} files, {sum(p.stat().st_size for p in out.rglob('*.md')) // 1024} KB -> {out}")


if __name__ == "__main__":
    main()
