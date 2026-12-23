// Where colour-contrast failures come from: for each node failing axe `color-contrast` on a judged screen, the CSS
// declarations that set its text colour and its background, read through the DevTools protocol (exploratory; notebook
// docs/notebook/2026-12-23-contrast-failure-sources.md). The facts are attributed to system or agent by
// analysis/contrast_sources.py, which knows the workspace's own diff; this file only collects.
// Usage: node harness/contrast_sources.mjs <repo> <out.json> <spec> [--states a,b,...] [--page <html file>] [--detail]
//   Reaches each state with the spec's capture STATES (hidden/capture.mjs, else tests.mjs), the way screenshot.mjs and
//   measure_inline_dialogs.mjs do (same server, context, clock, viewport, native-dialog handling). No navigation of its own.
//   --page   instead of a repo: load one static HTML file (worked examples), state id "page"
//   --detail keep each node's html snippet (non-blind builds only: markup can name a design system)
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const BG_PROPS = ['background-color', 'background']

// ---- winning declaration for one property on one element, from CSS.getMatchedStylesForNode ----
// Blink returns matchedCSSRules in cascade order (later wins, layers and specificity already applied); the inline style
// beats rules unless a rule is !important. Disabled or unparsed declarations are skipped. Returns null if none.
export function winningDecl(matched, props) {
  const names = Array.isArray(props) ? props : [props]
  let normal = null, important = null
  const consider = (style, src) => {
    for (const p of style?.cssProperties || []) {
      if (!names.includes(p.name) || p.disabled || p.parsedOk === false || p.value === undefined || p.value === '') continue
      // longhands expanded from a shorthand come with no range; keep the declared one when both are present
      const d = { ...src, prop: p.name, value: p.value.replace(/\s*!important\s*$/, ''), important: !!p.important, implicit: !p.range }
      if (d.important) important = d; else normal = d
    }
  }
  for (const m of matched.matchedCSSRules || []) {
    const r = m.rule
    const sel = r.selectorList?.selectors || []
    const matching = (m.matchingSelectors || []).map((i) => sel[i]?.text).filter(Boolean)
    consider(r.style, { kind: 'rule', origin: r.origin, styleSheetId: r.style?.styleSheetId ?? null, selector: matching.join(', ') || r.selectorList?.text, layers: (r.layers || []).map((l) => l.text) })
  }
  if (matched.attributesStyle) consider(matched.attributesStyle, { kind: 'attr' })
  const ruleNormal = normal
  normal = null
  consider(matched.inlineStyle, { kind: 'inline' })
  const inlineNormal = normal, inlineImportant = important?.kind === 'inline' ? important : null
  if (inlineImportant) return inlineImportant
  if (important) return important
  return inlineNormal || ruleNormal
}

