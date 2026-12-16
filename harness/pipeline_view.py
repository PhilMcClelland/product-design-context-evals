#!/usr/bin/env python3
"""A live board of the build pipeline (Phil, 2026-12-15: "see things move through the queue").

Usage: python3 -I harness/pipeline_view.py [--port 8768]
Read-only: draws harness/pipeline.json (the stage contracts) and the run folders under runs/. Never writes, never runs
anything. Each build sits in the column of the last stage it finished; a build whose folder changed in the last two
minutes is shown "in progress" in the next stage. Builds in runs/<batch>/plan.json with no folder yet are the queue.

BLIND by default: system, condition and screenshots are hidden (builds show as opaque ids) so a rater isn't primed
before blind pairs. Labels can be shown only once the batch's pairs are fully rated, or when the batch has no pairs file.
"""
import datetime, hashlib, html, json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNS = ROOT / "runs"
PIPE = json.loads((ROOT / "harness" / "pipeline.json").read_text())
STAGES = PIPE["per_build"]
KIND_COLOUR = {"computational": "#0969da", "agent": "#8250df", "human": "#bf3989"}
ACTIVE_SECS = 120


def opaque(run_id: str) -> str:
    return "b-" + hashlib.sha256(run_id.encode()).hexdigest()[:6]


def run_stage(d: Path, cond: str):
    """(index of last finished stage, in_progress, seconds since last change)."""
    last = -1
    for i, s in enumerate(STAGES):
        if "only" in s and cond not in s["only"]:
            continue
        if (d / s["done_when"]).exists():
            last = i
    newest = max((p.stat().st_mtime for p in d.rglob("*") if p.is_file()), default=d.stat().st_mtime)
    age = time.time() - newest
    done = (d / "manifest.json").exists()
    return last, (not done and age < ACTIVE_SECS), age


def parse(run_id: str):
    p = run_id.split("__")
    return {"spec": p[0], "system": p[1], "condition": p[2], "rep": p[-1]} if len(p) >= 5 else {"spec": "?", "system": "?", "condition": "?", "rep": "?"}


def labels_allowed(batch: Path) -> tuple[bool, str]:
    pairs = batch / "pairs.json"
    if (batch / "unblinded").exists():  # a batch that will never be rated (e.g. a shakedown): unlocked on purpose
        return True, "unblinded (never rated)"
    if not pairs.exists():  # blind until every pair is rated, including the gap before the draw (fourth crit)
        return False, "no pairs drawn yet"
    n = len(json.loads(pairs.read_text())["pairs"])
    rated = set()
    for f in batch.glob("*-pairs.jsonl"):
        for line in f.read_text().splitlines():
            try:
                rated.add(json.loads(line)["pair"])
            except (json.JSONDecodeError, KeyError):
                pass
    return len(rated) >= n, f"{len(rated)} of {n} pairs rated"


def board(batch: Path, show: bool):
    plan = json.loads((batch / "plan.json").read_text())["runs"] if (batch / "plan.json").exists() else []
    dirs = {d.name: d for d in batch.iterdir() if d.is_dir() and "__" in d.name and "." not in d.name}
    ids = plan + sorted(r for r in dirs if r not in plan)
    cols = {"queue": []} | {s["id"]: [] for s in STAGES}
    for rid in ids:
        meta = parse(rid)
        if rid not in dirs:
            cols["queue"].append((rid, meta, None, False, None))
            continue
        last, active, age = run_stage(dirs[rid], meta["condition"])
        col = STAGES[last]["id"] if last >= 0 else "queue"
        cols[col].append((rid, meta, dirs[rid], active, age))
    return cols


CSS = """
body{font:14px/1.4 system-ui,sans-serif;margin:0;background:#f6f8fa;color:#1f2328}
header{background:#fff;border-bottom:1px solid #d0d7de;padding:10px 16px;display:flex;gap:16px;align-items:baseline;flex-wrap:wrap;position:sticky;top:0;z-index:2}
header h1{font-size:16px;margin:0} main{padding:12px 16px}
.board{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(150px,1fr);gap:8px;overflow-x:auto}
.cards{display:flex;flex-wrap:wrap;gap:4px}
.col{background:#fff;border:1px solid #d0d7de;border-radius:8px;padding:8px;min-height:120px}
.col h2{font-size:13px;margin:0 0 2px} .kind{font-size:11px;font-weight:600;letter-spacing:.03em}
.contract{font-size:12px;color:#59636e;margin:4px 0 8px} details summary{cursor:pointer;font-size:12px;color:#0969da}
.card{border:1px solid #d0d7de;border-radius:6px;padding:3px 6px;background:#f6f8fa;font-size:12px}
.card.active{border-color:#bf8700;background:#fff8c5} .card .id{font-weight:600}
.count{color:#59636e;font-weight:400} .arrow{align-self:center;color:#8c959f}
ul{margin:2px 0 4px 16px;padding:0} a{color:#0969da}
.batches li{margin:4px 0} .post{margin-top:16px;display:flex;gap:10px;flex-wrap:wrap}
.post .col{min-height:0;flex:1 1 260px}
"""


