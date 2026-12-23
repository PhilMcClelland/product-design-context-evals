#!/usr/bin/env python3
"""Per-condition view: conditions x steps, each cell gate / measure / runs / treatment / absent, plus each step's median
wall time and median agent cost from the runs' stages/<n>-<step>/stage.json.

Usage: python3 -I harness/condition_grid.py --runs <runs dir> [--out <dir>]   full regeneration (refuses with no staged batches)
       python3 -I harness/condition_grid.py --modes-only [--out <dir>]        only the "as currently configured" part
       python3 -I harness/condition_grid.py --check-modes                     CI: that part matches conditions/*.json
Writes <out>/condition-grid.md, <out>/condition-grid.svg (as currently configured, from conditions/*.json) and
<out>/condition-grid-<batch>.svg per staged batch (default out: docs/process/). The board serves the same view at /grid.

Each batch is shown with ITS OWN conditions and modes: the `pipeline.condition_config` its runs' manifests recorded, so
the invoicing batch (base pipeline v3) shows no typecheck-and-lint gate and the triage batch shows only the conditions it
built. Only the set of conditions and their configs is output, never which run had which.

BLIND-SAFE. Never prints or writes a run name, and never opens batch-key.json (it reads manifest.json and stage.json
only). Time and cost are shown per condition only for a batch that analysis/costs.py's per_condition_allowed() clears
(protocol development, an `unblinded` marker, or every pair rated); for any other batch they're POOLED across all its
conditions. A step only some conditions run (the review loop) pools only those conditions: the figure is theirs
combined, and the page says so.

Cost = the stage's own agent invocations (stage.json `agent.cost_usd`; a stage that ran no agent costs 0), as
equivalent API cost (subscription; not spend). "Agent in k/n" counts runs where the stage invoked the agent at all (for
a gate: it resent the build). Medians: statistics.median over completed, non-excluded runs that recorded the step.
"""
import html, json, re, statistics, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "harness"))
sys.path.insert(0, str(ROOT / "analysis"))
import pipeline_view as pv  # noqa: E402
from costs import per_condition_allowed  # noqa: E402

MUTED = "#59636e"
CELL = {  # fill, text, label. Every cell carries its word, so colour is never the only cue.
    "gate": ("#ddf4ff", "#0550ae", "gate"),
    "measure": ("#f6f8fa", MUTED, "measure"),
    "runs": ("#ffffff", "#1f2328", "runs"),
    "treatment": ("#fbefff", "#6639ba", "treatment"),
    "absent": ("#ffffff", MUTED, "absent"),  # #59636e: 6.1:1 on white (the old #8c959f was 3.0:1)
}
START, END = "<!-- modes:start (generated; CI checks it against conditions/*.json) -->", "<!-- modes:end -->"
POOLED_NOTE = ("Batches still being rated are pooled across all their conditions. A step only some conditions run is "
               "pooled across just those conditions, so its figure is theirs combined.")


def subset_note(conds: dict) -> str:
    """Plain words for a pooled step that only some of the batch's conditions run (e.g. the review loop: C3 and C4)."""
    return " ".join(f"The {title(s['id']).lower()} figure is {' and '.join(s['conditions'])} combined, the only conditions that run it."
                    for s in pv.derive_steps(conds) if 0 < len(s["conditions"]) < len(conds))


def cell_kind(step: dict, cid: str) -> str:
    if cid not in step["conditions"]:
        return "absent"
    if cid in step["modes"]:
        return step["modes"][cid]
    return "treatment" if step["params"][cid].get("treatment") else "runs"


def grid(conds=None) -> tuple[list[str], list[dict], dict]:
    conds = conds if conds is not None else pv.CONDS
    steps = pv.derive_steps(conds)
    return sorted(conds), steps, {(cid, s["id"]): cell_kind(s, cid) for cid in conds for s in steps}


def completed_runs(batch: Path):
    for d in sorted(p for p in batch.iterdir() if p.is_dir()):
        if (d / "manifest.json").exists() and (d / "stages").is_dir():
            man = json.loads((d / "manifest.json").read_text())
            if not man.get("excluded"):
                yield d, man


