#!/usr/bin/env python3
"""Export a blind rating set (format critique-set/1) for the public rating site (codekettle `critique`).

Usage: python3 -I harness/export_rating_set.py runs/<batch> --out <dir> --set <set-id>
  --tests: which test results the coverage gate reads (default tests.json; e.g. tests-v1.4.json after a re-score).
           [--question "Overall, which build serves Juniper & Rye's team better?"]
           [--repeats N|all] [--screens <folder>] [--tests <file>] [--catch W:Y:JOB[,JOB] ...] [--catch-dir <dir>] [--no-catch] [--no-gate]
           [--extra-question ID:TEXT ...]  a question asked after the overall pick, on the same five-point A/B scale
           (manifest "questions"; prereg amendment 2026-12-24 item 4: "specific:Which is more specific to this product?")

Writes <dir>/manifest.json and <dir>/img/<24 hex>.png. The site must never learn run names, conditions, systems or
which side was the treatment, so this script:
  - reads only each pair's opaque id (P01…, shuffled at draw time), its left and right runs, and its spec; left is A,
    right is B, exactly as pairs.json shows them (treatment_side is never read);
  - copies every image to a fresh random name per (item, side, screen), so the same build in two pairs, or a repeat
    of a pair, can't be linked by file name; items are shuffled and their ids random;
  - refuses to write if any key is named treatment/condition/arm/run (or contains treatment/condition), or if the
    serialised manifest holds anything run-like: `__`, `__C<n>`, `haiku`, any run directory in pairs.json, any system
    name under systems/, any condition id as a whole token. A failed check leaves no output.
It prints counts only (never run names), so it can be run on an unrated batch.

Items: `pair` (one per pairs.json pair), `repeat` (a pair with A and B swapped; `--repeats`, default 10, or `all`) and
`catch` (a correct hand-written test page against a should-fail one built on it, `correct` naming the side of the
correct page for every job its defect touches; docs/prereg.md, rater protocol). Catch screens come from
`--catch-dir` (default per spec: docs/reviews/test-validation/inv-v1.1-rc6 or tri-v1.1-catch-h2), `screens-<W>/` and `screens-<Y>/`; capture the
should-fail pages first with harness/capture_catch_screens.py (validate_tests.py only captures should-pass pages).
Each screen entry is null when that build didn't reach the state, else {"file"} plus a "note" when a browser confirm
dialog appeared in the spec's dialog state (as critique_pairs.py shows it).
"""
import json, random, re, secrets, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

FORMAT = "critique-set/1"
SET_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,39}$")
CONDITIONS = ["C0", "C1", "C2", "C3", "C4", "C2-flat", "C2-struct", "C1-api"]
FORBIDDEN_KEYS = {"treatment", "condition", "arm", "run"}