def contract_html(s):
    lst = lambda xs: "<ul>" + "".join(f"<li>{html.escape(x)}</li>" for x in xs) + "</ul>"
    only = f"<div class=contract>Only for {', '.join(s['only'])}</div>" if s.get("only") else ""
    return (f"<span class=kind style='color:{KIND_COLOUR[s['kind']]}'>{s['kind'].upper()}</span>"
            f"<div class=contract>{html.escape(s['summary'])}</div>{only}"
            f"<details><summary>Contract</summary><b>In</b>{lst(s['inputs'])}<b>Out</b>{lst(s['outputs'])}"
            f"<b>Checks</b>{lst(s['checks'])}<div class=contract>{html.escape(s.get('script', ''))}</div></details>")


def card(rid, meta, d, active, age, show):
    name = f"{meta['system']} · {meta['condition']} · {meta['rep']}" if show else opaque(rid)
    extra = ""
    if d is not None and show and (d / "scores.json").exists():
        sc = json.loads((d / "scores.json").read_text())
        co = json.loads((d / "cost.json").read_text()) if (d / "cost.json").exists() else {}
        extra = f"<div>B {sc.get('b_pass_rate', '-')} · ${co.get('total_cost_usd', 0):.2f}</div>"
    state = f"<div>in progress · {int(age // 60)}m{int(age % 60):02d}s since last write</div>" if active else ""
    return f"<div class='card{' active' if active else ''}'><div class=id>{html.escape(name)}</div>{state}{extra}</div>"


def page_batch(name, show_req):
    batch = RUNS / name
    allowed, why = labels_allowed(batch)
    show = show_req and allowed
    cols = board(batch, show)
    total = sum(len(v) for v in cols.values())
    blind = ("<b>Blind</b>: builds show as opaque ids (" + html.escape(why) + ")." +
             (" <a href='?labels=1'>Show labels</a>" if allowed else " Labels unlock when every pair is rated.")) if not show else "<a href='?'>Hide labels</a>"
    out = [f"<section class=col><h2>Queue <span class=count>({len(cols['queue'])})</span></h2><div class=contract>Planned, not started.</div>"
           + "<div class=cards>" + "".join(card(*c, show) for c in cols["queue"][:60]) + "</div>" + (f"<div class=contract>… {len(cols['queue']) - 60} more</div>" if len(cols['queue']) > 60 else "") + "</section>"]
    for s in STAGES:
        items = cols[s["id"]]
        out.append(f"<section class=col><h2>{html.escape(s['title'])} <span class=count>({len(items)})</span></h2>{contract_html(s)}"
                   + "<div class=cards>" + "".join(card(*c, show) for c in items) + "</div></section>")
    post = "".join(f"<section class=col><h2>{html.escape(s['title'])}</h2>{contract_html(s)}"
                   f"<div class=contract>{len(list(batch.glob(s['done_glob']))) if s.get('done_glob') else '-'} outputs so far</div></section>"
                   for s in PIPE["per_batch"])
    now = datetime.datetime.now().strftime("%H:%M:%S")
    return (f"<header><h1>{html.escape(name)}</h1><span>{total} builds</span><span>{blind}</span><span class=count>updated {now}</span>"
            f"<a href='/'>All batches</a></header><main><div class=board>{''.join(out)}</div>"
            f"<h2 style='font-size:14px;margin:18px 0 4px'>After the batch</h2><div class=post>{post}</div></main>")


def page_index():
    rows = []
    for b in sorted((p for p in RUNS.iterdir() if p.is_dir()), reverse=True):
        n = sum(1 for d in b.iterdir() if d.is_dir() and "__" in d.name and "." not in d.name)
        rows.append(f"<li><a href='/b/{html.escape(b.name)}'>{html.escape(b.name)}</a> <span class=count>{n} builds</span></li>")
    stages = "".join(f"<section class=col><h2>{html.escape(s['title'])}</h2>{contract_html(s)}</section>" for s in STAGES + PIPE["per_batch"])
    return (f"<header><h1>Pipeline</h1><span class=count>{html.escape(PIPE['about'][:160])}…</span></header><main>"
            f"<p><a href='/dev/invoicing'>Test-development line</a> (how specs and tests get to frozen)</p><h2 style='font-size:14px'>Batches</h2><ul class=batches>{''.join(rows)}</ul>"
            f"<h2 style='font-size:14px'>Stages and their contracts</h2><div class=post>{stages}</div></main>")


