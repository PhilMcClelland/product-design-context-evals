#!/usr/bin/env python3
"""Spike (2026-12-22): an LLM navigator attempts one brief-level job in a built app; code judges the outcome.

Usage:
  python3 -I harness/agentnav/nav.py <spec> <job> <target> --model haiku|sonnet --rep N [--label L]
  target: variant:<name>  (harness/variants/<spec>/<name>, built on its scaffold in scratch)
          ws:<workspace_id> (a kept workspace, <workdir>/w/<id>/repo, built into a scratch outDir; its dist/ is never touched)

The navigator is `claude -p` with only the Playwright MCP server's browser tools (no evaluate, run_code, file upload,
network or console tools; no built-in tools at all), a short system prompt, an empty HOME and an empty cwd. The browser
may request only the app's own origin. Its prompt holds the job (jobs.json, brief-level words), who it is, and the URL.
It ends with DONE or CANT-FIND; code (judge.mjs) decides pass from the mock API's log, which serve.mjs records.
"""
import argparse, hashlib, json, os, shutil, signal, socket, subprocess, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SCRATCH = Path.home() / "<workdir>" / "spike-nav"
MCP_CLI = SCRATCH / "node_modules" / "@playwright" / "mcp" / "cli.js"
CHROME = next((Path.home() / ".cache" / "ms-playwright").glob("chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell"), None) \
    or next((Path.home() / ".cache" / "ms-playwright").glob("chromium_headless_shell-*/*/chrome-headless-shell"))
TOKEN_FILE = Path.home() / ".config" / "dme" / "claude-oauth-token"
# Browser tools the navigator may use: look (snapshot, screenshot), act (click, type, fill, select, key, hover, drag,
# dialogs), wait, go back, tabs, and navigate (it needs one load of the URL; the origin allow-list keeps it in the app).
# browser_find searches the snapshot text (a person's Ctrl+F). Withheld: script access (evaluate, run_code_unsafe),
# files (upload, drop), network and console reading, media emulation.
TOOLS = ["browser_snapshot", "browser_find", "browser_take_screenshot", "browser_click", "browser_type", "browser_fill_form",
         "browser_select_option", "browser_press_key", "browser_hover", "browser_drag", "browser_handle_dialog",
         "browser_wait_for", "browser_navigate", "browser_navigate_back", "browser_tabs", "browser_close", "browser_resize"]
# Denied by name as well as left off the allow-list: read-only MCP tools ran without being allowed in the smoke test
# (browser_find), so the deny-list is the gate. The init event's tool list is saved per attempt to check it.
DENY = ["browser_evaluate", "browser_run_code", "browser_run_code_unsafe", "browser_file_upload", "browser_drop",
        "browser_network_request", "browser_network_requests", "browser_console_messages", "browser_emulate_media",
        "browser_install", "browser_pdf_save", "browser_mouse_click_xy", "browser_mouse_move_xy", "browser_mouse_drag_xy",
        "browser_generate_locator"]
SYSTEM = """You are testing a web app the way a person would use it, with only a browser. You can look at the page (accessibility snapshot or screenshot) and use it with clicks, typing and keys, like a person with a mouse and keyboard. You can't see the app's code, and you must not change the address in the browser except to open the URL you are given.

Do the job you are given in this app, as the person named. Use only what the app offers on screen. If a step needs something the app doesn't seem to offer, look around the app properly first (views, tabs, menus, the issue or item itself) before deciding it can't be done. Take any steps the app requires on the way to the job (for example filling required fields, or triaging an issue before it can be closed), but nothing beyond the job.

When you have finished, or decided you can't, stop and end your reply with exactly one line:
RESULT: DONE
or
RESULT: CANT-FIND: <the step you couldn't find a way to do>
Say DONE only if you completed every part of the job in the app. You are not asked to judge whether the app is good."""


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


