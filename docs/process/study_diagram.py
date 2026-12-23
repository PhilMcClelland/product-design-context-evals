#!/usr/bin/env python3
"""The study's method as two diagrams, for docs/process/methods.md.

Usage: python3 -I docs/process/study_diagram.py           writes docs/findings/img/how-it-works-method.svg and -batch.svg
       python3 -I docs/process/study_diagram.py --check   CI: the committed SVGs are what this would write now

Figure 1 (method): developing the hidden tests, then the shakedown that gates each pipeline version.
Figure 2 (batch): the batch, scoring and rating.
Every box answers three things in short, plain phrases: who runs it (CODE, AGENT or PERSON, as a word and a colour),
what it does, and what it's told or sees. Detail (versions, dates, thresholds) lives in methods.md's text, not here.
The batch figure's gates, the review loop's conditions and reviewer inputs, and the context the assemble step places
are derived from conditions/*.json (via harness/pipeline_view.derive_steps), so a new gate or treatment changes the
picture and CI fails until it's regenerated. Colours match the board (harness/pipeline_view.py KIND_COLOUR).
"""
import html, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "harness"))
import pipeline_view as pv  # noqa: E402

IMG = ROOT / "docs" / "findings" / "img"
KIND = {"code": pv.KIND_COLOUR["computational"], "agent": pv.KIND_COLOUR["agent"], "person": pv.KIND_COLOUR["human"]}
DIFF, DIFF_FILL = "#9a6700", "#fff8c5"  # outline 4.6:1 on its fill (non-text minimum 3:1)
INK, MUTED, LINE = "#1f2328", "#59636e", "#6e7781"
W, NW, GAP, LEFT = 900, 200, 24, 20
TITLE_PX, SUB_PX, TAG_PX = 15.5, 13.5, 13  # at GitHub's ~880 px column these render at 12.7 px or more
SUB_CHARS = 25
e = html.escape


def wrap(text: str, n: int = SUB_CHARS) -> list[str]:
    out, cur = [], ""
    for w in text.split():
        if cur and len(cur) + 1 + len(w) > n:
            out.append(cur); cur = w
        else:
            cur = (cur + " " + w).strip()
    return out + ([cur] if cur else [])


