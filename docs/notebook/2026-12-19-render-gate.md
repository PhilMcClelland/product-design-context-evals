# 2026-12-19: the render gate (base pipeline v3, change 1), built and proved on the v2 shakedown's builds

Implements change (1) of docs/prereg.md "Amendment 2026-12-19: base pipeline v3", with two later rulings from Phil, both relayed by the coordinator the same day:
- Gate **only** on a blank page and on covered tab or nav controls. Page errors, console errors and role=alert text are recorded and never gated: a validation message or a shown API refusal is correct behaviour, and a correct refusal can raise an unhandled rejection while the page carries on.
- Record three measures, never gated: `uncaught_exceptions`, `unhandled_rejections` and `silent_refusals`.

## What it is
- `harness/checks/render_gate.py` is the check module, modelled on `api_gate.py`. `harness/render_gate.mjs` is the browser procedure.
- It runs in every condition as `"gate"`, straight after `api_gate`. `REGISTERED_MODES` and the "every arm gets it" rule in `harness/conditions.py` include it. `conditions.py --check` passes: the base stages are identical in all 8 conditions.
- **Build.** The workspace's own vite builds the app into a temp directory with source maps, never into the workspace's `dist/`. It is served with `vite preview` on a free port, as `run_tests.mjs` does. The workspace diff digest was checked before and after every run: unchanged on 29/29.
- **Press.** Each run uses one Chromium at 1280×800 with real clicks. Every visible, enabled button and tab is pressed once, each on a fresh load. Then the controls a press made appear are pressed: a control counts as new if it was not visible and enabled before, so a mounted-but-hidden panel counts. This goes up to 3 presses deep, breadth first, with one press per distinct role and name at each depth. Native dialogs are accepted.
- **Settle.** After each press the gate waits for network idle, then for no DOM change for 800 ms, at most 3 s. With 400 ms it missed primer-react C2-flat r03's crash: the send and the reload take about 450 ms through the mock API's delays before the notice renders and throws.
- **Cap: 80 presses per build**, shallowest first. Anything the cap skips is counted in `stats.skippedByCap`.
- **Fails on:** (1) a blank page after the load or after a press: `#root` or `#app` has no child elements, or the body has no visible text. (2) A tab or navigation control whose centre point (`elementFromPoint`) is another element not inside it. A blank page's finding carries the page error raised during that press, if there was one.
- **Resume message.** It is fixed text plus what was pressed and that error, written in the check, not in a condition. Example: "After pressing "Open", the page went blank after throwing "boom on click"."
- **Records.** One resume, as with `api_gate`. `result.json` holds before and after, each with its own `seconds`. `render-measures.json` is written next to it, and the manifest gets a `render_gate` block.
- **Harness errors.** If the check itself fails (no result, a timeout), it returns `harness_error`. That is recorded, never a pass, and never resumed on; `stages/check.py` handles this generically.

## Measures (recorded, never gated)
- `uncaught_exceptions` comes from an injected window `error` listener. `unhandled_rejections` comes from an injected `unhandledrejection` listener, kept separate.
- **A refusal:** a press added entries to the API's own call log (`window.__mockLog`, the log the hidden tests read), and after them an `Error` was constructed by code in the workspace's `src/api/`. The gate finds where by wrapping `Error` before app code runs and mapping the throwing frame through the build's source map. It uses no spec rules. `src/api/` is the provided-API boundary `api_gate` already uses.
- **Silent:** nothing visible changed between the moment before the click and the settled page, about 1 s later. That means the same body text, the same role=alert, role=status and aria-live text, the same number of dialogs, and the same `disabled`/`aria-*` on the pressed control.
- Every refusal is listed with the pressed control's name, so empty-form presses can be split from real writes later.

## Worked examples (`harness/test_render_gate.py`, in CI after the helper micro-tests)
Each fixture is a tiny page plus a stand-in `vite` that copies it as the "build" and serves it as the "preview", so the whole check runs end to end. All 15 pass.

| Page | Expected |
|---|---|
| No `index.html` | skip |
| Clean page | pass; pressed exactly First, Second, Show more, and Show more > Show less |
| A tab reveals a mounted-but-hidden panel | Two > Inside two is pressed |
| A click empties the app root and throws | fail: blank page after pressing "Open", with "boom on click"; resume message checked as a literal |
| A click throws but the page carries on | pass; uncaught_exceptions 1, unhandled_rejections 0 |
| Save on an empty form shows a role=alert message and raises an unhandled rejection | pass; unhandled_rejections 1, uncaught_exceptions 0, alerts 1 |
| The API refuses and nothing changes | pass; silent_refusals 1, refusal listed under "Save"; render-measures.json checked as a literal |
| The API refuses and the page says so | pass; silent_refusals 0, refusals 1 |
| The page goes blank with no error | fail |
| Tabs under a fixed header | fail on both tabs; neither can be pressed by a real click |
| Only a confirmation (same name as its opener) blanks the page | fail after "Remove" then "Remove" |

## Proof on the v2 shakedown's builds (read-only; workspaces rebuilt, diff hashes matched)
The gate ran on all 29 builds, two at a time. The 23 that matter are the 19 that complete by eye plus the 4 build-level failures.
- **The 4 expected failures all fail:**
  - carbon C1 r01: the Owed, Invoices and Clients tabs are covered.
  - primer-react C2 r02: blank on load, with the `DataTable` "Expected either an `id` or `field`…" error.
  - primer-react C3 r01: blank after New invoice → Save draft, with the `Banner` "Expected a title…" error.
  - primer-react C2-flat r03: blank after No number yet → Send invoice → Send invoice (the confirmation), with the same `Banner` error.
- **All 19 complete builds pass. False positives 0, false negatives 0.**
- The other 6 builds pass too: the 5 whose misses were test gaps, and shadcn C1 r01, whose B3 miss is a missing figure, not a broken page.
- **Runtime per build** (23 builds, including the build into a temp dir): median 147 s, IQR 138-219 s, max 268 s. Median presses: 55. 6 of the 23 hit the cap of 80.
- **Measures across the 23** (counts of builds):
  - uncaught_exceptions: 0 in 20 builds, 1 in 3 (the three Primer crashes).
  - unhandled_rejections: 0 in all 23.
  - Refusals, and so silent_refusals: 0 in all 23. The gate presses as the default user (the owner), and no owner press reached a refused API call: these apps validate before calling.
  - role=alert text: 0 in 18 builds, 1 in 3, 2 in 2.
- **What is verified for refusal detection, and what isn't.** Detection is proven on the fixtures. The source-map step is checked on a real bundle: shadcn C1 r02's API refusal text maps to `src/api/invoices.ts` and its own validation text to `src/App.tsx`. It has **not** been exercised by a real build's refusal in this batch.

## What an earlier draft did, and why it changed
- The first version gated on any page error. It still had no false positives on the 29 builds, but Phil's ruling above makes it wrong in principle.
- The first version also counted only controls created by a press as new. shadcn C1 r01 keeps its tab panels mounted, so only its 4 tabs were pressed. Counting "visible and enabled before" fixed that: 58 presses now.

## Cost
The gate adds about 2.5 minutes of wall time per build, and one more browser per build while it runs. A batch run 4 at a time has up to 4 gate browsers alongside the builds; memory stayed far from the floor here at 2 at a time.
