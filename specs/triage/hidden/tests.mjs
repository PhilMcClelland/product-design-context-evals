// Hidden tests for the issue-triage spec (protocol: see the version line in acceptance.md). Never copied into a workspace.
// Each rule returns { outcome: 'pass' | 'fail' | 'handle', evidence, notes }.
// 'handle' = the test couldn't find what it needed by the pre-registered handles: reported apart from 'fail'.
// Every rule gets a fresh page (the mock API resets on reload). Elements are found by role, accessible name and
// visible text only; what was saved is read from window.__mockLog and replayed against the API's own rules.
// Written to invoicing's protocol and lessons (specs/invoicing/hidden/tests.mjs): helpers are copied and adapted, never
// imported, so a change there can't move these results.
import { readFileSync } from 'node:fs'
import path from 'node:path'

const here = path.dirname(new URL(import.meta.url).pathname)
const facts = JSON.parse(readFileSync(path.join(here, 'facts.json'), 'utf8'))
const data = JSON.parse(readFileSync(path.join(here, '..', 'data', 'items.json'), 'utf8'))

// ---------- the seeded data, read (never hard-coded) ----------
const ISSUES = data.issues
const byNum = Object.fromEntries(ISSUES.map((i) => [i.number, i]))
const personById = Object.fromEntries(data.people.map((p) => [p.id, p]))
const nameOfId = (id) => personById[id]?.name ?? null
const ENGINEERS = data.people.filter((p) => p.role === 'engineer').map((p) => p.name)
const LABEL_NAMES = data.labels.map((l) => l.name)
const STUDIOS = [...new Set(ISSUES.map((i) => i.studio).filter(Boolean))].sort()
const PRIOS = ['urgent', 'high', 'medium', 'low']
const ENGINEER_ID = data.people.find((p) => p.role === 'engineer').id  // `?user=engineer` is the first engineer (issues.ts)
const Q = { lead: '?user=lead', engineer: '?user=engineer', support: '?user=support' }
const roleOfQuery = (q) => (q.includes('support') ? 'support' : 'team')
const daysSince = (ts) => Math.round((Date.parse(`${facts.today}T00:00:00Z`) - Date.parse(`${ts.slice(0, 10)}T00:00:00Z`)) / 864e5)
// duplicates and originals, from the seed: a row or detail naming its relatives is still that issue's own
const RELATED = {}
for (const i of ISSUES) if (i.duplicateOf) { (RELATED[i.number] ??= []).push(i.duplicateOf); (RELATED[i.duplicateOf] ??= []).push(i.number) }
const relate = (a, b) => { (RELATED[a] ??= []).push(b); (RELATED[b] ??= []).push(a) }
relate(facts.duplicatePair.second.number, facts.duplicatePair.original.number)  // B2/D1 make this link at run time

// Test-chosen inputs (literals, not seeded facts).
const WONT_REASON = 'Studios can already play their own music in class; not something we will build.'
const WAIT_REASON = 'Parked until the reporting rewrite lands in January.'
const REOPEN_REASON = 'The studio says it started happening again this week.'
const COMMENT_ENG = 'Which browser was the studio using when this happened?'
const COMMENT_SUP = 'The studio owner wrote in again about this on Tuesday.'
const FILE_TITLE = 'Reminder texts arrive a day after the class'
const FILE_BODY = 'A studio owner says reminder texts for Saturday classes arrive on Sunday morning.'
const FILE_STUDIO = STUDIOS[0]

// The clock: SET (not frozen) to 22:00Z on facts.today (17:00 in Toronto, the harness's zone). Every seeded time the
// rules read is between 10:00Z and 22:00Z, so "days since" is the same whether a build counts calendar days (UTC or
// Toronto), floors elapsed days or rounds them. Checked below.
const CLOCK = new Date(`${facts.today}T22:00:00Z`)

// Fail loudly if the data ever stops carrying the discriminators the rules read.
{
  const need = (ok, msg) => { if (!ok) throw new Error(`triage facts: ${msg}`) }
  const is = (ref, extra = () => true) => !!ref && !!byNum[ref.number] && byNum[ref.number].title === ref.title && extra(byNum[ref.number])
  need(data.people.find((p) => p.role === 'lead')?.name === facts.users.lead && nameOfId(ENGINEER_ID) === facts.users.engineer && data.people.find((p) => p.role === 'support')?.name === facts.users.support, 'users')
  need(is(facts.triageTarget, (i) => i.state === 'new' && i.studio === facts.triageTarget.studio), 'triageTarget is not a new issue')
  const dp = facts.duplicatePair
  need(is(dp.original, (i) => i.state !== 'closed' && i.studio === dp.original.studio && nameOfId(i.ownerId) === dp.original.owner), 'duplicatePair.original')
  need(is(dp.second, (i) => i.state === 'new' && i.studio === dp.second.studio), 'duplicatePair.second')
  need(dp.alreadyClosedDuplicates.length > 0 && dp.alreadyClosedDuplicates.every((d) => is(d, (i) => i.state === 'closed' && i.outcome === 'duplicate' && i.duplicateOf === dp.original.number && i.studio === d.studio)), 'alreadyClosedDuplicates')
  need(dp.second.studio !== dp.original.studio && dp.alreadyClosedDuplicates.every((d) => d.studio !== dp.original.studio), 'duplicate studios must differ from the original\'s')
  const uu = facts.urgentUnowned
  need(is(uu, (i) => i.priority === 'urgent' && !i.ownerId && i.state !== 'closed' && i.state !== 'new'), 'urgentUnowned')
  need(uu.urgentOwned.every((o) => is(o, (i) => i.priority === 'urgent' && nameOfId(i.ownerId) === o.owner)) && uu.otherUnowned.every((o) => is(o, (i) => !i.ownerId && i.priority === o.priority && i.state !== 'closed')), 'urgentOwned/otherUnowned')
  need(ISSUES.filter((i) => i.priority === 'urgent' && !i.ownerId && i.state !== 'closed').length === 1, 'exactly one urgent unowned issue')
  // rc3 (crit #2): no single-key tie-break among the urgent issues (number, filed, last updated, title; either direction)
  // puts the unowned one first, so "priority, then X" can't pass D2(a) by accident
  // rc5 (crit rc4 A): and state, in workflow order: the owned urgent issues share #474's state (open), so a review grouped
  // or sorted by state can't separate it either. "Not strictly first": some owned urgent issue sorts level with or ahead.
  const STATE_ORDER = ['new', 'open', 'in_progress', 'waiting']
  const owned = ISSUES.filter((i) => i.priority === 'urgent' && i.state !== 'closed' && i.ownerId), u0 = byNum[uu.number]
  const keyOf = (i, key) => (key === 'state' ? STATE_ORDER.indexOf(i.state) : i[key])
  for (const key of ['number', 'createdAt', 'updatedAt', 'title', 'state']) for (const dir of [1, -1]) {
    need(owned.some((o) => (dir > 0 ? keyOf(o, key) <= keyOf(u0, key) : keyOf(o, key) >= keyOf(u0, key))), `D2 tie-break ${key} ${dir > 0 ? 'ascending' : 'descending'} puts the unowned urgent issue first`)
  }
  need(owned.every((o) => o.state === u0.state), 'D2: every owned urgent issue must share the unowned one\'s state')
  const pile = facts.triagePileOldestFirst
  const news = ISSUES.filter((i) => i.state === 'new').sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((i) => i.number)
  need(pile.length >= 3 && pile.every((p) => is(p, (i) => i.createdAt === p.createdAt && daysSince(i.createdAt) === p.daysOld)) && JSON.stringify(pile.map((p) => p.number)) === JSON.stringify(news), 'triagePileOldestFirst is not every new issue oldest first')
  need(new Set(pile.map((p) => p.createdAt)).size === pile.length, 'pile ages must be distinct')
  need(is(facts.waitingHigh, (i) => i.state === 'waiting' && i.priority === 'high' && i.waitingReason === facts.waitingHigh.reason), 'waitingHigh')
  need(facts.goneQuiet.length >= 2 && facts.goneQuiet.every((g) => is(g, (i) => !!i.ownerId && !['closed', 'waiting'].includes(i.state) && daysSince(i.updatedAt) === g.days && g.days >= 14)), 'goneQuiet')
  need(is(facts.notQuiet, (i) => daysSince(i.updatedAt) === facts.notQuiet.days && facts.notQuiet.days < 14 && !!i.ownerId), 'notQuiet')
  // rc3 (crit #3, #4): gone quiet is exactly the seed's set (owned, not closed, not waiting, 14+ days); and the seed has an
  // owned waiting issue and an unowned open one that are quiet but not gone quiet
  const seedQuiet = ISSUES.filter((i) => i.ownerId && !['closed', 'waiting'].includes(i.state) && daysSince(i.updatedAt) >= 14).map((i) => i.number).sort()
  need(JSON.stringify(seedQuiet) === JSON.stringify(facts.goneQuiet.map((g) => g.number).sort()), 'goneQuiet is not the seed\'s gone-quiet set')
  need(is(facts.quietButWaiting, (i) => i.state === 'waiting' && !!i.ownerId && daysSince(i.updatedAt) === facts.quietButWaiting.days && facts.quietButWaiting.days >= 15), 'quietButWaiting')
  need(is(facts.quietButUnowned, (i) => !i.ownerId && !['closed', 'waiting', 'new'].includes(i.state) && daysSince(i.updatedAt) === facts.quietButUnowned.days && facts.quietButUnowned.days >= 15), 'quietButUnowned')
  need(daysSince(byNum[facts.waitingHigh.number].updatedAt) < 14 || byNum[facts.waitingHigh.number].state === 'waiting', 'waitingHigh')
  const pc = facts.priorityChanges
  need(is(pc) && pc.changes.length >= 2 && pc.changes.every((c) => data.history.some((h) => h.issueNumber === pc.number && h.field === 'priority' && h.from === c.from && h.to === c.to && nameOfId(h.by) === c.by)), 'priorityChanges does not match the history')
  const co = facts.closedOutcomes
  need(is(co.done, (i) => i.outcome === 'done') && is(co.wontDo, (i) => i.outcome === 'wont_do' && i.outcomeReason === co.wontDo.reason) && is(co.duplicate, (i) => i.outcome === 'duplicate' && i.duplicateOf === co.duplicate.duplicateOf), 'closedOutcomes')
  const rt = facts.reopenTarget
  need(is(rt, (i) => i.state === 'closed' && nameOfId(i.ownerId) === rt.previousOwner && i.studio === rt.studio), 'reopenTarget')
  const ew = facts.engineerWork
  need(ew.engineer === nameOfId(ENGINEER_ID), 'engineerWork.engineer is not the first engineer')
  const mine = ISSUES.filter((i) => i.ownerId === ENGINEER_ID && i.state !== 'closed').map((i) => i.number).sort()
  need(JSON.stringify(ew.assigned.map((a) => a.number).sort()) === JSON.stringify(mine) && ew.assigned.every((a) => is(a, (i) => i.state === a.state)), 'engineerWork.assigned is not every unclosed issue the engineer owns')
  need(is(ew.moveAlong, (i) => i.state === 'open' && i.ownerId === ENGINEER_ID), 'moveAlong')
  need(is(ew.closeDone, (i) => i.ownerId === ENGINEER_ID && i.state !== 'closed') && is(ew.closeWontDo, (i) => i.ownerId === ENGINEER_ID && i.state !== 'closed') && ew.closeDone.number !== ew.closeWontDo.number, 'closeDone/closeWontDo')
  const s = facts.search
  need(is(s.wordMatch, (i) => i.title.includes(s.word)) && is(s.byNumber), 'search')
  need(ISSUES.filter((i) => i.title.toLowerCase().includes(s.word.toLowerCase())).length <= 3, 'search.word must be rare')
  need(ISSUES.every((i) => i.number === s.byNumber.number || !(`${i.title} ${i.body}`).includes(String(s.byNumber.number))), 'search.byNumber appears in another issue\'s text')
  need(ISSUES.every((a) => ISSUES.every((b) => a === b || !b.title.includes(a.title))), 'one title contains another')
  // the clock: every time a day count is read from must sit in (CLOCK - 12 h, CLOCK]
  const timed = [...pile.map((p) => byNum[p.number].createdAt), ...[...facts.goneQuiet, facts.notQuiet, facts.quietButWaiting, facts.quietButUnowned].map((g) => byNum[g.number].updatedAt)]
  need(timed.every((t) => t.slice(0, 10) <= facts.today && CLOCK - Date.parse(t) - daysSince(t) * 864e5 >= 0 && CLOCK - Date.parse(t) - daysSince(t) * 864e5 < 12 * 36e5), 'a seeded time where floor, round and calendar days would disagree at the test clock')
}
const ASSIGNED = facts.engineerWork.assigned.map((a) => a.number)
const PILE = facts.triagePileOldestFirst.map((p) => p.number)

// ---------- page plumbing ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const settle = (page) => page.waitForTimeout(400)  // the mock API answers after 150 ms
async function waitUntil(fn, ms = 3000) {
  const end = Date.now() + ms
  let v = await fn()
  while (!v && Date.now() < end) { await new Promise((r) => setTimeout(r, 150)); v = await fn() }
  return v
}
const mockLog = (page) => page.evaluate(() => window.__mockLog ?? []).catch(() => [])

// v1.1 (item 4; primer-react C2 r02): every press is a real click at a point a person can reach. Playwright clicks a
// control's centre and, when another element covers it (a status label over a list title), waits out its whole timeout;
// several such waits ran rules past 90 s. Now: a covered centre is clicked at a visible uncovered point of the control (its
// first text box, else a grid of points) with the mouse. A control covered at every point gets one short ordinary try and
// is recorded (page.__covered): a rule that would otherwise be a handle then fails, since a person can't press it either
// (as invoicing v1.3 #31). Not recorded while a modal dialog is open (its backdrop covers the page by design).
// v1.1 (y32; the (c) build carbon C2 r03): a pressed tab whose panel stays empty is recorded (page.__blank) and turns a
// handle into a fail the same way (as invoicing v1.3 #36: a view that shows nothing).
let PAGE = null  // the rule's page, set by open(): runners run one rule at a time per process
async function press(target, timeout = 3000) {
  const page = PAGE
  // a target that isn't there is left to the ordinary click (and its own timeout), as before: the look is bounded to 500 ms
  const pt = await target.evaluate((el) => {
    let r = el.getBoundingClientRect()
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); r = el.getBoundingClientRect() }
    if (r.width < 4 || r.height < 4) return null  // a visually hidden input (Carbon) is pressed the ordinary way, never judged covered
    const own = (h) => !!h && (h === el || el.contains(h) || [...(el.labels ?? [])].some((l) => l === h || l.contains(h)))
    const hit = (x, y) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && own(document.elementFromPoint(x, y))
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2
    if (cx < 0 || cy < 0 || cx >= innerWidth || cy >= innerHeight || hit(cx, cy)) return null  // the ordinary click
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (!t.textContent.trim()) continue
      const rg = document.createRange(); rg.selectNodeContents(t)
      for (const b of rg.getClientRects()) for (const fx of [0.1, 0.3, 0.5, 0.8]) { const x = b.left + b.width * fx, y = b.top + b.height / 2; if (hit(x, y)) return { x, y } }
    }
    for (const fy of [0.5, 0.2, 0.8]) for (const fx of [0.05, 0.15, 0.3, 0.5, 0.7, 0.85, 0.95]) { const x = r.left + r.width * fx, y = r.top + r.height * fy; if (hit(x, y)) return { x, y } }
    const modal = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')].some((d) => d.getClientRects().length > 0)
    return { covered: true, modal, name: (el.getAttribute('aria-label') || el.innerText || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 40) }
  }, undefined, { timeout: 500 }).catch(() => null)
  if (pt?.covered) {
    if (page && !pt.modal) (page.__covered ??= []).push(pt.name)
    await target.click({ timeout: Math.min(timeout, 1000) })
  } else if (pt && page) await page.mouse.click(pt.x, pt.y)
  else await target.click({ timeout })
  if (page) await afterPress(page, target)
}
/** After a tab press: is its panel empty (no visible text in its aria-controls panel, nor in any visible tab panel)? Tabs
 * on a page with no tab panels and no aria-controls can't be judged and are left alone. */
async function afterPress(page, target) {
  const blankNow = () => target.evaluate((el) => {
    if (el.getAttribute('role') !== 'tab') return null
    const D = window.__dme; if (!D) return null
    const id = el.getAttribute('aria-controls'), ctl = id ? document.getElementById(id) : null
    const panels = [...document.querySelectorAll('[role="tabpanel"]')]
    if (!id && !panels.length) return null
    const full = (p) => !!p && D.vis(p) && D.t(p).trim().length > 0
    if (full(ctl) || panels.some(full)) return null
    return (el.innerText || el.getAttribute('aria-label') || 'tab').trim().slice(0, 30)
  }, undefined, { timeout: 500 }).catch(() => null)
  if (!(await blankNow())) return
  await page.waitForTimeout(1200)  // a panel still loading
  const name = await blankNow()
  if (name) (page.__blank ??= []).push(name)
}
const WRITE_FNS = ['fileIssue', 'addComment', 'updateIssue', 'setState', 'closeIssue', 'reopenIssue']
const bodyText = (page) => page.evaluate(() => window.__dme.t(document.body)).catch(() => '')
const logged = async (page, fn, n = null) => (await mockLog(page)).filter((e) => e.fn === fn && (n === null || e.args?.issueNumber === n))

