#!/usr/bin/env python3
"""Phil's blind pair-rating page (score-sheet §E; docs/notebook/2026-12-14-pilot-pairs-prereg.md).

Usage: python3 -I harness/rate_pairs.py runs/<batch> --screens screens-v1.3 [--port 8766]
       python3 -I harness/rate_pairs.py --demo [--port 8766]   # practice pairs from the test-page screenshots; saves nothing
Serves on 127.0.0.1; Phil opens it over the tailnet (the internal handoff notes: tailscale serve --http=<port>).

Blind by construction: the browser only ever sees opaque pair ids (P01…), side (left/right) and screen numbers.
Run names, systems and conditions stay in this process; image URLs are /img/<pair>/<side>/<n>, not file paths.
Left/right are exactly as drawn in pairs.json (the pairwise judge sees the same order).
Ratings append to runs/<batch>/phil-pairs.jsonl (one event per answer, with time on the pair); the latest answer
per pair counts. Nothing about which side is the treatment is ever sent to the browser.
"""
import datetime, html, json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import judge  # noqa: E402  (captions + the screens-ready gate, so Phil sees what the judge sees)

ROOT = judge.ROOT
SIDES = ("left", "right")


def brief_html(spec: str) -> str:
    """The brief's story, as the judge reads it, without the builder-only last paragraphs (file names, npm)."""
    text = (ROOT / "specs" / spec / "brief.md").read_text()
    paras = [p.strip() for p in text.split("\n\n") if p.strip()]
    keep = [p for p in paras if "src/" not in p and "npm run" not in p]
    out = []
    for p in keep:
        if p.startswith("# "):
            out.append(f"<h2>{html.escape(p[2:])}</h2>")
        else:
            out.append(f"<p>{html.escape(p)}</p>")
    return "\n".join(out)


class Store:
    def __init__(self, batch: Path | None, folder: str | None, demo: bool):
        self.demo = demo
        self.images = {}  # (pid, side, n) -> Path
        self.captions = {}  # (pid, side) -> [(n, caption, reached)]
        if demo:
            src = max((ROOT / "docs" / "reviews" / "test-validation").glob("v1.3-rc*/"), key=lambda s: len(list(s.glob("screens-v*/screens.json"))))
            dirs = sorted(d for d in src.glob("screens-v*") if (d / "screens.json").exists())
            pairs = [{"id": f"D{i // 2 + 1:02d}", "left": dirs[i], "right": dirs[i + 1], "spec": "inventory"}
                     for i in range(0, min(len(dirs) - 1, 6), 2)]
            self.out = None
        else:
            data = json.loads((batch / "pairs.json").read_text())
            pairs = [{**p, "left": batch / p["left"] / folder, "right": batch / p["right"] / folder} for p in data["pairs"]]
            for p in pairs:  # the same gate the judge uses: never show a missing or inconsistent capture
                for s in SIDES:
                    bad = judge.screens_ready(p[s].parent, folder)
                    if bad:
                        raise SystemExit(f"{p['id']} {s}: {bad}")
            self.out = batch / "phil-pairs.jsonl"
        self.pairs = pairs
        self.spec = pairs[0]["spec"]
        for p in pairs:
            for s in SIDES:
                states = json.loads((p[s] / "screens.json").read_text())["states"]
                caps = []
                for n, (sid, cap) in enumerate(judge.CAPTIONS.items(), 1):
                    st = states.get(sid, {})
                    png = p[s] / f"{sid}.png"
                    reached = bool(st.get("reached")) and png.exists()
                    if reached:
                        self.images[(p["id"], s, n)] = png
                    if sid == "04-typo-after-save" and st.get("dialogs"):
                        cap += f' A browser confirm dialog appeared: "{st["dialogs"][-1]}"'
                    caps.append((n, cap, reached))
                self.captions[(p["id"], s)] = caps

    def answers(self) -> dict:
        if not self.out or not self.out.exists():
            return {}
        last = {}
        for line in self.out.read_text().splitlines():
            e = json.loads(line)
            last[e["pair"]] = e
        return last

    def record(self, e: dict):
        if self.demo:
            return
        with self.out.open("a") as f:
            f.write(json.dumps(e) + "\n")


