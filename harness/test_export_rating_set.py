#!/usr/bin/env python3
"""Worked examples for export_rating_set.py (run: python3 -I harness/test_export_rating_set.py). A fake batch in a temp
dir; every expected value is written out by hand (which image is on which side is told by its bytes, not recomputed
the way the exporter does it)."""
import contextlib, io, json, re, shutil, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import export_rating_set as ex  # noqa: E402

# invoicing's real critique config: compose 01-04, payment 05-06, chase 07-08, lookup 09-10; dialog state 03
STATES = ["01-compose-empty", "02-compose-filled", "03-before-send", "04-after-send", "05-payment-before",
          "06-payment-after", "07-chase-before", "08-chase-view", "09-viewer-lookup-number", "10-viewer-lookup-client"]
RUNS = ["invoicing__shadcn__C2__haiku__r01", "invoicing__shadcn__C1__haiku__r02",
        "invoicing__carbon__C2-flat__haiku__r03", "invoicing__carbon__C2__haiku__r04"]
bad = []


def check(name, got, want):
    if got != want:
        bad.append((name, got, want))


def page(folder, tag, unreached=(), dialogs=None, outcomes=None, resolved=None):
    """A capture whose every png holds b'<tag>:<state>' so its side can be read back from the bytes. Its run's tests.json
    (written beside the capture folder) passes every rule unless `outcomes` says otherwise."""
    folder.mkdir(parents=True)
    (folder.parent / "tests.json").write_text(json.dumps({r: {"outcome": (outcomes or {}).get(r, "pass")} for r in ("B1", "B2", "B4", "B5")}))
    if resolved:
        (folder / "resolved.json").write_text(json.dumps(resolved))
    states = {}
    for s in STATES:
        reached = s not in unreached
        states[s] = {"reached": reached, "dialogs": (dialogs or []) if s == "03-before-send" else [], "errors": []}
        if reached:
            (folder / f"{s}.png").write_bytes(f"{tag}:{s}".encode())
    (folder / "screens.json").write_text(json.dumps({"states": states}))


def run(argv):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        ex.build(ex.parse_args(argv))
    return buf.getvalue()