def build(spec, target):
    kind, name = target.split(":", 1)
    out = SCRATCH / "builds" / f"{spec}-{kind}-{name}"
    dist = out / "dist"
    if (dist / "index.html").exists():
        return dist
    out.mkdir(parents=True, exist_ok=True)
    if kind == "variant":
        src = ROOT / "harness" / "variants" / spec / name
        system = (src / "system.txt").read_text().strip() if (src / "system.txt").exists() else "none"
        import hashlib
        key = hashlib.sha256((ROOT / "systems" / system / "scaffold" / "package-lock.json").read_bytes()).hexdigest()[:12]
        cache = Path.home() / "<workdir>" / ".cache" / f"{system}-{key}" / "node_modules"
        ws = out / "ws"
        if ws.exists():
            shutil.rmtree(ws)
        shutil.copytree(ROOT / "systems" / system / "scaffold", ws)
        shutil.copytree(ROOT / "specs" / spec / "data", ws / "src" / "api")
        for f in src.iterdir():
            if f.name != "system.txt":
                shutil.copy(f, ws / "src" / f.name)
        subprocess.run(["cp", "-al", str(cache), str(ws / "node_modules")], check=True)
        repo = ws
    elif kind == "blind":  # blind:<opaque id>; the caller (blind.py) maps the id to a workspace repo in memory only
        repo = BLIND_REPOS[name]
    else:
        repo = Path.home() / "<workdir>" / "w" / name / "repo"
    p = subprocess.run([str(repo / "node_modules" / ".bin" / "vite"), "build", "--outDir", str(dist), "--emptyOutDir", "--logLevel", "error"],
                       cwd=repo, capture_output=True, text=True, timeout=600)
    if p.returncode or not (dist / "index.html").exists():
        raise SystemExit(f"build failed for {target}: {p.stdout[-2000:]}{p.stderr[-2000:]}")
    return dist


MOUSE = "\n\nReach things with the mouse, as most people do: click what you see. Use the keyboard only to type into fields, to choose in a list you opened, and for Enter or Escape in a field or dialog. Don't move focus around the page with Tab to get past something you can't click."


XY = " If a click fails because something covers the element, click a part of it you can see, by its position on the page (browser_mouse_click_xy; the snapshot gives each element's box). That click lands on whatever is on top at that point, as a real mouse does."


FROZEN = HERE / "frozen.json"
BLIND_REPOS = {}  # opaque id -> workspace repo, filled by blind.py; keeps workspace ids out of paths and results


def system_prompt(variant):
    return SYSTEM + (MOUSE if variant in ("mouse", "mousexy") else "") + (XY if variant == "mousexy" else "")


def frozen():
    """The frozen config (frozen.json): model ID, prompt arm, and hashes of jobs.json and the system prompt. Refuses to run if
    either file no longer matches what was frozen."""
    f = json.loads(FROZEN.read_text())
    jobs_sha = hashlib.sha256((HERE / "jobs.json").read_bytes()).hexdigest()
    sys_sha = hashlib.sha256(system_prompt(f["variant"]).encode()).hexdigest()
    if jobs_sha != f["jobs_sha256"] or sys_sha != f["system_prompt_sha256"]:
        raise SystemExit(f"frozen config mismatch: jobs {jobs_sha[:12]} vs {f['jobs_sha256'][:12]}, prompt {sys_sha[:12]} vs {f['system_prompt_sha256'][:12]}")
    return f


def attempt_scored(spec, job, target, rep, label):
    """A frozen-config attempt. An attempt with a non-zero exit or no RESULT line is an infrastructure error: it is moved to
    <workdir>/spike-nav/dead/ and re-run (up to max_tries), never scored."""
    f = frozen()
    for k in range(f["max_tries"]):
        r = attempt(spec, job, target, f["model"], rep, label, f["variant"])
        if r["exit"] == 0 and r["nav"] != "none":
            return r
        d = SCRATCH / "out" / label / f"{spec}--{target.replace(':', '-')}--{job}--{f['model']}--{f['variant']}--r{rep}"
        dead = SCRATCH / "dead" / label / f"{d.name}--try{k + 1}"
        dead.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(d), str(dead))
    return {**r, "outcome": "infra-error"}


