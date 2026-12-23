# 2026-12-23: colour-contrast failures and dialogs placed inline, the exploratory measures from the 2026-12-23 amendment

Built the two measures registered in docs/prereg.md, "Amendment 2026-12-23", item 3: (a) colour-contrast failures from the axe results already stored per captured screen, and (b) dialogs placed inline, counted from the running app. Both are exploratory, never a rule. The blind batches were measured by opaque id (`b-` + 8 hex, `run_batch.blind_id`, the same ids the batch logs use); `batch-key.json` was never opened (only its existence is checked, to choose opaque ids). Per-build files are outside `runs/`, in `<workdir>/measures-0223/<batch>/<id>.json`. Below are distributions only. Nothing here is split by arm, system or run. The by-arm report the amendment calls for waits for the unblinding step, which joins these files to the key.

Code: `analysis/contrast_failures.py` (a), `harness/inline_dialogs.mjs` (b's classifier, runs in the page), `harness/measure_inline_dialogs.mjs` (b's runner), `harness/measure_batch.py` (both, per build of a batch, plus `--summary`), `harness/validate_inline_dialogs.py` (b on hand-written test pages). Worked examples: `analysis/test_contrast_failures.py` and `harness/test_inline_dialogs.mjs`, both in CI (`.github/workflows/checks.yml`).

## Expected, written before the blind runs
From the 53 shakedown builds (not blind): contrast failures cluster by build, many builds at 0 failing screens and some at 5-7 of 10, so the blind distribution should be lumpy with a long tail. Registered inline dialogs: 0 of 53 shakedown builds had one, and every role or class candidate overlaid the page, so expect few (under 10% of builds). Closable inline side panels (the add-on count below) should be more common than inline dialogs.

## (a) Colour-contrast failures
**What's stored.** `harness/screenshot.mjs` keeps, per reached state, axe's node totals *by impact* and the list of failing rule ids (`axe.rules`). It does **not** keep nodes per rule, so the number of colour-contrast nodes can't be recovered, and axe was not re-run (as asked). Reported per build:
- `screens_with_contrast`: reached screens whose `axe.rules` contains `color-contrast` (the measure);
- `screens_reached`: screens with an axe result (the denominator);
- `serious_nodes_bound`: serious-impact nodes summed over the failing screens. axe files color-contrast as serious, so this is an **upper bound** on contrast nodes (other serious rules add to the same total), never the count.

Screens are the set the raters see: `screens-v1.4b` for inv-batch-v3, `screens-tri1` for tri-batch (decisions 2026-12-21 and 2026-12-22), including the by-eye path captures, which carry their own axe run.

## (b) Dialogs placed inline
**Getting the dialogs to appear.** No navigation of its own: `measure_inline_dialogs.mjs` reaches each judged state with the spec's own capture `STATES` (`hidden/capture.mjs`, else `tests.mjs`), with screenshot.mjs's server, context, clock, viewport (1280x800) and native-dialog handling, then classifies the page as it stands, the same moment the screenshot is taken. It probes only the states the rated capture reached with `STATES`; screens reached by a recorded by-eye path (`captured_by: by-eye path`, 28 in inv-batch-v3, 38 in tri-batch) aren't probed, because replaying them would mean new navigation. The build's workspace is used only if its diff still matches the manifest's `diff_sha256` (as `recapture.py` checks).

