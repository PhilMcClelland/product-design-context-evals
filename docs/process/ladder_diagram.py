#!/usr/bin/env python3
"""The README's one figure: this round's two questions, the three conditions they compare, and where they sit on the ladder.

Usage: python3 -I docs/process/ladder_diagram.py           writes docs/findings/img/ladder.svg
       python3 -I docs/process/ladder_diagram.py --check   CI: the committed SVG is what this would write now

What's tested when follows docs/prereg.md, "Amendment 2026-12-23c" (item 5: rung 3 is the system's own examples, C2 is
rung 4; the other built conditions are reported as exploratory; later rungs are screened on unrated measures first,
and a rung's authoring is compared only once it shows value), "Amendment 2026-12-24" (H3, C2 vs C1, and H3b, C2 vs
C2-flat, are this round's confirmatory tests; a cheap measure screens only once it agrees with the human picks) and
"Framing, 2026-12-18" (the ladder). The count of other conditions
comes from conditions/*.json, so adding one makes CI fail until this is regenerated. Every rung's status is a word
(THIS ROUND, BUILT, LATER), so colour is never the only cue. PNG: render the SVG at deviceScaleFactor 2.
"""
import html, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "harness"))
import pipeline_view as pv  # noqa: E402

OUT = ROOT / "docs" / "findings" / "img" / "ladder.svg"
INK, MUTED, LINE = "#1f2328", "#59636e", "#6e7781"
NOW, NOW_FILL = "#0969da", "#ddf4ff"  # 5.2:1 on white; text on the fill 4.6:1 or more
BUILT_FILL = "#f6f8fa"
W, LEFT = 900, 24
COMPARED = ("C1", "C2", "C2-flat")
e = html.escape


def wrap(text: str, n: int) -> list[str]:
    out, cur = [], ""
    for w in text.split():
        if cur and len(cur) + 1 + len(w) > n:
            out.append(cur); cur = w
        else:
            cur = (cur + " " + w).strip()
    return out + ([cur] if cur else [])


def text(o, x, y, s, px=15, fill=INK, weight=None, anchor=None, italic=False):
    a = (f' font-weight="{weight}"' if weight else "") + (f' text-anchor="{anchor}"' if anchor else "") + (' font-style="italic"' if italic else "")
    o.append(f'<text x="{x}" y="{y}" font-size="{px}" fill="{fill}"{a}>{e(s)}</text>')


# (rung, practice, status, note, whose practice). status: now / built / later. "after:" = ours follows theirs;
# "closest to:" = ours only approximates it. Sources: docs/prior-art/README.md; mapping: docs/process/methods.md.
RUNGS = [
    (6, "+ checks that feed back into the build", "built", "exploratory (review loop)", "closest to: Kaelig's isolated-critic loops; Fern's design-review agent in CI"),
    (5, "+ designing in the domain model's language before building", "later", "screen, then rate", "after: the skill, by the study's author"),
    (4, "+ the product: domain model plus product examples", "now", "C2 and C2-flat", "after: the skill, by the study's author, drawing on Yesenia Perez-Cruz"),
    (3, "+ the design system's own examples", "later", "next study", "after: Gusto (Jay Johnson), validated copy-ready examples"),
    (2, "+ rationale behind the guidance", "later", "screen, then rate", "closest to: Yesenia Perez-Cruz, \u201cthe reasoning that led to it\u201d"),
    (1, "+ the design system's usage guidance", "now", "C1", "after: each system's published docs; Sam Rose found docs gave most of the gain"),
    (0, "Components only", "built", "exploratory", ""),
]
STATUS_WORD = {"now": "THIS ROUND", "built": "BUILT", "later": "LATER"}