// var(--a, fallback) references in a value, outermost first
export function varRefs(value) {
  const out = []
  const re = /var\(\s*(--[\w-]+)/g
  let m
  while ((m = re.exec(value || ''))) out.push(m[1])
  return out
}

// Facts about one element, for attribution: tag, classes and the attributes that mark a system component
const SUMMARY = `(e) => ({ tag: e.tagName.toLowerCase(), id: e.id || undefined,
  cls: (typeof e.className === 'string' ? e.className : e.getAttribute('class') || '').slice(0, 600),
  data: [...e.attributes].map((a) => a.name).filter((n) => n.startsWith('data-')).slice(0, 20),
  slot: e.getAttribute('data-slot') || undefined, component: e.getAttribute('data-component') || undefined,
  style: e.getAttribute('style') || undefined,
  page: e === document.documentElement || e === document.body || (e.contains(document.querySelector('main, [role=main], h1')) && e.getBoundingClientRect().width >= 0.9 * innerWidth) })`

async function collect(page, detail) {
  const r = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()
  const v = r.violations.find((x) => x.id === 'color-contrast')
  if (!v) return { nodes: [] }
  const cdp = await page.context().newCDPSession(page)
  const sheets = {}
  cdp.on('CSS.styleSheetAdded', ({ header }) => { sheets[header.styleSheetId] = header })
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable')
  await cdp.send('DOM.getDocument', { depth: 0 })
  // elements of interest are kept in window.__dme (the DOM isn't marked); each becomes a nodeId via Runtime + DOM.requestNode
  const nodeOf = async (expr) => {
    const { result } = await cdp.send('Runtime.evaluate', { expression: expr })
    if (!result.objectId) return null
    return (await cdp.send('DOM.requestNode', { objectId: result.objectId })).nodeId
  }
  const sheetInfo = async (id) => {
    const h = sheets[id]
    if (!h) return { sheet: null }
    let owner = null
    if (h.ownerNode) {
      try {
        const { node } = await cdp.send('DOM.describeNode', { backendNodeId: h.ownerNode })
        const a = node.attributes || []
        owner = { tag: node.nodeName.toLowerCase(), attrs: Object.fromEntries(a.flatMap((x, i) => i % 2 ? [] : [[x, a[i + 1]]])) }
      } catch { owner = null }
    }
    return { sheet: { url: h.sourceURL || '', inline: !!h.isInline, constructed: !!h.isConstructed, origin: h.origin, owner } }
  }
  const declOf = async (expr, props) => {
    const nid = await nodeOf(expr)
    if (!nid) return null
    const d = winningDecl(await cdp.send('CSS.getMatchedStylesForNode', { nodeId: nid }), props)
    if (!d) return null
    if (d.kind === 'rule') Object.assign(d, await sheetInfo(d.styleSheetId))
    delete d.styleSheetId
    return d
  }
  // Does the declared value reproduce the element's computed value? A throwaway child of the element (so var()s resolve
  // the same way) gets the value; its computed colour must equal the element's own. Guards against a wrong cascade pick.
  const verify = (expr, prop, value) => page.evaluate(({ expr, prop, value }) => {
    const el = eval(expr)
    const probe = document.createElement('span')
    const key = prop === 'color' ? 'color' : prop === 'opacity' ? 'opacity' : 'backgroundColor'
    probe.style.setProperty(prop === 'background' ? 'background' : prop, value)
    el.appendChild(probe)
    const got = getComputedStyle(probe)[key], want = getComputedStyle(el)[key]
    probe.remove()
    return { got, want, ok: got === want }
  }, { expr, prop, value })

  // A property's source on one element chain: the winning declaration (for colour, custom properties: the nearest element
  // in the chain that declares it, since they inherit; for background and opacity: the element itself), then every var()
  // it uses, resolved where the declaration applies. A var() that nothing defines falls back to the next one in the value.
  const resolve = async (chainExpr, chainLen, startIdx, props) => {
    const links = []
    const inherits = (p) => p === 'color' || p.startsWith('--')
    const find = async (p, from) => {
      const names = p === 'background-color' ? BG_PROPS : [p]
      for (let k = from; k < chainLen; k++) {
        const d = await declOf(`${chainExpr}[${k}]`, names)
        if (d && !(inherits(p) && /^(inherit|unset)$/.test(d.value))) return { ...d, at: k }
        if (!inherits(p)) break
      }
      return null
    }
    const first = await find(props, startIdx)
    if (!first) return [{ prop: props, kind: 'none', at: null }]
    if (!first.prop.startsWith('--')) first.verified = await verify(`${chainExpr}[${first.at}]`, first.prop, first.value)
    links.push(first)
    const seen = new Set()
    const queue = varRefs(first.value).map((n) => ({ n, at: first.at }))
    while (queue.length && links.length < 16) {
      const { n, at } = queue.shift()
      if (seen.has(n)) continue
      seen.add(n)
      const d = await find(n, at)
      if (!d) { links.push({ prop: n, kind: 'undefined', at: null }); continue }  // its fallback (the next var or a literal) applies
      links.push(d)
      // the rest of the queue holds fallbacks that apply only if this var were undefined
      queue.length = 0
      queue.push(...varRefs(d.value).map((m) => ({ n: m, at: d.at })).filter((x) => !seen.has(x.n)))
    }
    return links
  }

  const out = []
  for (const [i, n] of v.nodes.entries()) {
    const target = n.target[0]
    if (typeof target !== 'string') { out.push({ target: String(target), error: 'shadow DOM target' }); continue }
    const data = n.any?.[0]?.data || {}
    const related = (n.any?.[0]?.relatedNodes || []).map((x) => x.target[0]).filter((t) => typeof t === 'string')
    const info = await page.evaluate(({ target, related, i, SUMMARY }) => {
      const summ = eval(SUMMARY)
      const el = document.querySelector(target)
      if (!el) return null
      // any CSS colour (oklch, color-mix...) as [r, g, b, a] through a 1x1 canvas
      const cv = document.createElement('canvas'); cv.width = cv.height = 1
      const cx = cv.getContext('2d', { willReadFrequently: true })
      const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], +(d[3] / 255).toFixed(3)] }
      const chainOf = (e0) => { const c = []; for (let e = e0; e && e.nodeType === 1; e = e.parentElement) c.push(e); return c }
      const chain = chainOf(el)
      const alpha = (c) => { const m = c.match(/\/\s*([\d.]+%?)\s*\)$/) || c.match(/^rgba\([^)]*,\s*([\d.]+)\)$/); if (!m) return c === 'transparent' ? 0 : 1; return m[1].endsWith('%') ? parseFloat(m[1]) / 100 : parseFloat(m[1]) }
      const paints = (e) => { const cs = getComputedStyle(e); return alpha(cs.backgroundColor) > 0 || cs.backgroundImage !== 'none' }
      // background painters, closest first: the element's ancestors, then axe's related nodes that aren't ancestors
      const relEls = related.map((t) => document.querySelector(t)).filter(Boolean)
      const bgEls = [...chain, ...relEls.filter((e) => !chain.includes(e))].filter(paints)
      const opEls = chain.filter((e) => parseFloat(getComputedStyle(e).opacity) < 1)
      window.__dme = window.__dme || {}
      window.__dme[i] = { chain, bg: bgEls.map(chainOf), op: opEls }
      return {
        chain: chain.map(summ),
        bg: bgEls.map((e) => ({ idx: chain.indexOf(e), len: chainOf(e).length, ...summ(e), color: getComputedStyle(e).backgroundColor,
          alpha: alpha(getComputedStyle(e).backgroundColor), rgba: rgba(getComputedStyle(e).backgroundColor), image: getComputedStyle(e).backgroundImage !== 'none' })),
        op: opEls.map((e) => ({ idx: chain.indexOf(e), opacity: getComputedStyle(e).opacity })),
        color: getComputedStyle(el).color, fg_rgba: rgba(getComputedStyle(el).color),
      }
    }, { target, related, i, SUMMARY })
    if (!info) { out.push({ target, error: 'node not found' }); continue }
    const fg = await resolve(`window.__dme[${i}].chain`, info.chain.length, 0, 'color')
    const bg = []
    for (const [j, b] of info.bg.entries()) bg.push({ el: b, links: await resolve(`window.__dme[${i}].bg[${j}]`, b.len, 0, 'background-color') })
    const op = []
    for (const o of info.op) op.push({ ...o, links: await resolve(`window.__dme[${i}].chain`, info.chain.length, o.idx, 'opacity') })
    out.push({
      target, fg_color: data.fgColor, bg_color: data.bgColor, ratio: data.contrastRatio, expected: data.expectedContrastRatio,
      font_size: data.fontSize, font_weight: data.fontWeight, computed_color: info.color, fg_rgba: info.fg_rgba,
      chain: info.chain.slice(0, 14), fg, bg, opacity: op, ...(detail ? { html: n.html.slice(0, 300) } : {}),
    })
  }
  await cdp.detach()
  return { nodes: out }
}

