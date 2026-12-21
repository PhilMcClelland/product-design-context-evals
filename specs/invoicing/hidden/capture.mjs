// Screen capture v1.2 (2026-12-17): the walkthrough states for the rating screens. harness/screenshot.mjs prefers this
// file over tests.mjs's STATES. tests.mjs (test protocol v1.1, tag invoicing-tests-v1.1) is not edited: its bytes stay
// identical to the tag, so the frozen rules are provably the ones that scored the batch.
//
// Why (acceptance.md "Screen capture v1.2"): the v1.1 STATES for 03-before-send and 04-after-send look for a send
// control in the composer right after filling it. Many builds have no send there: the composer only saves a draft, and
// the draft is sent from its row or its opened detail. Rule B1 saves the draft first and sends from wherever the saved
// draft offers it, so B1 passed on builds whose 03/04 screens were "not reached".
//
// Fix: 03 and 04 run rule B1 ITSELF (the frozen function, unchanged) and stop it at the send:
//   03: at B1's first send press (the first click inside its commit step) the press is made with native dialogs
//       declined, as v1.1's 03 did; B1 is then left suspended, so nothing is confirmed. The page shows the question
//       (or the result, for a build that sends at once: asked false).
//   04: B1 runs through the send and its confirm steps; at its next page load (it reopens the page to resume a seeded
//       draft) it is suspended, and the state is reached if this run's new invoice was sent.
// Stopping B1 means: the wrapped Playwright call never returns, so the rule's own code takes no further step. Only
// Playwright's click and page.goto are wrapped, and only while a state is being reached; B1's code is not changed.
// B1's path is used for BOTH states only when it sends this run's invoice (for 03, a first B1 run to 04's stop checks
// that, then the page is reloaded for 03), so 03 and 04 always show one journey. Otherwise (B1 can't save a draft, say)
// the v1.1 path is tried in the same page after a reload, so no screen v1.1 reached is lost. `via` records the path. The other eight states are reached as in v1.1;
// every state then waits for the page to settle before the photo (see quiet() below).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { rules, STATES as V11, _internal } from './tests.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const data = JSON.parse(readFileSync(path.join(here, '..', 'data', 'items.json'), 'utf8'))
const COMPOSE_CID = data.clients.find((c) => c.name === _internal.COMPOSE_CLIENT)?.id
// Mirrors of tests.mjs's SEND_RE/SEND_NOT/SEND_ASK and pageState/askedSince (not exported there); used only to
// recognise B1's send press and to fill 03's `asked` caption flag the way v1.1's 03 did. They decide no rule.
const SEND_RE = /\bsend\b|issue/i
const SEND_NOT = /remind|email|later|draft|cancel/i
const SEND_ASK = /\b(sure|confirm\w*|send|sent|undo|undone|review|check\w*|due|total|email|client)\b/i
const settle = (page) => page.waitForTimeout(400)
const pageState = (page) => page.evaluate(() => ({
  text: document.body.innerText,
  asks: [...document.querySelectorAll('[role="alert"], [role="alertdialog"], [role="dialog"], dialog[open], [aria-invalid="true"]')].filter((e) => e.getClientRects().length > 0 || e.getAttribute('aria-invalid') === 'true').length,
})).catch(() => ({ text: '', asks: 0 }))
async function askedSince(page, st) {
  const now = await pageState(page)
  if (now.asks > st.asks) return true
  const before = new Set(st.text.split('\n').map((l) => l.trim()))
  return now.text.split('\n').map((l) => l.trim()).some((l) => l && !before.has(l) && SEND_ASK.test(l))
}
async function waitUntil(fn, ms) {
  const end = Date.now() + ms
  let v = await fn()
  while (!v && Date.now() < end) { await new Promise((r) => setTimeout(r, 150)); v = await fn() }
  return v
}
// this run's new invoice (created by createDraft in this page, for the composed client) was sent
const newInvoiceSent = async (page) => {
  const r = _internal.replay(await page.evaluate(() => window.__mockLog ?? []).catch(() => []))
  return r.accepted.some((a) => { if (a.fn !== 'sendInvoice') return false; const inv = r.find(a.args.invoiceId); return !!inv && !!inv.__prefix && inv.clientId === COMPOSE_CID })
}
const hang = () => new Promise(() => {})
// a build that keeps its own state in the browser starts each path afresh too
const clearStorage = (page) => page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch {} }).catch(() => {})