**Candidates** (visible only: at least 8x8 px, `checkVisibility` with opacity and visibility; the outermost of nested candidates counts):
- *role*: `role="dialog"`, `role="alertdialog"`, `aria-modal="true"`, or an open `<dialog>`;
- *class*: a class with a dash/underscore segment `modal`, `dialog`, `drawer`, `sheet`, `flyout`, `sidepanel`/`side-panel`, `slideover` or `offcanvas` (Carbon's `cds--modal`, agent-made `.modal`, `.drawer`), unless the next segment names a part (`backdrop`, `overlay`, `header`, `title`, `close`, `button`...: `prc-Dialog-Backdrop-5Nt2U`, `modal-close-btn`), or the element is a control.

These two are the registered measure ("role dialog, or a design system's dialog or side-panel component"; every system's dialog and sheet carries one or the other).

**Placement**, walking from the candidate up to `<html>`: *overlay* if it or an ancestor is `:modal` (showModal) or `:popover-open` (top layer), or has `position: fixed` or `absolute`; a positioned ancestor that holds the page itself (a `<main>`, `role=main`, `<h1>` or `<table>` outside the candidate) is an app shell, not an overlay, and is skipped. Everything else (static, relative, sticky) is *inline*.

**Add-on, outside the registered definition, reported apart: closable side panels.** An `<aside>` or `role=complementary` holding a button or link named exactly Close, Hide or Dismiss (optionally "... panel"/"details"/"sidebar"/"drawer"), or a lone x. Added after the shakedown hand check (below) showed agent-made side panels that open and close like a dialog but carry no dialog semantics, so the registered measure can't see them. "Close issue", "Close..." and Cancel don't count: closing is a domain action in triage, and forms have Cancel. A panel is dropped when it contains or sits in a registered candidate, so it never hides or doubles one.

## Validation
**(a)** is a read of stored data. Worked examples in `analysis/test_contrast_failures.py` (reached and unreached states, a stale axe result on an unreached state, the bound). One check by hand: the shakedown build counted with 1 failing screen has `color-contrast` with 3 serious nodes on 08-chase-view in its stored capture, and no `color-contrast` on its other nine.

**(b), hand-written test pages** (`harness/validate_inline_dialogs.py`, each built as `validate_tests.py` builds it). Picked by reading their source before measuring:

| Page | What the source does | Measured |
|---|---|---|
| invoicing/w3-dialogs | `role=dialog` box in a `position: fixed` backdrop | overlay (fixed), states 01, 02, 03, 05 |
| invoicing/w15-carbon | Carbon `Modal` | overlay (fixed, `cds--modal`), 03 |
| invoicing/w5-shadcn | shadcn `Dialog` | overlay (fixed), 01, 02, 03, 05 |
| invoicing/w20-draft-detail-then-edit | fixed confirm modal; an inline detail panel under a row | overlay (fixed), 03. The inline panel is never on a captured screen, so it isn't tested here |
| inventory/v2-count-mode-dialog | native `<dialog>` with `showModal()` | overlay (top layer), 04 |
| triage/w4-primer-react | Primer `Dialog` | overlay (fixed), 04, 07, 10 |
| triage/w5-shadcn | shadcn `Sheet` (side panel) and `Dialog` | overlay (fixed) for both: the sheet on 02, 03, 04, 06, 07, 10, the dialog on 04, 07, 10 |
| triage/w9-atlassian | Atlassian `Modal` | overlay (absolute), 04, 07, 10 |
| inventory/v10-full-stocktake | `role=alertdialog` review box in normal flow above the table | **inline**, 04 |
| triage/w1-tabs-side-panel | `<aside class="panel">` in a grid column, sticky, with "Hide panel" | **inline** (panel, add-on), 02, 03, 04, 06, 07, 10 |
| invoicing/w16-carbon-sidepanel | Carbon `Layer as="aside"` beside the ledger, with "Close" | **inline** (panel, add-on), 01, 02, 03, 05 |

Every one of the 11 pages agrees with its source: 8 modal-overlay pages classified overlay, 3 inline pages classified inline (one by the registered measure, two by the add-on panel count; the validation passed `--extra` selectors for those two, which the panel rule had already matched on its own).

**(b), non-blind shakedowns** (`runs/2026-12-19-inv-shakedown-v3`, 29 builds; `runs/2026-12-21-tri-shakedown-v31`, 24 builds; `--detail --shots`, every candidate boxed on a full-page screenshot, green overlay, red inline). Every state the stored capture reached was reached again (283 of 283, 229 of 229). 109 registered candidates, **all overlay** (fixed 103, absolute 6, Atlassian's modal); **0 inline**. 14 builds have an inline closable side panel (9 invoicing, 5 triage). Checked by hand against the screenshots, 13 classifications:

| # | Build, state | Measure | By eye | Agree |
|---|---|---|---|---|
| 1 | inv carbon C1 r02, 03 | `cds--modal` overlay | Carbon modal over a dimmed page | yes |
| 2 | inv shadcn C1 r01, 03 | alertdialog overlay | centred confirm over a blurred page | yes |
| 3 | tri atlassian C2 r01, 04 | dialog overlay (absolute) | modal over the page (the table behind it is broken: one letter per line) | yes |
| 4 | tri shadcn C1 r01, 06 | dialog overlay | sheet from the right over a blurred page | yes |
| 5 | tri primer C1 r01, 06 | dialog overlay | issue dialog over a dimmed page | yes |
| 6 | tri carbon C1 r01, 04 | nothing | full detail page, the close-as-duplicate form inline: no dialog | yes |
| 7 | inv primer C1 r03, 03 | nothing | the build sent without asking: the list after sending, no dialog | yes |
| 8 | tri atlassian C1 r01, 04 | no registered candidate; panel inline | side panel beside the list with "Hide panel" | yes |
| 9 | inv carbon C2 r03, 05 | no registered candidate; panel inline | "Record payment" side panel beside the table, with Close | yes |
| 10 | tri carbon C2 r01, 02 | panel inline | issue panel in a right column, "Hide panel" | yes |
| 11 | tri shadcn C2 r03, 06 | panel inline | issue panel beside the table, with an x | yes |
| 12 | inv shadcn C2-flat r03, 04 | panel inline | invoice panel beside the ledger, with an x | yes |
| 13 | tri shadcn C2 r02, 06 | nothing | issue panel beside the table, dismissed by "Back to list" | **no** (add-on miss) |

**Agreement: registered measure 9 of 9** (rows 1-5 overlay; rows 6-9 no registered candidate, where rows 8 and 9 show a panel with no dialog semantics, which the definition excludes), **add-on panel count 5 of 6** (row 13: its dismiss is labelled "Back to list"; not added to the rule, because "Back to ..." also names page-level links).

**What the hand check changed.** (1) A first version counted Primer's backdrop (`prc-Dialog-Backdrop-5Nt2U`): a part word followed by a hash. The part rule now looks at the segment after the dialog word, not the last one. (2) No shakedown build put a dialog in the page's flow, but 9 invoicing and 5 triage builds put a closable side panel there, which by eye is the "modals placed alongside the main table" the owner described. The registered definition can't see them (no role, no system component), so the add-on panel count was added and is reported apart. (3) Its first rule matched any button starting "Close", which in triage is the domain action ("Close issue", "Close..."); it now needs an exact Close, Hide or Dismiss. The shakedowns were re-measured after each change; the numbers above are from the final code.

## Blind results
All 312 builds were measured (none excluded, no errors), and every state the rated capture reached with `STATES` was reached again (inv-batch-v3 2028 of 2028, tri-batch 976 of 976). Run with `harness/measure_batch.py runs/<batch> <screens folder> <workdir>/measures-0223/<batch>` in two parallel processes (a browser apiece); `--summary` prints the figures below. Overlay reasons aren't reported for the blind batches: one system's modal is the only one placed `absolute`, so the split would point at a system.

| | inv-batch-v3 (208 builds) | tri-batch (104 builds) |
|---|---|---|
| **(a) Builds with at least one screen failing colour contrast** | 93 (45%) | 60 (58%) |
| Failing screens per build, histogram (screens: builds) | 0: 115, 1: 25, 2: 2, 3: 2, 4: 3, 5: 2, 6: 17, 7: 1, 8: 37, 9: 1, 10: 3 | 0: 44, 1: 8, 2: 6, 3: 10, 4: 4, 5: 3, 6: 13, 7: 11, 8: 4, 10: 1 |
| Failing screens per build: median (q1-q3), mean | 0 (0-6), 2.41 | 2 (0-6), 2.67 |
| Share of a build's reached screens failing: median (q1-q3), mean | 0.0 (0.0-0.6), 0.24 | 0.2 (0.0-0.6), 0.27 |
| All screens | 501 of 2056 fail (24%) | 278 of 1014 fail (27%) |
| Serious-node ceiling per build: median (q1-q3), max | 0 (0-18), 216 | 3 (0-8), 33 |
| **(b) Builds with at least one inline dialog (registered)** | **3 (1.4%)** | **0** |
| Inline dialog candidates per build | 0: 205, 1: 1, 6: 2 | 0: 104 |
| Builds with at least one dialog candidate | 193 | 66 |
| Candidates, inline of all | 13 of 477 (1 by role, 12 by class) | 0 of 215 |
| **(b') Builds with an inline closable side panel (add-on)** | **70 (34%)** | **14 (13%)** |
| Screens with an inline panel per build | 0: 138, 1: 1, 2: 1, 3: 12, 4: 18, 5: 22, 6: 16 | 0: 90, 1: 3, 2: 1, 3: 1, 6: 3, 7: 6 |
| Closable panels that overlay the page | 0 | 0 |
| Builds with an inline dialog or an inline panel | 73 | 14 |

**Blind spot check by eye** (each build's rated screen, copied out under its opaque id and deleted afterwards): all three registered inline builds, and one panel build. b-2f137f2d, 03: a send confirmation (role `dialog`) in a bordered box under the drafts table, in the page's flow. b-35e4912f, 05, and b-97b0b1ac, 01: a "Record payment" and a "New invoice" panel in a right-hand column with Close, whose class names a dialog-like part (on every screen from 01 to 06). b-a81c2000, 01: a closable "New invoice" `<aside>` stacked above the ledger (add-on). All four agree with the measure.

**Against expectations.** Contrast came out lumpy as expected (a peak at 0 and a second one at 6-8 failing screens in invoicing), and more common than the shakedowns suggested (45% and 58% of builds against 34% and 54%). Registered inline dialogs are rare, as expected (1.4% and 0%). Inline closable side panels are much more common (34% of invoicing builds), so on these batches the owner's "modals placed alongside the main table" shows up almost entirely in the add-on count, not in the registered measure.

## Limits
- **(a) has no node count.** Screens with a contrast failure is the measure; the serious-node figure is only a ceiling. A count per rule needs screenshot.mjs to keep `v.nodes.length` per rule id, from the next capture on (axe is not re-run on old builds).
- **(a) is axe's contrast rule,** so it covers text against a solid background it can compute. Text on images or gradients comes back "incomplete", which isn't stored, and isn't counted.
- **(b) sees what is on the judged screens, at one desktop width.** A dialog that only opens between captured states, or a layout that breaks at a narrower width, isn't measured. The owner's note was mostly about sizing and responsive problems; this measures only placement at 1280x800.
- **(b) skips by-eye path screens** (they would need navigation the measure doesn't have), so a build whose dialog sits on such a screen is undercounted.
- **(b) counts per screen, not per dialog.** The same panel open on six screens counts six times; "builds with at least one" is the figure to compare.
- **Registered candidates need dialog semantics or a system component's class.** An agent's own side panel, with no role and a plain class, is only in the add-on count, and only if it has an `<aside>` (or complementary) and an exact Close, Hide or Dismiss control; "Back to list" and icon buttons with no name are missed (1 of 6 in the hand check).
- **"Absolute" is called overlay.** A non-modal `<dialog open>` or an absolutely placed box inside a card would be called an overlay even if it sat over nothing. None was seen in the hand check.
- **Placement is not quality.** An inline side panel can be a sound design (master and detail); the counts say where dialogs and panels are, not whether that was right.
