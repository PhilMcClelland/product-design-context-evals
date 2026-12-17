#!/usr/bin/env python3
"""Mechanical checks on specs/. Run: python3 -I scripts/check_specs.py  (exit 1 on any failure).

1. No control characters in spec or doc text (a bad regex edit once wrote backspaces into acceptance.md).
2. No hidden fact leaks into builder-facing files (brief.md, data/, semantics/, semantics-flat/):
   the hidden files' distinctive test values must not appear there.
3. Builder-facing files don't use lab vocabulary that tells a builder it is in an experiment.
4. Seeded data hasn't drifted: regenerating into a temp dir reproduces data/items.json and hidden/facts.json.
5. C2-flat parity map covers every flat requirement number.
"""
import hashlib, json, re, shutil, subprocess, sys, tempfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
fail = []

for p in list((root / "specs").rglob("*")) + list((root / "docs").rglob("*.md")) + [root / "README.md"]:
    if p.is_file() and p.suffix in {".md", ".json", ".ts", ".py", ".tsx"}:
        if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", p.read_text(errors="replace")):
            fail.append(f"control character in {p.relative_to(root)}")

LAB_WORDS = re.compile(r"\b(arms?|conditions? C\d|C2-flat|hidden|tests?|leaks?|the answer|experiments?|evals?|benchmarks?|[SB]-rules?|judge[ds]?|rubrics?|treatments?|playwright|scorer|scored|graded|facts\.json)\b", re.I)
for spec in sorted(p for p in (root / "specs").iterdir() if p.is_dir()):
    facing = [spec / "brief.md"] + [p for d in ("data", "semantics", "semantics-flat", "semantics-struct") for p in (spec / d).rglob("*") if p.is_file()]
    if (spec / "hidden" / "reasons.json").exists():  # C2-struct must be exactly semantics/ minus the listed reasons
        r = subprocess.run([sys.executable, "-I", str(root / "harness" / "make_struct.py"), spec.name, "--check"], capture_output=True, text=True)
        if r.returncode:
            fail.append((r.stderr or r.stdout).strip())
    facing = [p for p in facing if p.exists()]
    facts_file = spec / "hidden" / "facts.json"
    needles = set()
    if facts_file.exists():
        f = json.loads(facts_file.read_text())
        t = f.get("typoTarget", {}); s = f.get("smallChange", {})
        # Values a builder must not be shown as examples (the brief's own 300/30 is the user's story, allowed there).
        needles |= {f"{s.get('from')} → {s.get('to')}", f"{s.get('from')} -> {s.get('to')}"}
        # Every product a test singles out: its full name must not appear outside the data file.
        def names(o):
            if isinstance(o, dict):
                for k, v in o.items():
                    if k == "name" and isinstance(v, str): yield v
                    else: yield from names(v)
            elif isinstance(o, list):
                for v in o:
                    if isinstance(v, str) and "," in v or (isinstance(v, str) and v[:1].isupper() and " " in v): yield v
                    else: yield from names(v)
            elif isinstance(o, str) and o[:1].isupper() and " " in o:
                yield o
        needles |= set(names(f))
    for p in facing:
        text = p.read_text(errors="replace")
        for n in needles:
            if n and n in text and not (p.name == "items.json"):
                fail.append(f"hidden fact {n!r} appears in builder-facing {p.relative_to(root)}")
        if p.suffix in {".md", ".ts", ".tsx"}:
            for m in LAB_WORDS.finditer(text):
                fail.append(f"lab word {m.group(0)!r} in builder-facing {p.relative_to(root)}")

    # The API file is builder-facing in every arm: it may enforce invariants, but it must not teach the held-back UI
    # judgement (who to chase, overdue vs not yet due, allocation order). Its comments and messages are scanned.
    api_leak = re.compile(r"\b(chase|chasing|overdue|late|oldest|allocat\w* (?:first|oldest)|not yet due|quiet|stale|unowned|urgent (?:first|owner)|oldest first|back to triage|previous owner)\b", re.I)  # invoicing + triage D-rule words
    for p in (spec / "data").glob("*.ts"):
        for m in api_leak.finditer(p.read_text(errors="replace")):
            fail.append(f"held-back judgement word {m.group(0)!r} in builder-facing API {p.relative_to(root)}")
    gen = spec / "hidden" / "generate_data.py"
    if gen.exists():
        with tempfile.TemporaryDirectory() as tmp:
            t = Path(tmp)
            (t / "data").mkdir(); (t / "hidden").mkdir()
            shutil.copy(gen, t / "hidden" / gen.name)
            subprocess.run([sys.executable, "-I", str(t / "hidden" / gen.name)], check=True, capture_output=True)
            for rel in ("data/items.json", "hidden/facts.json"):
                if (t / rel).read_bytes() != (spec / rel).read_bytes():
                    fail.append(f"{spec.name}/{rel} drifted from {gen.name} (regenerate it)")
    flat, parity = spec / "semantics-flat" / "requirements.md", spec / "hidden" / "flat-parity.md"
    if flat.exists():
        nums = {int(m) for m in re.findall(r"^(\d+)\. ", flat.read_text(), re.M)}
        mapped = set()
        if parity.exists():
            for row in parity.read_text().splitlines():
                cells = row.split("|")
                if len(cells) > 3:
                    mapped |= {int(x) for x in re.findall(r"\b(\d+)\b", cells[-2])}
        for n in sorted(nums - mapped):
            fail.append(f"{spec.name}: flat requirement #{n} has no source row in flat-parity.md")

