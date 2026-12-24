# 2026-12-23: the overlay seam at y=800, capture h2, and tri-1 recaptured (screens-tri1b)

## The artefact
`harness/screenshot.mjs` takes `fullPage: true` shots at 1280x800 (deviceScaleFactor 1). Chromium renders a full-page shot in one pass over a document taller than the viewport, so a `position: fixed` layer (a dimmed or blurred backdrop, a drawer, a dialog) is drawn once, over the top 800 px, and the page below it shows sharp and undimmed. No browser shows that. A blind check on inv-3's images (`<workdir>/rating-check/CAPTURE-CHECK.md`, detector `/tmp/capchk/seam.py`) found the seam on 12 of 40 sampled compose screens (10 of 20 items on at least one side). None of the faults raters cited was caused by it (they all sit inside the top 800 px), but it makes a screen look broken.

The contrast-source study (2026-12-23-contrast-failure-sources.md) found two more capture artefacts, folded into the same change at the coordinator's request: 57 failing contrast nodes on a `:hover` background left by the capture's last click, and 18 caught mid-transition.

## The fix: capture h2 (`harness/overlay_capture.mjs`)
Before every shot, and so before axe, which runs after it on the same page:
1. **Settle.** Park the mouse on a point off every interactive element (no link, button, field, label, table row, `role` control, `tabindex`, or pointer cursor under it; a corner first, then a coarse scan), then wait for every finite running animation and transition to finish (`document.getAnimations()`, two frames first, capped at 2 s; infinite ones such as spinners are left alone).
2. **Overlay rule.** If an overlay is open, take a viewport shot (`fullPage: false`) and record `"capture": "viewport (overlay open)"` (plus `"overlay"`: the reason) on that state. Every other state keeps its full-page shot and its entry has no new field. An overlay is open when a native `<dialog>` is open modally (`:modal`); or a visible `aria-modal="true"` element is fixed or inside a fixed layer; or a fixed layer paints over page content: at a 32x20 grid of points, the innermost fixed ancestor of the topmost element paints something (background, background image or backdrop filter) and an element outside it with its own text, or a control or image, lies under it, at 3 or more points, on a layer at least 40% of the viewport tall and 160 px wide. No spec, system or class names.

   Judgement call: an `aria-modal` box that scrolls with the page (absolute, no fixed ancestor) is left full-page. It draws in full there, with no seam, and a viewport shot would cut off what a person can scroll to.

`screenshot.mjs` and `pathcap.mjs` both call `captureState`, so build-time captures, recaptures and by-eye path captures follow the same rule. screens.json records `capture.harness: "h2"` (screenshot.mjs) and `capture.pathcap: "h2"` (pathcap.mjs). That is apart from the spec's own `CAPTURE_VERSION` (invoicing's `hidden/capture.mjs` 1.3; triage's frozen `tests.mjs` has none), since the state code didn't change.

Disclosed property: a viewport shot shows the page at the scroll position where the state was reached. Where a state's path scrolled to press a control, the header is above the frame, as a person would see it.

**Worked examples in CI** (`harness/test_overlay_capture.mjs`, literal pages 2000 px tall): viewport shot for a modal `<dialog>`, a fixed `aria-modal` box, a fixed `aria-modal` box inside a transparent fixed layer, a dimmed backdrop, a blur-only backdrop, a fixed drawer, and a drawer inside a fixed app shell. Full page for a plain page, a non-modal `<dialog open>`, a hidden modal, an absolute `aria-modal` box, a fixed nav beside the content, a header bar, a toast, a transparent click-catcher and a fixed app shell. Settle cases, checked by the pixel in the shot: a black `:hover` button under the mouse shows white, a `:hover` table row shows white, and a 1 s fade shows its final blue. With settle switched off, all 3 settle cases fail. `harness/test_recapture_merge.py` covers the recapture merge below.

Also: `pathcap.mjs` now reads `within: "dialog"` on a fill or select step as "the last open dialog", as it already did for clicks. Before, it looked for an element whose text contained the word "dialog". Two of tri-1's recorded paths need it (below).

