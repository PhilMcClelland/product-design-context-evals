// Worked examples for the overlay capture rule (harness/overlay_capture.mjs). Run: node harness/test_overlay_capture.mjs
// Each case is a literal page 2000 px tall at the harness's 1280x800 viewport, and the literal capture it must get:
// a viewport shot (800 px tall, "capture": "viewport (overlay open)") while an overlay is open, else a full-page shot
// (2000 px tall, no "capture" field). Then the settle cases (SETTLE below) and the scroll cases (SCROLL, capture h3). Fast: no build, no server. Exit 1 on any failure.
import { chromium } from 'playwright'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { captureState } from './overlay_capture.mjs'

// a tall page: a table of invoices, then more rows below the fold, 2000 px in all
const ROWS = Array.from({ length: 40 }, (_, i) => `<tr><td>INV-${String(i + 1).padStart(4, '0')}</td><td>Hollis &amp; Co</td><td>$${120 + i}.00</td></tr>`).join('')
const PAGE = `<main style="height:2000px;box-sizing:border-box;padding:16px"><h1>Invoices</h1><table style="width:100%">${ROWS}</table></main>`
const VIEW = { height: 800, capture: 'viewport (overlay open)' }
const FULL = { height: 2000, capture: undefined }
const CASES = [
  { name: 'no overlay: a plain tall page', html: PAGE, want: FULL },
  { name: 'native <dialog> opened with showModal',
    html: `${PAGE}<dialog id="d" style="width:300px">Send INV-0001?</dialog><script>document.getElementById('d').showModal()</script>`, want: VIEW },
  { name: '<dialog open> without showModal (not modal): no overlay',
    html: `${PAGE}<dialog open style="position:absolute;top:120px;left:600px;margin:0">Note</dialog>`, want: FULL },
  { name: 'aria-modal="true" box fixed in the viewport, no backdrop',
    html: `${PAGE}<div role="dialog" aria-modal="true" style="position:fixed;top:100px;left:400px;width:400px;height:200px;background:#fff">Record payment</div>`, want: VIEW },
  { name: 'aria-modal="true" box positioned absolute (scrolls with the page, so it draws in full): full page',
    html: `${PAGE}<div role="dialog" aria-modal="true" style="position:absolute;top:100px;left:400px;width:400px;height:200px;background:#fff">Record payment</div>`, want: FULL },
  { name: 'aria-modal="true" box positioned absolute inside a transparent fixed layer: viewport',
    html: `${PAGE}<div style="position:fixed;inset:0"><div role="dialog" aria-modal="true" style="position:absolute;top:100px;left:400px;width:400px;height:200px;background:#fff">Record payment</div></div>`, want: VIEW },
  { name: 'closed modal kept in the DOM (aria-modal, visibility hidden): no overlay',
    html: `${PAGE}<div role="dialog" aria-modal="true" style="position:fixed;inset:0;visibility:hidden;background:rgba(0,0,0,.5)">x</div>`, want: FULL },
  { name: 'fixed full-viewport dimmed backdrop holding a box (no role)',
    html: `${PAGE}<div style="position:fixed;inset:0;background:rgba(0,0,0,.5)"><div style="margin:200px auto;width:400px;height:200px;background:#fff">Close as duplicate</div></div>`, want: VIEW },
  { name: 'fixed backdrop that only blurs (backdrop-filter, transparent background)',
    html: `${PAGE}<div style="position:fixed;inset:0;backdrop-filter:blur(4px)"></div>`, want: VIEW },
  { name: 'fixed drawer on the right, 384 px wide, over the table (no backdrop, no role)',
    html: `${PAGE}<section style="position:fixed;top:0;right:0;width:384px;height:100vh;background:#fff;box-shadow:0 0 8px #0003"><h2>New invoice</h2><label>Description <input></label></section>`, want: VIEW },
  { name: 'fixed nav sidebar beside the content (content is offset, nothing under it): no overlay',
    html: `<nav style="position:fixed;top:0;left:0;width:220px;height:100vh;background:#eee"><a href="#">Invoices</a></nav><div style="margin-left:220px">${PAGE}</div>`, want: FULL },
  { name: 'fixed header bar over the top of the page: no overlay',
    html: `<header style="position:fixed;top:0;left:0;right:0;height:56px;background:#222;color:#fff">Studio</header>${PAGE}`, want: FULL },
  { name: 'fixed toast at the bottom: no overlay',
    html: `${PAGE}<div role="status" style="position:fixed;bottom:16px;right:16px;width:240px;height:48px;background:#222;color:#fff">Saved</div>`, want: FULL },
  { name: 'transparent fixed click-catcher over the page (paints nothing): no overlay',
    html: `${PAGE}<div style="position:fixed;inset:0"></div>`, want: FULL },
  { name: 'fixed app shell holding the page (content inside it, scrolled within; the document is 800 px): no overlay',
    html: `<div style="position:fixed;inset:0;overflow:auto;background:#fafafa">${PAGE}</div>`, want: { height: 800, capture: undefined } },
  { name: 'fixed drawer inside a fixed app shell, over the shell\'s table',
    html: `<div style="position:fixed;inset:0;overflow:auto;background:#fafafa">${PAGE}<aside style="position:fixed;top:0;right:0;width:400px;height:100vh;background:#fff">Issue 473</aside></div>`, want: VIEW },
]

