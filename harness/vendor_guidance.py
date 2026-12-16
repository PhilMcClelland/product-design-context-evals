#!/usr/bin/env python3
"""Collect a design system's published usage guidance for the C1 arms, WITHOUT redistributing it (Phil, 2026-12-15).

The converted text lives outside the repo (<workdir>/guidance/<system>/); the repo keeps only this script and a
citation manifest (systems/_guidance/<system>.sources.json): source repo/URL, commit, licence, and the sha256 of every
converted file, so the exact inputs can be re-collected and verified. prepare.py copies from the local collection and
checks it against the manifest's hashes before placing it in a workspace.

Usage: python3 -I harness/vendor_guidance.py <system> <checkout of the source repo>
  carbon : github.com/carbon-design-system/carbon-website (Apache-2.0; archived 2026-09-30)
           src/pages/components/*/usage.mdx  and  src/pages/patterns/**/*.mdx
The text is the system's own; nothing is rewritten: layout JSX, images and demos are removed, Do/Don't captions are kept
as "Do:" / "Don't:" lines, links are made local. An index.md lists every page with the page's own description.
"""
import hashlib, json, re, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = {
    "primer": {"repo": "https://github.com/primer/design", "licence": "MIT",
               "converter": "primer"},
    "carbon": {"repo": "https://github.com/carbon-design-system/carbon-website", "licence": "Apache-2.0",
               "sections": {"components": ("src/pages/components", "usage.mdx",
                                           "Components: what each is for, when to use it, and when not to"),
                            "patterns": ("src/pages/patterns", "*.mdx",
                                         "UI patterns: forms, dialogs, empty states, loading, notifications, read-only, filtering, search")}},
}


def front_matter(text):
    m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    if not m:
        return {}, text
    meta, key = {}, None
    for line in m.group(1).splitlines():
        if re.match(r"^\S[^:]*:", line):
            key, _, v = line.partition(":")
            key = key.strip(); meta[key] = v.strip().strip("'\"")
        elif key and line.startswith(" "):  # folded continuation
            meta[key] = (meta[key] + " " + line.strip()).strip()
    return meta, text[m.end():]


JSX_DROP = re.compile(r"^</?(Row|Column|AnchorLinks?|StorybookDemo|GifPlayer|Video|ResourceCard|MdxIcon|ColorPalette|"
                      r"ImageGallery|ImageGalleryImage|ArtDirection|Aside|div|span|img|figure|Tabs|Tab|Title|"
                      r"InlineNotification|UnorderedList|ListItem|StructuredList\w*|PageDescription|A11yStatus|DoDontRow|"
                      r"StatusIndicatorTable|Tag|A|Caption|DoDont)\b")


def convert(text):
    meta, body = front_matter(text)
    out, in_code, skipping = [], False, False
    for line in body.splitlines():
        s = line.strip()
        if s.startswith("```"):
            in_code = not in_code; out.append(line); continue
        if in_code:
            out.append(line); continue
        if skipping:  # inside a multi-line JSX opening tag
            if s.endswith(">"):
                skipping = False
            continue
        if re.match(r"^(import|export) ", s):
            continue
        m = re.match(r'^<DoDont\b[^>]*type="(do|dont)"[^>]*caption="([^"]*)"', s)
        if m:
            out.append(("Do: " if m.group(1) == "do" else "Don't: ") + m.group(2)); continue
        if re.match(r"^</?AnchorLinks?\b", s):  # the page's own table of contents: section names only
            continue
        if JSX_DROP.match(s):
            inner = re.sub(r"<[^>]+>", "", s).strip()
            if inner and not s.startswith("</") and s.endswith(">") is False:
                pass
            if not s.endswith(">") and not s.endswith("/>"):
                skipping = True
            elif inner:
                out.append(inner)
            continue
        if re.match(r"^!\[[^\]]*\]\([^)]*\)$", s):  # images
            continue
        line = re.sub(r"<[A-Z][^>]*/>", "", line)
        line = re.sub(r"\s*<br\s*/?>\s*", "; ", line).rstrip("; ").rstrip() if "<br" in line else line
        line = re.sub(r"</?cite>", "", line)
        line = re.sub(r"\]\(/(components|patterns)/([^)#\s]+?)/?(#[^)]*)?\)", lambda m: f"](../{m.group(1)}/{m.group(2).split('/')[0]}.md{m.group(3) or ''})", line)
        out.append(line)
    md = re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip() + "\n"
    title = meta.get("title", "")
    return title, meta.get("description", ""), f"# {title}\n\n" + (f"{meta['description']}\n\n" if meta.get("description") else "") + md


