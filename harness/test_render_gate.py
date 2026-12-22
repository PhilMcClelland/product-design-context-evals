#!/usr/bin/env python3
"""Worked examples for the render gate (harness/checks/render_gate.py + render_gate.mjs), v1.1. Each fixture is a tiny
"workspace": an index.html, a static page, and a stand-in node_modules/.bin/vite whose `build --outDir X` copies the
page into X and whose `preview --outDir X --port P` serves X, so the check runs end to end (build into a temp dir, serve,
press, judge) without a real app. Expected outcomes are literals. Needs harness/node_modules (npm ci) and Chromium.

Run: python3 -I harness/test_render_gate.py
"""
import os, stat, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from checks import render_gate  # noqa: E402

FAILED = []


def check(name, got, want):
    if got == want:
        print(f"ok   {name}")
    else:
        FAILED.append(name)
        print(f"FAIL {name}\n  got:  {got!r}\n  want: {want!r}")


VITE = r"""#!/usr/bin/env node
// Stand-in for vite in the render gate's worked examples: build copies site/ to --outDir; preview serves --outDir.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http')
const a = process.argv.slice(2), arg = (k) => a[a.indexOf(k) + 1]
const root = path.resolve(__dirname, '..', '..')
if (a[0] === 'build') { fs.cpSync(path.join(root, 'site'), arg('--outDir'), { recursive: true }); process.exit(0) }
if (a[0] === 'preview') {
  const dir = arg('--outDir')
  http.createServer((req, res) => {
    const f = path.join(dir, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0])
    fs.readFile(fs.existsSync(f) ? f : path.join(dir, 'index.html'), (e, b) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(b) })
  }).listen(Number(arg('--port')), '127.0.0.1')
}
"""

PAGE = "<!doctype html><html><head><meta charset='utf-8'><title>t</title><style>{css}</style></head><body>{body}<script>{js}</script></body></html>"

CLEAN = PAGE.format(css="", body="""
<div role="tablist"><button role="tab" id="t1">First</button><button role="tab" id="t2">Second</button></div>
<p id="out">Welcome</p><button id="more">Show more</button>""", js="""
t1.onclick = () => out.textContent = 'First panel'; t2.onclick = () => out.textContent = 'Second panel'
more.onclick = () => { const d = document.createElement('div'); d.innerHTML = '<p>More text</p><button id="less">Show less</button>'; document.body.append(d); less.onclick = () => d.remove() }""")

# Panels stay mounted and are hidden by attribute (shadcn C1 r01 did this): a control a tab SHOWS is new, and is pressed.
HIDDEN_PANEL = PAGE.format(css="", body="""
<div role="tablist"><button role="tab" id="a">One</button><button role="tab" id="b">Two</button></div>
<div id="p1"><p>Panel one</p></div><div id="p2" hidden><p>Panel two</p><button>Inside two</button></div>""", js="""
a.onclick = () => { p1.hidden = false; p2.hidden = true }; b.onclick = () => { p1.hidden = true; p2.hidden = false }""")

# v1.1: four tabs that each control their own panel (passes); four tabs and one panel, as carbon C2 r03 built them
# (tabs 2-4 name panels that don't exist: fails); and a selected tab whose panel is there but empty (fails).
TABS_JS = """
const tabs = [...document.querySelectorAll('[role=tab]')]
tabs.forEach((t) => t.onclick = () => { tabs.forEach((x) => { x.setAttribute('aria-selected', String(x === t)); const p = document.getElementById(x.getAttribute('aria-controls')); if (p) p.hidden = x !== t }) })"""
def tabs_page(panels):
    tabs = "".join(f"<button role='tab' id='t{i}' aria-controls='p{i}' aria-selected='{str(i == 1).lower()}'>{n}</button>" for i, n in enumerate(["One", "Two", "Three", "Four"], 1))
    return PAGE.format(css="", body=f"<div id='root'><h1>Views</h1><div role='tablist'>{tabs}</div>{panels}</div>", js=TABS_JS)
FOUR_PANELS = tabs_page("".join(f"<div role='tabpanel' id='p{i}' aria-labelledby='t{i}' {'hidden' if i > 1 else ''}><p>Panel {i}</p></div>" for i in range(1, 5)))
ONE_PANEL = tabs_page("<div role='tabpanel' id='p1' aria-labelledby='t1'><p>Panel 1</p></div>")
EMPTY_PANEL = tabs_page("".join(f"<div role='tabpanel' id='p{i}' aria-labelledby='t{i}' {'hidden' if i > 1 else ''}>{'<p>Panel 1</p>' if i == 1 else ''}</div>" for i in range(1, 5)).replace("id='p3' aria-labelledby='t3' hidden></div>", "id='p3' aria-labelledby='t3' hidden><p>Panel 3</p></div>"))

