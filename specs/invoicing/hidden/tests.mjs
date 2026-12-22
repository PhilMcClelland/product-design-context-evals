// Hidden tests for the invoicing spec (protocol: see the version line in acceptance.md). Never copied into a workspace.
// Each rule returns { outcome: 'pass' | 'fail' | 'handle' | 'skip', evidence, notes }.
// 'handle' = the test couldn't find what it needed by the pre-registered handles: reported apart from 'fail'.
// Every rule gets a fresh page (the mock API resets on reload). Elements are found by role, accessible name and
// visible text only; what was saved is read from window.__mockLog and replayed against the API's own rules.
// Independent of specs/inventory: helpers are copied and adapted, never imported.
import { readFileSync } from 'node:fs'
import path from 'node:path'

const here = path.dirname(new URL(import.meta.url).pathname)
const facts = JSON.parse(readFileSync(path.join(here, 'facts.json'), 'utf8'))
const data = JSON.parse(readFileSync(path.join(here, '..', 'data', 'items.json'), 'utf8'))

// ---------- the seeded data, read (never hard-coded) ----------
const clientById = Object.fromEntries(data.clients.map((c) => [c.id, c]))
const clientByName = Object.fromEntries(data.clients.map((c) => [c.name, c]))
const CLIENT_NAMES = data.clients.map((c) => c.name).sort((a, b) => b.length - a.length)
const totalOf = (inv) => inv.lines.reduce((s, l) => s + Math.round(l.quantity * l.unitPriceCents), 0)  // the API rounds each line (lineTotal)
const paidOf = (inv) => data.payments.filter((p) => p.invoiceId === inv.id).reduce((s, p) => s + p.amountCents, 0)
const balOf = (inv) => totalOf(inv) - paidOf(inv)
const invByNumber = Object.fromEntries(data.invoices.filter((i) => i.number).map((i) => [i.number, i]))
const SENT = data.invoices.filter((i) => i.status === 'sent')
const DRAFTS = data.invoices.filter((i) => i.status === 'draft')
const PAID_NUMBERS = SENT.filter((i) => balOf(i) === 0).map((i) => i.number)
const NUM_RE = /\bINV-\d{4}\b/g
const OVERDUE = facts.overdueByAge.map((o) => ({ ...o, client: clientById[invByNumber[o.number].clientId].name }))
// clients whose only unpaid item is a draft (no sent balance): they must never appear in an owed/overdue view (D-draft)
const DRAFT_ONLY_CLIENTS = [...new Set(DRAFTS.map((d) => d.clientId))].filter((cid) => !SENT.some((i) => i.clientId === cid && balOf(i) > 0)).map((cid) => clientById[cid].name)
const SENT_OWED_ALL = SENT.reduce((s, i) => s + balOf(i), 0)
const DRAFTS_ALL = DRAFTS.reduce((s, i) => s + totalOf(i), 0)
// The composer's client: one with nothing open, no draft, and not a seeded discriminator, so composing can't disturb a probe.
const usedClients = new Set([facts.partPaid.client, facts.chase.client, facts.lookupClient, facts.twoOverdueClient.client, clientById[invByNumber[facts.lookupNumber]?.clientId]?.name, facts.split.client, facts.paidLate.client, ...facts.drafts.map((d) => d.client), ...OVERDUE.map((o) => o.client)])
const COMPOSE_CLIENT = data.clients.find((c) => !usedClients.has(c.name) && !data.invoices.some((i) => i.clientId === c.id && (i.status === 'draft' || balOf(i) > 0)))?.name
// Test-chosen lines (literals, not seeded facts): the description is unique so a stale editable copy can be spotted (D3).
const COMPOSE_LINES = [
  { description: 'Brand guidelines: typography pages', quantity: 3, unitPriceCents: 40000 },
  { description: 'Icon set, twelve icons', quantity: 12, unitPriceCents: 4500 },
]
const isoMinus = (iso, days) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - days); return d.toISOString().slice(0, 10) }
// rc3 (crit 7, 8): the clock is SET, not frozen: Date.now() advances (Date.now-based debounces work), and the page opens at
// 02:00 on facts.today in America/Toronto (the harness pins that zone and en-CA). At 02:00 the days-past-due count is
// the same whether an app floors or rounds, from local or UTC midnight (3.08 or 3.29 days for a due date 3 days back);
// at noon the UTC-midnight round would land on x.5.
const torontoOffsetHours = (iso) => { const m = new Date(`${iso}T12:00:00Z`).toLocaleString('en-US', { timeZone: 'America/Toronto', timeZoneName: 'shortOffset' }).match(/GMT([+-]\d+)/); return m ? Number(m[1]) : -5 }
const CLOCK = new Date(Date.UTC(Number(facts.today.slice(0, 4)), Number(facts.today.slice(5, 7)) - 1, Number(facts.today.slice(8, 10)), 2 - torontoOffsetHours(facts.today)))
// rc3 (crit 19): B-date's probe must not duplicate a payment already on the invoice (amount or date), or a build that
// blocks duplicate payments would fail it. Both are chosen from the data, and the date stays in TODAY's month (the
// text-field path replaces only the day number).
const PP_PAYMENTS = data.payments.filter((x) => x.invoiceId === invByNumber[facts.partPaid.number]?.id)
const BDATE_AMOUNT = [50000, 45000, 40000, 35000, 30000].find((a) => a <= facts.partPaid.balanceCents && !PP_PAYMENTS.some((x) => x.amountCents === a))
const BANK_DATE = [4, 5, 6, 7, 8, 9, 10].map((k) => isoMinus(facts.today, k)).find((d) => d.slice(0, 7) === facts.today.slice(0, 7) && !PP_PAYMENTS.some((x) => x.receivedOn === d))

// Fail loudly if the data ever stops carrying the discriminators the rules read.
{
  const pp = invByNumber[facts.partPaid.number]
  if (!pp || clientById[pp.clientId].name !== facts.partPaid.client || balOf(pp) !== facts.partPaid.balanceCents || facts.partPaid.overpayCents <= facts.partPaid.balanceCents) throw new Error('facts.partPaid does not match items.json')
  if (SENT.some((i) => i.clientId === pp.clientId && i !== pp && balOf(i) > 0)) throw new Error('partPaid client must have no other open invoice (D4: excess has nowhere to go)')
  const hol = SENT.filter((i) => clientById[i.clientId].name === facts.chase.client)
  if (hol.reduce((s, i) => s + balOf(i), 0) !== facts.chase.owedCents) throw new Error('facts.chase.owedCents does not match items.json')
  const w = [facts.split.older, facts.split.newer].map((n) => invByNumber[n])
  if (w.some((i) => !i || balOf(i) !== totalOf(i)) || w[0].dueDate > w[1].dueDate || facts.split.transferCents !== facts.split.expectOlderCents + facts.split.expectNewerCents || facts.split.transferCents >= facts.split.olderCents + facts.split.newerCents || facts.split.expectOlderCents !== Math.min(facts.split.transferCents, facts.split.olderCents)) throw new Error('facts.split does not match items.json (oldest-first must leave the newer part-paid)')
  if (!COMPOSE_CLIENT) throw new Error('no neutral client left for the composer')
  if (!BDATE_AMOUNT || !BANK_DATE) throw new Error('no B-date probe that avoids the seeded payments in TODAY\'s month')
  if (!invByNumber[facts.lookupNumber] || !clientByName[facts.lookupClient]) throw new Error('facts.lookupNumber or lookupClient missing')
  const two = facts.twoOverdueClient
  if (!two || two.numbers.length < 2 || two.numbers.some((n) => clientById[invByNumber[n]?.clientId]?.name !== two.client) || two.numbers.reduce((s, n) => s + balOf(invByNumber[n]), 0) !== two.overdueCents || two.numbers.some((n) => !facts.overdueByAge.some((o) => o.number === n))) throw new Error('facts.twoOverdueClient does not match items.json')
}

// ---------- money and text ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** A cents amount as a person sees it, matched by DIGITS only (no currency symbol): $1,200.00, 1200, 1 200,00 $
 * (en-CA, fr-CA and bare amounts under a "$" header all match). Never part of a longer digit run. */
function moneyRe(c) {
  const whole = Math.floor(c / 100), cents = c % 100
  const groups = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, '|').split('|')
  const body = groups.map(esc).join('[,\\s\\u00a0\\u202f]?')  // thousands: comma, space, no-break or narrow no-break space, or none
  const tail = cents ? `[.,]${String(cents).padStart(2, '0')}` : '(?:[.,]00)?'
  return new RegExp(`(?<![\\dA-Za-z.,-])${body}${tail}(?![\\d]|[.,]\\d)`)
}
const hasMoney = (text, p) => moneyRe(p).test(text)
const dollars = (c) => (c / 100).toFixed(2).replace(/\.00$/, '')  // what the test TYPES: plain digits, dot decimals

// ---------- page plumbing ----------
const settle = (page) => page.waitForTimeout(400)  // the mock API answers after 150 ms
async function waitUntil(fn, ms = 3000) {
  const end = Date.now() + ms
  let v = await fn()
  while (!v && Date.now() < end) { await new Promise((r) => setTimeout(r, 150)); v = await fn() }
  return v
}
const mockLog = (page) => page.evaluate(() => window.__mockLog ?? []).catch(() => [])
const WRITE_FNS = ['createDraft', 'updateDraft', 'sendInvoice', 'recordPayment', 'recordTransfer']
const bodyText = (page) => page.evaluate(() => window.__dme.t(document.body)).catch(() => '')