def attempt(spec, job, target, model, rep, label, variant=""):
    jobs = json.loads((HERE / "jobs.json").read_text())[spec]
    J = jobs["jobs"][job]
    dist = build(spec, target)
    rdir = SCRATCH / "out" / label / f"{spec}--{target.replace(':', '-')}--{job}--{model}{'--' + variant if variant else ''}--r{rep}"
    if (rdir / "result.json").exists():
        return json.loads((rdir / "result.json").read_text())
    if rdir.exists():
        shutil.rmtree(rdir)
    rdir.mkdir(parents=True)
    port = free_port()
    loads = rdir / "loads.json"
    srv = subprocess.Popen(["node", str(HERE / "serve.mjs"), str(dist), str(port), str(loads), jobs["clock"]], stdout=subprocess.DEVNULL, stderr=open(rdir / "serve.stderr.txt", "wb"))
    tmp = Path(tempfile.mkdtemp(prefix="nav-", dir=SCRATCH / "tmp" if (SCRATCH / "tmp").exists() else None))
    home, cwd = tmp / "home", tmp / "cwd"
    home.mkdir(); cwd.mkdir()
    url = f"http://127.0.0.1:{port}/" + (f"?user={J['user']}" if J["user"] else "")
    cfg = {"browser": {"browserName": "chromium", "isolated": True,
                       "launchOptions": {"headless": True, "executablePath": str(CHROME)},
                       "contextOptions": {"viewport": {"width": 1280, "height": 800}, "locale": "en-CA", "timezoneId": "America/Toronto"}},
           "network": {"allowedOrigins": [f"http://127.0.0.1:{port}"]},
           "outputDir": str(tmp / "pw-out"), "imageResponses": "allow", "capabilities": ["core", "core-navigation", "core-tabs", "core-input"] + (["vision"] if variant == "mousexy" else []),
           **({"snapshot": {"boxes": True}} if variant == "mousexy" else {})}
    (tmp / "pw.json").write_text(json.dumps(cfg))
    mcp = {"mcpServers": {"pw": {"command": "node", "args": [str(MCP_CLI), "--config", str(tmp / "pw.json")]}}}
    (tmp / "mcp.json").write_text(json.dumps(mcp))
    prompt = f"You are {J['as']}.\nThe app is at {url}\n\nThe job: {J['task']}"
    (rdir / "prompt.txt").write_text(prompt)
    args = ["claude", "-p", "--model", model, "--output-format", "stream-json", "--verbose",
            "--setting-sources", "project", "--strict-mcp-config", "--mcp-config", str(tmp / "mcp.json"),
            "--tools", "", "--system-prompt", system_prompt(variant), "--max-budget-usd", "2",
            "--allowedTools", *[f"mcp__pw__{t}" for t in TOOLS + (["browser_mouse_click_xy"] if variant == "mousexy" else [])],
            "--disallowedTools", *[f"mcp__pw__{t}" for t in DENY if not (variant == "mousexy" and t == "browser_mouse_click_xy")]]
    env = {"PATH": os.environ["PATH"], "HOME": str(home), "CLAUDE_CODE_OAUTH_TOKEN": TOKEN_FILE.read_text().strip(),
           "TZ": "America/Toronto", "DISABLE_AUTOUPDATER": "1", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1"}
    t0 = time.time()
    code = None
    with open(rdir / "stream.jsonl", "wb") as so, open(rdir / "stderr.txt", "wb") as se:
        p = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.PIPE, stdout=so, stderr=se, start_new_session=True)
        try:
            p.communicate(prompt.encode(), timeout=900)
            code = p.returncode
        except subprocess.TimeoutExpired:
            os.killpg(p.pid, signal.SIGKILL); p.wait(); code = 124
    secs = time.time() - t0
    time.sleep(1.5)  # last log post
    srv.send_signal(signal.SIGTERM); srv.wait(timeout=10)
    shutil.rmtree(tmp, ignore_errors=True)
    # the navigator's report, cost, turns, tool calls
    final, cost, turns, model_used, tools = "", None, None, None, {}
    for line in open(rdir / "stream.jsonl", encoding="utf8", errors="replace"):
        try:
            e = json.loads(line)
        except Exception:
            continue
        if e.get("type") == "system" and e.get("subtype") == "init":
            model_used = e.get("model"); (rdir / "init_tools.json").write_text(json.dumps(e.get("tools")))
        if e.get("type") == "assistant":
            for c in e["message"].get("content", []):
                if c.get("type") == "tool_use":
                    tools[c["name"].replace("mcp__pw__", "")] = tools.get(c["name"].replace("mcp__pw__", ""), 0) + 1
        if e.get("type") == "result":
            final = e.get("result") or ""; cost = e.get("total_cost_usd"); turns = e.get("num_turns")
    last = [l for l in final.strip().splitlines() if l.strip().upper().startswith("RESULT:")]
    navr = "none"
    if last:
        navr = "done" if "DONE" in last[-1].upper() and "CANT" not in last[-1].upper() else "cant-find"
    j = subprocess.run(["node", str(HERE / "judge.mjs"), spec, job, str(loads), navr], capture_output=True, text=True)
    try:
        judged = json.loads(j.stdout.strip().splitlines()[-1])
    except Exception:
        judged = {"outcome": "error", "evidence": (j.stdout + j.stderr)[-1000:]}
    res = {"variant": variant, "spec": spec, "job": job, "target": target, "model": model, "model_used": model_used, "rep": rep, "exit": code,
           "secs": round(secs, 1), "cost_usd": cost, "turns": turns, "tools": tools, "nav": navr,
           "nav_last": (last[-1] if last else final.strip()[-300:]), **judged}
    (rdir / "result.json").write_text(json.dumps(res, indent=1))
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("spec"); ap.add_argument("job"); ap.add_argument("target")
    ap.add_argument("--model", default="haiku"); ap.add_argument("--rep", type=int, default=1); ap.add_argument("--label", default="dev")
    a = ap.parse_args()
    r = attempt(a.spec, a.job, a.target, a.model, a.rep, a.label)
    print(json.dumps({k: r[k] for k in ("target", "job", "model", "outcome", "nav", "secs", "cost_usd", "turns", "evidence")}))
