#!/usr/bin/env python3
"""Conditions as config: conditions/<id>.json, one per registered condition: its context inputs, the mode of each
check, and its ordered stages (modules in harness/stages/, checks in harness/checks/).

Usage: python3 -I harness/conditions.py --check [<dir>] [--exploratory <dir>]
The check is a code gate on the experiment itself (CI runs it on conditions/). Conditions may differ ONLY in what they
declare as different:
  - "context": what the workspace holds (harness/prepare.py places it);
  - stages marked "treatment": true (registered conditions: only review_loop, C3/C4's verification loop);
  - "check_modes": whether each check stage only measures or gates (resumes the builder once on failure). Registered
    conditions all use REGISTERED_MODES (api_gate, render_gate and checks_gate gate, the rest measure). Conditions from --exploratory <dir> are
    checked together with the registered ones and may declare other modes and other treatment stages.
Every other stage must be the same stage with the same parameters, in the same order, in every condition. A mode
written inside a stage, rather than declared in check_modes, fails the check.
"""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "conditions"
TOP_KEYS = {"id", "summary", "context", "check_modes", "stages"}
CONTEXT = {  # key -> allowed values
    "system_kit": [True, False],                # systems/<s>/c1: its agent files, cited skills and the system pointer
    "usage_guidance": [True, False, "ablated"],  # the system's published guidance where the spec gives one; "ablated" =
                                                 # withheld, valid only where the spec gives one (C1-api)
    "design_docs": [None, "semantics", "semantics-flat", "semantics-struct"],  # specs/<spec>/<dir> -> docs/design/
    "canonical": [True, False],                 # systems/<s>/canonical/<spec>/ -> src/canonical/
}
# Whatever modules exist: a new stage or check is a module plus config, no change here.
STAGES = {f.stem for f in (ROOT / "harness" / "stages").glob("*.py") if f.stem != "__init__"}
CHECKS = {f.stem for f in (ROOT / "harness" / "checks").glob("*.py") if f.stem != "__init__"}
MODES = {"measure", "gate"}
REGISTERED_MODES = {"api_gate": "gate", "render_gate": "gate", "checks_gate": "gate", "ai_tells": "measure", "design_context_ui": "measure"}
REGISTERED_TREATMENTS = {"review_loop"}
STAGE_KEYS = {"stage", "check", "treatment", "budget_usd", "max_passes", "reviewer_gets_design_docs"}


def same(a, b):
    return a == b and type(a) is type(b)


def problems_in(c: dict, name: str, registered: bool = True) -> list[str]:
    p = []
    if set(c) != TOP_KEYS:
        p.append(f"{name}: top-level keys must be exactly {sorted(TOP_KEYS)}, got {sorted(c)}")
    if c.get("id") != name:
        p.append(f"{name}: id {c.get('id')!r} doesn't match the file name")
    ctx = c.get("context") or {}
    if set(ctx) != set(CONTEXT):
        p.append(f"{name}: context keys must be exactly {sorted(CONTEXT)}, got {sorted(ctx)}")
    for k, allowed in CONTEXT.items():
        if k in ctx and not any(same(ctx[k], v) for v in allowed):
            p.append(f"{name}: context.{k}={ctx[k]!r} not one of {allowed}")
    if not ctx.get("system_kit") and (ctx.get("usage_guidance") or ctx.get("canonical") or ctx.get("design_docs")):
        p.append(f"{name}: without the system kit there is no system, so no guidance, design docs or canonical")
    stages = c.get("stages") or []
    checks = [s.get("check") for s in stages if s.get("stage") == "check"]
    for s in stages:
        if s.get("stage") not in STAGES:
            p.append(f"{name}: unknown stage {s.get('stage')!r}")
        if set(s) - STAGE_KEYS:
            p.append(f"{name}: stage {s.get('stage')} has undeclared keys {sorted(set(s) - STAGE_KEYS)}"
                     + (" (a check's mode belongs in check_modes)" if "mode" in s else ""))
        if s.get("stage") == "check" and s.get("check") not in CHECKS:
            p.append(f"{name}: unknown check {s.get('check')!r}")
        if s.get("stage") == "review_loop" and s.get("treatment") is not True:
            p.append(f"{name}: review_loop must be declared \"treatment\": true")
        if registered and s.get("treatment") and s.get("stage") not in REGISTERED_TREATMENTS:
            p.append(f"{name}: registered conditions may only declare {sorted(REGISTERED_TREATMENTS)} as a treatment stage")
    if len(set(checks)) != len(checks):
        p.append(f"{name}: a check appears twice")
    modes = c.get("check_modes") or {}
    if set(modes) != set(checks):
        p.append(f"{name}: check_modes must name exactly the checks in its stages ({sorted(checks)}), got {sorted(modes)}")
    for k, m in modes.items():
        if m not in MODES:
            p.append(f"{name}: check_modes.{k}={m!r} not one of {sorted(MODES)}")
        elif registered and REGISTERED_MODES.get(k) != m:
            p.append(f"{name}: registered conditions run {k} as {REGISTERED_MODES.get(k)!r}, not {m!r}")
    return p