class Fig:
    def __init__(self, title: str):
        self.title, self.body, self.pos, self.y = title, [], {}, 0

    def node(self, nid, col, y, title, kinds, does, sees, tag=""):
        """A box: who (the kind words), title, what it does, what it's told or sees, and whose practice it stands for."""
        x = LEFT + col * (NW + GAP)
        d_lines, s_lines = wrap(does), wrap("Sees: " + sees, SUB_CHARS - 1)
        a_lines = wrap(ATTRIB[nid], SUB_CHARS + 2) if nid in ATTRIB else []
        h = 46 + 17 * (len(d_lines) + len(s_lines)) + (6 + 16 * len(a_lines) if a_lines else 0) + 10
        self.pos[nid] = (x, y, NW, h)
        if tag == "differs":
            self.body.append(f'<rect x="{x - 6}" y="{y - 6}" width="{NW + 12}" height="{h + 12}" rx="11" fill="{DIFF_FILL}" stroke="{DIFF}" stroke-width="2" stroke-dasharray="6,4"/>')
        self.body.append(f'<rect x="{x}" y="{y}" width="{NW}" height="{h}" rx="7" fill="#ffffff" stroke="{KIND[kinds[0]]}" stroke-width="2"/>')
        spans = "".join((f'<tspan fill="{MUTED}"> · </tspan>' if i else "") + f'<tspan fill="{KIND[k]}">{k.upper()}</tspan>' for i, k in enumerate(kinds))
        self.body.append(f'<text x="{x + 10}" y="{y + 18}" font-size="{TAG_PX}" font-weight="700" letter-spacing=".04em">{spans}</text>')
        if tag:
            weight = ' font-weight="700"' if tag == "differs" else ""
            self.body.append(f'<text x="{x + NW - 10}" y="{y + 18}" font-size="{TAG_PX}" text-anchor="end" font-style="italic" '
                             f'fill="{DIFF if tag == "differs" else MUTED}"{weight}>{e(tag)}</text>')
        self.body.append(f'<text x="{x + 10}" y="{y + 38}" font-size="{TITLE_PX}" font-weight="700" fill="{INK}">{e(title)}</text>')
        ly = y + 58
        for ln in d_lines:
            self.body.append(f'<text x="{x + 10}" y="{ly}" font-size="{SUB_PX}" fill="{INK}">{e(ln)}</text>'); ly += 17
        for i, ln in enumerate(s_lines):
            if i == 0:
                ln = ln[len("Sees: "):]
                self.body.append(f'<text x="{x + 10}" y="{ly}" font-size="{SUB_PX}" fill="{MUTED}"><tspan font-weight="700">Sees:</tspan> {e(ln)}</text>')
            else:
                self.body.append(f'<text x="{x + 10}" y="{ly}" font-size="{SUB_PX}" fill="{MUTED}">{e(ln)}</text>')
            ly += 17
        ly += 6 if a_lines else 0
        for ln in a_lines:
            self.body.append(f'<text x="{x + 10}" y="{ly}" font-size="{TAG_PX}" font-style="italic" fill="{MUTED}">{e(ln)}</text>'); ly += 16
        return h

    def row(self, y, nodes):
        """nodes: list of (col, id, title, kinds, does, sees, tag). Returns the row's height (tallest box)."""
        return max(self.node(nid, col, y, t, k, d, s, tag) for col, nid, t, k, d, s, tag in nodes)

    def band(self, num, title, note):
        self.body.append(f'<text x="{LEFT}" y="{self.y + 20}" font-size="19" font-weight="700" fill="{INK}">{num}. {e(title)}</text>')
        self.y += 30
        for ln in wrap(note, 105) if note else []:
            self.body.append(f'<text x="{LEFT}" y="{self.y + 14}" font-size="{SUB_PX}" fill="{MUTED}">{e(ln)}</text>')
            self.y += 18
        self.y += 14

    def path(self, d, dashed=False, label=None, lx=0, ly=0):
        dash = ' stroke-dasharray="6,4"' if dashed else ""
        self.body.append(f'<path d="{d}" stroke="{LINE}" stroke-width="2" fill="none" marker-end="url(#a)"{dash}/>')
        if label:
            self.body.append(f'<text x="{lx}" y="{ly}" font-size="{SUB_PX}" fill="{MUTED}">{e(label)}</text>')

    def right(self, a, b):
        ax, ay, aw, ah = self.pos[a]
        bx = self.pos[b][0]
        self.path(f"M{ax + aw + 2},{ay + 28} H{bx - 4}")

    def down_connector(self):
        self.path(f"M{W / 2},{self.y + 2} V{self.y + 22}")
        self.y += 34

    def svg(self, legend):
        H = self.y + 10
        o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif">',
             f'<defs><marker id="a" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="{LINE}"/></marker></defs>',
             f'<rect width="{W}" height="{H}" fill="#ffffff"/>',
             f'<text x="{LEFT}" y="32" font-size="22" font-weight="700" fill="{INK}">{e(self.title)}</text>']
        return "\n".join(o + legend + self.body + ["</svg>"]) + "\n"


