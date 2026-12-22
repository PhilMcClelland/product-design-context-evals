#!/usr/bin/env python3
"""Worked examples for the staged pipeline (run: python3 -I harness/test_pipeline.py). No agent, no network, no npm:
fake workspaces in a temp dir, and a stub in place of the container for the one gate resume. Every expected value is
written out by hand."""
import copy, hashlib, json, shutil, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent_env  # noqa: E402
import conditions  # noqa: E402
import pipeline  # noqa: E402
from checks import api_gate, checks_gate, design_context_ui  # noqa: E402

bad = []


def check(name, got, want):
    if got != want:
        bad.append((name, got, want))


def workspace(root: Path, files: dict) -> Path:
    for rel, text in files.items():
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_text(text)
    return root


def tree_hash(root: Path) -> str:
    h = hashlib.sha256()
    for p in sorted(root.rglob("*")):
        if p.is_file():
            h.update(str(p.relative_to(root)).encode() + p.read_bytes())
    return h.hexdigest()


API = {"src/api/invoices.ts": "export async function createDraft() {}\nexport async function sendInvoice() {}\n"
                              "export async function recordPayment() {}\nexport async function recordTransfer() {}\n"}
INV = api_gate.config("invoicing")
TRI = api_gate.config("triage")
tmp = Path(tempfile.mkdtemp(prefix="dme-test-pipeline-"))
try:
    # --- api_gate on fake workspaces -------------------------------------------------------------------------------
    full = workspace(tmp / "full", {**API, "src/App.tsx": "import { createDraft, sendInvoice, recordTransfer } from './api/invoices'\n"
                                    "createDraft('c1', []).then(i => sendInvoice(i.id)); recordTransfer(t);\n"})
    check("all referenced -> pass", api_gate.run(full, "invoicing"), {"pass": True, "findings": [], "output": "missing: none"})

    nopay = workspace(tmp / "nopay", {**API, "src/App.tsx": "createDraft(a, b); sendInvoice(id);\n"})
    r = api_gate.run(nopay, "invoicing")
    check("names exactly the missing job", r["findings"], ["recording payments"])
    check("resume message, literal", api_gate.resume_message(r, "invoicing"),
          "The brief asks for recording payments, but the app never calls recordPayment or recordTransfer. "
          "Add it, then run `npm run typecheck` and `npm run lint` again.")

    commented = workspace(tmp / "commented", {**API, "src/App.tsx": "// recordPayment(x) later\n/* sendInvoice(id) */\n"
                                              "{/* createDraft */}\nconst url = 'https://example.com'; // recordTransfer\n",
                          "src/canonical/AmountLeft.tsx": "recordPayment(p); sendInvoice(i); createDraft(c, l);\n"})
    r = api_gate.run(commented, "invoicing")
    check("comments, src/api and src/canonical don't count", r["findings"], ["creating invoices", "sending invoices", "recording payments"])
    check("three missing -> 'them'", api_gate.resume_message(r, "invoicing").endswith("Add them, then run `npm run typecheck` and `npm run lint` again."), True)

    aliased = workspace(tmp / "aliased", {**API, "src/App.tsx": "import { createDraft as newDraft } from './api/invoices'\n"
                                          "import * as api from './api/invoices'\nnewDraft(c, l); api.sendInvoice(id);\n",
                        "src/hooks/pay.ts": "export const pay = { save: recordPayment }\n"})
    check("aliases and other src files count", api_gate.run(aliased, "invoicing")["pass"], True)
    check("word boundary: recordPayments isn't recordPayment",
          api_gate.missing_jobs(workspace(tmp / "plural", {"src/App.tsx": "createDraft(); sendInvoice(); recordPayments();"}), INV),
          ["recording payments"])
    check("triage: reopen missing only",
          api_gate.missing_jobs(workspace(tmp / "tri", {"src/App.tsx": "updateIssue(); setState(); closeIssue(); fileIssue(); addComment();"}), TRI),
          ["reopening a closed issue"])
    check("inventory has no gate -> skip", api_gate.skip(full, "inventory"), "inventory has no gate_api in harness/spec_config")

    # --- assemble: context size by input, bytes/4 ---------------------------------------------------------------------
    from stages import assemble
    files = {"CLAUDE.md": "c" * 40, "docs/design/product-model.md": "p" * 400, "docs/design/requirements.md": "r" * 100,
             "docs/primer-guidelines/a.md": "g" * 800, "src/canonical/A.tsx": "k" * 200, "src/api/i.ts": "a" * 1000,
             ".claude/skills/s/SKILL.md": "s" * 12, "src/App.tsx": "x" * 6}
    ctx_ws = workspace(tmp / "ctx", files)
    cs = assemble.context_size(ctx_ws, {k: "sha" for k in files}, "none", "abcd" * 3)
    check("context size by input", {k: (v["files"], v["bytes"], v["est_tokens"]) for k, v in cs["inputs"].items()},
          {"api": (1, 1000, 250), "brief": (1, 12, 3), "canonical_code": (1, 200, 50), "claude_md": (1, 40, 10),
           "design_docs": (1, 400, 100), "flat_requirements": (1, 100, 25), "guidance": (1, 800, 200),
           "scaffold": (1, 6, 2), "system_kit": (1, 12, 3)})
    # condition context only: 10 + 3 + 200 + 100 + 25 + 50 = 388 (not scaffold 2, api 250 or brief 3)
    check("context total (condition inputs only)", cs["total_est_tokens"], 388)

    # --- design_context_ui skips cleanly where there is no Glossary ------------------------------------------------
    check("no design docs -> skip", design_context_ui.skip(full, "invoicing"), "no docs/design/product-model.md")
    check("no Glossary -> skip", design_context_ui.skip(workspace(tmp / "pm", {"docs/design/product-model.md": "# Model\n## Invoice\n"}), "invoicing"),
          "product model has no Glossary")
    check("Glossary -> runs", design_context_ui.skip(workspace(tmp / "pmg", {"docs/design/product-model.md": "# Model\n## Glossary\n"}), "invoicing"), None)

    # --- the check stage through the pipeline: gate resumes once, measure never touches ----------------------------
    calls = []

    def fake_agent(args, cwd, home, prompt, stream_path, fresh=True, timeout=1800):
        calls.append({"resume": args[args.index("--resume") + 1] if "--resume" in args else None, "prompt": prompt, "fresh": fresh})
        (cwd / "src" / "Pay.tsx").write_text("recordPayment(p)\n")  # the builder adds the missing job
        stream_path.write_text(json.dumps({"type": "result", "session_id": "sess-2", "total_cost_usd": 0.01,
                                           "model_usage_since_last_result": {"m": {"costUSD": 0.01, "inputTokens": 5, "outputTokens": 700,
                                                                                    "cacheReadInputTokens": 40000, "cacheCreationInputTokens": 1200}},
                                           "num_turns": 3}) + "\n")
        return 0
    real_agent = agent_env.run_agent
    agent_env.run_agent = fake_agent
    try:
        def one_check_condition(mode):
            c = copy.deepcopy(conditions.load("C1"))
            c["stages"] = [{"stage": "check", "check": "api_gate", "budget_usd": 3.0}]
            c["check_modes"] = {"api_gate": mode}
            return c

        def state_for(name, mode):
            ws = shutil.copytree(nopay, tmp / f"ws-{name}")
            out = tmp / f"out-{name}"; out.mkdir()
            return {"spec": "invoicing", "system": "carbon", "model": "haiku", "out": out, "repo": ws, "home": tmp / f"home-{name}",
                    "condition": one_check_condition(mode), "session": "sess-1", "cost_turns": [{"turn": "build", "total_cost_usd": 0.1}]}

        st = state_for("gate", "gate")
        summary = pipeline.run(st, st["condition"])
        g = st["checks"]["api_gate"]
        check("gate: one resume, of the builder's session, not fresh", calls, [{"resume": "sess-1", "fresh": False, "prompt":
              "The brief asks for recording payments, but the app never calls recordPayment or recordTransfer. "
              "Add it, then run `npm run typecheck` and `npm run lint` again."}])
        check("gate: before/after recorded", (g["before"]["findings"], g["resumed"], g["after"]["pass"]), (["recording payments"], True, True))
        check("gate: session and cost carried on", (st["session"], [t["turn"] for t in st["cost_turns"]]), ("sess-2", ["build", "gate-api_gate"]))
        gate_agent = {"agent_invocations": 1, "cost_usd": 0.01, "tokens": {"input": 5, "output": 700, "cache_read": 40000, "cache_creation": 1200},
                      "num_turns": 3, "seconds": summary[0]["agent"]["seconds"]}
        check("gate: summary with the resume's own cost and tokens", summary,
              [{"n": 0, "stage": "check-api_gate", "seconds": summary[0]["seconds"], "agent": gate_agent, "result": "fail -> pass after resume"}])
        rec = json.loads((st["out"] / "stages" / "0-check-api_gate" / "stage.json").read_text())
        check("stage record: the resume's own cost, tokens and turns", {k: rec["agent"][k] for k in gate_agent},
              gate_agent)
        check("stage record: one invocation, named", [(i["turn"], i["total_cost_usd"], i["num_turns"]) for i in rec["agent"]["invocations"]],
              [("gate-api_gate", 0.01, 3)])
        check("stage record: inputs and outputs named", (sorted(rec["inputs"]), sorted(rec["outputs"])),
              (["condition", "cost_turns", "home", "model", "repo", "session", "spec", "system"], ["checks", "cost_turns", "session"]))
        check("stage record: no host path", str(tmp) in json.dumps(rec), False)

        calls.clear()
        st = state_for("measure", "measure")
        before = tree_hash(st["repo"])
        pipeline.run(st, st["condition"])
        check("measure: no resume", calls, [])
        check("measure: no agent record", json.loads((st["out"] / "stages" / "0-check-api_gate" / "stage.json").read_text())["agent"], None)
        check("measure: workspace untouched", tree_hash(st["repo"]), before)
        check("measure: failure recorded", (st["checks"]["api_gate"]["before"]["pass"], st["checks"]["api_gate"]["resumed"]), (False, False))

        # --- checks_gate (v3.1): a lint error triggers one resume with the tool's own output; the fix passes ----------
        # The workspace's own scripts, as B7 runs them: lint fails while src/App.tsx holds "var ", typecheck passes.
        lint_ws = workspace(tmp / "lintws", {
            "package.json": json.dumps({"name": "w", "private": True, "scripts": {"typecheck": "node -e \"\"", "lint": "node lint.cjs"}}),
            "lint.cjs": "const s = require('fs').readFileSync('src/App.tsx', 'utf8');\n"
                        "if (s.includes('var ')) { console.log('src/App.tsx:1:1: error no-var: Unexpected var, use let or const instead.'); process.exit(1) }\n",
            "src/App.tsx": "var x = 1\nexport default x\n"})
        calls.clear()

        def fixing_agent(args, cwd, home, prompt, stream_path, fresh=True, timeout=1800):
            calls.append({"resume": args[args.index("--resume") + 1] if "--resume" in args else None, "prompt": prompt, "fresh": fresh})
            (cwd / "src" / "App.tsx").write_text("const x = 1\nexport default x\n")  # the builder fixes the lint error
            stream_path.write_text(json.dumps({"type": "result", "session_id": "sess-3", "total_cost_usd": 0.01, "num_turns": 2}) + "\n")
            return 0
        agent_env.run_agent = fixing_agent
        c = copy.deepcopy(conditions.load("C1"))
        c["stages"] = [{"stage": "check", "check": "checks_gate", "budget_usd": 3.0}]
        c["check_modes"] = {"checks_gate": "gate"}
        out = tmp / "out-lint"; out.mkdir()
        st = {"spec": "invoicing", "system": "carbon", "model": "haiku", "out": out, "repo": lint_ws, "home": tmp / "home-lint",
              "condition": c, "session": "sess-1", "cost_turns": []}
        pipeline.run(st, c)
        g = st["checks"]["checks_gate"]
        check("checks_gate: lint failure found, typecheck ok", (g["before"]["pass"], g["before"]["exits"]), (False, {"typecheck": 0, "lint": 1}))
        check("checks_gate: one resume with the fixed text and the tool's own output, literal", calls, [{"resume": "sess-1", "fresh": False, "prompt":
              "`npm run lint` fails on the app as it stands. Both `npm run typecheck` and `npm run lint` have to pass.\n\n"
              "`npm run lint` (exit 1):\n```\nsrc/App.tsx:1:1: error no-var: Unexpected var, use let or const instead.\n```\n\n"
              "Fix the cause, then run `npm run typecheck` and `npm run lint` again."}])
        check("checks_gate: the fix passes after the resume", (g["resumed"], g["after"]["pass"], g["summary"]), (True, True, "fail -> pass after resume"))
        clean = checks_gate.run(lint_ws, "invoicing")
        check("checks_gate: a clean workspace passes, no findings", (clean["pass"], clean["findings"], clean["output"]), (True, [], "typecheck ok, lint ok"))
    finally:
        agent_env.run_agent = real_agent

    # --- conditions: the equality gate -----------------------------------------------------------------------------
    real = conditions.load_all()
    check("registered conditions pass", conditions.check(real), [])
    check("all eight registered", sorted(real), ["C0", "C1", "C1-api", "C2", "C2-flat", "C2-struct", "C3", "C4"])

    def planted(cid, edit):
        cs = copy.deepcopy(real); edit(cs[cid]); return conditions.check(cs)
    check("build budget differs in one arm -> fails",
          planted("C2", lambda c: c["stages"][1].update(budget_usd=5.0)),
          ["C2: base stage build is {'stage': 'build', 'budget_usd': 5.0} but C0's is {'stage': 'build', 'budget_usd': 3.0}"])
    check("api_gate dropped from one arm -> fails",
          planted("C1", lambda c: (c["stages"].pop(2), c["check_modes"].pop("api_gate"))),
          ["C1: base stages ['assemble', 'build', 'render_gate', 'checks_gate', 'ai_tells', 'design_context_ui', 'measure', 'score'] differ from C0's "
           "['assemble', 'build', 'api_gate', 'render_gate', 'checks_gate', 'ai_tells', 'design_context_ui', 'measure', 'score']",
           "C1: no api_gate check (every arm gets it)"])
    check("render_gate dropped from one arm -> fails",
          planted("C2", lambda c: (c["stages"].pop(3), c["check_modes"].pop("render_gate"))),
          ["C2: base stages ['assemble', 'build', 'api_gate', 'checks_gate', 'ai_tells', 'design_context_ui', 'measure', 'score'] differ from C0's "
           "['assemble', 'build', 'api_gate', 'render_gate', 'checks_gate', 'ai_tells', 'design_context_ui', 'measure', 'score']",
           "C2: no render_gate check (every arm gets it)"])
    check("checks_gate dropped from one arm -> fails",
          planted("C2", lambda c: (c["stages"].pop(4), c["check_modes"].pop("checks_gate"))),
          ["C2: base stages ['assemble', 'build', 'api_gate', 'render_gate', 'ai_tells', 'design_context_ui', 'measure', 'score'] differ from C0's "
           "['assemble', 'build', 'api_gate', 'render_gate', 'checks_gate', 'ai_tells', 'design_context_ui', 'measure', 'score']",
           "C2: no checks_gate check (every arm gets it)"])
    check("registered arm with checks_gate only measured -> fails",
          planted("C1", lambda c: c["check_modes"].update(checks_gate="measure")),
          ["C1: registered conditions run checks_gate as 'gate', not 'measure'"])
    check("registered arm with render_gate only measured -> fails",
          planted("C1", lambda c: c["check_modes"].update(render_gate="measure")),
          ["C1: registered conditions run render_gate as 'gate', not 'measure'"])
    check("a mode written in a stage, not declared -> fails",
          planted("C2", lambda c: c["stages"][5].update(mode="gate")),
          ["C2: stage check has undeclared keys ['mode'] (a check's mode belongs in check_modes)",
           "C2: base stage ai_tells is {'stage': 'check', 'check': 'ai_tells', 'budget_usd': 3.0, 'mode': 'gate'} "
           "but C0's is {'stage': 'check', 'check': 'ai_tells', 'budget_usd': 3.0}"])
    check("registered arm with ai_tells as a gate -> fails",
          planted("C1", lambda c: c["check_modes"].update(ai_tells="gate")),
          ["C1: registered conditions run ai_tells as 'measure', not 'gate'"])
    check("an undeclared extra stage -> fails",
          planted("C2", lambda c: c["stages"].insert(2, {"stage": "build", "budget_usd": 3.0})),
          ["C2: base stages ['assemble', 'build', 'build', 'api_gate', 'render_gate', 'checks_gate', 'ai_tells', 'design_context_ui', 'measure', 'score'] "
           "differ from C0's ['assemble', 'build', 'api_gate', 'render_gate', 'checks_gate', 'ai_tells', 'design_context_ui', 'measure', 'score']"])
    check("review loop params may differ (declared treatment)",
          planted("C4", lambda c: c["stages"][8].update(max_passes=2)), [])
    check("context may differ (declared)", planted("C1", lambda c: c["context"].update(usage_guidance=False)), [])

    # --- wiring: in every condition, each stage's inputs come from the runner's initial state or an earlier stage, and
    # everything run_build.py reads at the end is produced -----------------------------------------------------------
    INITIAL = {"spec", "system", "condition", "model", "out", "work", "repo", "home"}
    READ_BY_RUN_BUILD = {"init", "result", "agent_exit", "final_checks", "screens", "diff_sha256", "integrity_ok", "scores", "cost", "agent_seconds", "checks"}
    for cid, c in real.items():
        have, gaps = set(INITIAL), []
        for cfg in c["stages"]:
            mod = pipeline.module(cfg)
            gaps += [f"{pipeline.stage_name(cfg)} needs {k}" for k in mod.INPUTS if k not in have]
            have |= set(mod.OUTPUTS)
        check(f"{cid}: stage inputs all available", gaps, [])
        check(f"{cid}: run_build's reads all produced", sorted(READ_BY_RUN_BUILD - have), [])

    exp = copy.deepcopy(real["C1"]); exp["id"] = "C1-tells-gate"; exp["check_modes"]["ai_tells"] = "gate"
    cs = {**copy.deepcopy(real), "C1-tells-gate": exp}
    check("exploratory: a declared gate mode passes", conditions.check(cs, frozenset({"C1-tells-gate"})), [])
    check("...but not as a registered condition", conditions.check(cs),
          ["C1-tells-gate: registered conditions run ai_tells as 'measure', not 'gate'"])
finally:
    shutil.rmtree(tmp)

for name, got, want in bad:
    print(f"FAIL {name}\n  got:  {got!r}\n  want: {want!r}")
print(f"{'FAILED' if bad else 'ok'}: {len(bad)} failing")
sys.exit(1 if bad else 0)