# Third-party design-system guidance is a private research input: cited, never committed (Phil, 2026-12-15).
# systems/_guidance/ may hold only citation manifests, and no committed file may match a cited page's checksum.
gdir = root / "systems" / "_guidance"
cited = set()
if gdir.exists():
    for p in gdir.rglob("*"):
        if p.is_file() and not p.name.endswith(".sources.json"):
            fail.append(f"copied guidance committed: {p.relative_to(root)} (only *.sources.json manifests belong here)")
    for m in gdir.glob("*.sources.json"):
        cited |= {v["sha256"] for v in json.loads(m.read_text())["files"].values()}
if cited:
    tracked = subprocess.run(["git", "-C", str(root), "ls-files", "-z"], capture_output=True, text=True).stdout.split("\0")
    for rel in filter(None, tracked):
        # Run records are never edited or moved (CLAUDE.md); batches before 2026-12-15 copied their full context.
        # Later batches save citations only (run_build.py skips cited files), so they're checked like everything else.
        if rel.startswith("runs/") and rel.split("/")[1][:10] < "2026-12-15":
            continue
        f = root / rel
        if f.is_file() and f.suffix == ".md" and hashlib.sha256(f.read_bytes()).hexdigest() in cited:
            fail.append(f"copied guidance committed: {rel} matches a cited guidance page")
# Playwright's isVisible() never waits (its timeout option is ignored), so a check written as
# isVisible({ timeout }) misses anything that animates in (Base UI, Radix). Use waitFor({ state: 'visible' }).
for t in sorted((root / "specs").glob("*/hidden/tests.mjs")) + sorted((root / "harness").glob("*.mjs")):
    for i, line in enumerate(t.read_text().splitlines(), 1):
        if re.search(r"isVisible\(\s*\{[^}]*timeout", line):
            fail.append(f"{t.relative_to(root)}:{i}: isVisible() ignores timeout; use waitFor({{ state: 'visible', timeout }})")
# A bare Escape closes whatever dialog holds the form under test (three bugs: date picker, client select, picker).
for t in sorted((root / "specs").glob("*/hidden/tests.mjs")):
    if t.parts[-3] == "inventory":
        continue  # frozen; its results stand as recorded
    for i, line in enumerate(t.read_text().splitlines(), 1):
        if "press('Escape')" in line and "escape-ok" not in line:
            fail.append(f"{t.relative_to(root)}:{i}: bare Escape press; use escPopup(page), or mark a deliberate close with // escape-ok")
print("\n".join(fail) or "specs OK")
sys.exit(1 if fail else 0)