tmp = Path(tempfile.mkdtemp())
try:
    batch = tmp / "batch"
    batch.mkdir()
    page(batch / RUNS[0] / "screens", "r0", dialogs=["Send INV-0031?"])
    page(batch / RUNS[1] / "screens", "r1", unreached=["08-chase-view"], outcomes={"B4": "fail"})  # genuinely has no chase view
    page(batch / RUNS[2] / "screens", "r2")
    page(batch / RUNS[3] / "screens", "r3")
    pairs = [{"spec": "invoicing", "system": "shadcn", "contrast": "C2 vs C1", "treatment": RUNS[0], "control": RUNS[1],
              "left": RUNS[1], "right": RUNS[0], "treatment_side": "right", "id": "P01"},
             {"spec": "invoicing", "system": "carbon", "contrast": "C2 vs C2-flat", "treatment": RUNS[3], "control": RUNS[2],
              "left": RUNS[3], "right": RUNS[2], "treatment_side": "left", "id": "P02"}]
    (batch / "pairs.json").write_text(json.dumps({"plan": "test", "pairs": pairs}))
    cdir = tmp / "catch"
    page(cdir / "screens-w2-tabs", "W")
    page(cdir / "screens-y8-chase-by-invoice", "Y")

    out = tmp / "set"
    text = run([str(batch), "--out", str(out), "--set", "inv-test", "--repeats", "all",
                "--catch", "w2-tabs:y8-chase-by-invoice:chase", "--catch-dir", str(cdir), "--question", "Which serves them better?"])
    check("gate line", text.splitlines()[0], "coverage gate: every missing screen is a build that can't do that step")
    check("stdout counts", text.splitlines()[-1].split(": ", 1)[1].strip(), "2 pairs, 2 repeats, 1 catch pairs, 98 images, 2 screens not reached, 0 pairs with no job showable on both sides (not rated)")
    m = json.loads((out / "manifest.json").read_text())
    check("format/set/title/question", (m["format"], m["set"], m["title"], m["question"]),
          ("critique-set/1", "inv-test", "Juniper & Rye invoices", "Which serves them better?"))
    check("jobs", [(j["id"], len(j["screens"])) for j in m["jobs"]], [("compose", 4), ("payment", 2), ("chase", 2), ("lookup", 2)])
    check("caption, trailing period stripped", m["jobs"][0]["screens"][0], {"state": "01-compose-empty", "caption": "Starting a new invoice"})

    def tag(it, side, job, n):
        e = it["sides"][side][job][n]
        return None if e is None else (out / "img" / e["file"]).read_bytes().decode().split(":")[0]

    by_pair = {it["pair"]: it for it in m["items"] if it["kind"] == "pair"}
    # P01: left is RUNS[1] (r1), right RUNS[0] (r0) -> A r1, B r0; r1 never reached the chase view
    check("P01 A", tag(by_pair["P01"], "A", "compose", 0), "r1")
    check("P01 B", tag(by_pair["P01"], "B", "compose", 0), "r0")
    check("P01 A chase view not reached", by_pair["P01"]["sides"]["A"]["chase"][1], None)
    check("P01 B dialog note", by_pair["P01"]["sides"]["B"]["compose"][2].get("note"), 'A browser confirm dialog appeared: "Send INV-0031?"')
    check("P01 A no note", "note" in by_pair["P01"]["sides"]["A"]["compose"][2], False)
    check("P01 asks only jobs both sides show (chase left out)", by_pair["P01"]["jobs"], ["compose", "payment", "lookup"])
    check("P02 asks every job", by_pair["P02"]["jobs"], ["compose", "payment", "chase", "lookup"])
    check("P02 A/B", (tag(by_pair["P02"], "A", "lookup", 1), tag(by_pair["P02"], "B", "lookup", 1)), ("r3", "r2"))
    reps = {it["repeat_of"]: it for it in m["items"] if it["kind"] == "repeat"}
    check("P01 repeat swapped", (tag(reps[by_pair["P01"]["id"]], "A", "payment", 0), tag(reps[by_pair["P01"]["id"]], "B", "payment", 0)), ("r0", "r1"))
    check("P02 repeat swapped", (tag(reps[by_pair["P02"]["id"]], "A", "chase", 0), tag(reps[by_pair["P02"]["id"]], "B", "chase", 0)), ("r2", "r3"))
    check("P01 repeat asks the same jobs", reps[by_pair["P01"]["id"]]["jobs"], ["compose", "payment", "lookup"])
    catch = [it for it in m["items"] if it["kind"] == "catch"][0]
    w_on = "A" if tag(catch, "A", "chase", 1) == "W" else "B"
    check("catch correct names W's side", catch["correct"], {"chase": "left" if w_on == "A" else "right"})
    check("catch has no pair id", "pair" in catch, False)
    names = [e["file"] for it in m["items"] for sd in it["sides"].values() for lst in sd.values() for e in lst if e]
    check("every image named fresh", (len(names), len(set(names))), (98, 98))  # 5 items x 2 sides x 10 screens, less r1's unreached one in P01 and its repeat
    check("names opaque", all(re.fullmatch(r"[0-9a-f]{24}\.png", n) for n in names), True)
    check("files on disk", len(list((out / "img").iterdir())), 98)
    raw = (out / "manifest.json").read_text()
    check("no run-like string", [s for s in ["__", "haiku", "C2", "C1", "shadcn", "carbon", "treatment", "left\": \"inv"] if s in raw], [])
    check("ids opaque", all(re.fullmatch(r"i[0-9a-f]{8}", it["id"]) for it in m["items"]), True)
    check("no questions key without --extra-question", "questions" in m, False)
    check("key order without --extra-question", list(m), ["format", "set", "title", "question", "jobs", "items"])

    # --extra-question (prereg amendment 2026-12-24 item 4): written as manifest "questions", after "question"
    outq = tmp / "setq"
    text = run([str(batch), "--out", str(outq), "--set", "inv-q", "--repeats", "0", "--no-catch",
                "--extra-question", "specific:Which is more specific to this product?"])
    check("stdout names the extra question", text.splitlines()[-1].split(": ", 1)[1].strip(),
          "2 pairs, 0 repeats, 0 catch pairs, 39 images, 1 screens not reached, 0 pairs with no job showable on both sides (not rated), 1 extra question after the overall pick")
    mq = json.loads((outq / "manifest.json").read_text())
    check("questions", mq["questions"], [{"id": "specific", "text": "Which is more specific to this product?"}])
    check("key order with --extra-question", list(mq), ["format", "set", "title", "questions", "jobs", "items"])
    shutil.rmtree(outq)
    for name, qs in [("question id overall", ["overall:Which?"]),
                     ("question id is a job", ["chase:Which?"]),
                     ("question id bad shape", ["Specific:Which?"]),
                     ("question without text", ["specific:"]),
                     ("question without colon", ["specific"]),
                     ("question text too long", ["specific:" + "x" * 201]),
                     ("question twice", ["specific:Which?", "specific:Which again?"]),
                     ("question text run-like", ["specific:Which shadcn build is more specific?"])]:
        argv = [str(batch), "--out", str(tmp / "oq"), "--set", "inv-q", "--repeats", "0", "--no-catch"]
        for q in qs:
            argv += ["--extra-question", q]
        try:
            run(argv)
            bad.append((name, "written", "refused"))
        except SystemExit:
            pass

    # refusals: no output left behind
    for name, argv in [("out inside runs/", [str(batch), "--out", str(ex.ROOT / "runs" / "x"), "--set", "abc"]),
                       ("bad set id", [str(batch), "--out", str(tmp / "o1"), "--set", "A B"]),
                       ("missing catch screens", [str(batch), "--out", str(tmp / "o2"), "--set", "abc", "--catch", "w2-tabs:y99:chase", "--catch-dir", str(cdir)]),
                       ("catch job not reached", [str(batch), "--out", str(tmp / "o3"), "--set", "abc", "--catch", "w2-tabs:y8-chase-by-invoice:chase", "--catch-dir", str(tmp / "c2")])]:
        if name == "catch job not reached":
            page(tmp / "c2" / "screens-w2-tabs", "W")
            page(tmp / "c2" / "screens-y8-chase-by-invoice", "Y", unreached=["08-chase-view"])
        try:
            run(argv)
            bad.append((name, "written", "refused"))
        except SystemExit:
            pass
    # the coverage gate (2026-12-17): a missing screen on a build whose rule passed, or an unresolved handle, refuses the set
    for name, kw, want in [("capture miss (rule passed)", {"unreached": ["03-before-send"]}, "refused"),
                           ("handle, not checked by eye", {"unreached": ["05-payment-before"], "outcomes": {"B2": "handle"}}, "refused"),
                           ("handle, checked by eye: cannot", {"unreached": ["05-payment-before"], "outcomes": {"B2": "handle"},
                                                               "resolved": {"05-payment-before": {"verdict": "cannot", "why": "no payment entry anywhere"}}}, "written")]:
        g = tmp / ("g-" + name.split()[0] + str(len(name)))
        for i, r in enumerate(RUNS[:2]):
            page(g / r / "screens", f"g{i}", **(kw if i == 0 else {}))
        (g / "pairs.json").write_text(json.dumps({"plan": "t", "pairs": [{"spec": "invoicing", "left": RUNS[0], "right": RUNS[1], "id": "P01"}]}))
        try:
            run([str(g), "--out", str(tmp / ("og" + str(len(name)))), "--set", "gate-t", "--no-catch", "--repeats", "0"])
            got = "written"
        except SystemExit:
            got = "refused"
        check(f"gate: {name}", got, want)
    shutil.rmtree(tmp / ("og" + str(len("handle, checked by eye: cannot"))), ignore_errors=True)
    check("refusals leave nothing", sorted(p.name for p in tmp.iterdir() if p.name.startswith("o")), [])

    # the blind check itself, on planted manifests
    for name, man in [("key treatment_side", {"items": [{"treatment_side": "left"}]}),
                      ("key arm", {"items": [{"arm": "x"}]}),
                      ("key run", {"run": "x"}),
                      ("run name", {"title": "see invoicing__shadcn__C2__haiku__r01"}),
                      ("condition token", {"jobs": [{"story": "built under C2-flat"}]}),
                      ("system name", {"title": "Primer-React page"}),
                      ("haiku", {"title": "a Haiku build"})]:
        try:
            ex.check_blind(man, RUNS, ["carbon", "primer-react", "shadcn"])
            bad.append((name, "passed", "refused"))
        except SystemExit:
            pass
    try:
        ex.check_blind({"title": "Juniper & Rye invoices", "jobs": [{"story": "C2C sales, 2 arms of the chair, none left"}]}, RUNS, ["carbon", "none"])
    except SystemExit as e:
        bad.append(("clean manifest refused", str(e), "passed"))

    # default catches: jobs from validate_tests.EXPECTED's registered fails through RULE_JOBS
    check("default catch jobs", {y: ex.default_catch_jobs("invoicing", y) for _w, y in ex.DEFAULT_CATCHES["invoicing"]},
          {"y8-chase-by-invoice": ["chase"], "y10-no-days-past-due": ["chase"], "y7-viewer-can-record": ["lookup"],
           "y9-lookup-ignores-query": ["lookup"], "y2-overdue-not-separated": ["chase"]})

    # issue triage (2026-12-22): its own states, the state->rule map, and its catch pairs
    TRI = ["01-triage-pile", "02-triage-deciding", "03-triage-after", "04-duplicate-before", "05-mine", "06-issue-detail",
           "07-wont-do-before", "08-monday-review", "09-support-search", "10-support-reopen"]
    TRUNS = ["triage__atlassian__C2__haiku__r01", "triage__atlassian__C1__haiku__r02"]

    def tpage(folder, tag, unreached=(), outcomes=None, resolved=None):
        folder.mkdir(parents=True)
        (folder.parent / "tests.json").write_text(json.dumps({r: {"outcome": (outcomes or {}).get(r, "pass")}
                                                              for r in ("B1", "B2", "B3", "B4", "B5", "B6", "D2", "D5", "D7")}))
        if resolved:
            (folder / "resolved.json").write_text(json.dumps(resolved))
        (folder / "screens.json").write_text(json.dumps({"states": {s: {"reached": s not in unreached, "dialogs": [], "errors": []} for s in TRI}}))
        for s in TRI:
            if s not in unreached:
                (folder / f"{s}.png").write_bytes(f"{tag}:{s}".encode())

    for name, kw, want in [
            # a build that reopens at the first press has no "before confirming" screen: D7 fails, B6 can still pass
            ("reopen missing, D7 failed", {"unreached": ["10-support-reopen"], "outcomes": {"D7": "fail"}}, "written"),
            ("reopen missing, D7 passed though B6 handled", {"unreached": ["10-support-reopen"], "outcomes": {"B6": "handle"}}, "refused"),
            ("detail missing, D5 handle unchecked", {"unreached": ["06-issue-detail"], "outcomes": {"D5": "handle"}}, "refused"),
            ("detail missing, D5 handle, by eye cannot", {"unreached": ["06-issue-detail"], "outcomes": {"D5": "handle"},
                                                         "resolved": {"06-issue-detail": {"verdict": "cannot"}}}, "written"),
            ("review missing, D2 passed", {"unreached": ["08-monday-review"]}, "refused"),
            ("pile missing, B1 failed", {"unreached": ["01-triage-pile", "02-triage-deciding", "03-triage-after"], "outcomes": {"B1": "fail"}}, "written")]:
        g = tmp / ("t-" + str(abs(hash(name)) % 10**8))
        for i, r in enumerate(TRUNS):
            tpage(g / r / "screens", f"t{i}", **(kw if i == 0 else {}))
        (g / "pairs.json").write_text(json.dumps({"plan": "t", "pairs": [{"spec": "triage", "left": TRUNS[0], "right": TRUNS[1], "id": "P01"}]}))
        o = tmp / ("tout-" + g.name)
        try:
            run([str(g), "--out", str(o), "--set", "tri-t", "--no-catch", "--repeats", "0"])
            got = "written"
        except SystemExit:
            got = "refused"
        check(f"triage gate: {name}", got, want)
        if got == "written" and name == "pile missing, B1 failed":
            tm = json.loads((o / "manifest.json").read_text())
            check("triage jobs", [(j["id"], len(j["screens"])) for j in tm["jobs"]], [("triage", 4), ("work", 3), ("monday", 1), ("support", 2)])
            check("triage title", tm["title"], "Larkspur issues")
            check("triage pair asks only jobs both show", tm["items"][0]["jobs"], ["work", "monday", "support"])
        shutil.rmtree(o, ignore_errors=True)
    check("default triage catch jobs", {y: ex.default_catch_jobs("triage", y) for _w, y in ex.DEFAULT_CATCHES["triage"]},
          {"y27-example-search-filters-nothing": ["support"], "y36-open-and-next-moves-nothing": ["triage"],
           "y37-quiet-lists-waiting": ["monday"], "y38-timeline-drops-priority": ["work"]})
    check("triage catch dir", ex.DEFAULT_CATCH_DIRS["triage"].name, "tri-v1.1-catch-h2")
finally:
    shutil.rmtree(tmp, ignore_errors=True)

if bad:
    for b in bad:
        print("MISMATCH", b)
    sys.exit(1)
print("OK: sides, repeats, catch side, not-reached, dialog note, opaque names and every refusal as worked out by hand")