// Settling (also capture h2): the shot must show resting colours, not a :hover left by the last click, nor a transition
// caught part-way. Each case prepares the page, then the literal colour of the pixel at (x, y) in the shot is checked.
const BTN = '<button id="b" style="position:absolute;left:40px;top:40px;width:200px;height:60px;border:0">Save</button>'
const SETTLE = [
  { name: 'mouse left on a button with a black :hover background: the shot shows its resting white',
    html: `<style>#b{background:#fff}#b:hover{background:#000}</style>${PAGE}${BTN}`,
    prep: async (page) => { await page.mouse.move(60, 60) }, at: [60, 90], want: [255, 255, 255] },
  { name: 'table row with a :hover grey under the mouse: the shot shows the row unhovered (white)',
    html: `<style>tr:hover td{background:#808080}</style>${PAGE}`,
    prep: async (page) => { await page.mouse.move(400, 100) }, at: [400, 100], want: [255, 255, 255] },
  { name: 'button fading from grey to blue over 1 s when the shot is taken: the shot shows the final blue',
    html: `<style>#b{background:rgb(200,200,200);transition:background-color 1s linear}#b.on{background:rgb(0,0,255)}</style>${PAGE}${BTN}`,
    prep: async (page) => { await page.evaluate(() => { document.body.offsetHeight; document.getElementById('b').classList.add('on') }) }, at: [60, 90], want: [0, 0, 255] },
]

// Scrolling (capture h3): the path may leave the page scrolled. A full-page shot must start from the top, so a fixed
// header sits at the top of the image and nowhere else; an overlay's viewport shot keeps the scroll, overlay in view.
// Each case scrolls the 2000 px page to y=900, captures, then checks literal pixels in the shot (and the scroll after).
const HEADER = '<header style="position:fixed;top:0;left:0;right:0;height:56px;background:rgb(34,34,34);color:#fff">Studio</header>'
const DARK = [34, 34, 34], WHITE = [255, 255, 255]
const SCROLL = [
  { name: 'page scrolled to 900 px with a fixed dark header: full-page shot, header at the top only',
    html: `${HEADER}${PAGE}`, want: FULL,
    pixels: [[[1270, 20], DARK], [[1270, 920], WHITE]] },
  { name: 'same, with scroll-behavior: smooth on the page: still scrolled fully to the top',
    html: `<style>html{scroll-behavior:smooth}</style>${HEADER}${PAGE}`, want: FULL,
    pixels: [[[1270, 20], DARK], [[1270, 920], WHITE]] },
  { name: 'page scrolled to 900 px with a dimmed backdrop and a white box open: viewport shot of the overlay, scroll kept',
    html: `${HEADER}${PAGE}<div style="position:fixed;inset:0;background:rgba(0,0,0,.5)"><div style="margin:200px auto;width:400px;height:200px;background:rgb(255,255,255)">Close as duplicate</div></div>`,
    want: VIEW, scrollY: 900,
    pixels: [[[640, 380], WHITE], [[1270, 700], [128, 128, 128]]] },
]

const pngHeight = (f) => readFileSync(f).readUInt32BE(20)  // IHDR: width at byte 16, height at 20
const dir = mkdtempSync(path.join(os.tmpdir(), 'overlay-cap-'))
const browser = await chromium.launch()
let failed = 0
try {
  for (const [i, c] of CASES.entries()) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    await page.setContent(`<!doctype html><body style="margin:0;font:14px sans-serif">${c.html}</body>`)
    const file = path.join(dir, `${i}.png`)
    const fields = await captureState(page, file)
    const got = { height: pngHeight(file), capture: fields.capture }
    const ok = got.height === c.want.height && got.capture === c.want.capture
    if (!ok) failed++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}${ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(c.want)}`}`)
    await page.close()
  }
  // read a pixel of the shot back through the browser's own PNG decoder
  const pixel = async (file, [x, y]) => {
    const p = await browser.newPage()
    const rgb = await p.evaluate(async ({ src, x, y }) => {
      const img = new Image(); img.src = src; await img.decode()
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const g = c.getContext('2d'); g.drawImage(img, 0, 0)
      return [...g.getImageData(x, y, 1, 1).data.slice(0, 3)]
    }, { src: `data:image/png;base64,${readFileSync(file).toString('base64')}`, x, y })
    await p.close()
    return rgb
  }
  for (const [i, c] of SETTLE.entries()) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    await page.setContent(`<!doctype html><body style="margin:0;font:14px sans-serif">${c.html}</body>`)
    await c.prep(page)
    const file = path.join(dir, `s${i}.png`)
    await captureState(page, file)
    const got = await pixel(file, c.at)
    const ok = got.every((v, k) => Math.abs(v - c.want[k]) <= 2)
    if (!ok) failed++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}${ok ? '' : `: got rgb(${got}), want rgb(${c.want})`}`)
    await page.close()
  }
  for (const [i, c] of SCROLL.entries()) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    await page.setContent(`<!doctype html><body style="margin:0;font:14px sans-serif">${c.html}</body>`)
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }))
    const file = path.join(dir, `r${i}.png`)
    const fields = await captureState(page, file)
    const problems = []
    const got = { height: pngHeight(file), capture: fields.capture }
    if (got.height !== c.want.height || got.capture !== c.want.capture) problems.push(`got ${JSON.stringify(got)}, want ${JSON.stringify(c.want)}`)
    for (const [at, want] of c.pixels) {
      const rgb = await pixel(file, at)
      if (!rgb.every((v, k) => Math.abs(v - want[k]) <= 2)) problems.push(`(${at}) rgb(${rgb}), want rgb(${want})`)
    }
    if (c.scrollY !== undefined) {
      const y = await page.evaluate(() => window.scrollY)
      if (y !== c.scrollY) problems.push(`scrollY ${y}, want ${c.scrollY}`)
    }
    if (problems.length) failed++
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${c.name}${problems.length ? `: ${problems.join('; ')}` : ''}`)
    await page.close()
  }
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
