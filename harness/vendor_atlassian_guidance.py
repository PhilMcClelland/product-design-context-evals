#!/usr/bin/env python3
"""Collect Atlassian's usage guidance for the C1 arms from @atlaskit/ads-mcp, WITHOUT redistributing it.

Proposed addition to harness/vendor_guidance.py (as collect_atlassian); standalone here until reviewed.

Source: the npm package @atlaskit/ads-mcp (Atlassian's official design-system MCP server, Apache-2.0). Its tools
serve structured content bundled in the package; we read two of those bundles directly, no server is run:
  dist/es2019/generated/structured-content/components.js
      the ADS component catalog (ads_search_components / ads_get_all_components). Kept per component: name,
      package, description, status, usageGuidelines, contentGuidelines, accessibilityGuidelines. Dropped: props and
      examples (the component API, which the packages' own TypeScript types already give C1-api), keywords,
      category, Figma references.
  dist/es2019/generated/structured-content/guidelines-structured-content.js
      the foundations bundle (ads_get_guidelines): content/UX writing, messages, colour, spacing, typography,
      tokens, accessibility. Kept as text; layout JSX removed, Do/Don't captions kept as "Do:" / "Don't:" lines,
      links kept. <CodeBlock text={snippet}/> blocks are dropped: the snippet bodies are not in the package.
Only components whose package is a dependency of the scaffold are collected (so the guidance never recommends a
component the agent cannot import). Nothing is rewritten.

Usage: python3 -I vendor_atlassian_guidance.py <extracted ads-mcp package dir> <repo root>
  e.g. npm pack @atlaskit/ads-mcp@3.0.0 in an empty dir, tar xzf, pass .../package
Writes <workdir>/guidance/atlassian/ and <repo>/systems/_guidance/atlassian.sources.json.
"""
import hashlib, json, re, shutil, subprocess, sys, tempfile
from pathlib import Path

SC = "dist/es2019/generated/structured-content"
DUMP = """
const [dir] = process.argv.slice(1);
const c = (await import(dir + '/components.js')).components;
const g = (await import(dir + '/guidelines-structured-content.js')).guidelinesStructuredContent;
process.stdout.write(JSON.stringify({ components: c, guidelines: g }));
"""