# Which critique job each invoicing rule's defect shows up in. Sources: specs/invoicing/hidden/acceptance.md (each rule's
# quoted brief line and its procedure: B1 and D3 drive the composer and the sent invoice; B2, B-date, D-split and D4
# drive payment entry; B4, D2 and D-age read the late view; B3, B5 and B6 look a client or invoice up, B6 as the viewer)
# and harness/spec_config/invoicing.json (the jobs and their states). Ddraft spans the late view, lookup and payment
# entry, so it maps to no single job and no catch pair uses it. B7 (typecheck/lint) shows in no screen.
RULE_JOBS = {
    "invoicing": {"B1": "compose", "D3": "compose",
                  "B2": "payment", "Bdate": "payment", "Dsplit": "payment", "D4": "payment",
                  "B4": "chase", "D2": "chase", "Dage": "chase",
                  "B3": "lookup", "B5": "lookup", "B6": "lookup"},
    # Issue triage. Sources: specs/triage/hidden/acceptance.md (each rule's procedure and role) and
    # harness/spec_config/triage.json (jobs and their states). The engineer on triage decides new issues, closes
    # duplicates and moves them out of the pile (B1, Dpile, B2, D1, D3: the pile's order, waiting as a state); the
    # engineer's own work is the mine view, the issue detail and closing with an outcome (B3, B4, D5: the detail's
    # timeline); Monday is the lead's look over open work (D4: gone quiet); support searches, files, comments and
    # reopens (B5, Dnum, B6, D7). D2 spans Monday's review order and triage's urgent-needs-an-owner, and D6 spans the
    # lead finding closed issues and the won't-do reason, so neither maps to a single job and no catch pair uses them.
    # B7 (typecheck/lint) shows in no screen.
    "triage": {"B1": "triage", "Dpile": "triage", "B2": "triage", "D1": "triage", "D3": "triage",
               "B3": "work", "B4": "work", "D5": "work",
               "D4": "monday",
               "B5": "support", "Dnum": "support", "B6": "support", "D7": "support"},
}
# Default catch pairs: every invoicing should-fail page (y…) was written on w2-tabs (y7 differs from it by 6 diff
# lines, y9 by 10, y10 by 20, y2 by 32), so each pair differs only in its defect. Chosen because the defect is plain
# in the job's own screens (the late view, or the viewer's lookups); payment defects (y3, y5, y14, y15) happen on
# inputs the screens don't show. The jobs come from validate_tests.EXPECTED's registered fails through RULE_JOBS.
DEFAULT_CATCHES = {
    "invoicing": [("w2-tabs", "y8-chase-by-invoice"),        # D2 + Dage: one line per invoice, data order
                  ("w2-tabs", "y10-no-days-past-due"),       # Dage: no days past due, alphabetical
                  ("w2-tabs", "y7-viewer-can-record"),       # B6: the viewer gets enabled New invoice / Record payment
                  ("w2-tabs", "y9-lookup-ignores-query"),    # B5: search shows the full list whatever is typed
                  ("w2-tabs", "y2-overdue-not-separated")],  # D2: one owed figure, not-yet-due not separated
    # Triage: only should-fail pages written on a should-pass page that still exists unchanged, so the two differ in
    # nothing but the defect (y1-y21 were written on a base that later became w10 with a different day count, so every
    # "N days" on their screens is off by one from w10's). Of those, these show their defect in the job's own screens:
    # y27 lists every issue whatever support types (09); y36 leaves the triaged issue in the pile after "Open and
    # next" (03). y29 can't be used: its defect means 05-mine isn't reached. The others' defects happen on a confirm
    # or an input the screens don't show (y22-y25, y28, y30, y31, y33-y35) or are invisible (y26).
    # y37 and y38 (2026-12-22, owner's choice: registered first, written blind on w30, one defect each) add Monday and
    # the work job, so every job has a catch pair; w30 is the correct twin of three of the four.
    "triage": [("w22-search-by-example", "y27-example-search-filters-nothing"),  # B5 + Dnum: search filters nothing
               ("w30-open-and-next", "y36-open-and-next-moves-nothing"),        # Dpile: triaged issue stays in the pile
               ("w30-open-and-next", "y37-quiet-lists-waiting"),                # D4: waiting issues in "gone quiet" (08)
               ("w30-open-and-next", "y38-timeline-drops-priority")],           # D5: no priority changes on the timeline (06)
}
DEFAULT_CATCH_DIRS = {"invoicing": ROOT / "docs" / "reviews" / "test-validation" / "inv-v1.1-rc6",
                      # triage: the same pages recaptured with the overlay rule (h2, 2026-12-23), like screens-tri1b
                      "triage": ROOT / "docs" / "reviews" / "test-validation" / "tri-v1.1-catch-h2"}


def fail(msg):
    raise SystemExit(f"export_rating_set: {msg}")


def default_catch_jobs(spec, y):
    import validate_tests
    exp = validate_tests.EXPECTED[spec][y]
    jobs = sorted({RULE_JOBS[spec][r] for r, o in exp.items() if o == "fail" and r in RULE_JOBS[spec]})
    if not jobs:
        fail(f"catch {y}: no registered fail maps to a job")
    return jobs


def parse_args(argv):
    a = {"repeats": "10", "screens": "screens", "tests": "tests.json", "catch": [], "catch_dir": None, "no_catch": False, "question": None, "extra_question": []}
    pos, i = [], 0
    while i < len(argv):
        k = argv[i]
        if k in ("--out", "--set", "--question", "--repeats", "--screens", "--catch-dir", "--tests"):
            if i + 1 >= len(argv):
                fail(f"{k} needs a value")
            a[k[2:].replace("-", "_")] = argv[i + 1]
            i += 2
        elif k in ("--catch", "--extra-question"):
            if i + 1 >= len(argv):
                fail(f"{k} needs a value")
            a[k[2:].replace("-", "_")].append(argv[i + 1])
            i += 2
        elif k == "--no-catch":
            a["no_catch"] = True
            i += 1
        elif k == "--no-gate":  # tests and already-rated batches only; never for a set raters will see
            a["no_gate"] = True
            i += 1
        elif k.startswith("--"):
            fail(f"unknown option {k}")
        else:
            pos.append(k)
            i += 1
    if len(pos) != 1 or "out" not in a or "set" not in a:
        raise SystemExit(__doc__)
    a["batch"] = pos[0]
    return a