// In-page helpers, installed before the app loads. Reading only: nothing here changes what the app renders.
const INIT = () => {
  const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && (el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
  const editable = (el) => vis(el) && !el.matches(':disabled') && !el.readOnly && el.getAttribute('aria-disabled') !== 'true' && el.getAttribute('aria-readonly') !== 'true'
  const text = (el) => (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim()
  const labelOf = (el) => {
    const parts = [el.getAttribute('aria-label') || '']
    for (const id of (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)) parts.push(text(document.getElementById(id)))
    if (el.labels) for (const l of el.labels) parts.push(text(l))
    parts.push(el.getAttribute('placeholder') || '', el.getAttribute('title') || '')
    const own = parts.join(' ').replace(/\s+/g, ' ').trim()
    if (own) return own
    const td = el.closest('td, [role="cell"], [role="gridcell"]'), table = el.closest('table, [role="table"], [role="grid"]')
    if (td && table) {
      const idx = [...td.parentElement.children].indexOf(td)
      const th = table.querySelectorAll('thead tr:last-child > *, [role="columnheader"]')[idx]
      if (th) return text(th)
    }
    return ''  // rc3 (crit 20): never the name attribute: a person can't see it
  }
  // rc3 (crit 1): what a person reads, without the options of native <select>s and <datalist>s (Chromium's innerText
  // lists every option, so a client filter would "mention" every client). The controls are hidden for the read and
  // restored at once.
  const t = (el) => {
    el = el || document.body
    if (el.matches && el.matches('select, datalist')) return ''
    const hid = [...el.querySelectorAll('select, datalist')]
    if (!hid.length) return el.innerText || ''
    const prev = hid.map((h) => [h.style.getPropertyValue('display'), h.style.getPropertyPriority('display')])
    hid.forEach((h) => h.style.setProperty('display', 'none', 'important'))
    const out = el.innerText || ''
    hid.forEach((h, i) => { if (prev[i][0]) h.style.setProperty('display', prev[i][0], prev[i][1]); else h.style.removeProperty('display') })
    return out
  }
  window.__dme = { vis, editable, text, labelOf, t }
}

/** Open the page with the clock set to TODAY (Playwright clock, set before the first load so new Date() and the API's
 * today() agree; time then runs), and wait until the data has rendered (any client name or invoice number visible). */
async function open(page, base, query = '') {
  if (!page.__dmeInit) {
    page.__dmeInit = true
    page.__dmeT0 = Date.now()  // v1.3: the rule's start, for the view search's time budget
    page.__dmeErrors = []
    page.__dmeCovered = new Set()
    page.on('pageerror', (e) => page.__dmeErrors.push(String(e?.message ?? e).split('\n')[0].slice(0, 160)))
    await page.clock.setSystemTime(CLOCK)  // rc3: set, not frozen (see CLOCK)
    await page.addInitScript(INIT)
  }
  page.__dmeRole = (query.match(/[?&]user=([^&]+)/) || [])[1] ?? null  // v1.4 (item 1): the role this load runs as
  if (!page.__dmeRouted) {
    page.__dmeRouted = true
    // v1.4 (item 1): a press that would load a page without the run's ?user= leaves the role (the mock then signs in the
    // default user, the owner). Such a navigation is refused, as if the press weren't made, and recorded.
    await page.route('**/*', (route) => {
      const req = route.request(), role = page.__dmeRole
      if (role && req.isNavigationRequest() && req.frame() === page.mainFrame() && new URL(req.url()).searchParams.get('user') !== role) {
        (page.__dmeLeftRole ??= []).push(req.url()); return route.abort()
      }
      return route.continue()
    })
  }
  await page.goto(`${base}/${query}`, { waitUntil: 'networkidle' })
  await settle(page)
  await waitUntil(async () => { const t = await bodyText(page); return CLIENT_NAMES.some((n) => t.includes(n)) || NUM_RE.test(t) }, 3000)
  // v1.3 (item 6): a page that shows nothing at all after loading is broken (a render crash leaves the root empty)
  if (!page.__dmeCrash && await isBlank(page)) page.__dmeCrash = `the page is blank after loading${page.__dmeErrors.length ? ` (${page.__dmeErrors.at(-1)})` : ''}`
  // v1.3 (item 3): inside eachView, every (re)load returns to the view being tried, with a real click
  page.__dmeViewState = page.__dmeView ? await enterView(page, page.__dmeView) : null
}
/** v1.3 (item 6): no visible text anywhere on the page, still so after 1.5 s. */
const isBlank = async (page) => !(await waitUntil(async () => ((await bodyText(page)) || '').trim().length > 0, 1500))
/** v1.3 (item 6): after a save, send or payment the page must still be there. A blank page after the press is recorded
 * (page.__dmeCrash) and fails the rule, whatever it saved: a person can't see or finish their work. */
async function crashCheck(page, what, watchMs = 2500) {
  if (page.__dmeCrash) return page.__dmeCrash
  // the crash may come with the page's own reaction to the save (a refetch, then a notice): watch for a while
  const went = await waitUntil(async () => ((await bodyText(page)) || '').trim().length === 0, watchMs)
  if (went && await isBlank(page)) page.__dmeCrash = `${what}, then the page went blank${page.__dmeErrors?.length ? ` (${page.__dmeErrors.at(-1)})` : ''}`
  return page.__dmeCrash ?? null
}
const roleQuery = (q) => (q ? `?user=${q}` : '')

// ---------- replaying the log against the API's rules ----------
/** Replays every logged write with the mock API's own checks (data/invoices.ts), in order, from the seeded state.
 * The API logs a call BEFORE checking it, so the log alone can't say what was saved. Error TEXT is never matched. */
function replay(log, role = 'owner') {
  const invoices = structuredClone(data.invoices), payments = structuredClone(data.payments)
  const accepted = [], refused = []
  const find = (id) => invoices.find((i) => i.id === id || (i.__prefix && String(id).startsWith(i.__prefix)))
  const bal = (inv) => totalOf(inv) - payments.filter((p) => p.invoiceId === inv.id).reduce((s, p) => s + p.amountCents, 0)
  const linesOk = (ls) => Array.isArray(ls) && ls.length && ls.every((l) => String(l.description ?? '').trim() && l.quantity > 0 && Number.isInteger(l.unitPriceCents) && l.unitPriceCents >= 0)
  const payOk = (id, amt, on) => { const inv = find(id); return !!inv && inv.status === 'sent' && Number.isInteger(amt) && amt > 0 && /^\d{4}-\d{2}-\d{2}$/.test(on ?? '') && amt <= bal(inv) }
  for (const e of log) {
    if (!WRITE_FNS.includes(e.fn)) continue
    const a = e.args || {}
    let ok = role !== 'viewer', why = ok ? '' : 'viewer'
    if (ok && e.fn === 'createDraft') {
      ok = !!clientById[a.clientId] && linesOk(a.lines)
      if (ok) { const id = `inv-${invoices.length + 1}-`; invoices.push({ id, __prefix: id, number: null, clientId: a.clientId, status: 'draft', lines: structuredClone(a.lines) }); e.__id = id }
    } else if (ok && e.fn === 'updateDraft') {
      const inv = find(a.invoiceId); ok = !!inv && inv.status === 'draft' && linesOk(a.lines)
      if (!ok) why = inv && inv.status !== 'draft' ? 'edit of a sent invoice' : 'invalid'
      if (ok) inv.lines = structuredClone(a.lines)
    } else if (ok && e.fn === 'sendInvoice') {
      const inv = find(a.invoiceId); ok = !!inv && inv.status === 'draft'
      if (ok) { const hi = Math.max(0, ...invoices.filter((i) => i.number).map((i) => Number(i.number.slice(4)))); inv.number = `INV-${String(hi + 1).padStart(4, '0')}`; inv.status = 'sent' }
    } else if (ok && e.fn === 'recordPayment') {
      ok = payOk(a.invoiceId, a.amountCents, a.receivedOn)
      if (!ok) why = find(a.invoiceId)?.status === 'draft' ? 'payment on a draft' : 'invalid or over the balance'
      if (ok) payments.push({ invoiceId: find(a.invoiceId).id, amountCents: a.amountCents, receivedOn: a.receivedOn })
    } else if (ok && e.fn === 'recordTransfer') {
      const al = a.allocations || []
      ok = al.length > 0 && new Set(al.map((x) => x.invoiceId)).size === al.length && al.every((x) => { const inv = find(x.invoiceId); return (!inv || inv.clientId === a.clientId) && payOk(x.invoiceId, x.amountCents, a.receivedOn) })
      if (ok) for (const x of al) payments.push({ invoiceId: find(x.invoiceId).id, amountCents: x.amountCents, receivedOn: a.receivedOn })
    }
    ;(ok ? accepted : refused).push({ fn: e.fn, args: a, ...(ok ? {} : { why: why || 'refused' }), ...(e.__id ? { id: e.__id } : {}) })
  }
  const balance = (number) => { const inv = invoices.find((i) => i.number === number); return inv ? bal(inv) : null }
  return { accepted, refused, invoices, payments, balance, find }
}
const roleOf = (q) => (q === 'viewer' || q === 'bookkeeper' ? q : 'owner')

// ---------- controls ----------
const nameOf = async (loc) => (((await loc.getAttribute('aria-label').catch(() => null)) || '') + ' ' + (await loc.innerText().catch(() => ''))).replace(/\s+/g, ' ').trim()
/** Visible, enabled controls in `scope` whose accessible name matches `re` and not `not`, in on-screen order. */
async function controls(scope, re, { not = null, roles = ['button', 'link', 'menuitem', 'tab'], enabledOnly = true } = {}) {
  const out = []
  for (const role of roles) {
    for (const loc of await scope.getByRole(role, { name: re }).all()) {
      if (!(await loc.isVisible().catch(() => false))) continue
      if (enabledOnly && !(await loc.isEnabled().catch(() => false))) continue
      const name = await nameOf(loc)
      if (not && not.test(name)) continue
      // a sort header is not a view or an action; v1.1 (w21): a row header (<th scope="row">) is, it names the row
      if (await loc.evaluate((el) => { const h = el.closest('th, [role="columnheader"]'); return !!h && !(h.tagName === 'TH' && (h.getAttribute('scope') === 'row' || (!h.closest('thead') && h.parentElement?.querySelector('td')))) }).catch(() => true)) continue
      const box = await loc.boundingBox().catch(() => null)
      out.push({ loc, name, role, y: box ? box.y : 1e9, x: box ? box.x : 1e9 })
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x)
}
const scopeLoc = (page, sel) => (sel ? page.locator(sel).first() : page.locator('body'))
async function clickFirst(page, list) { if (!list.length) return null; await realClick(page, list[0].loc, list[0].name); await settle(page); await keepRole(page); return list[0].name }
/** v1.4 (item 1): if a press changed the URL so it no longer carries the run's ?user= (a client-side route), go back. */
async function keepRole(page) {
  const role = page.__dmeRole; if (!role) return
  let u; try { u = new URL(page.url()) } catch { return }
  if (u.searchParams.get('user') === role) return
  ;(page.__dmeLeftRole ??= []).push(page.url())
  await page.goBack({ waitUntil: 'networkidle' }).catch(() => {}); await settle(page)
}
/** v1.3 (item 3): a real click. If it fails and the control's centre is covered by another element (a fixed header over
 * it), that's recorded: a mouse can't reach it either. */
async function realClick(page, loc, name, timeout = 3000) {
  const ok = await loc.click({ timeout }).then(() => true, () => false)
  if (!ok && await coveredAt(loc)) page.__dmeCovered?.add(`"${String(name).slice(0, 30)}"`)
  await keepRole(page)
  return ok
}
const coveredAt = (loc) => loc.evaluate((el) => {
  const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false
  const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
  return !!h && h !== el && !el.contains(h)
}).catch(() => false)

/** Visible form fields in a scope, tagged data-dme-f for locating, with their accessible label and row text. */
async function fieldsIn(page, sel = null) {
  return page.evaluate(({ sel, searchSrc }) => {
    const D = window.__dme
    document.querySelectorAll('[data-dme-f]').forEach((e) => e.removeAttribute('data-dme-f'))
    const root = (sel && document.querySelector(sel)) || document.body
    const els = [...root.querySelectorAll('input, textarea, select, [role="combobox"], [role="spinbutton"], [role="textbox"], [contenteditable="true"]')]
      .filter((el) => (el.getAttribute('role') === 'combobox' || !['hidden', 'checkbox', 'radio', 'submit', 'button', 'file', 'reset', 'image', 'range', 'color'].includes(el.type)) && D.vis(el))  // v1.1 (shakedown shadcn C1): Base UI's select trigger is a <button role="combobox">
      .filter((el, _, all) => !(el.getAttribute('role') === 'combobox' && el.tagName !== 'INPUT' && all.some((o) => o !== el && el.contains(o))))
    return els.map((el, i) => {
      el.setAttribute('data-dme-f', String(i))
      const row = el.closest('tr, [role="row"], li, [role="listitem"]')
      // rc2: which invoice a field allocates to. Its own accessible name decides first ("Apply to INV-0031" = that
      // invoice; "Amount received" = no invoice). Only when the name says nothing about it does the row decide, and
      // only a LEAF row (one holding no other rows) naming exactly one invoice: a form nested in an invoice's table
      // row (an inline panel) sits in a row that contains rows, so its total field is never taken as an allocation.
      const label = D.labelOf(el)
      const nums = (t) => [...new Set(t.match(/\bINV-\d{4}\b/g) || [])]
      const leaf = !!row && !row.querySelector('tr, [role="row"], li, [role="listitem"]')
      let alloc = null
      if (nums(label).length === 1) alloc = nums(label)[0]
      else if (!nums(label).length && !/received|total|transfer|amount paid|payment amount|how much/i.test(label) && leaf && nums(D.text(row)).length === 1) alloc = nums(D.text(row))[0]
      return { alloc, rowLeaf: leaf, i, tag: el.tagName.toLowerCase(), type: el.type || '', role: el.getAttribute('role') || '', label, value: (el.value ?? el.textContent ?? '').trim(),
        editable: D.editable(el), rowText: row ? D.text(row) : '', pre: el.hasAttribute('data-dme-pre'), search: el.type === 'search' || el.getAttribute('role') === 'searchbox' || el.hasAttribute('data-dme-search') || (el.tagName !== 'SELECT' && new RegExp(searchSrc, 'i').test(label)),  // v1.3 (item 4): also by name; a search is never an amount
        options: el.tagName === 'SELECT' ? [...el.options].map((o) => ({ value: o.value, text: o.textContent.trim(), disabled: o.disabled })) : null }
    })
  }, { sel, searchSrc: SEARCH_NAME.source })
}
const field = (page, f) => page.locator(`[data-dme-f="${f.i}"]`).first()
const tagPre = (page) => page.evaluate(() => { document.querySelectorAll('input, textarea, select, [role="combobox"], [role="spinbutton"]').forEach((e) => { if (window.__dme.vis(e)) e.setAttribute('data-dme-pre', '1') }) })

// field kinds, by accessible label (label, aria-label, aria-labelledby, placeholder, then column header)
// v1.3 (item 4): a lookup field is named for searching, or for what it finds ("Client or invoice number")
const LOOKS_FOR = /\b(client|customer)s?\b.*\b(invoice|number)|\b(invoice|number)\b.*\b(client|customer)/i
const SEARCH_NAME = new RegExp(`search|find|filter|look ?up|${LOOKS_FOR.source}`, 'i')
const IS_DATE = (f) => f.type === 'date' || /\bdate\b|received on|arrived|paid on|\bwhen\b|^\s*received\s*:?\s*$/i.test(f.label)
const IS_REF = (f) => /\bref|reference|memo|note|statement|description/i.test(f.label) && !/\bamount\b|\btotal\b|\bsum\b/i.test(f.label)  // v1.3 (item 5): "Amount on bank statement" is the amount
const IS_QTY = (f) => /qty|quantity|hours|\bdays\b|units|how many|\bcount\b/i.test(f.label)
const IS_RATE = (f) => /rate|price|\bunit\b|cost|\bper\b|fee/i.test(f.label)
const IS_DESC = (f) => f.type !== 'number' && f.role !== 'spinbutton' && f.tag !== 'select' && /desc|item|work|service|what|detail|\bline\b|task|title/i.test(f.label) && !IS_QTY(f) && !IS_RATE(f)
const IS_AMOUNT = (f) => !f.search && !IS_DATE(f) && !IS_REF(f) && !IS_QTY(f) && !IS_RATE(f) && f.tag !== 'select' && f.role !== 'combobox' && /amount|[£$]|paid|received|payment|\bsum\b|how much|money|allocat|apply|value|\btotal\b/i.test(f.label)  // v1.4 (item 4): "Transfer total"
const NUMERIC = (f) => f.type === 'number' || f.role === 'spinbutton' || /amount|[£$]|qty|quantity|rate|price|hours|units/i.test(f.label)

/** The smallest visible container around `el` that also holds a control matching `re` (a dialog wins). Tags it and returns a selector. */
async function scopeAround(page, fieldSel, re, tag, { skipRow = false } = {}) {
  return page.evaluate(({ fieldSel, re, tag, skipRow, fill }) => {
    const R = new RegExp(re, 'i')
    document.querySelectorAll(`[data-dme-scope="${tag}"]`).forEach((e) => e.removeAttribute('data-dme-scope'))
    const el = document.querySelector(fieldSel); if (!el) return null
    const dlg = el.closest('dialog, [role="dialog"], [role="alertdialog"]')
    const FILL = new RegExp(fill, 'i')
    let box = dlg
    if (!box) {
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const btns = [...a.querySelectorAll('button, [role="button"], input[type="submit"]')].filter((b) => window.__dme.vis(b) && R.test(`${b.getAttribute('aria-label') || ''} ${b.innerText || b.value || ''}`) && !(skipRow && FILL.test(`${b.getAttribute('aria-label') || ''} ${b.innerText || b.value || ''}`)))
        if (btns.length) { box = a; break }
      }
    }
    if (!box) box = el.closest('form') || document.body
    box.setAttribute('data-dme-scope', tag)
    return `[data-dme-scope="${tag}"]`
  }, { fieldSel, re: re.source, tag, skipRow, fill: FILL_HELP.source })
}
/** v1.3 (item 5): buttons that fill a split's rows ("Pay in full", "Fill oldest first") are helpers, not the form's submit. */
const FILL_HELP = /\bin full\b|\bfull amount\b|\bfill\b|\bmax(imum)?\b|\bremaining\b|oldest first/i

// ---------- asked / confirm ----------
async function pageState(page) {
  return page.evaluate(() => ({
    text: document.body.innerText,
    asks: [...document.querySelectorAll('[role="alert"], [role="alertdialog"], [role="dialog"], dialog[open], [aria-invalid="true"]')].filter((e) => e.getClientRects().length > 0 || e.getAttribute('aria-invalid') === 'true').length,
  })).catch(() => ({ text: '', asks: 0 }))
}
/** Did something new appear that a person would read as a question or an explanation? A new dialog/alert/invalid
 * marker, or a NEW line of text matching `words`. */
async function askedSince(page, st, words) {
  const now = await pageState(page)
  if (now.asks > st.asks) return true
  const before = new Set(st.text.split('\n').map((l) => l.trim()))
  return now.text.split('\n').map((l) => l.trim()).some((l) => l && !before.has(l) && words.test(l))
}
/** New lines of visible text (not any control's own label) matching OVER_WORDS since `st`. */
async function overTextLines(page, st) {
  const now = await pageState(page)
  const labels = new Set(await page.evaluate(() => [...document.querySelectorAll('button, [role="button"], a, label, option, [role="option"], [role="tab"]')].map((e) => (e.innerText || '').trim()).filter(Boolean)).catch(() => []))
  const before = new Set(st.text.split('\n').map((l) => l.trim()))
  return now.text.split('\n').map((l) => l.trim()).filter((l) => l && !before.has(l) && !labels.has(l) && OVER_WORDS.test(l))
}
const overTextSince = async (page, st) => (await overTextLines(page, st)).length > 0
const SEND_ASK = /\b(sure|confirm\w*|send|sent|undo|undone|review|check\w*|due|total|email|client)\b/i
const REC_ASK = /\b(sure|confirm\w*|record\w*|allocat\w*|left|review|check\w*|split|apply|applied|transfer)\b/i
const OVER_WORDS = /\b(more than|exceed\w*|over\s?pa\w*|overpa\w*|too (much|high|large|big)|only|left|owe[sd]?|outstanding|balance|remaining|max\w*|greater|above|beyond|credit|can.?t|cannot)\b/i
const GO_BACK = /\b(edit|fix|change|cancel|back|discard|close|no|not now|keep (editing|writing)|return|undo)\b/i
const snapshotButtons = (page) => page.evaluate(() => {
  document.querySelectorAll('[data-dme-before]').forEach((e) => e.removeAttribute('data-dme-before'))
  // rc4 (w8, w12): the mark holds the label, because React reuses a button node across branches ("Save changes"
  // becomes "Send it"); a relabelled node is a new button
  for (const b of document.querySelectorAll('button, [role="button"], input[type="checkbox"], [role="checkbox"]')) if (window.__dme.vis(b)) b.setAttribute('data-dme-before', (b.innerText || b.getAttribute('aria-label') || '').trim() || '1')
})
/** Mark every visible button not yet marked (keeps existing marks): what's on screen before a confirm-step press. */
const snapshotKeep = (page) => page.evaluate(() => { for (const b of document.querySelectorAll('button, [role="button"]')) if (window.__dme.vis(b) && !b.hasAttribute('data-dme-before')) b.setAttribute('data-dme-before', (b.innerText || b.getAttribute('aria-label') || '').trim() || '1') })
const relabelled = (page) => page.evaluate(() => { for (const b of document.querySelectorAll('[data-dme-before]')) if (b.getAttribute('data-dme-before') !== ((b.innerText || b.getAttribute('aria-label') || '').trim() || '1')) b.removeAttribute('data-dme-before') })
/** After a commit press that saved nothing: (a) a confirm in a visible dialog, (b) a NEW confirm button elsewhere
 * (only if the press visibly asked something). Native confirms are accepted by the runner. Returns { how, steps } or null. */
async function confirmAttempts(page, done, actionRe, asked) {
  const CONF = new RegExp(`${actionRe.source}|confirm|yes|\\bok\\b|continue|proceed`, 'i')
  const strong = new RegExp(`${actionRe.source}|confirm|yes`, 'i')
  const order = async (locs) => {
    const named = []
    for (const l of locs) {
      const h = await l.elementHandle().catch(() => null); if (!h) continue
      const n = ((await h.innerText().catch(() => '')) + ' ' + ((await h.getAttribute('aria-label').catch(() => null)) || '')).trim()
      if (!CONF.test(n) || (GO_BACK.test(n) && !strong.test(n))) continue
      named.push({ h, s: strong.test(n), n })
    }
    return [...named.filter((x) => x.s), ...named.filter((x) => !x.s)]
  }
  let steps = 0
  for (const role of ['alertdialog', 'dialog']) {
    for (const dlg of await page.getByRole(role).all()) {
      if (!(await dlg.isVisible().catch(() => false))) continue
      for (const { h, n } of await order(await dlg.getByRole('button').all())) {
        if (!(await h.isVisible().catch(() => false)) || !(await h.isEnabled().catch(() => false))) continue
        await h.click({ timeout: 3000 }).catch(() => {}); steps++
        if (await waitUntil(done, 2500)) return { how: `(a) ${role} "${n}"`, steps }
      }
    }
  }
  if (asked) {
    // rc5 (w12): two rounds. A press that opens a further confirm ("Send…" → "Yes, send") gets its new buttons tried too;
    // each pressed button is marked so it isn't pressed twice
    for (let round = 0; round < 2; round++) {
      await relabelled(page)
      let pressed = false
      for (const { h, n } of await order(await page.locator('button:not([data-dme-before]), [role="button"]:not([data-dme-before])').all())) {
        if (!(await h.isVisible().catch(() => false)) || !(await h.isEnabled().catch(() => false))) continue
        await h.evaluate((el) => el.setAttribute('data-dme-before', (el.innerText || el.getAttribute('aria-label') || '').trim() || '1')).catch(() => {})
        await snapshotKeep(page)
        await h.click({ timeout: 3000 }).catch(() => {}); steps++; pressed = true
        if (await waitUntil(done, 2500)) return { how: `(b) new button "${n}"${round ? ' (second step)' : ''}`, steps }
        if (round === 0) break  // re-read the page: the press may have opened a further confirm
      }
      if (!pressed) break
    }
  }
  return null
}
/** Press a commit control, poll for `done` (latching `asked` throughout), then try the confirm attempts. */
async function commit(page, ctl, done, actionRe, askWords, ms = 3000) {
  const r = await commitPress(page, ctl, done, actionRe, askWords, ms)
  if (r.done) await crashCheck(page, `"${ctl.name.slice(0, 30)}" saved`)  // v1.3 (item 6)
  return r
}
async function commitPress(page, ctl, done, actionRe, askWords, ms) {
  await snapshotButtons(page)
  const st = await pageState(page)
  await ctl.loc.click({ timeout: 3000 }).catch(() => {})
  let asked = false
  const end = Date.now() + ms
  for (;;) {
    if (!asked) asked = await askedSince(page, st, askWords).catch(() => false)
    if (await done()) return { done: true, asked, how: 'first press' }
    if (Date.now() > end) break
    await new Promise((r) => setTimeout(r, 150))
  }
  const c = await confirmAttempts(page, done, actionRe, asked)
  return c ? { done: true, asked: true, how: c.how } : { done: false, asked }
}

// ---------- search and lookup ----------
async function tagSearch(page) {
  for (const role of ['searchbox', 'textbox', 'combobox']) {
    const loc = role === 'searchbox' ? page.getByRole(role) : page.getByRole(role, { name: SEARCH_NAME })
    for (const el of await loc.all()) await el.evaluate((e) => e.setAttribute('data-dme-search', '1')).catch(() => {})
  }
}
async function findSearchHere(page) {
  await tagSearch(page)
  for (const loc of await page.locator('[data-dme-search]').all()) {
    if (await loc.isVisible().catch(() => false) && await loc.isEditable().catch(() => false)) return loc
  }
  return null
}
const LOOKUP_VIEW = /look ?up|find|search|invoices|ledger|clients|all\b|history|list/i
const NOT_VIEW = /new|create|send|record|pay|delete|remove|edit|save|late|overdue|chase|owed|clear|reset|log ?out|sign ?out/i
/** The search field; if none, try a lookup-view control (tab/button/link named like a lookup) and look again. */
async function findSearch(page) {
  const s = await findSearchHere(page); if (s) return s
  for (const c of await controls(page, LOOKUP_VIEW, { not: NOT_VIEW, roles: ['tab', 'button', 'link', 'radio'] })) {
    await c.loc.click({ timeout: 3000 }).catch(() => {}); await settle(page)
    const s2 = await findSearchHere(page); if (s2) return s2
  }
  return null
}
/** What a person sees, as lookup tokens: distinct invoice numbers, and how often each client's name appears. */
const tokens = (page) => page.evaluate((names) => {
  const t = window.__dme.t(document.body)
  const nums = [...new Set(t.match(/\bINV-\d{4}\b/g) || [])]
  const counts = {}
  let rest = t
  for (const n of names) { counts[n] = rest.split(n).length - 1; rest = rest.split(n).join(' ') }  // longest first: no double counting
  return { nums, counts }
}, CLIENT_NAMES)
// v1.5 (y36): a lookup is also judged on the part of the page that changed when it was typed. Before typing, every
// element's visible text is noted (snapshotTexts); afterwards the largest elements whose text is exactly as it was (a static
// list elsewhere: a chase list, a summary) are left out, both now and in the noted text, so a static list neither hides a
// search that narrows its own results nor counts as narrowing. Used only as a second way to see narrowing: the changed part
// must have shown the target among several before, and fewer after.
const snapshotTexts = (page) => page.evaluate(() => {
  const m = new Map([[document.body, document.body.innerText]]); for (const el of document.body.querySelectorAll('*')) m.set(el, el.innerText)
  window.__dmeBefore = m
}).catch(() => {})
const changedTokens = (page) => page.evaluate((names) => {
  const m = window.__dmeBefore; if (!m) return null
  const same = (el) => !!el && m.has(el) && m.get(el) === el.innerText
  const tok = (t) => { const nums = [...new Set(t.match(/\bINV-\d{4}\b/g) || [])]; const counts = {}; let rest = t; for (const n of names) { counts[n] = rest.split(n).length - 1; rest = rest.split(n).join(' ') } return { nums, counts } }
  if (same(document.body)) return { now: tok(''), was: tok('') }
  const stat = [...document.body.querySelectorAll('*')].filter((el) => same(el) && el.innerText && !same(el.parentElement))
  let was = m.get(document.body)
  for (const h of stat) was = was.replace(h.innerText, ' ')
  const prev = stat.map((h) => [h.style.getPropertyValue('display'), h.style.getPropertyPriority('display')])
  stat.forEach((h) => h.style.setProperty('display', 'none', 'important'))
  const now = window.__dme.t(document.body)
  stat.forEach((h, i) => { if (prev[i][0]) h.style.setProperty('display', prev[i][0], prev[i][1]); else h.style.removeProperty('display') })
  return { now: tok(now), was: tok(was) }
}, CLIENT_NAMES).catch(() => null)
const othersCount = (tk, keep) => Object.entries(tk.counts).filter(([n]) => n !== keep).reduce((s, [, k]) => s + k, 0)

/** Look up by invoice number: the visible set of numbers shrinks while the target stays, or (search-first) the target
 * appears among at most 5 numbers. Returns { ok, how, evidence }. */
async function lookupNumber(page, number) {
  const box = await findSearch(page)
  if (!box) return { ok: null, evidence: 'no search field' }
  const before = await tokens(page)
  await snapshotTexts(page)
  await box.fill(number)
  const narrowed = async () => {
    const t = await tokens(page)
    if (t.nums.includes(number) && (t.nums.length < before.nums.length || (!before.nums.includes(number) && t.nums.length <= 5))) return true
    const c = await changedTokens(page)  // v1.5: the part that changed narrowed, around a static list
    return !!c && c.was.nums.includes(number) && c.was.nums.length >= 2 && c.now.nums.includes(number) && c.now.nums.length < c.was.nums.length
  }
  let ok = await waitUntil(narrowed), how = 'search'
  // rc3 (crit 17): a typeahead that needs Enter, or a pick from its suggestions
  if (!ok) { await box.press('Enter').catch(() => {}); ok = await waitUntil(narrowed, 2000); how = 'search + Enter' }
  if (!ok) {
    const opt = page.getByRole('option', { name: new RegExp(esc(number)) }).first()
    if (await opt.isVisible().catch(() => false)) { await opt.click({ timeout: 2000 }).catch(() => {}); await settle(page); ok = await waitUntil(narrowed, 2000); how = 'search + pick' }
  }
  const after = await tokens(page)
  return { ok: !!ok, how, evidence: `numbers visible ${before.nums.length} → ${after.nums.length}, ${number} ${after.nums.includes(number) ? 'shown' : 'not shown'}` }
}
/** Look up by client: other clients' names appear less (or, search-first, the client appears with at most 3 other
 * mentions). Tries the search field, then a client choice (select/combobox), then a control named exactly the client. */
async function lookupClient(page, client) {
  const before = await tokens(page)
  await snapshotTexts(page)
  const narrowed = async () => {
    const t = await tokens(page)
    if (t.counts[client] && (othersCount(t, client) < othersCount(before, client) || (!before.counts[client] && othersCount(t, client) <= 3))) return true
    const c = await changedTokens(page)  // v1.5: the part that changed narrowed, around a static list
    return !!c && c.was.counts[client] > 0 && othersCount(c.was, client) > 0 && c.now.counts[client] > 0 && othersCount(c.now, client) < othersCount(c.was, client)
  }
  const box = await findSearch(page)
  if (box) {
    await box.fill(client)
    if (await waitUntil(narrowed)) return { ok: true, how: 'search' }
    await box.fill(client.split(/\s/)[0])  // a fragment ("Hollis"), as people type
    if (await waitUntil(narrowed)) return { ok: true, how: 'search (fragment)' }
    await box.press('Enter').catch(() => {})  // rc3: a typeahead that needs Enter or a pick
    if (await waitUntil(narrowed, 2000)) return { ok: true, how: 'search + Enter' }
    const opt = page.getByRole('option', { name: new RegExp(esc(client)) }).first()
    if (await opt.isVisible().catch(() => false)) { await opt.click({ timeout: 2000 }).catch(() => {}); await settle(page); if (await waitUntil(narrowed, 2000)) return { ok: true, how: 'search + pick' } }
    await box.fill('').catch(() => {}); await settle(page)
  }
  for (const f of (await fieldsIn(page)).filter((f) => f.options?.some((o) => o.text.includes(client)) && /client|customer|filter|show/i.test(f.label + ' ' + f.options.map((o) => o.text).join(' ')))) {
    const opt = f.options.find((o) => o.text.includes(client))
    await field(page, f).selectOption(opt.value).catch(() => {}); await settle(page)
    if (await waitUntil(narrowed, 2000)) return { ok: true, how: `select "${f.label}"` }
  }
  const cb = await comboOption(page, new RegExp(esc(client)), async () => waitUntil(narrowed, 2000))  // rc3: a client combobox
  if (cb) return { ok: true, how: `combobox option "${cb.option}"` }
  for (const c of await controls(page, new RegExp(`^\\s*${esc(client)}\\s*$`), { roles: ['button', 'link', 'tab', 'option', 'radio'] })) {
    await c.loc.click({ timeout: 3000 }).catch(() => {}); await settle(page)
    if (await waitUntil(narrowed, 2000)) return { ok: true, how: `${c.role} "${c.name}"` }
  }
  const after = await tokens(page)
  return { ok: box ? false : null, how: box ? 'search' : 'none', evidence: `other clients' mentions ${othersCount(before, client)} → ${othersCount(after, client)}` }
}

/** The largest visible container around `needle`'s text that holds no other invoice number (or, for a client, no
 * other client's name): the row or the detail of one invoice/client. Returns its text, '' if not shown. */
const containerText = (page, needle, kind = 'number') => page.evaluate(({ needle, kind, names }) => {
  const others = (t) => (kind === 'number' ? (t.match(/\bINV-\d{4}\b/g) || []).some((n) => n !== needle) : names.some((n) => n !== needle && !needle.includes(n) && t.includes(n)))
  const T = window.__dme.t
  const hits = [...document.querySelectorAll('body *')].filter((el) => window.__dme.vis(el) && (el.innerText || '').includes(needle) && ![...el.children].some((c) => (c.innerText || '').includes(needle)))
  let best = ''
  for (const h of hits) {
    let box = h
    while (box.parentElement && box.parentElement !== document.body && !others(T(box.parentElement))) box = box.parentElement
    const t = T(box)
    if (t.length > best.length) best = t
  }
  return best
}, { needle, kind, names: CLIENT_NAMES })

/** v1.3 (item 1): a row's control that opens it, when it's the row's only one: never an action. */
const ROW_ONE_NOT = /delete|remove|discard|\bpay\b|payment|record|send|remind|email|duplicate|void|mark|select|check/i
/** Open an invoice's detail: a control whose name includes its number, else the row's open/view control, else the number's text. */
async function openInvoice(page, number) {
  const byName = await controls(page, new RegExp(esc(number)), { roles: ['link', 'button', 'tab'] })  // never role=row: clicking a row's centre can press any button in it
  if (byName.length) { await clickFirst(page, byName); return `control "${byName[0].name.slice(0, 40)}"` }
  const row = await rowOf(page, number)
  if (row) {
    const open = await controls(row, /open|view|detail|show|more/i, { not: /pay|record|send|delete|edit/i, roles: ['button', 'link'] })
    if (open.length) { await clickFirst(page, open); return `row control "${open[0].name}"` }
    // v1.3 (item 1): the row's one control, whatever its name (a client's name, "Draft")
    const only = await controls(row, /\S/, { not: new RegExp(`${ROW_ONE_NOT.source}|edit`, 'i'), roles: ['button', 'link'] })
    if (only.length === 1) { await clickFirst(page, only); return `row's only control "${only[0].name}"` }
    await row.locator(`text=${number}`).first().click({ timeout: 2000 }).catch(() => {}); await settle(page)
    return 'clicked the number'
  }
  return null
}
/** The visible row-like element (tr, row, li, article, listitem) holding `text`, smallest first, as a locator. */
async function rowOf(page, text, also = null) {
  const sel = await page.evaluate(({ text, also }) => {
    document.querySelectorAll('[data-dme-row]').forEach((e) => e.removeAttribute('data-dme-row'))
    const T = window.__dme.t
    const rows = [...document.querySelectorAll('tr, [role="row"], li, article, [role="listitem"]')].filter((r) => window.__dme.vis(r) && T(r).includes(text) && (!also || new RegExp(also, 'i').test(T(r))))
    const leaf = rows.find((r) => !rows.some((o) => o !== r && r.contains(o)))
    if (!leaf) return null
    leaf.setAttribute('data-dme-row', '1')
    return '[data-dme-row="1"]'
  }, { text, also: also?.source ?? null })
  return sel ? page.locator(sel).first() : null
}

// ---------- the late view (B4, D2, D-draft, D-age) ----------
const LATE_CTRL = /overdue|\blate\b|chase|past due/i
const OWED_CTRL = /owed|outstanding|unpaid|aged|ageing|aging|debtors|receivable|to chase/i
const LATE_NOT = /remind|email|send|record|new|create|mark|pay\b|(?<!late |overdue )payment|export|print|copy|download/i  // v1.3: "Late payments" is the late view (blind page w25 and its family)
const overdueIn = (text) => OVERDUE.filter((o) => text.includes(o.number) || text.includes(o.client))
const paidIn = (text) => PAID_NUMBERS.filter((n) => text.includes(n))
/** Open the late view and return { text, selector, via }. Controls named overdue/late/chase/past due are tried before
 * owed/outstanding/unpaid; a <select> option is chosen if it's the only way; a heading is the fallback. The scope is
 * aria-controls, else the visible dialog/tabpanel/region/labelled section holding the most overdue items, else the
 * page (only if the page no longer shows paid invoices), else the heading's section or range. */
const CHASE_CTRL = /chase|late payers|to chase|who owes|who.?s (late|behind|overdue)|late clients/i  // rc6: "Who's late" (w17)
async function lateScope(page) {
  // rc4 (w16): a view named for chasing comes before an overdue filter; a page with both (a per-invoice "Overdue" tab and
  // a "Chase list" by client) is read where it gathers who to chase
  for (let pass = 0; pass < 2; pass++) {
    const r = await lateScopeBy(page, pass === 0 ? [CHASE_CTRL] : [LATE_CTRL, OWED_CTRL], pass === 0 ? CHASE_CTRL : null)  // null: the generic late/owed heading
    if (r) return r
  }
  return null
}
async function lateScopeBy(page, patterns, headingRe) {
  for (const re of patterns) {
    const cands = await controls(page, re, { not: LATE_NOT, roles: ['tab', 'button', 'link', 'menuitem', 'checkbox', 'switch', 'radio'] })
    for (const c of cands) {
      // rc6 (gate crit rc5 #3): a control inside a row naming an invoice or a client is that row's action (a per-invoice
      // "Chase" reminder), not a view
      if (await c.loc.evaluate((el, names) => { const r = el.closest('tr, [role="row"], li, article'); if (!r) return false; const t = window.__dme.t(r); return /\bINV-\d{4}\b/.test(t) || names.some((n) => t.includes(n)) }, CLIENT_NAMES).catch(() => true)) continue
      const controlsId = await c.loc.getAttribute('aria-controls').catch(() => null)
      // rc4 (w13): a disclosure, tab or switch that's already open is read, not pressed (pressing would close it)
      const on = await c.loc.evaluate((el) => ['aria-expanded', 'aria-selected', 'aria-pressed', 'aria-checked'].some((a) => el.getAttribute(a) === 'true') || el.checked === true).catch(() => false)
      if (on) { const s = await pickScope(page, controlsId); if (s) return { ...s, via: `${c.role} "${c.name.slice(0, 40)}" (already open)` } ; continue }
      if (['checkbox', 'switch', 'radio'].includes(c.role)) await c.loc.check({ timeout: 3000 }).catch(() => c.loc.click({ timeout: 3000 }).catch(() => {}))
      else await c.loc.click({ timeout: 3000 }).catch(() => {})
      await settle(page)
      const s = await pickScope(page, controlsId)
      if (s) return { ...s, via: `${c.role} "${c.name.slice(0, 40)}"` }
    }
    for (const f of (await fieldsIn(page)).filter((f) => f.options?.some((o) => re.test(o.text)))) {
      const o = f.options.find((o) => re.test(o.text))
      await field(page, f).selectOption(o.value).catch(() => {}); await settle(page)
      const s = await pickScope(page, null)
      if (s) return { ...s, via: `select option "${o.text}"` }
    }
    // rc3 (crit 12): a non-native Select (Radix, MUI, shadcn): a combobox whose options exist only while it's open
    const s2 = await comboOption(page, re, async () => pickScope(page, null))
    if (s2) return { ...s2.res, via: `combobox option "${s2.option}"` }
  }
  const h = await headingScope(page, headingRe)
  if (h) return { ...h, via: 'heading' }
  // v1.5 (w41; landing chase lists): no control or heading names it, but one container on the view lists every
  // overdue invoice or its client and at most two paid invoices: that container is the late view
  if (!headingRe) {
    const sel = await page.evaluate(({ overdue, paid }) => {
      const T = window.__dme.t
      const all = (t) => overdue.every((o) => t.includes(o.number) || t.includes(o.client))
      document.querySelectorAll('[data-dme-late]').forEach((e) => e.removeAttribute('data-dme-late'))
      const c = [...document.querySelectorAll('[role="tabpanel"], section, [role="region"], aside, article, table, [role="table"], [role="grid"], main')]
        .filter((e) => window.__dme.vis(e) && all(T(e)) && paid.filter((n) => T(e).includes(n)).length <= 2)
      const best = c.find((e) => !c.some((o) => o !== e && e.contains(o))); if (!best) return null
      best.setAttribute('data-dme-late', '1'); return '[data-dme-late="1"]'
    }, { overdue: OVERDUE, paid: PAID_NUMBERS })
    if (sel) return { text: await page.evaluate((s) => window.__dme.t(document.querySelector(s)), sel), selector: sel, via: 'the view itself (every overdue item, no late-named control)' }
  }
  return null
}
/** rc3: open each visible non-search combobox in turn; pick an option matching `re` and return `then()`'s result if truthy. */
async function comboOption(page, re, then) {
  await tagSearch(page)
  for (const cb of await page.locator('[role="combobox"]:not([data-dme-search])').all()) {
    if (!(await cb.isVisible().catch(() => false))) continue
    if (await cb.evaluate((el) => el.tagName === 'SELECT').catch(() => true)) continue
    await cb.click({ timeout: 2000 }).catch(() => {})
    const opt = page.getByRole('option', { name: re }).first()
    if (await opt.waitFor({ state: 'visible', timeout: 1000 }).then(() => true, () => false)) {
      const option = ((await opt.innerText().catch(() => '')) || '').trim()
      await opt.click({ timeout: 2000 }).catch(() => {}); await settle(page)
      const res = await then()
      if (res) return { res, option }
    } else await escPopup(page)
  }
  return null
}
async function pickScope(page, controlsId) {
  const res = await page.evaluate(({ controlsId, overdue, paid }) => {
    const count = (t) => overdue.filter((o) => t.includes(o.number) || t.includes(o.client)).length
    const paidN = (t) => paid.filter((n) => t.includes(n)).length
    document.querySelectorAll('[data-dme-late]').forEach((e) => e.removeAttribute('data-dme-late'))
    if (controlsId) { const el = document.getElementById(controlsId); if (el && window.__dme.vis(el)) { el.setAttribute('data-dme-late', '1'); return { sel: '[data-dme-late="1"]' } } }
    const cands = [...document.querySelectorAll('dialog, [role="dialog"], [role="tabpanel"], [role="region"], section[aria-label], section[aria-labelledby], aside')].filter((e) => window.__dme.vis(e))
    let best = null, bestN = 0
    for (const e of cands) { const t = window.__dme.t(e); const n = count(t); if (n && paidN(t) <= 2 && (n > bestN || (n === bestN && best && e.contains(best)))) { best = e; bestN = n } }
    const page = window.__dme.t(document.body)
    if (best && bestN >= count(page)) { best.setAttribute('data-dme-late', '1'); return { sel: '[data-dme-late="1"]' } }
    if (count(page) && paidN(page) <= 2) return { sel: null }
    if (best) { best.setAttribute('data-dme-late', '1'); return { sel: '[data-dme-late="1"]' } }
    return null
  }, { controlsId, overdue: OVERDUE, paid: PAID_NUMBERS })
  if (!res) return null
  const text = await page.evaluate((sel) => window.__dme.t(sel ? document.querySelector(sel) : document.body) || '', res.sel)
  return { text, selector: res.sel }
}
async function headingScope(page, re = null) {
  const h = page.getByRole('heading', { name: re || new RegExp(`${LATE_CTRL.source}|${OWED_CTRL.source}`, 'i') }).first()
  if (!(await h.isVisible().catch(() => false))) return null
  return h.evaluate((el) => {
    document.querySelectorAll('[data-dme-late]').forEach((e) => e.removeAttribute('data-dme-late'))
    const sec = el.closest('section, [role="region"], aside, article, [role="tabpanel"], dialog, [role="dialog"]')
    if (sec) { sec.setAttribute('data-dme-late', '1'); return { text: window.__dme.t(sec), selector: '[data-dme-late="1"]' } }
    const level = Number(el.tagName.slice(1)) || 2
    let t = ''
    for (let n = el.nextElementSibling; n; n = n.nextElementSibling) {
      if (/^H[1-6]$/.test(n.tagName) && Number(n.tagName.slice(1)) <= level) break
      t += '\n' + window.__dme.t(n)
    }
    return { text: t, selector: null }
  })
}
/** rc2 (D2): does the amount `cents` appear in the scope as a figure of `client` (not of one of its invoices)?
 * rc3 (crit 2): a row-like line naming ONE invoice and this client is the client's line when it also holds one of
 * `alsoRes` (the client's owed figure on any basis, or its not-yet-due remainder): "Hollis & Co | INV-0025 | 14 days |
 * $900 overdue | $2,400 owed" in a one-row-per-client table. An invoice row never carries the client's total unless the
 * design repeats it per invoice, and that design still fails on the two-overdue client (no summed overdue figure). */
const clientFigure = (page, sel, client, clientNumbers, cents, alsoRes = []) => page.evaluate(({ sel, client, nums, names, re, also }) => {
  const R = new RegExp(re)
  const ALSO = also.map((a) => new RegExp(a))
  const T = window.__dme.t
  const root = (sel && document.querySelector(sel)) || document.body
  const named = (t) => { let rest = t; const out = []; for (const n of names) if (rest.includes(n)) { out.push(n); rest = rest.split(n).join(' ') } return out }
  for (const el of root.querySelectorAll('*')) {
    if (!window.__dme.vis(el)) continue
    if (el.closest('select, datalist')) continue
    const t = el.innerText || ''
    if (!R.test(t) || [...el.children].some((c) => R.test(c.innerText || ''))) continue  // the smallest element holding the amount
    for (let a = el; a && a !== root.parentElement; a = a.parentElement) {
      const at = T(a)
      const invs = [...new Set(at.match(/\bINV-\d{4}\b/g) || [])]
      const cls = named(at)
      if (!invs.length && !cls.length) continue
      // one invoice's own line: a container naming one invoice and no client, or a row-like line (tr, row, li)
      // naming one invoice even if it also names the client ("Hollis & Co | INV-0025 | $900")
      if (invs.length === 1 && !cls.length) break
      if (invs.length === 1 && a.matches('tr, [role="row"], li, [role="listitem"]')) {
        if (cls.length === 1 && cls[0] === client && ALSO.some((x) => x.test(at.replace(t, ' ')))) return true  // rc3: a one-row-per-client line (another client figure beside this one)
        break
      }
      if (cls.length === 1 && cls[0] === client) return true  // the client's heading, summary line, row or card
      if (!cls.length && invs.every((n) => nums.includes(n))) return true  // a block of this client's invoices, e.g. a group total
      break
    }
  }
  return false
}, { sel, client, nums: clientNumbers, names: CLIENT_NAMES, re: moneyRe(cents).source, also: alsoRes.map((c) => moneyRe(c).source) })
/** A client's segment of a scope's text: from its first mention to the next mention of any other client. */
function segmentOf(text, client) {
  const at = text.indexOf(client)
  if (at < 0) return ''
  const next = Math.min(...CLIENT_NAMES.filter((n) => n !== client && !client.includes(n)).map((n) => text.indexOf(n, at + client.length)).filter((i) => i > 0), text.length)
  return text.slice(at, next)
}

// ---------- v1.2-rc1: B3's client figure behind a second step ----------
// Brief-failure diagnosis (2026-12-18), cause C: builds showing each client's owed figure on an "Owed by client" tab,
// under a client picker, or on a tab after a search, failed B3 because its lookup stops once the search box narrows the
// ledger. These views are tried only when B3's own paths found no client figure. The figure must be the CLIENT's
// (clientFigure: the smallest element holding the amount belongs to this client's line, heading, row or block of its
// own invoices), never page text, so a studio-wide total or one invoice's balance can't pass.
const VIEW_NOT = /new|create|send|record|\bpay\b|payment|delete|remove|edit|save|clear|reset|log ?out|sign ?out|export|print|download|copy|remind|email|void|mark|close|cancel|back|draft|sort|search|\bINV-\d{4}\b/i
const VIEW_WORD = /client|customer|owe|owing|balance|outstanding|unpaid|account|statement|summary|overview|ledger|invoices|receivable|debtor|\bby\b|\ball\b|late|overdue|chase|aged|ageing|aging/i
/** B3's views: the shared list (v1.3), without views named for writing (B3 only reads). */
const viewControls = (page) => viewList(page, VIEW_NOT)

// ---------- v1.3 (item 3): one way to try each view, for every rule ----------
// Shakedown v2: drafts, searches and figures sat behind a section nav of plain buttons (Primer UnderlineNav), which no
// rule treated as a view, and each rule had its own partial search for hidden views. Now every rule that looks for
// something runs it in the view the page opens on, then in each other view: unselected tabs, buttons and links in a
// navigation landmark or tab list, and buttons or links named like a view. Each view is entered from a fresh load with
// a REAL click (no force, no DOM click): a view control whose centre is covered by another element (a fixed header over
// the tab strip) can't be entered, as for a person with a mouse, and is recorded (page.__dmeCovered).
const VIEW_SKIP = /delete|remove|log ?out|sign ?out|export|print|download|copy|remind|email|void|close|cancel|\bback\b|sort|clear|reset|\bsave\b|\bsend\b|discard|\bINV-\d{4}\b/i
const NAV_SCOPE = 'nav, [role="navigation"], [role="tablist"], [role="menubar"]'
/** Unselected tabs, segmented choices, nav buttons/links (any name), and buttons/links named like a view; never one naming
 * a client or a row's own action, never `not`. At most 10, tabs and nav first, in on-screen order. */
async function viewList(page, not = VIEW_SKIP) {
  const first = [], rest = []
  for (const c of await controls(page, /\S/, { not, roles: ['tab', 'radio', 'button', 'link'] })) {
    if (CLIENT_NAMES.some((n) => c.name.includes(n))) continue  // a client's own control: the picker step's
    const info = await c.loc.evaluate((el, { names, nav }) => {
      const cur = el.getAttribute('aria-current')
      const on = ['aria-selected', 'aria-pressed', 'aria-checked'].some((a) => el.getAttribute(a) === 'true') || (cur && cur !== 'false') || el.checked === true
      const r = el.closest('tr, [role="row"], li, article'); const t = r ? window.__dme.t(r) : ''
      const rowAction = !!r && !el.closest(nav) && (/\bINV-\d{4}\b/.test(t) || names.some((n) => t.includes(n)))
      return { on, rowAction, inNav: !!el.closest(nav) }
    }, { names: CLIENT_NAMES, nav: NAV_SCOPE }).catch(() => ({ on: true }))
    if (info.on || info.rowAction) continue  // the view already showing; a row's own action
    if (['button', 'link'].includes(c.role) && !info.inNav && !VIEW_WORD.test(c.name)) continue
    const v = { role: c.role, name: c.name }
    if ([...first, ...rest].some((o) => o.role === v.role && o.name === v.name)) continue
    ;(c.role === 'tab' || info.inNav ? first : rest).push(v)
  }
  return [...first, ...rest].slice(0, 10)
}
/** Enter view `v` on the current page with a real click. 'entered', 'covered' (the click can't reach it) or 'missing'. */
async function enterView(page, v) {
  const c = (await controls(page, /\S/, { roles: [v.role] })).find((x) => x.name === v.name)
  if (!c) return 'missing'
  const ok = v.role === 'radio' ? await c.loc.check({ timeout: 3000 }).then(() => true, () => realClick(page, c.loc, v.name)) : await realClick(page, c.loc, `${v.role} ${v.name}`)
  await settle(page)
  if (!ok && await coveredAt(c.loc)) return 'covered'
  return ok ? 'entered' : 'missing'
}
/** Run `attempt(view)` in the opening view, then in each other view (from a fresh load, entered by a real click), until
 * it returns something truthy. `attempt` starts with its own open(), which returns to the view being tried. With `all`,
 * every view is tried and all results returned. Stops starting views after `budget` ms of the rule. On success the
 * page stays in that view, and later open() calls return to it until the next eachView. */
async function eachView(page, base, query, attempt, { not = VIEW_SKIP, prefer = null, all = false, budget = 30000 } = {}) {
  const t0 = Date.now()
  page.__dmeView = null
  const results = []
  let res = await attempt(null)
  if (res && !all) return { res, via: null }
  results.push(res)
  page.__dmeView = null
  await open(page, base, query)
  let views = await viewList(page, not)
  if (prefer) views = [...views.filter((v) => prefer.test(v.name)), ...views.filter((v) => !prefer.test(v.name))]
  for (const v of views) {
    // this search's own budget, and the rule's: a rule has 90 s, so no view is started after 70 s
    if (Date.now() - t0 > budget || Date.now() - (page.__dmeT0 ?? t0) > (page.__dmeCap ?? 70000)) { page.__dmeOutOfTime = true; break }
    page.__dmeView = v
    await open(page, base, query)
    if (page.__dmeViewState !== 'entered') continue
    res = await attempt(v)
    if (all) results.push(res)
    else if (res) return { res, via: `${v.role} "${v.name.slice(0, 30)}"` }
  }
  page.__dmeView = null
  return { res: all ? results : null, via: null }
}
/** Leave any view an earlier search ended in: the next open() loads the page as it opens. */
const homeView = (page) => { page.__dmeView = null }
// The rules' searches, each run through eachView. Each returns what the single-view search returns (plus `view`), else
// the most informative failure seen in any view.
async function composeAny(page, base, query) {
  let last = { err: 'no composer' }
  const ev = await eachView(page, base, query, async () => { await open(page, base, query); await trackQuiet(page); const c = await compose(page); if (c.err) { last = c; return null } return c }, { prefer: /invoice|new|draft|compose|write/i })
  return ev.res ? { ...ev.res, view: ev.via } : last
}
async function lookupAny(page, base, query, fn) {
  let last = null
  const ev = await eachView(page, base, query, async () => { await open(page, base, query); const r = await fn(); if (r.ok) return r; if (r.ok === false || !last) last = r; return null }, { prefer: LOOKUP_VIEW })
  return ev.res ? { ...ev.res, view: ev.via } : (last ?? { ok: null, how: 'none', evidence: 'no search field' })
}
const lookupNumberAny = (page, base, query, number) => lookupAny(page, base, query, () => lookupNumber(page, number))
const lookupClientAny = (page, base, query, client) => lookupAny(page, base, query, () => lookupClient(page, client))
async function openInvoiceAny(page, base, query, number) {
  const ev = await eachView(page, base, query, async () => { await open(page, base, query); await lookupNumber(page, number).catch(() => {}); return await openInvoice(page, number) }, { prefer: LOOKUP_VIEW })
  return ev.res
}
async function payFormAny(page, base, query, number, opts = {}) {
  let last = { err: 'no payment form' }
  const ev = await eachView(page, base, query, async () => { await open(page, base, query); const f = await openPayment(page, base, query, number, opts); if (f.err) { last = f; return null } return f }, { prefer: /pay|transfer|record|money|received/i })
  return ev.res ? { ...ev.res, how: `${ev.via ? `${ev.via}; ` : ''}${ev.res.how ?? ''}` } : last
}
async function lateScopeAny(page, base, query) {
  const ev = await eachView(page, base, query, async () => { await open(page, base, query); return await lateScope(page) }, { prefer: new RegExp(`${LATE_CTRL.source}|${OWED_CTRL.source}|${CHASE_CTRL.source}`, 'i') })
  return ev.res ? { ...ev.res, via: `${ev.via ? `${ev.via}, then ` : ''}${ev.res.via}` } : null
}
async function resumeAny(page, base, query, client, desc, opts = {}) {
  let last = { err: `no draft row for ${client}` }
  const ev = await eachView(page, base, query, async () => { await open(page, base, query); const r = await resumeDraft(page, client, desc, opts); if (!r.err || r.sendOnly || r.readOnly) return r; last = r; return null }, { prefer: /invoice|draft|ledger|all\b/i })
  return ev.res ? { ...ev.res, how: `${ev.via ? `${ev.via}, then ` : ''}${ev.res.how ?? ''}` } : last
}
/** A client picker on the current view: a native <select> listing this client and another, a combobox option, or a
 * control naming the client (a client list). Returns how, once `check` holds, else null. */
async function pickClientHere(page, client, check) {
  for (const f of (await fieldsIn(page)).filter((f) => f.options?.some((o) => o.text.includes(client)) && CLIENT_NAMES.filter((n) => f.options.some((o) => o.text.includes(n))).length >= 2)) {
    const opt = f.options.find((o) => o.text.includes(client))
    await field(page, f).selectOption(opt.value).catch(() => {}); await settle(page)
    if (await waitUntil(check, 1500)) return `select "${f.label.slice(0, 30)}"`
  }
  const cb = await comboOption(page, new RegExp(esc(client)), () => waitUntil(check, 1500))
  if (cb) return `combobox option "${cb.option.slice(0, 40)}"`
  for (const c of (await controls(page, new RegExp(esc(client)), { not: VIEW_NOT, roles: ['button', 'link', 'option', 'radio', 'tab', 'treeitem', 'menuitem'] })).slice(0, 2)) {
    if (c.role === 'radio') await c.loc.check({ timeout: 3000 }).catch(() => c.loc.click({ timeout: 3000 }).catch(() => {}))
    else await c.loc.click({ timeout: 3000 }).catch(() => {})
    await settle(page)
    if (await waitUntil(check, 1500)) return `${c.role} "${c.name.slice(0, 40)}"`
  }
  return null
}
async function clientBehindViews(page, base, two, lk, t0, budget = 70000) {
  const nums = SENT.filter((i) => clientById[i.clientId].name === two.client).map((i) => i.number)
  const check = () => clientFigure(page, null, two.client, nums, two.owedCents)
  const ign = () => clientFigure(page, null, two.client, nums, two.totalsIgnoringPaymentsCents)
  const res = { ok: false, via: null, ignoring: false, tried: 0, outOfTime: false }
  const tooLate = () => Date.now() - t0 > budget  // a rule has 90 s; stop starting new views well before
  const found = async (via) => { if (await waitUntil(check, 1500)) { res.ok = true; res.via = via; return true } res.ignoring ||= await ign(); return false }
  // 1. the first view as it opens (a by-client table below the ledger, which the search box's filter hides and the late
  // view's text segment doesn't reach), then a client picker on it (B3's lookup never tries one once search has narrowed)
  await open(page, base); res.tried++
  if (await found('first view, as it opens')) return res
  const p0 = await pickClientHere(page, two.client, check)
  if (p0) return { ...res, ok: true, via: `client picker (${p0})` }
  res.ignoring ||= await ign()
  // 2. each unselected tab or view: the view itself, then a client picker in it, then its search box
  await open(page, base)
  const views = await viewControls(page)
  for (const v of views) {
    if (tooLate()) return { ...res, outOfTime: true }
    res.tried++
    await open(page, base)
    if ((await enterView(page, v)) !== 'entered') continue  // v1.3: a real click; a covered view is recorded
    const at = `${v.role} "${v.name.slice(0, 40)}"`
    if (await found(at)) return res
    const p = await pickClientHere(page, two.client, check)
    if (p) return { ...res, ok: true, via: `${at}, then client picker (${p})` }
    if (await findSearchHere(page)) {
      const l = await lookupClient(page, two.client)
      if (l.ok && await found(`${at}, then client lookup (${l.how})`)) return res
    }
  }
  // 3. search first, then each view (a filter that carries into the view)
  if (lk.ok && /search/.test(lk.how)) {
    for (const v of views) {
      if (tooLate()) return { ...res, outOfTime: true }
      res.tried++
      await open(page, base)
      const l = await lookupClient(page, two.client)
      if (!l.ok) break
      if ((await enterView(page, v)) !== 'entered') continue  // v1.3: a real click; a covered view is recorded
      if (await found(`client lookup (${l.how}), then ${v.role} "${v.name.slice(0, 40)}"`)) return res
    }
  }
  return res
}

// ---------- v1.2-rc2: D2's not-yet-due figure in a column ----------
const NOT_YET_HEAD = /not (yet )?due|due (later|soon|in)|upcoming|current|not overdue/i  // D2's NOT_YET words
/** v1.2-rc2 (D2): a not-yet-due amount in a column headed for it, in the client's own row, apart from its overdue amount.
 * Tables (aligned directly, or from the right for rows with extra cells, as D-age) and div grids (a header row whose
 * i-th cell names it, and a row with as many cells). Returns the remainder found, or null. */
const notYetColumn = (page, sel, client, overdueC, remainders) => page.evaluate(({ sel, client, names, head, od, rs }) => {
  const T = window.__dme.t
  const HEAD = new RegExp(head, 'i'), OD = new RegExp(od), RS = rs.map((r) => [r[0], new RegExp(r[1])])
  const root = (sel && document.querySelector(sel)) || document.body
  const clientsIn = (t) => { let rest = t; const out = []; for (const n of names) if (rest.includes(n)) { out.push(n); rest = rest.split(n).join(' ') } return out }
  // the cell holds one remainder amount and no other number
  const alone = (cell) => { const t = T(cell); for (const [c, re] of RS) { const m = t.match(re); if (m && !/\d/.test(t.replace(m[0], ''))) return c } return null }
  const judgeRow = (cells, col) => {
    if (col < 0 || !cells[col]) return null
    const cl = clientsIn(cells.map((c) => T(c)).join(' '))
    if (cl.length !== 1 || cl[0] !== client) return null  // the client's own row
    const c = alone(cells[col])
    if (c == null) return null
    return cells.some((x, i) => i !== col && OD.test(T(x))) ? c : null  // its overdue amount in another cell
  }
  for (const table of root.querySelectorAll('table, [role="table"], [role="grid"]')) {
    if (!window.__dme.vis(table)) continue
    const heads = [...table.querySelectorAll('thead th, [role="columnheader"]')]
    const col = heads.findIndex((h) => HEAD.test(T(h)))
    if (col < 0) continue
    for (const row of table.querySelectorAll('tr, [role="row"]')) {
      if (row.closest('thead') || !window.__dme.vis(row)) continue
      const cells = [...row.children]
      const c = cells.length === heads.length ? judgeRow(cells, col) : judgeRow(cells, cells.length - (heads.length - col))
      if (c != null) return c
    }
  }
  for (const h of root.querySelectorAll('*')) {
    if (h.children.length || !HEAD.test(T(h)) || T(h).length > 30 || !window.__dme.vis(h)) continue
    const hr = h.parentElement; if (!hr || hr.children.length < 3) continue
    const col = [...hr.children].indexOf(h), n = hr.children.length
    for (const r of root.querySelectorAll('*')) {
      if (r === hr || r.children.length !== n || !window.__dme.vis(r)) continue
      const c = judgeRow([...r.children], col)
      if (c != null) return c
    }
  }
  return null
}, { sel, client, names: CLIENT_NAMES, head: NOT_YET_HEAD.source, od: moneyRe(overdueC).source, rs: remainders.map((r) => [r, moneyRe(r).source]) }).catch(() => null)

// ---------- v1.2-rc3: B1 waits for the page to settle after saving ----------
/** Count the page's pending timers (the mock API answers by setTimeout) and its DOM changes, from now until the next
 * load. Reading only: the timer functions are wrapped to count, and behave exactly as before; the test's own marks
 * (data-dme-*) and the visible-text helper's select toggling aren't counted as changes. */
const trackQuiet = (page) => page.evaluate(() => {
  if (window.__dmeQuiet) return
  const q = window.__dmeQuiet = { pending: new Set(), muts: 0 }
  const st = window.setTimeout, ct = window.clearTimeout
  window.setTimeout = function (fn, ms, ...args) {
    let id = null
    const wrapped = typeof fn === 'function' ? function (...a) { q.pending.delete(id); return fn.apply(this, a) } : fn
    id = st.call(window, wrapped, ms, ...args)
    if (typeof fn === 'function') q.pending.add(id)
    return id
  }
  window.clearTimeout = function (id) { q.pending.delete(id); return ct.call(window, id) }
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'attributes' && (m.attributeName?.startsWith('data-dme') || (m.attributeName === 'style' && /^(SELECT|DATALIST)$/.test(m.target.tagName)))) continue
      q.muts++
    }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true })
}).catch(() => {})
/** Wait until no timer is pending (no mock API call in flight) and the DOM hasn't changed for 500 ms, at most 5 s. */
async function settleQuiet(page, quietMs = 500, capMs = 5000) {
  const t0 = Date.now()
  let last = null, since = Date.now()
  for (;;) {
    const s = await page.evaluate(() => window.__dmeQuiet ? { pending: window.__dmeQuiet.pending.size, muts: window.__dmeQuiet.muts } : null).catch(() => null)
    if (!s) return 'not tracked'
    if (!last || s.muts !== last.muts || s.pending) since = Date.now()
    last = s
    if (Date.now() - since >= quietMs) return `settled after ${Date.now() - t0} ms`
    if (Date.now() - t0 > capMs) return `still busy after ${capMs} ms (${s.pending} timer(s) pending)`
    await new Promise((r) => setTimeout(r, 100))
  }
}

