#!/usr/bin/env python3
"""The build pipeline as explicit stages (2026-12-18). A condition (conditions/<id>.json) lists its stages in order;
each stage is a module in harness/stages/ that declares its INPUTS and OUTPUTS (keys of the run's state) and a
run(state, params, stage_dir) that returns exactly its OUTPUTS. The runner checks both, and records every stage under
the run folder as stages/<n>-<name>/stage.json (params, inputs, outputs, seconds); run_build.py adds the summary to
manifest.json. Artefacts keep the paths they had before the refactor (transcript.jsonl, pass-<k>/, review/, tests.json …).

Dry run (no agent, no install): python3 -I harness/pipeline.py dry-run <spec> <system> <condition> <dest>
  runs the assemble stage's workspace step only and prints {"files": {path: sha256}, "prompt_sha256": ...}
  (harness/check_equivalence.py compares that with what a recorded run placed and was prompted with).
"""
import datetime, hashlib, importlib, json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import runlib  # noqa: E402


def module(cfg: dict):
    return importlib.import_module(f"stages.{cfg['stage']}")


def stage_name(cfg: dict) -> str:
    return f"check-{cfg['check']}" if cfg["stage"] == "check" else cfg["stage"]


def describe(v, out: Path):
    """JSON-safe record of a state value: paths relative to the run folder, long text by hash."""
    if isinstance(v, Path):
        try:
            return str(v.relative_to(out))
        except ValueError:
            return f"<path outside the run folder: {v.name}>"  # workspace paths stay out of artefacts (rule 11)
    if isinstance(v, str) and len(v) > 200:
        return {"sha256": hashlib.sha256(v.encode()).hexdigest(), "chars": len(v)}
    if isinstance(v, dict):
        return {k: describe(x, out) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [describe(x, out) for x in v]
    if isinstance(v, (int, float, bool)) or v is None or isinstance(v, str):
        return v
    return repr(v)


def run(state: dict, condition: dict) -> list[dict]:
    """Run the condition's stages in order over state. Returns the stage summary for the manifest."""
    out: Path = state["out"]
    summary = []
    for n, cfg in enumerate(condition["stages"]):
        mod, name = module(cfg), stage_name(cfg)
        missing = [k for k in mod.INPUTS if k not in state]
        if missing:
            raise SystemExit(f"stage {n} {name}: inputs {missing} not produced by any earlier stage")
        d = out / "stages" / f"{n}-{name}"
        d.mkdir(parents=True)
        t0 = datetime.datetime.now(datetime.timezone.utc)
        n_turns_before = len(state.get("cost_turns", []))
        produced = mod.run(state, cfg, d)
        seconds = (datetime.datetime.now(datetime.timezone.utc) - t0).total_seconds()
        if set(produced) != set(mod.OUTPUTS):
            raise SystemExit(f"stage {n} {name} produced {sorted(produced)}, declared {sorted(mod.OUTPUTS)}")
        # The agent invocations this stage ran (build, a gate's resume, review and fix turns): its own cost, tokens by
        # type and turns, from the CLI's per-invocation result, so a practice's cost is attributable, not just in the total.
        own = produced.get("cost_turns", [])[n_turns_before:] if "cost_turns" in produced else []
        agent = runlib.totals(own) if own else None
        rec = {"n": n, "stage": name, "params": cfg, "inputs": {k: describe(state[k], out) for k in mod.INPUTS},
               "outputs": {k: describe(v, out) for k, v in produced.items()}, "seconds": seconds,
               "agent": None if agent is None else {**agent, "invocations": [
                   {k: t.get(k) for k in ("turn", "total_cost_usd", "tokens", "num_turns", "seconds", "duration_ms", "is_error")} for t in own]}}
        state.update(produced)
        (d / "stage.json").write_text(json.dumps(rec, indent=1) + "\n")
        summary.append({"n": n, "stage": name, "seconds": round(seconds, 1),
                        **({"agent": agent} if agent else {}),
                        **({"context_tokens_est": produced["context_size"]["total_est_tokens"]} if "context_size" in produced else {}),
                        **({"result": produced["checks"][cfg["check"]]["summary"]} if cfg["stage"] == "check" else {})})
    return summary


def main():
    if len(sys.argv) != 6 or sys.argv[1] != "dry-run":
        sys.exit(__doc__)
    from stages import assemble
    spec, system, cond, dest = sys.argv[2:6]
    placed = assemble.prepare(spec, system, cond, Path(dest), install=False)
    print(json.dumps({"files": placed["files"], "prompt_sha256": hashlib.sha256(assemble.prompt(spec).encode()).hexdigest()}, indent=1))


if __name__ == "__main__":
    main()