# A render that throws: React unmounts the app root, then the error surfaces. Done by hand here.
THROWS = PAGE.format(css="", body="<div id='root'><p>Hello</p><button id='b'>Open</button><button>Harmless</button></div>",
                     js="b.onclick = () => { root.replaceChildren(); throw new Error('boom on click') }")

# An error that isn't a crash: the handler throws, the page carries on. Recorded, never gated.
THROWS_CARRIES_ON = PAGE.format(css="", body="<div id='root'><p>Hello</p><button id='b'>Open</button></div>",
                                js="b.onclick = () => { throw new Error('handled badly but harmless') }")

# Save with empty fields: a validation message (role=alert) and an unhandled rejection, as a correct API refusal can
# raise. Correct behaviour: must pass.
VALIDATION = PAGE.format(css="", body="<div id='root'><label>Name <input id='n'></label><button id='s'>Save</button><p id='msg'></p></div>", js="""
s.onclick = () => { if (!n.value) { msg.setAttribute('role', 'alert'); msg.textContent = 'Name is required'; Promise.reject(new Error('refused: name is required')) } }""")

BLANK = PAGE.format(css="", body="<p>Hello</p><button id='b'>Clear</button>", js="b.onclick = () => { document.body.innerHTML = '' }")

COVERED = PAGE.format(css="header{position:fixed;top:0;left:0;right:0;height:48px;background:#fff;z-index:9} nav{padding-top:8px}",
                      body="<header>Site</header><nav role='tablist'><button role='tab'>First</button><button role='tab'>Second</button></nav><p style='margin-top:60px'>Body text</p>",
                      js="")

# The confirmation's button has the same name as the one that opened it; only the confirmation's press throws.
CONFIRM = PAGE.format(css="", body="<p>Hello</p><button id='b'>Remove</button>", js="""
b.onclick = () => { const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.innerHTML = '<p>Sure?</p><button id="c">Remove</button><button id="x">Cancel</button>'; document.body.append(d)
  c.onclick = () => { document.body.replaceChildren(); throw new Error('boom after confirming') }; x.onclick = () => d.remove() }""")


# A provided "API" and an app, as a built bundle with its source map: line 1 of assets/app.js maps to src/api/mock.ts,
# line 2 to src/App.tsx. The API logs each call (window.__mockLog, like the real mock) and refuses this one.
API_JS = ("function api(fn,args){(window.__mockLog??=[]).push({fn,args});"
          "return new Promise((res,rej)=>setTimeout(()=>rej(new Error('refused: '+fn)),50))}")
SOURCE_MAP = '{"version":3,"file":"app.js","sources":["../src/api/mock.ts","../src/App.tsx"],"names":[],"mappings":"AAAA;ACAA"}'
REFUSE_SILENT = ("<!doctype html><html><body><div id='root'><p>Form</p><button id='save'>Save</button><p id='msg'></p></div>"
                 "<script src='/assets/app.js'></script></body></html>",
                 API_JS + "\nsave.onclick=()=>{api('save',{}).catch(()=>{})}\n")
REFUSE_SHOWN = (REFUSE_SILENT[0],
                API_JS + "\nsave.onclick=()=>{api('save',{}).catch((e)=>{msg.setAttribute('role','alert');msg.textContent=e.message})}\n")


def workspace(root: Path, html, js: str | None = None) -> Path:
    (root / "site").mkdir(parents=True)
    if js is not None:
        (root / "site" / "assets").mkdir()
        (root / "site" / "assets" / "app.js").write_text(js)
        (root / "site" / "assets" / "app.js.map").write_text(SOURCE_MAP)
    (root / "site" / "index.html").write_text(html)
    (root / "index.html").write_text(html)
    vite = root / "node_modules" / ".bin" / "vite"
    vite.parent.mkdir(parents=True)
    vite.write_text(VITE)
    vite.chmod(vite.stat().st_mode | stat.S_IXUSR)
    return root


def brief(r: dict) -> list:
    return [(f["where"], f["kind"], f.get("error") or f.get("control")) for f in r["findings"]]