def legend(with_diff: bool) -> list[str]:
    o, y, x = [], 62, LEFT
    for k, t in [("code", "CODE: a script"), ("agent", "AGENT: a model"), ("person", "PERSON: the owner or a rater")]:
        o.append(f'<rect x="{x}" y="{y - 12}" width="22" height="15" rx="3" fill="#fff" stroke="{KIND[k]}" stroke-width="2"/>'
                 f'<text x="{x + 30}" y="{y}" font-size="{SUB_PX}" fill="{INK}">{e(t)}</text>')
        x += 30 + len(t) * 7.4 + 26
    y, x = y + 24, LEFT
    if with_diff:
        o.append(f'<rect x="{x}" y="{y - 12}" width="22" height="15" rx="3" fill="{DIFF_FILL}" stroke="{DIFF}" stroke-width="2" stroke-dasharray="4,3"/>'
                 f'<text x="{x + 30}" y="{y}" font-size="{SUB_PX}" fill="{INK}"><tspan font-style="italic" font-weight="700" fill="{DIFF}">differs</tspan>: '
                 f'the only steps where conditions differ</text>')
        x += 400
    o.append(f'<text x="{x}" y="{y}" font-size="{SUB_PX}" fill="{INK}"><tspan font-style="italic" fill="{MUTED}">blind</tspan>: doesn\'t know any build\'s condition</text>')
    if with_diff:
        o.append(f'<text x="{LEFT}" y="{y + 24}" font-size="{SUB_PX}" fill="{INK}"><tspan font-style="italic" fill="{MUTED}">after:</tspan> whose practice a step follows; '
                 f'<tspan font-style="italic" fill="{MUTED}">closest to:</tspan> ours only approximates it</text>')
    return o


# ---------------------------------------------------------------- figure 1: the method

def method() -> str:
    f = Fig("How the study works, 1 of 2: building and checking the method")
    f.y = 104
    f.band("1", "Developing the hidden tests", "Per product brief. The tests decide correctness, so they're tested first.")
    top1 = f.y + 30  # room above the boxes for the two loops that come back to the tests
    h1 = f.row(top1, [
        (0, "brief", "Brief and rules", ["person"], "writes the jobs, and rules only the product description carries", "the whole product", ""),
        (1, "tests", "Hidden tests", ["agent"], "writes tests that click through each job", "the repo, including the brief and rules", ""),
        (2, "validate", "Validation", ["code"], "runs every test on every hand-written page", "each page's expected result", ""),
        (3, "freeze", "Freeze", ["agent"], "freezes when validation is clean", "the validation results", ""),
    ])
    y2 = top1 + h1 + 24
    h2 = f.row(y2, [(2, "pages", "Hand-written pages", ["agent"], "writes pages that should pass or fail", "the brief, rules and API, never the tests", "")])
    f.right("brief", "tests"); f.right("tests", "validate"); f.right("validate", "freeze")
    bx, by, bw, bh = f.pos["brief"]; px, py, pw, ph = f.pos["pages"]; vx, vy, vw, vh = f.pos["validate"]; tx, ty, tw, th = f.pos["tests"]
    f.path(f"M{bx + bw / 2},{by + bh + 2} V{py + 28} H{px - 4}")
    f.path(f"M{px + pw / 2},{py - 2} V{vy + vh + 4}")
    f.path(f"M{vx + vw / 2},{vy - 2} V{vy - 12} H{tx + 150} V{ty - 4}", dashed=True, label="miss: new test", lx=tx + 176, ly=vy - 17)
    f.y = y2 + h2 + 26
    f.band("2", "Shakedown and acceptance", "Per pipeline version, before its batch. A miss is fixed for every condition alike.")
    ytop = f.y + 30
    hr = f.row(ytop, [
        (0, "shake", "Shakedown", ["code", "agent"], "runs a small batch through the whole pipeline", "the same inputs as a real batch", ""),
        (1, "byeye", "By-eye read", ["agent"], "uses each app where a test failed", "the repo and build names", "non-blind"),
        (2, "accept", "Acceptance", ["agent", "person"], "applies the pass rule; the owner rules on edge cases", "test results and by-eye notes", ""),
        (3, "batch", "Batch", ["code", "agent"], "builds the real batch (figure 2)", "the accepted pipeline", ""),
    ])
    f.right("shake", "byeye"); f.right("byeye", "accept"); f.right("accept", "batch")
    sx, sy, sw, sh = f.pos["shake"]; ax, ay, aw, ah = f.pos["accept"]; ex, ey, ew, eh = f.pos["byeye"]
    f.path(f"M{ax + aw / 2},{ay - 2} V{ay - 14} H{sx + sw / 2} V{sy - 4}", dashed=True,
           label="miss: a new pipeline version", lx=sx + sw / 2 + 22, ly=ay - 19)
    low = ytop + hr + 20
    f.path(f"M{ex + 40},{ey + eh + 2} V{low} H{8} V{ty - 24} H{tx + 50} V{ty - 4}", dashed=True,
           label="test gap: a new test version", lx=ex + 48, ly=low + 18)
    f.y = low + 30
    return f.svg(legend(False))


