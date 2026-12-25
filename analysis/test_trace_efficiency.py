#!/usr/bin/env python3
"""Worked examples for analysis/trace_efficiency.py (run: python3 -I analysis/test_trace_efficiency.py). A made-up
batch in a temp dir; every expected value is worked out by hand in the comments."""
import contextlib, io, json, shutil, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import trace_efficiency as TE  # noqa: E402

bad = []


def check(name, got, want):
    if got != want:
        bad.append((name, got, want))


def inv(turn, n, cost):
    return {"turn": turn, "num_turns": n, "total_cost_usd": cost, "seconds": 1}


def tool_lines(*ids):  # one assistant event per tool_use id; a repeated id is the same call streamed twice
    return "\n".join(json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "x"}, {"type": "tool_use", "id": i, "name": "Bash"}]}})
                     for i in ids) + "\n" + json.dumps({"type": "result", "num_turns": 9}) + "\n"


def run(batch, name, cond, stages, transcript_ids, extra=None, wall=None, excluded=False):
    d = batch / name
    d.mkdir(parents=True)
    man = {"condition": cond, "excluded": excluded}
    if wall is not None:
        man |= {"started": "2026-12-20T10:00:00+00:00", "finished": f"2026-12-20T10:{wall // 60:02d}:{wall % 60:02d}+00:00"}
    (d / "manifest.json").write_text(json.dumps(man))
    (d / "transcript.jsonl").write_text(tool_lines(*transcript_ids))
    for n, (stage, secs, invs) in enumerate(stages):
        sd = d / "stages" / f"{n}-{stage}"
        sd.mkdir(parents=True)
        (sd / "stage.json").write_text(json.dumps({"stage": stage, "seconds": secs, "agent": {"invocations": invs} if invs else None}))
    for rel, ids in (extra or {}).items():
        f = d / "stages" / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(tool_lines(*ids))


