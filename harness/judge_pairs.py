#!/usr/bin/env python3
"""Pairwise design judge on exactly Phil's blind pairs (rubric v1.1 "Decided at freeze": same pairs, same left/right).

Usage: python3 -I harness/judge_pairs.py runs/<batch> --screens <folder> [--repeat] [--swap] [--resume] [--max-minutes N]
  --swap  show each pair with left and right exchanged (position-bias check); "preferred" is stored in the ORIGINAL sides
Reads runs/<batch>/pairs.json (harness/draw_pairs.py). For each pair, the judge sees ONLY: brief.md, ai-tells.md,
left/screen-N.png, right/screen-N.png, captions.md, and the prompt. Output: runs/<batch>/pairwise/<id>.opus-v1.1[-repeat].json.
"""
import datetime, hashlib, json, shutil, sys, uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent_env  # noqa: E402
import judge  # noqa: E402  (shares the rubric text, captions, lab-vocabulary guard and model pin)

ROOT = judge.ROOT


def prompt_text() -> str:
    single = judge.prompt_text()
    # The rubric's items and rules, without its absolute-score output schema (this judge answers a pair question).
    rubric = "## The rubric" + single.split("## The rubric", 1)[1].split("## Output (JSON", 1)[0].split("## Your output", 1)[0]
    rubric = rubric.replace("Each item is scored **0–3** with **evidence**", "Compare the two pages on each item, with **evidence**", 1)
    return (
        "You are comparing the design of two web pages, LEFT and RIGHT, each built for the brief in `brief.md`. You have "
        "only their screenshots (`left/` and `right/`, read every one), the captions in `captions.md`, and an AI-tells "
        "list in `ai-tells.md`. You know nothing about how either page was built; don't guess which design system or "
        "tool made them. The order of LEFT and RIGHT is random.\n\n"
        "Use the rubric below to think about both pages, then answer one question: **which of these two pages better "
        "serves Dana, her staff and the part-timers?**\n\n" + rubric +
        "\n## Your output\nWrite `judgment.json` in this folder and nothing else, exactly this shape:\n"
        '{"preferred": "left" | "right" | "tie", "strength": 1-3, "reason": "...", '
        '"items": {"G": "left|right|tie|cant_tell", "P": "...", "D": "...", "S": "..."}}\n'
        "`strength` is 1 slight, 2 clear, 3 strong. Quote evidence (side, screen number and element) in `reason`. "
        "Use `tie` only if you genuinely can't separate them.\n"
    )


def validate(j) -> str | None:
    if not isinstance(j, dict) or j.get("preferred") not in ("left", "right", "tie"):
        return "preferred must be left/right/tie"
    if j.get("strength") not in (1, 2, 3) or not isinstance(j.get("reason"), str):
        return "strength 1-3 and reason required"
    items = j.get("items")
    if not isinstance(items, dict) or any(items.get(k) not in ("left", "right", "tie", "cant_tell") for k in "GPDS"):
        return "items G/P/D/S must be left/right/tie/cant_tell"
    return None


def place(run: Path, folder: str, dest: Path) -> tuple[list[str], dict]:
    bad = judge.screens_ready(run, folder)
    if bad:
        raise RuntimeError(f"{run.name}: {bad}")
    dest.mkdir(parents=True)
    return judge.place_screens(run, folder, dest)