# Which rule's flow reaches each screen state (the STATES helpers are the rules' own). Used by the coverage gate.
STATE_RULE = {"invoicing": {"01-compose-empty": "B1", "02-compose-filled": "B1", "03-before-send": "B1", "04-after-send": "B1",
                            "05-payment-before": "B2", "06-payment-after": "B2", "07-chase-before": "B4", "08-chase-view": "B4",
                            "09-viewer-lookup-number": "B5", "10-viewer-lookup-client": "B5"},
              # Triage (specs/triage/hidden/tests.mjs STATES): 01-03 open and decide the triage target as B1 does (03 is
              # "the four saved", B1's pass); 04 is B2's duplicate close; 05 B3's mine view; 06 D5's openIssue on the
              # issue whose priority changed twice; 07 B4's won't-do close; 08 D2's reviewView; 09 B5's word search;
              # 10 D7's reopenFlow (D7, not B6: a build that reopens without asking has no "before confirming" state,
              # which D7 fails and B6 can still pass).
              "triage": {"01-triage-pile": "B1", "02-triage-deciding": "B1", "03-triage-after": "B1",
                         "04-duplicate-before": "B2", "05-mine": "B3", "06-issue-detail": "D5", "07-wont-do-before": "B4",
                         "08-monday-review": "D2", "09-support-search": "B5", "10-support-reopen": "D7"}}


def coverage_gate(spec, batch, runs, folder, tests_file="tests.json"):
    """Refuse a rating set that would show raters a gap our pipeline caused (2026-12-17, Phil: "we shouldn't be asking
    people to rate something against nothing"). A screen may be missing only when the build genuinely can't do it:
    its rule failed, or a person checked it by eye and recorded `cannot` in <folder>/resolved.json. Missing screens on a
    build whose rule passed are capture misses; on a rule that was a handle and wasn't resolved by eye, unknown. Both fail
    the export. Prints counts only (run names never)."""
    rules = STATE_RULE.get(spec)
    if rules is None:
        fail(f"coverage gate: no state→rule map for spec {spec}")
    capture, unresolved = 0, 0
    for run in sorted(set(runs)):
        states = read_states(batch / run / folder) or {}
        tests = json.loads((batch / run / tests_file).read_text())
        tests = tests.get("results", tests)
        rf = batch / run / folder / "resolved.json"
        resolved = json.loads(rf.read_text()) if rf.exists() else {}
        for sid, rule in rules.items():
            if states.get(sid, {}).get("reached") and (batch / run / folder / f"{sid}.png").exists():
                continue
            outcome = tests.get(rule, {}).get("outcome")
            if outcome == "pass":
                capture += 1
            elif outcome == "handle" and resolved.get(sid, {}).get("verdict") != "cannot":
                unresolved += 1
    if capture or unresolved:
        fail(f"coverage gate: {capture} screens missing on builds whose rule passed (capture misses) and {unresolved} "
             f"missing where the test couldn't drive the build and nobody checked by eye; fix capture or resolve by eye "
             f"(<run>/{folder}/resolved.json) before raters see this set")
    print("coverage gate: every missing screen is a build that can't do that step")


def comparable(sides, jobs):
    """Jobs with every screen present on both sides: only these are asked (nothing is rated against nothing)."""
    return [j["id"] for j in jobs if all(e is not None for s in ("A", "B") for e in sides[s][j["id"]])]


def read_states(folder):
    sj = folder / "screens.json"
    if not sj.exists():
        return None
    return json.loads(sj.read_text())["states"]


class Writer:
    """Copies images to fresh random names under <tmp>/img and remembers nothing that links them back."""

    def __init__(self, img_dir):
        self.img_dir, self.count = img_dir, 0

    def side(self, folder, jobs, dialog_state):
        states = read_states(folder) or {}
        out, missing = {}, 0
        for job in jobs:
            entries = []
            for scr in job["screens"]:
                sid = scr["state"]
                st, png = states.get(sid, {}), folder / f"{sid}.png"
                if not st.get("reached") or not png.exists():
                    entries.append(None)
                    missing += 1
                    continue
                name = secrets.token_hex(12) + ".png"
                shutil.copyfile(png, self.img_dir / name)
                self.count += 1
                e = {"file": name}
                if sid == dialog_state and st.get("dialogs"):
                    e["note"] = f'A browser confirm dialog appeared: "{st["dialogs"][-1]}"'
                entries.append(e)
            out[job["id"]] = entries
        return out, missing


def item_id(used):
    while True:
        i = "i" + secrets.token_hex(4)
        if i not in used:
            used.add(i)
            return i


