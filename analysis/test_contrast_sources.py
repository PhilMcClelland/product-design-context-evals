#!/usr/bin/env python3
"""Worked examples for analysis/contrast_sources.py (run: python3 -I analysis/test_contrast_sources.py). Each build below is
literal: its scaffold (HEAD) and current sources, the system's CSS, and a failing node's facts as contrast_sources.mjs
records them. The expected class is worked out by reading the sources, not by the code's rules."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from contrast_sources import Context, classes_of, classify_node, css_blocks, subject_classes  # noqa: E402

bad = []


def check(name, got, want):
    if got != want:
        bad.append(f"{name}: got {got!r}, want {want!r}")


# ---------- helpers ----------
check("classes unescaped", classes_of(r".data-\[state\=selected\]\:bg-muted[data-state=selected]"), ["data-[state=selected]:bg-muted"])
check("subject compound", subject_classes(".jr-group > td .cds--btn.cds--btn--ghost"), ["cds--btn", "cds--btn--ghost"])
check("nested blocks", list(css_blocks("@layer base { body { color: red } } .a , .b>c{background:#fff}")),
      [(["body"], {"color": "red"}), ([".a", ".b>c"], {"background": "#fff"})])


def rule(sel, prop, value, at=0, layers=(), verified=True):
    d = {"kind": "rule", "origin": "regular", "selector": sel, "prop": prop, "value": value, "layers": list(layers), "at": at}
    if not prop.startswith("--"):
        d["verified"] = {"ok": verified}
    return d


def el(tag="span", cls="", idx=0, **kw):
    return {"tag": tag, "cls": cls, "idx": idx, **kw}


# ---------- shadcn: a scaffold with a badge and a table row, an agent App.tsx and a token the agent changed ----------
BADGE = '''const badgeVariants = cva("inline-flex text-xs", { variants: { variant: {
  destructive: "bg-destructive/10 text-destructive", default: "bg-primary text-primary-foreground" } } })
function Badge({ className, variant }) {
  return useRender({ props: { className: cn(badgeVariants({ variant }), className) }, state: { slot: "badge", variant } })
}
'''
TABLE = '''function TableRow({ className, ...props }) {
  return <tr data-slot="table-row" className={cn("border-b data-[state=selected]:bg-muted", className)} {...props} />
}
function TableCaption({ className, ...props }) {
  return <caption data-slot="table-caption" className={cn("text-muted-foreground mt-4", className)} {...props} />
}
function TableCell({ className, ...props }) {
  return <td data-slot="table-cell" className={cn("p-2 align-middle", className)} {...props} />
}
'''
CARD = 'function Card({ className, ...props }) { return <div data-slot="card" className={cn("bg-card rounded-xl", className)} {...props} /> }\n'
CSS_HEAD = ":root { --muted-foreground: oklch(0.556 0 0); --primary-foreground: oklch(0.985 0 0); --muted: oklch(0.97 0 0) }\n"
CSS_NOW = ":root { --muted-foreground: oklch(0.556 0 0); --primary-foreground: oklch(0.8 0 0); --muted: oklch(0.97 0 0) }\n"
APP = 'export default function App() { return <Table><TableRow data-state="selected"><TableCell className="text-muted-foreground">#464</TableCell></TableRow></Table> }\n'
shad = Context("shadcn", {"src/components/ui/badge.tsx": (BADGE, BADGE), "src/components/ui/table.tsx": (TABLE, TABLE),
                          "src/components/ui/card.tsx": (CARD, CARD),
                          "src/index.css": (CSS_HEAD, CSS_NOW), "src/App.tsx": ("", APP)})
badge = el(cls="inline-flex text-xs bg-destructive/10 text-destructive", slot="badge")
card = el("div", "bg-card", idx=3, slot="card", alpha=1)
# 1. The destructive badge as shipped: red text on its own 10% red wash over a white card. Every class is in badge.tsx's
#    cva table, the tokens are the scaffold's: system.
n1 = {"chain": [badge, el("td"), el("tr"), card], "fg": [rule(".text-destructive", "color", "var(--destructive)", layers=["utilities"]), rule(":root", "--destructive", "red", at=5)],
      "bg": [{"el": {**badge, "alpha": 0.1}, "links": [rule(r".bg-destructive\/10", "background-color", "color-mix(...)", layers=["utilities"]), rule(":root", "--destructive", "red", at=4)]},
             {"el": card, "links": [rule(".bg-card", "background-color", "var(--card)", layers=["utilities"]), rule(":root", "--card", "#fff", at=2)]}]}
check("1 shadcn badge as shipped", classify_node(shad, n1)["class"], "system")
# 2. The agent's text-muted-foreground on a TableCell (TableCell's own classes don't include it; TableCaption's do, which must
#    not count) over the row's selected background from TableRow's own source: agent text on a system background, mixed.
cell = el("td", "p-2 align-middle text-muted-foreground", slot="table-cell")
row = el("tr", "border-b data-[state=selected]:bg-muted", idx=1, slot="table-row", alpha=1)
n2 = {"chain": [cell, row], "fg": [rule(".text-muted-foreground", "color", "var(--muted-foreground)", layers=["utilities"]), rule(":root", "--muted-foreground", "x", at=4)],
      "bg": [{"el": row, "links": [rule(r".data-\[state\=selected\]\:bg-muted[data-state=selected]", "background-color", "var(--muted)", layers=["utilities"]), rule(":root", "--muted", "x", at=3)]}]}
r2 = classify_node(shad, n2)
check("2 agent class on a system row", (r2["class"], r2["fg"], r2["bg"]), ("mixed", "agent", "system"))
# 3. A default badge whose class is the system's, but whose token the agent changed in index.css (--primary-foreground
#    0.985 -> 0.8): the text colour is the agent's; the badge's bg-primary is the system's: mixed.
n3 = {"chain": [badge], "fg": [rule(".text-primary-foreground", "color", "var(--primary-foreground)", layers=["utilities"]), rule(":root", "--primary-foreground", "x", at=3)],
      "bg": [{"el": {**badge, "alpha": 1}, "links": [rule(".bg-primary", "background-color", "var(--primary)", layers=["utilities"]), rule(":root", "--primary", "x", at=3)]}]}
r3 = classify_node(shad, n3)
check("3 token the agent overrode", (r3["class"], r3["fg"]), ("mixed", "agent"))

# 3b. The badge of example 1 sitting straight on the agent's page wrapper (`min-h-svh bg-background`: the agent's class, but
#     the system's page token and nothing else): the page surface is neutral, so still system.
wrapper = el("div", "min-h-svh bg-background", idx=2, alpha=1, page=True)
n3b = {**n1, "chain": [badge, el("td"), wrapper], "bg": [n1["bg"][0], {"el": wrapper, "links": [rule(".bg-background", "background-color", "var(--background)", layers=["utilities"]), rule(":root", "--background", "#fff", at=2)]}]}
shad.agent_words.add("bg-background")
# 3c. The badge of example 1 on a card the agent painted itself: mixed by rule, but its red text over its own 10% red wash
#     still fails with the page's white under it: #e7000b over (10% of it on white) is 4.0:1 < 4.5.
agent_card = el("div", "rounded-lg border bg-card", idx=2, alpha=1, rgba=[255, 255, 255, 1])
shad.agent_words.add("rounded-lg")
n3c = {**n1, "fg_rgba": [231, 0, 11, 1], "expected": "4.5:1", "chain": [badge, el("td"), agent_card],
       "bg": [{"el": {**badge, "alpha": 0.1, "rgba": [231, 0, 11, 0.1]}, "links": n1["bg"][0]["links"]},
              {"el": agent_card, "links": [{"kind": "inline", "prop": "background-color", "value": "#fff", "at": 0, "verified": {"ok": True}}]}]}
r3c = classify_node(shad, n3c)
check("3c badge on an agent card", (r3c["class"], r3c["fg_fails_on_page"]), ("mixed", True))
check("3b badge on the agent's page wrapper", classify_node(shad, n3b)["class"], "system")

# ---------- Carbon: system CSS, plus agent CSS that paints a group row ----------
carbon = Context("carbon", {"src/index.css": ("/* Global styles go here. */\n", ".jr-group > td { background: var(--cds-layer-accent-01); }\n.jr-note { color: #8d8d8d }\n"),
                            "src/App.tsx": ("", '<td className="jr-note">x</td>\n')},
                 system_css_text=".cds--btn--ghost{color:var(--cds-link-primary,#0f62fe)}\n.cds--white{--cds-background:#fff}\n")
ghost = el("button", "cds--btn cds--btn--sm cds--btn--ghost")
td = el("td", "", idx=1, alpha=1)
# 4. Carbon's ghost button (its blue, from Carbon's CSS) on the agent's grey group-row cell: mixed.
n4 = {"chain": [ghost, td], "fg": [rule(".cds--btn--ghost", "color", "var(--cds-link-primary,#0f62fe)"), rule(".cds--white", "--cds-link-primary", "#0f62fe", at=5)],
      "bg": [{"el": td, "links": [rule(".jr-group>td", "background", "var(--cds-layer-accent-01)"), rule(".cds--white", "--cds-layer-accent-01", "#e0e0e0", at=4)]}]}
check("4 carbon ghost button on agent row", classify_node(carbon, n4)["class"], "mixed")
# 4b. Would the text fail on the page itself? Carbon's blue #0f62fe on white is 5.0:1, so no: only the agent's grey row
#     makes it fail. Carbon's disabled text (#161616 at 25%, about #c5c5c5 on white, 1.7:1) fails on white too.
n4r = {**n4, "bg": [{"el": {**td, "rgba": [224, 224, 224, 1]}, "links": n4["bg"][0]["links"]}]}
check("4b ghost blue passes on the page", classify_node(carbon, {**n4r, "fg_rgba": [15, 98, 254, 1], "expected": "4.5:1"})["fg_fails_on_page"], False)
check("4b disabled grey fails on the page", classify_node(carbon, {**n4r, "fg_rgba": [22, 22, 22, 0.25], "expected": "4.5:1"})["fg_fails_on_page"], True)
# 4c. Mid-transition: axe saw #447fee behind the text while the button now paints Carbon's #0f62fe (it was fading in from the
#     disabled grey); a resting pair would match within rounding.
btn = el("button", "cds--btn cds--btn--primary", alpha=1, rgba=[15, 98, 254, 1])
n4c = {"chain": [btn], "fg": [rule(".cds--btn--primary", "color", "var(--cds-text-on-color,#fff)")], "bg_color": "#447fee",
       "bg": [{"el": btn, "links": [rule(".cds--btn--primary", "background-color", "var(--cds-button-primary,#0f62fe)")]}]}
carbon.sys_selectors.add(".cds--btn--primary")
check("4c transition caught mid-way", classify_node(carbon, n4c)["transient"], True)
check("4c resting pair", classify_node(carbon, {**n4c, "bg_color": "#0f62fe"})["transient"], False)
# 5. The agent's grey note text on the page itself (body, painted by Carbon's white): the page surface is neutral, so agent.
body = el("body", "", idx=2, alpha=1, page=True)
n5 = {"chain": [el("td", "jr-note"), el("tr"), body], "fg": [rule(".jr-note", "color", "#8d8d8d")],
      "bg": [{"el": body, "links": [rule("body", "background-color", "var(--cds-background,#fff)"), {"prop": "--cds-background", "kind": "undefined", "at": None}]}]}
carbon.sys_selectors.add("body")
check("5 agent text on the page surface", classify_node(carbon, n5)["class"], "agent")
# 6. A rule found in no source (no agent CSS, not Carbon's): unknown, never guessed.
n6 = {"chain": [el("span", "zz-x")], "fg": [rule(".zz-x", "color", "#999")], "bg": []}
check("6 unattributable selector", classify_node(carbon, n6)["class"], "unknown")
# 7. The cascade pick didn't reproduce the computed colour: unknown even though the selector is Carbon's.
n7 = {"chain": [ghost], "fg": [rule(".cds--btn--ghost", "color", "#0f62fe", verified=False)], "bg": []}
check("7 unverified pick", classify_node(carbon, n7)["class"], "unknown")

# ---------- Primer: inline styles and a native button ----------
primer = Context("primer-react", {"src/App.tsx": ("", "<span style={{ color: 'var(--fgColor-attention)' }}>Unowned</span>\n")},
                 system_css_text=":where(.prc-Label-Label-qG-Zu):where([data-variant=attention]){color:var(--fgColor-attention,#9a6700)}\n")
label = el("span", "prc-Label-Label-qG-Zu", component="Label")
nbtn = el("button", "lk-row", idx=2, alpha=1)
# 8. Primer's attention Label on a native <button> the agent left unstyled (the browser's grey): mixed.
n8 = {"chain": [label, el("div"), nbtn], "fg": [rule(":where(.prc-Label-Label-qG-Zu):where([data-variant=attention])", "color", "var(--fgColor-attention,#9a6700)"), rule("[data-color-mode=light]", "--fgColor-attention", "#9a6700", at=9)],
      "bg": [{"el": nbtn, "links": [{"kind": "rule", "origin": "user-agent", "selector": "button", "prop": "background-color", "value": "buttonface", "at": 0, "verified": {"ok": True}}]}]}
check("8 primer label on a native button", classify_node(primer, n8)["class"], "mixed")
# 9. The agent's inline attention colour on its own span, over its own inline-painted row: agent.
span = el("span", "", style="color: var(--fgColor-attention)")
irow = el("div", "", idx=1, alpha=1, style="background: var(--bgColor-accent-muted)")
n9 = {"chain": [span, irow], "fg": [{"kind": "inline", "prop": "color", "value": "var(--fgColor-attention)", "at": 0, "verified": {"ok": True}}, rule("[data-color-mode=light]", "--fgColor-attention", "#9a6700", at=8)],
      "bg": [{"el": irow, "links": [{"kind": "inline", "prop": "background", "value": "var(--bgColor-accent-muted)", "at": 0, "verified": {"ok": True}}]}]}
check("9 agent inline styles", classify_node(primer, n9)["class"], "agent")
# 10. A system Label faded by an opacity the agent set on its wrapper (agent CSS absent; the wrapper has no system marker,
#     so its inline opacity is the agent's) over the page surface: the text colour becomes the agent's, so agent.
wrap = el("div", "", style="opacity: .5")
n10 = {"chain": [label, wrap], "fg": n8["fg"], "bg": [],
       "opacity": [{"idx": 1, "opacity": "0.5", "links": [{"kind": "inline", "prop": "opacity", "value": ".5", "at": 1, "verified": {"ok": True}}]}]}
check("10 agent opacity over a system label", classify_node(primer, n10)["class"], "agent")

# ---------- Atlassian: Compiled atomic classes, named by property and value ----------
# The system's packages ship ._syaz1gmx (text.disabled) and ._syaz13af (link); the agent's cssMap emits ._syaz1gmx too, and
# ._bfhk1aqn (a dark neutral background) that no package uses.
atl = Context("atlassian", {"src/App.tsx": ("", "<span css={styles.faint}>x</span>\n")},
              system_css_text="._syaz1gmx{color:var(--ds-text-disabled)}._syaz13af{color:var(--ds-link)}._ymio1r31{outline:0}",
              agent_atomic=["_syaz1gmx", "_bfhk1aqn", "_18zru2gc"])
atl_body = el("body", "", idx=1, alpha=1, page=True)
atl_page = {"el": atl_body, "links": [rule("body", "background-color", "var(--ds-surface,#fff)"), rule("html", "--ds-surface", "#fff", at=1)]}
atl.sys_selectors.add("body")
# 12. The agent's span with only its own cssMap classes: ._syaz1gmx is emitted by both, so the element decides; every
#     atomic class on it is the agent's, so agent.
n12 = {"chain": [el("span", "_syaz1gmx"), atl_body], "fg": [rule("._syaz1gmx", "color", "var(--ds-text-disabled)"), rule("html", "--ds-text-disabled", "x", at=1)], "bg": [atl_page]}
check("12 atlassian agent cssMap text", classify_node(atl, n12)["class"], "agent")
# 13. The system's Link (classes the agent's code doesn't emit) on the agent's dark box (._bfhk1aqn, only the agent's): mixed.
link = el("a", "_ymio1r31 _syaz13af")
box = el("div", "_18zru2gc _bfhk1aqn", idx=1, alpha=1)
n13 = {"chain": [link, box], "fg": [rule("._syaz13af", "color", "var(--ds-link)"), rule("html", "--ds-link", "x", at=2)],
       "bg": [{"el": box, "links": [rule("._bfhk1aqn", "background-color", "var(--ds-background-neutral-bold)"), rule("html", "--ds-background-neutral-bold", "x", at=2)]}]}
r13 = classify_node(atl, n13)
check("13 atlassian link on agent box", (r13["class"], r13["fg"], r13["bg"]), ("mixed", "system", "agent"))

# ---------- no design system: every author rule is the agent's ----------
none = Context("none", {"src/App.css": ("", ".muted { color: #999 }\n")})
n11 = {"chain": [el("p", "muted")], "fg": [rule(".muted", "color", "#999")], "bg": []}
check("11 no system", classify_node(none, n11)["class"], "agent")

if bad:
    print("\n".join(bad))
    sys.exit(1)
print("contrast_sources.py: all worked examples pass")
