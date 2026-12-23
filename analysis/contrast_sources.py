#!/usr/bin/env python3
"""Where colour-contrast failures come from: attribute each failing node's colours to the design system or to the agent
(exploratory; docs/notebook/2026-12-23-contrast-failure-sources.md). Reads the facts harness/contrast_sources.mjs collects
(the winning CSS declaration for the text colour, each background layer and any opacity, with every var() resolved) and
the build's sources, and decides who wrote each declaration.

Per node the result is one of:
  system   both colours come from the system's own stylesheet, tokens or component markup (the agent changed nothing)
  agent    the failing pair is the agent's: its CSS, inline style, a class it added, a token it overrode, a native element it
           left unstyled; a browser or page-canvas default on the other side is neutral
  mixed    one colour is the system's, the other the agent's (the system's text on a background the agent set)
  unknown  a declaration could not be attributed, or the cascade pick didn't reproduce the computed colour
(`default`, both colours from the browser's defaults, is kept apart; it needs no system at all.)

Who wrote a declaration (`link_source`), in order:
  - no declaration anywhere (initial value) -> default; a user-agent rule -> default on <html>/<body>, else the element's owner
    (a native <button> the agent placed keeps the browser's grey: the agent's);
  - inline style or presentational attribute -> the element's owner, unless the agent's own source sets that inline property;
  - a custom property (token) -> agent if the agent's CSS or source declares it, else system;
  - a rule the agent's CSS added (same selector and property, absent from the scaffold) -> agent;
  - a utility class (Tailwind's `utilities` layer): system if the element is a system component (data-slot) whose own source
    file uses that class, else agent if the agent's source uses it, else system if any system component file does;
  - a selector found in the system's CSS (node_modules of its packages, plus the scaffold's own CSS) -> system;
  - any class of the selector in the agent's source -> agent; anything else -> unknown.
  - Atlassian's Compiled atomic classes (`._syaz1gmx`, named by property and value, so both sides can emit the same one):
    agent if only the agent's own files emit it (compiled with the workspace's Compiled), system if only the system's
    packages do, the element's owner if both.
Owner of an element: system if it carries the system's component marker (Carbon `cds--` class, Primer `prc-` class or
data-component, shadcn data-slot, Atlassian `data-ds--` attribute, or Atlassian atomic classes not all the agent's), else
agent.
"""
import json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLASSES = ("system", "agent", "mixed", "unknown", "default")
# node_modules globs that hold each system's shipped CSS
SYSTEM_CSS = {
    "carbon": ["@carbon/styles/css/styles.css"],
    "primer-react": ["@primer/react/dist/**/*.css", "@primer/primitives/dist/css/**/*.css"],
    "primer-tokens-html": ["@primer/primitives/dist/css/**/*.css"],
    "shadcn": ["shadcn/dist/**/*.css", "tw-animate-css/dist/*.css", "tailwindcss/*.css", "@fontsource-variable/**/*.css"],
    "atlassian": ["@atlaskit/**/*.css", "@compiled/**/*.css"],
    "none": [],
}
CSS_EXT = {".css", ".scss"}
ATOMIC = re.compile(r"_[a-z0-9]{8}")
CODE_EXT = {".tsx", ".ts", ".jsx", ".js"}


# ---------- CSS text helpers ----------
def norm(sel: str) -> str:
    return re.sub(r"[\s\"']", "", sel or "")


def unescape(ident: str) -> str:
    ident = re.sub(r"\\([0-9a-fA-F]{1,6})\s?", lambda m: chr(int(m.group(1), 16)), ident)
    return re.sub(r"\\(.)", r"\1", ident)


def classes_of(sel: str) -> list[str]:
    """Class names in a selector, unescaped (Tailwind's `.hover\\:bg-muted\\/50` -> `hover:bg-muted/50`)."""
    return [unescape(m) for m in re.findall(r"\.((?:\\[0-9a-fA-F]{1,6}\s?|\\.|[\w-])+)", sel or "")]


def subject_classes(sel: str) -> list[str]:
    """Classes of the last compound selector (the element the rule styles)."""
    parts = re.split(r"(?<!\\)[\s>+~]+(?![^(]*\))", (sel or "").strip())
    return classes_of(parts[-1] if parts else "")


def split_top(s: str, sep=",") -> list[str]:
    out, depth, cur = [], 0, ""
    for ch in s:
        depth += ch in "([" and 1 or 0
        depth -= ch in ")]" and 1 or 0
        if ch == sep and depth == 0:
            out.append(cur)
            cur = ""
        else:
            cur += ch
    return out + [cur]