# ---------------------------------------------------------------- figure 2: the batch

CONTEXT_WORDS = {"system_kit": "design system", "usage_guidance": "its usage docs", "design_docs": "product description",
                 "canonical": "example code"}
# Whose practice a step stands for (docs/process/methods.md, "Whose practices"; sources in docs/prior-art/README.md).
# "after:" = ours follows theirs; "closest to:" = ours only approximates it.
ATTRIB = {"assemble": "after: each system's own docs; the skill, by the study's author",
          "gates": "after: Sam Rose's ds check, Fern's checks, Kaelig's loops; closest to: Gusto's scorers",
          "review_loop": "closest to: Kaelig's isolated critics; Fern's review agent in CI"}
GATE_WORDS = {"api-coverage": "API calls", "render": "blank screens", "typecheck and lint": "typecheck and lint"}


def derived():
    """What figure 2 takes from conditions/*.json."""
    steps, n = pv.STEPS, len(pv.CONDS)
    title = lambda s: pv.PIPE["per_build"][s["id"]]["title"]
    shared = [s for s in steps if len(s["conditions"]) == n]
    gates = [title(s) for s in shared if s["modes"] and set(s["modes"].values()) == {"gate"}]
    measures = [title(s) for s in shared if s["modes"] and set(s["modes"].values()) == {"measure"}]
    treat = [s for s in steps if s["treatment"]]
    keys = list(next(iter(pv.CONDS.values()))["context"])
    context = [CONTEXT_WORDS.get(k, k.replace("_", " ")) for k in keys]
    return gates, measures, treat, context


def gate_word(t: str) -> str:
    k = t.lower().removesuffix(" check")
    return GATE_WORDS.get(k, k)


def and_list(xs: list[str]) -> str:
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1]


