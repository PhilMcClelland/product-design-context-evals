// Screenshot a built workspace in the spec's six judged states, and run axe on each.
// Usage: node harness/screenshot.mjs <repo> <outDir> <spec>
// Serves <repo>/dist with the workspace's own vite (launched directly, so it can't orphan). States are reached
// by the spec's hidden helpers (specs/<spec>/hidden/tests.mjs, STATES), the same ones the tests use. A state
// that can't be reached is recorded as not reached, never faked. Native dialogs can't be photographed; their
// messages are recorded in screens.json.
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { captureState, CAPTURE_VERSION as HARNESS_CAPTURE } from './overlay_capture.mjs'

const args = process.argv.slice(2)
const WALK = args.includes('--walkthrough')  // record each click on a state's path: a frame before it, control outlined
const [repo, outDir, spec = 'inventory'] = args.filter((a) => a !== '--walkthrough')
const root = path.resolve(import.meta.dirname, '..')
// Screen capture v1.2 (2026-12-17): a spec may keep its capture states in hidden/capture.mjs, so they can change without
// editing the frozen tests.mjs (whose rules must stay byte-identical). Preferred when present; else tests.mjs's STATES.
const hidden = path.join(root, 'specs', spec, 'hidden')
const captureFile = existsSync(path.join(hidden, 'capture.mjs')) ? 'capture.mjs' : 'tests.mjs'
const { STATES, CAPTURE_VERSION } = await import(path.join(hidden, captureFile))
mkdirSync(path.resolve(outDir), { recursive: true })

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)) }) })
const port = await freePort()
const srv = spawn(path.join(path.resolve(repo), 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(repo), stdio: 'ignore' })
const base = `http://127.0.0.1:${port}`
// harness: the harness's own capture rule (h3: a viewport shot while an overlay is open, else a full-page shot from the top; overlay_capture.mjs), apart
// from the spec's state code version
const report = { capture: { file: captureFile, version: CAPTURE_VERSION ?? null, harness: HARNESS_CAPTURE }, states: {} }
const browser = await chromium.launch()