tmp = Path(tempfile.mkdtemp(prefix="dme-test-trace-"))
try:
    batch = tmp / "proto"
    batch.mkdir()
    (batch / "batch.md").write_text("# Batch x\n\n**Purpose:** Protocol development, not evidence.\n")
    # C1 r01: build 20 turns + a gate resume 5 -> 25 turns, 1 resume, cost 0.10 + 0.05 = 0.15. Tools: transcript t1, t2,
    #   t2 again (same call), t3 = 3, plus the resume's 2 = 5. Wall 10 min = 600 s.
    run(batch, "invoicing__carbon__C1__haiku__r01", "C1",
        [("assemble", 2, None), ("build", 400, [inv("build", 20, 0.10)]), ("check-api_gate", 50, [inv("gate-api_gate", 5, 0.05)])],
        ["t1", "t2", "t2", "t3"], extra={"2-check-api_gate/resume.jsonl": ["g1", "g2"]}, wall=600)
    # C1 r02: 30 turns, cost 0.20, 7 tools, 900 s.
    run(batch, "invoicing__carbon__C1__haiku__r02", "C1", [("build", 800, [inv("build", 30, 0.20)])],
        [f"u{i}" for i in range(7)], wall=900)
    # C1 r03: 10 turns, cost 0.30, 1 tool; no started/finished, so wall = stage seconds 100 + 20 = 120.
    run(batch, "invoicing__carbon__C1__haiku__r03", "C1", [("build", 100, [inv("build", 10, 0.30)]), ("check-lint", 20, None)], ["v1"])
    # C2 r01: build 12 + fix 8 = 20 builder turns (the reviewer's 50 are another agent's); cost 0.1 + 0.2 + 0.1 = 0.4;
    #   tools: transcript 2 + fix.jsonl 3 = 5 (reviewer.jsonl's 9 aren't the builder's); 0 resumes; 300 s.
    run(batch, "invoicing__carbon__C2__haiku__r01", "C2",
        [("build", 200, [inv("build", 12, 0.1)]), ("review_loop", 90, [inv("review-1", 50, 0.2), inv("fix-1", 8, 0.1)])],
        ["w1", "w2"], extra={"1-review_loop/pass-1/fix.jsonl": ["f1", "f2", "f3"], "1-review_loop/pass-1/reviewer.jsonl": [f"r{i}" for i in range(9)]},
        wall=300)
    # C2 r02: 40 turns, cost 0.5, 4 tools, 500 s. C2 r03 is excluded and must not count.
    run(batch, "invoicing__carbon__C2__haiku__r02", "C2", [("build", 400, [inv("build", 40, 0.5)])], ["x1", "x2", "x3", "x4"], wall=500)
    run(batch, "invoicing__carbon__C2__haiku__r03", "C2", [("build", 1, [inv("build", 999, 9.0)])], ["z"], wall=1, excluded=True)

    s = TE.summarize(batch, n_boot=2000)
    c1, c2 = s["arms"]["C1"], s["arms"]["C2"]
    # C1 medians: turns [25, 30, 10] -> 25; tools [5, 7, 1] -> 5; resumes [1, 0, 0] -> 0; cost [0.15, 0.20, 0.30] -> 0.20;
    # wall [600, 900, 120] -> 600.
    check("C1 medians", {k: round(c1[k]["median"], 6) for k in TE.MEASURES},
          {"builder_turns": 25, "tool_calls": 5, "gate_resumes": 0, "wall_s": 600, "cost_usd": 0.2})
    # C2 (excluded left out): turns [20, 40] -> 30; tools [5, 4] -> 4.5; resumes 0; wall [300, 500] -> 400; cost 0.45.
    check("C2 medians", {k: round(c2[k]["median"], 6) for k in TE.MEASURES},
          {"builder_turns": 30, "tool_calls": 4.5, "gate_resumes": 0, "wall_s": 400, "cost_usd": 0.45})
    check("C2 builds", c2["builds"], 2)
    # Bootstrap of a 2-build median: resampled medians are the low value (p 1/4), the mean (1/2) or the high (1/4), so
    # the 2.5% and 97.5% percentiles are the two values themselves: tools [4, 5]; resumes all 0 -> [0, 0].
    check("C2 tools CI", c2["tool_calls"]["ci95"], [4, 5])
    check("C2 resumes CI", c2["gate_resumes"]["ci95"], [0, 0])
    check("C2 - C1 turns", s["c2_minus_c1"]["builder_turns"]["median_diff"], 5)
    check("same seed, same interval", TE.summarize(batch, n_boot=2000)["arms"]["C1"]["builder_turns"]["ci95"], c1["builder_turns"]["ci95"])

    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        TE.main([str(batch)])
    check("no run names printed", "haiku__r0" in buf.getvalue() or "invoicing__" in buf.getvalue(), False)

    # A batch that may still be rated: per-arm refused, pooled allowed (the costs.py rule).
    rated = tmp / "rated"
    shutil.copytree(batch, rated)
    (rated / "batch.md").write_text("# Batch y\n\n**Purpose:** Invoicing batch for H3.\n")
    try:
        TE.summarize(rated)
        check("unrated batch refused", "ran", "refused")
    except SystemExit as e:
        check("refusal text", "refusing per-arm" in str(e), True)
    pooled = TE.summarize(rated, aggregate_only=True, n_boot=500)
    check("pooled: one group, no difference", (sorted(pooled["arms"]), "c2_minus_c1" in pooled), (["all"], False))
    # Pooled turns over 5 builds: 25, 30, 10, 20, 40 -> median 25.
    check("pooled turns median", pooled["arms"]["all"]["builder_turns"]["median"], 25)
finally:
    shutil.rmtree(tmp)

for name, got, want in bad:
    print(f"FAIL {name}\n  got:  {got!r}\n  want: {want!r}")
print(f"{'FAILED' if bad else 'ok'}: {len(bad)} failing")
sys.exit(1 if bad else 0)
