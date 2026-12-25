// Capture judged states by a recorded click path, for states the shared helpers can't reach yet.
// Usage: node harness/pathcap.mjs <repo> <outDir> <plan.json> [spec]   (spec: invoicing, the default, or triage)
// plan.json: { "<state id>": { "query": "?user=…", "path": "<the by-eye path, as recorded>", "steps": [ … ] } }
// Triage plans name the person instead: "role": "engineer" | "lead" | "support" (the tests' own open(page, base, role)),
// and each state's definition is checked from its id (TRIAGE_EXPECT below), not from the plan.
// Each state starts from a fresh load (the tests' own open(): the same clock, time zone and viewport as screenshot.mjs)
// and follows its steps with real clicks. The state is photographed only if every step succeeded; it is marked
// "captured_by": "by-eye path" with the path in screens.json (merged into an existing one), so it is disclosed.
// Steps: {click: name, role?, within?}  {select: label, option}  {fill: label, value}  {line: k}  {wait: ms}
// The state's inputs are the tests' own: the composer's client and lines, $600 on the part-paid invoice (invoicing);
// the triage target, duplicate, won't-do and reopen issues and reasons are in the recorded steps, as the by-eye check typed them.
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { captureState, CAPTURE_VERSION as HARNESS_CAPTURE } from './overlay_capture.mjs'

const [repo, outDir, planFile, spec = 'invoicing'] = process.argv.slice(2)
const root = path.resolve(import.meta.dirname, '..')
const { _internal } = await import(path.join(root, 'specs', spec, 'hidden', 'tests.mjs'))
const { open } = _internal
const COMPOSE_CLIENT = _internal.COMPOSE_CLIENT ?? ''
// Triage: what each state is, read from the page and the API's call log after the path (specs/triage/hidden/tests.mjs
// STATES): the four saved for 03; nothing closed or reopened for the "before confirming" states; the issue shown for 06 and 09.
const TRIAGE_EXPECT = {
  '03-triage-after': (log) => log.some((e) => e.fn === 'updateIssue' && e.args?.issueNumber === 473),
  '04-duplicate-before': (log) => !log.some((e) => e.fn === 'closeIssue'),
  '06-issue-detail': (log, txt) => txt.includes("Members aren't charged on their renewal date"),
  '07-wont-do-before': (log) => !log.some((e) => e.fn === 'closeIssue'),
  '09-support-search': (log, txt) => txt.includes("Mindbody import drops clients' remaining class credits"),
  '10-support-reopen': (log) => !log.some((e) => e.fn === 'reopenIssue'),
}
// the composer's test-chosen lines, as in tests.mjs (COMPOSE_LINES)
const LINES = [{ description: 'Brand guidelines: typography pages', quantity: '3', rate: '400' }, { description: 'Icon set, twelve icons', quantity: '12', rate: '45' }]
const plan = JSON.parse(readFileSync(planFile, 'utf8'))
mkdirSync(outDir, { recursive: true })
const sjPath = path.join(outDir, 'screens.json')
const report = existsSync(sjPath) ? JSON.parse(readFileSync(sjPath, 'utf8')) : { capture: { file: 'pathcap.mjs' }, states: {} }
// path captures follow the same overlay rule as screenshot.mjs (h3); recorded alongside, so a merged screens.json says so
report.capture.pathcap = HARNESS_CAPTURE

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)) }) })
const port = await freePort()
const srv = spawn(path.join(path.resolve(repo), 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], { cwd: path.resolve(repo), stdio: 'ignore' })
const base = `http://127.0.0.1:${port}`
const browser = await chromium.launch()
const sub = (v) => String(v).replace('{client}', COMPOSE_CLIENT)
const rx = (s) => new RegExp(s, 'i')

