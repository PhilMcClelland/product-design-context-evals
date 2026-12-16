#!/usr/bin/env python3
"""Design-quality judge (docs/judge/rubric.md, frozen v1.0): Opus, blind, screenshots + brief only.

Usage: python3 -I harness/judge.py runs/<batch> [--screens <folder>] [--runs <run-id> ...] [--repeat] [--resume] [--max-minutes N]
  --screens  which screenshot folder to judge (default screens; the pilot is judged on screens-v1.3, re-captured)
  --repeat   write a second, independent judgment (…-repeat.json) for test-retest
  --resume   skip runs that already have this judgment file
Each judgment runs in the agent container (agent_env), in a folder holding ONLY: brief.md, screens/screen-N.png,
captions.md, ai-tells.md, and the prompt. No code, no diff, no system/condition names, no file names that carry them.
Output per run: judge/opus-v1.1@<folder>[-repeat].json (validated) + judge/<name>.jsonl (stream) + judge/<name>.prompt.md.
"""
import datetime, hashlib, json, shutil, sys, uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent_env  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RUBRIC_VERSION = "v1.1"
MODEL = "claude-opus-5-5"  # pinned; a judgment whose CLI-reported model differs is invalid
CAPTIONS = {
    "01-manager-initial": "The page as a manager first sees it.",
    "02-search-tea-towel": "After searching for 'tea towel'.",
    "03-counting-3-rows": "Counting: three rows filled in.",
    "04-typo-after-save": "After entering 300 where the shop-floor count was 30, and pressing save.",
    "05-reorder-view": "The list of what to reorder.",
    "06-viewer-initial": "The page as a part-time viewer sees it.",
}
def spec_config(spec: str) -> dict:
    """Per-spec captions and critique jobs (harness/spec_config/<spec>.json); CAPTIONS above is inventory's, kept for reference."""
    return json.loads((ROOT / "harness" / "spec_config" / f"{spec}.json").read_text())


SCHEMA_KEYS = {"G", "P", "D", "S", "overall", "overall_reason", "cant_tell"}


# The judge must never see the experiment's vocabulary (arms, conditions, the reviewer, the skill). Checked, not trusted.
LAB = __import__("re").compile(r"\b(C[0-4]|C2-flat|arms?|conditions?|pilot|treatment|reviewer|score-sheet|design-memory|semantics|circularity|hypothes\w*|H[1-7])\b", __import__("re").I)


def prompt_text() -> str:
    rubric = (ROOT / "docs" / "judge" / "rubric.md").read_text()
    body = rubric.split("## The rubric", 1)[1].split("## Calibration and noise", 1)[0]
    # Notes for human readers (provenance of the tells list, the circularity rule) stay out of the prompt.
    body = "\n".join(l for l in body.splitlines() if not LAB.search(l))
    return (
        "You are judging the design of one web page built for the brief in `brief.md`. You have only the screenshots in "
        "`screens/` (read each one), their captions in `captions.md`, and an AI-tells list in `ai-tells.md`. You know "
        "nothing about how the page was built, and you must not guess which design system or tool made it.\n\n"
        "## The rubric" + body +
        "\n## Your output\nWrite `judgment.json` in this folder and nothing else, exactly this shape:\n"
        '{"G": {"score": 0-3 or null, "evidence": "..."}, "P": {...}, "D": {...}, "S": {...}, '
        '"overall": 1-7, "overall_reason": "...", "cant_tell": ["..."]}\n'
        "`null` means you can't tell from these screens. Quote evidence (screen number and the element) for every score.\n"
    )


def validate(j: dict) -> str | None:
    if not isinstance(j, dict) or not SCHEMA_KEYS <= set(j):
        return f"missing keys: {sorted(SCHEMA_KEYS - set(j or {}))}"
    for k in "GPDS":
        v = j[k]
        if not isinstance(v, dict) or "score" not in v or "evidence" not in v:
            return f"{k} must be {{score, evidence}}"
        if v["score"] is not None and v["score"] not in (0, 1, 2, 3):
            return f"{k}.score out of range"
    if j["overall"] not in range(1, 8):
        return "overall must be 1-7"
    return None


