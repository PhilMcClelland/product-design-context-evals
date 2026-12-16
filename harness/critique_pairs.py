#!/usr/bin/env python3
"""Task-based blind pair critique (2026-12-15; Phil: "give me a narrative of what I'm trying to accomplish").

Usage: python3 -I harness/critique_pairs.py runs/<batch> --screens <folder> [--port 8767]
       python3 -I harness/critique_pairs.py --demo [--port 8767]   # test-page variants, nothing saved
Captures must come from `screenshot.mjs --walkthrough` (each state's path recorded: a frame before every press, the
pressed control boxed). Per pair, the brief's four jobs in the brief's order. Each job opens with its narrative in the
brief's words (never the semantics' words), then both builds' paths side by side, ending on the result. The rater
picks per job (left / can't separate / right, plus slight/clear/strong) and then overall. The overall pick is the
pre-registered measure; the job picks explain it.

Blind as rate_pairs.py: the browser sees only opaque ids, sides, job names and step captions (the control's own label).
Answers append to runs/<batch>/critique-pairs.jsonl; the latest answer per pair counts.
"""
import datetime, html, json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs

sys.path.insert(0, str(Path(__file__).resolve().parent))
import judge  # noqa: E402

ROOT = judge.ROOT
SIDES = ("left", "right")
CHOICES = (("left", "Left"), ("tie", "Can't separate"), ("right", "Right"))
STRENGTH = (("1", "slight"), ("2", "clear"), ("3", "strong"))

# The brief's jobs (narratives in the brief's words, the states that show each) and result captions are per spec:
# harness/spec_config/<spec>.json, "critique".
DEMO_PAIRS = [("v2-count-mode-dialog", "v14-lookup-view"), ("v1-always-on-inline-review", "v12-shadcn-count-tab"),
              ("v16-search-first-lookup", "v7-single-page-sections")]


class Store:
    def __init__(self, batch, folder, demo):
        self.demo, self.files = demo, {}
        spec = "inventory" if demo else json.loads((batch / "pairs.json").read_text())["pairs"][0]["spec"]
        cfg = judge.spec_config(spec)["critique"]
        self.title, self.jobs, self.result_caption = cfg["title"], cfg["jobs"], cfg["result_captions"]
        self.dialog_state = cfg.get("dialog_state", "04-typo-after-save")
        self.caption_variants = judge.spec_config(spec).get("caption_variants", {})
        if demo:
            d = Path.home() / "<workdir>" / "_demo"
            self.pairs = [{"id": f"D{i}", "left": d / l / "walk", "right": d / r / "walk"} for i, (l, r) in enumerate(DEMO_PAIRS, 1)]
            # practice answers are kept too (outside runs/, so they never mix with real ratings): a rater's time is never thrown away
            self.out = Path.home() / "<workdir>" / "_demo" / "critique-demo.jsonl"
        else:
            data = json.loads((batch / "pairs.json").read_text())
            self.pairs = [{"id": p["id"], "left": batch / p["left"] / folder, "right": batch / p["right"] / folder} for p in data["pairs"]]
            for p in self.pairs:
                for s in SIDES:
                    bad = judge.screens_ready(p[s].parent, folder)
                    if bad:
                        raise SystemExit(f"{p['id']} {s}: {bad}")
            self.out = batch / "critique-pairs.jsonl"
        self.paths = {}  # (pid, side, job) -> [ {kind, caption, key} ]
        for p in self.pairs:
            for s in SIDES:
                states = json.loads((p[s] / "screens.json").read_text())["states"]
                for job in self.jobs:
                    seq = []
                    for sid in job["states"]:
                        st = states.get(sid, {})
                        for i, step in enumerate(st.get("steps") or [], 1):
                            key = f"{sid}/s{i}"
                            self.files[(p["id"], s, key)] = p[s] / f"{sid}.steps" / step["frame"]
                            seq.append({"kind": "step", "caption": f"{step['action'].capitalize()} “{step['control']}”", "key": key})
                        if st.get("reached") and (p[s] / f"{sid}.png").exists():
                            key = f"{sid}/r"
                            self.files[(p["id"], s, key)] = p[s] / f"{sid}.png"
                            cap = (self.caption_variants.get(sid) or {}).get(st.get("via"), self.result_caption[sid]).rstrip(".")
                            if sid == self.dialog_state and st.get("dialogs"):
                                cap += f'. A browser confirm dialog appeared: "{st["dialogs"][-1]}"'
                            seq.append({"kind": "result", "caption": cap, "key": key})
                        else:
                            seq.append({"kind": "missing", "caption": f"{self.result_caption[sid]}: not reached", "key": None})
                    self.paths[(p["id"], s, job["id"])] = seq

    def answers(self):
        if not self.out or not self.out.exists():
            return {}
        last = {}
        for line in self.out.read_text().splitlines():
            e = json.loads(line)
            last[e["pair"]] = e
        return last

    def record(self, e):
        if self.out:
            with self.out.open("a") as f:
                f.write(json.dumps(e) + "\n")