CSS = """
body{font:15px/1.45 system-ui,sans-serif;margin:0;color:#1f2328;background:#f6f8fa}
header{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #d0d7de;padding:10px 16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header h1{font-size:16px;margin:0}
.progress{color:#59636e}
main{padding:16px;max-width:1800px;margin:0 auto}
.brief{background:#fff;border:1px solid #d0d7de;border-radius:6px;padding:4px 16px;margin-bottom:16px;max-width:900px}
.state{margin:0 0 24px}
.state h3{font-size:14px;margin:0 0 6px;color:#59636e;font-weight:600}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.col{background:#fff;border:1px solid #d0d7de;border-radius:6px;padding:6px}
.col .side{font-weight:700;font-size:13px;margin-bottom:4px}
.col img{width:100%;display:block;cursor:zoom-in}
.missing{padding:40px;text-align:center;color:#59636e;background:#eaeef2}
form{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
button{font:inherit;padding:6px 14px;border:1px solid #d0d7de;border-radius:6px;background:#f6f8fa;cursor:pointer}
button.pick{font-weight:600}
button.save{background:#1f883d;color:#fff;border-color:#1f883d;font-weight:600}button.save:disabled{opacity:.45;cursor:default}
button[aria-pressed=true]{background:#0969da;color:#fff;border-color:#0969da}
fieldset.spec{border:1px solid #d0d7de;border-radius:6px;padding:2px 8px;font-size:13px}fieldset.spec legend{font-size:12px;color:#59636e}fieldset.spec label{margin-right:8px}
input[type=text]{font:inherit;padding:6px 8px;border:1px solid #d0d7de;border-radius:6px;min-width:280px;flex:1}
a{color:#0969da}
.list a{display:inline-block;margin:2px 6px 2px 0;padding:2px 8px;border:1px solid #d0d7de;border-radius:12px;text-decoration:none;background:#fff}
.list a.done{background:#dafbe1;border-color:#4ac26b;color:#1a7f37}
.zoom{position:fixed;inset:0;background:rgba(0,0,0,.8);overflow:auto;z-index:5;display:none}
.zoom img{display:block;margin:20px auto;max-width:none}
"""

JS = """
const z=document.querySelector('.zoom');
document.querySelectorAll('.col img').forEach(i=>i.onclick=()=>{z.innerHTML='<img src="'+i.src+'">';z.style.display='block'});
z&&(z.onclick=()=>z.style.display='none');
// Choosing and saving are separate: a choice button only selects; "Save and next" (or Enter) saves.
const pref=document.querySelector('input[name=preferred]'), save=document.querySelector('button.save');
function choose(v){pref.value=v;document.querySelectorAll('button.pick').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v));save.disabled=false}
document.querySelectorAll('button.pick').forEach(b=>b.onclick=()=>choose(b.dataset.v));
document.querySelectorAll('input[type=text]').forEach(i=>i.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(!save.disabled)save.click()}}));
document.addEventListener('keydown',e=>{if(e.target.type==='text'||!pref)return;
 const m={'1':'left','2':'tie','3':'right'}[e.key]; if(m){choose(m)} else if(e.key==='Enter'&&!save.disabled&&e.target.tagName!=='BUTTON'){save.click()}});
"""


def page(title: str, body: str) -> bytes:
    return (f"<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content='width=device-width'>"
            f"<title>{html.escape(title)}</title><style>{CSS}</style>{body}<div class=zoom></div><script>{JS}</script></html>").encode()