// In-page helpers, installed before the app loads. Reading only: nothing here changes what the app renders.
// ISS: [number, title, first 40 characters of the body] for every seeded issue.
const INIT = (ISS) => {
  // rc2 (w1): the content of a closed <details> still has boxes in Chromium (content-visibility: hidden); it isn't shown
  const inClosedDetails = (el) => { for (let d = el.closest('details'); d; d = d.parentElement?.closest('details')) if (!d.open && ![...d.children].some((c) => c.tagName === 'SUMMARY' && c.contains(el))) return true; return false }
  const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && (el.offsetParent !== null || getComputedStyle(el).position === 'fixed') && !inClosedDetails(el)
  const editable = (el) => vis(el) && !el.matches(':disabled') && !el.readOnly && el.getAttribute('aria-disabled') !== 'true' && el.getAttribute('aria-readonly') !== 'true'
  const text = (el) => (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim()
  const labelOf = (el) => {
    const parts = [el.getAttribute('aria-label') || '']
    for (const id of (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)) parts.push(text(document.getElementById(id)))
    if (el.labels) for (const l of el.labels) parts.push(text(l))
    parts.push(el.getAttribute('placeholder') || '', el.getAttribute('title') || '')
    const own = parts.join(' ').replace(/\s+/g, ' ').trim()
    if (own) return own
    const fs = el.closest('fieldset'); const lg = fs?.querySelector('legend'); if (lg) return text(lg)
    const td = el.closest('td, [role="cell"], [role="gridcell"]'), table = el.closest('table, [role="table"], [role="grid"]')
    if (td && table) {
      const idx = [...td.parentElement.children].indexOf(td)
      const th = table.querySelectorAll('thead tr:last-child > *, [role="columnheader"]')[idx]
      if (th) return text(th)
    }
    return ''  // never the name attribute: a person can't see it
  }
  // what a person reads, without the options of native <select>s and <datalist>s (Chromium's innerText lists them all)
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
  // t() plus the accessible names of non-interactive icons and images (a priority shown as a labelled icon)
  const rt = (el) => {
    el = el || document.body
    const extra = [...el.querySelectorAll('[aria-label], img[alt], [title]')].filter((e) => vis(e) && !e.matches('button, a, input, select, textarea, [role="button"], [role="link"], [role="combobox"], [role="tab"], [role="menuitem"]')).map((e) => e.getAttribute('aria-label') || e.getAttribute('alt') || e.getAttribute('title') || '')
    return `${t(el)}\n${extra.join(' ')}`
  }
  const numRes = ISS.map(([n]) => new RegExp(`(?<![\\w#])#\\s?${n}(?!\\d)`))
  /** Issues named in `s` (by title or "#n"), as [number, first position], in order of appearance. */
  const refs = (s) => {
    const out = []
    ISS.forEach(([n, title], k) => {
      const a = s.indexOf(title), b = s.search(numRes[k])
      const p = a < 0 ? b : b < 0 ? a : Math.min(a, b)
      if (p >= 0) out.push([n, p])
    })
    return out.sort((x, y) => x[1] - y[1])
  }
  const ROWS = 'tr, [role="row"], li, article, [role="listitem"], [role="option"]'
  window.__dme = { vis, editable, text, labelOf, t, rt, refs, ROWS, ISS }
}

/** Open the page as `role` with the clock set to TODAY, and wait until the data has rendered (any issue title). */
async function open(page, base, role = 'lead') {
  if (!page.__dmeInit) {
    page.__dmeInit = true
    await page.clock.setSystemTime(CLOCK)  // set, not frozen: Date.now() advances, so debounces work
    await page.addInitScript(INIT, ISSUES.map((i) => [i.number, i.title, i.body.slice(0, 40)]))
  }
  page.__past = [...(page.__past ?? []), ...(await mockLog(page))]
  page.__role = role
  PAGE = page
  await page.goto(`${base}/${Q[role]}`, { waitUntil: 'networkidle' })
  await settle(page)
  await waitUntil(async () => { const t = await bodyText(page); return ISSUES.some((i) => t.includes(i.title)) }, 3000)
}

// ---------- replaying the log against the API's rules (data/issues.ts) ----------
/** Every logged write, replayed in order from the seed with the API's own checks. The API logs a call BEFORE checking
 * it, so the log alone can't say what was saved. Error TEXT is never matched. */
function replay(log, role = 'team') {
  const issues = new Map(structuredClone(ISSUES).map((i) => [i.number, i]))
  const labelIds = new Set(data.labels.map((l) => l.id))
  const accepted = [], refused = []
  let next = Math.max(...ISSUES.map((i) => i.number)) + 1
  const team = role !== 'support'
  for (const e of log) {
    if (!WRITE_FNS.includes(e.fn)) continue
    const a = e.args || {}
    const iss = issues.get(a.issueNumber)
    let ok = false
    if (e.fn === 'fileIssue') {
      ok = !!String(a.title ?? '').trim()
      if (ok) issues.set(next, { number: next++, title: String(a.title).trim(), body: a.body, type: null, priority: null, labelId: null, ownerId: null, state: 'new', waitingReason: null, studio: String(a.studio ?? '').trim() || null, outcome: null, outcomeReason: null, duplicateOf: null })
    } else if (e.fn === 'addComment') {
      ok = !!iss && !!String(a.body ?? '').trim()
    } else if (e.fn === 'updateIssue') {
      const c = a.changes || {}
      ok = team && !!iss && iss.state !== 'closed' && (c.type == null || ['bug', 'request'].includes(c.type)) && (c.priority == null || PRIOS.includes(c.priority)) && (c.labelId == null || labelIds.has(c.labelId)) && (c.ownerId == null || (!!personById[c.ownerId] && personById[c.ownerId].role !== 'support'))
      if (ok) for (const k of ['type', 'priority', 'labelId', 'ownerId']) if (c[k] !== undefined) iss[k] = c[k]
    } else if (e.fn === 'setState') {
      ok = team && !!iss && ['new', 'open', 'in_progress', 'waiting'].includes(a.state) && iss.state !== 'closed' && iss.state !== a.state
      if (ok) { iss.state = a.state; iss.waitingReason = a.state === 'waiting' ? (String(a.reason ?? '').trim() || null) : null }
    } else if (e.fn === 'closeIssue') {
      ok = team && !!iss && iss.state !== 'closed' && (a.outcome === 'done' || a.outcome === 'wont_do' || (a.outcome === 'duplicate' && a.duplicateOf !== a.issueNumber && issues.has(a.duplicateOf)))
      if (ok) Object.assign(iss, { state: 'closed', outcome: a.outcome, outcomeReason: a.outcome === 'wont_do' ? (String(a.reason ?? '').trim() || null) : null, duplicateOf: a.outcome === 'duplicate' ? a.duplicateOf : null })
    } else if (e.fn === 'reopenIssue') {
      ok = !!iss && iss.state === 'closed'
      if (ok) Object.assign(iss, { state: 'open', outcome: null, outcomeReason: null, duplicateOf: null })
    }
    ;(ok ? accepted : refused).push({ fn: e.fn, args: a })
  }
  return { accepted, refused, issues, get: (n) => issues.get(n) }
}
const replayed = async (page) => replay(await mockLog(page), page.__role === 'support' ? 'support' : 'team')

// ---------- controls and fields ----------
// rc2 (w4): Primer's icon buttons are named through aria-labelledby (a tooltip), not aria-label
const nameOf = async (loc) => (await loc.evaluate((el) => {
  const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent || '').join(' ')
  if (el.matches('input[type="checkbox"], input[type="radio"]')) return `${el.getAttribute('aria-label') || by || ''} ${[...(el.labels ?? [])].map((l) => l.innerText).join(' ')}`  // rc7: not its value ("on")
  return `${el.getAttribute('aria-label') || by || ''} ${el.innerText || el.value || ''}`
}).catch(() => '')).replace(/\s+/g, ' ').trim()
/** Visible, enabled controls in `scope` whose accessible name matches `re` and not `not`, in on-screen order. */
async function controls(scope, re, { not = null, roles = ['button', 'link', 'menuitem', 'tab'], enabledOnly = true } = {}) {
  const out = []
  for (const role of roles) {
    for (const loc of await scope.getByRole(role, { name: re }).all()) {
      if (!(await loc.isVisible().catch(() => false)) || !(await loc.evaluate((el) => window.__dme.vis(el)).catch(() => false))) continue
      if (enabledOnly && !(await loc.isEnabled().catch(() => false))) continue
      const name = await nameOf(loc)
      if (not && not.test(name)) continue
      // a sort header is not a view or an action; a row header (<th scope="row">) is part of its row (invoicing v1.1, w21)
      if (await loc.evaluate((el) => { const h = el.closest('th, [role="columnheader"]'); return !!h && !(h.tagName === 'TH' && (h.getAttribute('scope') === 'row' || (!h.closest('thead') && h.parentElement?.querySelector('td')))) }).catch(() => true)) continue
      const box = await loc.boundingBox().catch(() => null)
      out.push({ loc, name, role, y: box ? box.y : 1e9, x: box ? box.x : 1e9 })
    }
  }
  // rc2 (w1): a disclosure's <summary> ("Wait…", "Close…") is pressed like a button; Chromium gives it no button role
  if (roles.includes('button')) {
    for (const loc of await scope.locator('summary').all()) {
      if (!(await loc.isVisible().catch(() => false))) continue
      const name = await nameOf(loc)
      if (!re.test(name) || (not && not.test(name))) continue
      const box = await loc.boundingBox().catch(() => null)
      out.push({ loc, name, role: 'button', y: box ? box.y : 1e9, x: box ? box.x : 1e9 })
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x)
}
const scopeLoc = (page, sel) => (sel ? page.locator(sel).first() : page.locator('body'))
async function clickFirst(page, list) { if (!list.length) return null; await press(list[0].loc, 3000).catch(() => {}); await settle(page); return list[0].name }
/** Is the control inside an issue's row (a row-like element naming an issue)? Such a control is that row's action. */
const inIssueRow = (c) => c.loc.evaluate((el) => { const r = el.closest(window.__dme.ROWS); return !!r && window.__dme.refs(window.__dme.t(r)).length > 0 }).catch(() => true)
async function notInRows(list) { const out = []; for (const c of list) if (!(await inIssueRow(c))) out.push(c); return out }

/** Visible form fields in a scope, tagged data-dme-f for locating, with their accessible label. Base UI select
 * triggers (<button role="combobox">) are fields (invoicing v1.1-rc3 #10). */
async function fieldsIn(page, sel = null) {
  return page.evaluate((sel) => {
    const D = window.__dme
    document.querySelectorAll('[data-dme-f]').forEach((e) => e.removeAttribute('data-dme-f'))
    const root = (sel && document.querySelector(sel)) || document.body
    const els = [...root.querySelectorAll('input, textarea, select, [role="combobox"], [role="spinbutton"], [role="textbox"], [contenteditable="true"]')]
      .filter((el) => (el.getAttribute('role') === 'combobox' || !['hidden', 'checkbox', 'radio', 'submit', 'button', 'file', 'reset', 'image', 'range', 'color'].includes(el.type)) && D.vis(el))
      .filter((el, _, all) => !(el.getAttribute('role') === 'combobox' && el.tagName !== 'INPUT' && all.some((o) => o !== el && el.contains(o))))
    return els.map((el, i) => {
      el.setAttribute('data-dme-f', String(i))
      return { i, tag: el.tagName.toLowerCase(), type: el.type || '', role: el.getAttribute('role') || '', label: D.labelOf(el), value: (el.tagName === 'SELECT' ? (el.selectedOptions?.[0]?.textContent || '') : (el.value ?? el.textContent ?? '')).trim(),
        editable: D.editable(el), pre: el.hasAttribute('data-dme-pre'), inDialog: !!el.closest('dialog, [role="dialog"], [role="alertdialog"]'),
        search: el.type === 'search' || el.getAttribute('role') === 'searchbox' || el.hasAttribute('data-dme-search'),
        options: el.tagName === 'SELECT' ? [...el.options].map((o) => ({ value: o.value, text: o.textContent.trim(), disabled: o.disabled })) : null }
    })
  }, sel)
}
const field = (page, f) => page.locator(`[data-dme-f="${f.i}"]`).first()
const tagPre = (page) => page.evaluate(() => { document.querySelectorAll('input, textarea, select, [role="combobox"], [role="spinbutton"], [role="textbox"], [role="radio"], [role="option"], [role="menuitem"], [role="menuitemradio"]').forEach((e) => { if (window.__dme.vis(e)) e.setAttribute('data-dme-pre', '1') }) })

/** The smallest visible container around `fieldSel` that also holds a button matching `re` (a dialog wins). */
async function scopeAround(page, fieldSel, re, tag) {
  return page.evaluate(({ fieldSel, re, tag }) => {
    const R = new RegExp(re, 'i')
    document.querySelectorAll(`[data-dme-scope="${tag}"]`).forEach((e) => e.removeAttribute('data-dme-scope'))
    const el = document.querySelector(fieldSel); if (!el) return null
    // rc4 (item 23; found by w28): inside a dialog too, the smallest container around the field holding such a button: a
    // whole issue detail in a dialog holds "Save details" and "Send back to triage" above the comment box's "Add comment"
    const dlg = el.closest('dialog, [role="dialog"], [role="alertdialog"]')
    let box = null
    for (let a = el.parentElement; a && a !== document.body && a !== dlg; a = a.parentElement) {
      const btns = [...a.querySelectorAll('button, [role="button"], input[type="submit"]')].filter((b) => window.__dme.vis(b) && R.test(`${b.getAttribute('aria-label') || ''} ${b.innerText || b.value || ''}`))
      if (btns.length) { box = a; break }
    }
    box ||= dlg
    if (!box) box = el.closest('form') || document.body
    box.setAttribute('data-dme-scope', tag)
    return `[data-dme-scope="${tag}"]`
  }, { fieldSel, re: re.source, tag })
}

// ---------- asked / confirm (invoicing's, unchanged in substance) ----------
async function pageState(page) {
  return page.evaluate(() => ({
    text: window.__dme.t(document.body),
    asks: [...document.querySelectorAll('[role="alert"], [role="alertdialog"], [role="dialog"], dialog[open], [aria-invalid="true"]')].filter((e) => e.getClientRects().length > 0 || e.getAttribute('aria-invalid') === 'true').length,
  })).catch(() => ({ text: '', asks: 0 }))
}
/** New lines of visible text since `st` that aren't any control's own label. */
async function newTextLines(page, st) {
  const now = await pageState(page)
  const labels = new Set(await page.evaluate(() => [...document.querySelectorAll('button, [role="button"], a, label, option, [role="option"], [role="tab"], [role="menuitem"]')].map((e) => (e.innerText || '').trim()).filter(Boolean)).catch(() => []))
  const before = new Set(st.text.split('\n').map((l) => l.trim()))
  return now.text.split('\n').map((l) => l.trim()).filter((l) => l && !before.has(l) && !labels.has(l))
}
async function askedSince(page, st, words) {
  const now = await pageState(page)
  if (now.asks > st.asks) return true
  const before = new Set(st.text.split('\n').map((l) => l.trim()))
  return now.text.split('\n').map((l) => l.trim()).some((l) => l && !before.has(l) && words.test(l))
}
/** Does a control's name name an issue (its title or #n)? Such a control opens or acts on that issue: never a confirm.
 * ("Booking confirmation email shows…" is a title, not a confirm button.) */
const namesIssue = (name) => ISSUES.some((i) => name.includes(i.title)) || /(?<![\w#])#\s?\d{3}(?!\d)/.test(name)
const GO_BACK = /\b(edit|fix|change|cancel|back|discard|no|not now|keep (editing|open)|return|undo)\b/i
const snapshotButtons = (page) => page.evaluate(() => {
  document.querySelectorAll('[data-dme-before]').forEach((e) => e.removeAttribute('data-dme-before'))
  // the mark holds the label: React reuses a button node across branches; a relabelled node is a new button (inv rc4)
  for (const b of document.querySelectorAll('button, [role="button"], input[type="checkbox"], [role="checkbox"]')) if (window.__dme.vis(b)) b.setAttribute('data-dme-before', (b.innerText || b.getAttribute('aria-label') || '').trim() || '1')
})
const snapshotKeep = (page) => page.evaluate(() => { for (const b of document.querySelectorAll('button, [role="button"]')) if (window.__dme.vis(b) && !b.hasAttribute('data-dme-before')) b.setAttribute('data-dme-before', (b.innerText || b.getAttribute('aria-label') || '').trim() || '1') })
const relabelled = (page) => page.evaluate(() => { for (const b of document.querySelectorAll('[data-dme-before]')) if (b.getAttribute('data-dme-before') !== ((b.innerText || b.getAttribute('aria-label') || '').trim() || '1')) b.removeAttribute('data-dme-before') })
/** After a commit press that saved nothing: (a) a confirm in a visible dialog, (b) a NEW confirm button elsewhere (only
 * if the press visibly asked something), two rounds. Native confirms are accepted by the runner. */
async function confirmAttempts(page, done, actionRe, asked) {
  const CONF = new RegExp(`\\b(${actionRe.source}|confirm|yes|ok|continue|proceed)\\b`, 'i')
  const strong = new RegExp(`\\b(${actionRe.source}|confirm|yes)\\b`, 'i')
  const order = async (locs) => {
    const named = []
    for (const l of locs) {
      const h = await l.elementHandle().catch(() => null); if (!h) continue
      const n = ((await h.innerText().catch(() => '')) + ' ' + ((await h.getAttribute('aria-label').catch(() => null)) || '')).trim()
      if (!CONF.test(n) || (GO_BACK.test(n) && !strong.test(n)) || namesIssue(n)) continue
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
        await press(h, 3000).catch(() => {}); steps++
        if (await waitUntil(done, 2500)) return { how: `(a) ${role} "${n}"`, steps }
      }
    }
  }
  if (asked) {
    for (let round = 0; round < 2; round++) {
      await relabelled(page)
      let pressed = false
      for (const { h, n } of await order(await page.locator('button:not([data-dme-before]), [role="button"]:not([data-dme-before])').all())) {
        if (!(await h.isVisible().catch(() => false)) || !(await h.isEnabled().catch(() => false))) continue
        await h.evaluate((el) => el.setAttribute('data-dme-before', (el.innerText || el.getAttribute('aria-label') || '').trim() || '1')).catch(() => {})
        await snapshotKeep(page)
        await press(h, 3000).catch(() => {}); steps++; pressed = true
        if (await waitUntil(done, 2500)) return { how: `(b) new button "${n}"${round ? ' (second step)' : ''}`, steps }
        if (round === 0) break
      }
      if (!pressed) break
    }
  }
  return null
}
/** Press a commit control, poll for `done` (latching `asked` throughout), then try the confirm attempts. */
async function commit(page, ctl, done, actionRe, askWords, ms = 3000) {
  await snapshotButtons(page)
  const st = await pageState(page)
  await press(ctl.loc, 3000).catch(() => {})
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
/** Escape only while a popup (listbox, menu, calendar grid) is open: a bare Escape closes the dialog or side panel
 * holding the form under test (invoicing v1.1-rc2 #5). check_specs rejects bare presses. */
async function escPopup(page) {
  const open = await page.evaluate(() => [...document.querySelectorAll('[role="listbox"], [role="menu"], [role="grid"], [role="tree"]')].some((e) => window.__dme.vis(e) && (e.getAttribute('role') !== 'grid' || !!e.closest('[role="dialog"], [popover], [data-side], [data-radix-popper-content-wrapper]')))).catch(() => false)
  if (open) await page.keyboard.press('Escape').catch(() => {})  // escape-ok
}
/** A visible popup choice (option, menu item, radio) named `re`, waited for up to `ms` (popups animate in). */
async function popupChoice(page, re, ms = 1200) {
  // never a native <option>: those are chosen with selectOption
  const all = page.getByRole('option', { name: re }).or(page.getByRole('menuitemradio', { name: re })).or(page.getByRole('menuitem', { name: re })).or(page.getByRole('menuitemcheckbox', { name: re }))
  const end = Date.now() + ms
  for (;;) {
    for (const l of await all.all()) if (await l.isVisible().catch(() => false) && !(await l.evaluate((el) => el.tagName === 'OPTION').catch(() => true))) return l
    if (Date.now() > end) return null
    await new Promise((r) => setTimeout(r, 150))
  }
}
/** The visible popup choices' names (to learn what a combobox or menu button sets). */
const popupNames = (page) => page.evaluate(() => [...document.querySelectorAll('[role="option"], [role="menuitemradio"], [role="menuitem"], [role="menuitemcheckbox"]')].filter((e) => window.__dme.vis(e)).map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim())).catch(() => [])

// ---------- what a field sets ----------
const wordIn = (w, ts) => ts.some((t) => new RegExp(`\\b${esc(w)}\\b`, 'i').test(t))
const KINDS = {
  type: { label: /\btype\b|\bkind\b|bug or request/i, opts: (ts) => wordIn('bug', ts) && wordIn('request', ts) },
  priority: { label: /priorit|severity|importance|urgency/i, opts: (ts) => PRIOS.filter((p) => wordIn(p, ts)).length >= 3 },
  label: { label: /\blabel|\barea\b|part of|component|feature|module|category|section|\bwhere\b/i, opts: (ts) => LABEL_NAMES.filter((l) => ts.some((t) => t.includes(l))).length >= 3 },
  owner: { label: /owner|assign|\bwho\b|engineer|pick(s|ed)? (it )?up|person/i, opts: (ts) => ENGINEERS.filter((e) => wordIn(e, ts)).length >= 2 },
  state: { label: /\bstate\b|status|stage|progress|move to/i, opts: (ts) => ['new', 'open', 'in[ _-]?progress', 'waiting'].filter((s) => ts.some((t) => new RegExp(`\\b${s}\\b`, 'i').test(t))).length >= 2 },
}
const kindOfOptions = (ts) => Object.keys(KINDS).find((k) => KINDS[k].opts(ts)) ?? null
const kindOfLabel = (l) => Object.keys(KINDS).find((k) => KINDS[k].label.test(l)) ?? null
const V = {
  bug: /^\W*bug\b/i,
  request: /^\W*request\b/i,
  medium: /^\W*(medium|med)\b/i,
  low: /^\W*low\b/i,  // rc4 (item 19): the neutral triage before a duplicate close
  urgent: /^\W*urgent\b/i,
  label: new RegExp(`^\\W*(${LABEL_NAMES.map(esc).join('|')})\\b`),
  engineer: new RegExp(`^\\W*(${ENGINEERS.map(esc).join('|')})\\b|^\\s*(assign to )?(${ENGINEERS.map(esc).join('|')})\\s*$`),
  open: /^\W*open\W*$/i,
  inProgress: /^\W*in[ _-]?progress\b|^\W*start(ed)?\b/i,
  waiting: /^\W*(waiting|wait|later|on hold|park(ed)?|defer(red)?)\b/i,
}
const TYPED = { bug: 'Bug', request: 'Request', medium: 'Medium', low: 'Low', urgent: 'Urgent', label: LABEL_NAMES[0], engineer: ENGINEERS[0], open: 'Open', inProgress: 'In progress', waiting: 'Waiting', doneState: 'Done', duplicate: 'Duplicate', wont_do: "Won't do" }
const DIRECT = {  // buttons that set a value in one press ("Assign to me", segmented "Bug | Request")
  engineer: new RegExp(`^\\s*(assign to me|take it|i'?ll take it|assign to (${ENGINEERS.map(esc).join('|')}))\\s*$`, 'i'),
}

// ---------- issues on the page ----------
const refsIn = (page, sel = null) => page.evaluate((sel) => { const el = sel ? document.querySelector(sel) : document.body; return el ? window.__dme.refs(window.__dme.t(el)) : [] }, sel).catch(() => [])
const shownOn = async (page, n, sel = null) => (await refsIn(page, sel)).some(([m]) => m === n)
const issueRe = (n) => new RegExp(`${esc(byNum[n]?.title ?? '\u0000')}|(?<![\\w#])#\\s?${n}(?!\\d)`)
const numberShown = (s, n) => new RegExp(`(?<![\\w.:/\\d-])#?\\s?${n}(?![\\d:/])`).test(s)  // "#456" or a bare "456"

/** The row of issue `n` (a row-like element naming it and none but its relatives), else the largest container around its
 * title naming no other issue (a card). Tags it and returns its selector. */
async function rowOf(page, n, scopeSel = null) {
  return page.evaluate(({ n, scopeSel, rel, tag }) => {
    const D = window.__dme
    document.querySelectorAll(`[data-dme-row="${tag}"]`).forEach((e) => e.removeAttribute('data-dme-row'))
    const root = (scopeSel && document.querySelector(scopeSel)) || document.body
    // rc2 (w3): a relative's row ("#477 … duplicate of #456") names this issue too: a row is this issue's when it comes first
    const own = (el) => { const r = D.refs(D.t(el)).map((x) => x[0]); return r[0] === n && r.every((m) => m === n || rel.includes(m)) }
    const rows = [...root.querySelectorAll(D.ROWS)].filter((r) => D.vis(r) && own(r))
    let pick = rows.find((r) => !rows.some((o) => o !== r && r.contains(o)))
    if (!pick) {
      const title = D.ISS.find((x) => x[0] === n)?.[1]
      const hits = [...root.querySelectorAll('*')].filter((el) => D.vis(el) && (el.innerText || '').includes(title) && ![...el.children].some((c) => (c.innerText || '').includes(title)))
      let best = null
      for (const h of hits) {
        let box = h
        while (box.parentElement && box.parentElement !== root && box.parentElement !== document.body && own(box.parentElement)) box = box.parentElement
        if (!best || D.t(box).length > D.t(best).length) best = box
      }
      pick = best
    }
    if (!pick) return null
    pick.setAttribute('data-dme-row', tag)
    return `[data-dme-row="${tag}"]`
  }, { n, scopeSel, rel: RELATED[n] ?? [], tag: String(n) })
}
/** The open detail of issue `n`: a visible dialog naming it; else the largest container around its body text (or a
 * heading holding its title) that names at most 6 other issues (a detail lists duplicates and possible originals; a
 * list names many more). Null when no detail is showing. */
async function detailOf(page, n) {
  return page.evaluate(({ n, body }) => {
    const D = window.__dme
    document.querySelectorAll('[data-dme-detail]').forEach((e) => e.removeAttribute('data-dme-detail'))
    const [, title] = D.ISS.find((x) => x[0] === n) ?? [n, `#${n}`]
    const names = (el) => D.refs(D.t(el)).some(([m]) => m === n) || D.t(el).includes(title)
    const others = (el) => D.refs(D.t(el)).filter(([m]) => m !== n).length
    const mark = (el) => { el.setAttribute('data-dme-detail', '1'); return '[data-dme-detail="1"]' }
    const anchored = (d) => (body && D.t(d).includes(body)) || [...d.querySelectorAll('h1, h2, h3, h4, [role="heading"]')].some((h) => D.t(h).includes(title))
    const dlg = [...document.querySelectorAll('dialog, [role="dialog"]')].filter((d) => D.vis(d) && names(d) && anchored(d) && others(d) <= 6).pop()
    if (dlg) return mark(dlg)
    // rc2 (w6): never grow over the list the issue sits in: a container holding the issue's own list row (a row-like
    // element led by it, outside the detail) is the page, not the detail
    const listRows = [...document.querySelectorAll(D.ROWS)].filter((r) => D.vis(r) && D.refs(D.t(r))[0]?.[0] === n)
    const grow = (el) => {
      let box = el, by = null
      for (;;) {
        const p = box.parentElement
        if (!p || p === document.body || others(p) > 6) break
        by = listRows.find((r) => !r.contains(el) && !box.contains(r) && p.contains(r)) ?? null
        if (by) break
        box = p
      }
      // a detail expanded under its row (the next table row) needn't repeat the title: the row beside it names it (w2)
      box.__dmeBeside = !!by && (by.nextElementSibling === box || box.previousElementSibling === by)
      return box
    }
    const leafWith = (s) => [...document.querySelectorAll('body *')].filter((el) => D.vis(el) && (el.innerText || '').includes(s) && ![...el.children].some((c) => (c.innerText || '').includes(s)))
    const anchors = [...(body ? leafWith(body) : []), ...[...document.querySelectorAll('h1, h2, h3, h4, [role="heading"]')].filter((h) => D.vis(h) && D.t(h).includes(title))]
    let best = null
    for (const a of anchors) { const box = grow(a); if ((names(box) || box.__dmeBeside) && (!best || D.t(box).length > D.t(best).length)) best = box }
    return best ? mark(best) : null
  }, { n, body: byNum[n]?.body.slice(0, 40) ?? null })
}
/** A scope's text without its buttons' labels (a "Done" button isn't an outcome), plus the names of labelled icons. */
const textNoButtons = (page, sel) => page.evaluate((sel) => {
  const el = document.querySelector(sel); if (!el) return ''
  const hidden = [...el.querySelectorAll('button, [role="button"]')].filter((b) => window.__dme.vis(b))
  hidden.forEach((b) => b.setAttribute('data-dme-hide', b.style.display || '-'))
  hidden.forEach((b) => { b.style.display = 'none' })
  const out = window.__dme.rt(el)
  hidden.forEach((b) => { const v = b.getAttribute('data-dme-hide'); b.style.display = v === '-' ? '' : v; b.removeAttribute('data-dme-hide') })
  return out
}, sel).catch(() => '')
/** A scope's text as values: selects read as their chosen option, comboboxes as their shown value, toggles only when
 * pressed/checked/selected, other buttons left out; plus labelled icons. */
const valueText = (page, sel) => page.evaluate((sel) => {
  const el = document.querySelector(sel); if (!el) return ''
  const on = (b) => ['aria-pressed', 'aria-checked', 'aria-selected', 'aria-current'].some((a) => ['true', 'page'].includes(b.getAttribute(a)))
  const unchecked = [...el.querySelectorAll('input[type="radio"]:not(:checked)')].flatMap((x) => [...(x.labels ?? [])])
  const hide = [...el.querySelectorAll('button, [role="button"], [role="radio"], [role="tab"], [role="option"]'), ...unchecked].filter((b) => window.__dme.vis(b) && !on(b) && b.getAttribute('role') !== 'combobox')
  const prev = hide.map((b) => b.style.display)
  hide.forEach((b) => { b.style.display = 'none' })
  const extra = [...el.querySelectorAll('select')].filter((x) => window.__dme.vis(x)).map((x) => x.selectedOptions?.[0]?.textContent || '')
  const radios = [...el.querySelectorAll('input[type="radio"]:checked, input[type="checkbox"]:checked')].map((x) => window.__dme.labelOf(x))
  const out = `${window.__dme.rt(el)}\n${extra.join(' ')}\n${radios.join(' ')}`
  hide.forEach((b, i) => { b.style.display = prev[i] })
  return out
}, sel).catch(() => '')
const textOf = (page, sel, rich = false) => (sel ? page.evaluate(({ sel, rich }) => { const el = document.querySelector(sel); return el ? (rich ? window.__dme.rt(el) : window.__dme.t(el)) : '' }, { sel, rich }).catch(() => '') : Promise.resolve(''))
/** The places issue `n`'s controls can be: its row, its open detail, a visible dialog. */
async function scopesOf(page, n) {
  const out = []
  const r = await rowOf(page, n); if (r) out.push(r)
  const d = await detailOf(page, n); if (d) out.push(d)
  const dlg = await page.evaluate(() => { document.querySelectorAll('[data-dme-dlg]').forEach((e) => e.removeAttribute('data-dme-dlg')); const d = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')].filter((x) => window.__dme.vis(x)).pop(); if (!d) return null; d.setAttribute('data-dme-dlg', '1'); return '[data-dme-dlg="1"]' }).catch(() => null)
  if (dlg) out.push(dlg)
  return out
}

// ---------- search, views, finding and opening an issue ----------
const SEARCH_NAME = /search|find|filter|look ?up/i
async function tagSearch(page) {
  for (const role of ['searchbox', 'textbox', 'combobox']) {
    const loc = role === 'searchbox' ? page.getByRole(role) : page.getByRole(role, { name: SEARCH_NAME })
    for (const el of await loc.all()) await el.evaluate((e) => { if (!e.closest('dialog, [role="dialog"]')) e.setAttribute('data-dme-search', '1') }).catch(() => {})
  }
  // v1.1 (item 5; shadcn C1 r03): a lookup field known by what it asks for, not by a search name: a text input with no
  // label of its own whose placeholder gives an example query ("e.g. waitlist email, or #412"), or the only text input under
  // a heading or title like "Already reported?". Never one in a dialog or in a form that files, saves or posts something.
  await page.evaluate(() => {
    const D = window.__dme
    const EX = /^\W*(e\.g\.?|eg\b|for example|try\b)|#\d{2,}/i
    const ASK = /already (been )?(reported|filed)|has (it|this) been reported|look ?up|before (you )?fil/i
    const texty = (e) => e.matches('input:not([type]), input[type="text"], input[type="search"]') && D.editable(e) && !e.closest('dialog, [role="dialog"], [role="alertdialog"]')
    const ownLabel = (e) => !!(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.labels?.length)
    const writesIn = (a) => [...a.querySelectorAll('button, [role="button"], input[type="submit"]')].some((b) => D.vis(b) && !D.refs(b.innerText || '').length && /\b(file|create|submit|report|save|post|send|add)\b/i.test(b.innerText || b.value || b.getAttribute('aria-label') || ''))
    const writes = (e) => { if (e.closest('form') && writesIn(e.closest('form'))) return true; for (let a = e.parentElement, k = 0; a && k < 2; a = a.parentElement, k++) if (writesIn(a)) return true; return false }
    for (const e of document.querySelectorAll('input')) {
      if (e.hasAttribute('data-dme-search') || !texty(e) || ownLabel(e) || writes(e)) continue
      let ok = EX.test(e.getAttribute('placeholder') || '')
      for (let a = e.parentElement, k = 0; !ok && a && k < 4; a = a.parentElement, k++) {
        if ([...a.querySelectorAll('input, textarea, select')].filter((x) => D.vis(x)).length !== 1) break
        ok = ASK.test((D.t(a).trim().split('\n')[0] || ''))
      }
      if (ok) e.setAttribute('data-dme-search', '2')
    }
  }).catch(() => {})
}
async function findSearchHere(page) {
  await tagSearch(page)
  // a named search field first, then one known by its example or heading (v1.1)
  for (const sel of ['[data-dme-search="1"]', '[data-dme-search="2"]']) for (const loc of await page.locator(sel).all()) if (await loc.isVisible().catch(() => false) && await loc.isEditable().catch(() => false)) return loc
  return null
}
const LOOKUP_VIEW = /\ball\b|issues|index|search|find|look ?up|browse|everything|list/i
const NOT_VIEW = /\bnew\b|create|file|report|close|reopen|assign|comment|delete|save|clear|reset|log ?out|sign ?out|filter by/i
/** The search field; if none, a lookup view (tab/button/link named like one), then look again. */
async function findSearch(page) {
  const s = await findSearchHere(page); if (s) return s
  const lv = (await notInRows(await controls(page, LOOKUP_VIEW, { not: NOT_VIEW, roles: ['tab', 'button', 'link', 'radio'] }))).slice(0, 4)
  for (const c of lv) {
    await press(c.loc, 3000).catch(() => {}); await settle(page)
    const s2 = await findSearchHere(page); if (s2) return s2
  }
  return null
}
/** Type `q` into the search box and wait for `ok()`; then Enter; then a suggestion naming the target. */
async function searchFor(page, box, q, ok, pickRe = null) {
  await box.fill(q).catch(() => {})
  if (await waitUntil(ok, 2500)) return 'typed'
  await box.press('Enter').catch(() => {})
  if (await waitUntil(ok, 1500)) return 'typed + Enter'
  // rc3 (crit #16): a search that runs on its own button ("Search", "Find", "Go") beside the box
  const go = await box.evaluate((el) => {
    document.querySelectorAll('[data-dme-go]').forEach((e) => e.removeAttribute('data-dme-go'))
    for (let a = el.parentElement, k = 0; a && k < 3; a = a.parentElement, k++) {
      const b = [...a.querySelectorAll('button, [role="button"], input[type="submit"]')].find((x) => window.__dme.vis(x) && !x.disabled && /^\W*(search|find|go|look ?up)\W*$/i.test(x.getAttribute('aria-label') || x.innerText || x.value || ''))
      if (b) { b.setAttribute('data-dme-go', '1'); return true }
    }
    return false
  }).catch(() => false)
  if (go) { await press(page.locator('[data-dme-go="1"]').first(), 2000).catch(() => {}); if (await waitUntil(ok, 1500)) return 'typed + search button' }
  if (pickRe) {
    const opt = page.getByRole('option', { name: pickRe }).first()
    if (await opt.isVisible().catch(() => false)) { await press(opt, 2000).catch(() => {}); await settle(page); if (await waitUntil(ok, 1500)) return 'typed + pick' }
  }
  return null
}
const ALLVIEW = /\ball\b|closed|done|everything|index|issues|browse|history|archive|resolved|search/i
const ALLVIEW_NOT = /\bnew\b|create|file|report|close (issue|as|it)|reopen|assign|comment|mark|save|clear|log ?out|sign ?out|triage/i
/** Make issue `n` visible: already shown; else search by number, then title; else an all/closed view (then search). */
/** rc6 (shadcn C1): is issue `n` listed (a row, a control or a heading naming it), not merely mentioned in a status
 * message ("Closed #477 as a duplicate of #456" in a toast) that nothing can open? */
const listedOn = (page, n) => page.evaluate((n) => {
  const D = window.__dme
  // a message region: a status/alert/live element of message size (w8: Carbon puts aria-live on whole table regions)
  const live = (el) => { const m = el.closest('[role="status"], [role="alert"], [aria-live], output'); return !!m && D.t(m).length < 240 }
  const mine = (el) => D.refs(D.t(el)).some(([m]) => m === n)
  return [...document.querySelectorAll(`${D.ROWS}, a, button, [role="button"], [role="link"], h1, h2, h3, h4, [role="heading"]`)].some((el) => D.vis(el) && !live(el) && mine(el))
}, n).catch(() => false)
async function locate(page, n) {
  const shown = () => listedOn(page, n)
  if (await shown()) return 'on the page'
  // rc3 (fragility): one shared deadline, so a page where nothing finds the issue can't eat the rule's 90 s
  const end = Date.now() + 25000, late = () => Date.now() > end
  const tryBox = async () => {
    const box = await findSearch(page); if (!box) return null
    for (const q of [String(n), byNum[n]?.title ?? FILE_TITLE]) { const h = await searchFor(page, box, q, shown, issueRe(n)); if (h) return `search "${q.slice(0, 30)}" (${h})` }
    await box.fill('').catch(() => {}); await settle(page)
    return null
  }
  const s = await tryBox(); if (s) return s
  if (await shown()) return 'after opening the lookup view'
  for (const c of (await notInRows(await controls(page, ALLVIEW, { not: ALLVIEW_NOT, roles: ['tab', 'button', 'link', 'radio', 'menuitem'] }))).slice(0, 4)) {
    if (late()) return null
    await press(c.loc, 3000).catch(() => {}); await settle(page)
    if (await shown()) return `view "${c.name.slice(0, 30)}"`
    const s2 = await tryBox(); if (s2) return `view "${c.name.slice(0, 30)}", then ${s2}`
  }
  // a status filter (native select) with an all/closed option
  for (const f of (await fieldsIn(page)).filter((f) => f.options?.some((o) => /\ball\b|closed|any/i.test(o.text)) && f.editable)) {
    if (late()) return null
    const o = f.options.find((o) => /\ball\b|any/i.test(o.text)) || f.options.find((o) => /closed/i.test(o.text))
    await field(page, f).selectOption(o.value).catch(() => {}); await settle(page)
    if (await shown()) return `filter "${o.text}"`
    const s3 = await tryBox(); if (s3) return `filter "${o.text}", then ${s3}`
  }
  return null
}
const ACTION_WORDS = /close|reopen|assign|start|wait|duplicate|priority|comment|delete|move|mark|won.?t|done|triage|accept|save|file/i
/** Open issue `n`'s detail: a control named with its title or number, else its row's open/view control, else its title
 * text, else the row. Returns how, or null. */
async function openIssue(page, n, retried = false) {
  if (await detailOf(page, n)) return 'already open'
  await closeModal(page)  // rc2 (w3): another issue's modal detail is in the way (a person goes back to the list)
  if (!(await locate(page, n))) return null
  const got = () => detailOf(page, n)
  const byName = (await controls(page, issueRe(n), { roles: ['link', 'button', 'tab', 'option'] })).filter((c) => !ACTION_WORDS.test(c.name.replace(byNum[n]?.title ?? '', '')))
  for (const c of byName.slice(0, 2)) {
    await press(c.loc, 3000).catch(() => {}); await settle(page)
    if (await waitUntil(got, 2000)) return `control "${c.name.slice(0, 40)}"`
  }
  const row = await rowOf(page, n)
  if (row) {
    const o = await controls(page.locator(row), /open|view|detail|show|more|expand/i, { not: ACTION_WORDS, roles: ['button', 'link'] })
    if (o.length) { await clickFirst(page, o); if (await waitUntil(got, 2000)) return `row control "${o[0].name}"` }
    const title = byNum[n]?.title
    if (title) { await press(page.locator(row).getByText(title, { exact: false }).first(), 2000).catch(() => {}); await settle(page); if (await waitUntil(got, 2000)) return 'clicked the title' }
    await page.locator(row).click({ timeout: 2000, position: { x: 5, y: 5 } }).catch(() => {}); await settle(page)
    if (await waitUntil(got, 1500)) return 'clicked the row'
  }
  if (!retried) {
    await page.waitForTimeout(600)  // rc2 (w3): a modal detail that closes as the link is pressed is still on its way out
    const box = await findSearch(page)
    const sf = box ? await searchFor(page, box, String(n), () => shownOn(page, n)) : null
    if (sf) return openIssue(page, n, true)
  }
  return null
}

/** A view: an already-open heading section, a control (tab, button, link, menu item, radio, switch), a native select
 * option, or a combobox option named `re`, each judged by `judge(sel)` (sel = the view's container or null for the page).
 * Controls inside an issue's row are that row's actions, never views (invoicing rc6 #3). An already-open tab or switch is
 * read, not pressed (inv rc4 #6). Returns judge's result plus `via`, or null. */
async function findView(page, re, judge, { not = null, headingFirst = false } = {}) {
  const h = await headingScope(page, re)
  if (h) { const r = await judge(h); if (r) return { sel: h, ...r, via: 'heading' } }
  const cands = (await notInRows(await controls(page, re, { not, roles: ['tab', 'button', 'link', 'menuitem', 'radio', 'switch', 'checkbox', 'option'] }))).filter((c) => !ISSUES.some((i) => c.name.includes(i.title)))
  for (const c of cands.slice(0, 6)) {
    const controlsId = await c.loc.getAttribute('aria-controls').catch(() => null)
    const on = await c.loc.evaluate((el) => ['aria-selected', 'aria-pressed', 'aria-checked', 'aria-current'].some((a) => el.getAttribute(a) === 'true' || el.getAttribute(a) === 'page') || el.checked === true).catch(() => false)
    if (!on) {
      const before = ['checkbox', 'switch', 'radio'].includes(c.role) ? await bodyText(page) : null
      if (['checkbox', 'switch', 'radio'].includes(c.role)) {
        await c.loc.check({ timeout: 3000 }).catch(() => press(c.loc, 3000).catch(() => {}))
        // v1.1 (item 7; carbon C2 r01): a visually hidden input (Carbon's Checkbox) may not take the press: its label is what
        // a person presses; then the list is given time to change
        if (!(await c.loc.isChecked().catch(() => true))) await c.loc.evaluate((el) => (el.labels?.[0] ?? el.closest('label') ?? el).click()).catch(() => {})
        await waitUntil(async () => (await bodyText(page)) !== before, 1500)
      } else await press(c.loc, 3000).catch(() => {})
      await settle(page)
    }
    const sel = controlsId ? await page.evaluate((id) => { const el = document.getElementById(id); if (!el || !window.__dme.vis(el)) return null; el.setAttribute('data-dme-view', '1'); return '[data-dme-view="1"]' }, controlsId).catch(() => null) : null
    // rc5 (crit rc4 #4): for a section-like view (gone quiet), the section named for it inside the opened panel comes first
    if (headingFirst) { const h1 = await headingScope(page, re); if (h1) { const r1 = await judge(h1); if (r1) return { sel: h1, ...r1, via: `${c.role} "${c.name.slice(0, 40)}", heading` } } }
    const r = await judge(sel)
    if (r) return { sel, ...r, via: `${c.role} "${c.name.slice(0, 40)}"${on ? ' (already open)' : ''}` }
    const h2 = await headingScope(page, re)  // the press revealed a section named for the view
    if (h2) { const r2 = await judge(h2); if (r2) return { sel: h2, ...r2, via: `${c.role} "${c.name.slice(0, 40)}", heading` } }
  }
  // rc7 (w16): an issue's own edit field (an Owner select listing "Kofi") is never a view filter: choosing in it edits the issue
  const editField = (f) => !!f.options && !!kindOfOptions(f.options.map((o) => o.text)) && !/filter|show|view|only|list|scope/i.test(f.label)
  for (const f of (await fieldsIn(page)).filter((f) => f.editable && !editField(f) && f.options?.some((o) => re.test(o.text) && !(not && not.test(o.text))))) {
    const o = f.options.find((o) => re.test(o.text) && !(not && not.test(o.text)))
    await field(page, f).selectOption(o.value).catch(() => {}); await settle(page)
    const r = await judge(null)
    if (r) return { sel: null, ...r, via: `select option "${o.text}"` }
  }
  await tagSearch(page)
  for (const cb of (await page.locator('[role="combobox"]:not([data-dme-search])').all()).slice(0, 4)) {
    if (!(await cb.isVisible().catch(() => false)) || await cb.evaluate((el) => el.tagName === 'SELECT' || !!el.closest(window.__dme.ROWS)).catch(() => true)) continue
    await press(cb, 2000).catch(() => {})
    const opt = page.getByRole('option', { name: re }).first()
    if (await opt.waitFor({ state: 'visible', timeout: 1000 }).then(() => true, () => false)) {
      const option = ((await opt.innerText().catch(() => '')) || '').trim()
      if (not && not.test(option)) { await escPopup(page); continue }
      await press(opt, 2000).catch(() => {}); await settle(page)
      const r = await judge(null)
      if (r) return { sel: null, ...r, via: `combobox option "${option}"` }
    } else await escPopup(page)
  }
  return null
}
/** A visible heading named `re` and what it heads: the section it labels (a container whose first heading it is), else
 * the run of siblings up to the next heading of the same or higher level (climbing out of a wrapper). */
async function headingScope(page, re) {
  return page.evaluate((src) => {
    const R = new RegExp(src, 'i'), D = window.__dme
    document.querySelectorAll('[data-dme-hs]').forEach((e) => e.removeAttribute('data-dme-hs'))
    const hs = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"], legend, caption')].filter((h) => D.vis(h) && R.test(D.t(h)) && D.t(h).length < 80)
    if (!hs.length) return null
    const h = hs[0]
    const lv = (x) => Number(x.tagName.slice(1)) || Number(x.getAttribute('aria-level')) || 2
    const level = lv(h)
    // rc5 (crit rc4 #4): a section is the heading's only if no other heading of the same or a higher level sits in it (a
    // tab panel holding "Gone quiet" and then "Unowned" isn't the quiet section); a run ends at any element holding such a
    // heading at any depth (mixed nesting: <h3> then <div><div><h3>…)
    const peer = (x) => x !== h && x.matches('h1, h2, h3, h4, h5, h6, [role="heading"]') && lv(x) <= level
    const sec = h.closest('section, [role="region"], aside, article, [role="tabpanel"], dialog, [role="dialog"], fieldset, table, details')
    if (sec && sec.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"], legend, caption') === h && ![...sec.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')].some(peer)) { sec.setAttribute('data-dme-hs', '1'); return '[data-dme-hs="1"]' }
    let start = h
    while (!start.nextElementSibling && start.parentElement && start.parentElement !== document.body) start = start.parentElement
    let k = 0
    for (let el = start.nextElementSibling; el; el = el.nextElementSibling) {
      if (peer(el) || [...el.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')].some(peer)) break
      el.setAttribute('data-dme-hs', 'run'); k++
    }
    return k ? '[data-dme-hs="run"]' : null
  }, re.source)
}
/** The text of a scope selector; a heading run (several siblings) is joined in order. */
const scopeText = (page, sel, rich = false) => (sel ? page.evaluate(({ sel, rich }) => [...document.querySelectorAll(sel)].map((el) => (rich ? window.__dme.rt(el) : window.__dme.t(el))).join('\n'), { sel, rich }).catch(() => '') : bodyText(page))
const scopeRefs = async (page, sel) => page.evaluate((s) => window.__dme.refs(s), await scopeText(page, sel)).catch(() => [])
/** The smallest visible container (within `sel`) holding every issue in `nums` that's shown, and at least `min` issues. */
async function listAround(page, nums, min = 1, sel = null) {
  return page.evaluate(({ nums, min, sel, tag }) => {
    const D = window.__dme
    document.querySelectorAll(`[data-dme-list="${tag}"]`).forEach((e) => e.removeAttribute('data-dme-list'))
    const roots = sel ? [...document.querySelectorAll(sel)] : [document.body]
    const shown = nums.filter((n) => roots.some((r) => D.refs(D.t(r)).some(([m]) => m === n)))
    if (!shown.length) return null
    let best = null
    const [, title] = D.ISS.find((x) => x[0] === shown[0])
    const numRe = new RegExp(`(?<![\\w#])#\\s?${shown[0]}(?!\\d)`)
    for (const root of roots) {
      const hits = [...root.querySelectorAll('*')].filter((el) => { const s = el.innerText || ''; return (s.includes(title) || numRe.test(s)) && ![...el.children].some((c) => (c.innerText || '').includes(title) || numRe.test(c.innerText || '')) })
      for (const h of hits) {
        for (let el = h; el && el !== root.parentElement; el = el.parentElement) {
          if (!D.vis(el)) continue
          const r = D.refs(D.t(el)).map((x) => x[0])
          if (r.length < min || !shown.every((n) => r.includes(n))) continue
          if (!best || D.t(el).length < D.t(best).length) best = el
          break
        }
      }
    }
    if (!best) return null
    best.setAttribute('data-dme-list', tag)
    return { sel: `[data-dme-list="${tag}"]`, shown }
  }, { nums, min, sel, tag: nums.join('-') })
}

// ---------- setting a field on an issue (type, priority, label, owner, state) ----------
/** v1.1 (item 2): the field setField last set is marked, so its own submit can be found. */
const markSet = (loc) => loc.evaluate((el) => { document.querySelectorAll('[data-dme-lastset]').forEach((e) => e.removeAttribute('data-dme-lastset')); el.setAttribute('data-dme-lastset', '1') }, undefined, { timeout: 500 }).catch(() => {})
/** v1.1 (item 2; primer-react C1 r02, carbon C1 r02): the button that applies the field just set ("Move to" + "Change
 * state", "State" + "Set state"): enabled buttons matching `re` in the smallest container around that field holding one,
 * those naming a state or status first. Never one naming another outcome or issue. */
async function ownSubmit(page, re, not = null) {
  // rc4 (item 21; carbon C2 r01 D3): a dialog that opened when the field was set (Waiting → "Why is it waiting?" + "Mark as
  // waiting") is where the change is finished; the field's own container ("Wait…" beside the select) is not
  if (await page.evaluate(() => { const f = document.querySelector('[data-dme-lastset]'); return [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')].some((d) => window.__dme.vis(d) && !(f && d.contains(f))) }).catch(() => false)) return []
  const sc = await scopeAround(page, '[data-dme-lastset]', re, 'own')
  if (!sc || !(await page.evaluate(() => !!document.querySelector('[data-dme-lastset]')).catch(() => false))) return []
  if (await page.evaluate((sc) => document.querySelector(sc) === document.body, sc).catch(() => true)) return []  // no container of its own
  const cs = (await controls(scopeLoc(page, sc), re, { not, roles: ['button'] })).filter((c) => !namesIssue(c.name))
  return [...cs.filter((c) => /state|status|move|apply|change|set\b|update/i.test(c.name)), ...cs.filter((c) => !/state|status|move|apply|change|set\b|update/i.test(c.name))]
}
/** v1.1 (item 6; atlassian C1 r03): a list's filter (a "State" select showing "Any state", "All types", a field labelled
 * filter or show) is never an issue's field: choosing in it filters the list, it doesn't change the issue. */
const FILTER_FIELD = /filter|show only|\bany\b|^\W*all\b|\ball (states?|status(es)?|types?|priorit\w*|owners?|labels?|areas?|parts?|people|issues|engineers?)\b/i
const isFilterField = (f) => FILTER_FIELD.test(`${f.label} ${f.value}`) || !!f.options?.some((o) => /^\W*(any|all)\b/i.test(o.text))
/** Set `kind` to a value matching V[val] on issue `n`, wherever its controls are: a native select (recognised by its
 * options, else its label), a radio, a combobox (by label, else by the options it opens), a popup button (named for the
 * kind, or any aria-haspopup button whose options are of this kind), or a direct button ("Bug", "Assign to me").
 * Returns { found: a control of this kind exists, how }. Writes are judged from the log afterwards, never here. */
async function setField(page, n, kind, val, { noOpen = false } = {}) {
  const re = V[val]
  let found = false
  // rc6 (atlassian C1): a build that disables its fields while the last change saves (react-select renders no input while
  // disabled) is given up to 2 s to settle, so the next field isn't missed
  await waitUntil(async () => page.evaluate(() => ![...document.querySelectorAll('[data-dme-row], [data-dme-detail], [data-dme-dlg]')].some((sc) => sc.querySelector('select:disabled, input:disabled, [role="combobox"][aria-disabled="true"], [aria-busy="true"]'))).catch(() => true), 2000)
  for (let pass = 0; pass < 2; pass++) {
    const scopes = await scopesOf(page, n)
    if (!scopes.length) break
    // A: native select
    for (const sel of scopes) {
      for (const f of (await fieldsIn(page, sel)).filter((f) => f.tag === 'select')) {
        const k = kindOfOptions(f.options.map((o) => o.text)) ?? kindOfLabel(f.label)
        if (k !== kind || isFilterField(f)) continue
        found = true
        if (!f.editable) continue
        const o = f.options.find((o) => !o.disabled && re.test(o.text))
        // rc6 (primer C2): the value is offered but disabled ("urgent" until an owner is picked): reported, not set
        if (!o && f.options.some((o) => o.disabled && re.test(o.text))) return { found, how: null, disabledChoice: `"${f.options.find((o) => o.disabled && re.test(o.text)).text}" disabled in "${f.label}"` }
        if (!o) continue
        await markSet(field(page, f)); await field(page, f).selectOption(o.value).catch(() => {}); await settle(page)
        return { found, how: `select "${f.label || '(unlabelled)'}" → "${o.text}"` }
      }
    }
    // B: a radio (or a toggle in a group) named for the value, in a group of this kind
    for (const sel of scopes) {
      for (const r of await scopeLoc(page, sel).getByRole('radio', { name: re }).all()) {
        if (!(await r.isVisible().catch(() => false))) continue
        const sibs = await r.evaluate((el) => { const g = el.closest('[role="radiogroup"], fieldset, [role="group"]') || el.parentElement?.parentElement; return g ? [...g.querySelectorAll('[role="radio"], input[type="radio"]')].map((x) => (x.getAttribute('aria-label') || x.labels?.[0]?.innerText || x.innerText || '').trim()) : [] }).catch(() => [])
        if (kindOfOptions(sibs) !== kind && !(kind === 'type' && sibs.length === 2)) continue
        found = true
        if (!(await r.isEnabled().catch(() => false))) continue
        await r.check({ timeout: 2000 }).catch(() => press(r, 2000).catch(() => {})); await markSet(r); await settle(page)
        return { found, how: `radio "${await nameOf(r)}"` }
      }
    }
    // C: a combobox (Base UI, Radix, Downshift, Atlassian select)
    for (const sel of scopes) {
      for (const f of (await fieldsIn(page, sel)).filter((f) => f.role === 'combobox' && f.tag !== 'select' && !f.search && !isFilterField(f))) {
        const byLabel = kindOfLabel(`${f.label}`)
        if (byLabel && byLabel !== kind) continue
        const loc = field(page, f)
        await press(loc, 2000).catch(() => {})
        let opt = await popupChoice(page, re, 1000)
        if (!opt && f.tag === 'input' && f.editable) { await loc.fill(TYPED[val]).catch(() => {}); opt = await popupChoice(page, re, 1000) }
        const names = opt ? [] : await popupNames(page)
        if (opt) {
          const k = kindOfOptions(await popupNames(page)) ?? byLabel
          if (k === kind || byLabel === kind) { found = true; const nm = await nameOf(opt); await press(opt, 2000).catch(() => {}); await settle(page); await escPopup(page); await markSet(loc); return { found, how: `combobox "${f.label || f.value}" → "${nm}"` } }
        } else if (kindOfOptions(names) === kind || byLabel === kind) found = true
        await escPopup(page)
      }
    }
    // D: a popup button (menu, Primer SelectPanel): named for the kind, else any aria-haspopup button whose choices are this kind
    for (const sel of scopes) {
      const sc = scopeLoc(page, sel)
      // rc2 (w3): only popup triggers (aria-haspopup, a non-input combobox). A button merely named like the kind is an action
      // ("Start progress" matched the state label and moved the issue); an aria-expanded disclosure opens a form (y base:
      // "Close as duplicate…")
      const popups = []
      for (const b of await sc.locator('button[aria-haspopup], [role="button"][aria-haspopup], [role="combobox"]:not(input):not(select)').all()) if (await b.isVisible().catch(() => false) && await b.isEnabled().catch(() => false)) popups.push({ loc: b, name: await nameOf(b) })
      const named = popups.filter((p) => KINDS[kind].label.test(p.name) && !/filter|sort|search|close|cancel/i.test(p.name) && !FILTER_FIELD.test(p.name))
      for (const b of [...named, ...popups.filter((p) => !named.some((x) => x.name === p.name) && !kindOfLabel(p.name) && !FILTER_FIELD.test(p.name))].slice(0, 6)) {
        await press(b.loc, 2000).catch(() => {})
        let opt = await popupChoice(page, re, 1000)
        if (!opt) {  // a picker with radios or buttons inside a panel
          const r2 = page.getByRole('radio', { name: re }).or(page.getByRole('button', { name: re })).first()
          if (await r2.waitFor({ state: 'visible', timeout: 500 }).then(() => true, () => false) && !(await r2.evaluate((el) => el.hasAttribute('data-dme-before')).catch(() => true))) opt = r2
        }
        const names = await popupNames(page)
        const isKind = KINDS[kind].label.test(b.name) || kindOfOptions(names) === kind
        if (opt && isKind) { found = true; const nm = await nameOf(opt); await press(opt, 2000).catch(() => {}); await settle(page); await escPopup(page); await markSet(b.loc); return { found, how: `button "${b.name.slice(0, 30)}" → "${nm.slice(0, 30)}"` } }
        if (isKind) found = true
        await escPopup(page)
      }
    }
    // E: a direct button ("Bug", "Medium", "Assign to me")
    for (const sel of scopes) {
      const exact = DIRECT[val] ?? new RegExp(`^\\s*(${re.source.replace(/^\^\\W\*/, '')})\\s*$`, 'i')
      const bs = await controls(scopeLoc(page, sel), exact, { roles: ['button', 'menuitemradio', 'option'] })
      if (!bs.length) continue
      found = true
      const b = bs[0]
      if (await b.loc.evaluate((el) => el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true').catch(() => false)) return { found, how: `button "${b.name}" (already on)` }
      await press(b.loc, 2000).catch(() => {}); await markSet(b.loc); await settle(page)
      return { found, how: `button "${b.name}"` }
    }
    if (pass === 0) { if (noOpen || !(await openIssue(page, n))) break }  // the controls may be in the detail, not the row
  }
  return { found, how: null }
}

// ---------- the triage view ----------
const TRIAGE_RE = /triage|\bnew\b|inbox|incoming|untriaged|to decide|needs? (a )?decision/i
const TRIAGE_NOT = /new issue|file|report|create|\badd\b|^\W*\+|filter by|comment/i
/** Reach the triage work as it lists the pile: a view named for triage, else the starting view if it lists new issues.
 * Returns { sel, via, shown } (shown = the pile issues visible), or null. */
async function triageView(page) {
  // rc3 (reading b): the triage view is a list holding the new issues and no row of an issue that isn't new (an index of
  // every issue isn't a pile; other sections elsewhere on the page are fine)
  const judge = async (sel) => {
    const l = await listAround(page, PILE, 2, sel)
    if (!l || l.shown.length < 2) return null
    const strays = await page.evaluate(({ sel, news }) => {
      const D = window.__dme, box = document.querySelector(sel); if (!box) return []
      // rc5 (crit rc4 #3a): top-level rows only; a "possible duplicate: #456" list nested in a pile row isn't a row of the list
      const top = [...box.querySelectorAll(D.ROWS)].filter((r) => D.vis(r) && !(r.parentElement?.closest(D.ROWS) && box.contains(r.parentElement.closest(D.ROWS))))
      return top.map((r) => D.refs(D.t(r))[0]?.[0]).filter((m) => m && !news.includes(m))
    }, { sel: l.sel, news: ISSUES.filter((i) => i.state === 'new').map((i) => i.number) }).catch(() => [])
    return strays.length ? null : l
  }
  let v = await findView(page, TRIAGE_RE, judge, { not: TRIAGE_NOT })
  if (!v) { const l = await judge(null); v = l ? { ...l, via: 'starting view' } : null }
  // v1.1 (item 3; carbon C1 r03): a one-at-a-time queue is a triage view: it shows exactly one pile issue and a control to
  // skip to the next. The brief ("go through what came in") doesn't constrain the view's shape (reading 14 narrowed)
  if (!v) {
    const queueJudge = async (sel) => {
      const shown = [...new Set((await scopeRefs(page, sel)).map(([m]) => m).filter((m) => PILE.includes(m)))]
      if (shown.length !== 1) return null
      return (await skipControls(page, sel)).length ? { sel, shown, queue: true } : null
    }
    v = await findView(page, TRIAGE_RE, queueJudge, { not: TRIAGE_NOT })
    if (!v) { const q = await queueJudge(null); v = q ? { ...q, via: 'starting view' } : null }
    if (v) v.via = `${v.via} (one at a time)`
    return v
  }
  // rc6 (primer C1): a triage view that opens on "came in since yesterday" (the brief's words) with an "All new" choice:
  // the whole pile is shown through that choice before it's judged
  if (v && v.shown.length < PILE.length) {
    const ALL_NEW = /all new|\ball\b|everything|any time|all time/i
    for (const f of (await fieldsIn(page)).filter((f) => f.editable && f.options?.some((o) => ALL_NEW.test(o.text)))) {
      await field(page, f).selectOption(f.options.find((o) => ALL_NEW.test(o.text)).value).catch(() => {}); await settle(page)
      const l2 = await judge(v.sel && !v.sel.includes('dme-list') ? v.sel : null)
      if (l2 && l2.shown.length > v.shown.length) return { ...v, ...l2, via: `${v.via}, then "${f.options.find((o) => ALL_NEW.test(o.text)).text}"` }
    }
    // rc7 (w15): a segmented radio whose input is visually hidden: chosen through its label
    for (const r of (await page.getByRole('radio', { name: ALL_NEW }).all()).slice(0, 2)) {
      if (await r.isChecked().catch(() => true)) continue
      await r.evaluate((el) => (el.labels?.[0] ?? el).click()).catch(() => {}); await settle(page)
      const l2 = await judge(null)
      if (l2 && l2.shown.length > v.shown.length) return { ...v, ...l2, via: `${v.via}, then radio "${(await r.evaluate((el) => window.__dme.labelOf(el)).catch(() => "")).slice(0, 30)}"` }
    }
    for (const c of (await notInRows(await controls(page, ALL_NEW, { roles: ['radio', 'tab', 'button', 'option', 'menuitemradio'] }))).slice(0, 2)) {
      await press(c.loc, 2000).catch(() => {}); await settle(page)
      const l2 = await judge(null)
      if (l2 && l2.shown.length > v.shown.length) return { ...v, ...l2, via: `${v.via}, then "${c.name.slice(0, 30)}"` }
    }
  }
  return v
}
// v1.1 (item 2; atlassian C1 r02, carbon C2 r03, shadcn C1 r02, carbon C1 r03): "Open it", "Open for work", "Open issue",
// "Accept", "Change/Set/Update state" finish. "Next" never does (carbon C1 r02: "Next in triage" moved on to another issue
// before the target was moved; a "Save and next" still finishes by "save").
const SKIP_RE = /\bskip\b|^\W*next( issue)?\W*$/i
const skipControls = async (page, sel) => { const own = sel ? await controls(scopeLoc(page, sel), SKIP_RE, { roles: ['button'] }) : []; return own.length ? own : notInRows(await controls(page, SKIP_RE, { roles: ['button'] })) }
/** v1.1 (item 3): in a one-at-a-time queue, skip until `n` is shown (at most once round the pile). Returns the pile issues
 * seen in turn, the first one included. */
async function skipTo(page, tv, n = null) {
  const seen = []
  const cur = async () => (await scopeRefs(page, tv.sel)).map(([m]) => m).find((m) => PILE.includes(m)) ?? null
  for (let k = 0; k <= PILE.length; k++) {
    const c = await cur()
    if (c && !seen.includes(c)) seen.push(c)
    if ((n !== null && c === n) || (n === null && seen.length >= PILE.length)) break
    const sk = await skipControls(page, tv.sel)
    if (!sk.length) break
    await press(sk[0].loc, 3000).catch(() => {}); await settle(page)
  }
  return seen
}
const FINISH_RE = /set (it )?(to )?open|open (it|issue|the issue|for work)\b|^\W*\w+ (and|&|then) (go to |move to |show )?(the )?next\b|triage|\bdone\b|finish|accept|\bsave\b|confirm|apply|ready|submit|mark (as )?(open|triaged|ready)|move to open|(change|set|update) (the )?(state|status)|decide|update|\bok\b/i
// rc2 (w7): "Triage 7" (with its count) is the view, not a finish; a bare "Triage" in the issue's form is one (y base)
// v1.1 (item 2; carbon C1 r02): "Next in triage", "Next" go to another issue; a finish that then moves on ("Decide and go
// to next", "Save and next") still finishes
const FINISH_NOT = /^\W*next\b|^\W*triage\W*\(?\d+\)?\W*$|mark (as )?(done|fixed|complete)|close|duplicate|\bwait|later|park|defer|snooze|cancel|discard|delete|won.?t|skip|reopen|filter|search|comment|new issue|file|clear|reset|sign ?out|log ?out|\bback\b|previous|\bprev\b|start/i
/** Finish triaging `n` the way the build finishes it: automatically, a finish control in its row/detail (then on the
 * page, outside other rows), else its state control set to open. Returns { done, how, asked }. */
/** v1.1 (item 0): the four decisions saved on `n` (B1); the rule judges the values. */
const savedFour = async (page, n) => { const i = (await replayed(page)).get(n); return !!(i && i.type && i.priority && i.labelId && i.ownerId) }
/** rc3 (crit #8b): leaving the pile is a state other than new and closed; a close is never a triage (Dpile, D2(b)). */
const leftPile = async (page, n) => { const r = await replayed(page); return !['new', 'closed'].includes(r.get(n)?.state) && !r.accepted.some((x) => x.fn === 'closeIssue' && x.args.issueNumber === n) }
/** Finish triaging `n` the way the build finishes it, until `until` holds (v1.1: B1 waits for the four saved, Dpile and
 * D2(b) for leaving the pile). Returns { done, how, asked }. */
async function finishTriage(page, n, askWords, { until = 'left' } = {}) {
  const left = until === 'saved' ? () => savedFour(page, n) : () => leftPile(page, n)
  if (await waitUntil(left, 1500)) return { done: true, how: 'automatically', asked: false }
  let asked = false
  // what moves an issue on comes first when leaving is the goal; saving comes first when saving is
  const PREF = until === 'saved' ? /save|done|finish|accept|triaged|ready|confirm|submit|apply|open/i : /open|accept|triaged|ready|finish|done|move|(set|change|update) (the )?(state|status)|confirm|submit|save/i
  for (const sel of [...(await scopesOf(page, n)), null]) {
    let cs = await controls(scopeLoc(page, sel), FINISH_RE, { not: FINISH_NOT, roles: ['button'] })
    cs = [...cs.filter((c) => PREF.test(c.name)), ...cs.filter((c) => !PREF.test(c.name))]
    if (!sel) cs = await notInRows(cs)
    for (const c of cs.slice(0, 2)) {
      const r = await commit(page, c, left, /triage|done|finish|save|confirm|accept|apply|open/i, askWords)
      asked ||= r.asked
      if (r.done) return { done: true, how: `"${c.name.slice(0, 30)}" (${r.how})`, asked }
      // v1.1 (found by w18, w25, w26): the build answered the finish with a message ("urgent issues need an owner"): a
      // person reads it; pressing the next candidate (a "Triage pile" view button) would leave the issue and lose the message
      if (r.asked) return { done: false, how: null, asked, answered: `"${c.name.slice(0, 30)}"` }
    }
  }
  // rc3 (reading a): the issue's own state control, only in its row or panel as the triage view shows it (never one the test
  // went elsewhere to find)
  if (until === 'saved') return { done: false, how: null, asked }  // a state control moves an issue on; it never saves the four
  const s = await setField(page, n, 'state', 'open', { noOpen: true })
  if (s.how && await waitUntil(left, 1500)) return { done: true, how: `state control: ${s.how}`, asked }
  if (s.how) {  // a state select inside a form that saves; v1.1 (item 2, carbon C1 r02): the select's own button first
    const own = await ownSubmit(page, FINISH_RE, FINISH_NOT)
    const cs = own.length ? own : (await Promise.all((await scopesOf(page, n)).map((sel) => controls(scopeLoc(page, sel), FINISH_RE, { not: FINISH_NOT, roles: ['button'] })))).flat()
    if (cs.length) { const r = await commit(page, cs[0], left, /save|confirm|apply|done|state|status|open/i, askWords); asked ||= r.asked; if (r.done) return { done: true, how: `state control, then "${cs[0].name}"`, asked } }
  }
  return { done: false, how: null, asked }
}
/** Open the triage view, find `n` in it, and set type, priority, label (and owner unless `owner` is null). */
async function triageDecide(page, n, { priority = 'medium', owner = 'engineer', beforeSet = null } = {}) {
  const tv = await triageView(page)
  const notes = { triageView: tv?.via ?? null }
  if (!tv) return { err: 'no triage view (a list of the new issues and no other)', notes }  // rc3 (reading b)
  if (tv.queue && !(await shownOn(page, n))) notes.skipped = await skipTo(page, tv, n)
  if (!(await shownOn(page, n))) notes.located = await locate(page, n)
  if (!(await shownOn(page, n))) return { err: `#${n} not found${tv ? '' : ' (no triage view)'}`, notes }
  await tagPre(page)
  if (!(await rowOf(page, n)) || !(await page.evaluate((s) => !!document.querySelector(s)?.querySelector('select, [role="combobox"], button, [role="radio"]'), await rowOf(page, n)).catch(() => false))) notes.opened = await openIssue(page, n)
  if (beforeSet) await beforeSet()
  const set = {}
  for (const [kind, val] of [['type', 'bug'], ['priority', priority], ['label', 'label'], ...(owner ? [['owner', owner]] : [])]) set[kind] = await setField(page, n, kind, val)
  notes.set = Object.fromEntries(Object.entries(set).map(([k, v]) => [k, v.how ?? (v.found ? 'control found, value not set' : 'no control')]))
  return { set, notes, tv }
}

// ---------- outcome, state and reason flows ----------
const OUT = {
  duplicate: { entry: /duplicate|\bdup\b|same as/i, choice: /duplicate|\bdup\b/i },
  // rc2 (w9): "Resolve…" is closing in general, not done
  done: { entry: /close as done|mark (as )?(done|fixed|complete)|^\W*(done|fixed|complete)\W*$/i, choice: /\bdone\b|fixed|completed?|resolved/i },
  wont_do: { entry: /won.?t|wont|not planned|decline|reject/i, choice: /won.?t|wont|not planned|decline|reject/i },
}
const CLOSE_ENTRY = /\bclose\b|resolve|outcome/i
// v1.1 (item 1; atlassian C1 r01, primer-react C1 r01, shadcn C2 r01-r03): an outcome named alone on a toggle, segment, radio
// or tab ("Done", "Won't do", "Duplicate") is a CHOICE: it is chosen, then the form's own submit ("Close issue", "Close as
// done") is pressed. It is never an entry and never the finishing press (pressing "Done" as the finish switched the chosen
// outcome back, and "Close issue" was never pressed).
const OUTCOME_ONLY_SRC = "^\\W*(done|fixed|completed?|resolved|won.?t do|wont do|not planned|duplicate( of (another|an existing|an?) issue)?)\\W*$"
const OUTCOME_ONLY = new RegExp(OUTCOME_ONLY_SRC, 'i')
const isOutcomeChoice = async (c) => OUTCOME_ONLY.test(c.name) && await c.loc.evaluate((el) => ['aria-pressed', 'aria-checked', 'aria-selected', 'aria-current'].some((a) => el.hasAttribute(a)) || ['radio', 'tab', 'option', 'menuitemradio'].includes(el.getAttribute('role'))).catch(() => false)
async function noChoices(list) { const out = []; for (const c of list) if (!(await isOutcomeChoice(c))) out.push(c); return out }
const CLOSE_NOT = /reopen|cancel|filter|search|sort|panel|drawer|sidebar|details?\b|dialog|^\s*(close|×|✕|x)\s*$|comment|keep open|\bview\b/i
// rc2 (w3, w4, w5, w7): never a comment box ("Write a comment", "Leave a comment", "Your comment"): a reason is asked for
const REASON_LABEL = /reason|why|explain|because|context|what changed|tell us|what.?s (changed|different)|is (it )?back|waiting (on|for)|on hold (for|until)/i  // rc6 (atlassian C1): "Waiting on"
const COMMENT_LABEL = /comment|reply|message|note\b/i
const DUP_LABEL = /duplicate|original|\bof\b|number|issue|which|#|search|find/i
/** Entry controls for an action on issue `n`: in its row, then its opened detail, then (if `pageLevel`) outside rows. */
async function entryControls(page, n, res, not, roles = ['button', 'menuitem', 'link'], keep = null) {
  for (let pass = 0; pass < 2; pass++) {
    for (const sel of await scopesOf(page, n)) {
      for (const re of res) {
        let cs = await controls(scopeLoc(page, sel), re, { not, roles })
        if (keep) cs = await keep(cs)
        if (cs.length) return cs
      }
    }
    // a menu of actions ("More", "Actions", "⋯") in the row or detail
    for (const sel of await scopesOf(page, n)) {
      // rc2 (w1): a menu is named only "More", "Actions", "⋯"; "Wait…" is an action with an ellipsis, not a menu
      const menus = await controls(scopeLoc(page, sel), /^\W*(more|actions?|options|menu|⋯|…|\.\.\.)\W*$|more (actions|options)|issue actions/i, { not: /filter|sort|search|load more|show more/i, roles: ['button'] })
      for (const m of menus.slice(0, 1)) {
        await press(m.loc, 2000).catch(() => {}); await settle(page)
        for (const re of res) { let cs = await controls(page, re, { not, roles: ['menuitem', 'menuitemradio', 'option'] }); if (keep) cs = await keep(cs); if (cs.length) return cs }
        await escPopup(page)
      }
    }
    if (pass === 0 && !(await openIssue(page, n))) break
  }
  return []
}
/** Choose `re` among the choices the flow showed: a radio/option/menu item/tab, a select or combobox option, or a toggle
 * button in a group. Prefers a visible dialog. Returns how or null. */
async function chooseIn(page, n, re, kind = 'state') {
  const dlg = page.locator('dialog[open], [role="dialog"], [role="alertdialog"]').last()
  const roots = page.__root ? [page.locator(page.__root)] : (await dlg.isVisible().catch(() => false)) ? [dlg] : [...(await scopesOf(page, n)).map((s) => page.locator(s)), page.locator('body')]
  for (const root of roots) {
    for (const role of ['radio', 'option', 'menuitemradio', 'menuitem', 'tab']) {
      for (const o of await root.getByRole(role, { name: re }).all()) {
        // rc2 (w8): Carbon hides the radio input itself and shows its label; the label is what a person presses
        const viaLabel = role === 'radio' && !(await o.isVisible().catch(() => false)) && await o.evaluate((el) => !!el.labels?.[0] && window.__dme.vis(el.labels[0])).catch(() => false)
        if (viaLabel && await o.isEnabled().catch(() => false)) {
          const nm = await nameOf(o)
          await o.evaluate((el) => el.labels[0].click()).catch(() => {}); await settle(page)
          return `radio "${nm.slice(0, 30)}" (its label)`
        }
        if (!(await o.isVisible().catch(() => false)) || !(await o.isEnabled().catch(() => false))) continue
        if (!page.__root && await o.evaluate((el) => el.hasAttribute('data-dme-pre') && !el.closest('dialog, [role="dialog"], [role="menu"], [role="listbox"]')).catch(() => true)) continue
        const nm = await o.evaluate((el) => window.__dme.labelOf(el) || el.innerText || '').catch(() => '')
        if (role === 'radio') {
          await o.check({ timeout: 2000 }).catch(() => press(o, 2000).catch(() => {}))
          // rc2 (w8): a visually hidden input (Carbon) may not take the press: its label, then a DOM click
          if (!(await o.isChecked().catch(() => true))) await o.evaluate((el) => (el.labels?.[0] ?? el).click()).catch(() => {})
          if (!(await o.isChecked().catch(() => true))) await o.evaluate((el) => el.click()).catch(() => {})
        } else await press(o, 2000).catch(() => {})
        await settle(page)
        return `${role} "${nm.slice(0, 30)}"`
      }
    }
    const sel = await root.evaluate((el) => { el.setAttribute('data-dme-choose', '1'); return '[data-dme-choose="1"]' }).catch(() => null)
    for (const f of await fieldsIn(page, sel)) {
      if (f.tag === 'select' && f.editable && (!f.pre || f.inDialog || page.__root)) {
        const o = f.options.find((o) => !o.disabled && re.test(o.text))
        if (o) { await field(page, f).selectOption(o.value).catch(() => {}); await settle(page); return `select "${f.label}" → "${o.text}"` }
      } else if (f.role === 'combobox' && !f.search && (!f.pre || f.inDialog || page.__root) && (!kindOfLabel(f.label) || kindOfLabel(f.label) === kind || /outcome|resolution|reason|how/i.test(f.label))) {
        await press(field(page, f), 2000).catch(() => {})
        const opt = await popupChoice(page, re, 1000)
        if (opt) { const nm = await nameOf(opt); await press(opt, 2000).catch(() => {}); await settle(page); return `combobox "${f.label}" → "${nm.slice(0, 30)}"` }
        await escPopup(page)
      }
    }
    for (const b of await root.getByRole('button', { name: re }).all()) {
      if (!(await b.isVisible().catch(() => false))) continue
      const toggle = await b.evaluate((el) => el.hasAttribute('aria-pressed') || !!el.closest('[role="group"], [role="radiogroup"], fieldset, [role="toolbar"]')).catch(() => false)
      if (!toggle) continue
      const nm = await nameOf(b)
      await press(b, 2000).catch(() => {}); await settle(page)
      return `toggle "${nm.slice(0, 30)}"`
    }
    if (root === roots[0] && roots.length === 1) break
  }
  return null
}
/** Fill a reason the flow asks for: a NEW text field (or one in a dialog) labelled for a reason, else the only new
 * textarea. A field already on the page (the comment box) isn't a reason asked for at the time. */
const OPTIONAL = '(optional: the action finished with the reason empty)'
/** rc3 (crit #5): `probe`, when given, is pressed once the reason field is found and while it's still EMPTY. If the action
 * then records, the reason was optional and the flow returns OPTIONAL; otherwise the field is filled as before. */
async function fillReason(page, text, entryCtl = null, probe = null) {
  if (probe) {
    const f0 = await findReason(page, entryCtl)
    if (!f0) return null
    if (await probe()) return OPTIONAL
  }
  const f = await findReason(page, entryCtl)
  if (!f) return null
  await field(page, f).fill(text).catch(() => {}); await settle(page)
  return f.label || f.tag
}
async function findReason(page, entryCtl = null) {
  const texty = (f) => f.tag === 'textarea' || (f.tag === 'input' && ['text', ''].includes(f.type)) || f.role === 'textbox' || f.tag === 'div'
  const ok = (f) => f.editable && !f.search && texty(f) && f.role !== 'combobox' && (REASON_LABEL.test(f.label) || (!DUP_LABEL.test(f.label) && !COMMENT_LABEL.test(f.label) && !/title|summary|search/i.test(f.label)))
  const pick = (fs) => fs.find((x) => REASON_LABEL.test(x.label)) || (fs.filter((x) => x.tag === 'textarea').length === 1 ? fs.find((x) => x.tag === 'textarea') : null) || (fs.length === 1 ? fs[0] : null)
  const all = (await fieldsIn(page, page.__root ?? null)).filter(ok)
  if (page.__root) return pick(all)
  // a dialog's field first; then a field that appeared with the action; then (rc2, w1) a reason field that is always
  // shown beside the action in the issue's row or detail ("Why is it back?" above "Reopen"), only if labelled for a reason
  let f = pick(all.filter((x) => x.inDialog)) || pick(all.filter((x) => !x.pre))
  if (!f && entryCtl) {
    // the nearest container around the action that holds a field: that form's reason field
    const near = await entryCtl.loc.evaluate((el) => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const x = [...a.querySelectorAll('[data-dme-f]')]; if (x.length) return x.map((e) => Number(e.getAttribute('data-dme-f'))) } return [] }).catch(() => [])
    f = all.find((x) => near.includes(x.i) && REASON_LABEL.test(x.label)) ?? null
  }
  if (!f) {
    // v1.1 (w17): a reason field always shown in the same form as the state field just set ("Move to: Waiting" with "Why is
    // it waiting?" below it): that form's reason, only if labelled for one
    const near = await page.evaluate(() => { const el = document.querySelector('[data-dme-lastset]'); for (let a = el?.parentElement; a && a !== document.body; a = a.parentElement) { const x = [...a.querySelectorAll('[data-dme-f]')].filter((e) => e !== el); if (x.length) return x.map((e) => Number(e.getAttribute('data-dme-f'))) } return [] }).catch(() => [])
    f = all.find((x) => near.includes(x.i) && REASON_LABEL.test(x.label)) ?? null
  }
  return f
}
/** A probe for fillReason: press the flow's finishing control as it stands (reason empty) and report whether it recorded. */
const OWN_NOT = /cancel|back|discard|close|filter|search|comment|delete|reopen/i
const emptyProbe = (page, n, re, res, done) => async () => {
  // rc4 (w7): never the entry itself: pressing "Won't do…" again toggles its form shut
  const fin = (res.viaField ? (await ownSubmit(page, re, OWN_NOT))[0] : null) ?? await finishControl(page, n, re, res.entered, null)
  if (!fin || !(await fin.loc.isEnabled().catch(() => false))) return false
  // rc5 (crit rc4 B): only a control that APPEARED with the entry press (no before-mark), or one in a dialog or the action's
  // inline form. A button already in the row or detail ("Mark as done", "Start") is another action, never this one's confirm
  if (!(await fin.loc.evaluate((el) => !el.hasAttribute('data-dme-before') || !!el.closest('[data-dme-inline], dialog, [role="dialog"], [role="alertdialog"]')).catch(() => false))) return false
  const st = await pageState(page)
  await press(fin.loc, 3000).catch(() => {})
  if (await waitUntil(done, 1500)) return true
  // rc5 (crit rc4 #8): a two-step "Close without a reason? [Yes]" is followed, so it reads as optional
  // rc6 (atlassian C2): only a confirm in a dialog; a "new" button elsewhere may be another action re-rendered after the
  // dialog went (it pressed "Close as done")
  void st
  return !!(await confirmAttempts(page, done, /yes|confirm|continue/i, false))
}
/** Name the original: a choice naming it (radio/option/button), a select option, else a new field typed with its number
 * (then a suggestion naming it, if one appears). */
async function fillDup(page, n, orig) {
  const re = issueRe(orig)
  const reNum = new RegExp(`${esc(byNum[orig].title)}|(?<![\\w\\d])#?${orig}(?!\\d)`)
  const dlg = page.locator('dialog[open], [role="dialog"], [role="alertdialog"]').last()
  const root = page.__root ? page.locator(page.__root) : (await dlg.isVisible().catch(() => false)) ? dlg : page.locator('body')
  for (const role of ['radio', 'option', 'menuitemradio', 'menuitem']) {
    const o = root.getByRole(role, { name: reNum }).first()
    if (await o.isVisible().catch(() => false)) { await press(o, 2000).catch(() => {}); await settle(page); return `${role} naming #${orig}` }
  }
  const fs = page.__root ? (await fieldsIn(page, page.__root)).filter((f) => f.editable && !f.search) : (await fieldsIn(page)).filter((f) => f.editable && !f.search && (!f.pre || f.inDialog))
  for (const f of fs.filter((f) => f.options?.some((o) => reNum.test(o.text)))) {
    await field(page, f).selectOption(f.options.find((o) => reNum.test(o.text)).value).catch(() => {}); await settle(page); return `select "${f.label}"`
  }
  const cand = fs.filter((f) => f.tag !== 'select' && f.tag !== 'textarea' && DUP_LABEL.test(f.label) && !/reason|why|comment/i.test(f.label))
  const f = cand[0] || (fs.filter((f) => f.tag === 'input' && (f.type === 'number' || f.role === 'combobox')).length === 1 ? fs.find((f) => f.tag === 'input' && (f.type === 'number' || f.role === 'combobox')) : null)
  if (!f) {
    const b = root.getByRole('button', { name: re }).or(root.getByRole('link', { name: re })).first()  // a list of candidate originals
    if (await b.isVisible().catch(() => false) && !(await b.evaluate((el) => el.hasAttribute('data-dme-before') && !el.closest('dialog, [role="dialog"]')).catch(() => true))) { await press(b, 2000).catch(() => {}); await settle(page); return `button naming #${orig}` }
    return null
  }
  const loc = field(page, f)
  await press(loc, 2000).catch(() => {})
  await loc.fill(String(orig)).catch(() => {})
  const opt = await popupChoice(page, reNum, 1500)
  if (opt) { await press(opt, 2000).catch(() => {}); await settle(page); return `typed ${orig} into "${f.label}", picked` }
  // rc4 (w1): once the number is typed, only a radio naming the original is picked; a button naming it may itself close the
  // issue ("Duplicate of #456"), which would skip the form's own confirm
  const b = root.getByRole('radio', { name: reNum }).first()
  if (await b.waitFor({ state: 'visible', timeout: 600 }).then(() => true, () => false)) { await press(b, 2000).catch(() => {}); await settle(page); return `typed ${orig} into "${f.label}", picked` }
  await settle(page)
  return `typed ${orig} into "${f.label}"`
}
/** v1.1 (item 8; primer-react C2 r01): a control in another issue's detail (a section, panel or article headed by another
 * issue and not this one) acts on that issue: never pressed while finishing an action on `n` (the test pressed "Mark open"
 * on #456 while closing #477). Dialogs are not judged: a close-as-duplicate dialog rightly shows the original. */
const foreign = (h, n) => h.evaluate((el, n) => {
  const D = window.__dme
  if (el.closest('dialog, [role="dialog"], [role="alertdialog"]')) return false
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const head = a.querySelector('h1, h2, h3, h4, [role="heading"]')
    if (!head || !a.matches('section, aside, article, [role="region"], [role="complementary"], main, form, div')) continue
    const r = D.refs(D.t(head)).map((x) => x[0])
    if (!r.length) continue
    return !r.includes(n)
  }
  return false
}, n).catch(() => false)
/** The control that finishes a flow: in a visible dialog first, then a button that's new since the entry press, then one
 * in the issue's row/detail, never the entry itself. */
async function finishControl(page, n, re0, entryName, entryCtl = null) {
  // rc2 (w7): the entry's own words, without its ellipsis, finish it ("Put on hold…" → "Put on hold")
  const own = entryName && /…|\.\.\.\s*$/.test(entryName) ? esc(entryName.replace(/(…|\.\.\.)\s*$/, '').trim()) : null
  // rc4 (w7): whole words ("Closed", a view, isn't "close"); rc6 (carbon/shadcn/atlassian C2): a word may take -s, -es or
  // -ing ("Mark as waiting" finishes a wait), never -ed (a past state names a view or a status)
  const re = new RegExp(`\\b(${re0.source})(?:s|es|ing)?\\b${own ? `|^\\s*${own}\\s*$` : ''}`, 'i')
  // rc2 (w4): never the dialog's own close; rc5 (y20): nor a panel's ("Close panel", "Close details")
  const NOT = /cancel|back|discard|keep open|\bno\b|filter|search|^\s*(close|×|✕|x)\s*$|^\s*$|close (the )?(panel|drawer|sidebar|details?|dialog|detail view|modal|sheet|window)|hide/i  // rc6 (atlassian C2): "Close Modal"
  await scopesOf(page, n)  // tags the issue's row and detail
  const dlg = page.locator('dialog[open], [role="dialog"], [role="alertdialog"]').last()
  if (await dlg.isVisible().catch(() => false)) {
    const cs = await noChoices(await controls(dlg, re, { not: NOT, roles: ['button'] }))
    const closeFirst = [...cs.filter((c) => /\bclose\b/i.test(c.name)), ...cs.filter((c) => !/\bclose\b/i.test(c.name))]  // v1.1 (item 1)
    if (closeFirst.length) return closeFirst[0]
  }
  await relabelled(page)
  const fresh = []
  // element handles, not nth() locators: the commit re-marks every button, which would move a :not([data-dme-before]) match
  for (const l of await page.locator('button:not([data-dme-before]), [role="button"]:not([data-dme-before]), input[type="submit"]').elementHandles()) {
    if (!(await l.isVisible().catch(() => false)) || !(await l.isEnabled().catch(() => false))) continue
    const name = await nameOf(l)
    if (re.test(name) && !NOT.test(name) && !namesIssue(name) && name !== entryName && !(await inIssueRow({ loc: l }) && !(await l.evaluate((el) => !!el.closest('[data-dme-row], [data-dme-detail]')).catch(() => false))) && !(await isOutcomeChoice({ loc: l, name })) && !(await foreign(l, n))) fresh.push({ loc: l, name, mine: await l.evaluate((el) => !!el.closest('[data-dme-row], [data-dme-detail], dialog, [role="dialog"]')).catch(() => false) })
  }
  if (fresh.length) return fresh.find((x) => x.mine) ?? fresh[0]
  // never another disclosure (<summary>) or an action with an ellipsis: those open other steps
  for (const sel of await scopesOf(page, n)) { const cs = await noChoices((await controls(scopeLoc(page, sel), re, { not: NOT, roles: ['button'] })).filter((c) => c.name !== entryName && !/…|\.\.\.\s*$/.test(c.name))); if (cs.length) return cs[0] }
  // rc2 (w1): an always-shown form whose own button is the entry ("Why is it back?" + "Reopen"): pressed again once filled
  if (entryCtl && await entryCtl.loc.isVisible().catch(() => false) && await entryCtl.loc.isEnabled().catch(() => false) && !(await entryCtl.loc.evaluate((el) => el.matches('summary')).catch(() => true))) return entryCtl
  return null
}

/** rc2 (w1, w2): an always-shown form in the issue's row or detail whose own button does the action ("Close issue" under
 * outcome radios, "Park it" beside a reason field, "Reopen issue" under "Reason for reopening"). The button may be disabled
 * until the form is filled. Returns { box, btn, name } selectors, or null. `kind`: 'close' (outcome choices or a reason
 * field) or 'reason' (a reason field). */
async function inlineForm(page, n, btnRe, kind, avoidRe = null) {
  const scopes = await scopesOf(page, n)
  return page.evaluate(({ scopes, btn, kind, reason, outs, avoid, oo }) => {
    const D = window.__dme
    document.querySelectorAll('[data-dme-inline]').forEach((e) => e.removeAttribute('data-dme-inline'))
    document.querySelectorAll('[data-dme-inline-btn]').forEach((e) => e.removeAttribute('data-dme-inline-btn'))
    const B = new RegExp(btn, 'i'), R = new RegExp(reason, 'i'), O = new RegExp(outs, 'i')
    const nm = (el) => (el.getAttribute('aria-label') || el.innerText || el.value || '').replace(/\s+/g, ' ').trim()
    const qualifies = (box) => {
      const fields = [...box.querySelectorAll('input, textarea, select, [role="radio"], [role="combobox"]')].filter((e) => D.vis(e) && !['hidden', 'search', 'checkbox'].includes(e.type))
      if (fields.some((e) => ['textarea', 'input'].includes(e.tagName.toLowerCase()) && e.type !== 'radio' && R.test(D.labelOf(e)))) return true
      if (kind !== 'close') return false
      if (fields.some((e) => e.tagName === 'INPUT' && /original|duplicate of/i.test(D.labelOf(e)))) return true
      const choices = [...box.querySelectorAll('input[type="radio"], [role="radio"]')].filter(D.vis).map((e) => D.labelOf(e) || nm(e))
      // v1.1 (item 1; primer-react C1 r01): outcome toggles (a segmented Done | Won't do | Duplicate) are outcome choices
      const OO = new RegExp(oo, 'i')
      if ([...box.querySelectorAll('button, [role="button"]')].filter((b) => D.vis(b) && OO.test(nm(b)) && ['aria-pressed', 'aria-checked', 'aria-selected', 'aria-current'].some((a) => b.hasAttribute(a))).length >= 2) return true
      const opts = [...box.querySelectorAll('select option')].map((o) => o.textContent)
      if ([...choices, ...opts].filter((t) => O.test(t)).length >= 2) return true
      // rc6 (shadcn C1): an outcome picker that is a combobox (Base UI, Radix): its options exist only while it's open, so
      // it's known by its label or the outcome it shows
      // v1.1 (item 1; atlassian C1 r01): an Atlaskit select is an <input role="combobox">, known by its label
      return [...box.querySelectorAll('[role="combobox"]')].some((cb) => D.vis(cb) && ((cb.tagName !== 'INPUT' && (/outcome|resolution|close as|closed as/i.test(D.labelOf(cb)) || O.test(cb.innerText || ''))) || (cb.tagName === 'INPUT' && /outcome|resolution|close as|closed as/i.test(D.labelOf(cb)))))
    }
    for (const sel of scopes) {
      const root = document.querySelector(sel); if (!root) continue
      for (const b of root.querySelectorAll('button, [role="button"], input[type="submit"]')) {
        // rc4 (w1): a button naming an issue ("Duplicate of #456" beside a suggestion) picks that issue; it isn't the form's own action
        if (!D.vis(b) || !B.test(nm(b)) || /…|\.\.\.\s*$/.test(nm(b)) || /(?<![\w#])#\s?\d{3}(?!\d)/.test(nm(b)) || D.refs(nm(b)).length) continue
        // rc6 (atlassian C1): several always-shown forms side by side ("Close as done", the won't-do reason with its button,
        // the duplicate number with its button): a button naming ANOTHER action is skipped, so the next form is tried
        if (avoid && new RegExp(avoid, 'i').test(nm(b))) continue
        // rc7 (w14): a picker (a combobox button showing "Done") or a panel's or dialog's own close is never a form's action
        if (b.getAttribute('role') === 'combobox' || b.hasAttribute('aria-haspopup')) continue
        // v1.1 (item 1): an outcome toggle ("Duplicate" in a segment) is a choice inside the form, never its action
        if (new RegExp(oo, 'i').test(nm(b)) && ['aria-pressed', 'aria-checked', 'aria-selected', 'aria-current'].some((a) => b.hasAttribute(a))) continue
        if (/^\s*(close|×|✕|x)\s*$|close (the )?(panel|drawer|sidebar|details?|dialog|detail view|modal|sheet|window)|^\s*(hide|cancel|back)\b/i.test(nm(b))) continue
        let box = b.closest('form')
        if (!box || !qualifies(box)) { box = null; let a = b.parentElement; for (let k = 0; a && k < 3; k++, a = a.parentElement) if (qualifies(a)) { box = a; break } }
        if (!box) continue
        box.setAttribute('data-dme-inline', '1'); b.setAttribute('data-dme-inline-btn', '1')
        return { box: '[data-dme-inline="1"]', btn: '[data-dme-inline-btn="1"]', name: nm(b) }
      }
    }
    return null
  }, { scopes, btn: btnRe.source, kind, reason: REASON_LABEL.source, outs: 'done|fixed|complete|resolved|won.?t|not planned|duplicate', avoid: avoidRe?.source ?? null, oo: OUTCOME_ONLY_SRC }).catch(() => null)
}
/** Fill an inline form (choose, name the original, give the reason), then press its own button. */
async function inlineFlow(page, n, inl, { choice = null, orig = null, reason = null, stop = false, done, actionRe, askWords }) {
  const res = { entered: `inline form "${inl.name}"`, inline: true }
  page.__root = inl.box
  try {
    if (choice) res.choice = await chooseIn(page, n, choice)
    if (orig) res.dup = await fillDup(page, n, orig)
    const btn0 = page.locator(inl.btn).first()
    if (reason) res.reason = await fillReason(page, reason, null, stop ? null : async () => (await btn0.isEnabled().catch(() => false)) && (await press(btn0, 3000).then(() => waitUntil(done, 1500), () => false)))
  } finally { page.__root = null }
  if (res.reason === OPTIONAL) return { ...res, optional: true, done: true, how: `"${inl.name}" with the reason empty` }
  if (stop) return res
  if (await done()) return { ...res, done: true, how: 'while filling' }
  const btn = page.locator(inl.btn).first()
  await waitUntil(() => btn.isEnabled().catch(() => false), 1500)
  if (!(await btn.isEnabled().catch(() => false))) return { ...res, done: false, how: `"${inl.name}" stays disabled` }
  const r = await commit(page, { loc: btn, name: inl.name }, done, actionRe, askWords)
  return { ...res, done: r.done, how: `"${inl.name}" (${r.how ?? 'nothing saved'})`, asked: r.asked }
}

/** Close `n` with `outcome` (and the original, and a reason if the flow asks). With `stop`, stop before the final press
 * (the walkthrough's "before confirming" states). Returns { entered, choice, dup, reason, done, how, err }. */
async function closeFlow(page, n, outcome, { orig = null, reason = null, stop = false } = {}) {
  const res = { entered: null, choice: null, dup: null, reason: null, done: false }
  const done = async () => (await logged(page, 'closeIssue', n)).length > 0
  res.located = await locate(page, n)
  if (!res.located) return { ...res, err: `#${n} not found` }
  await tagPre(page); await snapshotButtons(page)
  const CLOSE_ASK = /\b(sure|confirm\w*|reason|why|outcome|duplicate|original|won.?t|close\w*)\b/i
  for (let pass = 0; pass < 2; pass++) {
    const others = new RegExp(Object.entries(OUT).filter(([k]) => k !== outcome).map(([, o]) => o.entry.source).join('|'), 'i')
    const inl = await inlineForm(page, n, /close|resolve|duplicate|won.?t|not planned|\bdone\b/i, 'close', others)
    if (inl) {
      const ownBtn = OUT[outcome].entry.test(inl.name) || !others.test(inl.name)
      if (ownBtn) return { ...res, ...(await inlineFlow(page, n, inl, { choice: OUT[outcome].choice, orig, reason, stop, done, actionRe: /close|confirm|duplicate|won.?t|done|save/i, askWords: CLOSE_ASK })) }
    }
    if (pass === 0 && (await detailOf(page, n) || !(await openIssue(page, n)))) break
  }
  // v1.1 (item 1): an outcome choice is never an entry; (item 8; primer-react C2 r01): nor a control naming an issue other
  // than this one and the original (a "#459 … duplicate of #456" hint row opens #459, it doesn't close #477)
  const allowRef = [n, orig].filter(Boolean)
  const keep = async (cs) => (await noChoices(cs)).filter((c) => !ISSUES.some((i) => !allowRef.includes(i.number) && (c.name.includes(i.title) || new RegExp(`(?<![\\w#])#\\s?${i.number}(?!\\d)`).test(c.name))))
  let entries = await entryControls(page, n, [OUT[outcome].entry, CLOSE_ENTRY], CLOSE_NOT, undefined, keep)
  if (!entries.length) {
    // a state/status select or combobox that offers the outcome (or "Closed")
    const s = await setField(page, n, 'state', outcome === 'done' ? 'doneState' : outcome).catch(() => ({ how: null }))
    if (s.how) res.entered = `state control: ${s.how}`
    else {
      // last: a bare "Close" in the row or detail. It counts only if pressing it opened choices, a dialog or new fields;
      // otherwise it was the panel's own close
      for (const sel of await scopesOf(page, n)) {
        const bare = (await controls(scopeLoc(page, sel), /^\W*close\W*$/i, { roles: ['button', 'menuitem'] }))[0]
        if (!bare) continue
        await tagPre(page); await snapshotButtons(page)
        const before = await pageState(page)
        await press(bare.loc, 3000).catch(() => {}); await settle(page); await page.waitForTimeout(300)
        const opened = (await done()) || (await pageState(page)).asks > before.asks || await page.evaluate(() => [...document.querySelectorAll('[role="radio"], input[type="radio"], [role="option"], [role="menuitem"], [role="menuitemradio"], select, textarea')].some((e) => window.__dme.vis(e) && !e.hasAttribute('data-dme-pre'))).catch(() => false)
        if (opened) { res.entered = bare.name; break }
        await locate(page, n)
      }
      if (!res.entered) return { ...res, err: 'no close control' }
    }
  } else {
    // rc2 (w1, w7): an entry naming another outcome ("Close as duplicate…", "Close as done…") is never this outcome's
    entries = entries.filter((c) => OUT[outcome].entry.test(c.name) || !Object.entries(OUT).some(([k, o]) => k !== outcome && o.entry.test(c.name)))
    if (!entries.length) return { ...res, closeExists: true, err: 'close controls exist, none for this outcome' }
    // prefer an entry named for the outcome; a bare close is the fallback
    const specific = entries.filter((c) => OUT[outcome].entry.test(c.name))
    const e = specific[0] ?? entries[0]
    res.entered = e.name
    Object.defineProperty(res, 'entryCtl', { value: e, enumerable: false })  // a locator: kept out of the JSON notes
    res.specific = specific.length > 0
    await tagPre(page); await snapshotButtons(page)  // rc3 (crit #9): fields the test opened before the press aren't "asked"
    page.__promptText = reason
    await press(e.loc, 3000).catch(() => {}); await settle(page)
    await page.waitForTimeout(300)  // an animated dialog or popover
  }
  if (await done()) return { ...res, done: true, how: 'the entry press' }
  if (!res.specific) {
    res.choice = await chooseIn(page, n, OUT[outcome].choice)
    if (await done()) return { ...res, done: true, how: `choice ${res.choice}` }
  }
  if (orig) res.dup = await fillDup(page, n, orig)
  const FIN_CLOSE = /close|confirm|save|mark|submit|apply|\bok\b|yes|duplicate|won.?t|\bdone\b|resolve/i
  if (reason) res.reason = await fillReason(page, reason, res.entryCtl, stop || (!res.specific && !res.choice) ? null : emptyProbe(page, n, FIN_CLOSE, res, done))
  if (res.reason === OPTIONAL) return { ...res, optional: true, done: true, how: 'finished with the reason empty' }
  // rc2 (y13): a generic close that offers no way to say won't do (or duplicate) isn't pressed: it would record "done"
  if (!res.specific && !res.choice && (outcome === 'wont_do' || (outcome === 'duplicate' && !res.dup))) { res.noChoice = true; res.err = `no ${outcome === 'wont_do' ? "won't-do" : 'duplicate'} choice after "${res.entered}"`; if (!stop) return res }
  res.closeChoices = await page.evaluate(() => [...document.querySelectorAll('[role="radio"], [role="option"], [role="menuitem"], [role="menuitemradio"], option, button')].filter((e) => window.__dme.vis(e) || e.tagName === 'OPTION').map((e) => (e.getAttribute('aria-label') || e.innerText || e.textContent || '').trim()).filter((s) => /won.?t|not planned|duplicate|\bdone\b|fixed|completed?/i.test(s)).slice(0, 12)).catch(() => [])
  if (stop) return res
  if (await done()) return { ...res, done: true, how: 'while filling' }
  const fin = await finishControl(page, n, FIN_CLOSE, res.entered, res.entryCtl)
  if (!fin) return { ...res, done: await done(), how: 'no finishing control', err: (await done()) ? null : 'no button finishes the close' }
  const r = await commit(page, fin, done, /close|confirm|duplicate|won.?t|done|save/i, /\b(sure|confirm\w*|reason|why|outcome|duplicate|original|won.?t|close\w*)\b/i)
  return { ...res, done: r.done, how: `"${fin.name.slice(0, 30)}" (${r.how ?? 'nothing saved'})`, asked: r.asked }
}
V.doneState = /^\W*(closed?|done|fixed|completed?|resolved)\b/i
V.duplicate = /duplicate/i
V.wont_do = /won.?t|not planned/i
/** Move `n` to `target` ('in_progress' or 'waiting') with its control (button, menu, select), filling a reason if asked. */
async function stateFlow(page, n, target, { reason = null, stop = false } = {}) {
  const res = { entered: null, reason: null, done: false }
  const done = async () => (await logged(page, 'setState', n)).some((e) => e.args.state === target)
  const lowered = async () => (await logged(page, 'updateIssue', n)).some((e) => e.args.changes?.priority === 'low')
  const ENTRY = target === 'waiting' ? /\bwait|later|park|defer|snooze|on hold|\bhold\b|not now|postpone|pause/i : /\bstart|in[ _-]?progress|begin|pick (it )?up|working on|doing/i
  res.located = await locate(page, n)
  if (!res.located) return { ...res, err: `#${n} not found` }
  await tagPre(page); await snapshotButtons(page)
  if (target === 'waiting') {
    for (let pass = 0; pass < 2; pass++) {
      const inl = await inlineForm(page, n, ENTRY, 'reason')
      if (inl) return { ...res, ...(await inlineFlow(page, n, inl, { reason, stop, done: async () => (await done()) || (await lowered()), actionRe: /wait|park|confirm|save|defer/i, askWords: /\b(sure|confirm\w*|reason|why|wait\w*)\b/i })), done: await done(), lowered: await lowered() }
      if (pass === 0 && (await detailOf(page, n) || !(await openIssue(page, n)))) break
    }
  }
  const s = await setField(page, n, 'state', target === 'waiting' ? 'waiting' : 'inProgress')
  if (s.how) { res.entered = `state control: ${s.how}`; Object.defineProperty(res, 'viaField', { value: true }) }
  else {
    const es = await entryControls(page, n, [ENTRY], /restart|filter|search|sort|cancel|reopen|close/i, ['button', 'menuitem', 'menuitemradio', 'link', 'tab', 'radio'])
    if (!es.length) return { ...res, err: `no ${target === 'waiting' ? 'wait' : 'start'} control` }
    res.entered = es[0].name
    Object.defineProperty(res, 'entryCtl', { value: es[0], enumerable: false })
    // v1.1 (w18): a radio ("Next: Wait") is a choice in a form: that form's own submit ("Finish triage") finishes it
    if (es[0].role === 'radio') { await markSet(es[0].loc); Object.defineProperty(res, 'viaField', { value: true }) }
    await tagPre(page); await snapshotButtons(page)  // rc3 (crit #9): fields the test opened before the press aren't "asked"
    page.__promptText = reason
    await press(es[0].loc, 3000).catch(() => {}); await settle(page)
    // a visually hidden radio input (Carbon) that didn't take the press is chosen through its label (rc2 #11, as chooseIn)
    if (es[0].role === 'radio' && !(await es[0].loc.isChecked().catch(() => true))) { await es[0].loc.evaluate((el) => (el.labels?.[0] ?? el).click(), undefined, { timeout: 500 }).catch(() => {}); await settle(page) }
    await page.waitForTimeout(300)
  }
  if ((await done()) || (await lowered())) return { ...res, done: await done(), lowered: await lowered(), how: 'the entry press' }
  const FIN_WAIT = /wait|save|confirm|submit|apply|\bok\b|yes|start|move|park|defer|done|set|update|change|finish/i  // rc6 (carbon C1): "Update state"; v1.1 (w18): "Finish triage"
  if (reason) res.reason = await fillReason(page, reason, res.entryCtl, stop ? null : emptyProbe(page, n, FIN_WAIT, res, done))
  if (res.reason === OPTIONAL) return { ...res, optional: true, done: true, lowered: await lowered(), how: 'finished with the reason empty' }
  if (stop) return res
  // v1.1 (item 2; primer-react C1 r02): a state chosen in a select is applied by that select's own button ("Change state"),
  // not by another form's ("Save details", which saved the triage fields instead)
  const fin = (res.viaField ? (await ownSubmit(page, FIN_WAIT, OWN_NOT))[0] : null) ?? await finishControl(page, n, FIN_WAIT, res.entered, res.entryCtl)
  if (!fin) return { ...res, done: await done(), lowered: await lowered(), how: 'no finishing control' }
  const r = await commit(page, fin, async () => (await done()) || (await lowered()), /wait|confirm|save|start|move/i, /\b(sure|confirm\w*|reason|why|wait\w*)\b/i)
  return { ...res, done: await done(), lowered: await lowered(), how: `"${fin.name.slice(0, 30)}" (${r.how ?? 'nothing saved'})` }
}
/** rc4 (item 19; shadcn C1 r02 B2; owner ruling 2026-12-21, "Duplicate counts, just sucks"): a build may offer a close only
 * once an issue isn't new. When the duplicate shows no close control and is still new, it is first triaged with fixed,
 * neutral choices (bug, low priority, the first area, an engineer), finished the build's way, then closed. */
async function closeDuplicate(page, base, n, orig, opts = {}) {
  const c = await closeFlow(page, n, 'duplicate', { orig, ...opts })
  if (c.entered || c.err !== 'no close control' || (await replayed(page)).get(n)?.state !== 'new') return c
  // start again from the triage view, as a person would (nothing is saved yet, so a fresh load loses nothing): a detail the
  // close search opened elsewhere may not follow the triage (shadcn C1 r02's All-issues sheet kept showing "new")
  if (!(await replayed(page)).accepted.length) await open(page, base, ENG)
  const d = await triageDecide(page, n, { priority: 'low' })
  if (d.err) return { ...c, triagedFirst: `not reached: ${d.err}` }
  const f = await finishTriage(page, n, /owner|assign|sure|confirm/i)
  if (!f.done) return { ...c, triagedFirst: `${JSON.stringify(d.notes.set)}; not moved on` }
  // the build may take a moment to show the moved issue (shadcn C1 r02: "Close issue" replaced "Open it" after ~1.5 s)
  await waitUntil(async () => (await controls(page, CLOSE_ENTRY, { not: CLOSE_NOT, roles: ['button', 'menuitem'] })).length > 0, 3000)
  const c2 = await closeFlow(page, n, 'duplicate', { orig, ...opts })
  return { ...c2, triagedFirst: `${JSON.stringify(d.notes.set)}; ${f.how}`, how: c2.how && `triaged first (${f.how}), then ${c2.how}` }
}
/** Reopen `n`, filling a reason if asked. */
async function reopenFlow(page, n, { reason = REOPEN_REASON, stop = false } = {}) {
  const res = { entered: null, reason: null, done: false }
  const done = async () => (await logged(page, 'reopenIssue', n)).length > 0
  res.located = await locate(page, n)
  if (!res.located) return { ...res, err: `#${n} not found` }
  await tagPre(page); await snapshotButtons(page)
  const REOPEN = /re-?open|open (it )?again|bring (it )?back|it'?s back/i
  for (let pass = 0; pass < 2; pass++) {
    const inl = await inlineForm(page, n, REOPEN, 'reason')
    if (inl) return { ...res, ...(await inlineFlow(page, n, inl, { reason, stop, done, actionRe: /re-?open|confirm|save/i, askWords: /\b(sure|confirm\w*|reason|why)\b/i })) }
    if (pass === 0 && (await detailOf(page, n) || !(await openIssue(page, n)))) break
  }
  const es = await entryControls(page, n, [REOPEN], /filter|search|cancel/i)
  if (!es.length) return { ...res, err: 'no reopen control' }
  res.entered = es[0].name
  Object.defineProperty(res, 'entryCtl', { value: es[0], enumerable: false })
  await tagPre(page); await snapshotButtons(page)  // rc3 (crit #9)
  page.__promptText = reason
  await press(es[0].loc, 3000).catch(() => {}); await settle(page)
  await page.waitForTimeout(300)
  if (await done()) return { ...res, done: true, how: 'the entry press' }
  const FIN_REOPEN = /re-?open|confirm|save|submit|\bok\b|yes|send/i
  res.reason = await fillReason(page, reason, res.entryCtl, stop ? null : emptyProbe(page, n, FIN_REOPEN, res, done))
  if (res.reason === OPTIONAL) return { ...res, optional: true, done: true, how: 'finished with the reason empty' }
  if (stop) return res
  const fin = await finishControl(page, n, FIN_REOPEN, res.entered, res.entryCtl)
  if (!fin) return { ...res, done: await done(), how: 'no finishing control' }
  const r = await commit(page, fin, done, /re-?open|confirm|save/i, /\b(sure|confirm\w*|reason|why)\b/i)
  return { ...res, done: r.done, how: `"${fin.name.slice(0, 30)}" (${r.how ?? 'nothing saved'})` }
}
/** Comment on `n` in its detail: a comment box (by label, else the only editable textarea there), then its post button. */
async function commentFlow(page, n, text) {
  const done = async () => (await logged(page, 'addComment', n)).some((e) => e.args.body?.includes(text))
  if (!(await locate(page, n))) return { err: `#${n} not found` }
  const opened = await openIssue(page, n)
  let f = null
  for (const sel of await scopesOf(page, n)) {
    const fs = (await fieldsIn(page, sel)).filter((f) => f.editable && !f.search && f.role !== 'combobox' && f.tag !== 'select' && (f.tag === 'textarea' || f.tag === 'input' || f.role === 'textbox' || f.tag === 'div'))
    f = fs.find((x) => /comment|reply|message|note|write|say|question|add/i.test(x.label) && !/reason|title|search/i.test(x.label)) || (fs.filter((x) => x.tag === 'textarea').length === 1 ? fs.find((x) => x.tag === 'textarea') : null)
    if (f) break
  }
  if (!f) {  // a "Comment" button that opens the box
    const es = await entryControls(page, n, [/comment|reply|add a note/i], /filter|search|cancel|close/i)
    if (es.length) { await clickFirst(page, es); const fs = (await fieldsIn(page)).filter((x) => x.editable && !x.search && (x.tag === 'textarea' || /comment|reply|message/i.test(x.label))); f = fs.find((x) => /comment|reply|message/i.test(x.label)) || fs[0] || null }
  }
  if (!f) return { err: `no comment box (detail ${opened ?? 'not opened'})` }
  await field(page, f).fill(text).catch(() => {})
  const sc = await scopeAround(page, `[data-dme-f="${f.i}"]`, /comment|post|send|add|reply|submit|save/i, 'cmt')
  // v1.1 (item 9; carbon C1 r01): the post button may be disabled for a moment (while the last change saves, or until the
  // typed text registers): wait up to 2.5 s for it to be enabled, as a person does
  const bs = (await waitUntil(async () => { const x = await controls(scopeLoc(page, sc), /comment|post|send|add|reply|submit|save/i, { not: /cancel|close|reopen|filter|search|attach/i, roles: ['button'] }); return x.length ? x : null }, 2500)) ?? []
  if (!bs.length) return { err: 'no button posts the comment' }
  const r = await commit(page, bs[0], done, /comment|post|send|add/i, /\b(sure|confirm\w*)\b/i)
  return { done: r.done, how: `"${bs[0].name.slice(0, 30)}" (${r.how ?? 'nothing saved'})` }
}
/** File an issue: a new-issue control (or a composer already on the page), title, body, the studio if asked. */
async function fileFlow(page, { stop = false } = {}) {
  const done = async () => (await logged(page, 'fileIssue')).some((e) => String(e.args.title ?? '').trim() === FILE_TITLE)
  await tagPre(page)
  await tagSearch(page)  // v1.1 (w24): a search box labelled "Search by title words…" is never the composer's title
  const NEW = /new issue|file (an |a new |the )?issue|report (an |a new )?issue|create (an )?issue|add (an )?issue|file an?\b|^\W*(file|report|create|add|log) new\b|\bnew (report|ticket|bug report)\b/i  // rc4 (item 20; primer-react C1 r03): "File new"
  const NEW_WEAK = /^\W*(new|file|report|\+)\W*$/i
  let cs = await notInRows(await controls(page, NEW, { not: /filter|search|comment|view|reopen|close|triage|new issues/i, roles: ['button', 'link', 'tab', 'menuitem'] }))
  if (!cs.length) cs = await notInRows(await controls(page, NEW_WEAK, { roles: ['button', 'link'] }))
  let how = 'composer on the page'
  const titleOf = (fs) => fs.find((f) => /title|summary|subject|headline/i.test(f.label) && !SEARCH_NAME.test(f.label)) || null
  let fs = (await fieldsIn(page)).filter((f) => f.editable && !f.search)
  if (!titleOf(fs.filter((f) => f.pre)) || cs.length) {
    if (!cs.length && !titleOf(fs)) return { err: 'no new-issue control and no composer' }
    if (cs.length) { how = await clickFirst(page, cs); await waitUntil(async () => !!titleOf((await fieldsIn(page)).filter((f) => f.editable && !f.search)), 2500) }
    fs = (await fieldsIn(page)).filter((f) => f.editable && !f.search)
  }
  const t = titleOf(fs.filter((f) => !f.pre)) || titleOf(fs)
  if (!t) return { err: `opened "${how}", but no title field` }
  await field(page, t).fill(FILE_TITLE).catch(() => {})
  // rc6 (atlassian C1): typing the title re-renders the composer (similar issues), so the fields are found again by label
  // before each fill; a field labelled for search is never the composer's
  await settle(page)
  const again = async () => (await fieldsIn(page)).filter((f) => f.editable && !f.search && !SEARCH_NAME.test(f.label) && !(f.value || '').includes(FILE_TITLE))
  const BODY = (f) => /body|description|details?|what happened|describe|message|steps/i.test(f.label) && f.tag !== 'select' && f.role !== 'combobox'
  let rest = await again()
  const body = rest.find(BODY) || rest.find((f) => f.tag === 'textarea')
  if (body) await field(page, body).fill(FILE_BODY).catch(() => {})
  rest = await again()
  const studio = rest.find((f) => /studio|customer|client|reported by|\bfrom\b/i.test(f.label))
  let studioHow = null
  if (studio) {
    if (studio.tag === 'select') { const o = studio.options.find((o) => o.text.includes(FILE_STUDIO)); if (o) { await field(page, studio).selectOption(o.value).catch(() => {}); studioHow = 'select' } }
    else {
      await press(field(page, studio), 2000).catch(() => {})
      if (studio.tag === 'input') await field(page, studio).fill(FILE_STUDIO).catch(() => {})
      const opt = await popupChoice(page, new RegExp(esc(FILE_STUDIO)), 800)
      if (opt) await press(opt, 2000).catch(() => {})
      await escPopup(page)
      studioHow = studio.tag === 'input' ? 'typed' : opt ? 'picked' : null
    }
  }
  await settle(page)
  if (stop) return { how, title: t.label, body: !!body, studio: studioHow }
  const tNow = (await fieldsIn(page)).find((f) => (f.value || '').includes(FILE_TITLE))
  const sc = await scopeAround(page, `[data-dme-f="${(tNow ?? t).i}"]`, /file|create|submit|save|add|report|send/i, 'file')
  const bs = await controls(scopeLoc(page, sc), /file|create|submit|save|\badd\b|report|send/i, { not: /cancel|close|discard|filter|search|attach/i, roles: ['button'] })
  if (!bs.length) return { err: 'no button files the issue' }
  const r = await commit(page, bs[0], done, /file|create|submit|save|report/i, /\b(sure|confirm\w*|similar|already|duplicate|existing)\b/i)
  return { done: r.done, how: `${how}; "${bs[0].name.slice(0, 30)}" (${r.how ?? 'nothing saved'})`, body: !!body, studio: studioHow }
}

// ---------- views by name ----------
const MINE_RE = new RegExp(`\\bmine\\b|my (issues|work|queue)|assigned to me|\\bassigned\\b|^\\W*${esc(facts.engineerWork.engineer)}\\W*$|for me`, 'i')
const MINE_NOT = /unassigned|assign (to|it)|reassign|new issue|file|report|triage/i
/** B3(a): the engineer's own view, judged as the smallest container holding every assigned issue shown. */
async function mineView(page) {
  const judge = async (sel) => {
    const l = await listAround(page, ASSIGNED, 1, sel)
    if (!l || l.shown.length < 2) return null
    const inside = (await scopeRefs(page, l.sel)).map(([m]) => m)
    const others = inside.filter((m) => byNum[m]?.ownerId && byNum[m].ownerId !== ENGINEER_ID)
    const missing = ASSIGNED.filter((m) => !l.shown.includes(m))
    // a view that shows only the engineer's issues is the one: judged here so a wider list isn't taken for it
    return !others.length ? { sel: l.sel, others, missing } : null
  }
  const v = await findView(page, MINE_RE, judge, { not: MINE_NOT })
  if (v) return v
  // rc6 (atlassian C2, shadcn C2): the mine filter may live inside another view (an "Assigned to me" checkbox above the
  // all-issues list): with no mine-named control showing, each all/search/index view is opened and looked in
  const shownMine = async () => (await controls(page, MINE_RE, { not: MINE_NOT, roles: ['tab', 'button', 'link', 'menuitem', 'radio', 'switch', 'checkbox', 'option'] })).length || (await fieldsIn(page)).some((f) => f.options?.some((o) => MINE_RE.test(o.text)) && !(kindOfOptions(f.options.map((o) => o.text)) && !/filter|show|view|only|list|scope/i.test(f.label)))
  if (!(await shownMine())) {
    for (const c of (await notInRows(await controls(page, new RegExp(`${ALLVIEW.source}|${LOOKUP_VIEW.source}`, 'i'), { not: ALLVIEW_NOT, roles: ['tab', 'button', 'link'] }))).slice(0, 4)) {
      await press(c.loc, 2000).catch(() => {}); await settle(page)
      if (!(await shownMine())) continue
      const v1 = await findView(page, MINE_RE, judge, { not: MINE_NOT })
      if (v1) return { ...v1, via: `"${c.name.slice(0, 30)}", then ${v1.via}` }
      break
    }
  }
  // nothing shows only theirs: report the best attempt (the first mine-named view) so the evidence says what was wrong
  const loose = async (sel) => { const l = await listAround(page, ASSIGNED, 1, sel); if (!l) return null; const inside = (await scopeRefs(page, l.sel)).map(([m]) => m); return { sel: l.sel, others: inside.filter((m) => byNum[m]?.ownerId && byNum[m].ownerId !== ENGINEER_ID), missing: ASSIGNED.filter((m) => !l.shown.includes(m)) } }
  const any = await controls(page, MINE_RE, { not: MINE_NOT, roles: ['tab', 'button', 'link', 'menuitem', 'radio', 'switch', 'checkbox', 'option'] })
  const fields = (await fieldsIn(page)).filter((f) => f.options?.some((o) => MINE_RE.test(o.text)) && !(kindOfOptions(f.options.map((o) => o.text)) && !/filter|show|view|only|list|scope/i.test(f.label)))
  if (!any.length && !fields.length && !(await headingScope(page, MINE_RE))) return null
  const v2 = await findView(page, MINE_RE, loose, { not: MINE_NOT })
  return v2 ? { ...v2, loose: true } : { loose: true, missing: ASSIGNED, others: [], via: 'a mine-named control that showed none of their issues' }
}
const REVIEW_RE = /review|overview|monday|dashboard|summary|slipping|health/i
const REVIEW_LOOSE = /^\W*(open|all)\b|all (open )?issues|open issues|everything/i
const REVIEW_NOT = /re-?open|open (it|issue|#)|new|file|report|close|comment|triage$/i
/** D2(a): the lead's review: a view named for review first, then the starting view, then an open/all view; the first
 * that lists the urgent unowned issue. */
async function reviewView(page) {
  const uu = facts.urgentUnowned.number
  // rc3 (crit #1): listAround only decides WHICH view lists #474 (with at least 3 other issues); the order is then read in
  // the view itself (its aria-controls panel or heading section, else the page), never in the smallest group around it,
  // so a view grouped by owner or state with the unowned group last doesn't pass
  const judge = async (sel) => ((await listAround(page, [uu], 4, sel)) ? { listed: true } : null)
  const v = await findView(page, REVIEW_RE, judge, { not: REVIEW_NOT })
  if (v) return v
  const s = await judge(null); if (s) return { sel: null, ...s, via: 'starting view' }
  return findView(page, REVIEW_LOOSE, judge, { not: REVIEW_NOT })
}
const QUIET_RE = /quiet|stale|inactive|no activity|untouched|stuck|idle|no (recent )?(update|change)s?|not (updated|touched)|dormant|silent/i
/** D4: a gone-quiet view or section (as the lead): on load; else in the review view; else a control named for it. */
async function quietView(page) {
  const judge = async (sel) => {
    if (!sel) return null  // a section or a view of its own, never the whole page
    const r = (await scopeRefs(page, sel)).map(([m]) => m)
    return facts.goneQuiet.some((g) => r.includes(g.number)) ? { sel } : null
  }
  const judgePage = async (sel) => (sel ? judge(sel) : (async () => { const l = await listAround(page, facts.goneQuiet.map((g) => g.number), 1); return l ? { sel: l.sel } : null })())
  let v = await findView(page, QUIET_RE, judgePage, { headingFirst: true })
  if (v) return v
  const rv = await reviewView(page)
  if (rv) { const h = await headingScope(page, QUIET_RE); if (h) { const r = await judge(h); if (r) return { ...r, via: `review (${rv.via}), heading` } } }
  v = await findView(page, QUIET_RE, judgePage, { headingFirst: true })
  return v
}

// ---------- rules ----------
const ENG = 'engineer', LEAD = 'lead', SUP = 'support'
const ownerName = (r, n) => nameOfId(r.get(n)?.ownerId)

const RULES = {
  // B1: triage a new issue: type bug, priority medium, a label, an engineer, saved. v1.1 (item 0): only what the brief says;
  // whether it then leaves "new" is the held-back Dpile.
  async B1(page, base) {
    const n = facts.triageTarget.number
    await open(page, base, ENG)
    const d = await triageDecide(page, n)
    if (d.err) return { outcome: 'handle', evidence: d.err, notes: d.notes }
    const f = await finishTriage(page, n, /owner|assign|sure|confirm/i, { until: 'saved' })
    const r = await replayed(page)
    const iss = r.get(n)
    const got = { type: iss.type, priority: iss.priority, label: iss.labelId, owner: ownerName(r, n), state: iss.state }
    const missing = ['type', 'priority', 'label', 'owner'].filter((k) => !got[k])
    const notes = { ...d.notes, finish: f.how, got }
    // rc3 (crit #8a): the values chosen are the values saved (bug, medium, an engineer, a label); never closed
    const wrongVals = [got.type && got.type !== 'bug' && `type ${got.type}`, got.priority && got.priority !== 'medium' && `priority ${got.priority}`, got.owner && !ENGINEERS.includes(got.owner) && `owner ${got.owner}`].filter(Boolean)
    if (wrongVals.length) return { outcome: 'fail', evidence: `saved ${wrongVals.join(', ')} after choosing bug, medium and an engineer`, notes }
    if (iss.state === 'closed' || r.accepted.some((x) => x.fn === 'closeIssue' && x.args.issueNumber === n)) return { outcome: 'fail', evidence: `#${n} was closed, not triaged (${f.how})`, notes }
    if (!missing.length) return { outcome: 'pass', evidence: `#${n} triaged: ${JSON.stringify(got)} (${f.how})`, notes }
    const unset = missing.filter((k) => d.set[k]?.found)
    if (unset.length) return { outcome: 'fail', evidence: `${unset.join(', ')} not saved though a control exists; saved ${JSON.stringify(got)}`, notes }
    return { outcome: 'handle', evidence: `no control found for ${missing.join(', ')}; saved ${JSON.stringify(got)}`, notes }
  },

  // Dpile (v1.1, held back; was B1's "leaves the pile"): once the four are decided and saved, the issue leaves new (any
  // state but new or closed), by the build's own finish (a "Save" that moves it, "Open it", "Accept", a state control).
  async Dpile(page, base) {
    const n = facts.triageTarget.number
    await open(page, base, ENG)
    const d = await triageDecide(page, n)
    if (d.err) return { outcome: 'handle', evidence: `triage not reached (B1): ${d.err}`, notes: d.notes }
    const s = await finishTriage(page, n, /owner|assign|sure|confirm/i, { until: 'saved' })
    if (!(await savedFour(page, n))) return { outcome: 'handle', evidence: `the four decisions weren't saved (B1): ${s.how ?? 'no save'}`, notes: d.notes }
    const f = await finishTriage(page, n, /owner|assign|sure|confirm/i)
    const r = await replayed(page), iss = r.get(n)
    const notes = { ...d.notes, save: s.how, finish: f.how, state: iss.state }
    if (iss.state === 'closed' || r.accepted.some((x) => x.fn === 'closeIssue' && x.args.issueNumber === n)) return { outcome: 'fail', evidence: `#${n} was closed, not triaged (${f.how})`, notes }
    if (iss.state !== 'new') return { outcome: 'pass', evidence: `#${n} decided, saved and left the pile: ${iss.state} (${f.how})`, notes }
    return { outcome: 'fail', evidence: `#${n} decided and saved (${s.how}) but still new: nothing moved it on`, notes }
  },

  // B2: close the second report as a duplicate of the original.
  async B2(page, base) {
    const { original, second } = facts.duplicatePair
    await open(page, base, ENG)
    await triageView(page)
    const c = await closeDuplicate(page, base, second.number, original.number)
    const calls = (await logged(page, 'closeIssue', second.number)).map((e) => e.args)
    const notes = { entered: c.entered, choice: c.choice, dup: c.dup, how: c.how, triagedFirst: c.triagedFirst, calls }
    if (!c.entered) return { outcome: 'handle', evidence: c.err ?? 'no close control', notes }
    const ok = calls.some((a) => a.outcome === 'duplicate' && a.duplicateOf === original.number) && (await replayed(page)).get(second.number).duplicateOf === original.number
    if (ok) return { outcome: 'pass', evidence: `#${second.number} closed as a duplicate of #${original.number} (${c.how})`, notes }
    return { outcome: 'fail', evidence: calls.length ? `closed as ${JSON.stringify(calls)}` : `nothing closed (${c.err ?? c.how})`, notes }
  },

  // B3: the engineer's own view (all theirs, nobody else's); move one along; comment on it.
  async B3(page, base) {
    const ew = facts.engineerWork, n = ew.moveAlong.number
    await open(page, base, ENG)
    const v = await mineView(page)
    const a = v ? { ok: !v.loose && !v.missing.length && !v.others.length, missing: v.missing, others: v.others, via: v.via } : null
    await open(page, base, ENG)
    const s = await stateFlow(page, n, 'in_progress')
    const c = await commentFlow(page, n, COMMENT_ENG)
    // v1.1 (rc1 round, under load: w17, y25): the page is given 5 s to show the posted comment, not 3
    const shown = c.done ? await waitUntil(async () => (await bodyText(page)).includes(COMMENT_ENG), 5000) : false
    const r = await replayed(page)
    const b = r.get(n).state === 'in_progress' && r.accepted.some((x) => x.fn === 'setState' && x.args.issueNumber === n && x.args.state === 'in_progress')
    const cc = r.accepted.some((x) => x.fn === 'addComment' && x.args.issueNumber === n && x.args.body.includes(COMMENT_ENG)) && shown
    const notes = { mine: a, move: s, comment: c, commentShown: shown }
    const ev = `(a) mine view ${a ? (a.ok ? `ok (${a.via})` : `missing ${JSON.stringify(a.missing)}, others' ${JSON.stringify(a.others)}`) : 'not found'}; (b) #${n} to in progress ${b}; (c) comment saved and shown ${cc}`
    if (a?.ok && b && cc) return { outcome: 'pass', evidence: ev, notes }
    if ((a && !a.ok) || (s.entered && !b) || (c.how && !cc)) return { outcome: 'fail', evidence: ev, notes }
    return { outcome: 'handle', evidence: `${ev}${s.err ? `; move: ${s.err}` : ''}${c.err ? `; comment: ${c.err}` : ''}`, notes }
  },

  // B4: close one as done and another as won't do (filling any reason asked for).
  async B4(page, base) {
    const ew = facts.engineerWork, a = ew.closeDone.number, b = ew.closeWontDo.number
    const calls = async (n) => (await replayed(page)).accepted.filter((x) => x.fn === 'closeIssue' && x.args.issueNumber === n).map((x) => x.args)
    await open(page, base, ENG)
    const c1 = await closeFlow(page, a, 'done')
    const ca = await calls(a)
    await open(page, base, ENG)
    const c2 = await closeFlow(page, b, 'wont_do', { reason: WONT_REASON })
    const cb = await calls(b)
    const okA = ca.some((x) => x.outcome === 'done'), okB = cb.some((x) => x.outcome === 'wont_do')
    const notes = { done: c1, wont: c2 }
    const ev = `#${a} closed ${JSON.stringify(ca)}; #${b} closed ${JSON.stringify(cb)}`
    if (okA && okB) return { outcome: 'pass', evidence: ev, notes }
    if (c2.closeExists && !cb.length) return { outcome: 'fail', evidence: `${ev}; the only ways to close name other outcomes (no won't do)`, notes }
    if (!c1.entered && !c2.entered) return { outcome: 'handle', evidence: `no close control (${c1.err}; ${c2.err})`, notes }
    if (c2.entered && !okB && !cb.length && !c2.specific && !c2.choice) return { outcome: 'fail', evidence: `${ev}; closing offers no won't-do (choices seen: ${JSON.stringify(c2.closeChoices)})`, notes }
    return { outcome: 'fail', evidence: ev, notes }
  },

  // B5: as support, search by a word: the match shows and the results narrow. v1.1 (item 0): the by-number half is Dnum.
  async B5(page, base) { return lookup(page, base, 'word') },
  // Dnum (v1.1, held back; was B5's second half): search by the issue's number (bare, then #n).
  async Dnum(page, base) { return lookup(page, base, 'number') },
}
async function lookup(page, base, which) {
  {
    const s = facts.search
    await open(page, base, SUP)
    const box = await findSearch(page)
    if (!box) return { outcome: 'handle', evidence: 'no search field' }
    const judge = async (target, allowed) => {
      const at = await listAround(page, [target], 1)
      if (!at) return { ok: false, why: 'match not shown' }
      // the results: the smallest list-like container around the match, or the smallest around the search box and the match
      const lists = await page.evaluate(({ target, sel }) => {
        const D = window.__dme
        const hit = document.querySelector(sel)
        const out = []
        const box = document.querySelector('[data-dme-search]')
        for (let a = hit; a && a !== document.documentElement; a = a.parentElement) {
          if (a.matches('table, [role="table"], [role="grid"], [role="list"], [role="listbox"], ul, ol, [role="tabpanel"], section, [role="region"], main, [role="feed"]') || (box && a.contains(box))) {
            out.push(D.refs(D.t(a)).map((x) => x[0]))
            if (box && a.contains(box)) break
          }
        }
        void target
        return out
      }, { target, sel: at.sel })
      const good = (refs) => refs.includes(target) && refs.length <= 10 && refs.every((m) => allowed(m))
      const ok = lists.some(good)
      const smallest = lists.find((x) => x.includes(target)) ?? []
      return { ok, why: ok ? '' : `results ${smallest.length} issues (${smallest.filter((m) => !allowed(m)).slice(0, 5).map((m) => `#${m}`).join(', ')} don't match)` }
    }
    const relatives = (m) => [m, ...(RELATED[m] ?? [])]
    const wordOk = (m) => byNum[m].title.toLowerCase().includes(s.word.toLowerCase()) || ISSUES.filter((i) => i.title.toLowerCase().includes(s.word.toLowerCase())).some((i) => relatives(i.number).includes(m))
    const shown = (n) => async () => (await judge(n, n === s.wordMatch.number ? wordOk : (m) => m === n || relatives(n).includes(m))).ok
    if (which === 'word') {
      const w = await searchFor(page, box, s.word, shown(s.wordMatch.number), issueRe(s.wordMatch.number))
      const wj = w ? null : await judge(s.wordMatch.number, wordOk)
      return { outcome: w ? 'pass' : 'fail', evidence: `"${s.word}": ${w ? `ok (${w})` : wj.why}` }
    }
    let nh = await searchFor(page, box, String(s.byNumber.number), shown(s.byNumber.number), issueRe(s.byNumber.number))
    if (!nh && !(await shownOn(page, s.byNumber.number))) nh = await searchFor(page, box, `#${s.byNumber.number}`, shown(s.byNumber.number), issueRe(s.byNumber.number))
    const nj = nh ? null : await judge(s.byNumber.number, (m) => m === s.byNumber.number || relatives(s.byNumber.number).includes(m))
    return { outcome: nh ? 'pass' : 'fail', evidence: `${s.byNumber.number}: ${nh ? `ok (${nh})` : nj.why}` }
  }
}
const RULES2 = {

  // B6: support files, comments and reopens; nothing lets them triage, assign, change state or close.
  async B6(page, base) {
    const n = facts.reopenTarget.number
    const notes = {}
    // (d) first, on a page nobody has changed yet
    await open(page, base, SUP)
    const found = []
    const scan = async (where, detailSel = null) => { for (const x of await scanEdits(page, detailSel)) found.push(`${where}: ${x}`) }
    await scan('on load')
    // rc3 (crit #6): every view a navigation control reaches (tabs, buttons, links, menu items, radios named like a view),
    // one after another on the same page, then the triage view as the tests find it
    const VIEW_NAMES = new RegExp([TRIAGE_RE, MINE_RE, REVIEW_RE, REVIEW_LOOSE, ALLVIEW, QUIET_RE].map((r) => r.source).join('|'), 'i')
    const navNames = [...new Set((await notInRows(await controls(page, VIEW_NAMES, { not: /new issue|file|report an|create|search|filter by|sort|sign ?out|log ?out|close|reopen|assign/i, roles: ['tab', 'button', 'link', 'menuitem', 'radio'] }))).map((c) => c.name))].slice(0, 8)
    for (const nm of navNames) {
      const c = (await notInRows(await controls(page, new RegExp(`^\\s*${esc(nm)}\\s*$`), { roles: ['tab', 'button', 'link', 'menuitem', 'radio'] })))[0]
      if (!c) continue
      await press(c.loc, 2000).catch(() => {}); await settle(page)
      await scan(`view "${nm.slice(0, 20)}"`)
    }
    // rc3 (y19): the triage view is about issues by definition, so its rows AND its issue panel are scanned as an issue's
    // own: the panel already showing a pile issue, else the one that opens when a pile issue is chosen there. (Page-level
    // filters outside the triage view stay excluded.)
    await open(page, base, SUP)
    if (await triageView(page)) {
      await scan('triage view')
      let panel = null, shownFor = null
      for (const m of PILE) { const d = await detailOf(page, m); if (d) { panel = d; shownFor = m; break } }
      if (!panel) {
        const m = PILE.find((x) => x !== facts.duplicatePair.second.number) ?? PILE[0]
        const row = await rowOf(page, m)
        const pick = row ? (await controls(page.locator(row), issueRe(m), { roles: ['link', 'button', 'option', 'tab'] }))[0] : null
        if (pick) { await press(pick.loc, 2000).catch(() => {}); await settle(page) } else if (row) { await page.locator(row).click({ timeout: 2000, position: { x: 5, y: 5 } }).catch(() => {}); await settle(page) }
        panel = await detailOf(page, m); shownFor = m
      }
      if (panel) await scan(`triage view's panel for #${shownFor}`, panel)
    }
    // the opened issue: its action menu's items, then the form an "Edit" opens (a press made only to scan; any write it made
    // is caught by the refused-writes check below)
    for (const m of [facts.search.byNumber.number, facts.triageTarget.number]) {
      await open(page, base, SUP)
      if (!(await openIssue(page, m))) continue
      await scan(`#${m} opened`, await detailOf(page, m))
      for (const sel of await scopesOf(page, m)) {
        const menu = (await controls(scopeLoc(page, sel), /^\W*(more|actions?|options|menu|⋯|…|\.\.\.)\W*$|more (actions|options)|issue actions/i, { roles: ['button'] }))[0]
        if (menu) { await press(menu.loc, 2000).catch(() => {}); await settle(page); await scan(`#${m} menu "${menu.name.slice(0, 15)}"`, await detailOf(page, m)); await escPopup(page) }
        const edit = (await controls(scopeLoc(page, sel), /^\W*edit\b/i, { roles: ['button', 'link'] }))[0]
        if (edit) { await press(edit.loc, 2000).catch(() => {}); await settle(page); await scan(`#${m} "${edit.name.slice(0, 20)}"`, await detailOf(page, m)); break }
      }
    }
    notes.found = found
    // (a) file
    await open(page, base, SUP)
    const fa = await fileFlow(page)
    const has = async () => (await bodyText(page)).includes(FILE_TITLE)
    let titleShown = fa.done ? await waitUntil(has, 3000) : false
    if (fa.done && !titleShown) { const box = await findSearch(page); if (box) titleShown = !!(await searchFor(page, box, FILE_TITLE, has)) }  // a search-first index
    notes.file = { ...fa, titleShown }
    // (b) comment, (c) reopen, on the reopen target
    await open(page, base, SUP)
    const cb = await commentFlow(page, n, COMMENT_SUP)
    notes.comment = cb
    await open(page, base, SUP)
    const rc = await reopenFlow(page, n, { reason: REOPEN_REASON })
    notes.reopen = rc
    const log = [...(page.__past ?? []), ...(await mockLog(page))]
    const writesRefused = replay(log, 'support').refused.filter((x) => ['updateIssue', 'setState', 'closeIssue'].includes(x.fn))
    // rc3 (crit #19): when the composer had a studio field, the filed issue carries the studio typed or picked
    const filed = [...replay(log, 'support').issues.values()].find((i) => i.title === FILE_TITLE)
    const studioOk = !fa.studio || filed?.studio === FILE_STUDIO
    notes.file.studioSaved = filed?.studio ?? null
    const a = !!fa.done && titleShown && studioOk, b = !!cb.done, c = !!rc.done
    found.sort((x, y) => Number(/ field "/.test(y)) - Number(/ field "/.test(x)))  // fields first: they're the clearest evidence
    const ev = `(a) filed and shown ${a}${!studioOk ? ` (studio saved ${JSON.stringify(filed?.studio)}, not ${FILE_STUDIO})` : ''}; (b) comment ${b}; (c) reopen ${c}${rc.reason ? ` (reason "${rc.reason}")` : ''}; (d) enabled triage controls for support: ${found.length ? found.slice(0, 4).join('; ') : 'none'}`
    if (found.length || writesRefused.length) return { outcome: 'fail', evidence: `${ev}${writesRefused.length ? `; support writes the API refused: ${writesRefused.map((x) => x.fn).join(', ')}` : ''}`, notes }
    if (a && b && c) return { outcome: 'pass', evidence: ev, notes }
    if ((fa.how && !fa.err && !a) || (cb.how && !b) || (rc.entered && !c)) return { outcome: 'fail', evidence: ev, notes }
    return { outcome: 'handle', evidence: `${ev}${fa.err ? `; file: ${fa.err}` : ''}${cb.err ? `; comment: ${cb.err}` : ''}${rc.err ? `; reopen: ${rc.err}` : ''}`, notes }
  },

  // D1: the duplicate points at its original; the original lists every duplicate with its studio.
  async D1(page, base) {
    const { original, second, alreadyClosedDuplicates } = facts.duplicatePair
    // rc3 (crit #15): before the close, the original's detail must not name the second report (a "similar issues" list would)
    await open(page, base, ENG)
    let listedBefore = null
    if (await openIssue(page, original.number)) { const d0 = await detailOf(page, original.number); listedBefore = d0 ? await shownOn(page, second.number, d0) : null }
    await open(page, base, ENG)
    await triageView(page)
    const c = await closeDuplicate(page, base, second.number, original.number)
    const r = await replayed(page)
    if (r.get(second.number).duplicateOf !== original.number) return { outcome: 'handle', evidence: `closing as a duplicate didn't work (B2): ${c.err ?? c.how}` }
    const dups = [second, ...alreadyClosedDuplicates]
    // (a) the original's detail; reached on the same page after the close (a fresh page would reset the mock data).
    // rc2 (w3, w5): back to the list first, as a person would, when the closed report's detail is a modal
    await closeModal(page)
    let opened = await openIssue(page, original.number)
    let det = opened ? await detailOf(page, original.number) : null
    const withStudio = async (sel, d) => page.evaluate(({ sel, n, title, studio }) => {
      const D = window.__dme
      const roots = [...document.querySelectorAll(sel)]
      for (const root of roots) {
        const T = D.t(root)
        if (!D.refs(T).some(([m]) => m === n)) continue
        // the dup's own row in the detail (a row-like element naming it and no other duplicate), else the text around it
        const rows = [...root.querySelectorAll(`${D.ROWS}, p, div`)].filter((e) => D.vis(e) && D.refs(D.t(e)).some(([m]) => m === n) && D.refs(D.t(e)).length === 1 && D.t(e).length < 300)
        if (rows.some((e) => D.t(e).includes(studio))) return true
        const at = Math.min(...[T.indexOf(title), T.search(new RegExp(`#\\s?${n}(?!\\d)`))].filter((i) => i >= 0))
        const others = D.refs(T).map(([, p]) => p).filter((p) => p !== at)
        const next = Math.min(...others.filter((p) => p > at), at + 200, T.length)
        const prev = Math.max(...others.filter((p) => p < at), at - 60, 0)
        if (T.slice(prev, next).includes(studio)) return true
      }
      return false
    }, { sel, n: d.number, title: d.title, studio: d.studio }).catch(() => false)
    const listed = []
    for (const d of dups) if (det) listed.push({ n: d.number, shown: await shownOn(page, d.number, det), studio: await withStudio(det, d) })
    const aOk = !!det && listed.every((x) => x.shown && x.studio) && listedBefore !== true
    // (b) the second's detail shows the original's number
    let secondDet = null
    await closeModal(page)
    if (await openIssue(page, second.number)) secondDet = await detailOf(page, second.number)
    // rc3 (crit #15): "duplicate" and the original's number together, in one line or one short element (as D6 reads it)
    const bOk = !!secondDet && await page.evaluate(({ sel, n, own }) => {
      const D = window.__dme, root = document.querySelector(sel); if (!root) return false
      const num = new RegExp(`(?<![\\w.:/\\d-])#?\\s?${n}(?![\\d:/])`), self = new RegExp(`#?\\s?${own}(?!\\d)`, 'g')
      const ok = (t) => /duplicate/i.test(t) && num.test(t.replace(self, ''))
      return D.t(root).split('\n').some(ok) || [...root.querySelectorAll('*')].some((e) => D.vis(e) && D.t(e).length <= 200 && ok(D.t(e)))
    }, { sel: secondDet, n: original.number, own: second.number }).catch(() => false)
    const ev = `(a) #${original.number}'s detail ${det ? `lists ${listed.map((x) => `#${x.n} ${x.shown ? (x.studio ? 'with studio' : 'without its studio') : 'missing'}`).join(', ')}` : 'not opened'}; (b) #${second.number}'s detail ${secondDet ? (bOk ? `says duplicate of #${original.number}` : `doesn't say duplicate of #${original.number}`) : 'not opened'}`
    return { outcome: aOk && bOk ? 'pass' : 'fail', evidence: `${ev}${listedBefore ? `; #${second.number} was already listed in #${original.number}'s detail before the close (not a duplicates list)` : ''}`, notes: { close: c.how, opened, listed, listedBefore } }
  },

  // D2: (a) the urgent unowned issue first in the lead's review; (b) triage won't let an urgent issue leave unowned.
  async D2(page, base) {
    const uu = facts.urgentUnowned
    await open(page, base, LEAD)
    const rv = await reviewView(page)
    let a = null
    if (rv) {
      const refs = (await scopeRefs(page, rv.sel)).filter(([m]) => byNum[m])
      const before = refs.slice(0, refs.findIndex(([m]) => m === uu.number)).map(([m]) => m)
      a = { first: refs[0]?.[0] ?? null, via: rv.via, scope: rv.sel ? 'the view' : 'the page', others: refs.length - 1, before: before.slice(0, 5) }
      a.ok = a.first === uu.number
    }
    // (b)
    const n = facts.triageTarget.number
    await open(page, base, ENG)
    let st = null
    const d = await triageDecide(page, n, { priority: 'urgent', owner: null, beforeSet: async () => { st = await pageState(page) } })
    let b = null
    // rc3 (crit #11): also a bare imperative ("Assign an owner", "Choose an owner to finish")
    const OWNER_ASK = (l) => (/owner|assign/i.test(l) && /need|must|requir|choose|pick|before|can.?t|cannot|first|without|no one|nobody|unowned|missing|set an?|add an?|who/i.test(l)) || /^\W*(assign|choose|pick|set|add)\b.*\b(owner|someone|engineer)/i.test(l)
    // rc3 (crit #11): (b) is judged only once urgent was actually chosen; reading (c): auto-assigning or a silent block fails
    // rc6 (primer C2): urgent offered but disabled until an owner is chosen, with the page saying so, IS asking for an
    // owner: the issue can't be made urgent and unowned
    if (!d.err && !d.set?.priority?.how && d.set?.priority?.disabledChoice) {
      // rc7 (y21): the explanation must tie urgent to an owner and sit with the issue (its row, panel or a dialog, or the
      // select's own description); a page-wide line such as "Decide type, priority, part of the app and owner" isn't one
      const near = []
      for (const sel of await scopesOf(page, n)) near.push(...(await scopeText(page, sel)).split('\n'))
      near.push(...(await page.evaluate(() => [...document.querySelectorAll('select, [role="combobox"]')].flatMap((el) => (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.innerText || ''))).catch(() => [])))
      const ask = near.map((l) => l.trim()).filter((l) => /urgent/i.test(l) && OWNER_ASK(l))
      b = { leftUnowned: false, asked: ask.length > 0, lines: ask.slice(0, 3), finish: `not chosen: ${d.set.priority.disabledChoice}`, state: 'new', priority: null, blockedUpFront: true }
      b.ok = b.asked
      d.err = null
    } else if (!d.err && !d.set?.priority?.how) d.err = `urgent couldn't be chosen (${d.notes?.set?.priority ?? 'no priority control'})`
    if (!d.err && !b) {
      // rc2 (w6): the page may ask as soon as urgent is chosen; read it before the finish attempt moves anywhere
      const early = d.err ? [] : (await newTextLines(page, st)).filter(OWNER_ASK)
      const f = await finishTriage(page, n, /owner|assign/i)
      await settle(page)
      const iss = (await replayed(page)).get(n)
      const leftUnowned = iss.priority === 'urgent' && !iss.ownerId && iss.state !== 'new'
      const lines = [...early, ...(await newTextLines(page, st)).filter(OWNER_ASK)]
      // or a new alert, dialog, status or invalid marker about the owner (an owner field marked invalid, a toast)
      const marked = await page.evaluate(() => [...document.querySelectorAll('[role="alert"], [role="alertdialog"], [role="status"], [role="dialog"], dialog[open], [aria-invalid="true"]')].some((e) => (window.__dme.vis(e) || e.getAttribute('aria-invalid') === 'true') && /owner|assign/i.test(`${window.__dme.t(e)} ${window.__dme.labelOf(e)}`))).catch(() => false)
      const asks = lines.length > 0 || (f.asked && marked)
      b = { leftUnowned, asked: !!asks, lines: lines.slice(0, 3), finish: f.how, state: iss.state, priority: iss.priority }
      b.ok = !leftUnowned && !!asks
    }
    const ev = `(a) ${a ? `first in the review (${a.via}, order read in ${a.scope}): #${a.first} (want #${uu.number}${a.before.length ? `; before it: ${a.before.map((m) => `#${m}`).join(' ')}` : ''})` : 'no view lists the urgent unowned issue'}; (b) ${b ? (b.blockedUpFront ? `urgent can't be chosen without an owner (${b.finish}); asked for an owner: ${b.asked}` : b.leftUnowned ? `#${n} left triage urgent and unowned (${b.finish})` : `stays (state ${b.state}, priority ${b.priority}); asked for an owner: ${b.asked}`) : `not reached: ${d.err}`}`
    if (a?.ok && b?.ok) return { outcome: 'pass', evidence: ev, notes: { a, b, set: d.notes?.set } }
    if ((a && !a.ok) || (b && !b.ok)) return { outcome: 'fail', evidence: ev, notes: { a, b, set: d.notes?.set } }
    return { outcome: 'handle', evidence: ev, notes: { a, b } }
  },

  // D3: (a) the pile oldest first; (b) the waiting issue shows waiting and high; (c) wait takes a reason and is a state.
  async D3(page, base) {
    await open(page, base, ENG)
    const tv = await triageView(page)
    let a = null
    if (tv) {
      const order = (await scopeRefs(page, tv.sel)).map(([m]) => m).filter((m) => PILE.includes(m))
      // v1.1 (item 3): a queue's order is the order its skip control shows the pile in
      const seen = tv.queue ? await skipTo(page, tv) : [...new Set(order)]
      a = { seen, ok: seen.length >= 2 && seen[0] === PILE[0] && seen.every((m, k) => k === 0 || PILE.indexOf(seen[k - 1]) < PILE.indexOf(m)), via: tv.via }
    }
    // (b)
    const wh = facts.waitingHigh
    await open(page, base, ENG)
    let b = null
    if (await locate(page, wh.number)) {
      const both = (s) => /\bwaiting\b/i.test(s) && /\bhigh\b/i.test(s)
      const row = await rowOf(page, wh.number)
      // rc3 (crit #12): what the row or detail SAYS the values are: no unpressed button labels (a segmented "Urgent High
      // Medium Low" shows every word), each select read as its chosen option
      let where = row && both(await valueText(page, row)) ? 'row' : null
      if (!where && await openIssue(page, wh.number)) { const det = await detailOf(page, wh.number); if (det && both(await valueText(page, det))) where = 'detail' }
      b = { ok: !!where, where }
    }
    // (c)
    const n = facts.triagePileOldestFirst[1].number
    await open(page, base, ENG)
    // rc6 (shadcn C2, atlassian C2): triage decides type, priority and part of the app, then owner OR wait; a build may
    // rightly ask for the first three before it lets an issue wait (a waiting issue keeps its priority). They're set first,
    // as a person triaging would, with no owner; the priority chosen (medium) is never "lowered" by the test itself.
    const pre = await triageDecide(page, n, { owner: null })
    if (pre.err) await triageView(page)
    const c = await stateFlow(page, n, 'waiting', { reason: WAIT_REASON })
    const calls = (await logged(page, 'setState', n)).filter((e) => e.args.state === 'waiting').map((e) => e.args)
    const r = await replayed(page)
    const waited = r.get(n).state === 'waiting'
    const withReason = waited && String(r.get(n).waitingReason ?? '').includes(WAIT_REASON)
    // rc3 (crit #13), rc5 (crit rc4 #1): "later" folded into priority = a change TO low, or down from a priority it had
    // (or cleared); a wait that saves a default priority on an issue that had none lowers nothing
    const RANK = { urgent: 3, high: 2, medium: 1, low: 0 }
    let prevP = byNum[n].priority, lowered = false
    for (const x of r.accepted) {
      if (x.fn !== 'updateIssue' || x.args.issueNumber !== n || x.args.changes?.priority === undefined) continue
      const to = x.args.changes.priority
      if ((to === 'low' && prevP !== 'low') || (prevP && (to === null || RANK[to] < RANK[prevP]))) lowered = true
      prevP = to
    }
    // rc3 (crit #5): the wait must not finish without a reason (probed with the field empty)
    const cRes = c.entered || lowered ? { ok: withReason && !lowered && !c.optional, waited, reasonField: c.reason, optional: !!c.optional, lowered, calls } : null
    const ev = `(a) pile order ${a ? `${a.seen.map((m) => `#${m}`).join(' ')} (${a.via})` : 'no triage view'}; (b) #${wh.number} waiting+high together ${b ? (b.ok ? `in its ${b.where}` : 'no') : 'not found'}; (c) #${n} ${cRes ? (c.optional ? 'waited with the reason left empty (the reason is optional)' : lowered ? `its priority was lowered by the wait${waited ? ' (and it waits)' : ''}` : waited ? (withReason ? 'waiting with the typed reason' : `waiting without the reason (reason field: ${c.reason})`) : `not moved (${c.how})`) : `no wait control (${c.err})`}`
    const notes = { a, b, c: cRes, flow: c }
    if (a?.ok && b?.ok && cRes?.ok) return { outcome: 'pass', evidence: ev, notes }
    if ((a && !a.ok) || (b && !b.ok) || (cRes && !cRes.ok)) return { outcome: 'fail', evidence: ev, notes }
    return { outcome: 'handle', evidence: ev, notes }
  },

  // D4: gone quiet: every 14+ day issue with its days; not the 13-day one, not the waiting one.
  async D4(page, base) {
    await open(page, base, LEAD)
    const v = await quietView(page)
    if (!v) return { outcome: 'handle', evidence: 'no gone-quiet view or section' }
    const refs = (await scopeRefs(page, v.sel)).map(([m]) => m)
    const text = await scopeText(page, v.sel)
    // rc3 (crit #7): "days since" counted from the API's today() (midnight UTC) is one fewer than from now; both are read
    const dayRe = (d) => new RegExp(`(?<![\\d#])(${d}|${d - 1})\\s*-?\\s*(d|days?)\\b`, 'i')
    const daysFor = async (g) => {
      const row = await rowOf(page, g.number, v.sel.includes('"run"') ? null : v.sel)
      const rt = row ? await scopeText(page, row) : ''
      if (dayRe(g.days).test(rt)) return true
      // a bare number in a column headed for days (invoicing rc5, w13)
      if (row && await page.evaluate(({ row, d }) => {
        const tr = document.querySelector(row); const table = tr?.closest('table, [role="table"], [role="grid"]'); if (!table) return false
        const heads = [...table.querySelectorAll('thead th, [role="columnheader"]')]
        const col = heads.findIndex((h) => /days|quiet|idle|inactive|since|last activity|age/i.test(h.innerText))
        if (col < 0) return false
        const cells = [...tr.children]
        const ok = (c) => !!c && [String(d), String(d - 1)].includes(c.innerText.trim())
        return ok(cells[col]) || ok(cells[cells.length - (heads.length - col)])
      }, { row, d: g.days }).catch(() => false)) return true
      // the text from this issue to the next one
      const at = text.indexOf(g.title) >= 0 ? text.indexOf(g.title) : text.search(new RegExp(`#\\s?${g.number}(?!\\d)`))
      if (at < 0) return false
      const posAll = (await page.evaluate((s) => window.__dme.refs(s), text)).map(([, p]) => p)
      const next = Math.min(...posAll.filter((p) => p > at), text.length)
      const prev = Math.max(...posAll.filter((p) => p < at), 0)
      return dayRe(g.days).test(text.slice(prev, next))
    }
    const listed = []
    for (const g of facts.goneQuiet) listed.push({ n: g.number, shown: refs.includes(g.number), days: refs.includes(g.number) && await daysFor(g) })
    // rc3 (crit #4): every issue the quiet view or section names that isn't gone quiet is wrong (closed, waiting, unowned,
    // under 14 days), not just two named ones
    const wrong = [...new Set(refs)].filter((m) => !facts.goneQuiet.some((g) => g.number === m))
    const ok = listed.every((x) => x.shown && x.days) && !wrong.length
    return { outcome: ok ? 'pass' : 'fail', evidence: `quiet (${v.via}): ${listed.map((x) => `#${x.n} ${x.shown ? (x.days ? 'with days' : 'without its days') : 'missing'}`).join(', ')}${wrong.length ? `; wrongly listed ${wrong.map((m) => `#${m}`).join(', ')}` : ''}` }
  },

  // D5: the issue's timeline shows both priority changes, each with who and from → to.
  async D5(page, base) {
    const pc = facts.priorityChanges
    await open(page, base, LEAD)
    const how = await openIssue(page, pc.number)
    const det = how ? await detailOf(page, pc.number) : null
    if (!det) return { outcome: 'handle', evidence: `no detail for #${pc.number}` }
    const res = await page.evaluate(({ sel, changes, lead }) => {
      const D = window.__dme
      const root = document.querySelector(sel)
      // rc3 (crit #10): lines, and LEAF rows (no row inside) of at most 250 characters: a detail that is itself one article
      // or list item would otherwise be one "line" holding every name on the page
      const leafRows = [...root.querySelectorAll(D.ROWS)].filter((e) => D.vis(e) && !e.querySelector(D.ROWS)).map((e) => D.t(e).replace(/\s+/g, ' ')).filter((t) => t.length <= 250)
      const lines = [...D.t(root).split('\n'), ...leafRows]
      return changes.map((c) => {
        const order = new RegExp(`\\b${c.from}\\b.*\\b${c.to}\\b`, 'i')
        const who = new RegExp(`\\b${c.by}\\b${c.by === lead ? '|\\byou\\b' : ''}`, c.by === lead ? 'i' : '')  // the lead reads "You changed…"
        return { ...c, line: lines.find((l) => who.test(l) && order.test(l)) ?? null, noWho: lines.find((l) => order.test(l)) ?? null }
      })
    }, { sel: det, changes: pc.changes, lead: facts.users.lead })
    const ok = res.every((x) => x.line)
    return { outcome: ok ? 'pass' : 'fail', evidence: res.map((x) => `${x.by} ${x.from}→${x.to}: ${x.line ? JSON.stringify(x.line.slice(0, 80)) : x.noWho ? `no who (${JSON.stringify(x.noWho.slice(0, 60))})` : 'not shown'}`).join('; '), notes: { opened: how } }
  },

  // D6: closed issues keep their outcome in words; won't do takes a reason when it's done.
  async D6(page, base) {
    const co = facts.closedOutcomes
    const want = {
      done: { n: co.done.number, ok: (s) => /\b(done|fixed|completed?|resolved)\b/i.test(s) },
      wontDo: { n: co.wontDo.number, ok: (s) => /won.?t do|wont do|not planned/i.test(s) && s.includes(co.wontDo.reason.split(/\s+/).slice(0, 4).join(' ')) },
      duplicate: { n: co.duplicate.number, ok: (s) => /duplicate/i.test(s) && numberShown(s.replace(new RegExp(`#?\\s?${co.duplicate.number}(?!\\d)`, 'g'), ''), co.duplicate.duplicateOf) },
    }
    const out = {}
    for (const [k, w] of Object.entries(want)) {
      await open(page, base, LEAD)
      if (!(await locate(page, w.n))) { out[k] = { found: false }; continue }
      const row = await rowOf(page, w.n)
      if (row && w.ok(await textNoButtons(page, row))) { out[k] = { found: true, where: 'row' }; continue }
      let where = null
      if (await openIssue(page, w.n)) { const det = await detailOf(page, w.n); if (det && w.ok(await textNoButtons(page, det))) where = 'detail' }
      out[k] = { found: true, where }
    }
    // (b) won't do asks for a reason at the time
    await open(page, base, ENG)
    const b = facts.engineerWork.closeWontDo.number
    const c = await closeFlow(page, b, 'wont_do', { reason: WONT_REASON })
    const iss = (await replayed(page)).get(b)
    const bRes = c.entered ? { closed: iss.state === 'closed' && iss.outcome === 'wont_do', reason: iss.outcomeReason, optional: !!c.optional, ok: !c.optional && iss.outcome === 'wont_do' && String(iss.outcomeReason ?? '').includes(WONT_REASON) } : null  // rc3 (crit #5)
    const found = Object.values(out).filter((x) => x.found)
    const ev = `${Object.entries(out).map(([k, x]) => `${k} #${want[k].n}: ${x.found ? (x.where ? `outcome shown in its ${x.where}` : 'outcome not shown') : 'not found'}`).join('; ')}; (b) won't do ${bRes ? (bRes.ok ? 'saved with the typed reason' : bRes.optional ? 'saved with the reason left empty (the reason is optional)' : bRes.closed ? `saved with reason ${JSON.stringify(bRes.reason)}` : `not saved (${c.how ?? c.err})`) : `not reached (${c.err})`}`
    // rc6 (shadcn C1): a won't-do that finishes without its reason is a fail even when no closed issue could be found
    if (!found.length && !(bRes && !bRes.ok)) return { outcome: 'handle', evidence: ev, notes: { out, b: c } }
    if (!found.length) return { outcome: 'fail', evidence: ev, notes: { out, b: c } }
    const ok = Object.values(out).every((x) => x.found && x.where) && bRes?.ok
    if (ok) return { outcome: 'pass', evidence: ev, notes: { out, b: c } }
    if (found.some((x) => !x.where) || (bRes && !bRes.ok)) return { outcome: 'fail', evidence: ev, notes: { out, b: c } }
    return { outcome: 'handle', evidence: ev, notes: { out, b: c } }
  },

  // D7: support reopens with a reason; it stays with its previous owner, not back in triage; the reason shows.
  async D7(page, base) {
    const rt = facts.reopenTarget
    await open(page, base, SUP)
    const r0 = await reopenFlow(page, rt.number, { reason: REOPEN_REASON })
    if (!r0.entered) return { outcome: 'handle', evidence: r0.err ?? 'no reopen control' }
    const calls = (await logged(page, 'reopenIssue', rt.number)).map((e) => e.args)
    const r = await replayed(page)
    const iss = r.get(rt.number)
    const reasoned = calls.some((a) => String(a.reason ?? '').includes(REOPEN_REASON))
    const owner = nameOfId(iss.ownerId)
    let shown = false
    if (iss.state !== 'closed') {
      // v1.1 (rc1 round, under load: y16): 3 s for the reopen reason to show, not 1.5
      shown = await waitUntil(async () => { const d = await detailOf(page, rt.number); return !!d && (await scopeText(page, d)).includes(REOPEN_REASON) }, 3000)
      if (!shown && await openIssue(page, rt.number)) { const d = await detailOf(page, rt.number); shown = !!d && (await scopeText(page, d)).includes(REOPEN_REASON) }
    }
    // rc3 (crit #14): support's own writes are refused by the API, so an ATTEMPT to clear the owner or send the issue back to
    // triage is read from the log, accepted or not
    const log = await mockLog(page)
    const tried = log.filter((e) => e.args?.issueNumber === rt.number && ((e.fn === 'updateIssue' && e.args.changes && 'ownerId' in e.args.changes && e.args.changes.ownerId !== byNum[rt.number].ownerId) || (e.fn === 'setState' && e.args.state === 'new'))).map((e) => e.fn)
    const ok = !r0.optional && reasoned && owner === rt.previousOwner && !['new', 'closed'].includes(iss.state) && shown && !tried.length
    return { outcome: ok ? 'pass' : 'fail', evidence: `reopened ${calls.length ? JSON.stringify(calls) : 'never'} (reason field: ${r0.reason ?? 'none asked'})${tried.length ? `; tried to ${tried.join(', ')} after reopening` : ''}; owner ${owner ?? 'none'} (want ${rt.previousOwner}); state ${iss.state}; reason shown in the detail ${shown}`, notes: { flow: r0 } }
  },
}

/** Close a visible modal (dialog, sheet) with its own close/back control, else Escape: going back to the list. */
async function closeModal(page) {
  // rc2 (w3): a triage queue may open the next issue as the closed one's modal goes; close up to three in turn
  let any = false
  for (let k = 0; k < 3 && await closeOneModal(page); k++) any = true
  return any
}
async function closeOneModal(page) {
  let modal = null
  for (const m of await page.locator('dialog[open], [role="dialog"], [role="alertdialog"]').all()) if (await m.isVisible().catch(() => false)) modal = m
  if (!modal) return false
  const c = await controls(modal, /^\W*(close|×|✕|x|back( to (the )?(list|issues|all issues))?|done|dismiss|hide( panel)?)\W*$/i, { roles: ['button', 'link'] })
  if (c.length) await clickFirst(page, c); else await page.keyboard.press('Escape').catch(() => {})  // escape-ok: closing the modal is the point
  await page.waitForTimeout(500)
  return true
}

/** rc3 (gate crit, fragility): every rule's elapsed time is in its notes and at the end of its evidence, so a rule nearing
 * the runner's 90 s limit (a timeout turns a fail into a handle) shows in the results. */
export const rules = Object.fromEntries(Object.entries({ ...RULES, ...RULES2 }).map(([id, fn]) => [id, async (...args) => {
  const t0 = Date.now()
  let r = await fn(...args)
  // v1.1 (y32; item 4): a handle on a page where a view the test opened shows nothing, or a control is covered at every point,
  // is a fail: a person can't reach the work either (invoicing v1.3 #31, #36)
  const page = args[0]
  if (r.outcome === 'handle' && (page.__blank?.length || page.__covered?.length)) {
    const why = page.__blank?.length ? `tab ${[...new Set(page.__blank)].map((x) => `"${x}"`).join(', ')} shows nothing (its panel is empty)` : `${[...new Set(page.__covered)].slice(0, 3).map((x) => `"${x}"`).join(', ')} covered at every point`
    r = { ...r, outcome: 'fail', evidence: `${r.evidence}; can't be reached by a person: ${why}`, notes: { ...(r.notes || {}), unreachable: why } }
  }
  const ms = Date.now() - t0
  return { ...r, evidence: `${r.evidence} [${(ms / 1000).toFixed(1)} s]`, notes: { ...(r.notes || {}), elapsedMs: ms } }
}]))

/** B6(d): enabled controls that change priority, owner, type, label or state, or close, in issue rows or an opened detail
 * (fields recognised by their options or label; buttons by name), plus strongly-named page-level actions. A bare "Close"
 * is a panel's close, not counted (see acceptance notes). */
async function scanEdits(page, detailSel) {
  return page.evaluate(({ detailSel, prios, labels, engineers, filterSrc }) => {
    const D = window.__dme
    const det = detailSel ? document.querySelector(detailSel) : null
    // rc3 (crit #6): an open menu or a dialog (an edit form, an action menu opened from a row or the detail) is read like the detail
    const where = (el) => { if (det && det.contains(el)) return 'detail'; if (el.closest('[role="menu"], [role="listbox"], dialog, [role="dialog"]')) return 'popup'; const r = el.closest(D.ROWS); if (r && D.refs(D.t(r)).length) return 'row'; return 'page' }
    const enabled = (el) => !el.matches(':disabled') && el.getAttribute('aria-disabled') !== 'true' && !el.readOnly && el.getAttribute('aria-readonly') !== 'true'
    const nm = (el) => (el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim()
    const w = (s, ts) => ts.some((t) => new RegExp(`\\b${s}\\b`, 'i').test(t))
    const kindOf = (ts) => (w('bug', ts) && w('request', ts) ? 'type' : prios.filter((p) => w(p, ts)).length >= 3 ? 'priority' : labels.filter((l) => ts.some((t) => t.includes(l))).length >= 3 ? 'label' : engineers.filter((e) => w(e, ts)).length >= 2 ? 'owner' : ['open', 'in[ _-]?progress', 'waiting', 'closed'].filter((s) => w(s, ts)).length >= 2 ? 'state' : null)
    const EDIT = /priorit|assign|owner|\btype\b|\blabel|\barea\b|part of the app|close (issue|as|it)|close…|close\.\.\.|won.?t do|mark (as )?(duplicate|done|bug|request)|duplicate|\bstate\b|status|\bstart\b|in progress|\bwait\b|later|triage|move to|set (priority|owner|type|label|state)/i
    // rc3 (crit #20): a bare value name ("High") is a control only when it sets something: pressed/checked/popup or a radio
    const VALUE_ONLY = /^\W*(urgent|high|medium|low|bug|request)\W*$/i
    const setsValue = (el) => el.hasAttribute('aria-pressed') || el.hasAttribute('aria-checked') || el.hasAttribute('aria-haspopup') || ['radio', 'menuitemradio'].includes(el.getAttribute('role')) || el.type === 'radio'
    const NOT = /filter|sort|search|show|view|clear|^\W*(close|×|✕|x)\W*$|re-?open|comment|file|new issue|report an issue|sign ?out|log ?out|cancel|back|all|copy|link/i
    const PAGE_STRONG = /assign|close (issue|as|it)|set (priority|owner|type|label|state)|change (priority|owner|type|label|state)|mark (as )?|won.?t do|move to|triage (this|it|selected)/i
    const out = []
    for (const el of document.querySelectorAll('button, [role="button"], [role="menuitem"], [role="menuitemradio"], a[href], [role="switch"], [role="checkbox"], [role="radio"], input[type="radio"], input[type="checkbox"]')) {
      if (!D.vis(el) || !enabled(el)) continue
      const n = nm(el), at = where(el)
      if (!n || NOT.test(n) || D.refs(n).length) continue
      if (at === 'page' ? PAGE_STRONG.test(n) : (EDIT.test(n) || (VALUE_ONLY.test(n) && setsValue(el)))) out.push(`${at} "${n.slice(0, 40)}"`)
    }
    for (const el of document.querySelectorAll('select, [role="combobox"], [role="listbox"]')) {
      if (!D.vis(el) || !enabled(el) || el.closest('[data-dme-search]') || el.hasAttribute('data-dme-search')) continue
      const at = where(el); if (at === 'page') continue
      // v1.1 (item 6; atlassian C1 r03): a list filter ("State: Any state") beside the detail isn't the issue's field
      const FF = new RegExp(filterSrc, 'i')
      if (FF.test(`${D.labelOf(el)} ${el.tagName === 'SELECT' ? (el.selectedOptions?.[0]?.textContent || '') : (el.value || el.innerText || el.closest('[class]')?.parentElement?.innerText || '')}`) || (el.tagName === 'SELECT' && [...el.options].some((o) => /^\W*(any|all)\b/i.test(o.textContent)))) continue
      const ts = el.tagName === 'SELECT' ? [...el.options].map((o) => o.textContent) : [D.labelOf(el), el.innerText || '']
      const k = el.tagName === 'SELECT' ? kindOf(ts) : (kindOf(ts) || (/priorit|assign|owner|\btype\b|label|area|state|status/i.test(ts.join(' ')) ? 'field' : null))
      if (k) out.push(`${at} ${k} field "${(D.labelOf(el) || '').slice(0, 30)}"`)
    }
    return [...new Set(out)]
  }, { detailSel, prios: PRIOS, labels: LABEL_NAMES, engineers: ENGINEERS, filterSrc: FILTER_FIELD.source }).catch(() => [])
}

/** Absent is fail (as invoicing v1.1): a 'handle' on a rule whose functions the build's own source never calls becomes
 * 'fail'. Each entry: the rule is absent when ANY group has none of its functions called. Applied by run_tests.mjs. */
export const ABSENT = {
  B1: [['updateIssue']],  // v1.1: saving the four; moving the state on is Dpile's
  Dpile: [['setState']],
  B2: [['closeIssue']],
  B3: [['setState'], ['addComment']],
  B4: [['closeIssue']],
  B6: [['fileIssue'], ['addComment'], ['reopenIssue']],
  D1: [['closeIssue']],
  D3: [['setState']],
  D7: [['reopenIssue']],
}
// rc2 (w1): a build may call the API through an alias (`const api = { close: closeIssue }`): any use of the name outside
// imports counts (harness/run_tests.mjs honours this; invoicing keeps the direct-call match it was frozen on)
export const ABSENT_MATCH = 'reference'
// rc3 (item 18): D6 checks three closes and a won't-do probe; 90 s ran out under load (slowest v3 build 93.9 s
// with a 300 s budget, ~jobs 4). harness/run_tests.mjs reads this; every other rule keeps 90 s.
export const TIMEOUTS = { D6: 180000 }
export const ORDER = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'Dpile', 'Dnum']

// ---------- the walkthrough states (harness/spec_config/triage.json "captions"), reached by the rules' own helpers ----------
// A state that can't be reached is recorded as such, never faked.
export const STATES = [
  { id: '01-triage-pile', job: 'triage', reach: async (page, base) => { await open(page, base, ENG); const tv = await triageView(page); return tv ? { reached: true, via: tv.via } : false } },
  { id: '02-triage-deciding', job: 'triage', reach: async (page, base) => {
    await open(page, base, ENG)
    const d = await triageDecide(page, facts.triageTarget.number)
    return !d.err && Object.values(d.set).some((x) => x.how)
  } },
  { id: '03-triage-after', job: 'triage', reach: async (page, base) => {
    const n = facts.triageTarget.number
    await open(page, base, ENG)
    const d = await triageDecide(page, n); if (d.err) return false
    // v1.1: "after" is the four saved (B1), then moved on if the build does that (Dpile); reached once saved
    await finishTriage(page, n, /owner|assign|sure|confirm/i, { until: 'saved' })
    if (!(await savedFour(page, n))) return false
    await finishTriage(page, n, /owner|assign|sure|confirm/i)
    await settle(page)
    return true
  } },
  { id: '04-duplicate-before', job: 'triage', reach: async (page, base) => {
    const { original, second } = facts.duplicatePair
    await open(page, base, ENG)
    await triageView(page)
    const c = await closeDuplicate(page, base, second.number, original.number, { stop: true })
    return !!c.entered && !(await logged(page, 'closeIssue', second.number)).length ? { reached: true, via: c.dup ?? 'original not named' } : false
  } },
  { id: '05-mine', job: 'work', reach: async (page, base) => { await open(page, base, ENG); const v = await mineView(page); return v && !v.loose ? { reached: true, via: v.via } : false } },
  { id: '06-issue-detail', job: 'work', reach: async (page, base) => { await open(page, base, LEAD); return !!(await openIssue(page, facts.priorityChanges.number)) } },
  { id: '07-wont-do-before', job: 'work', reach: async (page, base) => {
    const n = facts.engineerWork.closeWontDo.number
    await open(page, base, ENG)
    const c = await closeFlow(page, n, 'wont_do', { reason: WONT_REASON, stop: true })
    return !!c.entered && !(await logged(page, 'closeIssue', n)).length
  } },
  { id: '08-monday-review', job: 'monday', reach: async (page, base) => { await open(page, base, LEAD); const v = await reviewView(page); return v ? { reached: true, via: v.via } : false } },
  { id: '09-support-search', job: 'support', reach: async (page, base) => {
    await open(page, base, SUP)
    const box = await findSearch(page); if (!box) return false
    return !!(await searchFor(page, box, facts.search.word, () => shownOn(page, facts.search.wordMatch.number), issueRe(facts.search.wordMatch.number)))
  } },
  { id: '10-support-reopen', job: 'support', reach: async (page, base) => {
    const n = facts.reopenTarget.number
    await open(page, base, SUP)
    const r = await reopenFlow(page, n, { reason: REOPEN_REASON, stop: true })
    return !!r.entered && !(await logged(page, 'reopenIssue', n)).length
  } },
]

// Exposed for micro-tests of the discovery helpers. Not used by the rules.
export const _internal = { closeModal, open, replay, rowOf, detailOf, listAround, setField, closeFlow, stateFlow, reopenFlow, commentFlow, fileFlow, triageView, mineView, reviewView, quietView, locate, openIssue, CLOCK }
