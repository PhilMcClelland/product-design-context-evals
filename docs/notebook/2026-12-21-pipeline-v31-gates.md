# 2026-12-21: base pipeline v3.1 gates, built and proved

This implements prereg "Amendment 2026-12-21b", changes (1) and (2), in `conditions/*.json` for every arm. Every future build of either spec gets them.

## What changed
- **`checks_gate` (new, `harness/checks/checks_gate.py`).**
  - It runs the workspace's own `npm run -s typecheck` and `npm run -s lint`, in the workspace, exactly as `runlib.measure` runs them for B7.
  - It is the **last** gate (build → api_gate → render_gate → checks_gate), so it checks the code after any earlier resume.
  - As a gate it allows one resume. The message is fixed text plus each failing command's own output (its last 60 lines). It says nothing about any spec, product or design.
  - It records `exits` and `seconds`, and the manifest gets a `checks_gate` block.
- **The render gate, v1.1 (`render_gate.mjs` `VERSION = '1.1'`, recorded in `stats.version`):**
  - **A selected tab whose panel is empty or missing now fails.** The panel is the element the tab's `aria-controls` names, else a `tabpanel` labelled by the tab. Empty means no visible text and no visible control, image or table. Missing means `aria-controls` names an element that doesn't exist.
  - A tab that names no panel at all makes no claim and is skipped: several builds use tabs only to switch content placed elsewhere.
  - Each tab is reported once. The resume line reads, for example: *After pressing "Two", the "Two" tab has no panel to show.*
- **Render gate fix found by the proof.** A preview server that never answers, or a page load refused at the connection, is now a `harness_error`: recorded, never a pass, never resumed. The server also gets 60 s to come up, not 15 s.
  - Cause: in the first triage pass, shadcn C1 r03 got `ERR_CONNECTION_REFUSED` at 15 s under load and was scored "blank on load". As a gate, that would have resumed a working build. That build passes when re-run.
- **Screen capture is unchanged.** It decides no rule, so its version stays.
- **`harness/conditions.py`:**
  - `REGISTERED_MODES` gains `checks_gate: gate`.
  - "Every arm gets it" now covers `api_gate`, `render_gate` and `checks_gate`.
  - `--check` passes: 8 conditions with identical base stages `assemble > build > api_gate > render_gate > checks_gate > ai_tells > design_context_ui > measure > score`.

## Worked examples (CI)
- **`harness/test_render_gate.py`, 19 checks, all pass:**
  - four tabs, four panels → pass, version 1.1;
  - four tabs, one panel → fail, "tab without panel" for Two, Three and Four, with the resume line as a literal;
  - a selected tab with an empty panel → fail;
  - every earlier example unchanged.
- **`harness/test_pipeline.py`:**
  - A workspace whose `lint` fails on `var` gets one resume with the literal message and the tool's own output. A stand-in builder fixes it, the re-check passes, and the summary reads "fail -> pass after resume".
  - A clean workspace passes with no findings.
  - The planted-condition checks now include dropping `checks_gate` from one arm and measuring it instead of gating it. Both are caught.
- I confirmed the new example actually runs by breaking one expected value: it fails.

## Proof on tri-shakedown-v3 (24 builds, not blind, read-only; every workspace diff hash matched before and after)
- **Fails as required:**
  - carbon C2 r03 on the render gate: "tab without panel" after pressing "All issues" and "Monday review" (its Carbon tabs have one `TabPanel` for four tabs).
  - primer-react C1 r01 on `checks_gate`: `npm run lint` exit 1 on `react-hooks(exhaustive-deps)` at `src/App.tsx:165`. The resume message carries that exact oxlint line.
- **Passes, as required:** the other 22, on both gates. The shadcn C1 r03 flake above was the only miss, and it passes once the server wait is fixed.
- **False positives 0, false negatives 0** after the fix.
- **Runtime:**
  - `checks_gate`: median 0.85 s, max 2.2 s. tsc's incremental build info is already warm from the builder's own runs, so a cold workspace would take longer.
  - Render gate on triage: median 252 s, max 326 s per build. Pressing every control dominates; the panel check is one in-page evaluation per judged page.

## Re-run on inv-shakedown-v3 (29 builds, not blind, read-only)
- **Render gate v1.1:** all 29 pass. **No false positives** from the new tab-panel check: no invoicing build has a tab naming a missing or empty panel.
- Median 166 s, max 330 s, under a heavier VM load than the v2 proof (another agent's validation was running alongside). The v1.0 gate's median on v2 was 147 s.
- **`checks_gate`:** 29/29 pass, median 1.8 s, matching B7's 29/29.
- Every diff hash matched before and after.

## Cost
- `checks_gate` adds about 1–2 s per build, plus one resume (a builder turn) only when typecheck or lint fails. That was 1 build in 24 on triage, 0 in 29 on invoicing.
- The tab-panel check adds no measurable time.