def svg() -> str:
    missing = [c for c in COMPARED if c not in pv.CONDS]
    if missing:
        sys.exit(f"conditions {missing} not in conditions/*.json")
    others = len(pv.CONDS) - len(COMPARED)
    o, y = [], 34
    text(o, LEFT, y, "THE QUESTIONS THIS ROUND", 13, MUTED, 700); y += 30
    qs = [("H3", "Does telling a coding agent about the product (its objects, jobs and rules) make the UI it builds "
                 "better than the design system's own guidance alone?"),
          ("H3b", "Does the way that description is written matter, or would the same statements as a flat list do as well?")]
    for tag, q in qs:
        text(o, LEFT, y, tag, 17, NOW, 700)
        for ln in wrap(q, 64):
            text(o, LEFT + 52, y, ln, 19, INK, 700); y += 26
        y += 6
    text(o, LEFT, y + 2, "Both pre-registered, the confirmatory tests this round. Later rounds take the other rungs one at a time.", 14, MUTED); y += 34

    # the three conditions compared: C1 vs C2 (H3), C2 vs C2-flat (H3b)
    gap = 56
    cw = (W - 2 * LEFT - 2 * gap) / 3
    cards = [("C1", "rung 1", "The design system and its usage docs."),
             ("C2", "rung 4", "C1, plus a description of the product: its objects, jobs and rules, with reasons, and example code for the product."),
             ("C2-flat", "rung 4", "C1, plus the same statements as a flat list, and the same example code. No reasons, no structure.")]
    top, ch = y, 0
    for cid, rung, body in cards:
        ch = max(ch, 46 + 20 * len(wrap(body, 29)) + 8)
    for i, (cid, rung, body) in enumerate(cards):
        x = LEFT + i * (cw + gap)
        o.append(f'<rect x="{x}" y="{top}" width="{cw}" height="{ch}" rx="8" fill="{NOW_FILL}" stroke="{NOW}" stroke-width="2"/>')
        text(o, x + 14, top + 26, cid, 16, INK, 700)
        text(o, x + cw - 14, top + 26, rung, 14, NOW, 700, "end")
        for j, ln in enumerate(wrap(body, 29)):
            text(o, x + 14, top + 52 + j * 20, ln, 15, INK)
    for i, tag in enumerate(("H3", "H3b")):
        cx = LEFT + (i + 1) * cw + i * gap + gap / 2
        text(o, cx, top + ch / 2 - 4, "vs", 16, MUTED, 700, "middle")
        text(o, cx, top + ch / 2 + 16, tag, 14, NOW, 700, "middle")
    y = top + ch + 26
    rest = (f"{others} more conditions were built for later studies: no design system, components without usage docs, the "
            "structure without its reasons, and a review loop with and without the product description.")
    for ln in wrap(rest, 100):
        text(o, LEFT, y, ln, 14, MUTED); y += 19
    y += 26

    # the ladder
    text(o, LEFT, y, "THE LADDER: EACH RUNG ADDS ONE PRACTICE TO THE ONE BELOW", 13, MUTED, 700); y += 22
    o.append(f'<text x="{LEFT}" y="{y}" font-size="13" fill="{MUTED}"><tspan font-style="italic">after:</tspan> whose practice a rung follows; '
             f'<tspan font-style="italic">closest to:</tspan> ours only approximates it</text>'); y += 16
    rh, rgap, rx0, rail = 54, 8, LEFT + 52, LEFT + 18
    ladder_top = y
    o.append(f'<line x1="{rail}" y1="{y}" x2="{rail}" y2="{y + len(RUNGS) * (rh + rgap) - rgap}" stroke="{LINE}" stroke-width="3"/>')
    o.append(f'<line x1="{rx0 - 8}" y1="{y}" x2="{rx0 - 8}" y2="{y + len(RUNGS) * (rh + rgap) - rgap}" stroke="{LINE}" stroke-width="3"/>')
    pos = {}
    for n, practice, status, note, whose in RUNGS:
        pos[n] = y
        o.append(f'<line x1="{rail}" y1="{y + rh / 2}" x2="{rx0 - 8}" y2="{y + rh / 2}" stroke="{LINE}" stroke-width="3"/>')
        fill, stroke, dash, sw = {"now": (NOW_FILL, NOW, "", 2.5), "built": (BUILT_FILL, LINE, "", 1.5),
                                  "later": ("#ffffff", LINE, ' stroke-dasharray="6,4"', 1.5)}[status]
        o.append(f'<rect x="{rx0}" y="{y}" width="{W - LEFT - rx0}" height="{rh}" rx="6" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{dash}/>')
        ty = y + (24 if whose else 33)
        text(o, rx0 + 14, ty, str(n), 17, NOW if status == "now" else INK, 700)
        text(o, rx0 + 40, ty, practice, 15, INK, 700 if status == "now" else None)
        if whose:
            text(o, rx0 + 40, y + 44, whose, 13, MUTED, italic=True)
        right = f"{STATUS_WORD[status]} · {note}"
        text(o, W - LEFT - 14, ty, right, 14, NOW if status == "now" else MUTED, 700 if status == "now" else None, "end",
             italic=status == "later")
        y += rh + rgap
    y += 24
    note = ("Rung 4 includes the product's own example code. Rung 3 is the examples any team gets from its design system "
            "(shadcn blocks, Carbon patterns, Primer and Atlassian pattern pages): the next study, C1 against C1 plus them, "
            "with C2 alongside.")
    for ln in wrap(note, 100):
        text(o, LEFT, y, ln, 14, INK); y += 20
    y += 14
    text(o, LEFT, y, "Order for every later rung:", 15, INK, 700); y += 24
    steps = ["1. Does it help? Screen it on measures that need no rating (completion, contrast, an agent trying each job);",
             "   rate only the comparisons a screen moves. A measure screens only once it agrees with this round's",
             "   blind picks; otherwise a small rated sample instead.",
             "2. Only once it helps: how best to write it (for example, which form of domain model works)."]
    for s in steps:
        text(o, LEFT, y, s, 15, INK); y += 22
    H = y + 6
    head = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" '
            f'font-family="system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif">',
            f'<rect width="{W}" height="{H}" fill="#ffffff"/>']
    return "\n".join(head + o + ["</svg>"]) + "\n"


def main():
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text() != svg():
            sys.exit("stale docs/findings/img/ladder.svg: run python3 -I docs/process/ladder_diagram.py")
        print("ladder OK: ladder.svg matches the generator and conditions/*.json")
        return
    OUT.write_text(svg())
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
