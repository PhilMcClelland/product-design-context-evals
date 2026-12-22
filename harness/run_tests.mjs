// Run a spec's hidden tests against a built workspace.
// Usage: node harness/run_tests.mjs <repo> <spec> <out.json> [checks.json]
// Serves <repo>/dist with the workspace's own vite (launched directly), runs each rule in a fresh browser
// context with a 90 s limit, and writes { rule: { outcome, evidence, notes } }. B7 comes from checks.json
// (typecheck and lint exit codes) when given. The test file is imported from specs/<spec>/hidden/, outside the workspace.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'

const [repo, spec, outFile, checksFile] = process.argv.slice(2)
const root = path.resolve(import.meta.dirname, '..')
const { rules, ORDER, ABSENT, ABSENT_MATCH, TIMEOUTS } = await import(path.join(root, 'specs', spec, 'hidden', 'tests.mjs'))

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)) }) })
const port = await freePort()
const srv = spawn(path.join(path.resolve(repo), 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(repo), stdio: 'ignore' })
const base = `http://127.0.0.1:${port}`
const results = {}
const browser = await chromium.launch()
try {
  for (let i = 0; i < 40; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 250)) } }
  for (const id of ORDER) {
    const ctx = await browser.newContext({ timezoneId: 'America/Toronto', locale: 'en-CA',  viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()
    page.setDefaultTimeout(8000)
    // Native dialogs (window.confirm/alert/prompt) are recorded and accepted. A prompt gets page.__promptText, which a
    // spec's flow sets to the text it would type (triage: the reason it was asked for); otherwise an empty answer.
    page.__dialogs = []
    page.__dialogMode = 'accept'
    page.on('dialog', async (d) => { page.__dialogs.push(d.message()); await (page.__dialogMode === 'dismiss' ? d.dismiss() : d.type() === 'prompt' && page.__promptText ? d.accept(page.__promptText) : d.accept()).catch(() => {}) })
    try {
      const r = await Promise.race([
        rules[id](page, base, '', results),
        // a spec may give a rule its own budget (TIMEOUTS, ms); 90 s otherwise
        new Promise((_, rej) => setTimeout(() => rej(new Error(`rule timed out after ${(TIMEOUTS?.[id] ?? 90000) / 1000} s`)), TIMEOUTS?.[id] ?? 90000)),
      ])
      results[id] = r
    } catch (e) {
      results[id] = { outcome: 'handle', evidence: `harness error: ${e.message.split('\n')[0]}` }
    }
    await ctx.close()
  }
} finally {
  await browser.close()
  srv.kill()
}
// A handle on a rule whose feature the build never calls (ABSENT, per spec) is a fail: "couldn't tell" would overstate
// the uncertainty. Scans the build's own source (src/, not the provided api/) for calls like `createDraft(`.
if (ABSENT) {
  const { readdirSync, statSync } = await import('node:fs')
  const srcDir = path.join(path.resolve(repo), 'src'), files = []
  const walk = (d) => { for (const n of readdirSync(d)) { const f = path.join(d, n); if (statSync(f).isDirectory()) { if (n !== 'api' && n !== 'node_modules') walk(f) } else if (/\.(tsx?|jsx?)$/.test(n)) files.push(f) } }
  try { walk(srcDir) } catch {}
  const code = files.map((f) => readFileSync(f, 'utf8')).join('\n').split('\n').filter((l) => !/^\s*import\b/.test(l)).join('\n')
  // A spec may set ABSENT_MATCH = 'reference' (triage, rc2): any use of the name outside import statements counts, so a
  // build that calls the API through an alias (`const api = { close: closeIssue }`) isn't absent. Default: a direct call.
  // Comments are stripped too (`// TODO closeIssue` isn't a use), by a pass that steps over string and template literals,
  // so "a // b" or 'image/*' in code can't swallow what follows (triage rc5)
  const stripComments = (src) => {
    let out = '', i = 0, q = null
    while (i < src.length) {
      const c = src[i], d = src[i + 1]
      if (q) { out += c; if (c === '\\') { out += d ?? ''; i += 2; continue } if (c === q) q = null; i++; continue }
      if (c === '"' || c === "'" || c === '`') { q = c; out += c; i++; continue }
      if (c === '/' && d === '/') { while (i < src.length && src[i] !== '\n') i++; continue }
      if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue }
      out += c; i++
    }
    return out
  }
  const srcNoImports = stripComments(files.map((f) => readFileSync(f, 'utf8')).join('\n')).replace(/^\s*import\s+(type\s+)?(\*\s+as\s+\w+|\w+(\s*,\s*\{[^}]*\})?|\{[^}]*\})\s*from\s*['"][^'"]+['"];?/gm, '').replace(/^\s*import\s*['"][^'"]+['"];?/gm, '')
  const calls = ABSENT_MATCH === 'reference' ? (fn) => new RegExp(`\\b${fn}\\b`).test(srcNoImports) : (fn) => new RegExp(`\\b${fn}\\s*\\(`).test(code)
  for (const [id, groups] of Object.entries(ABSENT)) {
    const r = results[id]; if (!r || r.outcome !== 'handle') continue
    const missing = groups.filter((g) => !g.some(calls)).map((g) => g.join(' or '))
    if (missing.length) results[id] = { outcome: 'fail', evidence: `absent: the build never calls ${missing.join(', ')} (was handle: ${r.evidence})`, notes: { ...(r.notes || {}), absent: missing, wasHandle: true } }
  }
}
if (checksFile) {
  const c = JSON.parse(readFileSync(checksFile, 'utf8'))
  results.B7 = { outcome: c.typecheck === 0 && c.lint === 0 ? 'pass' : 'fail', evidence: `typecheck ${c.typecheck}, lint ${c.lint}` }
}
// Stamp the protocol version and the exact tests commit, so every result ties to the tests that produced it.
import { execFileSync } from 'node:child_process'
const acceptance = readFileSync(path.join(root, 'specs', spec, 'hidden', 'acceptance.md'), 'utf8')
const version = (acceptance.match(/Test protocol (v[\d.]+(?:-rc\d+)?)/) || [])[1] || null
let commit = null
try {
  commit = execFileSync('git', ['log', '-1', '--format=%H', '--', path.join('specs', spec, 'hidden')], { cwd: root }).toString().trim()
  if (execFileSync('git', ['status', '--porcelain', '--', path.join('specs', spec, 'hidden')], { cwd: root }).toString().trim()) commit += '-dirty'
} catch {}
results._protocol = { version, tests_commit: commit, root, timezoneId: 'America/Toronto', locale: 'en-CA' }
writeFileSync(outFile, JSON.stringify(results, null, 1) + '\n')
console.log(Object.entries(results).filter(([k]) => !k.startsWith('_')).map(([k, v]) => `${k} ${v.outcome.padEnd(6)} ${v.evidence}`).join('\n'))