CSS = """
body{font:15px/1.45 system-ui,sans-serif;margin:0;color:#1f2328;background:#f6f8fa}
header{position:sticky;top:0;z-index:3;background:#fff;border-bottom:1px solid #d0d7de;padding:8px 16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header h1{font-size:16px;margin:0}
main{padding:16px;max-width:1800px;margin:0 auto}
.job{background:#fff;border:1px solid #d0d7de;border-radius:8px;margin:0 0 28px;padding:12px 16px}
.job h2{font-size:18px;margin:0 0 4px}
.story{max-width:860px;color:#33393f;margin:0 0 12px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.side{font-weight:700;font-size:13px;letter-spacing:.04em;margin:0 0 6px}
figure{margin:0 0 12px}
figcaption{font-size:13px;color:#59636e;margin:0 0 4px}
figure.step figcaption::before{content:"\\2192  ";}
figure img{width:100%;display:block;border:1px solid #d0d7de;border-radius:4px;cursor:zoom-in}
figure.step img{max-height:360px;object-fit:cover;object-position:top}
.missing{padding:24px;text-align:center;color:#59636e;background:#eaeef2;border-radius:4px}
.ask{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px;padding-top:10px;border-top:1px solid #eaeef2}
.ask .q{font-weight:600;margin-right:4px}
fieldset{border:0;padding:0;margin:0;display:flex;gap:6px;align-items:center}
fieldset label{border:1px solid #d0d7de;border-radius:6px;padding:4px 10px;cursor:pointer;background:#f6f8fa}
fieldset label:has(input:checked){background:#0969da;color:#fff;border-color:#0969da}
fieldset input{position:absolute;opacity:0;pointer-events:none}
fieldset.str label{font-size:13px;padding:2px 8px}
input[type=text]{font:inherit;padding:6px 8px;border:1px solid #d0d7de;border-radius:6px;min-width:280px;flex:1}
button.save{font:inherit;font-weight:600;padding:8px 16px;border-radius:6px;border:1px solid #1f883d;background:#1f883d;color:#fff;cursor:pointer}
button.save:disabled{opacity:.45;cursor:default}
.overall{background:#fff8c5;border-color:#d4a72c}
a{color:#0969da}
.list a{display:inline-block;margin:2px 6px 2px 0;padding:2px 8px;border:1px solid #d0d7de;border-radius:12px;text-decoration:none;background:#fff}
.list a.done{background:#dafbe1;border-color:#4ac26b;color:#1a7f37}
.zoom{position:fixed;inset:0;background:rgba(0,0,0,.85);overflow:auto;z-index:9;display:none}
.zoom img{display:block;margin:20px auto;max-width:none}
"""
JS = """
const z=document.querySelector('.zoom');
document.querySelectorAll('figure img').forEach(i=>i.onclick=()=>{z.innerHTML='<img src="'+i.src+'">';z.style.display='block'});
z.onclick=()=>z.style.display='none';
const f=document.querySelector('form.crit'), save=document.querySelector('button.save');
function check(){ if(!f) return; const need=[...f.querySelectorAll('fieldset.pick')].map(fs=>fs.querySelector('input:checked')); save.disabled=need.some(x=>!x) }
f&&f.addEventListener('change',check); check(); window.addEventListener('pageshow',check); setTimeout(check,300);  // browsers restore answers without a change event
document.querySelectorAll('input[type=text]').forEach(i=>i.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault()}));
"""