def css_blocks(text: str):
    """Innermost rule blocks of a stylesheet as (selector list, declarations): nested @media/@layer bodies included."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    for m in re.finditer(r"([^{};]+)\{([^{}]*)\}", text):
        sels = [norm(x) for x in split_top(m.group(1).strip()) if x.strip()]
        decls = {}
        for d in m.group(2).split(";"):
            if ":" in d:
                k, v = d.split(":", 1)
                decls[k.strip()] = norm(v)
            elif d.strip().startswith("@apply"):
                decls["@apply"] = d.strip()
        yield sels, decls


def literal_tokens(code: str) -> set[str]:
    """Class-name candidates in source code: every token between whitespace, quotes, backticks, braces, parentheses and
    commas. Splitting the whole text (rather than pairing quotes) keeps an apostrophe in JSX text ("aren't") from
    shifting every later string; the extra tokens (identifiers, words) never look like a class a rule styles."""
    return {t for t in re.split(r"[\s\"'`{}(),;]+", code) if t}


# ---------- the build's sources ----------
class Context:
    """What the agent wrote and what the system ships, for one build.
    files: {path: (head_text or None, current_text)} for every source file under src/ (None: the agent added it)."""

    def __init__(self, system: str, files: dict, system_css_text: str = "", agent_atomic=()):
        self.system = system
        self.agent_atomic = set(agent_atomic)  # Compiled atomic classes the agent's own files emit (harness/compiled_classes.mjs)
        cli_ui = lambda p, head: system == "shadcn" and head is None and p.startswith("src/components/ui/")
        self.agent_decls, self.agent_apply, self.agent_props = set(), set(), set()
        self.agent_words, self.slot_words, self.component_words = set(), {}, set()
        head_css = []
        for p, (head, cur) in sorted(files.items()):
            ext = Path(p).suffix
            if ext in CSS_EXT:
                if head is not None:
                    head_css.append(head)
                old = {(s, k, v) for sels, d in css_blocks(head or "") for s in sels for k, v in d.items()}
                for sels, d in css_blocks(cur):
                    for s in sels:
                        for k, v in d.items():
                            if (s, k, v) in old:
                                continue
                            if k == "@apply":
                                self.agent_apply.add(s)
                            else:
                                self.agent_decls.add((s, k))
                                if k.startswith("--"):
                                    self.agent_props.add(k)
            elif ext in CODE_EXT:
                if cli_ui(p, head):  # added by the shadcn CLI: the system's component, not the agent's code
                    self._component(cur)
                    continue
                if p.startswith("src/components/ui/") and head is not None and system == "shadcn":
                    self._component(head)
                old = set((head or "").splitlines())
                added = "\n".join(line for line in cur.splitlines() if line not in old)
                self.agent_words |= literal_tokens(added)
                # CSS the agent wrote inside a component (a <style> template string): its rules count as the agent's CSS
                for sels, d in css_blocks(added):
                    for sel in sels:
                        for k in d:
                            if k == "@apply":
                                self.agent_apply.add(sel)
                            else:
                                self.agent_decls.add((sel, k))
                                if k.startswith("--"):
                                    self.agent_props.add(k)
                self.agent_props |= set(re.findall(r"['\"](--[\w-]+)['\"]\s*:", added))
                self.agent_props |= set(re.findall(r"setProperty\(\s*['\"](--[\w-]+)", added))
                self.agent_inline = getattr(self, "agent_inline", "") + added
        self.agent_inline = getattr(self, "agent_inline", "")
        self.sys_selectors, self.sys_classes = set(), set()
        for text in [system_css_text, *head_css] if system != "none" else []:
            for sels, _ in css_blocks(text):
                for s in sels:
                    self.sys_selectors.add(s)
                    self.sys_classes.update(classes_of(s))

    def _component(self, text: str):
        """A system component file: each slot (data-slot="x", or Base UI's `slot: "x"`) gets the class tokens of the
        top-level declaration that renders it, plus those of any declaration it names (a cva() variants table)."""
        self.component_words |= literal_tokens(text)
        chunks = re.split(r"(?m)^(?=(?:export\s+)?(?:default\s+)?(?:function|const|let)\s+\w+)", text)
        named = {}
        for c in chunks:
            m = re.match(r"(?:export\s+)?(?:default\s+)?(?:function|const|let)\s+(\w+)", c)
            if m:
                named[m.group(1)] = c
        for c in chunks:
            slots = re.findall(r"(?:data-slot=\{?|\bslot:\s*)[\"']([\w-]+)[\"']", c)
            if not slots:
                continue
            toks = literal_tokens(c)
            for name, body in named.items():
                if body is not c and re.search(rf"\b{name}\b", c):
                    toks |= literal_tokens(body)
            for slot in slots:
                self.slot_words.setdefault(slot, set()).update(toks)

    # ----- ownership and declarations -----
    def owner(self, el: dict) -> str:
        cls = (el.get("cls") or "").split()
        data = el.get("data") or []
        marked = {
            "carbon": any(c.startswith(("cds--", "bx--")) for c in cls),
            "primer-react": any(c.startswith("prc-") for c in cls) or bool(el.get("component")),
            "shadcn": bool(el.get("slot")),
            "atlassian": any(d.startswith("data-ds--") for d in data),
        }.get(self.system, False)
        if self.system == "atlassian" and not marked:
            atoms = [c for c in cls if ATOMIC.fullmatch(c)]
            marked = bool(atoms) and not all(c in self.agent_atomic for c in atoms)
        return "system" if marked else "agent"

    def inline_is_agent(self, prop: str) -> bool:
        camel = re.sub(r"-(\w)", lambda m: m.group(1).upper(), prop)
        return bool(re.search(rf"\b({re.escape(camel)}|['\"]{re.escape(prop)}['\"])\s*:", self.agent_inline))

    def link_source(self, link: dict, el: dict | None) -> tuple[str, str]:
        """(source, reason) for one declaration in a resolved chain; el is the element holding it (None if unknown)."""
        kind, prop = link.get("kind"), link.get("prop") or ""
        el = el or {}
        if kind == "undefined":
            return "skip", "var() undefined: its fallback applies"
        if kind == "none":
            return "default", "no declaration (initial value)"
        if kind in ("inline", "attr"):
            if self.owner(el) == "agent":
                return "agent", f"{kind} style on the agent's element"
            if kind == "inline" and self.inline_is_agent(prop):
                return "agent", "inline style the agent's source sets"
            return "system", f"{kind} style set by the system's component"
        if link.get("origin") == "user-agent":
            if el.get("tag") in ("html", "body"):
                return "default", "browser default on the page"
            return self.owner(el), "browser default on a native element"
        if link.get("origin") not in ("regular", None):
            return "unknown", f"origin {link.get('origin')}"
        if self.system == "none":
            return "agent", "no design system: every author rule is the agent's"
        sel = norm(link.get("selector") or "")
        if prop.startswith("--"):
            if prop in self.agent_props:
                return "agent", "token the agent declares"
            return "system", "system token"
        if (sel, prop) in self.agent_decls or sel in self.agent_apply:
            return "agent", "rule in the agent's CSS"
        if (prop == "background-color" and (sel, "background") in self.agent_decls) or (prop == "background" and (sel, "background-color") in self.agent_decls):
            return "agent", "rule in the agent's CSS"
        subj = subject_classes(link.get("selector") or "")
        if "utilities" in (link.get("layers") or []) and subj:
            tok = subj[0]
            slot = el.get("slot")
            if slot and tok in self.slot_words.get(slot, set()):
                return "system", f"class from the {slot} component's own source"
            if tok in self.agent_words:
                return "agent", "utility class the agent added"
            if tok in self.component_words:
                return "system", "utility class from a system component"
            return "unknown", "utility class found in no source"
        if self.system == "atlassian" and subj and all(ATOMIC.fullmatch(c) for c in subj):
            # a Compiled atomic class is named by property and value: the system and the agent can emit the same one
            c = subj[0]
            in_a, in_s = c in self.agent_atomic, c in self.sys_classes
            if in_a and not in_s:
                return "agent", "atomic class only the agent's code emits"
            if in_s and not in_a:
                return "system", "atomic class only the system's packages emit"
            if in_a and in_s:
                return self.owner(el), "atomic class both emit: the element's owner"
            return "unknown", "atomic class found in no source"
        if sel in self.sys_selectors:
            return "system", "selector in the system's CSS"
        cls = classes_of(link.get("selector") or "")
        if cls and all(c in self.sys_classes for c in cls):
            return "system", "every class of the selector is the system's"
        if any(c in self.agent_words for c in cls):
            return "agent", "class the agent's source uses"
        return "unknown", "selector found in no source"


def combine(sources: list[str]) -> str:
    s = [x for x in sources if x != "skip"]
    if "agent" in s:
        return "agent"
    if "unknown" in s:
        return "unknown"
    if "system" in s:
        return "system"
    return "default"


def chain_source(ctx: Context, links: list, chain: list) -> tuple[str, list]:
    """Source of one resolved property: agent if any link is the agent's (its rule, or a token it overrode)."""
    why, srcs = [], []
    for ln in links:
        if ln.get("verified") is not None and not ln["verified"].get("ok"):
            srcs.append("unknown")
            why.append("cascade pick doesn't reproduce the computed value")
            continue
        at = ln.get("at")
        el = chain[at] if isinstance(at, int) and at < len(chain) else None
        s, r = ctx.link_source(ln, el)
        srcs.append(s)
        why.append(r)
    return combine(srcs), why


def page_token(links: list, why: list) -> bool:
    """The page painted with nothing but the system's own tokens (`bg-background`, `var(--cds-background)`): the agent named
    the system's page colour, so the surface is the system's default even though the rule is the agent's."""
    first = (links[0].get("value") or "") if links else ""
    return bool(re.fullmatch(r"\s*var\(--[\w-]+(,[^()]*)?\)\s*", first)) and all(w in ("system token", "var() undefined: its fallback applies") for w in why[1:])


def blend(fg, bg):
    a = fg[3] if len(fg) > 3 else 1
    return tuple(fg[i] * a + bg[i] * (1 - a) for i in range(3))


def ratio(c1, c2):
    def lum(c):
        ch = [x / 255 for x in c]
        ch = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in ch]
        return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
    hi, lo = sorted((lum(c1), lum(c2)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def classify_node(ctx: Context, node: dict) -> dict:
    chain = node.get("chain") or []
    fg_src, fg_why = chain_source(ctx, node.get("fg") or [], chain)
    op = [chain_source(ctx, o["links"], chain) for o in node.get("opacity") or []]
    if op:
        fg_src = combine([fg_src] + [s for s, _ in op])
    # background: the closest painter that is opaque, and every translucent one above it
    layers = []
    for b in node.get("bg") or []:
        el = b["el"]
        own_chain = [el]  # links' `at` index the painter's own chain; only the painter itself is in the facts
        src, why = chain_source(ctx, b["links"], own_chain + chain[el["idx"] + 1:] if el.get("idx", -1) >= 0 else own_chain)
        if el.get("page") and (src in ("system", "default") or page_token(b["links"], why)):
            src = "default"  # the page's own surface in the system's page colour: neutral, like the browser canvas
        layers.append((src, why, el))
        if el.get("alpha", 1) >= 1 and not el.get("image"):
            break
    if any(el.get("image") for _, _, el in layers):
        bg_src = "unknown"
    else:
        bg_src = combine([s for s, _, _ in layers]) if layers else "default"
    pair = {fg_src, bg_src}
    if "unknown" in pair:
        cls = "unknown"
    elif pair <= {"agent", "default"} and "agent" in pair:
        cls = "agent"
    elif pair <= {"system", "default"} and "system" in pair:
        cls = "system"
    elif pair == {"agent", "system"}:
        cls = "mixed"
    else:
        cls = "default"
    # Would the system's own colours fail without the agent's background? Replace every agent layer (and whatever is
    # under it) with the page's background: the text over the system's own translucent layers (a badge's wash) on the page.
    page = next((b["el"] for b in node.get("bg") or [] if b["el"].get("page") and b["el"].get("alpha", 1) >= 1), None)
    base = tuple(page["rgba"][:3]) if page and page.get("rgba") else (255, 255, 255)
    fails_on_page = None
    if node.get("fg_rgba") and node.get("expected") and all(el.get("rgba") for _, _, el in layers):
        own = []
        for src, _, el in layers:
            if src == "agent":
                break
            own.append(el["rgba"])
        for c in reversed(own):  # furthest first
            base = blend(c, base)
        fails_on_page = ratio(blend(node["fg_rgba"], base), base) < float(str(node["expected"]).split(":")[0])
    # Mid-transition: axe's background (taken first) differs from the painters' colours read a moment later, so the pair axe
    # failed was a frame of an animation (a button fading from disabled to enabled), not a resting state.
    transient = None
    hexbg = node.get("bg_color") or ""
    if re.fullmatch(r"#[0-9a-fA-F]{6}", hexbg) and all(el.get("rgba") for _, _, el in layers):
        now = (255, 255, 255)
        for _, _, el in reversed(layers):
            now = blend(el["rgba"], now)
        axe = tuple(int(hexbg[i:i + 2], 16) for i in (1, 3, 5))
        transient = max(abs(a - b) for a, b in zip(axe, now)) > 12
    return {"class": cls, "fg": fg_src, "bg": bg_src, "fg_fails_on_page": fails_on_page, "transient": transient, "fg_why": fg_why, "bg_why": [w for _, w, _ in layers],
            "in_system_component": any(ctx.owner(e) == "system" for e in chain[:3])}


# ---------- building a Context ----------
_SYS_CACHE = {}


def system_css(system: str, node_modules: Path) -> str:
    lock = node_modules.parent / "package-lock.json"
    key = (system, lock.read_bytes() if lock.exists() else str(node_modules))
    if key not in _SYS_CACHE:
        parts = []
        for g in SYSTEM_CSS.get(system, []):
            for f in sorted(node_modules.glob(g)):
                if f.is_file() and f.stat().st_size < 8_000_000 and ".min." not in f.name:
                    parts.append(f.read_text(errors="replace"))
        _SYS_CACHE.clear()
        _SYS_CACHE[key] = "\n".join(parts)
    return _SYS_CACHE[key]


def files_from_git(ws: Path) -> dict:
    """{path: (HEAD text or None, current text)} for src/, read-only (git ls-tree / git show; the index isn't touched)."""
    run = lambda *a: subprocess.run(["git", *a], cwd=ws, capture_output=True, text=True).stdout
    head = [p for p in run("ls-tree", "-r", "--name-only", "HEAD", "src").splitlines()]
    cur = [str(p.relative_to(ws)) for p in (ws / "src").rglob("*") if p.is_file() and p.suffix in CSS_EXT | CODE_EXT]
    out = {}
    for p in sorted(set(head) | set(cur)):
        if Path(p).suffix not in CSS_EXT | CODE_EXT:
            continue
        h = run("show", f"HEAD:{p}") if p in head else None
        c = (ws / p).read_text(errors="replace") if (ws / p).exists() else ""
        out[p] = (h, c)
    return out


def files_from_scaffold(ws: Path, system: str) -> dict:
    """Validation pages: HEAD is the system's scaffold (systems/<system>/scaffold), current is the built page's src/."""
    scaffold = ROOT / "systems" / system / "scaffold"
    out = {}
    for p in (ws / "src").rglob("*"):
        if p.is_file() and p.suffix in CSS_EXT | CODE_EXT:
            rel = str(p.relative_to(ws))
            h = scaffold / rel
            out[rel] = (h.read_text() if h.exists() else None, p.read_text(errors="replace"))
    return out


def agent_atomic_classes(ws: Path, files: dict) -> list:
    """Atlassian only: compile the agent's changed component files with the workspace's Compiled and list the atomic classes
    they emit (harness/compiled_classes.mjs; run from the workspace so Babel finds its plugins)."""
    changed = [str(ws / p) for p, (h, c) in files.items() if Path(p).suffix in CODE_EXT and h != c and (ws / p).exists()]
    if not changed:
        return []
    out = subprocess.run(["node", str(ROOT / "harness" / "compiled_classes.mjs"), str(ws), *changed], cwd=ws,
                         capture_output=True, text=True, timeout=600)
    res = json.loads(out.stdout or '{"classes": [], "errors": {"all": "no output"}}')
    if res["errors"]:
        print(f"compiled_classes: {len(res['errors'])} file(s) failed: {list(res['errors'].values())[:1]}", file=sys.stderr)
    return res["classes"]


def make_context(system: str, ws: Path, files: dict) -> Context:
    atoms = agent_atomic_classes(ws, files) if system == "atlassian" else []
    return Context(system, files, system_css(system, ws / "node_modules"), atoms)


def classify_facts(ctx: Context, facts: dict) -> dict:
    """Per state, each failing node's class, plus the totals; facts is contrast_sources.mjs's output."""
    states, counts = {}, {c: 0 for c in CLASSES}
    for sid, st in facts.get("states", {}).items():
        res = []
        for n in st.get("nodes", []):
            if n.get("error"):
                r = {"class": "unknown", "error": n["error"]}
            else:
                r = classify_node(ctx, n)
                r.update(ratio=n.get("ratio"), fg_color=n.get("fg_color"), bg_color=n.get("bg_color"))
            counts[r["class"]] += 1
            res.append(r)
        states[sid] = {"reached": st.get("reached"), "nodes": res}
    return {"counts": counts, "nodes": sum(counts.values()), "states": states}


if __name__ == "__main__":
    # Usage: python3 -I analysis/contrast_sources.py <facts.json> <workspace> <system>   (a build workspace with git history)
    facts, ws, system = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), sys.argv[3]
    ctx = make_context(system, ws, files_from_git(ws))
    print(json.dumps(classify_facts(ctx, facts), indent=1))
