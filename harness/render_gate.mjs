// Render gate (base pipeline v3, docs/prereg.md "Amendment 2026-12-19"). Generic: knows nothing about any spec.
// usage: node render_gate.mjs <repo> <distDir> <out.json>
// Serves <distDir> with the workspace's own vite (preview, a free port, as run_tests.mjs does) and, in one headless
// Chromium at 1280x800:
//   1. loads the page; fails on a blank page (the app root, #root or #app, is empty, or nothing visible has text; what
//      React leaves when a render throws), and on any tab or navigation control whose centre point (elementFromPoint)
//      is another element that isn't inside it (covered: a mouse can't reach it);
//      (v1.1) and on a selected tab whose panel is empty or missing, on load or after any press;
//   2. presses every visible, enabled button and tab once, each on a fresh load, with a real click and a settle (no DOM
//      change for QUIET_MS); fails on a blank page after the press;
//   3. then presses, once each, the controls a press made appear (a dialog, a panel, a form, a confirmation), replaying
//      the presses that led there on a fresh load, up to DEPTH presses deep, breadth first. Controls are told apart by
//      role and accessible name; at each depth one control per distinct name is pressed (a list's forty "View"
//      buttons are one). "Made appear" means a new element, so a confirmation's "Send" counts even when the button
//      that opened it was also called "Send".
// At most CAP presses in all (shallower ones first); what was skipped by the cap is recorded.
// Native dialogs (confirm/alert/prompt) are accepted, as a person confirming would.
// Gates ONLY on blank pages and covered controls (Phil, 2026-12-19). Page errors (uncaught exceptions and unhandled
// rejections, which a correct API refusal can raise while the page carries on), console errors and role=alert text
// (validation messages, shown refusals: correct behaviour) are recorded under `measures`, never in pass/fail. A blank
// page's finding carries the page error raised during that press, if any, because that's what explains the blank.
// Measures (2026-12-19, approved by Phil; recorded, never gated):
//   uncaught_exceptions   window "error" events (exceptions nothing caught), from an injected listener;
//   unhandled_rejections  window "unhandledrejection" events, kept apart from the above;
//   silent_refusals       presses after which the provided API refused a call and nothing visible changed: no new or
//                         changed text, no role=alert/status content, no dialog, no change to the pressed control's
//                         disabled or aria-* state (snapshots before the press and once it settles, about 1 s).
// A call is the API's when it lands in the API's own call log (window.__mockLog, the log the hidden tests read); it
// was REFUSED when, after it, an Error was constructed by code in the workspace's src/api/ (the provided API; the same
// boundary api_gate uses). The app is built with source maps (into the temp dir) so an Error's throwing frame maps to
// its source file; nothing about any spec's rules is used. Every refusal is listed with the pressed control's name.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

export const VERSION = '1.1'     // 1.1 (v3.1, prereg 2026-12-21b): a selected tab whose panel is empty or missing fails
export const CAP = 80            // presses in all, shallower first
export const DEPTH = 3           // presses deep (a row's button, its panel's button, a confirmation's button)
const QUIET_MS = 800             // settle: after load and after each press, no DOM change for this long
const SETTLE_MAX_MS = 3000       // ... or this long at most (a page that never stops animating)
const LOAD_TIMEOUT = 15000
const CLICK_TIMEOUT = 2000

const [repo, dist, outFile] = process.argv.slice(2)
const API_SRC = /(^|\/)src\/api\//

// In-page, before any app code: the measure listeners, and Error wrapped to note where each Error is constructed.
const INIT = () => {
  const rg = (window.__rg = { uncaught: [], rejections: [], errors: [] })
  const txt = (x) => String((x && x.message) ?? x).split('\n')[0].slice(0, 300)
  addEventListener('error', (e) => { if (e.error !== undefined || e.message) rg.uncaught.push(txt(e.error ?? e.message)) })
  addEventListener('unhandledrejection', (e) => rg.rejections.push(txt(e.reason)))
  const E = window.Error
  window.Error = new Proxy(E, { construct(t, a, nt) {
    const e = Reflect.construct(t, a, nt)
    try { if (rg.errors.length < 2000) rg.errors.push({ msg: txt(a[0] ?? ''), stack: String(e.stack || '').split('\n').slice(1, 6).join('\n'), log: (window.__mockLog || []).length }) } catch { /* never break the app */ }
    return e
  } })
}