def page(title, body):
    return (f"<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content='width=device-width'><title>{html.escape(title)}</title>"
            f"<style>{CSS}</style>{body}<div class=zoom></div><script>{JS}</script></html>").encode()


def choice_set(name, prev, extra_cls="pick", opts=CHOICES, legend=""):
    return (f"<fieldset class='{extra_cls}'><legend class=q>{html.escape(legend)}</legend>"
            + "".join(f"<label><input type=radio name={name} value={v}{' checked' if prev == v else ''}>{html.escape(lab)}</label>" for v, lab in opts)
            + "</fieldset>")


def make_handler(store):
    ids = [p["id"] for p in store.pairs]

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send(self, code, body, ctype="text/html; charset=utf-8"):
            self.send_response(code); self.send_header("Content-Type", ctype); self.send_header("Cache-Control", "no-store"); self.end_headers(); self.wfile.write(body)

        def index(self):
            ans = store.answers()
            nxt = next((i for i in ids if i not in ans), None)
            demo = "<p><b>Practice:</b> hand-made test pages. Answers are kept in a practice file, separate from the experiment.</p>" if store.demo else ""
            body = (f"<header><h1>{html.escape(store.title)}</h1><span>{len(ans)} of {len(ids)} done</span></header><main>{demo}"
                    "<div class=job><p class=story>Each pair is two pages built for the same brief. For each of the brief's four jobs "
                    "you'll read what the person is trying to do, then see how each page gets them there: every control pressed is "
                    "shown boxed in red, then the result. Pick the page that better supports that job, or <i>can't separate</i>, and how "
                    "clearly. Then make one overall call. Click any screenshot to see it full size.</p></div>"
                    + (f"<p><a href='/p/{nxt}'><b>{'Start' if not ans else 'Continue'}: {nxt}</b></a></p>" if nxt else "<p><b>All pairs done. Thank you.</b></p>")
                    + "<div class=list>" + " ".join(f"<a class='{'done' if i in ans else ''}' href='/p/{i}'>{i}</a>" for i in ids) + "</div></main>")
            self.send(200, page("Critique", body))

        def pair(self, pid):
            ans = store.answers().get(pid, {})
            i = ids.index(pid)
            sections = []
            for job in store.jobs:
                cols = []
                for s in SIDES:
                    figs = []
                    for item in store.paths[(pid, s, job["id"])]:
                        if item["kind"] == "missing":
                            figs.append(f"<figure><figcaption>{html.escape(item['caption'])}</figcaption><div class=missing>not reached</div></figure>")
                        else:
                            figs.append(f"<figure class={item['kind']}><figcaption>{html.escape(item['caption'])}</figcaption>"
                                        f"<img src='/img/{pid}/{s}/{item['key']}' alt='{s} {html.escape(item['caption'])}' loading=lazy></figure>")
                    cols.append(f"<div><p class=side>{s.upper()}</p>{''.join(figs)}</div>")
                prev = (ans.get("jobs") or {}).get(job["id"], {})
                sections.append(
                    f"<section class=job><h2>{html.escape(job['title'])}</h2><p class=story>{html.escape(job['story'])}</p>"
                    f"<div class=cols>{''.join(cols)}</div>"
                    f"<div class=ask>{choice_set(f'job_{job['id']}', prev.get('preferred'), legend='Which page better supports this?')}"
                    f"{choice_set(f'str_{job['id']}', str(prev.get('strength', '')), 'str', STRENGTH, 'How clearly?')}"
                    f"<input type=text name=note_{job['id']} placeholder='Note (optional)' value='{html.escape(prev.get('note', ''), quote=True)}'></div></section>")
            overall = (f"<section class='job overall'><h2>Overall</h2><p class=story>Having walked through the four jobs: which page "
                       f"better serves Dana, her staff and the part-timers?</p><div class=ask>"
                       f"{choice_set('overall', ans.get('preferred'), legend='Overall')}"
                       f"{choice_set('str_overall', str(ans.get('strength', '')), 'str', STRENGTH, 'How clearly?')}"
                       f"<input type=text name=reason placeholder='Why (optional)' value='{html.escape(ans.get('reason', ''), quote=True)}'>"
                       f"<input type=hidden name=t0 value='{datetime.datetime.now(datetime.timezone.utc).isoformat()}'>"
                       f"<button type=submit class=save disabled>Save and next</button></div></section>")
            nav = "<a href='/'>All pairs</a>" + (f" · <a href='/p/{ids[i - 1]}'>← {ids[i - 1]}</a>" if i else "") + (f" · <a href='/p/{ids[i + 1]}'>{ids[i + 1]} →</a>" if i + 1 < len(ids) else "")
            body = (f"<header><h1>Pair {pid}</h1><span>{i + 1} of {len(ids)}</span><span>{nav}</span></header>"
                    f"<main><form class=crit method=post action='/p/{pid}'>{''.join(sections)}{overall}</form></main>")
            self.send(200, page(f"Pair {pid}", body))

        def do_GET(self):
            parts = [p for p in self.path.split("?")[0].split("/") if p]
            if not parts:
                return self.index()
            if parts[0] == "p" and len(parts) == 2 and parts[1] in ids:
                return self.pair(parts[1])
            if parts[0] == "img" and len(parts) == 5 and parts[2] in SIDES:
                f = store.files.get((parts[1], parts[2], f"{parts[3]}/{parts[4]}"))
                if f and f.exists():
                    return self.send(200, f.read_bytes(), "image/png")
            self.send(404, b"not found", "text/plain")

        def do_POST(self):
            parts = [p for p in self.path.split("/") if p]
            if len(parts) != 2 or parts[0] != "p" or parts[1] not in ids:
                return self.send(404, b"not found", "text/plain")
            form = {k: v[0] for k, v in parse_qs(self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()).items()}
            ok = lambda v: v in ("left", "right", "tie")
            if not ok(form.get("overall")) or not all(ok(form.get(f"job_{j['id']}")) for j in store.jobs):
                return self.send(400, b"pick a side (or can't separate) for every job and overall", "text/plain")
            st = lambda k: int(form[k]) if form.get(k) in ("1", "2", "3") else None
            now = datetime.datetime.now(datetime.timezone.utc)
            try:
                secs = round((now - datetime.datetime.fromisoformat(form.get("t0", ""))).total_seconds(), 1)
            except ValueError:
                secs = None
            store.record({"pair": parts[1], "preferred": form["overall"], "strength": st("str_overall"), "reason": form.get("reason", ""),
                          "jobs": {j["id"]: {"preferred": form[f"job_{j['id']}"], "strength": st(f"str_{j['id']}"), "note": form.get(f"note_{j['id']}", "")} for j in store.jobs},
                          "at": now.isoformat(), "seconds_on_pair": secs, "rater": "phil", "format": "critique-v1"})
            i = ids.index(parts[1])
            ans = store.answers()
            nxt = (ids[i + 1] if i + 1 < len(ids) else None) if store.demo else next((x for x in ids[i + 1:] + ids[:i] if x not in ans), None)
            self.send_response(303); self.send_header("Location", f"/p/{nxt}" if nxt else "/"); self.end_headers()

    return H


def main():
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8767
    if "--demo" in sys.argv:
        store = Store(None, None, True)
    else:
        if "--screens" not in sys.argv:
            raise SystemExit("--screens <folder> is required")
        store = Store(Path(sys.argv[1]).resolve(), sys.argv[sys.argv.index("--screens") + 1], False)
    print(f"{len(store.pairs)} pairs on http://127.0.0.1:{port}/ -> {store.out}" + (" (practice)" if store.demo else ""), flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), make_handler(store)).serve_forever()


if __name__ == "__main__":
    main()