def load_all(d: Path = DIR) -> dict[str, dict]:
    return {f.stem: json.loads(f.read_text()) for f in sorted(d.glob("*.json"))}


def load(cid: str, d: Path = DIR, registered: bool = True) -> dict:
    f = d / f"{cid}.json"
    if not f.exists():
        raise SystemExit(f"unknown condition {cid} (no {f})")
    c = json.loads(f.read_text())
    bad = problems_in(c, cid, registered)
    if bad:
        raise SystemExit("bad condition config:\n  " + "\n  ".join(bad))
    return c


def base_stages(c: dict) -> list[dict]:
    return [s for s in c.get("stages") or [] if not s.get("treatment")]


def has_treatment(c: dict, stage: str) -> bool:
    return any(s.get("treatment") and s.get("stage") == stage for s in c.get("stages") or [])


def check(conds: dict[str, dict], exploratory: frozenset = frozenset()) -> list[str]:
    """Every way the arms differ outside their declared context, check modes and treatment stages."""
    if not conds:
        return ["no conditions found"]
    p = [x for n, c in conds.items() for x in problems_in(c, n, n not in exploratory)]
    ref_name = sorted(conds)[0]
    ref = base_stages(conds[ref_name])
    names = lambda ss: [s.get("check") or s.get("stage") for s in ss]
    for n, c in sorted(conds.items()):
        mine = base_stages(c)
        if names(mine) != names(ref):
            p.append(f"{n}: base stages {names(mine)} differ from {ref_name}'s {names(ref)}")
        else:
            for a, b in zip(mine, ref):
                if a != b:
                    p.append(f"{n}: base stage {names([a])[0]} is {a} but {ref_name}'s is {b}")
        for g in ("api_gate", "render_gate", "checks_gate"):  # base pipeline v3 (Amendment 2026-12-19) and v3.1 (2026-12-21b)
            if g not in names(mine):
                p.append(f"{n}: no {g} check (every arm gets it)")
    return p


def main():
    if "--check" not in sys.argv:
        sys.exit(__doc__)
    args = sys.argv[1:]
    exp_dir = Path(args.pop(args.index("--exploratory") + 1)) if "--exploratory" in args else None
    rest = [a for a in args if not a.startswith("--")]
    conds = load_all(Path(rest[0]) if rest else DIR)
    exp = load_all(exp_dir) if exp_dir else {}
    if set(exp) & set(conds):
        sys.exit(f"exploratory conditions reuse registered ids: {sorted(set(exp) & set(conds))}")
    conds.update(exp)
    bad = check(conds, frozenset(exp))
    if bad:
        print("conditions differ outside their declared context, check modes and treatment stages:\n  " + "\n  ".join(bad))
        sys.exit(1)
    first = next(iter(conds.values()))
    print(f"{len(conds)} conditions OK: base stages identical ({' > '.join(names_of(base_stages(first)))}); "
          f"treatment stages only in {', '.join(n for n, c in conds.items() if any(s.get('treatment') for s in c['stages'])) or 'none'}")


def names_of(ss):
    return [s.get("check") or s.get("stage") for s in ss]


if __name__ == "__main__":
    main()