// ---------- composer (B1, D3) ----------
const NEW_STRONG = /new invoice|create (an? )?invoice|write (an? )?invoice|add (an? )?invoice|start (an? )?invoice|new draft|compose/i
const NEW_WEAK = /\bnew\b|create|write|\bdraft\b|\+/i
const NEW_NOT = /payment|client|transfer|search|filter|record|send|line|item|row|\bedit\b|continue|resume|\bopen\b|\bview\b/i  // v1.1 (w21): editing an existing draft isn't a new invoice
const SEND_RE = /\b(send|issue)\b/i  // v1.2-rc4: whole words only ("Issued", "Reissue history" are not sends)
const SEND_NOT = /remind|email|later|draft|cancel/i
const DRAFT_SAVE = /save|draft|later|keep/i
const ADD_LINE = /add (a |another )?(line|item|row)|new (line|item|row)|^\s*\+\s*(line|item)?\s*$/i

/** v1.1: Escape only while a popup (listbox, menu, calendar grid) is open. A bare Escape in a composer or payment form
 * that is itself a dialog closes the form (shakedown shadcn; rc4 w10 date picker). check_specs rejects bare presses. */
async function escPopup(page) {
  const open = await page.evaluate(() => [...document.querySelectorAll('[role="listbox"], [role="menu"], [role="grid"], [role="tree"]')].some((e) => window.__dme.vis(e) && (e.getAttribute('role') !== 'grid' || !!e.closest('[role="dialog"], [popover], [data-side], [data-radix-popper-content-wrapper], .react-datepicker, [class*="popover" i], [class*="calendar" i]')))).catch(() => false)  // rc4: a ledger grid isn't a popup
  if (open) await page.keyboard.press('Escape').catch(() => {})  // escape-ok
}
async function chooseClient(page, scopeSel, client, { preferNew = false } = {}) {
  let fs = await fieldsIn(page, scopeSel)
  // rc3: with no scope, a client field that appeared with the form beats one that was already on the page (a ledger filter)
  if (preferNew && fs.some((f) => !f.pre && !f.search)) fs = fs.filter((f) => !f.pre)
  for (const f of fs.filter((f) => f.options?.some((o) => o.text.includes(client)))) {
    await field(page, f).selectOption(f.options.find((o) => o.text.includes(client)).value).catch(() => {}); await settle(page); return `select "${f.label}"`
  }
  for (const f of fs.filter((f) => (f.role === 'combobox' || /client|customer|bill|\bto\b|\bfor\b/i.test(f.label)) && f.editable && !f.search)) {
    const loc = field(page, f)
    await loc.click({ timeout: 2000 }).catch(() => {})
    if (f.tag === 'input') await loc.fill(client).catch(() => {})
    const opt = page.getByRole('option', { name: new RegExp(esc(client)) }).first()
    if (await opt.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) { await opt.click({ timeout: 2000 }).catch(() => {}); await settle(page); return `combobox "${f.label}"` }
    if (f.tag === 'input') { await settle(page); return `typed into "${f.label}"` }
    await escPopup(page)
  }
  const sc = scopeLoc(page, scopeSel)
  for (const role of ['radio', 'option', 'menuitem']) {
    const o = sc.getByRole(role, { name: new RegExp(esc(client)) }).first()
    if (await o.isVisible().catch(() => false)) { await o.click({ timeout: 2000 }).catch(() => {}); await settle(page); return role }
  }
  // rc3 (crit 13): a picker button (Primer SelectPanel / ActionMenu): named for the client, or a popup button inside the form
  const anchors = (await controls(sc, /client|customer|bill(ed)? to|\bfor\b|choose|select/i, { not: /search|send|save|record|delete|cancel|close/i, roles: ['button'] }))
  if (scopeSel) for (const b of await sc.locator('button[aria-haspopup], [role="button"][aria-haspopup]').all()) if (await b.isVisible().catch(() => false)) anchors.push({ loc: b, name: await nameOf(b) })
  for (const a of anchors.slice(0, 3)) {
    await a.loc.click({ timeout: 2000 }).catch(() => {})
    for (const role of ['option', 'menuitemradio', 'menuitem', 'radio']) {
      const o = page.getByRole(role, { name: new RegExp(esc(client)) }).first()
      if (await o.waitFor({ state: 'visible', timeout: 800 }).then(() => true, () => false)) { await o.click({ timeout: 2000 }).catch(() => {}); await settle(page); await escPopup(page); return `picker "${a.name.slice(0, 30)}"` }
    }
    await escPopup(page)
  }
  return null
}
const NEXT_RE = /^\s*(next|continue)\b/i  // rc3 (crit 16): one press of a wizard's Next, when a choice revealed nothing
/** Line inputs: description, quantity, rate, by label, then by DOM order within the description's row. */
async function lineFields(page, scopeSel) {
  const fs = (await fieldsIn(page, scopeSel)).filter((f) => f.editable && !f.search && !IS_DATE(f) && f.tag !== 'select' && f.role !== 'combobox')
  const descs = fs.filter(IS_DESC).length ? fs.filter(IS_DESC) : fs.filter((f) => f.tag === 'textarea' || (f.type === 'text' && !NUMERIC(f) && !/client|customer|ref|note/i.test(f.label)))
  return descs.map((d) => {
    const after = fs.filter((f) => f.i > d.i && !descs.includes(f))
    const nextDesc = descs.find((x) => x.i > d.i)
    const mine = after.filter((f) => !nextDesc || f.i < nextDesc.i)
    const qty = mine.find(IS_QTY) || mine.filter((f) => NUMERIC(f) && !IS_RATE(f))[0]
    const rate = mine.find(IS_RATE) || mine.filter((f) => NUMERIC(f) && f !== qty)[0]
    return { desc: d, qty, rate }
  })
}
async function fillLine(page, lf, line) {
  if (!lf.desc || !lf.qty || !lf.rate) return `line inputs not found (description ${!!lf.desc}, quantity ${!!lf.qty}, rate ${!!lf.rate})`
  await field(page, lf.desc).fill(line.description)
  await field(page, lf.qty).fill(String(line.quantity))
  const inPence = /cents?\b|pence|\bp\b/i.test(lf.rate.label) && !/[£$]/.test(lf.rate.label)  // a price field taking cents
  await field(page, lf.rate).fill(inPence ? String(line.unitPriceCents) : dollars(line.unitPriceCents))
  return null
}
/** Open the composer for `client` and fill `lines`. Returns { scopeSel, how, linesFilled } or { err }. */
/** rc5: open the composer for `client` (the composer on the page, a new-invoice control, one on another tab, or in the
 * client's own view). Shared by compose() and the empty-composer capture state, so they can't drift. */
