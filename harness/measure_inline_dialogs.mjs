// Dialogs placed inline, measured from the running app (docs/prereg.md, Amendment 2026-12-23, item 3b).
// Usage: node harness/measure_inline_dialogs.mjs <repo> <out.json> <spec> [--states a,b,...] [--shots <dir>] [--extra <css>] [--detail]
// Reaches each judged state with the spec's own capture STATES (hidden/capture.mjs, else tests.mjs), exactly as
// harness/screenshot.mjs does (same server, context, clock, viewport and native-dialog handling), then runs
// classifyDialogs (harness/inline_dialogs.mjs) on the page. No navigation of its own.
//   --states   only these state ids (the batch driver passes the states the rated capture reached)
//   --shots    also save a full-page screenshot per state with each candidate boxed (green overlay, red inline), for hand checks
//   --extra    extra candidate selectors (validation: hand-written inline panels that carry no dialog role)
//   --detail   keep tag/class/label per candidate; without it only kind/placement/reason/size are written (blind-safe:
//              class names and labels can name a design system)
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { classifyDialogs } from './inline_dialogs.mjs'

const argv = process.argv.slice(2)
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv.splice(i, 2)[1] : null }
const flag = (k) => { const i = argv.indexOf(k); return i >= 0 ? (argv.splice(i, 1), true) : false }
const onlyStates = opt('--states'), shots = opt('--shots'), extra = opt('--extra'), detail = flag('--detail')
const [repo, outFile, spec = 'inventory'] = argv
const root = path.resolve(import.meta.dirname, '..')
const hidden = path.join(root, 'specs', spec, 'hidden')
const captureFile = existsSync(path.join(hidden, 'capture.mjs')) ? 'capture.mjs' : 'tests.mjs'
const { STATES, CAPTURE_VERSION } = await import(path.join(hidden, captureFile))
const want = onlyStates ? new Set(onlyStates.split(',').filter(Boolean)) : null
if (shots) mkdirSync(shots, { recursive: true })

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)) }) })
const port = await freePort()
const srv = spawn(path.join(path.resolve(repo), 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(repo), stdio: 'ignore' })
const base = `http://127.0.0.1:${port}`
const report = { capture: { file: captureFile, version: CAPTURE_VERSION ?? null }, states: {} }
const browser = await chromium.launch()
try {
  for (let i = 0; i < 40; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 250)) } }
  for (const s of STATES) {
    if (want && !want.has(s.id)) continue
    const ctx = await browser.newContext({ timezoneId: 'America/Toronto', locale: 'en-CA', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    page.setDefaultTimeout(8000)
    page.__dialogs = []; page.__dialogMode = 'accept'
    page.on('dialog', async (d) => { page.__dialogs.push(d.message()); await (page.__dialogMode === 'dismiss' ? d.dismiss() : d.type() === 'prompt' && page.__promptText ? d.accept(page.__promptText) : d.accept()).catch(() => {}) })
    let reached = false, found = null, error = null
    try {
      reached = await Promise.race([s.reach(page, base), new Promise((_, rej) => setTimeout(() => rej(new Error('state timed out')), s.timeoutMs ?? 60000))])
      if (reached) {
        found = await page.evaluate(classifyDialogs, { extra })
        if (shots) {
          await page.evaluate((boxes) => {
            for (const b of boxes) {
              const o = document.createElement('div')
              Object.assign(o.style, { position: 'absolute', left: `${b.rect[0]}px`, top: `${b.rect[1]}px`, width: `${b.rect[2]}px`, height: `${b.rect[3]}px`,
                border: `4px dashed ${b.placement === 'inline' ? '#d1242f' : '#1a7f37'}`, zIndex: 2147483647, pointerEvents: 'none', boxSizing: 'border-box' })
              document.body.appendChild(o)
            }
          }, found)
          await page.screenshot({ path: path.join(shots, `${s.id}.png`), fullPage: true })
        }
      }
    } catch (e) {
      error = e.message.split('\n')[0]
    }
    const cands = (found || []).map((c) => detail ? c : { kind: c.kind, placement: c.placement, reason: c.reason, w: c.rect[2], h: c.rect[3] })
    report.states[s.id] = { reached: !!reached, candidates: cands, inline: cands.filter((c) => c.placement === 'inline').length, ...(error ? { error } : {}) }
    await ctx.close()
  }
} finally {
  await browser.close()
  srv.kill('SIGKILL')  // vite preview can take ~2 min to honour SIGTERM, and node waits for it; it has no children of its own
}
mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true })
writeFileSync(outFile, JSON.stringify(report, null, 1) + '\n')
console.log(Object.entries(report.states).map(([k, v]) => `${k}: ${v.reached ? `${v.candidates.length} candidates, ${v.inline} inline` : 'NOT REACHED'}`).join('\n'))
process.exit(0)