DEV = ROOT / "docs" / "process" / "test-dev.json"
DEV_COLOUR = {"machine": ("#ffffff", "#8c959f", ""), "agent": ("#ffffff", "#8250df", ""), "human": ("#ffffff", "#bf3989", ""),
              "gate": ("#ffffff", "#0969da", ""), "qa": ("#fff8e6", "#d4a72c", "5,4")}


def page_dev(spec):
    g = json.loads(DEV.read_text())
    nodes, W, H = g["nodes"], 150, 64
    rounds = g["rounds"].get(spec, [])
    per = {}
    for r in rounds:
        per.setdefault(r["node"], []).append(r)
    svg = ['<svg viewBox="0 0 1140 430" width="100%" style="max-width:1140px;font:12px system-ui">',
           '<defs><marker id=a markerWidth=8 markerHeight=8 refX=7 refY=4 orient=auto><path d="M0,0 L8,4 L0,8 z" fill="#8c959f"/></marker></defs>',
           '<text x=10 y=60 font-weight=700 fill="#59636e" font-size=11>SPEC AND TESTS</text><text x=10 y=310 font-weight=700 fill="#59636e" font-size=11>QA: CHECKS ON THE CHECKS</text>']
    c = lambda n: (nodes[n]["x"] + W / 2, nodes[n]["y"] + H / 2)
    for a_, b_ in g["belts"]:
        (x1, y1), (x2, y2) = c(a_), c(b_)
        svg.append(f'<line x1={x1 + W/2} y1={y1} x2={x2 - W/2 - 2} y2={y2} stroke="#8c959f" stroke-width=2 marker-end="url(#a)"/>')
    for k, n in nodes.items():
        if n.get("audits"):
            (x1, y1), (x2, y2) = c(k), c(n["audits"])
            svg.append(f'<line x1={x1} y1={y1 - H/2} x2={x2} y2={y2 + H/2} stroke="#d4a72c" stroke-dasharray="3,3"/>')
    for i, (src, dst, label) in enumerate(g["returns"]):
        (x1, y1), (x2, y2) = c(src), c(dst)
        yy = 40 + i * 14
        svg.append(f'<path d="M{x1},{y1 - H/2} V{yy} H{x2} V{y2 - H/2 - 2}" fill=none stroke="#8c959f" stroke-dasharray="5,4" marker-end="url(#a)"/>'
                   f'<text x={(x1 + x2) / 2} y={yy - 3} text-anchor=middle fill="#59636e" font-size=10>{html.escape(label)}</text>')
    for k, n in nodes.items():
        fill, stroke, dash = DEV_COLOUR[n["kind"]]
        cnt = len(per.get(k, []))
        miss = sum(1 for r in per.get(k, []) if r.get("verdict") == "miss")
        badge = f'<text x={n["x"] + W - 6} y={n["y"] + 14} text-anchor=end fill="{"#cf222e" if miss else "#1a7f37"}" font-size=10>{cnt} round{"s" if cnt != 1 else ""}</text>' if cnt else ""
        kind = n["kind"] + (" · human" if n.get("human") else "")
        svg.append(f'<a href="?node={k}"><rect x={n["x"]} y={n["y"]} width={W} height={H} rx=6 fill="{fill}" stroke="{stroke}" stroke-width=2 stroke-dasharray="{dash}"/>'
                   f'<text x={n["x"] + W/2} y={n["y"] + 30} text-anchor=middle font-weight=600>{html.escape(n["title"])}</text>'
                   f'<text x={n["x"] + W/2} y={n["y"] + 48} text-anchor=middle fill="#59636e" font-size=10>{html.escape(kind)}</text>{badge}</a>')
    svg.append("</svg>")
    return svg, per, rounds, nodes