def staged_batches(runs: Path) -> list[Path]:
    """Batches with at least one completed run that recorded stages (pipeline v2 on)."""
    return [b for b in sorted(p for p in runs.iterdir() if p.is_dir()) if next(completed_runs(b), None)] if runs.is_dir() else []


def batch_conditions(batch: Path) -> dict[str, dict]:
    """The conditions this batch built, as its manifests recorded them (pipeline.condition_config). Set only."""
    out = {}
    for _, man in completed_runs(batch):
        cfg = (man.get("pipeline") or {}).get("condition_config")
        if cfg and cfg.get("id") not in out:
            out[cfg["id"]] = cfg
    return out


def batch_stats(batch: Path) -> dict:
    """{"pooled": bool, "why": str, "n_runs": {group: n}, "steps": {group: {step: {"n", "median_s", "median_usd", "agent_ran"}}}}
    group is a condition id, or "all" when pooled."""
    allowed, why = per_condition_allowed(batch)
    raw: dict[str, dict[str, list]] = {}
    n_runs: dict[str, int] = {}
    for d, man in completed_runs(batch):
        g = man.get("condition", "?") if allowed else "all"
        n_runs[g] = n_runs.get(g, 0) + 1
        for f in (d / "stages").glob("*/stage.json"):
            s = json.loads(f.read_text())
            a = s.get("agent") or {}
            raw.setdefault(g, {}).setdefault(s["stage"], []).append((s.get("seconds") or 0.0, a.get("cost_usd") or 0.0, bool(a)))
    steps = {g: {k: {"n": len(v), "median_s": statistics.median(x[0] for x in v), "median_usd": statistics.median(x[1] for x in v),
                     "agent_ran": sum(x[2] for x in v)} for k, v in per.items()} for g, per in raw.items()}
    return {"pooled": not allowed, "why": why, "n_runs": n_runs, "steps": steps}


def lock_text(st: dict) -> str:
    if not st["pooled"]:
        return f"per condition ({st['why']})"
    return "pooled; per-condition figures stay locked until every pair is rated"


def fmt_s(x: float) -> str:
    if x < 10:
        return f"{x:.1f} s"
    if x < 90:
        return f"{x:.0f} s"
    return f"{int(x // 60)}m{int(x % 60):02d}s"


def fmt_usd(x: float) -> str:
    return "$0" if x == 0 else f"${x:.3f}"


def agent_text(v: dict) -> str:
    return f"agent in {v['agent_ran']}/{v['n']}" if v["agent_ran"] else ""


def stat_text(v: dict | None) -> str:
    if not v:
        return "–"
    a = agent_text(v)
    return f"{fmt_s(v['median_s'])} · {fmt_usd(v['median_usd'])}" + (f", {a}" if a else "")


def title(step_id: str) -> str:
    return pv.PIPE["per_build"].get(step_id, {}).get("title", step_id)


# ---------------------------------------------------------------- Markdown

def modes_table(conds) -> list[str]:
    cids, steps, cells = grid(conds)
    L = ["| Condition | " + " | ".join(title(s["id"]) for s in steps) + " |", "|---|" + "---|" * len(steps)]
    return L + [f"| {c} | " + " | ".join(cells[(c, s['id'])] for s in steps) + " |" for c in cids]


def modes_section() -> str:
    return "\n".join([START, "## As currently configured", "",
                      "From `conditions/*.json`, which is what the next batch would run. Each batch below shows what it actually ran.", "",
                      "![Conditions × steps, as currently configured](condition-grid.svg)", ""] + modes_table(pv.CONDS) + ["", END])