const isMain = import.meta.url === pathToFileURL(process.argv[1] || '').href
if (isMain) {
  const argv = process.argv.slice(2)
  const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv.splice(i, 2)[1] : null }
  const flag = (k) => { const i = argv.indexOf(k); return i >= 0 ? (argv.splice(i, 1), true) : false }
  const onlyStates = opt('--states'), pageFile = opt('--page'), detail = flag('--detail')
  const [repo, outFile, spec = 'inventory'] = argv
  const report = { states: {} }
  const browser = await chromium.launch()
  let srv = null
  try {
    const ctxOpts = { timezoneId: 'America/Toronto', locale: 'en-CA', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }
    if (pageFile) {
      const ctx = await browser.newContext(ctxOpts)
      const page = await ctx.newPage()
      await page.goto(pathToFileURL(path.resolve(pageFile)).href)
      report.states.page = { reached: true, ...(await collect(page, detail)) }
      await ctx.close()
    } else {
      const root = path.resolve(import.meta.dirname, '..')
      const hidden = path.join(root, 'specs', spec, 'hidden')
      const captureFile = existsSync(path.join(hidden, 'capture.mjs')) ? 'capture.mjs' : 'tests.mjs'
      const { STATES, CAPTURE_VERSION } = await import(path.join(hidden, captureFile))
      report.capture = { file: captureFile, version: CAPTURE_VERSION ?? null }
      const want = onlyStates ? new Set(onlyStates.split(',').filter(Boolean)) : null
      const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)) }) })
      const port = await freePort()
      srv = spawn(path.join(path.resolve(repo), 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(repo), stdio: 'ignore' })
      const base = `http://127.0.0.1:${port}`
      for (let i = 0; i < 40; i++) { try { await fetch(base); break } catch { await new Promise((r) => setTimeout(r, 250)) } }
      for (const s of STATES) {
        if (want && !want.has(s.id)) continue
        const ctx = await browser.newContext(ctxOpts)
        const page = await ctx.newPage()
        page.setDefaultTimeout(8000)
        page.__dialogs = []; page.__dialogMode = 'accept'
        page.on('dialog', async (d) => { page.__dialogs.push(d.message()); await (page.__dialogMode === 'dismiss' ? d.dismiss() : d.type() === 'prompt' && page.__promptText ? d.accept(page.__promptText) : d.accept()).catch(() => {}) })
        let reached = false, res = null, error = null
        try {
          reached = await Promise.race([s.reach(page, base), new Promise((_, rej) => setTimeout(() => rej(new Error('state timed out')), s.timeoutMs ?? 60000))])
          if (reached) res = await collect(page, detail)
        } catch (e) { error = e.message.split('\n')[0] }
        report.states[s.id] = { reached: !!reached, ...(res || { nodes: [] }), ...(error ? { error } : {}) }
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
    if (srv) srv.kill('SIGKILL')  // vite preview can take ~2 min to honour SIGTERM (see measure_inline_dialogs.mjs)
  }
  mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true })
  writeFileSync(outFile, JSON.stringify(report, null, 1) + '\n')
  console.log(Object.entries(report.states).map(([k, v]) => `${k}: ${v.reached ? `${v.nodes.length} failing nodes` : 'NOT REACHED'}${v.error ? ` (${v.error})` : ''}`).join('\n'))
  process.exit(0)
}