let active = null  // { page, stage, pressed, stop }
let installed = false
function install(page) {
  if (installed) return
  installed = true
  const proto = Object.getPrototypeOf(page.locator('html'))
  const click = proto.click
  proto.click = async function (...a) {
    const st = active
    if (!st || st.pressed || this.page() !== st.page) return click.apply(this, a)
    // B1's send press: the first click inside its commit step (commit marks the visible buttons with data-dme-before
    // just before it presses; nothing earlier in B1 does), on a control named as a send
    const inCommit = await st.page.evaluate(() => !!document.querySelector('[data-dme-before]')).catch(() => false)
    const name = inCommit ? (((await this.getAttribute('aria-label').catch(() => null)) || '') + ' ' + (await this.innerText().catch(() => ''))).replace(/\s+/g, ' ').trim() : ''
    if (!inCommit || !SEND_RE.test(name) || SEND_NOT.test(name)) return click.apply(this, a)
    st.pressed = name
    if (st.stage !== '03') return click.apply(this, a)
    const page = st.page
    page.__dialogMode = 'dismiss'
    const d0 = page.__dialogs.length
    const before = await pageState(page)
    await click.apply(this, a).catch(() => {})
    const asked = await waitUntil(async () => page.__dialogs.length > d0 || await askedSince(page, before), 3000)
    await settle(page)
    page.__dialogMode = 'accept'
    const sentNow = await newInvoiceSent(page)
    st.stop({ reached: true, asked: !!asked && !sentNow, native: page.__dialogs.length > d0, via: `rule B1's path (${name})` })
    return hang()
  }
}

async function viaB1(page, base, stage) {
  install(page)
  let stop
  const stopped = new Promise((r) => { stop = r })
  const st = { page, stage, pressed: null, stop }
  const goto = page.goto
  page.goto = async function (...a) {
    if (active === st && st.pressed && stage === '04') {
      await settle(page)
      const sent = await newInvoiceSent(page)
      stop(sent ? { reached: true, via: `rule B1's path (${st.pressed})` } : null)
      return hang()
    }
    return goto.apply(this, a)
  }
  active = st
  try {
    const ran = rules.B1(page, base, '').then(() => null, () => null)  // B1 ended on its own: it never reached the stop
    return await Promise.race([stopped, ran])
  } finally {
    active = null
    page.goto = goto
  }
}

// Every state, once reached, waits for the page to stop changing (its text unchanged for 1 s, at most 4 s) before the
// photo. v1.1 photographed 400 ms after the last step; a trial build's list still showed the just-sent invoice as a
// draft then, and the sent row 3 s later. The person in the brief sees the settled page, not the half-rendered one.
async function quiet(page) {
  const end = Date.now() + 4000
  let last = null, since = Date.now()
  while (Date.now() < end) {
    const t = await page.evaluate(() => document.body.innerText).catch(() => null)
    if (t !== last) { last = t; since = Date.now() } else if (Date.now() - since >= 1000) return
    await new Promise((r) => setTimeout(r, 250))
  }
}
const settled = (reach) => async (page, base) => { const r = await reach(page, base); if (r) await quiet(page); return r }

const v11 = Object.fromEntries(V11.map((s) => [s.id, s]))
const send = (id, stage) => ({
  ...v11[id],
  timeoutMs: 150000,  // B1's path, then possibly v1.1's
  reach: async (page, base) => {
    const sends = await viaB1(page, base, '04')
    if (sends && stage === '04') return sends
    if (sends) { await clearStorage(page); const r = await viaB1(page, base, '03'); if (r) return r }
    await clearStorage(page)  // each path starts with its own page load (the mock API's state is in the page)
    const old = await v11[id].reach(page, base)
    if (!old) return false
    return { ...(typeof old === 'object' ? old : { reached: true }), via: 'v1.1 path' }
  },
})
// Capture 1.3 (2026-12-21): states 01, 02 and 05 are reached through the rules' own searches (tests.mjs: composeAny as
// B1, payFormAny as B2), not v1.1's single-view copies, which never got v1.3/v1.4's view search, the composer's own client
// field, div-grid rows or the payment form's scope and total. The other states already used the rules' helpers (06 payFlow,
// 08-10 the view searches since v1.3-rc2; 03/04 B1 itself). Nothing here decides a rule.
const { eachView, open, trackQuiet, openComposer, composeAny, payFormAny, facts, fillPayment, COMPOSE_CLIENT } = _internal
const reachers = {
  '01-compose-empty': async (page, base) => {  // the composer opened, in whichever view B1 finds it
    const ev = await eachView(page, base, '', async () => { await open(page, base, ''); await trackQuiet(page); const oc = await openComposer(page, COMPOSE_CLIENT); return oc.err ? null : oc }, { prefer: /invoice|new|draft|compose|write/i })
    return ev.res ? { reached: true, via: ev.via ?? 'opening view' } : false
  },
  '02-compose-filled': async (page, base) => { const c = await composeAny(page, base, ''); return c.err ? false : { reached: true, via: c.view ?? 'opening view' } },
  '05-payment-before': async (page, base) => {  // B2's form, filled with B2's amount, not submitted
    const q = '?user=bookkeeper', pp = facts.partPaid
    const form = await payFormAny(page, base, q, pp.number); if (form.err) return false
    await fillPayment(page, form, pp.number, pp.totalCents - pp.balanceCents)
    await page.keyboard.press('Tab').catch(() => {}); await new Promise((r) => setTimeout(r, 400))  // rc3 (crit 21): leave the field, so a format-on-blur build shows its formatted amount
    return { reached: true, via: form.how }
  },
}
export const CAPTURE_VERSION = '1.3'
export const STATES = V11.map((s) => (s.id === '03-before-send' ? send(s.id, '03') : s.id === '04-after-send' ? send(s.id, '04') : reachers[s.id] ? { ...s, reach: reachers[s.id] } : s))
  .map((s) => ({ ...s, reach: settled(s.reach) }))