def markdown(batches: list[Path]) -> str:
    L = ["# Conditions × steps", "",
         "Generated by `python3 -I harness/condition_grid.py`. Don't edit by hand.", "",
         "- **gate**: the check runs, and on failure the builder's session is resumed once with a fixed message, then re-checked.",
         "- **measure**: the check runs and is recorded; the build is never touched.",
         "- **runs**: a step every condition shares. **treatment**: the step under test. **absent**: not run.", "",
         modes_section(), "",
         "## What each batch ran, with median time and agent cost per step", "",
         "Each batch's conditions and modes come from its own run records. Each figure: median wall time · median equivalent "
         "agent cost (a step that ran no agent costs $0); \"agent in k/n\" when the agent ran there in k of n runs (for a gate, "
         "a resend). Completed, non-excluded runs only. " + POOLED_NOTE, ""]
    for b in batches:
        conds, st = batch_conditions(b), batch_stats(b)
        cids, steps, cells = grid(conds)
        extra = (" " + subset_note(conds)) if st["pooled"] and subset_note(conds) else ""
        L += [f"### {b.name}", "", f"{sum(st['n_runs'].values())} runs; conditions {', '.join(cids)}; time and cost {lock_text(st)}.{extra}", "",
              f"![{b.name}](condition-grid-{b.name}.svg)", ""]
        L += modes_table(conds) + [""]
        groups = ["all"] if st["pooled"] else cids
        L += ["| " + ("Pooled" if st["pooled"] else "Condition") + " | n | " + " | ".join(title(s["id"]) for s in steps) + " |",
              "|---|---|" + "---|" * len(steps)]
        for g in groups:
            L.append(f"| {g} | {st['n_runs'].get(g, 0)} | "
                     + " | ".join(stat_text(st["steps"].get(g, {}).get(s["id"])) if st["pooled"] or cells[(g, s["id"])] != "absent" else "–" for s in steps) + " |")
        L.append("")
    return "\n".join(L).rstrip() + "\n"


# ---------------------------------------------------------------- SVG

def svg(conds, heading: str, sub: str, st: dict | None = None) -> str:
    cids, steps, cells = grid(conds)
    per_cond = st is not None and not st["pooled"]
    lw, cw, top = 110, 112, 100
    rh = 44 if per_cond else 30
    W = lw + cw * len(steps) + 16
    foot = ["gate: a failure sends the build back once · measure: recorded only"]
    if st:
        foot.append("median wall time · median agent cost (no agent = $0)")
        if st["pooled"]:
            foot.append(POOLED_NOTE)
            if subset_note(conds):
                foot.append(subset_note(conds))
    H = top + rh * len(cids) + (54 if st and st["pooled"] else 0) + 20 + 16 * len(foot)
    e = html.escape
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="12">',
         f'<rect width="{W}" height="{H}" fill="#ffffff"/>',
         f'<text x="8" y="20" font-size="15" font-weight="700" fill="#1f2328">{e(heading)}</text>',
         f'<text x="8" y="38" fill="{MUTED}">{e(sub)}</text>']
    for j, s in enumerate(steps):
        x = lw + j * cw + cw / 2
        kind = pv.PIPE["per_build"].get(s["id"], {}).get("kind", "computational")
        lines, cur = [], ""
        for w_ in title(s["id"]).split():
            if len(cur) + len(w_) > 15 and cur:
                lines.append(cur); cur = w_
            else:
                cur = (cur + " " + w_).strip()
        lines = (lines + [cur])[-2:]
        for k, ln in enumerate(lines):
            o.append(f'<text x="{x}" y="{top - 22 - 14 * (len(lines) - 1 - k)}" text-anchor="middle" font-weight="600" fill="#1f2328">{e(ln)}</text>')
        o.append(f'<text x="{x}" y="{top - 9}" text-anchor="middle" font-size="9.5" font-weight="700" fill="{pv.KIND_COLOUR[kind]}">{"CODE" if kind == "computational" else kind.upper()}</text>')
    for i, c in enumerate(cids):
        y = top + i * rh
        n = f' ({st["n_runs"].get(c, 0)})' if per_cond else ""
        o.append(f'<text x="8" y="{y + 19}" font-weight="600" fill="#1f2328">{e(c)}<tspan font-weight="400" fill="{MUTED}">{n}</tspan></text>')
        for j, s in enumerate(steps):
            k = cells[(c, s["id"])]
            fill, ink, label = CELL[k]
            x = lw + j * cw
            dash = ' stroke-dasharray="3,3"' if k == "absent" else ""
            bold = ' font-weight="600"' if k in ("gate", "treatment") else ""
            o.append(f'<rect x="{x + 3}" y="{y + 3}" width="{cw - 6}" height="{rh - 6}" rx="4" fill="{fill}" stroke="#d0d7de"{dash}/>'
                     f'<text x="{x + cw / 2}" y="{y + 19}" text-anchor="middle" fill="{ink}"{bold}>{label}</text>')
            if per_cond and k != "absent":
                v = st["steps"].get(c, {}).get(s["id"])
                t = f"{fmt_s(v['median_s'])} · {fmt_usd(v['median_usd'])}" if v else "–"
                o.append(f'<text x="{x + cw / 2}" y="{y + 34}" text-anchor="middle" font-size="10.5" fill="{MUTED}">{e(t)}</text>')
    y = top + rh * len(cids)
    if st and st["pooled"]:
        v = st["steps"].get("all", {})
        o.append(f'<text x="8" y="{y + 20}" font-weight="600" fill="#1f2328">All, pooled</text>'
                 f'<text x="8" y="{y + 35}" fill="{MUTED}">{st["n_runs"].get("all", 0)} runs</text>')
        for j, s in enumerate(steps):
            x = lw + j * cw + cw / 2
            r = v.get(s["id"])
            if not r:
                o.append(f'<text x="{x}" y="{y + 26}" text-anchor="middle" fill="{MUTED}">–</text>')
                continue
            o.append(f'<text x="{x}" y="{y + 20}" text-anchor="middle" fill="#1f2328">{fmt_s(r["median_s"])} · {fmt_usd(r["median_usd"])}</text>')
            if agent_text(r):
                o.append(f'<text x="{x}" y="{y + 35}" text-anchor="middle" font-size="10.5" fill="{MUTED}">{agent_text(r)}</text>')
        y += 54
    for k, t in enumerate(foot):
        o.append(f'<text x="8" y="{y + 26 + 16 * k}" fill="{MUTED}">{e(t)}</text>')
    o.append("</svg>")
    return "\n".join(o) + "\n"