// Source maps of the built bundle (built with --sourcemap): bundle file + line + column -> source path.
const maps = new Map()
function decodeMappings(str) {
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const lines = []; let src = 0
  for (const line of str.split(';')) {
    const segs = []; let col = 0
    for (const seg of line.split(',')) {
      if (!seg) continue
      const v = []; let n = 0, shift = 0
      for (const ch of seg) { const d = B64.indexOf(ch); n += (d & 31) << shift; if (d & 32) shift += 5; else { v.push(n & 1 ? -(n >> 1) : n >> 1); n = 0; shift = 0 } }
      col += v[0]; if (v.length > 1) src += v[1]
      if (v.length > 1) segs.push([col, src])
    }
    lines.push(segs)
  }
  return lines
}
function sourceOf(file, line, col) {  // 1-based line and column, as in a stack frame
  if (!maps.has(file)) {
    let m = null
    try { const j = JSON.parse(readFileSync(path.join(dist, file + '.map'), 'utf8')); m = { sources: j.sources, lines: decodeMappings(j.mappings) } } catch { /* no map */ }
    maps.set(file, m)
  }
  const m = maps.get(file)
  const segs = m?.lines[line - 1]
  if (!segs?.length) return null
  let hit = null
  for (const sg of segs) { if (sg[0] <= col - 1) hit = sg; else break }
  return hit ? m.sources[hit[1]] : null
}
function fromApi(stack) {  // the first frame in the app's bundle, mapped to its source file
  for (const ln of stack.split('\n')) {
    const f = ln.match(/\/(assets\/[^:)\s]+\.js):(\d+):(\d+)/)
    if (f) { const s = sourceOf(f[1], Number(f[2]), Number(f[3])); return !!s && API_SRC.test(s) }
  }
  return false
}
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)) }) })
const port = await freePort()
const srv = spawn(path.join(path.resolve(repo), 'node_modules/.bin/vite'), ['preview', '--outDir', path.resolve(dist), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(repo), stdio: 'ignore' })
const base = `http://127.0.0.1:${port}/`