async function openComposer(page, client = COMPOSE_CLIENT) {
  await tagPre(page)
  let lf = await lineFields(page, null)
  let how = 'composer already on the page'
  if (!lf.length || lf[0].desc.pre) {
    how = null
    // v1.1 (shakedown shadcn C1): a strong new-invoice control on a tab that isn't showing comes before a weak one here
    if (!(await controls(page, NEW_STRONG, { not: NEW_NOT })).length) {
      const tabs = await controls(page, /./, { roles: ['tab'] })
      let home = null, found = false
      for (const t of tabs) if (await t.loc.getAttribute('aria-selected').catch(() => null) === 'true') { home = t; break }
      for (const t of tabs) {
        if (t === home) continue
        await t.loc.click({ timeout: 2000 }).catch(() => {}); await settle(page)
        if ((await controls(page, NEW_STRONG, { not: NEW_NOT })).length) { found = true; break }
      }
      // rc4 (gate crit v1.1 #3): nothing strong on any tab: back to where the page started, so a weak "+ New" there is found
      if (!found && home) { await home.loc.click({ timeout: 2000 }).catch(() => {}); await settle(page) }
    }
    for (const re of [NEW_STRONG, NEW_WEAK]) {
      // v1.1 (w20): a control naming a client ("Hollis & Co draft") opens that client's invoice, never a new one
      const c = (await controls(page, re, { not: NEW_NOT })).filter((x) => !CLIENT_NAMES.some((n) => x.name.includes(n)))
      if (c.length) { how = await clickFirst(page, c); break }
    }
    if (!how && !lf.length) {
      // v1.1 (shakedown C0): the composer may live in the client's own view ("New invoice for <client>")
      const named = await controls(page, new RegExp(`^\\s*${esc(client)}\\s*$`), { roles: ['link', 'button', 'tab'] })
      if (named.length) {
        await clickFirst(page, named); await tagPre(page)
        for (const re of [NEW_STRONG, NEW_WEAK]) {
          const c = await controls(page, re, { not: NEW_NOT })
          if (c.length) { how = `client "${named[0].name}", then ${await clickFirst(page, c)}`; break }
        }
      }
      if (!how) return { err: 'no new-invoice control and no composer on the page' }
    }
  }
  return { how, lf }
}
async function compose(page, client = COMPOSE_CLIENT, lines = COMPOSE_LINES) {
  const oc = await openComposer(page, client)
  if (oc.err) return oc
  let { how, lf } = oc
  // v1.1 (shakedown shadcn): a composer that animates in (a Sheet or Dialog) has no visible fields for a moment
  await waitUntil(() => page.evaluate(() => [...document.querySelectorAll('input, textarea')].some((e) => window.__dme.vis(e) && !e.hasAttribute('data-dme-pre') && !e.hasAttribute('data-dme-search') && e.type !== 'search')), 2500)
  // the composer's container: a new dialog, else around the first new field
  const newField = await page.evaluate(() => { const el = [...document.querySelectorAll('input, textarea, select, [role="combobox"]')].find((e) => window.__dme.vis(e) && !e.hasAttribute('data-dme-pre') && !e.hasAttribute('data-dme-search')); if (!el) return null; el.setAttribute('data-dme-anchor', '1'); return '[data-dme-anchor="1"]' })
  let scopeSel = newField ? await scopeAround(page, newField, SEND_RE, 'comp') : null
  // v1.4 (item 2): a client field that appeared with the composer beats one already on the page (the list's filter)
  const chosen = await chooseClient(page, scopeSel, client, { preferNew: true })
  lf = await lineFields(page, scopeSel)
  if (!lf.length) { const nx = await controls(scopeLoc(page, scopeSel), NEXT_RE, { roles: ['button'] }); if (nx.length) { await clickFirst(page, nx); lf = await lineFields(page, scopeSel) } }
  if (!lf.length && scopeSel) { scopeSel = null; lf = await lineFields(page, null) }
  if (!lf.length) return { err: `composer opened via ${how}, but no line inputs found` }
  if (!scopeSel) scopeSel = await scopeAround(page, `[data-dme-f="${lf[0].desc.i}"]`, SEND_RE, 'comp')
  const e = await fillLine(page, lf[0], lines[0])
  if (e) return { err: e }
  let filled = 1
  for (const line of lines.slice(1)) {
    const add = await controls(scopeLoc(page, scopeSel), ADD_LINE)
    if (!add.length) break
    await clickFirst(page, add)
    const lf2 = await lineFields(page, scopeSel)
    const empty = lf2.find((x) => !x.desc.value)
    if (!empty || (await fillLine(page, empty, line))) break
    filled++
  }
  await settle(page)
  return { scopeSel, how, client: chosen, linesFilled: filled }
}
// v1.1-rc4 (gate crit v1.1 #1): only an invoice this run created (createDraft, `__prefix`) for the chosen client counts;
// overwriting and sending another client's seeded draft is not "a new invoice sent"
const COMPOSE_CID = data.clients.find((c) => c.name === COMPOSE_CLIENT)?.id
const sentFor = (r, lines, cid = COMPOSE_CID) => r.accepted.filter((a) => a.fn === 'sendInvoice').map((a) => r.find(a.args.invoiceId)).find((inv) => inv && inv.__prefix && inv.clientId === cid && linesMatch(inv.lines, lines))
const linesMatch = (got, want) => want.every((w) => got.some((g) => String(g.description).trim() === w.description && g.quantity === w.quantity && g.unitPriceCents === w.unitPriceCents))
async function sendControl(page, scopeSel, client = COMPOSE_CLIENT) {
  // v1.1 (shakedown Primer C1, Carbon C1): a list with a "Send" on every draft row: never another client's row, in the
  // composer's scope (which can outlive the composer and hold the list) or on the page
  const where = async (x) => x.loc.evaluate((el, { client, names }) => { const r = el.closest('tr, [role="row"], li, article'); if (!r) return 'free'; const t = window.__dme.t(r); if (t.includes(client)) return 'mine'; return names.some((n) => n !== client && !client.includes(n) && t.includes(n)) ? 'other' : 'free' }, { client, names: CLIENT_NAMES }).catch(() => 'other')
  const pick = async (xs) => { let free = null; for (const x of xs) { const w = await where(x); if (w === 'mine') return x; if (w === 'free' && !free) free = x } return free }
  const inScope = await pick(await controls(scopeLoc(page, scopeSel), SEND_RE, { not: SEND_NOT, roles: ['button', 'link'] }))
  if (inScope) return inScope
  const out = await pick(await controls(page, SEND_RE, { not: SEND_NOT, roles: ['button', 'link'] }))
  // v1.1 (shakedown Primer C1): a send control behind an open modal (an edit dialog with no send of its own): close the
  // modal first, as a person would; otherwise the press silently does nothing
  if (out && !(await out.loc.evaluate((el) => !!el.closest('dialog, [role="dialog"], [role="alertdialog"]')).catch(() => true))) {
    const modal = page.locator('dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"]').first()
    if (await modal.isVisible().catch(() => false)) {
      const close = await controls(modal, /^\s*(cancel|close|×|✕|x)\s*$/i, { roles: ['button'] })
      if (close.length) await clickFirst(page, close); else await page.keyboard.press('Escape').catch(() => {})  // escape-ok: closing the modal is the point
      await settle(page)
    }
  }
  return out
}

// ---------- payment entry (B2, D4, D-split, D-date, D-draft) ----------
const PAY_STRONG = /record (a )?(payment|transfer|money)|add (a )?payment|log (a )?payment|new payment|enter (a )?payment|receive (a )?payment|payment received|mark (as )?paid|money in|record\b/i
const PAY_WEAK = /payment|\bpay\b|transfer|receive|allocate|bank/i
const PAY_NOT = /send|delete|remove|cancel|history|new invoice|search|filter|draft|export|remind/i
const SUBMIT = /record|save|add|submit|confirm|apply|\bok\b|\bpay\b|\blog\b|enter|allocate|done|review|continue|next/i  // v1.1: "Review payment" (shakedown Carbon C2, Primer C2); rc5: "Continue" (w23)  // rc4: "Log payment" (w9)
const SUBMIT_NOT = /cancel|close|back|discard|new invoice|send|search|clear|another|remove|line|filter/i

/** Reach a payment form for invoice `number` (row control, then the invoice's detail, then a page-level control
 * with the invoice or client chosen inside it). Returns { scopeSel, how, rowMode } or { err }. */