def screens_ready(run: Path, folder: str) -> str | None:
    """v1.3 gate crit finding 1: never judge a missing capture as six "not reached" screens, and never a re-capture
    that disagrees with the tests. Returns an error, or None when the folder may be judged."""
    if not (run / folder / "screens.json").exists():
        return f"no {folder}/screens.json"
    if folder != "screens":  # re-captures carry a consistency check; the build-time folder predates it
        c = run / folder / "consistency.json"
        if not c.exists():
            return f"no {folder}/consistency.json"
        if json.loads(c.read_text()).get("screens_consistent_with_tests") is not True:
            return f"{folder} not confirmed consistent with the tests: {c.read_text()[:200]}"
    return None


def place_screens(run: Path, folder: str, dest: Path) -> tuple[list[str], dict]:
    """Copy the six captioned screens as screen-N.png; returns caption lines and {screen-N.png: sha256}."""
    states = json.loads((run / folder / "screens.json").read_text())["states"]
    cfg = spec_config(json.loads((run / "manifest.json").read_text())["spec"])
    dialog_state = cfg.get("dialog_state", "04-typo-after-save")
    lines, hashes = [], {}
    for i, (sid, cap) in enumerate(cfg["captions"].items(), 1):
        st = states.get(sid, {})
        cap = (cfg.get("caption_variants", {}).get(sid) or {}).get(st.get("via"), cap)  # e.g. the list was already on the page
        png = run / folder / f"{sid}.png"
        if st.get("reached") and png.exists():
            shutil.copy(png, dest / f"screen-{i}.png")
            hashes[f"screen-{i}.png"] = hashlib.sha256(png.read_bytes()).hexdigest()
            # Only the typo state's native confirm is captioned (an alert elsewhere isn't "a confirm dialog").
            extra = f" A browser confirm dialog appeared: \"{st['dialogs'][-1]}\"" if sid == dialog_state and st.get("dialogs") else ""
            lines.append(f"- screen-{i}.png: {cap}{extra}")
        else:
            lines.append(f"- screen-{i}: not reached. ({cap})")
    return lines, hashes


def judge_one(run: Path, name: str, folder: str = "screens") -> dict:
    m = json.loads((run / "manifest.json").read_text())
    bad = screens_ready(run, folder)
    if bad:
        raise RuntimeError(bad)
    ws_root = Path.home() / "<workdir>" / "w" / f"judge-{uuid.uuid4().hex[:12]}"
    ws = ws_root / "ws"
    (ws / "screens").mkdir(parents=True)
    shutil.copy(ROOT / "specs" / m["spec"] / "brief.md", ws / "brief.md")
    # The judge's copy of the tells list: the tells themselves, without the provenance notes for humans
    # (SKILL.md, surfaces.md, the reviewer, ai_tells.py), which prime one school of design.
    tells = (ROOT / "harness" / "vendor" / "design-memory" / "ai-tells.md").read_text().splitlines()
    keep = [l for l in tells if not LAB.search(l) and not __import__("re").search(r"SKILL\.md|surfaces\.md|ai_tells\.py|scanner|this skill", l)]
    (ws / "ai-tells.md").write_text("\n".join(keep) + "\n")
    lines, png_sha = place_screens(run, folder, ws / "screens")
    (ws / "captions.md").write_text("# Captions\n\n" + "\n".join(lines) + "\n")
    prompt = prompt_text()
    leak = LAB.findall(prompt + (ws / "captions.md").read_text() + (ws / "ai-tells.md").read_text())
    if leak:
        raise SystemExit(f"judge prompt carries lab vocabulary {leak}; refusing to judge")
    out_dir = run / "judge"
    out_dir.mkdir(exist_ok=True)
    (out_dir / f"{name}.prompt.md").write_text(prompt)
    args = ["claude", "-p", "--model", MODEL, "--output-format", "stream-json", "--verbose",
            "--setting-sources", "project", "--strict-mcp-config", "--max-budget-usd", "3",
            "--disallowedTools", *agent_env.DENIED_TOOLS, *agent_env.DENIED_SKILLS, "Bash", "Edit",
            "--allowedTools", "Read", "Glob", "Write"]
    result, err, secs_total, cost_total = None, None, 0.0, 0.0
    for attempt in (1, 2):  # retry once on invalid output; then record the failure
        (ws / "judgment.json").unlink(missing_ok=True)
        home = ws_root / f"home-{attempt}"
        t0 = datetime.datetime.now(datetime.timezone.utc)
        code = agent_env.run_agent(args, ws, home, prompt, out_dir / f"{name}.attempt{attempt}.jsonl", timeout=900)
        secs_total += (datetime.datetime.now(datetime.timezone.utc) - t0).total_seconds()
        for line in (out_dir / f"{name}.attempt{attempt}.jsonl").read_text(errors="replace").splitlines():
            if '"type":"result"' in line.replace(" ", ""):  # sum every attempt's cost
                try:
                    cost_total += json.loads(line).get("total_cost_usd") or 0
                except json.JSONDecodeError:
                    pass
        try:
            j = json.loads((ws / "judgment.json").read_text())
            err = validate(j)
        except Exception as e:  # noqa: BLE001
            j, err = None, f"no valid judgment.json ({type(e).__name__})"
        if not err:
            result = j
            break
    init = rres = {}
    for line in (out_dir / f"{name}.attempt{attempt}.jsonl").read_text(errors="replace").splitlines():
        try:
            e = json.loads(line)
        except json.JSONDecodeError:
            continue
        if e.get("type") == "system" and e.get("subtype") == "init":
            init = e
        elif e.get("type") == "result":
            rres = e
    if result is not None and init.get("model") != MODEL:
        result, err = None, f"judge ran on {init.get('model')}, not the pinned {MODEL}"
    captions_text = (ws / "captions.md").read_text()
    rec = {"rubric": RUBRIC_VERSION, "model_requested": MODEL, "model_reported": init.get("model"),
           "prompt_sha256": hashlib.sha256((prompt + captions_text).encode()).hexdigest(), "attempts": attempt, "exit": code,
           "seconds": secs_total, "cost_usd": round(cost_total, 6), "valid": result is not None, "error": err,
           "screens_folder": folder, "screens_sha256": png_sha, "captions": lines, "judgment": result}
    (out_dir / f"{name}.json").write_text(json.dumps(rec, indent=1) + "\n")
    shutil.rmtree(ws_root, ignore_errors=True)  # the judge folder is rebuilt from the run each time
    tok = agent_env.token()  # never store the token
    for f in out_dir.glob(f"{name}*"):
        t = f.read_text(errors="replace")
        if tok in t:
            f.write_text(t.replace(tok, "[REDACTED-TOKEN]"))
    return rec