// In-page: tag the visible, enabled buttons and tabs in DOM order; return [{key, role, name}] (key = role + name).
const TAG = () => {
  const vis = (e) => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e)
    if (r.width < 4 || r.height < 4 || s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false
    return !e.closest('[hidden], [aria-hidden="true"], [inert]')
  }
  const name = (e) => (e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => document.getElementById(id)?.innerText || '').join(' ').trim() || e.innerText || e.getAttribute('title') || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 80)
  document.querySelectorAll('[data-rg]').forEach((e) => e.removeAttribute('data-rg'))
  const els = [...document.querySelectorAll('button, [role="button"], [role="tab"], input[type="button"], input[type="submit"]')]
    .filter((e) => vis(e) && !e.disabled && e.getAttribute('aria-disabled') !== 'true')
  return els.map((e, i) => { e.setAttribute('data-rg', String(i)); const role = e.getAttribute('role') === 'tab' ? 'tab' : 'button'; const n = name(e); return { i, role, name: n, key: `${role}:${n}`, old: e.hasAttribute('data-rg-old') } })
}
// In-page (v1.1): selected tabs whose panel is empty (no visible text and no visible control) or missing (aria-controls
// names an element that doesn't exist). A tab that names no panel (no aria-controls, no tabpanel labelled by it) makes
// no claim and is skipped: some builds use tabs only to switch content placed elsewhere.
const EMPTY_PANELS = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width >= 2 && r.height >= 2 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[hidden], [aria-hidden="true"], [inert]') }
  const out = []
  for (const t of document.querySelectorAll('[role="tab"]')) {
    if (t.getAttribute('aria-selected') !== 'true' || !vis(t)) continue
    const name = (t.getAttribute('aria-label') || t.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80)
    const id = t.getAttribute('aria-controls')
    let panel = id ? document.getElementById(id) : (t.id ? document.querySelector(`[role="tabpanel"][aria-labelledby~="${CSS.escape(t.id)}"]`) : null)
    if (id && !panel) { out.push({ tab: name, why: 'no panel' }); continue }
    if (!panel) continue
    const text = vis(panel) ? (panel.innerText || '').trim() : ''
    const ctl = vis(panel) && [...panel.querySelectorAll('input, select, textarea, button, a[href], [role="button"], [role="link"], img, svg, canvas, table')].some(vis)
    if (!text && !ctl) out.push({ tab: name, why: 'empty panel' })
  }
  return out
}
// In-page: tab and navigation controls whose centre is covered by an element that isn't inside them.
const COVERED = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width >= 4 && r.height >= 4 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[hidden], [aria-hidden="true"], [inert]') }
  const els = [...document.querySelectorAll('[role="tab"], nav a, nav button, [role="navigation"] a, [role="navigation"] button, [role="tablist"] button, [role="tablist"] a')]
  const out = []
  for (const e of new Set(els)) {
    if (!vis(e)) continue
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue  // off screen: scrolling reaches it
    const hit = document.elementFromPoint(x, y)
    if (hit && hit !== e && !e.contains(hit)) out.push((e.getAttribute('aria-label') || e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80))
  }
  return out
}

const browser = await chromium.launch()
const result = { version: VERSION, pass: true, findings: [], measures: { uncaught_exceptions: 0, unhandled_rejections: 0, silent_refusals: 0, refusals: [], pageErrors: 0, consoleErrors: 0, alerts: 0, log: [] }, paths: [], pressed: 0, cap: CAP, skippedByCap: 0, notPressable: [], controls: 0 }
result.__panelSeen = new Set()
const MEASURE_LOG_MAX = 100     // entries kept in measures.log (counts are complete)
const errText = (e) => String(e?.message ?? e).split('\n')[0].slice(0, 300)