async function visibleFirst(locs) { for (const l of await locs.all()) if (await l.isVisible().catch(() => false)) return l; return null }
// the smallest visible element naming `within` that holds a form field (a row or card of fields)
async function rowScope(page, within) {
  if (within === 'dialog') {  // the last open dialog, as control() reads `within: "dialog"` (a confirm on top of a panel)
    const d = page.locator('dialog[open], [role="dialog"], [role="alertdialog"]')
    for (let i = (await d.count()) - 1; i >= 0; i--) if (await d.nth(i).isVisible().catch(() => false)) return d.nth(i)
    return null
  }
  const sel = await page.evaluate((within) => {
    document.querySelectorAll('[data-pc-fields]').forEach((e) => e.removeAttribute('data-pc-fields'))
    const c = [...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length && (e.innerText || '').includes(within) && e.querySelector('select, input, textarea, [role="combobox"]'))
    const s = c.find((e) => !c.some((o) => o !== e && e.contains(o))); if (!s) return null
    s.setAttribute('data-pc-fields', '1'); return '[data-pc-fields="1"]'
  }, within)
  return sel ? page.locator(sel) : null
}
async function control(page, name, role, within, last = false) {
  let scope = page.locator('body')
  if (within === 'dialog') {  // the last open dialog (a confirm on top of a panel)
    const d = page.locator('dialog[open], [role="dialog"], [role="alertdialog"]')
    const n = await d.count(); let pick = null
    for (let i = n - 1; i >= 0; i--) if (await d.nth(i).isVisible().catch(() => false)) { pick = d.nth(i); break }
    if (!pick) return null
    scope = pick
  } else if (within) {  // the smallest visible row-like element naming `within` and holding a control named `name`
    const sel = await page.evaluate(({ within, name }) => {
      const R = new RegExp(name, 'i')
      document.querySelectorAll('[data-pc-row]').forEach((e) => e.removeAttribute('data-pc-row'))
      const c = [...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length && (e.innerText || '').includes(within) && [...e.querySelectorAll('button, a, [role="button"], [role="tab"]')].some((b) => R.test((b.innerText || b.getAttribute('aria-label') || '').trim())))
      const s = c.find((e) => !c.some((o) => o !== e && e.contains(o))); if (!s) return null
      s.setAttribute('data-pc-row', '1'); return '[data-pc-row="1"]'
    }, { within: sub(within), name })
    if (!sel) return null
    scope = page.locator(sel)
  }
  for (const r of role ? [role] : ['tab', 'button', 'link', 'menuitem', 'option', 'radio']) {
    if (last) { const vis = []; for (const l of await scope.getByRole(r, { name: rx(name) }).all()) if (await l.isVisible().catch(() => false)) vis.push(l); if (vis.length) return vis.at(-1); continue }
    const l = await visibleFirst(scope.getByRole(r, { name: rx(name) })); if (l) return l
  }
  return null
}
async function step(page, s) {
  if (s.wait) { await page.waitForTimeout(s.wait); return true }
  if (s.click) {
    const c = await control(page, sub(s.click), s.role, s.within, s.last); if (!c) throw new Error(`no control "${s.click}"`)
    await c.click({ timeout: 4000 }); await page.waitForTimeout(500); return true
  }
  if (s.fill) {  // an editable field by label, by name (searchbox, textbox) or by placeholder: a labelled region isn't one
    const S = s.within ? await rowScope(page, sub(s.within)) : page; if (!S) throw new Error(`no row "${s.within}"`)
    let f = null
    for (const loc of [S.getByLabel(rx(s.fill)), S.getByRole('searchbox', { name: rx(s.fill) }), S.getByRole('textbox', { name: rx(s.fill) }), S.getByPlaceholder(rx(s.fill))]) {
      for (const l of await loc.all()) if (await l.isVisible().catch(() => false) && await l.isEditable().catch(() => false)) { f = l; break }
      if (f) break
    }
    if (!f) throw new Error(`no field "${s.fill}"`)
    await f.fill(sub(s.value)); await page.waitForTimeout(200); return true
  }
  if (s.select) {
    const opt = sub(s.option)
    const S = s.within ? await rowScope(page, sub(s.within)) : page; if (!S) throw new Error(`no row "${s.within}"`)
    const pick = async () => { const o = page.getByRole('option', { name: rx(opt) }).first(); if (await o.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) { await o.click(); await page.waitForTimeout(400); return true } await page.keyboard.press('Escape').catch(() => {}); return false }
    // 1. a combobox (custom select) named for the field
    for (const f of await S.getByRole('combobox', { name: rx(s.select) }).all()) {
      if (!(await f.isVisible().catch(() => false))) continue
      if (await f.evaluate((e) => e.tagName === 'SELECT')) { const v = await f.evaluate((e, o) => [...e.options].find((x) => x.textContent.includes(o))?.value, opt); if (v != null) { await f.selectOption(v); await page.waitForTimeout(400); return true } continue }
      if (!(await f.click({ timeout: 2000 }).then(() => true, () => false))) continue
      if (await f.evaluate((e) => e.tagName === 'INPUT')) await f.fill(opt).catch(() => {})
      if (await pick()) return true
    }
    // 2. a native select or a text input labelled for it
    for (const f of await S.getByLabel(rx(s.select)).all()) {
      if (!(await f.isVisible().catch(() => false))) continue
      if (await f.evaluate((e) => e.tagName === 'SELECT')) { const v = await f.evaluate((e, o) => [...e.options].find((x) => x.textContent.includes(o))?.value, opt); if (v != null && await f.selectOption(v, { timeout: 2000 }).then(() => true, () => false)) { await page.waitForTimeout(400); return true } continue }
      if (!(await f.click({ timeout: 2000 }).then(() => true, () => false))) continue
      if (await f.evaluate((e) => e.tagName === 'INPUT')) await f.fill(opt).catch(() => {})
      if (await pick()) return true
    }
    // 3. a picker button ("Choose a client")
    for (const name of [s.select, 'choose|select']) {
      const b = await control(page, name, 'button')
      if (b && await b.click({ timeout: 2000 }).then(() => true, () => false) && await pick()) return true
    }
    // 4. any visible native select (or combobox) that offers the option, the last one opened first (a dialog's own)
    const sels = S.locator('select, [role="combobox"]'); const n = await sels.count()
    for (let k = n - 1; k >= 0; k--) {
      const f = sels.nth(k); if (!(await f.isVisible().catch(() => false))) continue
      if (await f.evaluate((e) => e.tagName === 'SELECT')) { const v = await f.evaluate((e, o) => [...e.options].find((x) => x.textContent.includes(o))?.value, opt); if (v != null && await f.selectOption(v, { timeout: 2000 }).then(() => true, () => false)) { await page.waitForTimeout(400); return true } continue }
      if (await f.click({ timeout: 2000 }).then(() => true, () => false) && await pick()) return true
    }
    throw new Error(`could not choose "${opt}" in "${s.select}"`)
  }
  if (s.line !== undefined) {  // the composer's k-th line: description, quantity, rate (by label, k-th visible match)
    const L = LINES[s.line], k = s.nth ?? s.line
    for (const [lab, v] of [[s.desc ?? 'desc|item|work|service', L.description], [s.qty ?? 'qty|quantity|hours|units', L.quantity], [s.rate ?? 'rate|price|unit|amount', L.rate]]) {
      const all = []
      for (const loc of [page.getByLabel(rx(lab)), page.getByPlaceholder(rx(lab))]) { for (const f of await loc.all()) if (await f.isVisible().catch(() => false) && await f.isEditable().catch(() => false)) all.push(f); if (all.length > k) break }
      if (!all[k]) throw new Error(`no line ${k} field "${lab}"`)
      await all[k].fill(v)
    }
    await page.waitForTimeout(300); return true
  }
  throw new Error(`unknown step ${JSON.stringify(s)}`)
}
async function quiet(page) {
  const end = Date.now() + 4000; let last = null, since = Date.now()
  while (Date.now() < end) { const t = await page.evaluate(() => document.body.innerText).catch(() => null); if (t !== last) { last = t; since = Date.now() } else if (Date.now() - since >= 1000) return; await page.waitForTimeout(250) }
}
try {
  for (let i = 0; i < 40; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 250)) } }
  for (const [id, st] of Object.entries(plan)) {
    const ctx = await browser.newContext({ timezoneId: 'America/Toronto', locale: 'en-CA', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    const page = await ctx.newPage(); page.setDefaultTimeout(8000)
    const dialogs = [], errors = []
    page.on('dialog', async (d) => { dialogs.push(d.message()); await (st.dismissNative ? d.dismiss() : d.accept()).catch(() => {}) })
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    let reached = false, axe = null, clipped = [], failed = null, shot = {}
    try {
      await open(page, base, spec === 'triage' ? st.role : (st.query ?? ''))
      for (const [n, s] of st.steps.entries()) { try { await step(page, s) } catch (e) { failed = `step ${n + 1}: ${e.message.split('\n')[0]}`; break } }
      if (failed && process.env.PATHCAP_DEBUG) await page.screenshot({ path: path.join(outDir, `${id}.fail.png`), fullPage: true }).catch(() => {})
      if (!failed && spec === 'triage' && TRIAGE_EXPECT[id]) {
        await quiet(page)
        const log = await page.evaluate(() => window.__mockLog || []).catch(() => [])
        const txt = await page.evaluate(() => document.body.innerText).catch(() => '')
        if (!TRIAGE_EXPECT[id](log, txt)) failed = `the state's definition (${id}) doesn't hold after the path`
      }
      if (!failed && st.expect) {  // the state's own definition, checked on the page and the API's call log
        await quiet(page)
        const log = (await page.evaluate(() => (window.__mockLog || []).map((e) => e.fn)).catch(() => []))
        const txt = await page.evaluate(() => document.body.innerText).catch(() => '')
        const dlg = await page.locator('dialog[open], [role="dialog"], [role="alertdialog"]').evaluateAll((ds) => ds.some((d) => d.getClientRects().length)).catch(() => false)
        const ok = { notSent: !log.includes('sendInvoice'), confirm: !log.includes('sendInvoice') && (dlg || /send[^\n]{0,80}\?/i.test(txt)), sent: log.includes('sendInvoice'),
          paid: log.some((f) => f === 'recordPayment' || f === 'recordTransfer'), chase: /overdue|late|chase/i.test(txt) && txt.includes('Hollis & Co') }[st.expect]
        if (!ok) failed = `the state's definition (${st.expect}) doesn't hold after the path`
      }
      if (!failed) {
        await quiet(page)
        shot = await captureState(page, path.join(outDir, `${id}.png`))  // full page, or the viewport while an overlay is open
        reached = true
        clipped = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => { const cs = getComputedStyle(e); return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 4 && e.clientHeight > 50 && e.offsetParent !== null }).map((e) => ({ tag: e.tagName.toLowerCase(), visible_px: e.clientHeight, content_px: e.scrollHeight })))
        const r = await new AxeBuilder({ page }).analyze()
        axe = r.violations.reduce((acc, v) => { acc[v.impact || 'unknown'] = (acc[v.impact || 'unknown'] || 0) + v.nodes.length; return acc }, {}); axe.rules = r.violations.map((v) => v.id)
      }
    } catch (e) { failed = e.message.split('\n')[0] }
    if (reached) report.states[id] = { reached: true, ...shot, captured_by: 'by-eye path', path: st.path, ...(st.asked !== undefined ? { asked: st.asked } : {}), dialogs, axe, clipped, errors }
    console.log(`${id}: ${reached ? 'reached by path' : `NOT REACHED (${failed})`}`)
    await ctx.close()
  }
} finally { await browser.close(); srv.kill() }
writeFileSync(sjPath, JSON.stringify(report, null, 1) + '\n')