def main():
    batch = Path(sys.argv[1]).resolve()
    only = None
    if "--runs" in sys.argv:  # the run ids up to the next flag
        rest = sys.argv[sys.argv.index("--runs") + 1:]
        only = rest[:next((i for i, a in enumerate(rest) if a.startswith("--")), len(rest))]
    # Counted judgments are opus-v1.1[-repeat]. The two rubric-v1.0 trial judgments (judge/opus-v1.0.json in
    # Primer React C1/C4 r01) stay where they were written: runs are never moved, and trials aren't counted.
    folder = sys.argv[sys.argv.index("--screens") + 1] if "--screens" in sys.argv else "screens"
    # The screens folder is part of the judgment's name, so judgments of different captures never share a file
    # and --resume can't mix them (v1.3 gate crit finding 1b).
    name = f"opus-{RUBRIC_VERSION}@{folder}" + ("-repeat" if "--repeat" in sys.argv else "")
    max_min = float(sys.argv[sys.argv.index("--max-minutes") + 1]) if "--max-minutes" in sys.argv else None
    agent_env.token()
    t_start = datetime.datetime.now(datetime.timezone.utc)
    for run in sorted(p for p in batch.iterdir() if (p / "manifest.json").exists()):
        if only and run.name not in only:
            continue
        if "--resume" in sys.argv and (run / "judge" / f"{name}.json").exists():
            continue
        if max_min and (datetime.datetime.now(datetime.timezone.utc) - t_start).total_seconds() / 60 > max_min:
            print("paused: time budget reached; re-run with --resume", flush=True)
            return
        try:
            rec = judge_one(run, name, folder)
        except RuntimeError as e:  # not judgeable: nothing written, so --resume retries it once fixed
            print(f"{run.name}: NOT JUDGED: {e}", flush=True)
            continue
        j = rec["judgment"] or {}
        print(f"{run.name}: valid={rec['valid']} overall={j.get('overall')} G/P/D/S="
              f"{'/'.join(str((j.get(k) or {}).get('score')) for k in 'GPDS')} ${rec['cost_usd']}", flush=True)


if __name__ == "__main__":
    main()