COMPARE = [
    ("Eval set", "Specs + seeded discriminators (facts.json)", "Same job; ours is built to discriminate specific rules, not to cover real traffic"),
    ("Validate (gate)", "Spec checks in CI; typecheck/lint/build in the build pipeline", "Same: checks written independently of the model"),
    ("Mutation tests (QA)", "Should-fail variant pages: one planted defect each", "Same idea, at the level of whole designs rather than code edits"),
    ("(none)", "Should-pass variant pages, structurally varied", "Ours adds a check the course map lacks: false alarms. Every inventory test error was a check failing correct work"),
    ("Broken specs (QA)", "Gate review hunting leniency", "Ours is an agent, not a deterministic checker: its fixes are hypotheses too (inventory rc2 and rc3), so they go back through Validation before they count"),
    ("Judge intent + Kappa vs humans (QA)", "Opus judges + κ against Phil's blind critique", "Same, and the κ result (0.08) is the course's 'trust the judge, or fix it' in practice"),
    ("Stats gate", "Pre-registered thresholds (59/100), CIs, exploratory vs confirmatory", "Same; ours also fixes the measure before data (job types, H8 home cells)"),
    ("Preview (human gate)", "Phil's approvals: brief, canonical, rubric, freeze", "Same role: a person approves what later runs copy"),
    ("Monitor → recycle into eval set", "Pilot test errors → new variants; review findings → new rcs", "Same loop, but offline only: there's no live line, so nothing ships"),
]


def page_dev_full(spec, node):
    svg, per, rounds, nodes = page_dev(spec)
    specs = " · ".join(f"<a href='/dev/{s}'>{s}</a>" for s in json.loads(DEV.read_text())["rounds"])
    panel = ""
    if node in nodes:
        n = nodes[node]
        lst = lambda xs: "<ul>" + "".join(f"<li>{html.escape(x)}</li>" for x in xs) + "</ul>"
        rs = "".join(f"<li>{html.escape(r['date'])}: {html.escape(r['what'])}"
                     + (f" <b style='color:{'#cf222e' if r['verdict'] == 'miss' else '#1a7f37'}'>{r['verdict'].upper()}</b>" if r.get("verdict") else "")
                     + (f" <span class=count>({html.escape(r['link'])})</span>" if r.get("link") else "") + "</li>" for r in per.get(node, []))
        panel = (f"<div class=post><section class=col><h2>{html.escape(n['title'])}: input</h2>{lst(n['input'])}</section>"
                 f"<section class=col><h2>Procedure</h2>{lst(n['proc'])}</section><section class=col><h2>Output</h2>{lst(n['output'])}</section>"
                 f"<section class=col><h2>Rounds here ({spec})</h2><ul>{rs or '<li>none yet</li>'}</ul></section></div>")
    timeline = "".join(f"<li><b>{html.escape(nodes[r['node']]['title'])}</b> · {html.escape(r['date'])}: {html.escape(r['what'])}"
                       + (f" <b style='color:{'#cf222e' if r['verdict'] == 'miss' else '#1a7f37'}'>{r['verdict'].upper()}</b>" if r.get("verdict") else "") + "</li>" for r in rounds)
    cmp = "".join(f"<tr><td>{html.escape(a)}</td><td>{html.escape(b)}</td><td>{html.escape(c)}</td></tr>" for a, b, c in COMPARE)
    return (f"<header><h1>Test-development line: {html.escape(spec)}</h1><span>{specs}</span><a href='/'>Build pipeline</a></header><main>"
            f"<p class=contract>Machines (white), gates (blue), QA that tests the checks (dashed amber); belts move work right, dashed belts send it back. "
            f"Click a machine for its contract and this spec's rounds there.</p>{''.join(svg)}{panel}"
            f"<h2 style='font-size:14px'>Every round, in order</h2><ol>{timeline}</ol>"
            f"<h2 style='font-size:14px'>Compared with the course's verification line</h2>"
            f"<table style='border-collapse:collapse;font-size:13px' border=1 cellpadding=6><tr><th>Course machine</th><th>Here</th><th>Same or different</th></tr>{cmp}</table></main>")


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        path, _, q = self.path.partition("?")
        parts = [p for p in path.split("/") if p]
        if not parts:
            body = page_index(); refresh = ""
        elif parts[0] == "dev" and len(parts) == 2:
            node = dict(x.split("=", 1) for x in q.split("&") if "=" in x).get("node", "")
            body = page_dev_full(parts[1], node); refresh = ""
        elif parts[0] == "b" and len(parts) == 2 and (RUNS / parts[1]).is_dir():
            body = page_batch(parts[1], "labels=1" in q); refresh = "<meta http-equiv=refresh content=5>"
        else:
            self.send_response(404); self.end_headers(); return
        doc = f"<!doctype html><meta charset=utf-8>{refresh}<title>Pipeline</title><style>{CSS}</style>{body}"
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Cache-Control", "no-store")
        self.end_headers(); self.wfile.write(doc.encode())


if __name__ == "__main__":
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8768
    print(f"pipeline board on http://127.0.0.1:{port}/", flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