def batch() -> str:
    gates, measures, treat, context = derived()
    f = Fig("How the study works, 2 of 2: a batch, scoring and rating")
    f.y = 150
    f.band("3", "The batch", "Each build runs once, never retried or picked from several.")
    h = f.row(f.y, [
        (0, "assemble", "Assemble", ["code"], "places the condition's files", "up to: " + ", ".join(context), "differs"),
        (1, "build", "Build", ["agent"], "builds the app", "the brief as its prompt, plus the placed files", ""),
        (2, "gates", "Gates", ["code"], "sends a failing build back once", and_list([gate_word(g) for g in gates]), ""),
        (3, "measure", "Measure", ["code"], "screenshots and records the build", "the built app; changes nothing", ""),
    ])
    f.right("assemble", "build"); f.right("build", "gates"); f.right("gates", "measure")
    y2 = f.y + h + 30
    row2 = []
    for i, s in enumerate(treat[:3]):
        who = s["conditions"]
        does = f"reviews; the builder fixes. Only in {' and '.join(who)}"
        sees = "screens, diff and checks"
        with_docs = [c for c in who if s["params"][c].get("reviewer_gets_design_docs")]
        if with_docs:
            sees += f"; in {' and '.join(with_docs)}, also the product description"
        kind = "agent" if pv.PIPE["per_build"][s["id"]]["kind"] == "agent" else "code"
        row2.append((i, s["id"], pv.PIPE["per_build"][s["id"]]["title"], [kind], does, sees, "differs"))
    row2.append((len(row2), "score", "Score", ["code"], "runs the hidden tests on the final build", "the running app", ""))
    h2 = f.row(y2, row2)
    mx, my, mw, mh = f.pos["measure"]; fx, fy, fw, fh = f.pos[row2[0][1]]
    f.path(f"M{mx + mw / 2},{my + mh + 2} V{y2 - 14} H{fx + fw / 2} V{fy - 4}")
    for a, b in zip(row2, row2[1:]):
        f.right(a[1], b[1])
    f.y = y2 + h2 + 22
    f.down_connector()
    f.band("4", "Is each job done?", "The tests are the registered measure. By-eye verdicts are applied on top, and both figures are reported. The navigator is exploratory.")
    h = f.row(f.y, [
        (0, "htests", "Hidden tests", ["code"], "click through each job", "the running app, by role and name", "blind"),
        (1, "eye", "By-eye check", ["agent"], "tries each screen the tests missed", "the running app and the screen to reach", "blind"),
        (2, "nav", "Agent navigator", ["agent"], "tries one job as a user would", "who it is, the job and the app", "blind"),
    ])
    f.right("htests", "eye")
    f.y += h + 44
    f.band("5", "Rating and tally", "")
    y5 = f.y
    h = f.row(y5, [
        (0, "draw", "Pair draw", ["code"], "pairs builds at random, within one design system", "each build's condition", ""),
        (1, "capture", "Screen capture", ["code"], "screenshots each job in both builds", "the tests' steps, or a by-eye path", "blind"),
        (2, "cover", "Coverage gate", ["code"], "asks only about jobs both builds can show", "which screens each build has", "blind"),
        (3, "rate", "Pairwise rating", ["person"], "picks the better build, overall and per job", "screens of two builds, no labels", "blind"),
    ])
    f.right("draw", "capture"); f.right("capture", "cover"); f.right("cover", "rate")
    ex, ey, ew, eh = f.pos["eye"]; cx, cy, cw, ch = f.pos["capture"]; gx, gy, gw, gh = f.pos["cover"]
    f.path(f"M{ex + 60},{ey + eh + 2} V{cy - 4}", dashed=True)
    level = max(f.pos[k][1] + f.pos[k][3] for k in ("htests", "eye", "nav")) + 14
    f.path(f"M{ex + 140},{ey + eh + 2} V{level} H{gx + 60} V{gy - 4}", dashed=True, label="click paths and verdicts", lx=gx + 68, ly=level + 20)
    y6 = y5 + h + 30
    h6 = f.row(y6, [
        (0, "vet", "Vetting", ["code"], "drops extra raters who miss check pairs", "check pairs and repeats", ""),
        (1, "whose", "Whose picks count", ["code"], "vetted raters if they cover enough pairs, else the author", "how many pairs each covered", ""),
        (2, "tally", "Tally", ["code"], "runs the registered test on overall picks", "the picks, with conditions revealed", ""),
    ])
    rx, ry, rw, rh = f.pos["rate"]; vx, vy, vw, vh = f.pos["vet"]
    f.path(f"M{rx + rw / 2},{ry + rh + 2} V{y6 - 14} H{vx + vw / 2} V{vy - 4}")
    f.right("vet", "whose"); f.right("whose", "tally")
    f.y = y6 + h6 + 20
    return f.svg(legend(True))


FILES = {"how-it-works-method.svg": method, "how-it-works-batch.svg": batch}


def main():
    if "--check" in sys.argv:
        stale = [n for n, fn in FILES.items() if not (IMG / n).exists() or (IMG / n).read_text() != fn()]
        if stale:
            sys.exit(f"stale diagram(s) {stale}: they no longer match conditions/*.json or the generator; run python3 -I docs/process/study_diagram.py")
        print(f"diagrams OK: {', '.join(FILES)} match the generator and conditions/*.json")
        return
    for n, fn in FILES.items():
        (IMG / n).write_text(fn())
        print(f"wrote {IMG / n}")


if __name__ == "__main__":
    main()
