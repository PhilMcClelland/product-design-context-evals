// Screen capture, harness rule h2 (2026-12-23): settle the page before each shot (mouse parked off any control,
// transitions finished; settle() below), and take a viewport shot, not a full-page one, while an overlay is open.
// Why: Chromium's full-page capture renders the document taller than the 1280x800 viewport in one pass, so a
// `position: fixed` layer (a dimmed or blurred backdrop, a drawer, a dialog) is drawn once over the top 800 px and the
// page below it looks sharp and undimmed: a seam at y=800 that no browser shows (docs/notebook/2026-12-23-capture-overlay-seam.md).
// With an overlay open, what a person sees is the viewport, so that is what's photographed. Every other state keeps
// its full-page shot. Used by screenshot.mjs and pathcap.mjs; worked examples in test_overlay_capture.mjs.
//
// An overlay is open when, in the page as it stands:
//   - a native <dialog> is open modally (showModal: `dialog:modal`), or
//   - a visible element carries aria-modal="true" and is fixed or inside a fixed layer (a modal that scrolls with the
//     page draws in full on a full-page shot, and a viewport shot would cut off what a person can scroll to), or
//   - a fixed layer paints over page content: the innermost `position: fixed` ancestor of the topmost element at a
//     point, where that layer (or a part of it above the point) paints something (a background, a background image or
//     a backdrop filter) and an element outside the layer with its own text, or a control or image, lies under it.
//     The layer must be at least 40% of the viewport tall and 160 px wide (a backdrop or a drawer, not a header bar or
//     a toast). A fixed app shell holding the page isn't one (the content is inside it, not under it), nor a fixed nav
//     beside the content (nothing is under it), nor a transparent click-catcher (it paints nothing).
// No spec, system or class names: only the DOM's own modality and what the page paints where.
//
// h3 (2026-12-23) adds one step before a full-page shot only: scroll the window and the document's scrolling element
// to the top, then settle again. Why: if the path left the page scrolled, Chromium's full-page capture draws a
// `position: fixed` header where it sat in the scrolled viewport, partway down the image. A viewport shot (overlay
// open) keeps the scroll as it stands, since that is what a person sees.
export const CAPTURE_VERSION = 'h3'
export const OVERLAY_CAPTURE = 'viewport (overlay open)'

// Runs in the page. Returns null when no overlay is open, else { reason } (modal-dialog | aria-modal | fixed-layer).
export function detectOverlay() {
  const vw = window.innerWidth, vh = window.innerHeight
  const shown = (e) => {
    if (!e.getClientRects().length) return false
    const cs = getComputedStyle(e)
    if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
    const r = e.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh
  }
  try { if ([...document.querySelectorAll('dialog')].some((d) => d.matches(':modal') && shown(d))) return { reason: 'modal-dialog' } } catch { /* :modal unsupported */ }
  const fixedRoot = (e) => { let f = null; for (let x = e; x && x !== document.documentElement; x = x.parentElement) if (getComputedStyle(x).position === 'fixed') { f = x; break } return f }
  if ([...document.querySelectorAll('[aria-modal="true"]')].some((e) => shown(e) && fixedRoot(e))) return { reason: 'aria-modal' }
  const paints = (e) => {
    const cs = getComputedStyle(e)
    const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/)
    const alpha = m ? (m[1].split(/[ ,/]+/).filter(Boolean)[3] ?? '1') : '0'
    return parseFloat(alpha) > 0 || cs.backgroundImage !== 'none' || (cs.backdropFilter && cs.backdropFilter !== 'none') || (cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none')
  }
  const content = (e) => {
    if (e === document.body || e === document.documentElement) return false
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON|IMG|SVG|CANVAS|VIDEO|svg)$/.test(e.tagName)) return true
    return [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
  }
  const covered = new Map()  // fixed layer -> points where it paints over content
  const COLS = 32, ROWS = 20
  for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) {
    const x = (i + 0.5) * vw / COLS, y = (j + 0.5) * vh / ROWS
    const stack = document.elementsFromPoint(x, y)
    if (!stack.length) continue
    const layer = fixedRoot(stack[0])
    if (!layer) continue
    let painted = false
    for (let e = stack[0]; e; e = e.parentElement) { if (paints(e)) { painted = true; break } if (e === layer) break }
    if (!painted) continue
    if (stack.some((e) => !layer.contains(e) && !e.contains(layer) && content(e))) covered.set(layer, (covered.get(layer) || 0) + 1)
  }
  for (const [layer, n] of covered) {
    const r = layer.getBoundingClientRect()
    const h = Math.min(r.bottom, vh) - Math.max(r.top, 0), w = Math.min(r.right, vw) - Math.max(r.left, 0)
    if (n >= 3 && h >= 0.4 * vh && w >= 160) return { reason: 'fixed-layer' }
  }
  return null
}