def current_svg() -> str:
    return svg(pv.CONDS, "Conditions × steps, as currently configured",
               "From conditions/*.json. Besides this, conditions differ only in the context the builder is given.")


def batch_svg(b: Path) -> str:
    st = batch_stats(b)
    return svg(batch_conditions(b), f"{b.name}: what it ran",
               f"{sum(st['n_runs'].values())} runs; modes from its run records; time and cost {lock_text(st)}.", st)


# ---------------------------------------------------------------- board page (/grid)

def page(runs: Path, batch_name: str) -> str:
    batches = staged_batches(runs)
    sel = runs / batch_name if batch_name else None
    st = batch_stats(sel) if sel and sel in batches else None
    conds = batch_conditions(sel) if st else pv.CONDS
    cids, steps, cells = grid(conds)
    e = html.escape
    kind_of = lambda s: pv.PIPE["per_build"].get(s["id"], {}).get("kind", "computational")
    head = "".join(f"<th><span class=kind style='color:{pv.KIND_COLOUR[kind_of(s)]}'>{'CODE' if kind_of(s) == 'computational' else kind_of(s).upper()}</span>"
                   f"<br>{e(title(s['id']))}</th>" for s in steps)
    rows = []
    for c in cids:
        tds = []
        for s in steps:
            k = cells[(c, s["id"])]
            fill, ink, label = CELL[k]
            extra = ""
            if st and not st["pooled"] and k != "absent":
                extra = f"<div class=stat>{e(stat_text(st['steps'].get(c, {}).get(s['id'])))}</div>"
            tds.append(f"<td style='background:{fill};color:{ink}' class='{k}'>{label}{extra}</td>")
        n = f" <span class=count>(n {st['n_runs'].get(c, 0)})</span>" if st and not st["pooled"] else ""
        summ = pv.CONDS.get(c, {}).get("summary", "")
        rows.append(f"<tr><th class=rowh title='{e(summ)}'>{e(c)}{n}</th>{''.join(tds)}</tr>")
    if st and st["pooled"]:
        v = st["steps"].get("all", {})
        rows.append(f"<tr class=pooled><th class=rowh>All conditions, pooled <span class=count>(n {st['n_runs'].get('all', 0)})</span></th>"
                    + "".join(f"<td><div class=stat>{e(stat_text(v.get(s['id'])))}</div></td>" for s in steps) + "</tr>")
    opts = "".join(f"<option value='{e(b.name)}'{' selected' if sel == b else ''}>{e(b.name)}</option>" for b in batches)
    note = ("As currently configured (conditions/*.json). Pick a batch to see what it ran, with each step's median time and agent cost." if not st else
            f"What this batch ran (its run records). <b>Pooled</b>: per-condition figures stay locked until every pair is rated ({e(st['why'])}). "
            + e(subset_note(conds)) if st["pooled"] else f"What this batch ran (its run records), per condition ({e(st['why'])}).")
    return (f"<header><h1>Conditions × steps</h1><form method=get style='display:inline'><select name=batch onchange='this.form.submit()'>"
            f"<option value=''>(as currently configured)</option>{opts}</select></form><span class=count>{note}</span>"
            f"<a href='/'>Pipeline</a></header><main>"
            f"<p class=contract><b>gate</b> resumes the builder once on a failure, <b>measure</b> only records, "
            f"<b>treatment</b> is the step under test, <b>absent</b> isn't run. With a batch, each cell: median wall time · median "
            f"equivalent agent cost (no agent = $0); \"agent in k/n\" where the agent ran in k of n runs.</p>"
            f"<table class=grid><tr><th></th>{head}</tr>{''.join(rows)}</table></main>"
            "<style>.grid{border-collapse:separate;border-spacing:3px;font-size:13px;background:#fff;border:1px solid #d0d7de;border-radius:8px;padding:6px}"
            ".grid th{font-size:12px;font-weight:600;text-align:center;padding:4px 6px;vertical-align:bottom}.grid th.rowh{text-align:left}"
            ".grid td{border:1px solid #d0d7de;border-radius:4px;text-align:center;padding:5px 8px;min-width:96px}"
            ".grid td.absent{border-style:dashed}.grid td.gate,.grid td.treatment{font-weight:600}"
            ".stat{font-size:11px;color:#59636e;font-weight:400;margin-top:2px}.pooled td{background:#f6f8fa}</style>")