def main():
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        check("no index.html -> skip", render_gate.skip(tmp, "any"), "no index.html in the workspace (not a web app)")

        r = render_gate.run(workspace(tmp / "clean", CLEAN), "any")
        check("clean page -> pass", (r["pass"], brief(r)), (True, []))
        check("clean page: every control pressed, the one a press made appear too",
              sorted(r["stats"]["paths"]), ["First", "Second", "Show more", "Show more > Show less"])

        r = render_gate.run(workspace(tmp / "hidden-panel", HIDDEN_PANEL), "any")
        check("a control a tab reveals (mounted but hidden before) is pressed", sorted(r["stats"]["paths"]), ["One", "Two", "Two > Inside two"])

        r = render_gate.run(workspace(tmp / "four-panels", FOUR_PANELS), "any")
        check("v1.1: four tabs, four panels -> pass", (r["pass"], brief(r), r["stats"]["version"]), (True, [], "1.1"))
        r = render_gate.run(workspace(tmp / "one-panel", ONE_PANEL), "any")
        check("v1.1: four tabs, one panel -> fail, each panel-less tab once", (r["pass"], sorted(brief(r))),
              (False, [('after pressing "Four"', "tab without panel", "Four"), ('after pressing "Three"', "tab without panel", "Three"),
                       ('after pressing "Two"', "tab without panel", "Two")]))
        check("v1.1: resume line, literal", render_gate.line([f for f in r["findings"] if f["control"] == "Two"][0]),
              'After pressing "Two", the "Two" tab has no panel to show.')
        r = render_gate.run(workspace(tmp / "empty-panel", EMPTY_PANEL), "any")
        check("v1.1: selected tab with an empty panel -> fail", (r["pass"], sorted(brief(r))),
              (False, [('after pressing "Four"', "empty tab panel", "Four"), ('after pressing "Two"', "empty tab panel", "Two")]))

        r = render_gate.run(workspace(tmp / "throws", THROWS), "any")
        check("a click that throws and empties the app root -> fail, with the error that explains it", (r["pass"], brief(r)),
              (False, [('after pressing "Open"', "blank page", "boom on click")]))
        check("resume message, literal", render_gate.resume_message(r, "any"),
              "The app was built and opened in a headless browser, and each visible button and tab was pressed once, each on a "
              "fresh load. After pressing \"Open\", the page went blank after throwing \"boom on click\". Fix the cause, then run "
              "`npm run typecheck` and `npm run lint` again.")

        r = render_gate.run(workspace(tmp / "carries-on", THROWS_CARRIES_ON), "any")
        check("a page error the page survives -> pass; one uncaught exception, no rejection",
              (r["pass"], brief(r), r["measures"]["uncaught_exceptions"], r["measures"]["unhandled_rejections"], r["measures"]["log"][0]["pageErrors"]),
              (True, [], 1, 0, ["handled badly but harmless"]))

        r = render_gate.run(workspace(tmp / "validation", VALIDATION), "any")
        check("Save on an empty form: validation message + unhandled rejection -> pass; one rejection, no uncaught exception",
              (r["pass"], brief(r), r["measures"]["unhandled_rejections"], r["measures"]["uncaught_exceptions"], r["measures"]["alerts"],
               r["measures"]["log"][0]["alerts"]),
              (True, [], 1, 0, 1, ["Name is required"]))

        r = render_gate.run(workspace(tmp / "refuse-silent", *REFUSE_SILENT), "any")
        check("the API refuses and nothing changes -> pass; one silent refusal, named by its control",
              (r["pass"], r["measures"]["silent_refusals"], r["measures"]["refusals"]),
              (True, 1, [{"where": 'after pressing "Save"', "control": "Save", "calls": ["save"], "refused": ["refused: save"], "silent": True}]))
        check("render-measures.json content", render_gate.measures(r),
              {"uncaught_exceptions": 0, "unhandled_rejections": 0, "silent_refusals": 1, "pressed": 1,
               "refusals": [{"where": 'after pressing "Save"', "control": "Save", "calls": ["save"], "refused": ["refused: save"], "silent": True}]})

        r = render_gate.run(workspace(tmp / "refuse-shown", *REFUSE_SHOWN), "any")
        check("the API refuses and the page says so -> pass; a refusal, not silent",
              (r["pass"], r["measures"]["silent_refusals"], len(r["measures"]["refusals"]), r["measures"]["refusals"][0]["silent"]),
              (True, 0, 1, False))

        r = render_gate.run(workspace(tmp / "blank", BLANK), "any")
        check("goes blank (no error) -> fail", (r["pass"], brief(r)), (False, [('after pressing "Clear"', "blank page", None)]))

        r = render_gate.run(workspace(tmp / "covered", COVERED), "any")
        check("covered tabs -> fail", (r["pass"], brief(r)),
              (False, [("on load", "covered control", "First"), ("on load", "covered control", "Second")]))
        check("covered tabs: a real click can't press them", sorted(r["stats"]["notPressable"]), ["First", "Second"])

        r = render_gate.run(workspace(tmp / "confirm", CONFIRM), "any")
        check("throws only in the confirmation (same name as its opener) -> fail", (r["pass"], brief(r)),
              (False, [('after pressing "Remove" then "Remove"', "blank page", "boom after confirming")]))
    print(f"\n{'FAILED: ' + ', '.join(FAILED) if FAILED else 'all passed'}")
    sys.exit(1 if FAILED else 0)


if __name__ == "__main__":
    main()