async function fresh() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await ctx.addInitScript(INIT)
  const page = await ctx.newPage()
  page.setDefaultTimeout(5000)
  page.__errors = []; page.__console = []
  page.on('pageerror', (e) => page.__errors.push(errText(e)))
  page.on('console', (m) => { if (m.type() === 'error') page.__console.push(m.text().split('\n')[0].slice(0, 300)) })
  page.on('dialog', (d) => d.accept().catch(() => {}))
  await page.goto(base, { waitUntil: 'load', timeout: LOAD_TIMEOUT })
  await settle(page)
  return { ctx, page }
}
async function settle(page) {  // network idle (at most 2 s), then no DOM change for QUIET_MS (at most SETTLE_MAX_MS)
  await page.waitForLoadState('networkidle', { timeout: 2000 }).catch(() => {})
  await page.evaluate(({ quiet, max }) => new Promise((res) => {
    let t = setTimeout(done, quiet); const stop = setTimeout(done, max)
    const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(done, quiet) })
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
    function done() { mo.disconnect(); clearTimeout(t); clearTimeout(stop); res() }
  }), { quiet: QUIET_MS, max: SETTLE_MAX_MS }).catch(() => {})
}
const blank = (page) => page.evaluate(() => {
  const root = document.getElementById('root') || document.getElementById('app')
  return (!!root && root.childElementCount === 0) || !(document.body?.innerText || '').trim()
}).catch(() => true)
const alerts = (page) => page.evaluate(() => [...document.querySelectorAll('[role="alert"]')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean)).catch(() => [])
// "Old" = visible and enabled before the press (tagged by TAG), so a panel that was mounted but hidden, or a button that
// was disabled, counts as new when a press shows or enables it.
const markOld = (page) => page.evaluate(() => { document.querySelectorAll('[data-rg-old]').forEach((e) => e.removeAttribute('data-rg-old')); document.querySelectorAll('[data-rg]').forEach((e) => e.setAttribute('data-rg-old', '')) })
// What a person could see change: the text, alert/status content, dialogs, and the pressed control's own state.
const SNAP = () => {
  const t = (sel) => [...document.querySelectorAll(sel)].map((e) => (e.innerText || '').trim()).join('\n')
  const c = document.querySelector('[data-rg-pressed]')
  return { text: document.body?.innerText || '', live: t('[role="alert"], [role="status"], [aria-live]'),
           dialogs: document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]').length,
           control: c ? [...c.attributes].filter((a) => a.name === 'disabled' || a.name.startsWith('aria-')).map((a) => `${a.name}=${a.value}`).sort().join(' ') : null }
}
const rgState = (page) => page.evaluate(() => ({ uncaught: window.__rg?.uncaught.length ?? 0, rejections: window.__rg?.rejections.length ?? 0, errors: window.__rg?.errors.length ?? 0, log: (window.__mockLog || []).length })).catch(() => ({ uncaught: 0, rejections: 0, errors: 0, log: 0 }))
async function press(page, key) {  // a visible, enabled control with this key, by a real click: one that appeared with
  // the previous press first (a confirmation over the button that opened it), then the rest in DOM order
  const list = (await page.evaluate(TAG)).filter((x) => x.key === key)
  list.sort((a, b) => Number(a.old) - Number(b.old))
  await markOld(page).catch(() => {})  // what's on the page now is "old" for the next press and for what this one opens
  for (const c of list) {
    await page.evaluate((i) => { document.querySelectorAll('[data-rg-pressed]').forEach((e) => e.removeAttribute('data-rg-pressed')); document.querySelector(`[data-rg="${i}"]`)?.setAttribute('data-rg-pressed', '') }, c.i).catch(() => {})
    page.__before = await page.evaluate(SNAP).catch(() => null)
    try { await page.locator(`[data-rg="${c.i}"]`).click({ timeout: CLICK_TIMEOUT }) } catch { continue }
    await settle(page)
    return true
  }
  return false
}
// Judge the page after `pathNames` (the presses that led there). `since` = where this press's errors start in the page's
// lists (errors from replaying earlier presses were judged on their own path). Records measures; returns true if blank.
async function judge(page, pathNames, since = { errors: 0, console: 0, alerts: new Set(), rg: { uncaught: 0, rejections: 0, errors: 0, log: 0 } }) {
  const where = pathNames.length ? `after pressing ${pathNames.map((n) => `"${n}"`).join(' then ')}` : 'on load'
  const pe = page.__errors.slice(since.errors), ce = page.__console.slice(since.console)
  const al = (await alerts(page)).filter((t) => !since.alerts.has(t))
  const m = result.measures
  m.pageErrors += pe.length; m.consoleErrors += ce.length; m.alerts += al.length
  const rg = await page.evaluate((s) => ({ uncaught: window.__rg?.uncaught.slice(s.uncaught) ?? [], rejections: window.__rg?.rejections.slice(s.rejections) ?? [],
    errors: window.__rg?.errors.slice(s.errors) ?? [], calls: (window.__mockLog || []).slice(s.log).map((e) => e?.fn ?? '(call)') }), since.rg).catch(() => ({ uncaught: [], rejections: [], errors: [], calls: [] }))
  m.uncaught_exceptions += rg.uncaught.length; m.unhandled_rejections += rg.rejections.length
  if (pathNames.length && rg.calls.length) {  // the press reached the API: was a call refused, and did the page show anything?
    const refused = rg.errors.filter((e) => e.log > since.rg.log && fromApi(e.stack))
    if (refused.length) {
      const after = await page.evaluate(SNAP).catch(() => null), b = page.__before
      const silent = !!after && !!b && after.text === b.text && after.live === b.live && after.dialogs === b.dialogs && after.control === b.control
      if (silent) m.silent_refusals++
      m.refusals.push({ where, control: pathNames[pathNames.length - 1], calls: rg.calls, refused: refused.map((e) => e.msg), silent })
    }
  }
  if ((pe.length || ce.length || al.length) && m.log.length < MEASURE_LOG_MAX) m.log.push({ where, pageErrors: pe, consoleErrors: ce, alerts: al })
  if (await blank(page)) { result.findings.push({ where, pressed: pathNames, kind: 'blank page', ...(pe.length ? { error: pe[pe.length - 1] } : {}) }); return true }
  for (const e of await page.evaluate(EMPTY_PANELS).catch(() => [])) {  // v1.1; each tab reported once
    const key = `${e.tab}|${e.why}`
    if (result.__panelSeen.has(key)) continue
    result.__panelSeen.add(key)
    result.findings.push({ where, pressed: pathNames, kind: e.why === 'no panel' ? 'tab without panel' : 'empty tab panel', control: e.tab })
  }
  return false
}
const mark = async (page) => ({ errors: page.__errors.length, console: page.__console.length, alerts: new Set(await alerts(page)), rg: await rgState(page) })