def main():
    args = sys.argv[1:]
    out = Path(args[args.index("--out") + 1]) if "--out" in args else ROOT / "docs" / "process"
    md_file, svg_file = out / "condition-grid.md", out / "condition-grid.svg"
    if "--check-modes" in args:
        md = md_file.read_text() if md_file.exists() else ""
        m = re.search(re.escape(START) + ".*?" + re.escape(END), md, re.S)
        bad = []
        if not m or m.group(0) != modes_section():
            bad.append(f"{md_file.relative_to(ROOT)}: the 'as currently configured' section doesn't match conditions/*.json")
        if not svg_file.exists() or svg_file.read_text() != current_svg():
            bad.append(f"{svg_file.relative_to(ROOT)} doesn't match conditions/*.json")
        if bad:
            sys.exit("\n".join(bad) + "\nregenerate: python3 -I harness/condition_grid.py --modes-only (or --runs <runs dir> for everything)")
        print("condition grid OK: the committed modes match conditions/*.json")
        return
    out.mkdir(parents=True, exist_ok=True)
    if "--modes-only" in args:
        md = md_file.read_text() if md_file.exists() else markdown([])
        md = re.sub(re.escape(START) + ".*?" + re.escape(END), lambda _: modes_section(), md, flags=re.S)
        md_file.write_text(md)
        svg_file.write_text(current_svg())
        print(f"wrote the modes section of {md_file} and {svg_file}")
        return
    if "--runs" not in args:
        sys.exit("--runs <runs dir> is required (the batch runs aren't in git), or --modes-only")
    runs = Path(args[args.index("--runs") + 1]).resolve()
    batches = staged_batches(runs)
    if not batches:
        sys.exit(f"no staged batches under {runs}: refusing to overwrite the time-and-cost tables (use --modes-only)")
    md_file.write_text(markdown(batches))
    svg_file.write_text(current_svg())
    for b in batches:
        (out / f"condition-grid-{b.name}.svg").write_text(batch_svg(b))
    print(f"wrote {md_file}, {svg_file} and {len(batches)} batch grids")


if __name__ == "__main__":
    main()