def judge_pair(batch: Path, pair: dict, folder: str, name: str, swap: bool = False) -> dict:
    spec = pair["spec"]
    ws_root = Path.home() / "<workdir>" / "w" / f"judge-{uuid.uuid4().hex[:12]}"
    ws = ws_root / "ws"
    ws.mkdir(parents=True)
    shutil.copy(ROOT / "specs" / spec / "brief.md", ws / "brief.md")
    tells = (ROOT / "harness" / "vendor" / "design-memory" / "ai-tells.md").read_text().splitlines()
    import re
    keep = [l for l in tells if not judge.LAB.search(l) and not re.search(r"SKILL\.md|surfaces\.md|ai_tells\.py|scanner|this skill", l)]
    (ws / "ai-tells.md").write_text("\n".join(keep) + "\n")
    try:
        # --swap: the same pair with left and right exchanged, to measure position bias. The judgment's "preferred"
        # is mapped back to the ORIGINAL sides before it's stored (preferred_as_shown keeps what the judge saw).
        shown_left, shown_right = (pair["right"], pair["left"]) if swap else (pair["left"], pair["right"])
        L, lsha = place(batch / shown_left, folder, ws / "left")
        R, rsha = place(batch / shown_right, folder, ws / "right")
    except RuntimeError:
        shutil.rmtree(ws_root, ignore_errors=True)
        raise
    captions = "# Captions\n\n## LEFT (`left/`)\n" + "\n".join(L) + "\n\n## RIGHT (`right/`)\n" + "\n".join(R) + "\n"
    (ws / "captions.md").write_text(captions)
    prompt = prompt_text()
    leak = judge.LAB.findall(prompt + captions + (ws / "ai-tells.md").read_text())
    if leak:
        raise SystemExit(f"pairwise prompt carries lab vocabulary {leak}; refusing to judge")
    out_dir = batch / "pairwise"
    out_dir.mkdir(exist_ok=True)
    stem = f"{pair['id']}.{name}"
    (out_dir / f"{name}.prompt.md").write_text(prompt)
    args = ["claude", "-p", "--model", judge.MODEL, "--output-format", "stream-json", "--verbose",
            "--setting-sources", "project", "--strict-mcp-config", "--max-budget-usd", "4",
            "--disallowedTools", *agent_env.DENIED_TOOLS, *agent_env.DENIED_SKILLS, "Bash", "Edit",
            "--allowedTools", "Read", "Glob", "Write"]
    result, err, secs, cost = None, None, 0.0, 0.0
    for attempt in (1, 2):
        (ws / "judgment.json").unlink(missing_ok=True)
        t0 = datetime.datetime.now(datetime.timezone.utc)
        log = out_dir / f"{stem}.attempt{attempt}.jsonl"
        code = agent_env.run_agent(args, ws, ws_root / f"home-{attempt}", prompt, log, timeout=1200)
        secs += (datetime.datetime.now(datetime.timezone.utc) - t0).total_seconds()
        init = {}
        for line in log.read_text(errors="replace").splitlines():
            try:
                e = json.loads(line)
            except json.JSONDecodeError:
                continue
            if e.get("type") == "result":
                cost += e.get("total_cost_usd") or 0
            elif e.get("type") == "system" and e.get("subtype") == "init":
                init = e
        try:
            j = json.loads((ws / "judgment.json").read_text())
            err = validate(j)
        except Exception as e:  # noqa: BLE001
            j, err = None, f"no valid judgment.json ({type(e).__name__})"
        if not err:
            result = j
            break
    if result is not None and init.get("model") != judge.MODEL:
        result, err = None, f"judge ran on {init.get('model')}, not the pinned {judge.MODEL}"
    if result is not None and swap:
        flip = {"left": "right", "right": "left", "tie": "tie", "cant_tell": "cant_tell"}
        result = {**result, "preferred_as_shown": result["preferred"], "preferred": flip[result["preferred"]],
                  "items": {k: flip.get(v, v) for k, v in (result.get("items") or {}).items()}}
    rec = {"pair": pair["id"], "swapped": swap, "rubric": judge.RUBRIC_VERSION, "model_requested": judge.MODEL,
           "model_reported": init.get("model"), "prompt_sha256": hashlib.sha256((prompt + captions).encode()).hexdigest(),
           "attempts": attempt, "exit": code, "seconds": secs, "cost_usd": round(cost, 6), "valid": result is not None,
           "error": err, "screens_folder": folder,
           "screens_sha256": {"left": lsha, "right": rsha}, "judgment": result}
    (out_dir / f"{stem}.json").write_text(json.dumps(rec, indent=1) + "\n")
    shutil.rmtree(ws_root, ignore_errors=True)
    tok = agent_env.token()
    for f in out_dir.glob(f"{stem}*"):
        t = f.read_text(errors="replace")
        if tok in t:
            f.write_text(t.replace(tok, "[REDACTED-TOKEN]"))
    return rec


def main():
    batch = Path(sys.argv[1]).resolve()
    if "--screens" not in sys.argv:
        raise SystemExit("--screens <folder> is required (the pilot is judged on screens-v1.3)")
    folder = sys.argv[sys.argv.index("--screens") + 1]
    swap = "--swap" in sys.argv
    name = f"opus-{judge.RUBRIC_VERSION}@{folder}" + ("-repeat" if "--repeat" in sys.argv else "") + ("-swapped" if swap else "")
    max_min = float(sys.argv[sys.argv.index("--max-minutes") + 1]) if "--max-minutes" in sys.argv else None
    pairs = json.loads((batch / "pairs.json").read_text())["pairs"]
    agent_env.token()
    t_start = datetime.datetime.now(datetime.timezone.utc)
    for p in pairs:
        if "--resume" in sys.argv and (batch / "pairwise" / f"{p['id']}.{name}.json").exists():
            continue
        if max_min and (datetime.datetime.now(datetime.timezone.utc) - t_start).total_seconds() / 60 > max_min:
            print("paused: time budget reached; re-run with --resume", flush=True)
            return
        try:
            rec = judge_pair(batch, p, folder, name, swap)
        except RuntimeError as e:
            print(f"{p['id']}: NOT JUDGED: {e}", flush=True)
            continue
        j = rec["judgment"] or {}
        print(f"{p['id']}: valid={rec['valid']} preferred={j.get('preferred')} strength={j.get('strength')} ${rec['cost_usd']}", flush=True)


if __name__ == "__main__":
    main()