// Runs in the page. A point off every interactive element (nothing clickable, no pointer cursor, no table row), so
// parking the mouse there leaves no :hover state behind: a corner first, then a coarse scan. null if there's none.
export function neutralPoint() {
  const vw = window.innerWidth, vh = window.innerHeight
  const INTERACTIVE = 'a[href], button, input, select, textarea, label, summary, details, tr, [role="button"], [role="link"], [role="tab"], [role="row"], [role="option"], [role="menuitem"], [role="checkbox"], [role="radio"], [role="switch"], [role="combobox"], [tabindex]:not([tabindex="-1"]), [onclick], [contenteditable="true"]'
  const ok = (x, y) => {
    const e = document.elementFromPoint(x, y)
    if (!e) return true  // outside any element: nothing to hover
    if (e.closest(INTERACTIVE)) return false
    for (let a = e; a; a = a.parentElement) if (getComputedStyle(a).cursor === 'pointer') return false
    return true
  }
  const pts = [[0, 0], [vw - 1, 0], [0, vh - 1], [vw - 1, vh - 1]]
  for (let y = 4; y < vh; y += 40) for (let x = 4; x < vw; x += 40) pts.push([x, y])
  for (const [x, y] of pts) if (ok(x, y)) return { x, y }
  return null
}

// Runs in the page. Resolves when every finite running animation or CSS transition has finished, or after capMs.
// Infinite ones (a spinner) are left alone. Two frames first, so a transition the mouse move just started is counted.
export async function settleAnimations(capMs) {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()))
  await frame(); await frame()
  const running = () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming?.().endTime !== Infinity)
  const end = Date.now() + capMs
  while (Date.now() < end) {
    const list = running()
    if (!list.length) break
    await Promise.race([Promise.all(list.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, Math.max(0, end - Date.now())))])
  }
  await frame()
}

// Before every shot (and so before axe, which runs after it on the same page): park the mouse on a neutral spot so the
// capture's last click leaves no :hover background, then let running transitions and animations finish (capped at
// 2 s). The contrast-source study (docs/notebook/2026-12-23-contrast-failure-sources.md) found 57 failing nodes on a
// hover background left by the capture's last click and 18 caught mid-transition. Part of capture h2.
export async function settle(page) {
  const pt = await page.evaluate(neutralPoint).catch(() => null)
  await page.mouse.move(pt ? pt.x : 0, pt ? pt.y : 0).catch(() => {})
  await page.evaluate(settleAnimations, 2000).catch(() => {})
}

// Runs in the page. Scroll the window and the document's scrolling element to the top, at once (behavior 'instant'
// overrides a page's `scroll-behavior: smooth`, which would otherwise still be moving at the shot). Part of capture h3.
export function scrollToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  const se = document.scrollingElement
  if (se) se.scrollTo({ top: 0, left: 0, behavior: 'instant' })
}

// Photograph the page: settle it, then a full-page shot (scrolled to the top and settled again, h3), or the viewport
// while an overlay is open. Returns the screens.json fields to add for this state ({} for a full-page shot, so every
// other state's entry is unchanged).
export async function captureState(page, file) {
  await settle(page)
  const ov = await page.evaluate(detectOverlay).catch(() => null)
  if (!ov) {
    await page.evaluate(scrollToTop).catch(() => {})
    await settle(page)  // the scroll can move :hover under the parked mouse or start transitions
  }
  await page.screenshot({ path: file, fullPage: !ov })
  return ov ? { capture: OVERLAY_CAPTURE, overlay: ov.reason } : {}
}