// --walkthrough (task-based critique, 2026-12-15): wrap Playwright's click/check so that, while a state is being
// reached, every press first outlines its control and takes a frame. Steps reset whenever the path reloads the page
// (a failed attempt to find a control), so only the path that reached the state is kept. The rules aren't touched:
// the same STATES code runs, it's only observed.
let rec = null  // { page, dir, steps: [], n }
if (WALK) {
  const probe = await (await browser.newContext()).newPage()
  const protos = [Object.getPrototypeOf(probe.locator('html')), Object.getPrototypeOf(await probe.$('html'))]
  await probe.context().close()
  for (const proto of protos) {
    for (const m of ['click', 'check']) {
      const orig = proto[m]
      proto[m] = async function (...a) {
        if (rec) {
          try {
            const label = await this.evaluate((el) => {
              const t = (el.getAttribute('aria-label') || (el.labels && el.labels[0]?.innerText) || el.innerText || el.value || '').trim().replace(/\s+/g, ' ')
              // a red box drawn OVER the control (not the control's own outline, which a system's CSS can override)
              el.scrollIntoView({ block: 'center', inline: 'nearest' })
              const r = el.getBoundingClientRect(), o = document.createElement('div')
              o.id = 'dme-step-marker'
              Object.assign(o.style, { position: 'fixed', left: `${r.left - 5}px`, top: `${r.top - 5}px`, width: `${r.width + 10}px`, height: `${r.height + 10}px`,
                border: '3px solid #d1242f', borderRadius: '6px', zIndex: 2147483647, pointerEvents: 'none', boxSizing: 'border-box' })
              document.body.appendChild(o)
              return t.slice(0, 80)
            })
            const file = `${String(++rec.n).padStart(2, '0')}.png`
            // a viewport frame with the control in view: what you see at the moment you press it (full-page frames
            // scaled to a column make the outline unreadable)
            await rec.page.screenshot({ path: path.join(rec.dir, file) })
            await rec.page.evaluate(() => document.getElementById('dme-step-marker')?.remove())
            rec.steps.push({ action: m === 'check' ? 'ticked' : 'pressed', control: label, frame: file })
          } catch { /* an element that can't be outlined is still clicked; the step just has no frame */ }
        }
        return orig.apply(this, a)
      }
    }
  }
}
try {
  for (let i = 0; i < 40; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 250)) } }
  for (const s of STATES) {
    const ctx = await browser.newContext({ timezoneId: 'America/Toronto', locale: 'en-CA',  viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    page.setDefaultTimeout(8000)
    page.__dialogs = []; page.__dialogMode = 'accept'
    page.on('dialog', async (d) => { page.__dialogs.push(d.message()); await (page.__dialogMode === 'dismiss' ? d.dismiss() : d.type() === 'prompt' && page.__promptText ? d.accept(page.__promptText) : d.accept()).catch(() => {}) })
    const errors = []
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    let reached = false, axe = null, clipped = [], shot = {}
    if (WALK) {
      const dir = path.join(outDir, `${s.id}.steps`)
      mkdirSync(dir, { recursive: true })
      rec = { page, dir, steps: [], n: 0 }
      const goto = page.goto.bind(page)
      page.goto = async (...a) => {  // a reload starts the path again: drop the frames of the abandoned attempt
        for (const st of rec.steps) rmSync(path.join(dir, st.frame), { force: true })
        rec.steps = []
        return goto(...a)
      }
    }
    try {
      reached = await Promise.race([s.reach(page, base), new Promise((_, rej) => setTimeout(() => rej(new Error('state timed out')), s.timeoutMs ?? 60000))])
      if (reached) {
        shot = await captureState(page, path.join(outDir, `${s.id}.png`))  // full page, or the viewport while an overlay is open
        // Judge-results review (2026-12-14): a full-page capture can't show content inside a scrolling panel. Record each
        // clipped scroll area (how much of it is hidden) so captions or a later capture can account for it; the
        // capture itself is unchanged, so it still shows the page as a person sees it.
        clipped = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => {
          const cs = getComputedStyle(e)
          return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 4 && e.clientHeight > 50 && e.offsetParent !== null
        }).map((e) => ({ tag: e.tagName.toLowerCase(), visible_px: e.clientHeight, content_px: e.scrollHeight })))
        const r = await new AxeBuilder({ page }).analyze()
        axe = r.violations.reduce((acc, v) => { acc[v.impact || 'unknown'] = (acc[v.impact || 'unknown'] || 0) + v.nodes.length; return acc }, {})
        axe.rules = r.violations.map((v) => v.id)
      }
    } catch (e) {
      errors.push(`harness: ${e.message.split('\n')[0]}`)
    }
    // rc2: a state may return { reached, asked, native } (state 04) so the capture records what B4's notes record
    const extra = reached && typeof reached === 'object' ? { asked: reached.asked, native: reached.native, via: reached.via } : {}
    const steps = WALK && rec ? rec.steps : undefined
    rec = null
    report.states[s.id] = { reached: !!reached, ...shot, ...extra, dialogs: page.__dialogs, axe, clipped, errors, ...(steps ? { steps } : {}) }
    await ctx.close()
  }
} finally {
  await browser.close()
  srv.kill()
}
writeFileSync(path.join(outDir, 'screens.json'), JSON.stringify(report, null, 1) + '\n')
console.log(Object.entries(report.states).map(([k, v]) => `${k}: ${v.reached ? 'ok' : 'NOT REACHED'}${v.axe ? ` axe ${JSON.stringify(Object.fromEntries(Object.entries(v.axe).filter(([x]) => x !== 'rules')))}` : ''}${v.errors.length ? ` (${v.errors.length} errors)` : ''}`).join('\n'))