def load(pkg: Path):
    # Evaluate the two data modules with node from a neutral cwd (they are plain `export const` literals).
    with tempfile.TemporaryDirectory() as tmp:
        r = subprocess.run(["node", "--input-type=module", "-e", DUMP, str((pkg / SC).resolve())],
                           cwd=tmp, capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


def _tag_end(s, i):
    """Index just past the '>' closing the tag that starts at s[i] ('<'), skipping {...} attribute values."""
    depth, q = 0, None
    while i < len(s):
        ch = s[i]
        if q:
            if ch == q: q = None
        elif ch in "\"'" and depth == 0: q = ch
        elif ch == "{": depth += 1
        elif ch == "}": depth -= 1
        elif ch == ">" and depth == 0: return i + 1
        i += 1
    return i


def _attr(tag, name):
    m = re.search(rf'\b{name}="([^"]*)"', tag)
    return m.group(1) if m else None


def convert(text):
    """MDX-ish foundations text -> markdown. Code fences are left untouched."""
    parts = re.split(r"(^```.*?^```[^\n]*$)", text, flags=re.M | re.S)
    out = []
    for k, part in enumerate(parts):
        if k % 2:
            out.append(part); continue
        s = re.sub(r"^import\s*\{[^}]*\}\s*from\s*'[^']*';?\s*$", "", part, flags=re.M | re.S)
        s = re.sub(r"^import\s[^\n]*from\s*'[^']*';?\s*$", "", s, flags=re.M)
        s = s.replace("{' '}", " ")
        res, i = [], 0
        while i < len(s):
            if s[i] == "<" and re.match(r"</?[A-Za-z]", s[i:i + 3]):
                j = _tag_end(s, i)
                tag = s[i:j]
                name = re.match(r"</?([\w.]+)", tag).group(1)
                closing, selfclosing = tag.startswith("</"), tag.endswith("/>")
                if name == "DoDont" and not closing:
                    if selfclosing:
                        i = j; continue  # image-only example
                    end = s.find("</DoDont>", j)
                    inner = re.sub(r"<[^>]+>", "", s[j:end]); inner = re.sub(r"\s+", " ", inner).strip()
                    if inner:
                        res.append(f"\n- {'Do' if _attr(tag, 'type') == 'do' else 'Don’t'}: {inner}\n")
                    i = end + len("</DoDont>"); continue
                if name in ("Link", "a", "SectionMessageAction") and not closing and not selfclosing:
                    end = s.find(f"</{name}>", j)
                    inner = re.sub(r"\s+", " ", s[j:end]).strip()
                    href = _attr(tag, "href")
                    res.append(f"[{inner}]({href})" if href else inner)
                    i = end + len(f"</{name}>"); continue
                if name == "SectionMessage" and not closing:
                    title = _attr(tag, "title")
                    res.append(f"\n**{title}**\n" if title else "\n")
                elif name in ("b", "strong"): res.append("**")
                elif name in ("em", "i"): res.append("*")
                elif name == "code": res.append("`")
                elif name == "li" and not closing: res.append("\n- ")
                elif name in ("ul", "ol", "p", "h1", "h6", "Text", "Stack") or name[0].isupper(): res.append("\n")
                # img, br and any other tag: dropped
                i = j; continue
            res.append(s[i]); i += 1
        s = "".join(res)
        s = "\n".join(l for l in s.splitlines() if not re.match(r"^\s*(\{[^}]*=>\s*\($|\)\)\}|\],?|\}\s*/?>)\s*$", l))
        s = re.sub(r"^\t+", "", s, flags=re.M)  # JSX indentation would read as a code block
        out.append(s)
    md = "\n".join(l.rstrip() for l in "".join(out).splitlines())
    md = re.sub(r"\n[ \t]+(- )", r"\n\1", md)
    md = re.sub(r"(- (?:Do|Don’t): [^\n]*)\n\n+(?=- (?:Do|Don’t): )", r"\1\n", md)  # one Do/Don't list per grid
    return re.sub(r"\n{3,}", "\n\n", md).strip() + "\n"


def bullets(xs):
    return "".join(f"- {x}\n" for x in xs)


def main():
    pkg, root = Path(sys.argv[1]), Path(sys.argv[2]).resolve()
    meta = json.loads((pkg / "package.json").read_text())
    assert meta["name"] == "@atlaskit/ads-mcp" and meta["license"] == "Apache-2.0", meta.get("license")
    installed = set(json.loads((root / "systems/atlassian/scaffold/package.json").read_text())["dependencies"])
    data = load(pkg)
    out = Path.home() / "<workdir>" / "guidance" / "atlassian"
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    files, skipped = {}, set()

    def write(rel, text, source):
        p = out / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)
        files[rel] = {"source": source, "sha256": hashlib.sha256(text.encode()).hexdigest()}

    index = ["# Atlassian usage guidance", "",
             "Atlassian's published guidance on when to use each component and how its foundations (content, "
             "messages, colour, spacing, typography, tokens, accessibility) work. Read only the pages your task needs.", "",
             "## Components: what each is for, when to use it, how to write for it, and accessibility", ""]
    by_pkg = {}
    for c in data["components"]:
        if c["package"] in installed:
            by_pkg.setdefault(c["package"], []).append(c)
        else:
            skipped.add(c["package"])
    for package in sorted(by_pkg):
        short = package.split("/")[1]
        md = [f"# {short} (`{package}`)", ""]
        for c in by_pkg[package]:
            md += [f"## {c['name']}", ""]
            if c.get("description"): md += [c["description"], ""]
            if c.get("status") and c["status"] != "general-availability": md += [f"Status: {c['status']}", ""]
            for key, head in (("usageGuidelines", "Usage guidelines"), ("contentGuidelines", "Content guidelines"),
                              ("accessibilityGuidelines", "Accessibility guidelines")):
                if c.get(key): md += [f"### {head}", "", bullets(c[key])]
        write(f"components/{short}.md", re.sub(r"\n{3,}", "\n\n", "\n".join(md)).strip() + "\n",
              f"{SC}/components.js ({package})")
        index.append(f"- [{short}](components/{short}.md): {', '.join(c['name'] for c in by_pkg[package])}")
    index += ["", "## Foundations: writing, messages, visual design, tokens, accessibility", ""]
    seen = set()
    for n, g in enumerate(data["guidelines"]):
        slug = re.sub(r"[^a-z0-9]+", "-", g["keywords"][0].lower()).strip("-")
        assert slug not in seen, slug
        seen.add(slug)
        md = convert(g["content"])
        h = re.search(r"^#{1,3} (.+)$", md, re.M)
        title = h.group(1).strip() if h and md.lstrip().startswith("#") else g["keywords"][0].capitalize()
        write(f"foundations/{slug}.md", md, f"{SC}/guidelines-structured-content.js (entry {n})")
        index.append(f"- [{title}](foundations/{slug}.md): {', '.join(g['keywords'][:6])}")
    (out / "index.md").write_text("\n".join(index) + "\n")
    files["index.md"] = {"source": "(generated index)", "sha256": hashlib.sha256((out / "index.md").read_bytes()).hexdigest()}
    integrity = subprocess.run(["npm", "view", f"@atlaskit/ads-mcp@{meta['version']}", "dist.integrity"],
                               capture_output=True, text=True).stdout.strip()
    manifest = {"system": "atlassian",
                "repo": f"https://registry.npmjs.org/@atlaskit/ads-mcp/-/ads-mcp-{meta['version']}.tgz",
                "package": f"@atlaskit/ads-mcp@{meta['version']}", "integrity": integrity,
                "licence": "Apache-2.0",
                "collected_by": "harness/vendor_atlassian_guidance.py",
                "local_copy": "<workdir>/guidance/atlassian/ (not in the repo)",
                "not_collected": sorted(skipped),
                "files": dict(sorted(files.items()))}
    (root / "systems" / "_guidance" / "atlassian.sources.json").write_text(json.dumps(manifest, indent=1) + "\n")
    print(f"{len(files)} files, {sum((out / k).stat().st_size for k in files) // 1024} KB -> {out}; "
          f"skipped packages not in the scaffold: {sorted(skipped)}")


if __name__ == "__main__":
    main()