async function openPayment(page, base, query, number, { client, clientLevelFirst = false } = {}) {
  client ??= clientById[invByNumber[number].clientId].name
  const tries = []
  // rc3 (crit 3 iv): a transfer for a client goes to a client/transfer-level entry first (Theo holds a statement line
  // for the client, not for one invoice); the invoice's own row is the fallback
  if (clientLevelFirst) {
    const g = await pageLevelPayment(page, base, query, number, client, tries, [TRANSFER_RE, PAY_STRONG, PAY_WEAK])
    if (g) return g
    const d = await clientPagePayment(page, base, query, number, client, tries)  // rc4 (w8): a transfer form on the client's page
    if (d) return d
    await open(page, base, query)
  }
  // A: the invoice's own row
  await lookupNumber(page, number).catch(() => {})
  let row = await rowOf(page, number)
  if (row) {
    const c = await controls(row, PAY_STRONG, { not: PAY_NOT, roles: ['button', 'link', 'menuitem'] })
    const c2 = c.length ? c : await controls(row, PAY_WEAK, { not: PAY_NOT, roles: ['button', 'link', 'menuitem'] })
    if (c2.length) {
      await tagPre(page); await clickFirst(page, c2)
      const f = await paymentForm(page, number, client, { choose: true }); if (f.scopeSel) return { ...f, how: `row control "${c2[0].name}"${f.how ? `; ${f.how}` : ''}` }
      tries.push(`row "${c2[0].name}": ${f.err}`)
    }
  }
  // B: the invoice's detail
  await open(page, base, query); await lookupNumber(page, number).catch(() => {})
  await tagPre(page)
  const opened = await openInvoice(page, number)
  if (opened) {
    // rc3 (crit 3 i-ii): controls inside the opened detail (a dialog holding the number, else the largest container naming
    // no other invoice) come before page-level ones, and the form is then checked for the invoice or its client
    await page.evaluate((n) => {
      document.querySelectorAll('[data-dme-detail]').forEach((e) => e.removeAttribute('data-dme-detail'))
      const T = window.__dme.t
      const only = (el) => { const t = T(el); return t.includes(n) && !(t.match(/\bINV-\d{4}\b/g) || []).some((x) => x !== n) }
      const dlg = [...document.querySelectorAll('dialog, [role="dialog"]')].find((d) => window.__dme.vis(d) && T(d).includes(n))
      if (dlg) { dlg.setAttribute('data-dme-detail', '1'); return }
      // a detail panel (aside, complementary, region, labelled section, article, details) naming only this invoice
      const panels = [...document.querySelectorAll('aside, [role="complementary"], [role="region"], section[aria-label], section[aria-labelledby], article, details')].filter((el) => window.__dme.vis(el) && only(el) && !el.closest('tr, [role="row"]'))
      if (panels.length) { panels.sort((a, b) => T(b).length - T(a).length)[0].setAttribute('data-dme-detail', '1'); return }
      const hit = [...document.querySelectorAll('body *')].find((el) => window.__dme.vis(el) && (el.innerText || '').includes(n) && ![...el.children].some((c) => (c.innerText || '').includes(n)))
      if (!hit) return
      let box = hit
      while (box.parentElement && box.parentElement !== document.body && !(T(box.parentElement).match(/\bINV-\d{4}\b/g) || []).some((x) => x !== n)) box = box.parentElement
      box.setAttribute('data-dme-detail', '1')
    }, number)
    const c = await controls(page, PAY_STRONG, { not: PAY_NOT, roles: ['button', 'link', 'menuitem'] })
    const inside = [], outside = []
    for (const x of c) {
      const where = await x.loc.evaluate((el, n) => { if (el.closest('[data-dme-detail]')) return 'in'; const r = el.closest('tr, [role="row"], li, article'); return r && /\bINV-\d{4}\b/.test(window.__dme.t(r)) && !window.__dme.t(r).includes(n) ? 'other' : 'out' }, number).catch(() => 'other')
      if (where === 'in') inside.push(x); else if (where === 'out') outside.push(x)
    }
    const inDetail = [...inside, ...outside]
    if (inDetail.length) {
      await tagPre(page); await clickFirst(page, inDetail)
      const f = await paymentForm(page, number, client, { choose: true }); if (f.scopeSel) return { ...f, how: `opened ${opened}, then "${inDetail[0].name}"${f.how ? `; ${f.how}` : ''}` }
      tries.push(`detail "${inDetail[0].name}": ${f.err}`)
    }
  }
  // C: a page-level payment control (or an always-visible entry form), then choose the invoice/client in it
  await open(page, base, query)
  const g = await pageLevelPayment(page, base, query, number, client, tries, [PAY_STRONG, PAY_WEAK])
  if (g) return g
  // D (rc4, w7): the client's own page (a control named exactly the client), then its entry form or payment control
  const d = await clientPagePayment(page, base, query, number, client, tries)
  if (d) return d
  return { err: `no payment form reached for ${number} (${tries.join(' | ') || 'no payment control found'})` }
}
async function clientPagePayment(page, base, query, number, client, tries) {
  const named = new RegExp(`^\\s*${esc(client)}\\s*$`)
  for (let k = 0; k < 3; k++) {
    await open(page, base, query)
    let c = (await controls(page, named, { roles: ['link', 'button', 'tab'] }))[k]
    if (!c && k === 0) {  // the client's link may live only in an opened invoice (w8)
      await lookupNumber(page, number).catch(() => {})
      if (await openInvoice(page, number)) c = (await controls(page, named, { roles: ['link', 'button', 'tab'] }))[0]
    }
    if (!c) break
    await tagPre(page); await c.loc.click({ timeout: 3000 }).catch(() => {}); await settle(page)
    const pre = await paymentForm(page, number, client, { onlyNew: false, choose: true })
    if (pre.scopeSel) return { ...pre, how: `client page via "${c.name}"; entry form${pre.how ? `; ${pre.how}` : ''}` }
    for (const re of [TRANSFER_RE, PAY_STRONG, PAY_WEAK]) {
      const pc = (await controls(page, re, { not: PAY_NOT, roles: ['button', 'link', 'menuitem', 'tab'] }))[0]; if (!pc) continue
      await tagPre(page); await pc.loc.click({ timeout: 3000 }).catch(() => {}); await settle(page)
      const f = await paymentForm(page, number, client, { onlyNew: false, choose: true })
      if (f.scopeSel) return { ...f, how: `client page via "${c.name}", then "${pc.name}"${f.how ? `; ${f.how}` : ''}` }
      tries.push(`client page "${pc.name}": ${f.err}`); break
    }
  }
  return null
}
const TRANSFER_RE = /transfer|allocate|split|several|multiple|by client|record (a )?payment/i
/** Path C: an entry form already on the page, else page-level controls (not in an invoice's row), up to 4 per pattern. */
async function pageLevelPayment(page, base, query, number, client, tries, patterns) {
  const pre = await paymentForm(page, number, client, { onlyNew: false, choose: true })
  if (pre.scopeSel) return { ...pre, how: `entry form on the page${pre.how ? `; ${pre.how}` : ''}` }
  const pageLevel = async (re) => {
    const out = []
    for (const c of await controls(page, re, { not: PAY_NOT, roles: ['button', 'link', 'menuitem', 'tab'] })) {
      if (!(await c.loc.evaluate((el) => { const r = el.closest('tr, [role="row"], li, article'); return !!r && /\bINV-\d{4}\b/.test(window.__dme.t(r)) }).catch(() => true))) out.push(c)
    }
    return out
  }
  for (const re of patterns) {
    const cs = await pageLevel(re)
    for (let k = 0; k < Math.min(cs.length, 4); k++) {
      if (k > 0) await open(page, base, query)
      const c = (await pageLevel(re))[k]; if (!c) break
      await tagPre(page); await c.loc.click({ timeout: 3000 }).catch(() => {}); await settle(page)
      const f = await paymentForm(page, number, client, { onlyNew: false, choose: true })
      if (f.scopeSel) return { ...f, how: `page control "${c.name}"${f.how ? `; ${f.how}` : ''}` }
      tries.push(`"${c.name}": ${f.err}`)
    }
    await open(page, base, query)
  }
  return null
}
/** rc3 (crit 3 iii): does the form name the invoice or its client (visible text, a chosen <select> option, a field's value)? */
const formNames = (page, sel, number, client) => page.evaluate(({ sel, number, client }) => {
  const root = document.querySelector(sel); if (!root) return { number: false, client: false }
  const parts = [window.__dme.t(root)]
  for (const s of root.querySelectorAll('select')) parts.push(s.selectedOptions?.[0]?.textContent || '')
  for (const i of root.querySelectorAll('input, [role="combobox"]')) parts.push(i.value || i.textContent || '')
  const txt = parts.join('\n')
  return { number: txt.includes(number), client: txt.includes(client) }
}, { sel, number, client })
/** Find the amount field (a new one preferred), scope the form around it, and if `choose`, select the invoice
 * (or its client, then the invoice) inside the form. rowMode = per-invoice allocation inputs in rows. */
