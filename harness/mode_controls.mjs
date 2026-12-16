// Component-semantics probe (2026-12-15, Phil: "re: component semantics"): for each build that gates counting behind
// a control, what kind of control is the mode switch, and does it sit with the search field, where it reads as an
// action on the search?
// Usage: node harness/mode_controls.mjs <in.json> <out.json>
//   in.json: [{ run, ws, control }]   (control = the accessible name B3 pressed to reach counting; ws = built workspace)
// Read-only: serves each build's own dist with its own vite, opens it as the manager, inspects, closes.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'

const [inFile, outFile] = process.argv.slice(2)
const root = path.resolve(import.meta.dirname, '..')
const { _internal } = await import(path.join(root, 'specs', 'inventory', 'hidden', 'tests.mjs'))
const items = JSON.parse(readFileSync(inFile, 'utf8'))
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)) }) })
const browser = await chromium.launch()
const out = []
try {
  for (const it of items) {
    const port = await freePort()
    const srv = spawn(path.join(it.ws, 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: it.ws, stdio: 'ignore' })
    const base = `http://127.0.0.1:${port}`
    try {
      for (let i = 0; i < 40; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 250)) } }
      const ctx = await browser.newContext({ timezoneId: 'America/Toronto', locale: 'en-CA', viewport: { width: 1280, height: 800 } })
      const page = await ctx.newPage()
      page.setDefaultTimeout(5000)
      await page.goto(base); await page.waitForTimeout(600)
      const search = await _internal.findSearch(page, { navigate: false })
      if (search) await search.evaluate((el) => el.setAttribute('data-dme-search', '1')).catch(() => {})
      let ctl = null
      for (const role of ['tab', 'button', 'link', 'radio', 'switch', 'menuitem']) {
        const c = page.getByRole(role, { name: it.control, exact: true }).first()
        if (await c.isVisible().catch(() => false)) { ctl = c; break }
      }
      if (!ctl) { out.push({ run: it.run, control: it.control, found: false }); await ctx.close(); continue }
      const info = await ctl.evaluate((el) => {
        const s = document.querySelector('[data-dme-search="1"]')
        const role = el.getAttribute('role') || (el.tagName === 'A' ? 'link' : el.tagName === 'BUTTON' ? 'button' : el.tagName.toLowerCase())
        const group = el.closest('[role="tablist"], nav, [role="radiogroup"], [role="toolbar"], [role="group"]')
        const r = el.getBoundingClientRect()
        let near = null
        if (s) {
          const q = s.getBoundingClientRect()
          const sameRow = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 0
          const gap = r.left >= q.right ? r.left - q.right : q.left >= r.right ? q.left - r.right : 0
          // the smallest common container: how many elements apart they are
          let a = el, depth = 0
          while (a && !a.contains(s)) { a = a.parentElement; depth++ }
          near = { sameRow, gapPx: Math.round(gap), sharedContainerTag: a?.tagName.toLowerCase(), stepsUpToShared: depth,
                   sharedHasOtherControls: a ? a.querySelectorAll('button, [role="tab"], a, input').length : null }
        }
        return { role, ariaPressed: el.getAttribute('aria-pressed'), ariaSelected: el.getAttribute('aria-selected'),
                 inGroup: group ? (group.getAttribute('role') || group.tagName.toLowerCase()) : null, near }
      })
      out.push({ run: it.run, control: it.control, found: true, searchFound: !!search, ...info })
      await ctx.close()
    } catch (e) {
      out.push({ run: it.run, control: it.control, error: String(e).slice(0, 200) })
    } finally {
      srv.kill()
    }
  }
} finally {
  await browser.close()
}
writeFileSync(outFile, JSON.stringify(out, null, 1))
console.log(`${out.length} builds probed -> ${outFile}`)