def make_handler(store: Store):
    ids = [p["id"] for p in store.pairs]

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send(self, code, body, ctype="text/html; charset=utf-8"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def index(self):
            ans = store.answers()
            links = " ".join(f"<a class='{'done' if i in ans else ''}' href='/p/{i}'>{i}</a>" for i in ids)
            nxt = next((i for i in ids if i not in ans), None)
            demo = "<p><b>Practice mode:</b> test-page screenshots, nothing is saved.</p>" if store.demo else ""
            body = (f"<header><h1>Which page better serves Dana, her staff and the part-timers?</h1>"
                    f"<span class=progress>{len(ans)} of {len(ids)} rated</span></header><main>{demo}"
                    f"<div class=brief>{brief_html(store.spec)}</div>"
                    f"<p>Each pair is two pages built for this brief, shown in the same six moments. Pick the one that would "
                    f"serve these people better, as a design. Optionally, also say which looks made for this shop rather than "
                    f"a template Choosing doesn't save: add a note if you like, then <b>Save and next</b>. Keys: <b>1</b> left, <b>2</b> can't separate, <b>3</b> right, <b>Enter</b> saves. "
                    f"Click a screenshot to see it full size.</p>"
                    + (f"<p><a href='/p/{nxt}'><b>{'Start' if not ans else 'Continue'}: {nxt}</b></a></p>" if nxt else "<p><b>All pairs rated. Thank you.</b></p>")
                    + f"<div class=list>{links}</div></main>")
            self.send(200, page("Pairs", body))

        def pair(self, pid):
            ans = store.answers().get(pid, {})
            i = ids.index(pid)
            rows = []
            for n, (_, cap, _) in enumerate(store.captions[(pid, "left")], 1):
                cols = []
                for s in SIDES:
                    _, _, reached = store.captions[(pid, s)][n - 1]
                    cap_s = store.captions[(pid, s)][n - 1][1]
                    inner = f"<img src='/img/{pid}/{s}/{n}' alt='{s} screen {n}' loading='lazy'>" if reached else "<div class=missing>not reached</div>"
                    extra = f"<div style='font-size:12px;color:#59636e'>{html.escape(cap_s[len(cap):])}</div>" if cap_s != cap else ""
                    cols.append(f"<div class=col><div class=side>{s.upper()}</div>{extra}{inner}</div>")
                rows.append(f"<section class=state><h3>{n}. {html.escape(cap)}</h3><div class=cols>{''.join(cols)}</div></section>")
            pressed = lambda v: "true" if ans.get("preferred") == v else "false"
            form = (f"<form method=post action='/p/{pid}'>"
                    + f"<input type=hidden name=preferred value='{ans.get('preferred', '')}'>"
                    + "".join(f"<button type=button class=pick data-v={v} aria-pressed={pressed(v)}>{lab}</button>"
                              for v, lab in (("left", "Left serves them better"), ("tie", "Can't separate"), ("right", "Right serves them better")))
                    + "<fieldset class=spec><legend>Optional: which looks made for this shop rather than a template?</legend>"
                    + "".join(f"<label><input type=radio name=specific value={v}{' checked' if ans.get('specific') == v else ''}> {lab}</label>"
                              for v, lab in (("left", "Left"), ("same", "Same"), ("right", "Right")))
                    + "</fieldset>"
                    + f"<input type=text name=reason placeholder='Why (optional)' value='{html.escape(ans.get('reason', ''), quote=True)}'>"
                    f"<button type=submit class=save{'' if ans.get('preferred') else ' disabled'}>Save and next</button>"
                    f"<input type=hidden name=t0 value='{datetime.datetime.now(datetime.timezone.utc).isoformat()}'></form>")
            nav = (f"<a href='/'>All pairs</a>" + (f" · <a href='/p/{ids[i - 1]}'>← {ids[i - 1]}</a>" if i else "")
                   + (f" · <a href='/p/{ids[i + 1]}'>{ids[i + 1]} →</a>" if i + 1 < len(ids) else ""))
            body = (f"<header><h1>Pair {pid}</h1><span class=progress>{i + 1} of {len(ids)}</span>{form}<span>{nav}</span></header>"
                    f"<main>{''.join(rows)}</main>")
            self.send(200, page(f"Pair {pid}", body))

        def do_GET(self):
            parts = [p for p in self.path.split("?")[0].split("/") if p]
            if not parts:
                return self.index()
            if parts[0] == "p" and len(parts) == 2 and parts[1] in ids:
                return self.pair(parts[1])
            if parts[0] == "img" and len(parts) == 4 and parts[2] in SIDES and parts[3].isdigit():
                f = store.images.get((parts[1], parts[2], int(parts[3])))
                if f:
                    return self.send(200, f.read_bytes(), "image/png")
            self.send(404, b"not found", "text/plain")

        def do_POST(self):
            parts = [p for p in self.path.split("/") if p]
            if len(parts) != 2 or parts[0] != "p" or parts[1] not in ids:
                return self.send(404, b"not found", "text/plain")
            from urllib.parse import parse_qs
            n = int(self.headers.get("Content-Length") or 0)
            form = {k: v[0] for k, v in parse_qs(self.rfile.read(n).decode()).items()}
            if form.get("preferred") not in ("left", "right", "tie"):
                return self.send(400, b"preferred must be left, right or tie", "text/plain")
            now = datetime.datetime.now(datetime.timezone.utc)
            try:
                secs = round((now - datetime.datetime.fromisoformat(form.get("t0", ""))).total_seconds(), 1)
            except ValueError:
                secs = None
            store.record({"pair": parts[1], "preferred": form["preferred"],
                          "specific": form.get("specific") if form.get("specific") in ("left", "right", "same") else None,
                          "reason": form.get("reason", ""),
                          "at": now.isoformat(), "seconds_on_pair": secs, "rater": "phil"})
            i = ids.index(parts[1])
            ans = store.answers()
            nxt = next((x for x in ids[i + 1:] + ids[:i] if x not in ans), None) if not store.demo else (ids[i + 1] if i + 1 < len(ids) else None)
            self.send_response(303)
            self.send_header("Location", f"/p/{nxt}" if nxt else "/")
            self.end_headers()

    return H


def main():
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8766
    if "--demo" in sys.argv:
        store = Store(None, None, demo=True)
    else:
        if "--screens" not in sys.argv:
            raise SystemExit("--screens <folder> is required (the pilot is rated on screens-v1.3)")
        store = Store(Path(sys.argv[1]).resolve(), sys.argv[sys.argv.index("--screens") + 1], demo=False)
    print(f"{len(store.pairs)} pairs on http://127.0.0.1:{port}/" + (" (demo, nothing saved)" if store.demo else f" -> {store.out}"), flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), make_handler(store)).serve_forever()


if __name__ == "__main__":
    main()