def collect_primer(src: Path):
    """Primer uses harness/vendor_primer_guidelines.py's converter, written to the local collection, then cited."""
    out = Path.home() / "<workdir>" / "guidance" / "primer"
    subprocess.run([sys.executable, "-I", str(ROOT / "harness" / "vendor_primer_guidelines.py"), str(src), str(out)], check=True)
    for extra in ("SOURCE_SHA", "LICENSE-primer-design.md"):
        (out / extra).unlink(missing_ok=True)
    sha = subprocess.run(["git", "-C", str(src), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    files = {p.relative_to(out).as_posix(): {"sha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(out.rglob("*.md"))}
    manifest = {"system": "primer", "repo": SOURCES["primer"]["repo"], "commit": sha, "licence": "MIT",
                "collected_by": "harness/vendor_guidance.py (converter: harness/vendor_primer_guidelines.py)",
                "local_copy": "<workdir>/guidance/primer/ (not in the repo)", "files": files}
    (ROOT / "systems" / "_guidance" / "primer.sources.json").write_text(json.dumps(manifest, indent=1) + "\n")
    print(f"{len(files)} files -> {out}; manifest systems/_guidance/primer.sources.json")


def main():
    system, src = sys.argv[1], Path(sys.argv[2]).resolve()
    if system == "primer":
        return collect_primer(src)
    cfg = SOURCES[system]
    out = Path.home() / "<workdir>" / "guidance" / system
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    sha = subprocess.run(["git", "-C", str(src), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    index = [f"# {system.capitalize()} usage guidance", "",
             f"{system.capitalize()}'s published guidance on when to use each component and how its UI patterns work. "
             "Read only the pages your task needs.", ""]
    files = {}
    for section, (base, pattern, heading) in cfg["sections"].items():
        index += [f"## {heading}", ""]
        for f in sorted((src / base).rglob(pattern)):
            rel = f.relative_to(src / base)
            name = rel.parts[0] if section == "components" else (rel.parent.name if rel.name == "index.mdx" and rel.parent.name else rel.stem)
            title, desc, md = convert(f.read_text(errors="replace"))
            dest = out / section / f"{name}.md"
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(md)
            files[f"{section}/{name}.md"] = {"source": f"{base}/{rel.as_posix()}", "sha256": hashlib.sha256(md.encode()).hexdigest()}
            index.append(f"- [{title or name}]({section}/{name}.md){': ' + desc if desc else ''}")
        index.append("")
    (out / "index.md").write_text("\n".join(index))
    files["index.md"] = {"source": "(generated index)", "sha256": hashlib.sha256((out / "index.md").read_bytes()).hexdigest()}
    manifest = {"system": system, "repo": cfg["repo"], "commit": sha, "licence": cfg["licence"],
                "collected_by": "harness/vendor_guidance.py", "local_copy": f"<workdir>/guidance/{system}/ (not in the repo)",
                "files": files}
    (ROOT / "systems" / "_guidance" / f"{system}.sources.json").write_text(json.dumps(manifest, indent=1) + "\n")
    print(f"{len(files)} files, {sum((out / k).stat().st_size for k in files) // 1024} KB -> {out}; manifest systems/_guidance/{system}.sources.json")


if __name__ == "__main__":
    main()