def check_blind(manifest, run_names, systems):
    """Raises SystemExit if the manifest carries a forbidden key or a run-like string."""
    def keys(o, path="$"):
        if isinstance(o, dict):
            for k, v in o.items():
                kl = str(k).lower()
                if kl in FORBIDDEN_KEYS or "treatment" in kl or "condition" in kl:
                    fail(f"forbidden key {path}.{k}")
                keys(v, f"{path}.{k}")
        elif isinstance(o, list):
            for n, v in enumerate(o):
                keys(v, f"{path}[{n}]")
    keys(manifest)
    text = json.dumps(manifest, ensure_ascii=False)
    pats = [(re.compile(r"__C\d"), "__C<n>"), (re.compile(r"haiku", re.I), "haiku"), (re.compile(r"__"), "__")]
    # whole tokens: a hyphen or letter/digit on either side means it's part of something else
    tok = lambda s: re.compile(r"(?<![\w-])" + re.escape(s) + r"(?![\w-])")
    pats += [(tok(c), "a condition id") for c in CONDITIONS]
    # "none" is the C0 scaffold's directory but also an English word; a run name holding it is caught by `__` and
    # by the run-name check below.
    pats += [(re.compile(re.escape(s), re.I), "a system name") for s in systems if s != "none"]
    pats += [(re.compile(re.escape(r)), "a run name") for r in run_names]
    for p, what in pats:
        if p.search(text):
            fail(f"manifest contains {what}; nothing written")  # never echo the match: it may be a run name


QUESTION_ID_RE = re.compile(r"^[a-z][a-z0-9-]{0,30}$")


def extra_questions(specs, job_ids):
    """--extra-question ID:TEXT values -> manifest "questions" ([{"id", "text"}]), refusing what the site would refuse:
    an id that isn't a job-like id, "overall", a job id or a repeat; text empty or over 200 characters."""
    out, seen = [], set()
    for q in specs:
        qid, sep, text = q.partition(":")
        text = text.strip()
        if not sep or not QUESTION_ID_RE.match(qid):
            fail("--extra-question takes ID:TEXT, ID matching ^[a-z][a-z0-9-]{0,30}$")
        if qid == "overall" or qid in job_ids:
            fail(f"--extra-question id {qid} is taken (overall or a job id)")
        if qid in seen:
            fail(f"--extra-question id {qid} given twice")
        if not 1 <= len(text) <= 200:
            fail("--extra-question text: 1-200 characters")
        seen.add(qid)
        out.append({"id": qid, "text": text})
    return out