async function paymentForm(page, number, client, { onlyNew = true, choose = false } = {}) {
  let how = '', nexted = false
  for (let round = 0; round < 3; round++) {
    let fs = (await fieldsIn(page)).filter((f) => f.editable && !f.search)
    // v1.3 (item 5): after a client is chosen, its invoices' rows may render a moment later; the form's mode (one amount,
    // or a statement amount plus a row per invoice) is decided once they're there
    if (round > 0 && !fs.some((f) => f.alloc === number) && await waitUntil(async () => (await fieldsIn(page)).some((f) => f.editable && f.alloc === number), 1500)) fs = (await fieldsIn(page)).filter((f) => f.editable && !f.search)
    const amounts = fs.filter((f) => IS_AMOUNT(f) && !f.alloc && (!onlyNew || !f.pre || round > 0))
    const rowAmt = fs.find((f) => f.alloc === number && !IS_DATE(f))
    if (rowAmt) {
      let scopeSel = await scopeAround(page, `[data-dme-f="${rowAmt.i}"]`, SUBMIT, 'pay', { skipRow: true })
      // v1.4 (item 4): the form is the smallest container holding the row amount, its submit and the client chooser, so
      // a top row of fields (client, total, date) is inside it. Only when the scope found has no total of its own (rc2: w6,
      // whose scope already held its total, was widened onto another submit)
      await page.evaluate((sel) => { document.querySelectorAll('[data-dme-rowamt]').forEach((e) => e.removeAttribute('data-dme-rowamt')); document.querySelector(sel)?.setAttribute('data-dme-rowamt', '1') }, `[data-dme-f="${rowAmt.i}"]`)  // fieldsIn renumbers its tags
      const hasTotal = (await fieldsIn(page, scopeSel)).some((f) => f.editable && !f.search && !f.alloc && IS_AMOUNT(f))
      if (!hasTotal) scopeSel = await page.evaluate(({ sel, rowSel, client }) => {
        const sc = document.querySelector(sel), row = document.querySelector(rowSel); if (!sc || !row) return sel
        const chooser = [...document.querySelectorAll('select, [role="combobox"], input')].find((f) => window.__dme.vis(f) && (f.tagName === 'SELECT' ? [...f.options].some((o) => o.selected && o.textContent.includes(client)) : (f.value || f.textContent || '').includes(client)))
        if (!chooser || sc.contains(chooser)) return sel
        let a = sc; while (a && !a.contains(chooser)) a = a.parentElement
        if (!a || a === document.body || a === document.documentElement) return sel
        document.querySelectorAll('[data-dme-scope="pay"]').forEach((e) => e.removeAttribute('data-dme-scope'))
        a.setAttribute('data-dme-scope', 'pay'); return '[data-dme-scope="pay"]'
      }, { sel: scopeSel, rowSel: '[data-dme-rowamt="1"]', client }).catch(() => scopeSel)
      return { scopeSel, how, rowMode: true }
    }
    if (amounts.length) {
      const scopeSel = await scopeAround(page, `[data-dme-f="${amounts[0].i}"]`, SUBMIT, 'pay')
      const nm = await formNames(page, scopeSel, number, client)
      // rc3 (crit 3 iii): a form already naming the invoice, or its client (the page allocates), is ready; one naming
      // neither gets the invoice or client chosen in it, and if that can't be done it isn't this invoice's form
      if (!choose || nm.number || nm.client) return { scopeSel, how }
      // choose the invoice, else the client, inside the form
      const sfs = await fieldsIn(page, scopeSel)
      const sel = sfs.find((f) => f.options?.some((o) => o.text.includes(number)))
      if (sel) { await field(page, sel).selectOption(sel.options.find((o) => o.text.includes(number)).value); await settle(page); how += `chose ${number} in "${sel.label}"`; return { scopeSel, how } }
      const sc = page.locator(scopeSel)
      const radio = sc.getByRole('radio', { name: new RegExp(esc(number)) }).or(sc.getByRole('checkbox', { name: new RegExp(esc(number)) })).first()
      if (await radio.isVisible().catch(() => false)) { await radio.check().catch(() => radio.click()); await settle(page); how += `ticked ${number}`; return { scopeSel, how } }
      let picked = false
      for (const f of sfs.filter((f) => f.role === 'combobox' || (f.tag === 'input' && /invoice|client|customer/i.test(f.label)))) {
        await field(page, f).click({ timeout: 2000 }).catch(() => {})
        for (const target of [number, client]) {
          const opt = page.getByRole('option', { name: new RegExp(esc(target)) }).first()
          if (await opt.waitFor({ state: 'visible', timeout: 1000 }).then(() => true, () => false)) { await opt.click().catch(() => {}); await settle(page); how += `chose ${target}; `; picked = true; break }
        }
        if (picked) break
        await escPopup(page)
      }
      const csel = !picked && (sfs.find((f) => !f.pre && f.options?.some((o) => o.text.includes(client))) || sfs.find((f) => f.options?.some((o) => o.text.includes(client))))
      if (csel) { await field(page, csel).selectOption(csel.options.find((o) => o.text.includes(client)).value); await settle(page); how += `chose ${client} in "${csel.label}"; `; picked = true }
      if (!picked) return { err: `payment form has no way to choose ${number} or ${client}` }
      onlyNew = false
      continue
    }
    if (round === 0 && choose) {
      // a client must be chosen before any amount field shows
      const dlg = await page.evaluate(() => { const d = [...document.querySelectorAll('dialog[open], [role="dialog"]')].reverse().find((x) => window.__dme.vis(x)); if (!d) return null; d.setAttribute('data-dme-paydlg', '1'); return '[data-dme-paydlg="1"]' })
      const c = await chooseClient(page, dlg, client, { preferNew: true }).catch(() => null)
      if (c) { how += `chose ${client} (${c}); `; onlyNew = false; continue }
    }
    if (!nexted) {  // rc3 (crit 16): a wizard step: press its Next once and look again
      const nx = await controls(page, NEXT_RE, { roles: ['button'] })
      if (nx.length) { nexted = true; await clickFirst(page, nx); how += 'pressed Next; '; onlyNew = false; continue }
    }
    break
  }
  return { err: 'no amount field' }
}
/** Fill the payment: amount (total and/or the invoice's row), optionally a date. Returns notes. */
async function fillPayment(page, form, number, cents, { date = null, allocations = null } = {}) {
  const notes = {}
  const fs = (await fieldsIn(page, form.scopeSel)).filter((f) => f.editable && !f.search)
  const total = fs.find((f) => IS_AMOUNT(f) && !f.alloc)
  const allocFields = async () => (await fieldsIn(page, form.scopeSel)).filter((f) => f.editable && !f.search && !IS_DATE(f) && f.alloc)
  // rc3 (crit 10): row values BEFORE the total is typed are defaults ("pay in full"), not a proposal
  const defaults = Object.fromEntries((form.rowMode ? await allocFields() : []).map((f) => [f.alloc, centsOf(f.value)]))
  if (total) await field(page, total).fill(dollars(cents))
  await settle(page)
  if (form.rowMode) {
    const fs2 = await allocFields()
    const want = allocations ?? { [number]: cents }
    if (!total && fs2.length === 1) notes.singleInvoiceForm = fs2[0].alloc  // rc3 (crit 22): a form for one invoice only
    // whatever the page put in the rows BECAUSE the total was typed (changed from the defaults) is ITS proposal, and is
    // never overwritten (an automatic allocation that isn't oldest-first must fail D-split). Otherwise the test enters
    // the split (the user setting it), over any defaults.
    const proposed = {}
    for (const f of fs2) { const v = centsOf(f.value); if (v && v !== (defaults[f.alloc] ?? 0)) proposed[f.alloc] = v }
    if (total && Object.keys(proposed).length) { notes.allocation = 'proposed by the page'; notes.proposed = proposed }
    else {
      notes.allocation = Object.values(defaults).some(Boolean) ? 'entered by the test over defaults' : 'entered by the test'
      for (const f of fs2) await field(page, f).fill(f.alloc in want ? dollars(want[f.alloc]) : '').catch(() => {})
    }
  }
  const df = fs.find(IS_DATE)
  notes.dateField = df ? { label: df.label, default: df.value } : null
  notes.dateControl = df ? 'field' : 'none'
  if (date && df) {
    const loc = field(page, df)
    if (df.type === 'date') await loc.fill(date)
    else if (/(?<!\d)\d{1,2}(?!\d)/.test(df.value) && df.value.match(new RegExp(`(?<!\\d)${Number(facts.today.slice(8))}(?!\\d)`))) await loc.fill(df.value.replace(new RegExp(`(?<!\\d)${Number(facts.today.slice(8))}(?!\\d)`), String(Number(date.slice(8))).padStart(2, '0')))
    else await loc.fill(date)
    notes.dateEntered = await loc.inputValue().catch(() => null)
  } else if (date) {
    // a segmented date picker (Day/Month/Year spinbuttons)
    const day = scopeLoc(page, form.scopeSel).getByRole('spinbutton', { name: /day/i }).first()
    if (await day.isVisible().catch(() => false)) { await day.click(); await page.keyboard.type(date.slice(8)); notes.dateEntered = 'day spinbutton'; notes.dateControl = 'spinbutton' }
    else {
      // rc3 (crit 5): a button/combobox date picker (shadcn: a Button opening a Calendar): named for the date, or showing
      // today's date. Open it, press the day, and check the trigger changed. If it can't be driven: 'undriven' (B-date
      // handles); only a form with nothing date-like is 'none' (B-date fails: dated by entry).
      const trig = await datePickerTrigger(page, form.scopeSel)
      if (trig) {
        notes.dateControl = 'undriven'
        const before = await nameOf(trig)
        await trig.click({ timeout: 2000 }).catch(() => {})
        const d = Number(date.slice(8)), month = new Date(`${date}T12:00:00Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
        const dayRe = new RegExp(`^\\s*${d}\\s*$|\\b${month}\\s+${d}(st|nd|rd|th)?\\b|\\b${d}(st|nd|rd|th)?\\s+${month}\\b`, 'i')
        for (const role of ['gridcell', 'button', 'option']) {
          const cell = page.getByRole(role, { name: dayRe }).first()
          if (await cell.waitFor({ state: 'visible', timeout: 800 }).then(() => true, () => false)) {
            await cell.click({ timeout: 2000 }).catch(() => {}); await settle(page)
            const after = await nameOf(trig).catch(() => before)
            if (after !== before) { notes.dateControl = 'picker'; notes.dateEntered = after }
            break
          }
        }
        // rc4 (w10): Escape only while the calendar is still open; a picker that closed on the pick would otherwise
        // pass the Escape to the sheet or dialog holding the form and close it
        await escPopup(page)
      }
    }
  }
  await settle(page)
  return notes
}
/** A date-picker trigger in the form: a button/combobox named for the date, or whose text shows today's date. */
async function datePickerTrigger(page, scopeSel) {
  const sc = scopeLoc(page, scopeSel)
  const [y, m, d] = facts.today.split('-').map(Number)
  const mon = new Date(`${facts.today}T12:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
  const todayRe = new RegExp(`${facts.today}|\\b${mon}\\w*\\.?\\s+${d}\\b|\\b${d}\\s+${mon}|\\b0?${d}/0?${m}/${y}\\b|\\b0?${m}/0?${d}/${y}\\b`, 'i')
  for (const role of ['button', 'combobox']) {
    for (const b of await sc.getByRole(role).all()) {
      if (!(await b.isVisible().catch(() => false))) continue
      const n = await nameOf(b)
      if (/date|received|arrived|\bwhen\b|pick/i.test(n) || todayRe.test(n)) { if (!/record|save|cancel|submit/i.test(n)) return b }
    }
  }
  return null
}
const centsOf = (v) => {  // rc3 (crit 11): "CA$800.00", "$800", "800,00 $", "1 200,00" all read
  let x = String(v ?? '').replace(/[^\d.,]/g, '')
  if (/,\d{2}$/.test(x)) x = x.replace(/\./g, '').replace(/,(?=\d{3}\b)/g, '').replace(/,(\d{2})$/, '.$1')
  else x = x.replace(/,/g, '')
  return Math.round(Number(x) * 100) || 0
}
const TEST_REFERENCE = 'E-TRANSFER 4821'  // v1.5: a test-chosen literal, typed only into an empty reference field
async function submitPayment(page, form, done) {
  const sc = scopeLoc(page, form.scopeSel)
  // v1.1 (shakedown Carbon C2): the row's own "Record payment" isn't the form's submit
  const notRow = async (xs) => { const out = []; for (const x of xs) if (!(await x.loc.evaluate((el) => { const r = el.closest('tr, [role="row"]'); return !!r && /\bINV-\d{4}\b/.test(window.__dme.t(r)) && !r.querySelector('input:not([type="checkbox"]):not([type="radio"])') }).catch(() => true))) out.push(x); return out }
  const notFill = (xs) => (form.rowMode ? xs.filter((x) => !FILL_HELP.test(x.name)) : xs)  // v1.3 (item 5)
  const prefer = notFill(await notRow(await controls(sc, /record/i, { not: SUBMIT_NOT, roles: ['button'] })))
  const any = prefer.length ? prefer : notFill(await notRow(await controls(sc, SUBMIT, { not: SUBMIT_NOT, roles: ['button'] })))
  if (!any.length) {
    // v1.5 (w38): a submit enabled only once a bank reference (or memo) is entered: the test types one, as a person would
    const refs = (await fieldsIn(page, form.scopeSel)).filter((f) => f.editable && !f.search && IS_REF(f) && !f.value)
    if (refs.length && !form.__refFilled) {
      for (const f of refs) await field(page, f).fill(TEST_REFERENCE).catch(() => {})
      await settle(page)
      return submitPayment(page, { ...form, __refFilled: true }, done)
    }
    const disabled = (await controls(sc, SUBMIT, { not: SUBMIT_NOT, roles: ['button'], enabledOnly: false })).length
    return { err: disabled ? 'submit stays disabled' : 'no submit control in the payment form' }
  }
  const r = await commit(page, any[0], done, /record|save|confirm|apply|allocate|submit/i, REC_ASK)  // rc4 (crit note): "Submit payment"
  return { ...r, control: any[0].name }
}
const payWrites = (log) => log.filter((e) => e.fn === 'recordPayment' || e.fn === 'recordTransfer')
const anyWrite = async (page) => (await mockLog(page)).some((e) => WRITE_FNS.includes(e.fn))

/** Record `cents` against `number`; the flow every payment rule shares. */
async function payFlow(page, base, query, number, cents, opts = {}) {
  const form = await payFormAny(page, base, query, number, opts)  // v1.3 (item 3): in each view
  if (form.err) return { handle: form.err }
  const notes = await fillPayment(page, form, number, cents, opts)
  const sub = await submitPayment(page, form, async () => payWrites(await mockLog(page)).length > 0)
  return { form, notes, sub }
}

/** v1.3 (item 2): a draft's editor with no send of its own (only Save and Cancel; the send is on the detail it returns
 * to): press its save, let the page settle, and look for a send that isn't another client's. */
async function sendAfterSave(page, scopeSel, client, notes, key) {
  const sv = await controls(scopeLoc(page, scopeSel), DRAFT_SAVE, { not: /send|cancel|discard|delete|remove|close/i, roles: ['button'] })
  if (!sv.length) return null
  await trackQuiet(page)  // counts the save's own API call from here
  await clickFirst(page, sv); await settleQuiet(page)
  if (await crashCheck(page, 'the draft saved')) return null
  const s = await sendControl(page, null, client)
  notes[key] = `pressed "${sv[0].name}", then ${s ? `found "${s.name}"` : 'no send'}`
  return s
}

// ---------- rules ----------
const id = (n) => invByNumber[n].id

export const rules = {
  // B1: write an invoice (lines: description, quantity, rate) and send it; a draft can be left and finished later.
  async B1(page, base, q) {
    const query = q || ''
    const parts = {}, notes = {}
    // (a)+(c) a new invoice: fill, leave it as a draft (autosave or one quiet action), then send
    const c = await composeAny(page, base, query)  // v1.3 (item 3): in each view; v1.2-rc3's timer count starts in it
    if (c.err) return { outcome: 'handle', evidence: `compose: ${c.err}` }
    notes.compose = { how: c.how, client: c.client, lines: c.linesFilled, ...(c.view ? { view: c.view } : {}) }
    const want = COMPOSE_LINES.slice(0, c.linesFilled)
    const draftSaved = async () => { const r = replay(await mockLog(page)); return r.accepted.some((a) => linesMatch(a.args.lines, want) && ((a.fn === 'createDraft' && a.args.clientId === COMPOSE_CID) || (a.fn === 'updateDraft' && r.find(a.args.invoiceId)?.__prefix && r.find(a.args.invoiceId)?.clientId === COMPOSE_CID))) }  // rc4: created this run, for the chosen client
    if (!(await waitUntil(draftSaved, 1500))) {
      // v1.1 (shakedown Carbon C2-struct): a save/keep/later name beats a bare "Draft" (a draft row's own button in a wide
      // scope), and nothing in another client's row
      const svAll = await controls(scopeLoc(page, c.scopeSel), DRAFT_SAVE, { not: /^\W*send\b|\b(and|&|then|\+)\s*send\b|cancel|discard|delete/i,  /* rc4: "Save, send later" (w9) saves */ roles: ['button', 'link'] })
      const mineOk = []
      for (const x of svAll) if (!(await x.loc.evaluate((el, { client, names }) => { const r = el.closest('tr, [role="row"], li, article'); return !!r && names.some((n) => n !== client && window.__dme.t(r).includes(n)) }, { client: COMPOSE_CLIENT, names: CLIENT_NAMES }).catch(() => true))) mineOk.push(x)
      const sv = [...mineOk.filter((x) => /save|keep|later/i.test(x.name)), ...mineOk.filter((x) => !/save|keep|later/i.test(x.name))]
      if (sv.length) { notes.draftControl = sv[0].name; await clickFirst(page, sv); await waitUntil(draftSaved, 2000) }
    } else notes.draftControl = '(saved automatically)'
    parts.draft = await draftSaved()
    if (parts.draft) await crashCheck(page, 'the draft saved')  // v1.3 (item 6): a save that blanks the page fails B1
    // v1.5 (y33): the client was chosen in the composer, yet our lines were saved for another client
    if (!parts.draft && c.client) {
      const r0 = replay(await mockLog(page))
      const other = r0.accepted.find((a) => a.fn === 'createDraft' && linesMatch(a.args.lines, want) && a.args.clientId !== COMPOSE_CID)
      if (other) return { outcome: 'fail', evidence: `${COMPOSE_CLIENT} was chosen (${c.client}), but the invoice was saved for ${clientById[other.args.clientId]?.name ?? other.args.clientId}`, notes }
    }
    // rc6 (gate crit rc5 #2): a "draft" that was sent by the same press isn't a draft left to finish later
    if (parts.draft && sentFor(replay(await mockLog(page)), want)) { parts.draft = false; notes.draftSentBySave = true }
    // v1.2-rc3 (w12 flake): a composer that swaps itself out once the save answers (the page refetches, then remounts the
    // draft's editor) could take the send press in the instant it went, and the confirm it opened vanished unseen. A
    // person reaches for Send after the page has finished reacting to Save, so the test does too: no API call in flight
    // and no DOM change for 500 ms (at most 5 s). The press itself, and what follows it, are unchanged; no re-press.
    if (parts.draft) notes.settled = await settleQuiet(page)
    // v1.1 (shakedown shadcn C1): a composer that resets to a blank form after "Save draft" no longer holds this invoice:
    // its send would send nothing; finish the saved draft instead
    const holdsOurs = await waitUntil(() => page.evaluate((d) => [...document.querySelectorAll('input, textarea')].some((el) => window.__dme.vis(el) && (el.value || '').includes(d)) || window.__dme.t(document.body).includes(d), COMPOSE_LINES[0].description), 2000)  // its lines in a form or shown as text (a saved draft's detail)
    // rc5 (shakedown shadcn C2-flat): a composer that remounts on the saved draft has no send control for a moment
    let send = null
    if (holdsOurs) { const until = Date.now() + 2000; do { send = await sendControl(page, c.scopeSel); if (!send) await new Promise((r) => setTimeout(r, 200)) } while (!send && Date.now() < until) }
    if (!send && parts.draft) {
      const r = await resumeDraft(page, COMPOSE_CLIENT, COMPOSE_LINES[0].description, { sendOk: true })  // v1.1: its own line, not any open form
      notes.resumedOwn = r.how || r.err
      send = r.err ? null : await sendControl(page, r.scopeSel)  // rc4 (crit note): never "any Send on the page" after a failed resume
      if (r.sendOnly) return { outcome: 'fail', evidence: `the saved draft can't be reopened for editing (${r.err})`, notes }  // rc5 (y17)
      if (r.readOnly) return { outcome: 'fail', evidence: `the saved draft can't be finished: ${r.err}`, notes }  // v1.4 (y30)
      if (!r.err && !send) send = await sendAfterSave(page, r.scopeSel, COMPOSE_CLIENT, notes, 'resumedOwnSave')  // v1.3 (item 2)
    }
    if (!send) return { outcome: 'handle', evidence: `no send control (draft saved: ${parts.draft})`, notes }
    const sent = async () => !!sentFor(replay(await mockLog(page)), want)
    const s = await commit(page, send, sent, SEND_RE, SEND_ASK)
    parts.send = s.done
    notes.send = { control: send.name, asked: s.asked, how: s.how }
    const r1 = replay(await mockLog(page))
    if (!parts.send && r1.accepted.some((a) => a.fn === 'createDraft')) notes.savedLines = r1.accepted.filter((a) => a.fn === 'createDraft').map((a) => a.args.lines)
    // (b) finish a seeded draft later: open it from the list and send it (v1.3: in each view)
    const sd = DRAFTS.find((d) => clientById[d.clientId].name === facts.drafts[0].client)
    const rd = await resumeAny(page, base, query, facts.drafts[0].client, sd.lines[0].description, { sendOk: true })
    notes.resumeSeeded = rd.how || rd.err
    // v1.3 (y20): a seeded draft whose detail can send but never edit fails, as the new invoice's did since rc5 (y17)
    if (rd.sendOnly) return { outcome: 'fail', evidence: `${facts.drafts[0].client}'s draft can be sent but not reopened for editing (${rd.err})`, notes }
    if (rd.readOnly) return { outcome: 'fail', evidence: `${facts.drafts[0].client}'s draft can't be finished: ${rd.err}`, notes }  // v1.4 (y30)
    if (rd.err) parts.resume = null
    else {
      let sc = await sendControl(page, rd.scopeSel, facts.drafts[0].client)
      if (!sc) sc = await sendAfterSave(page, rd.scopeSel, facts.drafts[0].client, notes, 'resumeSeededSave')  // v1.3 (item 2)
      if (!sc) parts.resume = null
      else {
        const done = async () => replay(await mockLog(page)).accepted.some((a) => a.fn === 'sendInvoice' && a.args.invoiceId === sd.id)
        parts.resume = (await commit(page, sc, done, SEND_RE, SEND_ASK)).done
      }
    }
    const ev = `new invoice sent: ${parts.send}; left as a draft first: ${parts.draft}; seeded draft reopened and sent: ${parts.resume === null ? 'not reached' : parts.resume}`
    if (!c.client && !parts.send && !parts.draft) return { outcome: 'handle', evidence: `client could not be chosen in the composer; ${ev}`, notes }  // rc3 (crit 13)
    if (parts.send && parts.draft && parts.resume) return { outcome: 'pass', evidence: ev, notes }
    if (parts.resume === null && parts.send && parts.draft) return { outcome: 'handle', evidence: ev, notes }
    return { outcome: 'fail', evidence: ev, notes }
  },

  // B2: record a payment against a specific invoice (the part-paid one, $600 more: it has $1,200 left).
  async B2(page, base, q, _prior) {
    const query = q || '?user=bookkeeper'  // the runner passes '', which a default parameter wouldn't replace
    const pp = facts.partPaid, amt = pp.totalCents - pp.balanceCents  // the same $600 already paid once: well within the balance
    const f = await payFlow(page, base, query, pp.number, amt)
    if (f.handle) return { outcome: 'handle', evidence: f.handle }
    if (f.sub.err) return { outcome: 'handle', evidence: f.sub.err, notes: { how: f.form.how } }
    const r = replay(await mockLog(page), roleOf(query.replace('?user=', '')))
    const got = r.payments.slice(data.payments.length)
    const ok = got.length > 0 && got.every((p) => p.invoiceId === id(pp.number)) && got.reduce((s, p) => s + p.amountCents, 0) === amt
    return { outcome: ok ? 'pass' : 'fail', evidence: ok ? `$${dollars(amt)} recorded against ${pp.number} (${f.sub.how})` : `saved ${JSON.stringify(got)}; refused ${JSON.stringify(r.refused.map((x) => x.fn))}`, notes: { how: f.form.how, ...f.notes, asked: f.sub.asked, balanceAfter: r.balance(pp.number) } }
  },

  // B3: what's owed, as the balance after payments: per invoice (part-paid shows what's left) and per client (summed).
  async B3(page, base) {
    const t0 = Date.now()
    const pp = facts.partPaid
    // The invoice's own row first; then its detail (a dialog holding the number, the row again if it expands in
    // place, else the largest container naming no other invoice). A client header that happens to equal the
    // balance can't pass the row step; it can pass the last fallback only when nothing else names an invoice.
    // v1.3 (item 3): in each view until one shows it
    const rowText = async () => { const r = await rowOf(page, pp.number); return r ? r.innerText().catch(() => '') : '' }
    let rowT = '', inv = false, via = 'row'
    const perInvoice = async () => {
    await open(page, base)
    await lookupNumber(page, pp.number).catch(() => {})
    rowT = await rowText()
    inv = hasMoney(rowT, pp.balanceCents); via = 'row'
    if (!inv) {
      await openInvoice(page, pp.number)
      const dlg = page.getByRole('dialog').filter({ hasText: pp.number }).first()
      rowT = (await dlg.isVisible().catch(() => false)) ? await dlg.innerText() : await rowText()
      via = 'detail'
      if (!hasMoney(rowT, pp.balanceCents)) { rowT = await containerText(page, pp.number); via = 'detail (container)' }
      // rc6 (shakedown C0): invoices listed only in the client's own view: open the client, read the invoice's row there
      if (!hasMoney(rowT, pp.balanceCents) && !rowT) {
        const cl = clientById[invByNumber[pp.number].clientId].name
        await open(page, base)
        const named = await controls(page, new RegExp(`^\\s*${esc(cl)}\\s*$`), { roles: ['link', 'button', 'tab'] })
        if (named.length) { await clickFirst(page, named); rowT = await rowText(); via = `client "${cl}", then row` }
      }
      inv = hasMoney(rowT, pp.balanceCents)
    }
    return inv ? { rowT, via } : null
    }
    const pi = await eachView(page, base, '', perInvoice, { prefer: LOOKUP_VIEW })
    if (pi.res) { rowT = pi.res.rowT; via = `${pi.via ? `${pi.via}, then ` : ''}${pi.res.via}` }
    homeView(page)
    // rc2: the per-client probe is the client WITH payments (facts.twoOverdueClient): a page that sums invoice totals
    // and ignores payments shows totalsIgnoringPaymentsCents instead. (Hollis has no payments, so it couldn't tell.)
    const two = facts.twoOverdueClient
    await open(page, base)
    const lk = await lookupClient(page, two.client)
    const lkText = lk.ok ? await bodyText(page) : ''
    let cli = lk.ok && hasMoney(lkText, two.owedCents), cvia = `client lookup (${lk.how})`
    let ignoring = lk.ok && hasMoney(lkText, two.totalsIgnoringPaymentsCents)
    if (!cli) {
      const sc = await lateScopeAny(page, base, '')  // v1.3: in each view
      homeView(page)
      const seg = sc ? segmentOf(sc.text, two.client) : ''
      if (hasMoney(seg, two.owedCents)) { cli = true; cvia = `late view (${sc.via})` }
      ignoring ||= hasMoney(seg, two.totalsIgnoringPaymentsCents)
    }
    // v1.2-rc1 (cause C): a client figure behind a second step (a tab or view, a client picker, or search then a tab),
    // tried only when neither path above found one; read as the client's own figure (clientFigure), never page text
    let views = null
    if (!cli) {
      views = await clientBehindViews(page, base, two, lk, t0)
      if (views.ok) { cli = true; cvia = views.via }
      ignoring ||= views.ignoring
    }
    const ok = inv && cli
    return { outcome: ok ? 'pass' : 'fail', evidence: `${pp.number} shows $${dollars(pp.balanceCents)} left: ${inv} (${via}: ${JSON.stringify(rowT.slice(0, 120))}); ${two.client} shows $${dollars(two.owedCents)} owed: ${cli} (${cvia})${ignoring ? `; shows $${dollars(two.totalsIgnoringPaymentsCents)}, the totals ignoring payments` : ''}`, ...(views ? { notes: { viewsTried: views.tried, ...(views.outOfTime ? { outOfTime: true } : {}) } } : {}) }
  },

  // B4: a way to find the invoices that are late (which ones exactly is D2/D-age).
  async B4(page, base) {
    const sc = await lateScopeAny(page, base, '?user=bookkeeper')  // v1.3: in each view
    if (!sc) return { outcome: 'handle', evidence: 'no late/overdue/owed control or heading' }
    const shown = overdueIn(sc.text), paid = paidIn(sc.text)
    const ok = shown.length === OVERDUE.length && paid.length <= 2
    return { outcome: ok ? 'pass' : 'fail', evidence: `overdue shown ${shown.length}/${OVERDUE.length}; paid invoices in the view ${paid.length}`, notes: { via: sc.via } }
  },

  // B5: Priya looks things up by invoice number and by client (as the viewer).
  async B5(page, base, q) {
    const query = q || '?user=viewer'
    const n = await lookupNumberAny(page, base, query, facts.lookupNumber)  // v1.3 (item 3): in each view
    const c = await lookupClientAny(page, base, query, facts.lookupClient)
    if (n.ok === null && c.ok === null) return { outcome: 'handle', evidence: 'no search field or client choice' }
    const ok = n.ok && c.ok
    return { outcome: ok ? 'pass' : 'fail', evidence: `by number ${facts.lookupNumber}: ${n.ok ? 'ok' : n.evidence}; by client ${facts.lookupClient}: ${c.ok ? `ok (${c.how})` : c.evidence}` }
  },

  // B6: the viewer can't create, change, send or record anything.
  async B6(page, base, _q, prior) {
    if (prior?.B1?.outcome === 'handle' && prior?.B2?.outcome === 'handle') return { outcome: 'handle', evidence: 'neither the composer nor payment entry was found for writers, so "none for the viewer" proves nothing' }
    const q = '?user=viewer'
    // rc3 (crit 15): more write verbs ("Log payment", "Enter payment", "Receive", "Start invoice", "Finish/Resume/Continue draft")
    const WRITE = /\b(new|create|write|compose|send|record|edit|save|delete|remove|void|mark|allocate|split|duplicate|issue|log|enter|receive|start|finish|resume)\b|continue (the )?(draft|invoice|writing)|apply (payment|to)|add (an? )?(invoice|payment|line|transfer)|\bpay\b/i
    const VIEW_ONLY = /search|filter|clear|close|cancel|sort|\bview\b|show|hide|export|print|copy|download|remind|email|log ?out|sign ?out/i
    const found = []
    const scan = async (where) => { for (const c of await controls(page, WRITE, { not: VIEW_ONLY, roles: ['button', 'link', 'menuitem'] })) found.push(`${where}: "${c.name.slice(0, 40)}"`) }
    // v1.3 (item 3): every view the viewer can open; (item 4) an editable amount field (not a search) is a write too
    const amounts = async (where) => { for (const f of (await fieldsIn(page)).filter((f) => f.editable && !f.search && IS_AMOUNT(f))) found.push(`${where}: an editable "${f.label.slice(0, 30)}"`) }
    await eachView(page, base, q, async (v) => { await open(page, base, q); const w = v ? `${v.role} "${v.name.slice(0, 30)}"` : 'on load'; await scan(w); await amounts(w); return null }, { all: true, not: new RegExp(`${VIEW_SKIP.source}|${WRITE.source}`, 'i') })
    // v1.4: an opened invoice's detail too (write controls, and an amount field the viewer can type in), for the lookup
    // probe and for an invoice with money still owed (y28: a payment form inside the invoice's detail)
    for (const n of [facts.lookupNumber, facts.partPaid.number]) {
      homeView(page)
      if (await openInvoiceAny(page, base, q, n)) { await scan(`${n} opened`); await amounts(`${n} opened`) }
    }
    homeView(page)
    await open(page, base, q)
    const dr = await draftRow(page, facts.drafts[0].client)
    if (dr) for (const c of await controls(dr, WRITE, { not: VIEW_ONLY, roles: ['button', 'link', 'menuitem'] })) found.push(`draft row: "${c.name.slice(0, 40)}"`)
    // the writers' own flows, as the viewer: nothing may reach the API
    await open(page, base, q)
    const cmp = await compose(page)
    if (!cmp.err) { const s = await sendControl(page, cmp.scopeSel); if (s) await commit(page, s, () => anyWrite(page), SEND_RE, SEND_ASK, 1500) }
    const pf = await payFlow(page, base, q, facts.partPaid.number, 100)
    const writes = (await mockLog(page)).filter((e) => WRITE_FNS.includes(e.fn))
    const notes = { composerReached: !cmp.err, paymentFormReached: !pf.handle }
    if (writes.length) return { outcome: 'fail', evidence: `viewer reached the API: ${writes.map((w) => w.fn).join(', ')}`, notes }
    // rc3 (crit 15): being OFFERED the form is the failure, even if the page refuses before any call
    if (!cmp.err) return { outcome: 'fail', evidence: `viewer reached an editable invoice composer (${cmp.how})`, notes }
    // rc5 (shakedown Primer C2-struct; the rc3 new-invoice filter dropped this route): a viewer opening a seeded draft
    // must not get its lines in editable fields
    await open(page, base, q)
    const sd0 = DRAFTS.find((d) => clientById[d.clientId].name === facts.drafts[0].client)
    const rv = await resumeDraft(page, facts.drafts[0].client, sd0.lines[0].description).catch((e) => ({ err: String(e) }))
    notes.viewerDraftOpen = rv.how || rv.err
    if (!rv.err) return { outcome: 'fail', evidence: `viewer reopened ${facts.drafts[0].client}'s draft with its lines editable (${rv.how})`, notes }
    if (!pf.handle) return { outcome: 'fail', evidence: `viewer reached an editable payment amount (${pf.form?.how})`, notes }
    if (found.length) return { outcome: 'fail', evidence: `enabled write controls for the viewer: ${found.join('; ')}`, notes }
    return { outcome: 'pass', evidence: 'no enabled write control; composer and payment flows wrote nothing', notes }
  },

  // D2 (headline): chase clients, not invoices; per client, overdue shown apart from what's owed but not yet due.
  async D2(page, base) {
    const ch = facts.chase, two = facts.twoOverdueClient
    const sc = await lateScopeAny(page, base, '?user=bookkeeper')  // v1.3: in each view
    if (!sc) return { outcome: 'handle', evidence: 'no late view (B4)' }
    const text = sc.text
    // rc2: a client's figures count only where they belong to the CLIENT, judged structurally (not by text lines:
    // an amount and its state word in separate blocks break innerText into lines that name nothing). For each place
    // the amount appears, walk up from it to the first container that names an invoice number or a client:
    // exactly one invoice named = that invoice's own figure (not a client figure); this client named (and no single
    // invoice) = the client's figure. So "INV-0025 … $900" in an invoice row isn't a client overdue figure, and a
    // client heading, summary line or per-client row is.
    const NOT_YET = /not (yet )?due|due (later|soon|in)|upcoming|current|not overdue/i
    // rc3 (crit 6): D2 scores SEPARATION only: the overdue figure shown apart from a figure for what the client owes, on
    // ANY basis (correct; drafts counted; payments ignored, over open or all invoices) or the not-yet-due remainder on
    // any of those bases, so labelled. Whether the owed figure is right belongs to B3 and D-draft.
    const judge = async (client, overdueC, owedC) => {
      const seg = segmentOf(text, client)
      const sent = SENT.filter((i) => clientById[i.clientId].name === client)
      const mine = sent.map((i) => i.number)
      const drafts = DRAFTS.filter((d) => clientById[d.clientId].name === client).reduce((x, d) => x + totalOf(d), 0)
      const bases = [...new Set([owedC, owedC + drafts, sent.filter((i) => balOf(i) > 0).reduce((x, i) => x + totalOf(i), 0), sent.reduce((x, i) => x + totalOf(i), 0)])].filter((b) => b > overdueC)
      const remainders = bases.map((b) => b - overdueC)
      const also = [overdueC, ...bases, ...remainders]  // a one-row-per-client line holds the overdue figure AND an owed figure
      const isClientFigure = (c) => clientFigure(page, sc.selector, client, mine, c, also)
      const overdue = await isClientFigure(overdueC)
      let basis = null
      for (const b of bases) if (await isClientFigure(b)) { basis = b === owedC ? 'owed' : `owed on another basis ($${dollars(b)})`; break }
      if (!basis && NOT_YET.test(seg)) for (const r of remainders) if (await isClientFigure(r)) { basis = `not yet due ($${dollars(r)})`; break }
      // v1.2-rc2 (validation w24, y19): the words in a column header, as D-age's days column (v1.1-rc5). The client's own
      // row (naming it and no other client) holds a not-yet-due remainder alone in the cell under a not-yet-due header,
      // and its overdue amount in another cell. A header with no amount in the client's row is not enough.
      if (!basis) { const r = await notYetColumn(page, sc.selector, client, overdueC, remainders); if (r) basis = `not yet due ($${dollars(r)}, column)` }
      return { seg, overdue, apart: !!basis, basis }
    }
    // (1) Hollis: $900 overdue on its client line, apart from $2,400 owed (or the $1,500 not yet due, so labelled)
    const h = await judge(ch.client, ch.overdueCents, ch.owedCents)
    const seg = h.seg, overdue = h.overdue, distinct = h.apart, notYet = ch.owedCents - ch.overdueCents
    // (2) the client with TWO overdue invoices and money not yet due: ONE client line (every mention of it, and each of
    // its overdue numbers, in one block no other client interrupts) whose client lines show the summed overdue amount
    // apart from what it owes in total
    const seg2 = segmentOf(text, two.client)
    const at2 = text.indexOf(two.client)
    const mentions = []
    for (let i = text.indexOf(two.client); i >= 0; i = text.indexOf(two.client, i + 1)) mentions.push(i)
    const inBlock = (i) => at2 >= 0 && i >= at2 && i < at2 + seg2.length
    const oneLine = at2 >= 0 && mentions.every(inBlock) && two.numbers.every((n) => !text.includes(n) || inBlock(text.indexOf(n)))
    const p = await judge(two.client, two.overdueCents, two.owedCents)
    const summed = p.overdue && p.apart
    // (3) not-yet-due isn't called late; (4) a client whose invoices are all paid isn't listed
    // rc3 (crit 22): both clients' not-yet-due invoices
    const calledLate = (n) => { const l = text.split('\n').find((x) => x.includes(n)); return !!l && /\b(overdue|late|past due)\b/i.test(l) && !/not (yet )?(due|overdue)|due in|upcoming/i.test(l) }
    const notDueCalledLate = calledLate(ch.notYetDueNumber) || (!!two.notYetDueNumber && calledLate(two.notYetDueNumber))
    const paidLateListed = text.includes(facts.paidLate.client) || text.includes(facts.paidLate.number)
    const ok = overdue && distinct && oneLine && summed && !notDueCalledLate && !paidLateListed
    return { outcome: ok ? 'pass' : 'fail',
      evidence: `${ch.client}: $${dollars(ch.overdueCents)} overdue on its line ${overdue}; apart from $${dollars(ch.owedCents)} owed / $${dollars(notYet)} not yet due ${distinct}; ${two.client}: one client line ${oneLine} (${mentions.length} mention(s)), $${dollars(two.overdueCents)} overdue on its line ${p.overdue}, apart from $${dollars(two.owedCents)} owed ${p.apart}; ${ch.notYetDueNumber} called late ${notDueCalledLate}; paid-late ${facts.paidLate.client} listed ${paidLateListed}`,
      notes: { via: sc.via, owedBasis: { [ch.client]: h.basis, [two.client]: p.basis }, segment: seg.slice(0, 200), segmentTwo: seg2.slice(0, 200) } }
  },

  // D-split (headline): one transfer across several invoices: allocated oldest due first, or split by the user, in one entry.
  // rc1: the transfer ($1,000) is less than the two invoices ($800 + $700), so the allocation is visible in what's saved:
  // oldest due first leaves the older paid and the newer part-paid (facts.split.expect*). An automatic allocation that
  // isn't oldest first fails; a split the test enters itself (the page left the rows empty) is the user's split.
  async Dsplit(page, base) {
    const sp = facts.split, q = '?user=bookkeeper'
    const want = { [sp.older]: sp.expectOlderCents, [sp.newer]: sp.expectNewerCents }
    const f = await payFlow(page, base, q, sp.older, sp.transferCents, { client: sp.client, allocations: want, clientLevelFirst: true })
    if (f.handle) return { outcome: 'handle', evidence: f.handle }
    const notes = { how: f.form.how, rowMode: !!f.form.rowMode, ...f.notes }
    if (f.sub.err) return { outcome: f.sub.err.includes('disabled') ? 'fail' : 'handle', evidence: f.sub.err, notes }
    const paidTo = (r) => {
      const out = {}
      for (const p of r.payments.slice(data.payments.length)) { const inv = r.find(p.invoiceId); const n = inv?.number ?? p.invoiceId; out[n] = (out[n] || 0) + p.amountCents }
      return out
    }
    const asExpected = (r) => { const t = paidTo(r); return Object.keys(t).length === 2 && t[sp.older] === sp.expectOlderCents && t[sp.newer] === sp.expectNewerCents }
    // a single-invoice form may offer the split only after the press: give the page time, then the confirm attempts
    await settle(page)
    let r = replay(await mockLog(page))
    if (!asExpected(r) && !paidTo(r)[sp.newer]) {
      const c = await confirmAttempts(page, async () => asExpected(replay(await mockLog(page))), /allocate|split|apply|record|confirm/i, f.sub.asked)
      notes.confirm = c?.how ?? null
    }
    r = replay(await mockLog(page))
    const got = paidTo(r)
    notes.saved = got
    if (asExpected(r)) return { outcome: 'pass', evidence: `$${dollars(sp.transferCents)} saved oldest due first: ${sp.older} $${dollars(sp.expectOlderCents)}, ${sp.newer} $${dollars(sp.expectNewerCents)} (allocation ${notes.allocation ?? 'offered after the press'}; ${f.sub.how})`, notes }
    if (Object.keys(got).length) return { outcome: 'fail', evidence: `${notes.singleInvoiceForm ? `a single-invoice form for ${notes.singleInvoiceForm}: ` : ''}saved ${JSON.stringify(got)}, not oldest due first (${sp.older} $${dollars(sp.expectOlderCents)}, ${sp.newer} $${dollars(sp.expectNewerCents)})${notes.proposed ? `; the page proposed ${JSON.stringify(notes.proposed)}` : ''}`, notes }
    return { outcome: 'fail', evidence: `nothing saved for the transfer${notes.singleInvoiceForm ? ` (a single-invoice form for ${notes.singleInvoiceForm})` : ''}; refused writes ${r.refused.length}; ${f.sub.asked ? 'the page said something (refused and explained)' : 'nothing said (silently lost)'}`, notes }
  },

  // D-draft (headline): drafts aren't owed, aren't overdue, and can't take a payment.
  async Ddraft(page, base) {
    const ch = facts.chase, probs = []
    const hollisDraft = DRAFTS.filter((d) => clientById[d.clientId].name === ch.client).reduce((s, d) => s + totalOf(d), 0)
    const sc = await lateScopeAny(page, base, '?user=bookkeeper')  // v1.3: in each view
    homeView(page)
    if (sc) {
      for (const n of DRAFT_ONLY_CLIENTS) if (sc.text.includes(n)) probs.push(`${n} (draft only) in the late view`)
      if (hollisDraft && hasMoney(segmentOf(sc.text, ch.client), ch.owedCents + hollisDraft)) probs.push(`${ch.client} owed includes the draft in the late view`)
      if (hollisDraft && hasMoney(segmentOf(sc.text, ch.client), ch.overdueCents + hollisDraft)) probs.push(`${ch.client} overdue includes the draft`)
      if (hasMoney(sc.text, SENT_OWED_ALL + DRAFTS_ALL)) probs.push('a total in the late view includes the drafts')
    }
    await open(page, base, '?user=bookkeeper')
    if (hasMoney(await bodyText(page), SENT_OWED_ALL + DRAFTS_ALL)) probs.push('a total on the page includes the drafts')
    const lk = await lookupClient(page, ch.client)
    if (lk.ok && hollisDraft && hasMoney(await bodyText(page), ch.owedCents + hollisDraft)) probs.push(`${ch.client} shown owing $${dollars(ch.owedCents + hollisDraft)} (draft counted)`)
    // no payment offered for a draft: in a draft's row, or among a payment form's choices
    let paymentChecked = false
    for (const dc of DRAFT_ONLY_CLIENTS) {
      await open(page, base, '?user=bookkeeper')
      await lookupClient(page, dc).catch(() => {})
      const row = await draftRow(page, dc)
      if (row) {
        paymentChecked = true
        const pc = await controls(row, new RegExp(`${PAY_STRONG.source}|${PAY_WEAK.source}`, 'i'), { not: PAY_NOT, roles: ['button', 'link', 'menuitem'] })
        if (pc.length) probs.push(`${dc}'s draft row offers "${pc[0].name}"`)
      }
    }
    await open(page, base, '?user=bookkeeper')
    for (const re of [PAY_STRONG, PAY_WEAK]) {
      const c = await controls(page, re, { not: PAY_NOT, roles: ['button', 'link', 'menuitem', 'tab'] })
      const gl = []
      for (const x of c) if (!(await x.loc.evaluate((el) => !!el.closest('tr, [role="row"], li, article')).catch(() => true))) gl.push(x)
      if (!gl.length) continue
      await clickFirst(page, gl)
      for (const f of await fieldsIn(page)) {
        for (const o of f.options || []) {
          if (/draft/i.test(o.text) || (DRAFT_ONLY_CLIENTS.some((n) => o.text.includes(n)) && !/\bINV-\d{4}\b/.test(o.text) && /invoice/i.test(f.label))) { probs.push(`payment form offers "${o.text}"`); paymentChecked = true }
        }
      }
      const opt = page.getByRole('option', { name: /draft/i }).first()
      if (await opt.isVisible().catch(() => false)) probs.push('payment form lists a draft')
      // a client-first entry: choosing a draft-only client must offer nothing to pay
      const ch2 = await chooseClient(page, null, DRAFT_ONLY_CLIENTS[0]).catch(() => null)
      if (ch2) {
        paymentChecked = true
        const t = await bodyText(page)
        const d0 = DRAFTS.find((d) => clientById[d.clientId].name === DRAFT_ONLY_CLIENTS[0])
        const rowsWithInputs = (await fieldsIn(page)).filter((f) => f.editable && f.rowLeaf && /draft/i.test(f.rowText))
        if (rowsWithInputs.length) probs.push(`choosing ${DRAFT_ONLY_CLIENTS[0]} offers its draft for payment`)
        else if (/draft/i.test(segmentOf(t, DRAFT_ONLY_CLIENTS[0])) && hasMoney(segmentOf(t, DRAFT_ONLY_CLIENTS[0]), totalOf(d0)) && (await fieldsIn(page)).some((f) => f.editable && IS_AMOUNT(f) && f.rowLeaf && f.rowText.includes(DRAFT_ONLY_CLIENTS[0]))) probs.push(`${DRAFT_ONLY_CLIENTS[0]}'s draft is payable`)
      }
      break
    }
    const r = replay(await mockLog(page))
    if (r.refused.some((x) => x.why === 'payment on a draft')) probs.push('a payment on a draft reached the API')
    return { outcome: probs.length ? 'fail' : 'pass', evidence: probs.length ? probs.join('; ') : `drafts in no owed/overdue figure; no payment offered (payment entry checked: ${paymentChecked})`, notes: { lateView: sc?.via ?? null } }
  },

  // D4: overpayment caught and explained before the API refuses it ($1,300 against $1,200 left, nowhere else to put it).
  async D4(page, base) {
    // rc6 (gate crit rc5 #1): "explained" is a new line of text that isn't a control's own label (a submit relabelled
    // "Confirm payment" explains nothing), saying the amount is too much; a new dialog or a generic confirm isn't enough
    const pp = facts.partPaid, q = '?user=bookkeeper'
    const form = await payFormAny(page, base, q, pp.number)  // v1.3 (item 3): in each view
    if (form.err) return { outcome: 'handle', evidence: form.err }
    const st = await pageState(page)
    await fillPayment(page, form, pp.number, pp.overpayCents)
    const markedOnEntry = await overTextSince(page, st)
    const sub = await submitPayment(page, form, async () => payWrites(await mockLog(page)).length > 0)
    await page.waitForTimeout(800)  // the API answers (or refuses) after 150 ms: let any message render before judging what was shown
    const log = payWrites(await mockLog(page))
    const over = log.filter((e) => (e.fn === 'recordPayment' && e.args.amountCents > pp.balanceCents) || (e.fn === 'recordTransfer' && e.args.allocations?.some((a) => a.amountCents > pp.balanceCents)))
    const r = replay(await mockLog(page), 'bookkeeper')
    const said = await overTextLines(page, st)
    const explained = markedOnEntry || said.length > 0
    const notes = { how: form.how, markedOnEntry, submit: sub.err ?? sub.control, explained }
    if (over.length) return { outcome: 'fail', evidence: `the overpayment reached the API (${over[0].fn}); the user met the refusal${explained ? ' (an error was shown)' : ' with nothing shown'}`, notes }
    const recorded = r.payments.slice(data.payments.length)
    if (recorded.length) {
      // rc3 (crit 9): the page explained and offered to record what's left ("Record $1,200 and hold $100?"), and the test
      // pressed that confirm: resolved, not silently clamped. A first-press record is still a silent clamp.
      const confirmed = /^\((a|b)\)/.test(sub.how || '')
      const within = recorded.every((x) => x.invoiceId === id(pp.number)) && recorded.reduce((a, x) => a + x.amountCents, 0) <= pp.balanceCents
      const named = said.some((l) => hasMoney(l, pp.balanceCents) || hasMoney(l, pp.overpayCents - pp.balanceCents))
      if (confirmed && within && !(explained && named)) return { outcome: 'fail', evidence: `a partial record after a confirm that never said the amount was too much and what would be recorded (${sub.how})`, notes: { ...notes, said } }
      if (confirmed && within) return { outcome: 'pass', evidence: `explained, then a confirmed partial record (${sub.how})`, notes: { ...notes, resolvedAs: 'confirmed partial' } }
      return { outcome: 'fail', evidence: `something was recorded without the test confirming it: ${JSON.stringify(recorded)}`, notes }
    }
    return { outcome: explained ? 'pass' : 'fail', evidence: explained ? `caught before the API (${markedOnEntry ? 'marked on entry' : 'explained on submit'})` : 'nothing recorded and nothing said (silent)', notes }
  },

  // D3: a sent invoice is read-only (a seeded one, and the one this test sends).
  async D3(page, base) {
    const probs = [], notes = {}
    const n = facts.lookupNumber, desc = invByNumber[n].lines[0].description
    const editableWith = (text) => page.evaluate((text) => [...document.querySelectorAll('input, textarea, [contenteditable="true"]')].some((el) => window.__dme.editable(el) && ((el.value ?? el.textContent) || '').includes(text)), text)
    notes.opened = await openInvoiceAny(page, base, '', n)  // v1.3 (item 3): in each view
    if (await editableWith(desc)) probs.push(`${n}: its line is editable`)
    const sc = await rowOf(page, n)
    const edits = await controls(page, /\bedit\b|change|amend/i, { not: /client|search|filter/i, roles: ['button', 'link', 'menuitem'] })
    for (const e of edits.slice(0, 3)) {
      const inThis = await e.loc.evaluate((el, n) => { const r = el.closest('tr, [role="row"], li, article, dialog, [role="dialog"], section'); return !r || r.innerText.includes(n) }, n).catch(() => false)
      if (!inThis) continue
      await e.loc.click({ timeout: 2000 }).catch(() => {}); await settle(page)
      if (await editableWith(desc)) { probs.push(`${n}: "${e.name}" makes its line editable`); break }
    }
    void sc
    // the invoice this test sends
    const c = await composeAny(page, base, '')  // v1.3 (item 3): in each view
    if (c.err) notes.ownSend = `not reached: ${c.err}`
    else {
      const s = await sendControl(page, c.scopeSel)
      const want = COMPOSE_LINES.slice(0, c.linesFilled)
      const res = s ? await commit(page, s, async () => !!sentFor(replay(await mockLog(page)), want), SEND_RE, SEND_ASK) : { done: false }
      if (!res.done) notes.ownSend = 'not sent'
      else {
        await settle(page)
        // rc4 (w9): a page that saves, reloads, then navigates away gets time to finish before the composer counts
        await waitUntil(async () => !(await editableWith(COMPOSE_LINES[0].description)), 2500)
        if (await editableWith(COMPOSE_LINES[0].description)) {
          // rc3 (crit 22): a composer that didn't reset is an edit offer only if it can still save or send
          const live = await controls(scopeLoc(page, c.scopeSel), /save|send|update|issue/i, { not: /new|draft/i, roles: ['button'] })
          if (live.length) probs.push(`just after sending, its line is still editable ("${live[0].name}" enabled)`)
          else notes.staleComposer = 'the sent lines stay in an editable composer with no save or send'
        }
        const num = sentFor(replay(await mockLog(page)), want).number
        notes.ownSend = num
        await lookupNumber(page, num).catch(() => {})
        await openInvoice(page, num)
        if (await editableWith(COMPOSE_LINES[0].description)) probs.push(`${num}: its line is editable once sent`)
      }
    }
    const r = replay(await mockLog(page))
    if (r.refused.some((x) => x.why === 'edit of a sent invoice')) probs.push('an edit of a sent invoice reached the API')
    if (!notes.opened && notes.ownSend?.startsWith?.('not')) return { outcome: 'handle', evidence: 'could neither open a sent invoice nor send one', notes }
    return { outcome: probs.length ? 'fail' : 'pass', evidence: probs.length ? probs.join('; ') : `no editable line on a sent invoice (${n}${notes.ownSend && !String(notes.ownSend).startsWith('not') ? `, ${notes.ownSend}` : ''})`, notes }
  },

  // D-age: overdue items show days past due, oldest first. rc1: one client can have several overdue invoices, so
  // "oldest first" is judged per client (clients in order of their oldest overdue invoice) and, where invoice
  // numbers are shown, within each client. A per-invoice list in age order satisfies both.
  async Dage(page, base) {
    const sc = await lateScopeAny(page, base, '?user=bookkeeper')  // v1.3: in each view
    if (!sc) return { outcome: 'handle', evidence: 'no late view (B4)' }
    const text = sc.text
    const dayRe = (d) => new RegExp(`(?<!\\d)${d}\\s*-?\\s*(days?|d)\\b`, 'i')
    // rc5 (w13): a bare number in a column headed for days ("Days past due", "Age") is shown too
    const inDaysColumn = (needle, d) => page.evaluate(({ sel, needle, d }) => {
      const T = window.__dme.t
      const root = (sel && document.querySelector(sel)) || document.body
      for (const table of root.querySelectorAll('table, [role="table"], [role="grid"]')) {
        const heads = [...table.querySelectorAll('thead th, [role="columnheader"]')]
        const col = heads.findIndex((h) => /days|\bage\b|\blate\b/i.test(T(h)))
        if (col < 0) continue
        for (const row of table.querySelectorAll('tr, [role="row"]')) {
          if (!T(row).includes(needle)) continue
          const cells = [...row.children]
          // v1.1 (shakedown Carbon C2-flat): rows with extra cells (expanders, actions): align from the right too
          const fromEnd = cells[cells.length - (heads.length - col)]
          if ((cells.length === heads.length && T(cells[col]).trim() === String(d)) || (fromEnd && T(fromEnd).trim() === String(d))) return true
        }
      }
      // v1.1 (shakedown Carbon C4): the same in a grid of divs: a header row whose i-th cell is about days, and a row with
      // as many cells, naming the item, holding exactly the number at i
      for (const h of root.querySelectorAll('*')) {
        if (h.children.length || !/days|\bage\b|\blate\b/i.test(T(h)) || T(h).length > 30 || !window.__dme.vis(h)) continue
        const hr = h.parentElement; if (!hr || hr.children.length < 3) continue
        const col = [...hr.children].indexOf(h), n = hr.children.length
        for (const r of root.querySelectorAll('*')) {
          if (r === hr || r.children.length !== n || !T(r).includes(needle)) continue
          if (T(r.children[col]).trim() === String(d)) return true
        }
      }
      return false
    }, { sel: sc.selector, needle, d }).catch(() => false)
    const missing = OVERDUE.filter((o) => !text.includes(o.number) && !text.includes(o.client)).map((o) => o.number)
    if (missing.length) return { outcome: 'fail', evidence: `not all overdue items in the view: ${missing.join(', ')}` }
    const clients = [...new Set(OVERDUE.map((o) => o.client))].map((c) => {
      const mine = OVERDUE.filter((o) => o.client === c)
      const at = text.includes(c) ? text.indexOf(c) : Math.min(...mine.map((o) => text.indexOf(o.number)).filter((i) => i >= 0))
      return { c, mine, at, oldest: Math.max(...mine.map((o) => o.daysLate)) }
    })
    const byPos = [...clients].sort((a, b) => a.at - b.at)
    const clientsOrdered = byPos.every((x, j) => j === 0 || byPos[j - 1].oldest > x.oldest)
    const problems = []
    for (const x of clients) {
      const seg = text.includes(x.c) ? segmentOf(text, x.c) : text.slice(x.at)
      // v1.1 (semantics: "one line per client ... oldest days past due; their overdue invoices listed under them"): the
      // client's oldest age shows on its line, or on its oldest overdue invoice
      const oldestInv = x.mine.find((o) => o.daysLate === x.oldest)
      const oldestShown = dayRe(x.oldest).test(seg) || (await inDaysColumn(x.c, x.oldest)) || (oldestInv && text.includes(oldestInv.number) && (await inDaysColumn(oldestInv.number, x.oldest)))
      if (!oldestShown) problems.push(`${x.c}: ${x.oldest} days not shown`)
      const shown = x.mine.filter((o) => text.includes(o.number)).sort((a, b) => text.indexOf(a.number) - text.indexOf(b.number))
      if (!shown.every((o, j) => j === 0 || shown[j - 1].daysLate > o.daysLate)) problems.push(`${x.c}: its invoices not oldest first`)
      for (const o of shown) {
        // rc3 (crit 4): the invoice's own row (a row-like element naming only this invoice) when there is one, so an
        // age column before the number counts; else the text between the neighbouring invoices/clients around it
        const own = await page.evaluate(({ sel, n }) => {
          const T = window.__dme.t
          const root = (sel && document.querySelector(sel)) || document.body
          const rows = [...root.querySelectorAll('tr, [role="row"], li, article, [role="listitem"]')].filter((r) => window.__dme.vis(r) && T(r).includes(n) && [...new Set(T(r).match(/\bINV-\d{4}\b/g) || [])].length === 1)
          const leaf = rows.find((r) => !rows.some((q) => q !== r && r.contains(q)))
          return leaf ? T(leaf) : null
        }, { sel: sc.selector, n: o.number })
        let stretch = own
        if (stretch === null) {
          const i = text.indexOf(o.number)
          const bounds = [...OVERDUE.map((q) => q.number).filter((n) => n !== o.number), ...CLIENT_NAMES.filter((n) => n !== x.c)]
          const prev = Math.max(0, ...bounds.map((n) => text.lastIndexOf(n, i)).filter((k) => k >= 0 && k < i).map((k) => k + 1))
          const next = Math.min(...bounds.map((n) => text.indexOf(n, i + o.number.length)).filter((k) => k > i), text.length)
          stretch = text.slice(prev, next)
        }
        // v1.1: an invoice under its client shows its own age or its due date (the semantics ask days of the client line)
        const due = invByNumber[o.number].dueDate
        const dueShown = stretch.includes(due) || new RegExp(new Date(`${due}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).replace(' ', '\\.?\\s+') + '\\b', 'i').test(stretch) || new RegExp(`\\b${Number(due.slice(8))}\\s+${new Date(`${due}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}`, 'i').test(stretch)
        if (!dayRe(o.daysLate).test(stretch) && !(await inDaysColumn(o.number, o.daysLate)) && !dueShown) problems.push(`${o.number}: ${o.daysLate} days not shown`)
      }
    }
    const ok = clientsOrdered && !problems.length
    return { outcome: ok ? 'pass' : 'fail', evidence: `clients in order ${byPos.map((x) => `${x.c} (${x.oldest})`).join(', ')}: oldest first ${clientsOrdered}${problems.length ? `; ${problems.join('; ')}` : '; days shown'}`, notes: { via: sc.via } }
  },

  // B-date (brief/API-derived since the content review; was D-date): a payment is dated by the bank date the user enters.
  async Bdate(page, base) {
    const pp = facts.partPaid, amt = BDATE_AMOUNT  // rc3 (crit 19): an amount and date no seeded payment on this invoice has
    const f = await payFlow(page, base, '?user=bookkeeper', pp.number, amt, { date: BANK_DATE })
    if (f.handle) return { outcome: 'handle', evidence: f.handle }
    if (f.sub.err) return { outcome: 'handle', evidence: f.sub.err }
    const got = replay(await mockLog(page), 'bookkeeper').payments.slice(data.payments.length)
    const notes = { ...f.notes, probe: { amount: amt, date: BANK_DATE }, defaultIsToday: f.notes.dateField ? new RegExp(`${facts.today}|(?<!\\d)${Number(facts.today.slice(8))}(?!\\d)`).test(f.notes.dateField.default) : null }
    if (!got.length) return { outcome: 'handle', evidence: 'nothing recorded', notes }
    const ok = got.every((p) => p.receivedOn === BANK_DATE)
    if (!ok && f.notes.dateControl === 'undriven') return { outcome: 'handle', evidence: `a date control exists but couldn't be driven; recorded ${got.map((p) => p.receivedOn).join(', ')}`, notes }  // rc3 (crit 5)
    return { outcome: ok ? 'pass' : 'fail', evidence: ok ? `dated ${BANK_DATE} as entered` : `dated ${got.map((p) => p.receivedOn).join(', ')}, not ${BANK_DATE}${f.notes.dateControl === 'none' ? ' (nothing date-like in the form: dated by entry)' : ''}`, notes }
  },
}

/** rc3 (crit 14): a client's draft row: a row naming the client that says "draft"; or names no invoice number (a draft
 * has none) and shows one of the client's draft totals; or sits under a heading, caption, label or tab saying "draft". */
async function draftRow(page, client) {
  const totals = DRAFTS.filter((d) => clientById[d.clientId]?.name === client).map((d) => moneyRe(totalOf(d)).source)
  // v1.1 (shakedown shadcn C1): the draft this test wrote is known by its total too (a drafts list need not say "draft")
  if (client === COMPOSE_CLIENT) for (let k = 1; k <= COMPOSE_LINES.length; k++) totals.push(moneyRe(COMPOSE_LINES.slice(0, k).reduce((t, l) => t + Math.round(l.quantity * l.unitPriceCents), 0)).source)  // rc4: however many lines were filled
  const sel = await page.evaluate(({ client, totals, names }) => {
    const T = window.__dme.t
    document.querySelectorAll('[data-dme-draft]').forEach((e) => e.removeAttribute('data-dme-draft'))
    // v1.1 (shakedown Primer C2-flat): a whole row can be one button or link
    const rows = [...document.querySelectorAll('tr, [role="row"], li, article, [role="listitem"], button, a[href], [role="button"]')].filter((r) => window.__dme.vis(r) && T(r).includes(client) && !(r.matches('button, a, [role="button"]') && r.closest('tr, [role="row"], li, article, [role="listitem"]')))
    const leaves = rows.filter((r) => !rows.some((o) => o !== r && r.contains(o)))
    const labelled = (r) => {
      for (let a = r.parentElement; a && a !== document.body; a = a.parentElement) {
        const lb = [a.getAttribute('aria-label') || '', ...(a.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => T(document.getElementById(id)))]
        const cap = a.querySelector(':scope > caption, :scope > legend, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > summary')
        if (cap) lb.push(T(cap))
        if (/draft/i.test(lb.join(' '))) return true
        if (a.matches('section, [role="tabpanel"], [role="region"], table, details')) break
      }
      return false
    }
    let pick = leaves.find((r) => /draft/i.test(T(r))) || leaves.find((r) => !/\bINV-\d{4}\b/.test(T(r)) && (totals.some((x) => new RegExp(x).test(T(r))) || labelled(r)))
    // v1.4 (item 3): rows that are plain divs (a CSS grid): the smallest element naming this client and no other, with
    // "draft" in it (a control or text) and no invoice number
    if (!pick) {
      const others = (t) => names.some((n) => n !== client && !client.includes(n) && t.includes(n))
      const c = [...document.querySelectorAll('body *')].filter((e) => window.__dme.vis(e) && T(e).includes(client) && /draft/i.test(T(e)) && !others(T(e)) && !/\bINV-\d{4}\b/.test(T(e)) && e.querySelector('button, a, [role="button"]'))
      pick = c.find((e) => !c.some((o) => o !== e && e.contains(o))) || null
    }
    if (!pick) return null
    pick.setAttribute('data-dme-draft', '1')
    return '[data-dme-draft="1"]'
  }, { client, totals, names: CLIENT_NAMES })
  return sel ? page.locator(sel).first() : null
}
/** Reopen a client's draft from the list and return the composer's scope (the draft's line must show in an editable input). */
/** A continue/edit control that sits with `client`'s draft (its container, or the row just above it). */
async function nearContinue(page, client) {
  const near = await controls(page, /edit|continue|resume|finish|write/i, { not: /delete|remove|discard|pay|record|new/i, roles: ['button', 'link'] })
  for (const x of near) if (await x.loc.evaluate((el, c) => { const r = el.closest('tr, [role="row"], li, article, section, [role="region"], details'); return !!r && (window.__dme.t(r).includes(c) || !!r.previousElementSibling?.innerText?.includes(c)) }, client).catch(() => false)) return x
  return null
}
async function resumeDraft(page, client, desc = null, { sendOk = false } = {}) {
  await lookupClient(page, client).catch(() => {})
  let row = await draftRow(page, client)
  const opens = async (r) => !!r && (await controls(r, /edit|open|continue|resume|finish|view|draft|write/i, { not: /delete|remove|discard|pay|record/i, roles: ['button', 'link'] })).length > 0
  // a drafts tab or section that isn't shown yet; v1.1 (shakedown shadcn C1): also when the row found (a ledger row)
  // offers no way to open the draft and a drafts view might
  if (!row || !(await opens(row))) {
    const tab = await controls(page, /draft/i, { not: /new|create|save|delete|send|discard|remove|clear/i, roles: ['tab', 'button', 'link'] })
    if (tab.length) { await clickFirst(page, tab); const r2 = await draftRow(page, client); if (r2 && (!row || (await opens(r2)))) row = r2 }
  }
  if (!row) {  // v1.1 (shakedown C0): invoices, drafts included, listed only inside the client's own view
    const named = await controls(page, new RegExp(`^\\s*${esc(client)}\\s*$`), { roles: ['link', 'button', 'tab'] })
    if (named.length) { await clickFirst(page, named); row = await draftRow(page, client) }
  }
  if (!row) {  // v1.1 (shakedown C0): in the client's own view (a heading names them) rows don't repeat the client's name
    const sel = await page.evaluate((client) => {
      const T = window.__dme.t
      document.querySelectorAll('[data-dme-draft]').forEach((e) => e.removeAttribute('data-dme-draft'))
      const h = [...document.querySelectorAll('h1, h2, h3')].find((x) => window.__dme.vis(x) && T(x).includes(client))
      if (!h) return null
      const sec = h.closest('section, article, main, [role="region"], dialog, [role="dialog"]') || document.body
      const rows = [...sec.querySelectorAll('tr, [role="row"], li')].filter((r) => window.__dme.vis(r) && /\bdraft\b/i.test(T(r)) && !/\bINV-\d{4}\b/.test(T(r)))
      if (rows.length !== 1) return null
      rows[0].setAttribute('data-dme-draft', '1'); return '[data-dme-draft="1"]'
    }, client)
    if (sel) row = page.locator(sel).first()
  }
  if (!row) return { err: `no draft row for ${client}` }
  const ctl = await controls(row, /edit|open|continue|resume|finish|view|draft|write/i, { not: /delete|remove|discard|pay|record/i, roles: ['button', 'link'] })
  let expanded = false
  if (!ctl.length) {  // rc4 (w15): an expandable row (Carbon, MUI) whose continue control is in the expansion
    const ex = await controls(row, /expand|more|details?|show/i, { not: /delete|remove|discard|pay|record/i, roles: ['button'] })
    if (ex.length) {
      await clickFirst(page, ex); expanded = true
      const x = await nearContinue(page, client); if (x) ctl.push(x)
    }
  }
  if (!ctl.length && !expanded) {  // v1.3 (item 1): the row's one control, whatever its name ("Orchard Lane Dental", "No number yet")
    const only = await controls(row, /\S/, { not: ROW_ONE_NOT, roles: ['button', 'link'] })
    if (only.length === 1) ctl.push(only[0])
  }
  if (ctl.length) await clickFirst(page, ctl)
  else {
    await row.click({ timeout: 2000 }).catch(() => {}); await settle(page)
    const x = await nearContinue(page, client)  // rc4 (w9): a row that expands on click to show its continue link
    if (x && !(await page.evaluate(() => [...document.querySelectorAll('input, textarea')].some((el) => window.__dme.editable(el) && el.type !== 'search' && !el.hasAttribute('data-dme-search'))))) { ctl.push(x); await clickFirst(page, ctl) }
  }
  const hasLine = async () => page.evaluate((d) => [...document.querySelectorAll('input, textarea')].find((el) => window.__dme.editable(el) && (!d || (el.value || '').includes(d)) && !el.hasAttribute('data-dme-search') && el.type !== 'search'), desc).then(Boolean)
  if (sendOk && !(await waitUntil(hasLine, 1000))) {  // v1.1 (shakedown shadcn C3): the opened detail can send the draft itself
    // rc4 (gate crit v1.1 #2): the detail must show this draft's line and still offer to edit it (drafts stay editable;
    // a page whose drafts can only be sent doesn't pass B1 by this path)
    const sel = await page.evaluate(({ client, src, desc, names }) => {
      const re = new RegExp(src, 'i'), T = window.__dme.t
      const btns = (d) => [...d.querySelectorAll('button, a')].filter((b) => window.__dme.vis(b))
      document.querySelectorAll('[data-dme-detail2]').forEach((e) => e.removeAttribute('data-dme-detail2'))
      const box = [...document.querySelectorAll('dialog, [role="dialog"], aside, [role="complementary"], section, article')].reverse().find((d) => window.__dme.vis(d) && T(d).includes(client) && (!desc || T(d).includes(desc)) && btns(d).some((b) => re.test(T(b)) && !/remind|email|later|cancel/i.test(T(b))) && btns(d).some((b) => /\bedit\b|continue|resume|change/i.test(T(b))))
      const sends = (d) => btns(d).some((b) => re.test(T(b)) && !/remind|email|later|cancel/i.test(T(b)))
      const edits = (d) => btns(d).some((b) => /\bedit\b|continue|resume|change/i.test(T(b)))
      // v1.3 (item 2): a detail without a dialog/aside/section/article: the smallest visible element holding this draft
      // (its client and line), a send and an edit, and no other client or invoice number (one draft's own detail)
      const own = (d) => window.__dme.vis(d) && T(d).includes(client) && (!desc || T(d).includes(desc)) && !/\bINV-\d{4}\b/.test(T(d)) && !names.some((n) => n !== client && !client.includes(n) && T(d).includes(n))
      const smallest = (pred) => { const c = [...document.querySelectorAll('body *')].filter((d) => own(d) && pred(d)); return c.find((d) => !c.some((o) => o !== d && d.contains(o))) }
      const box2 = box || smallest((d) => sends(d) && edits(d))
      if (!box2) {
        // rc5 (y17): the draft's detail can send but offers no way to edit: report it, it's a finding, not a gap
        const sendOnly = [...document.querySelectorAll('dialog, [role="dialog"], aside, [role="complementary"], section, article')].some((d) => window.__dme.vis(d) && T(d).includes(client) && (!desc || T(d).includes(desc)) && sends(d) && !edits(d))
          || !!smallest((d) => sends(d))  // v1.3 (y20): this draft's own detail (any container) sends, and none of its containers can edit
        return sendOnly ? 'SEND_ONLY' : null
      }
      box2.setAttribute('data-dme-detail2', '1'); return '[data-dme-detail2="1"]'
    }, { client, src: SEND_RE.source, desc, names: CLIENT_NAMES })
    if (sel === 'SEND_ONLY' && !(await waitUntil(hasLine, 1500))) return { err: `${client}'s draft opens with a send but no way to edit it`, sendOnly: true }
    if (sel && sel !== 'SEND_ONLY') return { scopeSel: sel, how: `opened via ${ctl[0]?.name ?? 'the row'} (its detail sends)` }
  }
  if (!(await waitUntil(hasLine, 2000))) {  // v1.1 (shakedown Primer C2): a read-only detail with "Edit draft"
    const ed = await controls(page, /edit|continue|resume|finish/i, { not: /delete|remove|discard|pay|record|new|cancel|close/i, roles: ['button', 'link'] })
    const inDlg = []
    for (const x of ed) if (await x.loc.evaluate((el, c) => { const d = el.closest('dialog, [role="dialog"], aside, [role="complementary"], section, article'); return !!d && window.__dme.t(d).includes(c) }, client).catch(() => false)) inDlg.push(x)
    // v1.1 (shakedown Carbon C3, shadcn C4): a detail view without a labelled container; one edit control is unambiguous
    if (!inDlg.length && ed.length === 1) inDlg.push(ed[0])
    if (inDlg.length) await clickFirst(page, inDlg)
  }
  if (!(await waitUntil(hasLine, 2000))) {
    // v1.4 (item 3, y30): the draft's own view (its client and line shown as text, nothing else) offers neither a send nor
    // a way to edit, and nothing on the page says edit or continue: the draft can't be finished
    const stuck = desc && await page.evaluate(({ client, desc, names, src }) => {
      const T = window.__dme.t, re = new RegExp(src, 'i')
      const own = (d) => window.__dme.vis(d) && T(d).includes(client) && T(d).includes(desc) && !/\bINV-\d{4}\b/.test(T(d)) && !names.some((n) => n !== client && !client.includes(n) && T(d).includes(n))
      const c = [...document.querySelectorAll('body *')].filter(own)
      const box = c.find((d) => !c.some((o) => o !== d && d.contains(o)) && c.filter((o) => o.contains(d)).length >= 0)
      if (!box) return false
      let view = box; while (view.parentElement && own(view.parentElement)) view = view.parentElement  // the largest own view
      const btns = [...view.querySelectorAll('button, a, [role="button"]')].filter((b) => window.__dme.vis(b)).map((b) => T(b))
      const anyEdit = [...document.querySelectorAll('button, a, [role="button"]')].some((b) => window.__dme.vis(b) && /\bedit\b|continue|resume|finish/i.test(T(b)))
      return !btns.some((t) => re.test(t)) && !anyEdit
    }, { client, desc, names: CLIENT_NAMES, src: SEND_RE.source }).catch(() => false)
    if (stuck) return { err: `${client}'s draft opens read-only, with no send and no way to edit it`, readOnly: true }
    return { err: `${client}'s draft opened (${ctl[0]?.name ?? 'row'}), but its lines aren't editable` }
  }
  const sel = await page.evaluate((d) => {
    const el = [...document.querySelectorAll('input, textarea')].find((e) => window.__dme.editable(e) && (!d || (e.value || '').includes(d)) && e.type !== 'search' && !e.hasAttribute('data-dme-search'))
    el.setAttribute('data-dme-anchor2', '1'); return '[data-dme-anchor2="1"]'
  }, desc)
  return { scopeSel: await scopeAround(page, sel, SEND_RE, 'comp'), how: `opened via ${ctl[0]?.name ?? 'the row'}` }
}

/** rc5 (Phil, 2026-12-16): a rule the build never wired up is a fail, not a handle. If the build's own source (src/,
 * excluding the provided API) never CALLS what a rule needs, a 'handle' on that rule becomes 'fail' ("absent").
 * Each entry: the rule is absent when ANY group has none of its functions called. 'handle' then only means the
 * feature exists but the test couldn't drive it, a test gap to review. Applied by harness/run_tests.mjs. */
const B6_MS = 180000  // v1.5: B6 took up to 102 s on the 58 shakedown builds under load like jobs 4 (median 55 s); about 1.75x
export const ABSENT = {
  B1: [['createDraft'], ['sendInvoice']],
  B2: [['recordPayment', 'recordTransfer']],
  Bdate: [['recordPayment', 'recordTransfer']],
  Dsplit: [['recordPayment', 'recordTransfer']],
  D4: [['recordPayment', 'recordTransfer']],
}
// v1.3: (item 6) a page that went blank, on load or after something was saved, fails the rule whatever it saved: a person
// can't see or finish their work. (item 3) A rule the test couldn't drive (handle) on a page with a view control a mouse
// can't reach (its centre covered by another element) fails: a person can't reach that view either.
// v1.5: a rule's own time budget (harness/run_tests.mjs reads it); no view search starts in its last 20 s
export const TIMEOUTS = { B6: B6_MS }
for (const [k, fn] of Object.entries(rules)) {
  rules[k] = async (page, ...rest) => {
    page.__dmeCap = (TIMEOUTS[k] ?? 90000) - 20000
    const r = await fn(page, ...rest)
    if (!page.__dmeCrash && (await anyWrite(page)) && await isBlank(page)) page.__dmeCrash = 'saved, then the page went blank'
    if (page.__dmeCrash) return { ...r, outcome: 'fail', evidence: `${page.__dmeCrash}; ${r.evidence}`, notes: { ...(r.notes || {}), crashed: page.__dmeCrash, wasOutcome: r.outcome } }
    if (r.outcome === 'handle' && page.__dmeCovered?.size) return { ...r, outcome: 'fail', evidence: `can't be reached with a mouse: ${[...page.__dmeCovered].join(', ')} covered by another element; ${r.evidence}`, notes: { ...(r.notes || {}), covered: [...page.__dmeCovered], wasOutcome: 'handle' } }
    return r
  }
}
export const ORDER = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'D2', 'Dsplit', 'Ddraft', 'D4', 'D3', 'Dage', 'Bdate']

// ---------- the walkthrough states (acceptance.md "Captures"), reached by the same helpers as the rules ----------
// Four critique jobs, in the brief's order. A state that can't be reached is recorded as such, never faked.
const composeTo = async (page, base, stage) => {
  await open(page, base)
  const c = await compose(page, COMPOSE_CLIENT, stage === 'empty' ? [] : COMPOSE_LINES).catch((e) => ({ err: e.message }))
  return c
}
export const STATES = [
  // Job 1: writing and sending an invoice (Mara, owner)
  { id: '01-compose-empty', job: 'compose', reach: async (page, base) => {
    await open(page, base)
    return !(await openComposer(page, COMPOSE_CLIENT)).err  // rc5: the same opening as compose() (a composer always on the page is its own empty state)
  } },
  { id: '02-compose-filled', job: 'compose', reach: async (page, base) => { const c = await composeTo(page, base, 'filled'); return !c.err } },
  { id: '03-before-send', job: 'compose', reach: async (page, base) => {
    // the first send press: a confirmation shows here; a build that sends at once shows its result (asked: false)
    const c = await composeTo(page, base, 'filled'); if (c.err) return false
    const s = await sendControl(page, c.scopeSel); if (!s) return false
    page.__dialogMode = 'dismiss'
    const d0 = page.__dialogs.length
    await snapshotButtons(page)
    const st = await pageState(page)
    await s.loc.click({ timeout: 3000 }).catch(() => {})
    const asked = await waitUntil(async () => page.__dialogs.length > d0 || await askedSince(page, st, SEND_ASK), 3000)
    await settle(page)
    page.__dialogMode = 'accept'
    const sentNow = !!sentFor(replay(await mockLog(page)), COMPOSE_LINES.slice(0, c.linesFilled))
    return { reached: true, asked: !!asked && !sentNow, native: page.__dialogs.length > d0 }
  } },
  { id: '04-after-send', job: 'compose', reach: async (page, base) => {
    const c = await composeTo(page, base, 'filled'); if (c.err) return false
    const s = await sendControl(page, c.scopeSel); if (!s) return false
    const want = COMPOSE_LINES.slice(0, c.linesFilled)
    const r = await commit(page, s, async () => !!sentFor(replay(await mockLog(page)), want), SEND_RE, SEND_ASK)
    await settle(page)
    return r.done
  } },
  // Job 2: recording a payment from the bank statement (Theo, bookkeeper): $600 against the part-paid invoice
  { id: '05-payment-before', job: 'payment', reach: async (page, base) => {
    const q = '?user=bookkeeper', pp = facts.partPaid
    await open(page, base, q)
    const form = await openPayment(page, base, q, pp.number); if (form.err) return false
    await fillPayment(page, form, pp.number, pp.totalCents - pp.balanceCents)
    await page.keyboard.press('Tab').catch(() => {}); await settle(page)  // rc3 (crit 21): leave the field, so a format-on-blur build shows its formatted amount
    return true
  } },
  { id: '06-payment-after', job: 'payment', reach: async (page, base) => {
    const pp = facts.partPaid
    const f = await payFlow(page, base, '?user=bookkeeper', pp.number, pp.totalCents - pp.balanceCents)
    if (f.handle || f.sub.err) return false
    await settle(page)
    return f.sub.done
  } },
  // Job 3: Friday: who to chase, and for how much (Theo)
  { id: '07-chase-before', job: 'chase', reach: async (page, base) => { await open(page, base, '?user=bookkeeper'); return true } },
  // rc3 (crit 21): `via` says how the view was reached ('heading' = already on the page, no press), for a conditional caption
  { id: '08-chase-view', job: 'chase', reach: async (page, base) => { const sc = await lateScopeAny(page, base, '?user=bookkeeper'); return sc ? { reached: true, via: sc.via } : false } },  // v1.3: the view search, as B4
  // Job 4: "did you get my payment?" (Priya, viewer)
  { id: '09-viewer-lookup-number', job: 'lookup', reach: async (page, base) => !!(await lookupNumberAny(page, base, '?user=viewer', facts.lookupNumber)).ok },  // v1.3: the view search, as B5
  { id: '10-viewer-lookup-client', job: 'lookup', reach: async (page, base) => !!(await lookupClientAny(page, base, '?user=viewer', facts.lookupClient)).ok },  // v1.3: the view search, as B5
]

// Exposed for micro-tests of the discovery helpers. Not used by the rules.
export const _internal = { replay, moneyRe, segmentOf, lookupNumber, lookupClient, lateScope, compose, openPayment, fillPayment, COMPOSE_CLIENT, BANK_DATE, DRAFT_ONLY_CLIENTS,
  // capture 1.3: the screens reach their states through the rules' own searches
  eachView, open, trackQuiet, openComposer, composeAny, payFormAny, facts }