## Validation
- **Hand-written triage pages:** all 30 should-pass pages reach 10/10 states, as they did before (tri-v1.1-rc4: 29 captured, all 10/10). 13 pages have overlay states (aria-modal 11, modal `<dialog>` 1, fixed layer 1: shadcn's blurred sheet). I checked w5's sheet, w28's detail modal and w30's duplicate dialog by eye: each is the open overlay with the page dimmed behind it, and no seam. These ran before settle was added. Settle runs after a state is reached, so it can't change which states are reached, and the tri-1 recapture below confirms that (0 reach changes from settle).
- **Shakedown spot check** (runs/2026-12-21-tri-shakedown-v31, not blind; recaptured to /tmp, nothing written under runs/): 6 builds, 4 of them with a seam on their build-time shots (atlassian C2 r01, carbon C2 r01, primer-react C1 r03, shadcn C2 r02) and 2 without (atlassian C1 r01, carbon C1 r02). Reached states identical on all 6. Viewport shots: 10 states on 4 builds (aria-modal 7, fixed layer 3), each the open dialog over the dimmed page, by eye. The 2 builds without a seam got none. One build-time seam flag (primer-react C1 r03, state 02) is a false positive of the brightness detector: no overlay is open, and the new rule rightly keeps it full page.

## tri-1 recaptured: `screens-tri1b`
`recapture.py runs/2026-12-22-tri-batch tri1b --from tri1 --keep-unless-overlay --fresh-shots --paths docs/reviews/capture-paths/tri-batch --tests-file tests.json` (2 shards), then the 2 path states below retried with the fixed pathcap. Written into the real batch as a new folder per build. `screens-tri1` and every other file are untouched. The source (`screens-tri1`) decides which states are reached, and its `resolved.json` is copied.

`--keep-unless-overlay` alone would have kept only overlay shots and copied every other state's image from `screens-tri1` unchanged (the plan as first briefed). The settle part changes every shot (hover and transitions), so `--fresh-shots` keeps the fresh image of every state both captures reached. A fresh capture that misses a state still falls back to the source's image.

| | count |
|---|---|
| builds recaptured | 104 (0 skipped for a changed workspace diff) |
| reached screens | 1,014 (unchanged from screens-tri1) |
| viewport shots (overlay open) | **214 on 67 builds** |
| fresh full-page shots | 800 |
| copied from screens-tri1 because the fresh capture missed | 0 (2 at first: path steps `within: "dialog"`, fixed in pathcap and retried) |
| by-eye path captures | 38 (all re-followed; 5 of them overlay shots) |
| not reached (in both) | 26 |
| consistency.json inconsistent (build-time tests.json) | 0 of 104 |

Residual seams: the brightness detector (`/tmp/capchk/seam.py`) flagged 17 of the 800 full-page shots in screens-tri1b. I checked 15 by eye. The other 2 come from a build and page shape whose flagged shot was a false positive. **None is an open overlay.** 2 are a related artefact the overlay rule leaves alone: a short fixed header bar on a page the state's path had scrolled, so the full-page shot draws the bar at its viewport position, part-way down the image. 3 are real layout overlaps at scroll 0 (a detail panel over the table), a build fault, not a capture effect. The rest are brightness changes in the layout (a long grey card list, a header rule at the top).

Follow-up, not done (outside this brief, which keeps non-overlay states full-page as they were): scroll to the top before a full-page shot, so a fixed header lands at the top. It's 2 shots in 800, and it would need another full recapture.

**Catch pages** w22, w30, y27, y36, y37 and y38 recaptured with h2 into `docs/reviews/test-validation/tri-v1.1-catch-h2/` (now the exporter's triage default): 10/10 states each, overlay shots on 04, 07 and 10 of the four w30-based pages, none on w22/y27.

## tri-1 re-exported (not uploaded)
`export_rating_set.py ~/code/design-memory-evals/runs/2026-12-22-tri-batch --out <workdir>/tri-1-set --set tri-1 --tests tests.json --screens screens-tri1b --catch-dir docs/reviews/test-validation/tri-v1.1-catch-h2`, gate on. Coverage gate: **0 capture misses, 0 unresolved**. 52 pairs, 10 repeats, 4 catch pairs, 1,291 images, 29 screens not reached (on builds that can't do the step; the count moves with the 10 randomly chosen repeats, 33 last time), 0 pairs dropped. Jobs asked are identical to the previous export: triage 44, work 48, Monday 52, support 40. The previous export is kept at `<workdir>/tri-1-set.pre-h2`.

## inv-3 keeps its images
inv-3 is mid-rating, so its images aren't replaced. The owner knows about the seam and rates around it. Swapping images part-way would put two capture versions under one tally. h2 applies to tri-1 and to every capture from here on.
