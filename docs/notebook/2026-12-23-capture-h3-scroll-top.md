# 2026-12-23: capture h3, scroll to the top before a full-page shot

## The artefact
If a state's path left the page scrolled (to press a control further down), Chromium's full-page capture draws a `position: fixed` header where it sat in the scrolled viewport, so the header shows partway down the image and the top of the page has none. No browser shows that.

## The fix: capture h3 (`harness/overlay_capture.mjs`)
In `captureState`, after the first settle and the overlay check, a state that gets a full-page shot is first scrolled to the top (`window.scrollTo` and `document.scrollingElement.scrollTo`, both with `behavior: 'instant'`, which overrides a page's `scroll-behavior: smooth`), then settled again (the scroll can move a `:hover` under the parked mouse or start a transition). A state with an overlay open still gets its viewport shot at the scroll where it was reached, as h2 does. `CAPTURE_VERSION` is now `'h3'`, so screens.json records `capture.harness: "h3"` and `capture.pathcap: "h3"`.

Scope: only the window and the document's scrolling element. An inner scroller (a fixed app shell's scrolled pane) is left where the path put it: its full-page shot is the viewport, the fixed header isn't misplaced there, and resetting it would change which content the shot shows.

Expectation before running: the new scroll cases fail on h2 (header found at y=920, none at y=20) and pass on h3; every earlier case is unchanged.

## Worked examples in CI (`harness/test_overlay_capture.mjs`, SCROLL)
The 2000 px page is scrolled to y=900, then captured. Checked by literal pixels in the shot:
- fixed dark header (rgb 34,34,34, 56 px): full-page shot, 2000 px tall, dark at (1270, 20), white at (1270, 920);
- the same with `html { scroll-behavior: smooth }`: the same result;
- a dimmed backdrop with a white box open: viewport shot, 800 px, `"capture": "viewport (overlay open)"`, white in the box at (640, 380), grey 128 on the backdrop at (1270, 700), and `scrollY` still 900 afterwards.

Result: on h2 the two full-page cases fail exactly as expected (white at y=20, dark at y=920); on h3 all 22 cases pass.

## Not done
Code only. No batch or set was recaptured; existing screens keep `harness: "h2"`.