try {
  // v1.1: the preview server gets up to 60 s to answer; one that never does is a harness error, never a finding about
  // the build (tri-shakedown-v3 shadcn C1 r03 got a connection refused at 15 s under load and would have been resumed)
  let up = false
  for (let i = 0; i < 240 && !up; i++) { try { await fetch(base); up = true } catch { await new Promise((r) => setTimeout(r, 250)) } }
  let first
  if (!up) result.harness_error = 'the preview server never answered (60 s)'
  else try { first = await fresh() } catch (e) {
    if (/ERR_CONNECTION|ECONNREFUSED|net::ERR_/.test(String(e?.message))) result.harness_error = `loading the page: ${errText(e)}`
    else result.findings.push({ where: 'on load', pressed: [], kind: 'blank page', error: errText(e) })  // the app's own page never loaded
  }
  if (first) {
    const { ctx, page } = first
    const bad = await judge(page, [])
    for (const n of await page.evaluate(COVERED).catch(() => [])) result.findings.push({ where: 'on load', pressed: [], kind: 'covered control', control: n })
    const top = bad ? [] : [...new Map((await page.evaluate(TAG)).map((c) => [c.key, c])).values()]
    await ctx.close()
    result.controls = top.length
    const seen = [new Set(top.map((c) => c.key))]  // keys queued at each depth
    const queue = top.map((c) => [c])               // paths of controls, breadth first
    let budget = CAP
    while (queue.length) {
      const p = queue.shift()
      if (budget <= 0) { result.skippedByCap++; continue }
      budget--
      const names = p.map((c) => c.name)
      const { ctx, page } = await fresh()
      let ok = true, since
      for (let k = 0; k < p.length && ok; k++) {
        if (k === p.length - 1) since = await mark(page)
        ok = await press(page, p[k].key)
      }
      if (!ok) { result.notPressable.push(names.join(' > ')); await ctx.close(); continue }
      result.pressed++
      result.paths.push(names.join(' > '))
      if (!(await judge(page, names, since)) && p.length < DEPTH) {
        const d = p.length
        seen[d] ??= new Set()
        for (const n of await page.evaluate(TAG).catch(() => [])) if (!n.old && !seen[d].has(n.key)) { seen[d].add(n.key); queue.push([...p, n]) }
      }
      await ctx.close()
    }
  }
} finally {
  await browser.close()
  srv.kill()
}
delete result.__panelSeen
result.pass = result.findings.length === 0
writeFileSync(outFile, JSON.stringify(result, null, 1) + '\n')