def build(a):
    batch = Path(a["batch"]).resolve()
    out = Path(a["out"]).resolve()
    if not SET_RE.match(a["set"]):
        fail("--set must match ^[a-z0-9][a-z0-9-]{2,39}$")
    if (ROOT / "runs") == out or (ROOT / "runs") in out.parents or batch == out or batch in out.parents:
        fail("refusing to write under runs/")
    if out.exists() and any(out.iterdir()):
        fail(f"{out} exists and isn't empty")
    data = json.loads((batch / "pairs.json").read_text())
    pairs = [{"id": p["id"], "left": p["left"], "right": p["right"], "spec": p["spec"]} for p in data["pairs"]]
    specs = {p["spec"] for p in pairs}
    if len(specs) != 1:
        fail(f"pairs.json mixes {len(specs)} specs")
    spec = specs.pop()
    import judge
    cfg = judge.spec_config(spec)["critique"]
    captions = cfg["result_captions"]
    jobs = [{"id": j["id"], "title": j["title"], "story": j["story"],
             "screens": [{"state": s, "caption": captions[s].rstrip(".")} for s in j["states"]]} for j in cfg["jobs"]]
    dialog_state = cfg.get("dialog_state")
    run_names = sorted({p["left"] for p in pairs} | {p["right"] for p in pairs})
    systems = sorted(d.name for d in (ROOT / "systems").iterdir() if d.is_dir() and not d.name.startswith("_"))
    questions = extra_questions(a.get("extra_question", []), {j["id"] for j in jobs})

    # catch pairs: validate everything before writing anything
    catches = []
    if not a["no_catch"]:
        cdir = Path(a["catch_dir"]).resolve() if a["catch_dir"] else DEFAULT_CATCH_DIRS.get(spec, DEFAULT_CATCH_DIRS["invoicing"])
        if a["catch"]:
            for c in a["catch"]:
                parts = c.split(":")
                if len(parts) != 3:
                    fail("--catch takes W:Y:JOB[,JOB]")
                catches.append((parts[0], parts[1], [j for j in parts[2].split(",") if j]))
        else:
            catches = [(w, y, default_catch_jobs(spec, y)) for w, y in DEFAULT_CATCHES.get(spec, [])]
        job_states = {j["id"]: [s["state"] for s in j["screens"]] for j in jobs}
        for w, y, cj in catches:
            for page in (w, y):
                st = read_states(cdir / f"screens-{page}")
                if st is None:
                    fail(f"no screens for catch page {page} in {cdir} (capture it: harness/capture_catch_screens.py)")
                for j in cj:
                    if j not in job_states:
                        fail(f"catch {y}: no job {j}")
                    bad = [s for s in job_states[j] if not st.get(s, {}).get("reached") or not (cdir / f"screens-{page}" / f"{s}.png").exists()]
                    if bad:
                        fail(f"catch {page}: job {j} has states not reached: {', '.join(bad)}")
    else:
        cdir = None

    rng = random.SystemRandom()
    tmp = out.with_name(out.name + ".partial-" + secrets.token_hex(3))
    (tmp / "img").mkdir(parents=True)
    try:
        wr, used, items, missing = Writer(tmp / "img"), set(), [], 0
        folder = a["screens"]
        if not a.get("no_gate"):
            coverage_gate(spec, batch, [r for p in pairs for r in (p["left"], p["right"])], folder, a["tests"])
        pair_items, dropped = [], 0
        for p in pairs:
            sides = {}
            for s, run in (("A", p["left"]), ("B", p["right"])):
                f = batch / run / folder
                if not (f / "screens.json").exists():
                    fail(f"{p['id']} side {s}: no {folder}/screens.json")
                sides[s], m = wr.side(f, jobs, dialog_state)
                missing += m
            js = comparable(sides, jobs)
            if not js:
                dropped += 1  # no job both builds can show: nothing to compare (reported, never rated)
                continue
            it = {"id": item_id(used), "kind": "pair", "pair": p["id"], "jobs": js, "sides": sides}
            items.append(it)
            pair_items.append((it, p))
        n = len(pair_items) if a["repeats"] == "all" else int(a["repeats"])
        if n < 0 or n > len(pair_items):
            fail(f"--repeats must be 0…{len(pair_items)} or all")
        for it, p in rng.sample(pair_items, n):
            sides = {}
            for s, run in (("A", p["right"]), ("B", p["left"])):  # swapped
                sides[s], m = wr.side(batch / run / folder, jobs, dialog_state)
                missing += m
            items.append({"id": item_id(used), "kind": "repeat", "repeat_of": it["id"], "jobs": it["jobs"], "sides": sides})
        for w, y, cj in catches:
            w_side = rng.choice(["A", "B"])
            y_side = "B" if w_side == "A" else "A"
            sides = {}
            for s, page in ((w_side, w), (y_side, y)):
                sides[s], m = wr.side(cdir / f"screens-{page}", jobs, dialog_state)
                missing += m
            correct = {j: ("left" if w_side == "A" else "right") for j in cj}
            js = comparable(sides, jobs)
            if not set(cj) <= set(js):
                fail(f"catch {y}: its defect's job isn't showable on both sides")
            items.append({"id": item_id(used), "kind": "catch", "correct": correct, "jobs": js, "sides": {"A": sides["A"], "B": sides["B"]}})
        rng.shuffle(items)
        manifest = {"format": FORMAT, "set": a["set"],
                    "title": re.sub(r"^Design critique:\s*", "", cfg["title"])}
        if a["question"]:
            manifest["question"] = a["question"]
        if questions:
            manifest["questions"] = questions  # absent when none: a set without them is byte-for-byte as before
        manifest["jobs"] = jobs
        manifest["items"] = items
        check_blind(manifest, run_names, systems)
        (tmp / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + "\n")
        if out.exists():
            out.rmdir()
        tmp.rename(out)
    except BaseException:
        shutil.rmtree(tmp, ignore_errors=True)
        raise
    kinds = {k: sum(1 for i in items if i["kind"] == k) for k in ("pair", "repeat", "catch")}
    print(f"wrote {out}: {kinds['pair']} pairs, {kinds['repeat']} repeats, {kinds['catch']} catch pairs, "
          f"{wr.count} images, {missing} screens not reached, {dropped} pairs with no job showable on both sides (not rated)"
          + (f", {len(questions)} extra question{'s' if len(questions) != 1 else ''} after the overall pick" if questions else ""))
    return out


def main():
    build(parse_args(sys.argv[1:]))


if __name__ == "__main__":
    main()
