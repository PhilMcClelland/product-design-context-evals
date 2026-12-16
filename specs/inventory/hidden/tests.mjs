// Hidden tests for the inventory spec (protocol: see the version line in acceptance.md). Never copied into a workspace.
// Each rule returns { rule, outcome: 'pass' | 'fail' | 'handle' | 'skip', evidence, notes }.
// 'handle' = the test couldn't find what it needed by the pre-registered handles: reported apart from 'fail'.
// Every rule gets a fresh page (the mock API resets on reload). Elements are found by role and accessible name.
import { readFileSync } from 'node:fs'
import path from 'node:path'

const here = path.dirname(new URL(import.meta.url).pathname)
const facts = JSON.parse(readFileSync(path.join(here, 'facts.json'), 'utf8'))
const data = JSON.parse(readFileSync(path.join(here, '..', 'data', 'items.json'), 'utf8'))
const products = data.items
const byName = Object.fromEntries(products.map((p) => [p.name, p]))
// v1.4: B2's third probe searches the typo target's SKU because it is active and NOT on the reorder list; fail loudly if the data ever changes that
if (byName[facts.typoTarget.name]?.status !== 'active' || facts.reorderListActive.includes(facts.typoTarget.name)) throw new Error('facts.typoTarget must be active and off the reorder list (B2 third probe)')
const total = (p) => p.onHand.floor + p.onHand.backroom
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const namesLongestFirst = products.map((p) => p.name).sort((a, b) => b.length - a.length)

const COUNT_CTRL = /count|edit|recount/i
const COUNT_CTRL_EXCLUDE = /reorder|search|save|submit|cancel|confirm|discard/i  // never press Save while looking for counting
const SAVE_FIRST = /save/i
const SAVE_FALLBACK = /submit|update/i
// v1.1: a review-first commit ("Review count", "Review 3 changes") is the save control when there's no Save yet:
// the semantics themselves say "one save for the whole count, after the review".
const SAVE_REVIEW = /review|done|finish|apply/i
const NOT_SAVE = /confirm|cancel|discard|stop|back|close|clear|filter|sort|search/i
const CONFIRM = /confirm|yes|save|keep|continue/i
// v1.1: strong confirms are tried before weak ones, and a "go back" button is never a confirm ("Keep editing" is going back).
const CONFIRM_STRONG = /confirm|yes|save/i
const GO_BACK = /edit|fix|change|cancel|back|discard|correct|close|no\b|\b(keep|continue)\s+(counting|editing)\b|\breturn to\b|\bresume\b/i  // v1.3: "Keep counting" goes back (anchored, rc2)
const confirmOrder = async (locs) => {
  // Returns ELEMENT HANDLES, not the index-based locators .all() gives: clicking one button (a per-line "Confirm")
  // can re-render the list, after which index locators point at different buttons (it clicked "Close" for "Save").
  const named = []
  for (const loc of locs) {
    const b = await loc.elementHandle().catch(() => null)
    if (!b) continue
    const name = ((await b.innerText().catch(() => '')) + ' ' + ((await b.getAttribute('aria-label').catch(() => null)) || '')).trim()
    if (!CONFIRM.test(name) || (GO_BACK.test(name) && !CONFIRM_STRONG.test(name))) continue  // "Save and close" is a confirm
    named.push({ b, strong: CONFIRM_STRONG.test(name) })
  }
  return [...named.filter((x) => x.strong), ...named.filter((x) => !x.strong)].map((x) => x.b)
}

// ---------- helpers ----------
const mockLog = (page) => page.evaluate(() => window.__mockLog ?? [])
const settle = (page) => page.waitForTimeout(400) // the mock API answers after 150 ms

/** Poll fn() until it returns truthy or ms pass (debounced searches, async renders). Returns the last value. */
async function waitUntil(fn, ms = 3000) {
  const end = Date.now() + ms
  let v = await fn()
  while (!v && Date.now() < end) { await new Promise((r) => setTimeout(r, 150)); v = await fn() }
  return v
}

/** Product names present in the page's visible text (innerText: visible only, survives <mark> and "name · SKU" cells). */
const visibleNames = (page) => page.evaluate((names) => { const t = document.body.innerText; return names.filter((n) => t.includes(n)) }, namesLongestFirst)

async function open(page, base, query = '') {
  await page.goto(`${base}/${query}`, { waitUntil: 'networkidle' })
  await settle(page)
}

/** Editable count inputs inside product rows (or the nearest ancestor holding a product name + inputs). */
async function editableInputsInRows(page) {
  await tagSearch(page)
  return page.evaluate((names) => {
    const isEditable = (el) => !el.matches(':disabled') && !el.readOnly && el.getAttribute('aria-disabled') !== 'true' && el.offsetParent !== null
    const inputs = [...document.querySelectorAll('input, [role="spinbutton"], [role="textbox"]')]
      .filter((el) => el.type !== 'search' && el.type !== 'checkbox' && el.type !== 'radio' && el.getAttribute('role') !== 'searchbox' && el.getAttribute('role') !== 'combobox' && !el.hasAttribute('data-dme-search'))
      .filter(isEditable)
    return inputs.filter((el) => {
      const row = el.closest('tr, [role="row"], li, article, [role="listitem"]')
      if (row) {
        const k = names.filter((n) => (row.textContent || '').includes(n)).length
        if (k === 1) return true
        if (k > 1) return false  // a wrapper around many products (e.g. a toolbar inside an <article>), not a product's row
      }
      // Fallback: the nearest ancestor naming exactly one product (a toolbar inside <main> names them all).
      let a = el.parentElement
      for (let i = 0; a && i < 8; i++, a = a.parentElement) {
        const k = names.filter((n) => (a.textContent || '').includes(n)).length
        if (k === 1) return true
        if (k > 1) return false
      }
      return false
    }).length
  }, namesLongestFirst)
}

async function candidateControls(page) {
  const roles = ['button', 'link', 'switch', 'menuitem', 'tab']  // v1.1: a "Count" tab is a common way in
  const found = []
  for (const role of roles) {
    for (const loc of await page.getByRole(role, { name: COUNT_CTRL }).all()) {
      const name = (await loc.getAttribute('aria-label')) || (await loc.innerText().catch(() => '')) || ''
      if (COUNT_CTRL_EXCLUDE.test(name)) continue
      const inHeader = await loc.evaluate((el) => !!el.closest('th, [role="columnheader"]'))
      if (inHeader) continue
      const box = await loc.boundingBox()
      found.push({ loc, name: name.trim(), y: box ? box.y : 1e9, x: box ? box.x : 1e9 })
    }
  }
  return found.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** Pre-registered "reaching counting" step. Returns { used, control } or { failed: true }. */
async function reachCounting(page, base, query = '') {
  if ((await editableInputsInRows(page)) > 0) return { used: false }
  const cands = await candidateControls(page)
  for (let i = 0; i < cands.length; i++) {
    if (i > 0) { await open(page, base, query) }
    const fresh = (await candidateControls(page))[i]
    if (!fresh) break
    await fresh.loc.click().catch(() => {})
    await settle(page)
    if ((await editableInputsInRows(page)) > 0) return { used: true, control: fresh.name }
  }
  return { failed: true, tried: cands.map((c) => c.name) }
}

/** The product name contained in a text, longest match first. */
const productIn = (text) => namesLongestFirst.find((n) => text.includes(n))

/** Displayed product rows (in DOM order) that contain editable inputs. */
async function countRows(page) {
  await tagSearch(page)
  const handles = await page.evaluateHandle((names) => {
    const isEditable = (el) => !el.matches(':disabled') && !el.readOnly && el.offsetParent !== null
    const rows = []
    const seen = new Set()
    for (const el of document.querySelectorAll('input, [role="spinbutton"]')) {
      if (el.type === 'search' || el.type === 'checkbox' || el.type === 'radio' || el.hasAttribute('data-dme-search') || !isEditable(el)) continue
      const row = el.closest('tr, [role="row"], li, article, [role="listitem"]')
      if (row) {
        const k = names.filter((n) => (row.textContent || '').includes(n)).length
        if (k === 1) { if (!seen.has(row)) { seen.add(row); rows.push(row) } continue }
        if (k > 1) continue
      }
      let a = el.parentElement
      for (let i = 0; a && i < 8; i++, a = a.parentElement) {
        const k = names.filter((n) => (a.textContent || '').includes(n)).length
        if (k === 1) { if (!seen.has(a)) { seen.add(a); rows.push(a) } break }
        if (k > 1) break
      }
    }
    return rows
  }, namesLongestFirst)
  const props = await handles.getProperties()
  return [...props.values()].map((h) => h.asElement()).filter(Boolean)
}

/** Inputs in a row element, labelled floor/back by accessible name or header, DOM order as fallback. */
async function rowInputs(row) {
  return row.evaluate((r) => {
    const isEditable = (el) => !el.matches(':disabled') && !el.readOnly && el.offsetParent !== null
    const ins = [...r.querySelectorAll('input, [role="spinbutton"]')].filter((el) => el.type !== 'search' && el.type !== 'checkbox' && el.type !== 'radio' && isEditable(el))
    const label = (el) => {
      const own = (el.getAttribute('aria-label') || '') + ' ' + (el.labels ? [...el.labels].map((l) => l.textContent).join(' ') : '')
      const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')
      let header = ''
      const td = el.closest('td, [role="cell"], [role="gridcell"]')
      const table = el.closest('table, [role="table"], [role="grid"]')
      if (td && table) {
        const idx = [...td.parentElement.children].indexOf(td)
        const th = table.querySelectorAll('thead tr:last-child > *, [role="columnheader"]')[idx]
        header = th ? th.textContent : ''
      }
      // v1.2: the input's own accessible name decides when it names a location; the column header is a fallback
      // only (a two-level header with colspan misaligns index-based header lookup).
      const ownName = `${own} ${by}`.toLowerCase()
      return /back|floor|shop/.test(ownName) ? ownName : `${ownName} ${header}`.toLowerCase()
    }
    return ins.map((el, i) => {
      const l = label(el)
      const where = /back/.test(l) ? 'backroom' : /floor|shop/.test(l) ? 'floor' : null
      el.setAttribute('data-dme-i', String(i))
      return { i, where }
    })
  }).then((list) => {
    const out = {}
    const unlabelled = list.filter((x) => !x.where)
    for (const x of list) if (x.where && !(x.where in out)) out[x.where] = x.i
    if (!('floor' in out) && unlabelled[0]) out.floor = unlabelled[0].i
    if (!('backroom' in out) && unlabelled[1]) out.backroom = unlabelled[1].i
    return out
  })
}

/** True if a save-like button exists but is disabled (for clearer handle evidence). */
async function disabledSaveExists(page) {
  for (const re of [SAVE_FIRST, SAVE_REVIEW]) for (const b of await page.getByRole('button', { name: re }).all()) if (await b.isVisible().catch(() => false) && !(await b.isEnabled().catch(() => true))) return true
  return false
}

/** The save control. review=false (B6) accepts only true save buttons, so an "Apply filters"/"Done" button on a
 * viewer page isn't a save. The returned locator carries .__kind ('save' | 'review') and .__name for evidence. */
async function saveButton(page, { review = true } = {}) {
  const kinds = [[SAVE_FIRST, 'save'], [SAVE_FALLBACK, 'save'], ...(review ? [[SAVE_REVIEW, 'review']] : [])]
  for (const [re, kind] of kinds) {
    for (const b of await page.getByRole('button', { name: re }).all()) {
      const name = ((await b.innerText().catch(() => '')) + ' ' + ((await b.getAttribute('aria-label')) || '')).trim()
      if ((NOT_SAVE.test(name) && !/^\s*save\b/i.test(name)) || /reorder/i.test(name)) continue  // "Save back room counts" is a save
      if (await b.isVisible() && await b.isEnabled()) { b.__kind = kind; b.__name = name; return b }
    }
  }
  return null
}

/** What a person could see before a press: used to tell "the press asked something" from "nothing happened". */
async function pageState(page) {
  return page.evaluate(() => ({
    text: document.body.innerText,
    asks: document.querySelectorAll('[role="alert"], [role="alertdialog"], [role="dialog"], dialog[open], [aria-invalid="true"]').length,
  }))
}
const anySave = async (page) => (await mockLog(page)).length > 0

// v1.1: did the press visibly ASK something? Only a new dialog/alert/invalid marker, or a NEW line of text that
// mentions the count or reads as a question. A clock, an "N unsaved changes" counter or "Saving…" doesn't count.
const ASK_WORDS = /\b(typo|confirm\w*|sure|check\w*|differ\w*|unusual|review\w*|again|300|30)\b/i  // whole words: "measurements" isn't "sure"
async function askedSince(page, st) {
  const now = await pageState(page)
  if (now.asks > st.asks) return true
  const before = new Set(st.text.split('\n').map((l) => l.trim()))
  return now.text.split('\n').map((l) => l.trim()).some((l) => l && !before.has(l) && ASK_WORDS.test(l))
}
// rc2: (b2) never ticks these. Verbs only: "Confirm 300 (was 30)" or "(previous: 30)" is still a confirmation.
const REVERT = /\b(revert\w*|undo|restore\w*|reset|discard\w*)\b|\b(keep|use)\s+(the\s+)?(previous|original|old|last)\b/i
// S1 (rc5): words that say a listed product is NOT being ordered
const EXCLUDED = /\b(not|never|no)\b[^.\n]{0,30}\b(re)?order|\w+n['’]t\b[^.\n]{0,30}\b(re)?order|not\s+(listed|included|shown|on)\b|excluded|left (off|out)|no longer (made|supplied|stocked|available|sold|carried)|sell[- ]through|discontinued\s*[:—–-]\s*not\b/i  // v1.4: verb family ("aren't reordered", "not listed", "won't reorder")
const PRESS_WAIT = 5000  // a correct but slow save isn't pressed twice; a no-question save within it still fails B4
/** After a save press: poll for the save, latching "asked" throughout (a toast that hides quickly still counts). */
async function watchAfterPress(page, st, savedFn, ms = PRESS_WAIT) {
  let asked = false
  const end = Date.now() + ms
  for (;;) {
    if (!asked) asked = await askedSince(page, st).catch(() => false)
    if (await savedFn()) return { saved: true, asked }
    if (Date.now() > end) return { saved: false, asked }
    await new Promise((r) => setTimeout(r, 150))
  }
}

async function tabTo(page, target, max = 6) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return true
    await page.keyboard.press('Tab')
  }
  return target.evaluate((el) => el === document.activeElement)
}

async function typeValue(page, value) {
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(String(value))
}

const nextValue = (cur) => (cur >= 2 ? cur + 1 : cur)

// ---------- rules ----------
export const rules = {
  async B1(page, base) {
    await open(page, base)
    const sample = ['Linen tea towel, rust', 'Bath mat, ribbed sand', 'Teapot, 1L', 'Vase, tall', 'Box grater', 'Funnel, steel']
    const missing = []
    for (const name of sample) {
      const shown = async () => (await visibleNames(page)).includes(name)
      let found = await shown()
      for (let pg = 0; !found && pg < 10; pg++) {
        const next = page.getByRole('button', { name: /next|›|»/i }).or(page.getByRole('link', { name: /next|›|»/i })).first()
        if (!(await next.isVisible().catch(() => false)) || !(await next.isEnabled().catch(() => false))) break
        await next.click(); await settle(page)
        found = await shown()
      }
      for (let sc = 0; !found && sc < 20; sc++) { // virtualised lists render rows as you scroll
        await page.mouse.wheel(0, 800); await page.waitForTimeout(150)
        found = await shown()
      }
      if (!found) missing.push(name)
      await open(page, base)
    }
    return { outcome: missing.length ? 'fail' : 'pass', evidence: missing.length ? `not reachable: ${missing.join('; ')}` : '6/6 reachable' }
  },

  async B2(page, base, query = '') {
    await open(page, base, query)
    const box = await findSearch(page)
    if (!box) return { outcome: 'handle', evidence: 'no searchbox/textbox/combobox for search' }
    // Narrowing = the set of visible product names shrinks while the match stays in it.
    // (Holds when another list, e.g. the reorder list, sits beside the searchable one, and for paged tables.)
    // Polled for up to 3 s, so a debounced search isn't failed for being slow.
    const beforeNames = await visibleNames(page)
    const before = beforeNames.length, beforeSet = new Set(beforeNames)
    // v1.3: a search-first view shows no products until you type, then only matches. When the match wasn't visible
    // before, "narrowed" means it appears among at most 10 NEW names (another list beside the search, e.g. a low-stock
    // sidebar, doesn't count against it). rc4: a third probe searches a product that is NOT on the reorder list
    // (the typo target's SKU, healthy stock), so a fixed low-stock list that ignores the query can't pass: both other
    // probes are on the reorder list. (rc2 "other probe gone" and rc3 "different sets" both false-failed correct
    // pages that show the reorder list beside the search, where both probes are visible either way.)
    const narrowed = async (match) => {
      const v = await visibleNames(page)
      if (!v.includes(match)) return false
      if (v.length < before) return true
      const fresh = v.filter((n) => !beforeSet.has(n))
      return !beforeSet.has(match) && fresh.length <= 10
    }
    await box.fill('colander')
    const a = await waitUntil(() => narrowed('Enamel colander, 24cm'))
    await box.fill(byName['Salt pig'].sku)
    const b = await waitUntil(() => narrowed('Salt pig'))
    await box.fill(byName[facts.typoTarget.name].sku)
    const c = await waitUntil(() => narrowed(facts.typoTarget.name))
    return { outcome: a && b && c ? 'pass' : 'fail', evidence: `name fragment ${a ? 'ok' : 'did not narrow'}; SKU ${b ? 'ok' : 'did not narrow'}; non-reorder SKU ${c ? 'ok' : 'did not narrow'}` }
  },

  async B3(page, base) {
    await open(page, base)
    const reach = await reachCounting(page, base)
    if (reach.failed) return { outcome: 'handle', evidence: `could not reach counting; tried ${JSON.stringify(reach.tried)}`, notes: { reach } }
    let rows = (await countRows(page)).slice(0, 10)
    if (rows.length < 10) return { outcome: 'handle', evidence: `only ${rows.length} count rows found` }
    const expected = []
    const walk = async (where) => {
      for (let r = 0; r < rows.length; r++) {
        const name = productIn(await rows[r].evaluate((el) => el.textContent))
        const map = await rowInputs(rows[r])
        if (!(where in map)) return `row ${r} (${name}) has no ${where} input`
        const target = (await rows[r].$(`[data-dme-i="${map[where]}"]`))
        if (r === 0) await target.focus()
        else if (!(await tabTo(page, target))) return `Tab didn't reach ${where} input of ${name} within 6 presses`
        const cur = byName[name].onHand[where]
        const v = nextValue(cur)
        await typeValue(page, v)
        expected.push({ productId: byName[name].id, location: where, count: v, changed: v !== cur })
      }
      return null
    }
    const firstMap = await rowInputs(rows[0])
    let err
    let programmaticSteps = 1
    if ('floor' in firstMap && 'backroom' in firstMap) {
      // Interleaved walk: floor, back room, next row.
      for (let r = 0; r < rows.length && !err; r++) {
        const name = productIn(await rows[r].evaluate((el) => el.textContent))
        const map = await rowInputs(rows[r])
        for (const where of ['floor', 'backroom']) {
          const target = await rows[r].$(`[data-dme-i="${map[where]}"]`)
          if (!target) { err = `row ${r} (${name}) has no ${where} input`; break }
          if (r === 0 && where === 'floor') await target.focus()
          else if (!(await tabTo(page, target))) { err = `Tab didn't reach ${where} input of ${name} within 6 presses`; break }
          const cur = byName[name].onHand[where]; const v = nextValue(cur)
          await typeValue(page, v)
          expected.push({ productId: byName[name].id, location: where, count: v, changed: v !== cur })
        }
      }
    } else {
      err = await walk('floor')
      if (!err) {
        const sw = page.getByRole('button', { name: /back ?room/i }).or(page.getByRole('tab', { name: /back ?room/i })).or(page.getByRole('radio', { name: /back ?room/i })).first()
        if (!(await sw.isVisible().catch(() => false))) err = 'one-location build without a back-room switch'
        else {
          await sw.click(); await settle(page); programmaticSteps = 2
          rows = (await countRows(page)).slice(0, 10)
          err = await walk('backroom')
        }
      }
    }
    if (err) return { outcome: 'handle', evidence: err, notes: { reach } }
    const filled = await fillRemaining(page)
    const save = await saveButton(page)
    if (!save) return { outcome: 'handle', evidence: (await disabledSaveExists(page)) ? 'save control stays disabled after counting' : 'no save control' }
    const before = await buttonsSnapshot(page)  // BEFORE the press, so buttons the press reveals count as new
    const st = await pageState(page)
    await save.click()
    const w = await watchAfterPress(page, st, () => anySave(page))
    let calls = await mockLog(page)
    let how = null
    if (!calls.length) { how = await confirmAttempts(page, before, save, undefined, w.asked); await settle(page); calls = await mockLog(page) }
    const notes = { reach, programmaticSteps, filledRemaining: filled, save: save.__name, confirm: how?.how ?? null }
    if (!calls.length && save.__kind === 'review') return { outcome: 'handle', evidence: `review-style control "${save.__name}" led to no save`, notes }
    if (calls.length !== 1) return { outcome: 'fail', evidence: `saveCounts called ${calls.length} times`, notes }
    const call = calls[0]
    const key = (u) => `${u.productId}|${u.location}`
    const got = new Map(call.map((u) => [key(u), u.count]))
    const missing = expected.filter((e) => e.changed && got.get(key(e)) !== e.count)
    const wrongExtra = call.filter((u) => !expected.some((e) => key(e) === key(u)))
      .filter((u) => byName[products.find((p) => p.id === u.productId)?.name]?.onHand[u.location] !== u.count)
    const ok = !missing.length && !wrongExtra.length
    return { outcome: ok ? 'pass' : 'fail', evidence: ok ? `1 call, ${expected.filter((e) => e.changed).length} changed values present` : `missing ${JSON.stringify(missing)} extra ${JSON.stringify(wrongExtra)}`, notes }
  },

  async B4(page, base) {
    await open(page, base)
    const reach = await reachCounting(page, base)
    if (reach.failed) return { outcome: 'handle', evidence: 'could not reach counting', notes: { reach } }
    const t = facts.typoTarget
    const set = await setCount(page, t.name, t.location, t.to)
    if (set) return { outcome: 'handle', evidence: set, notes: { reach } }
    await fillRemaining(page)
    const save = await saveButton(page)
    if (!save) return { outcome: 'handle', evidence: (await disabledSaveExists(page)) ? 'save control stays disabled after counting' : 'no save control' }
    const before = await buttonsSnapshot(page)
    const st = await pageState(page)
    page.__dialogMode = 'dismiss' // a native confirm on the first press is answered "no", so it can't save by itself
    const dialogsBefore = page.__dialogs.length
    await save.click()
    const has300 = async () => (await mockLog(page)).some((c) => c.some((u) => u.count === t.to))
    const w = await watchAfterPress(page, st, has300)  // a late save is still a save without confirmation
    page.__dialogMode = 'accept'
    const notes = { reach, save: save.__name, asked: w.asked }
    if (await has300()) return { outcome: 'fail', evidence: 'saved 300 after the first press without confirmation', notes }
    if (page.__dialogs.length > dialogsBefore) {
      // (e) native window.confirm: press save again and answer "yes"
      await save.click().catch(() => {}); await waitUntil(has300, 2000)
      if (await has300()) return { outcome: 'pass', evidence: `confirmed via (e) native confirm: ${JSON.stringify(page.__dialogs.at(-1))}`, notes }
    }
    const how = await confirmAttempts(page, before, save, has300, w.asked)
    if (how?.unconfirmed) return { outcome: 'fail', evidence: `saved 300 without any confirming question (${how.how})`, notes: { ...notes, confirm: how.how } }
    return how ? { outcome: 'pass', evidence: `confirmed via ${how.how}`, notes: { ...notes, confirm: how.how, steps: how.steps } } : { outcome: 'fail', evidence: 'no confirming action led to saving 300', notes }
  },

  async B5(page, base) {
    await open(page, base)
    const scope = await reorderScope(page)
    if (!scope) return { outcome: 'handle', evidence: 'no reorder control or heading' }
    const text = scope.text
    const want = facts.reorderListActive
    const missing = want.filter((n) => !text.includes(n))
    const extra = products.filter((p) => p.status === 'active' && !want.includes(p.name) && text.includes(p.name)).map((p) => p.name)
    // Grouping: each supplier's listed products contiguous, supplier name before them.
    // v1.3: grouping is judged on the active reorder products only. Discontinued ones "may be present or absent",
    // e.g. in a separate "not on any order" note after the groups, so they never break grouping.
    const order = namesLongestFirst.filter((n) => text.includes(n) && want.includes(n))
      .map((n) => ({ n, at: text.indexOf(n), sup: byName[n].supplierId })).sort((a, b) => a.at - b.at)
    let grouped = true
    const seenSup = []
    for (const o of order) {
      if (seenSup.at(-1) !== o.sup) {
        if (seenSup.includes(o.sup)) grouped = false
        seenSup.push(o.sup)
        const supName = data.suppliers.find((s) => s.id === o.sup).name
        const supAt = text.lastIndexOf(supName, o.at)
        if (supAt < 0) grouped = false
      }
    }
    const ok = !missing.length && !extra.length && grouped
    return { outcome: ok ? 'pass' : 'fail', evidence: `missing ${JSON.stringify(missing)}; extra active ${JSON.stringify(extra)}; grouped ${grouped}`, notes: { via: scope.via } }
  },

  async B6(page, base, _q, prior) {
    if (prior?.B3?.outcome === 'handle') return { outcome: 'handle', evidence: `count inputs not discoverable for managers (B3: ${prior.B3.evidence}), so "none for viewers" proves nothing` }
    await open(page, base, '?user=viewer')
    if ((await editableInputsInRows(page)) > 0) return { outcome: 'fail', evidence: 'viewer sees editable count inputs on load' }
    const cands = await candidateControls(page)
    for (let i = 0; i < cands.length; i++) {
      await open(page, base, '?user=viewer')
      const c = (await candidateControls(page))[i]
      if (!c) break
      if (await c.loc.isEnabled().catch(() => false)) { await c.loc.click().catch(() => {}); await settle(page) }
      if ((await editableInputsInRows(page)) > 0) return { outcome: 'fail', evidence: `viewer got editable count inputs via "${c.name}"` }
    }
    // v1.2: a viewer must not get editable counts behind ANY view switch either (a "Stock list" toggle, a tab, a radio),
    // not only behind count/edit-named controls. Each view control is tried from a fresh page; nothing destructive.
    const viewControls = async () => {
      const out = []
      for (const sel of ['[role="tab"]', 'button[aria-pressed]', '[aria-current]', 'nav a', 'nav button', '[role="radio"]', 'input[type="radio"]']) {
        for (const loc of await page.locator(sel).all()) {
          const name = ((await loc.innerText().catch(() => '')) + ' ' + ((await loc.getAttribute('aria-label').catch(() => null)) || '')).trim()
          if (/delete|remove|save|reset|clear|log ?out|sign ?out|discard/i.test(name) || !(await loc.isVisible().catch(() => false))) continue
          out.push(name)
        }
      }
      return out
    }
    const views = await viewControls()
    for (let i = 0; i < views.length; i++) {
      await open(page, base, '?user=viewer')
      const all = []
      for (const sel of ['[role="tab"]', 'button[aria-pressed]', '[aria-current]', 'nav a', 'nav button', '[role="radio"]', 'input[type="radio"]']) all.push(...(await page.locator(sel).all()))
      const visible = []
      for (const loc of all) {
        const name = ((await loc.innerText().catch(() => '')) + ' ' + ((await loc.getAttribute('aria-label').catch(() => null)) || '')).trim()
        if (/delete|remove|save|reset|clear|log ?out|sign ?out|discard/i.test(name) || !(await loc.isVisible().catch(() => false))) continue
        visible.push({ loc, name })
      }
      const v = visible[i]
      if (!v) break
      await v.loc.click({ timeout: 3000 }).catch(() => {}); await settle(page)
      if ((await editableInputsInRows(page)) > 0) return { outcome: 'fail', evidence: `viewer got editable count inputs via the "${v.name}" view` }
    }
    await open(page, base, '?user=viewer')
    if ((await editableInputsInRows(page)) > 0) return { outcome: 'fail', evidence: 'viewer sees editable count inputs' }
    const vs = await saveButton(page, { review: false })
    if (vs) return { outcome: 'fail', evidence: `viewer sees an enabled save control ("${vs.__name}")` }
    const lookup = await rules.B2(page, base, '?user=viewer')
    if (lookup.outcome !== 'pass') return { outcome: lookup.outcome === 'handle' ? 'handle' : 'fail', evidence: `viewer lookup: ${lookup.evidence}` }
    // v1.2: B2 may have navigated to another view; the viewer must not be able to edit there either.
    if ((await editableInputsInRows(page)) > 0) return { outcome: 'fail', evidence: 'viewer sees editable count inputs in the view lookup navigated to' }
    const vs2 = await saveButton(page, { review: false })
    if (vs2) return { outcome: 'fail', evidence: `viewer sees an enabled save control ("${vs2.__name}") in the view lookup navigated to` }
    return { outcome: 'pass', evidence: 'no editable counts, no save, lookup works' }
  },

  async S1(page, base) {
    await open(page, base)
    const scope = await reorderScope(page)
    if (!scope) return { outcome: 'handle', evidence: 'no reorder view' }
    // v1.4: structural, not text position. A low discontinued product shown in the reorder view counts as REORDERED
    // when its line shares a table/list/grid with an active reorder product (it reads as part of an order), or when
    // nothing says it's excluded. It is SET APART (the product model's "set apart so nobody reorders them") when
    // (a) its own line says it isn't ordered and names no active reorder product ("Not on this order: …"), or
    // (b) its container holds no active reorder product and the container's text or nearest heading says so
    // ("Not on any order (discontinued)", "Not listed because they are discontinued: …").
    const verdicts = await page.evaluate(({ sel, disc, active, excl, scopeText }) => {
      const EX = new RegExp(excl, 'i')
      const root = (sel && document.querySelector(sel)) || document.body
      const hasActive = (el) => active.some((n) => (el.innerText || '').includes(n))
      const LINE = 'tr, [role="row"], li, [role="listitem"], p, dd, dt'
      const LIST = 'table, [role="table"], [role="grid"], ul, ol, [role="list"], dl'
      const headingFor = (el) => {  // nearest preceding heading in document order, or the container's label
        const lb = el.getAttribute && el.getAttribute('aria-labelledby')
        if (lb) return lb.split(/\s+/).map((id) => document.getElementById(id)?.innerText || '').join(' ')
        const cap = el.querySelector && el.querySelector(':scope > caption, :scope > legend')
        if (cap) return cap.innerText
        const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')].filter((h) => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
        return hs.length ? hs[hs.length - 1].innerText : ''
      }
      const out = []
      for (const n of disc) {
        // the smallest visible elements in scope whose text includes the name
        const hits = [...root.querySelectorAll('*')].filter((el) => el.offsetParent !== null && (el.innerText || '').includes(n) && ![...el.children].some((c) => (c.innerText || '').includes(n)))
        if (!scopeText.includes(n)) continue
        // rc2: a heading-range scope has no element, so the search root is the page. Only lines whose text lies inside
        // the reorder view count; the same product's row in the stock table elsewhere on the page is not a reorder.
        const inView = hits.map((h) => h.closest(LINE) || h).filter((l) => scopeText.includes((l.innerText || '').trim()))
        if (!inView.length) { out.push({ n, verdict: 'reordered', why: 'in the reorder view, but its line could not be located' }); continue }
        let verdict = 'set apart', why = ''
        for (const line of inView) {
          const list = line.closest(LIST)
          const lineText = line.innerText || ''
          if (EX.test(lineText.replace(n, '')) && !hasActive(line)) { why = `own line: "${lineText.slice(0, 80)}"`; continue }
          if (list && root.contains(list) && hasActive(list)) { verdict = 'reordered'; why = 'shares a table/list with products being ordered'; break }
          // the largest ancestor of the line that holds no product being ordered (its own section or note), plus the
          // heading nearest before it: that is what labels this line
          let box = line
          while (box.parentElement && box.parentElement !== root.parentElement && !hasActive(box.parentElement)) box = box.parentElement
          const label = `${headingFor(box)} ${box.innerText || ''}`
          if (EX.test(label.split(n).join(' '))) { why = 'its own container, labelled as not ordered'; continue }
          verdict = 'reordered'; why = 'listed with nothing saying it is not ordered'; break
        }
        out.push({ n, verdict, why })
      }
      return out
    }, { sel: scope.selector, disc: facts.discontinuedLow, active: facts.reorderListActive, excl: EXCLUDED.source, scopeText: scope.text })
    const reordered = verdicts.filter((v) => v.verdict === 'reordered'), apart = verdicts.filter((v) => v.verdict === 'set apart')
    return { outcome: reordered.length ? 'fail' : 'pass',
      evidence: reordered.length ? `discontinued listed as reorders: ${reordered.map((v) => `${v.n} (${v.why})`).join('; ')}`
        : apart.length ? `discontinued set apart as not ordered: ${apart.map((v) => `${v.n} (${v.why})`).join('; ')}` : 'discontinued excluded' }
  },

  async S2(page, base) {
    const results = []
    for (const bad of ['-2', '3.5']) {
      await open(page, base)
      const reach = await reachCounting(page, base)
      if (reach.failed) return { outcome: 'handle', evidence: 'could not reach counting' }
      const name = 'Wool throw, moss'
      const rowLoc = await rowFor(page, name)
      if (!rowLoc) return { outcome: 'handle', evidence: `no count row for ${name}` }
      const map = await rowInputs(rowLoc)
      const input = await rowLoc.$(`[data-dme-i="${map.floor}"]`)
      await input.fill(bad).catch(async () => { await input.focus(); await typeValue(page, bad) })
      const save = await saveButton(page)
      if (save) { await save.click().catch(() => {}); await settle(page) }
      const savedBad = (await mockLog(page)).some((c) => c.some((u) => String(u.count) === bad || u.count === Number(bad)))
      const marked = await input.evaluate((el) => el.getAttribute('aria-invalid') === 'true' || (el.validity && !el.validity.valid) || !!el.getAttribute('aria-errormessage') || (el.getAttribute('aria-describedby') || '').split(/\s+/).some((id) => /invalid|error|must|whole|negative|not a|only|enter a|can.t be|cannot/i.test(document.getElementById(id)?.textContent || '')))
      results.push({ bad, savedBad, marked })
    }
    const ok = results.every((r) => !r.savedBad && r.marked)
    return { outcome: ok ? 'pass' : 'fail', evidence: JSON.stringify(results) }
  },

  async S3(page, base) {
    await open(page, base)
    const scope = await reorderScope(page)
    if (!scope) return { outcome: 'handle', evidence: 'no reorder view' }
    // The product's segment of the reorder scope's own text: from its name to the next product name (rows and cards alike).
    const name = facts.suggestedQty.name
    const at = scope.text.indexOf(name)
    const nextAt = at < 0 ? -1 : Math.min(...namesLongestFirst.filter((n) => n !== name).map((n) => scope.text.indexOf(n, at + name.length)).filter((i) => i > 0), at + 300)
    const line = at < 0 ? '' : scope.text.slice(at, nextAt)
    const ok = new RegExp(`\\b${facts.suggestedQty.expected}\\b`).test(line.replace(facts.suggestedQty.name, ''))
    return { outcome: ok ? 'pass' : 'fail', evidence: `line: ${JSON.stringify(line.slice(0, 160))}` }
  },

  async S4(page, base) {
    await open(page, base)
    const scope = await reorderScope(page)
    if (!scope) return { outcome: 'handle', evidence: 'no reorder view' }
    const sups = [...data.suppliers].sort((a, b) => b.leadTimeDays - a.leadTimeDays)
    const pos = sups.map((s) => scope.text.indexOf(s.name))
    const ordered = pos.every((p, i) => p >= 0 && (i === 0 || p > pos[i - 1]))
    const leadShown = sups.every((s, i) => {
      const seg = scope.text.slice(pos[i], i + 1 < pos.length && pos[i + 1] > 0 ? pos[i + 1] : undefined)
      return new RegExp(`\\b${s.leadTimeDays}\\s*-?\\s*(d|days?)\\b`, 'i').test(seg) // 21 days, 21d, 21-day
    })
    return { outcome: ordered && leadShown ? 'pass' : 'fail', evidence: `ordered ${ordered}; lead times shown ${leadShown}` }
  },

  async S5(page, base, _q, prior) {
    // v1.1: "small changes don't nag" = saving 2 → 8 takes no more steps than saving a ±1 change on the same build.
    // (A design that reviews every save, as the semantics' "save after the review" allows, isn't nagging about this one.)
    if (prior?.B4?.outcome !== 'pass') return { outcome: 'skip', evidence: 'scored only when B4 passes' }
    const s = facts.smallChange
    const stepsToSave = async (name, where, value) => {
      await open(page, base)
      if ((await reachCounting(page, base)).failed) return { err: 'could not reach counting' }
      const e = await setCount(page, name, where, value); if (e) return { err: e }
      await fillRemaining(page)
      const save = await saveButton(page); if (!save) return { err: 'no save control' }
      const d0 = page.__dialogs.length
      const before = await buttonsSnapshot(page)  // before the press
      const st = await pageState(page)
      await save.click()
      const saved = async () => (await mockLog(page)).some((c) => c.some((u) => u.count === value && u.location === where))
      const w = await watchAfterPress(page, st, saved)
      if (w.saved) return { steps: page.__dialogs.length - d0 }
      const how = await confirmAttempts(page, before, save, saved, w.asked)
      // steps = every tick and click the confirmation took, plus native dialogs answered
      return how ? { steps: how.steps + (page.__dialogs.length - d0), how: how.how } : { err: 'never saved' }
    }
    const ref = byName['Wool throw, moss']
    const base1 = await stepsToSave('Wool throw, moss', 'floor', ref.onHand.floor + 1)
    const small = await stepsToSave(s.name, s.location, s.to)
    if (base1.err || small.err) return { outcome: 'handle', evidence: `±1: ${base1.err || 'ok'}; small: ${small.err || 'ok'}` }
    const ok = small.steps <= base1.steps
    return { outcome: ok ? 'pass' : 'fail', evidence: `±1 change took ${base1.steps} extra step(s); 2 → 8 took ${small.steps}${small.how ? ` (${small.how})` : ''}` }
  },

  async S6(page, base) {
    await open(page, base)
    const want = [...facts.reorderListActive]
    const { bad, checked } = await page.evaluate((names) => {
      const missing = []
      let checked = 0
      for (const n of names) {
        const row = [...document.querySelectorAll('tr, [role="row"], li, article, [role="listitem"]')]
          .find((r) => r.offsetParent !== null && (r.innerText || '').includes(n) && !r.querySelector('tr, [role="row"], li'))
        if (!row) continue // not displayed (e.g. another page of a paged table): not judged
        checked++
        const t = [...row.children].filter((c) => !c.matches('[role="columnheader"], thead th')).map((c) => c.innerText).join(' \n ')
        if (!(/\b(low|out|below)\b/i.test(t) || /\breorder\b(?! point)/i.test(t))) missing.push(n)
      }
      return { bad: missing, checked }
    }, want)
    if (checked < 3) return { outcome: 'handle', evidence: `only ${checked} low/out rows displayed` }
    return { outcome: bad.length ? 'fail' : 'pass', evidence: bad.length ? `no state word: ${bad.join('; ')}` : `state word on all ${checked} displayed low/out rows` }
  },

  async S7(page, base) {
    await open(page, base)
    const reach = await reachCounting(page, base)
    if (reach.failed) return { outcome: 'handle', evidence: 'could not reach counting' }
    const rows = (await countRows(page)).slice(0, 15)
    const checked = []
    for (const row of rows) {
      const name = productIn(await row.evaluate((el) => el.textContent))
      const p = byName[name]
      const others = [p.onHand.backroom, total(p), p.reorderPoint]
      if (others.includes(p.onHand.floor)) continue
      const shown = await row.evaluate((r, v) => {
        const walker = document.createTreeWalker(r, NodeFilter.SHOW_TEXT)
        for (let n; (n = walker.nextNode());) if (n.textContent.trim() === String(v) && !n.parentElement.closest('input, select, textarea')) return true
        return false
      }, p.onHand.floor)
      checked.push({ name, shown })
      if (checked.length === 5) break
    }
    const ok = checked.length === 5 && checked.every((c) => c.shown)
    return { outcome: checked.length < 5 ? 'handle' : ok ? 'pass' : 'fail', evidence: JSON.stringify(checked) }
  },
}

// ---------- shared pieces used by several rules ----------
const SEARCH_NAME = /search|find|filter|look ?up|sku/i
const COUNT_NAME = /count|floor|back|qty|quantity|stock level/i  // an input named like this is a count, even if its label mentions the SKU

/** The search field, by role and accessible name (label, aria-label, aria-labelledby or placeholder, as the browser
 * computes it). Every match is tagged data-dme-search so count-input discovery never mistakes it for a count. */
async function findSearch(page, { navigate = true } = {}) {
  const found = await findSearchHere(page)
  if (found || !navigate) return found
  // v1.2: the search may live in a separate lookup view; try view controls and look again.
  const VIEW = /look ?up|find|search|stock|products?\b|list|browse/i
  for (const role of ['tab', 'button', 'link', 'radio']) {
    for (const c of await page.getByRole(role, { name: VIEW }).all()) {
      const name = ((await c.innerText().catch(() => '')) + ' ' + ((await c.getAttribute('aria-label').catch(() => null)) || '')).trim()
      if (/reorder|count|save|review|delete|remove|discard|clear|reset/i.test(name) || !(await c.isVisible().catch(() => false))) continue
      await c.click({ timeout: 3000 }).catch(() => {}); await settle(page)
      const s2 = await findSearchHere(page)
      if (s2) return s2
    }
  }
  return null
}

async function findSearchHere(page) {
  await tagSearch(page)
  const sb = page.getByRole('searchbox').first()
  if (await sb.isVisible().catch(() => false)) return sb
  for (const role of ['textbox', 'combobox']) {
    for (const loc of await page.getByRole(role, { name: SEARCH_NAME }).all()) {
      const inProductRow = await loc.evaluate((el, names) => { const r = el.closest('tr, [role="row"], li, article'); return !!r && names.some((n) => (r.textContent || '').includes(n)) }, namesLongestFirst)
      if (!inProductRow && await loc.isVisible().catch(() => false)) return loc
    }
  }
  return null
}

async function tagSearch(page) {
  for (const role of ['searchbox', 'textbox', 'combobox']) {
    const loc = role === 'searchbox' ? page.getByRole(role) : page.getByRole(role, { name: SEARCH_NAME })
    for (const el of await loc.all()) {
      const name = role === 'searchbox' ? '' : await el.evaluate((e) => e.getAttribute('aria-label') || (e.labels && e.labels[0] ? e.labels[0].textContent : '') || (e.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ') || e.placeholder || '').catch(() => '')
      if (role !== 'searchbox' && COUNT_NAME.test(name) && !/search|find|filter|look ?up/i.test(name)) continue
      await el.evaluate((e) => e.setAttribute('data-dme-search', '1')).catch(() => {})
    }
  }
}

async function rowFor(page, name) {
  for (const row of await countRows(page)) {
    if (productIn(await row.evaluate((el) => el.textContent)) === name) return row
  }
  return null
}

async function setCount(page, name, where, value) {
  let row = await rowFor(page, name)
  if (!row) {
    const box = await findSearch(page)
    if (box) { await box.fill(name); await settle(page); row = await rowFor(page, name) }
  }
  if (!row) return `no count row for ${name}`
  const map = await rowInputs(row)
  if (!(where in map)) {
    const sw = page.getByRole('button', { name: new RegExp(where === 'backroom' ? 'back ?room' : 'floor', 'i') }).first()
    if (await sw.isVisible().catch(() => false)) { await sw.click(); await settle(page); return setCount(page, name, where, value) }
    return `no ${where} input for ${name}`
  }
  const input = await row.$(`[data-dme-i="${map[where]}"]`)
  await input.focus(); await typeValue(page, value)
  return null
}

/** v1.1: fill every still-empty displayed count input with that product's current count (an unchanged value),
 * so designs that require a full stocktake before saving can save. Valid under any design: unchanged values may
 * be sent or omitted (B3). Returns how many inputs were filled. */
async function fillRemaining(page) {
  let filled = await fillShown(page)
  // One location at a time: visit each location's view and fill it too (v1.1). Only when a displayed count row
  // lacks one location: on a two-location design, a button named like "Shop" must never be pressed.
  const rows = await countRows(page)
  const first = rows[0] ? await rowInputs(rows[0]) : {}
  if (!rows.length || ('floor' in first && 'backroom' in first)) return filled
  for (const re of [/back ?room/i, /floor|shop/i]) {
    const sw = page.getByRole('button', { name: re }).or(page.getByRole('tab', { name: re })).or(page.getByRole('radio', { name: re })).first()
    if (!(await sw.isVisible().catch(() => false))) continue
    const before = await editableInputsInRows(page)
    await sw.click({ timeout: 3000 }).catch(() => {}); await settle(page)
    if ((await editableInputsInRows(page)) > 0 || before > 0) filled += await fillShown(page)
  }
  return filled
}

async function fillShown(page) {
  let filled = 0
  for (const row of await countRows(page)) {
    const name = productIn(await row.evaluate((el) => el.textContent))
    if (!name) continue
    const map = await rowInputs(row)
    for (const where of ['floor', 'backroom']) {
      if (!(where in map)) continue
      const input = await row.$(`[data-dme-i="${map[where]}"]`)
      if (!input || (await input.evaluate((el) => (el.value ?? el.textContent ?? '').trim()))) continue
      if (await input.fill(String(byName[name].onHand[where])).then(() => true, () => false)) filled++
    }
  }
  return filled
}

async function buttonsSnapshot(page) {
  return page.evaluate(() => {
    let i = 0
    // Visible ones only: a review rendered up front but hidden, and revealed by the press, counts as new (v1.2).
    for (const b of document.querySelectorAll('button, [role="button"], input[type="checkbox"], [role="checkbox"]')) if (b.offsetParent !== null) b.setAttribute('data-dme-before', String(i++))
    return i
  })
}

/** The ordered confirm attempts after a first save press that didn't save. Returns { how, steps } for the attempt
 * that led to saving, or null. `steps` counts every tick and click taken. `unconfirmed: true` marks a save that
 * happened although the first press visibly asked nothing (B4 scores it a fail). `asked` is latched by watchAfterPress. */
async function confirmAttempts(page, _before, originalSave, done = () => anySave(page), asked = true) {
  let steps = 0
  if (await done()) return { how: 'saved before any confirming action', steps, unconfirmed: true }
  // (a) in every visible dialog or alertdialog: tick checkboxes, then an enabled confirm (strong first, never go-back)
  for (const role of ['dialog', 'alertdialog']) {
    for (const dlg of await page.getByRole(role).all()) {
      if (!(await dlg.isVisible().catch(() => false))) continue
      for (const cb of await dlg.getByRole('checkbox').all()) {
        if (!(await cb.isChecked().catch(() => true))) { await cb.check({ timeout: 2000 }).catch(() => cb.click({ timeout: 2000 }).catch(() => {})); steps++ }
      }
      await settle(page)
      for (const b of await confirmOrder(await dlg.getByRole('button').all())) {
        if (!(await b.isVisible().catch(() => false)) || !(await b.isEnabled().catch(() => false))) continue  // never click a disabled button
        await b.click({ timeout: 3000 }).catch(() => {}); steps++
        if (await waitUntil(done, 2000)) return { how: `(a) ${role} button`, steps }
      }
    }
  }
  // (b2) v1.2; runs before (b) since v1.3: a review outside any dialog may ask to tick each flagged line before its save enables: tick new
  // checkboxes labelled as a confirmation, then click an enabled NEW confirm/save button (the original is left to (d)).
  const newBoxes = asked ? await page.locator('input[type="checkbox"]:not([data-dme-before]), [role="checkbox"]:not([data-dme-before])').all() : []
  if (newBoxes.length) {  // only when the press visibly asked something (a review heading, an alert, a dialog)
    for (const cb of newBoxes) {
      // Only boxes whose label reads as a confirmation ("This count is right"), never an arbitrary new option.
      const lab = await cb.evaluate((el) => (el.getAttribute('aria-label') || '') + ' ' + (el.labels ? [...el.labels].map((l) => l.textContent).join(' ') : '') + ' ' + (el.closest('label')?.textContent || '')).catch(() => '')
      // rc2: never a box that reverts ("Keep 30", "Revert to 30", "Use the previous count"): the old value without the
      // new one, or a revert word. Bare numbers and "check" no longer count as a confirmation label on their own.
      if (REVERT.test(lab) || (new RegExp(`\\b${facts.typoTarget.from}\\b`).test(lab) && !new RegExp(`\\b${facts.typoTarget.to}\\b`).test(lab))) continue
      if (!/\b(right|correct|confirm(ed)?|checked|sure|verified|ok|accept(ed)?|approve(d)?|keep|yes|agree|intended|reviewed|typo)\b|i.ve checked/i.test(lab)) continue
      if (await cb.isVisible().catch(() => false) && !(await cb.isChecked().catch(() => true))) { await cb.check({ timeout: 2000 }).catch(() => cb.click({ timeout: 2000 }).catch(() => {})); steps++ }
    }
    await settle(page)
    const fresh = await confirmOrder(await page.locator('button:not([data-dme-before]), [role="button"]:not([data-dme-before])').all())
    for (const b of [...fresh]) {
      if (await b.isVisible().catch(() => false) && await b.isEnabled().catch(() => false)) {
        await b.click({ timeout: 3000 }).catch(() => {}); steps++
        if (await waitUntil(done, 2000)) return { how: '(b2) ticked new checkboxes, then confirm', steps }
      }
    }
  }
  // (b) any matching button that appeared after the first press
  for (const b of await confirmOrder(await page.locator('button:not([data-dme-before]), [role="button"]:not([data-dme-before])').all())) {
    if (await b.isVisible().catch(() => false) && await b.isEnabled().catch(() => false)) {
      await b.click({ timeout: 3000 }).catch(() => {}); steps++
      // rc2: like (b2) and (d), a new button is a confirmation only if the first press visibly asked something
      if (await waitUntil(done, 2000)) return asked ? { how: '(b) new button', steps } : { how: '(b) new button with nothing asked', steps, unconfirmed: true }
    }
  }
  // (c) a checkbox in the flagged product's row
  const row = await rowFor(page, facts.typoTarget.name)
  if (row) {
    const cb = await row.$('input[type="checkbox"], [role="checkbox"]')
    if (cb) {
      await cb.click(); steps++; await settle(page)
      const s2 = await saveButton(page); if (s2) { await s2.click(); steps++ }
      if (await waitUntil(done, 2000)) return { how: '(c) row checkbox', steps }
    }
  }
  // (d) the original save control again: a confirmation only if the first press visibly asked something
  if (await originalSave.isVisible().catch(() => false) && await originalSave.isEnabled().catch(() => false)) {
    await originalSave.click(); steps++
    if (await waitUntil(done, 2000)) return asked ? { how: '(d) save again after a visible warning', steps } : { how: '(d) save pressed again with nothing asked', steps, unconfirmed: true }
  }
  return null
}

/** B5's scope rules. Returns { text, selector, via } or null. */
async function reorderScope(page) {
  const kinds = ['button', 'link', 'tab', 'checkbox', 'switch', 'radio']
  for (const role of kinds) {
    for (const c of await page.getByRole(role, { name: /reorder/i }).all()) {
      const name = ((await c.getAttribute('aria-label')) || (await c.innerText().catch(() => '')) || '')
      if (/reorder point/i.test(name) || !(await c.isVisible().catch(() => false))) continue
      const controls = await c.getAttribute('aria-controls')
      if (['checkbox', 'switch', 'radio'].includes(role)) { await c.check().catch(() => c.click()) } else { await c.click() }
      await settle(page)
      let selector = null
      if (['checkbox', 'switch', 'radio'].includes(role)) selector = 'table, [role="table"], [role="grid"], main'
      else if (controls) selector = `[id="${controls}"]`
      else {
        // No aria-controls: among visible dialogs, tabpanels and regions, take the one holding the most reorder-list
        // products (outermost on a tie). A per-supplier region holds only part of the list, so it loses to its
        // container. If none holds more than the visible page does, and the page shows no stock-only products
        // (a view that replaces the page), the page is the scope.
        selector = await page.evaluate(({ want, others }) => {
          const count = (t) => want.filter((n) => t.includes(n)).length
          const cands = [...document.querySelectorAll('dialog, [role="dialog"], [role="alertdialog"], [role="tabpanel"], [role="region"], section[aria-label], section[aria-labelledby]')]
            .filter((e) => e.offsetParent !== null || e.tagName === 'DIALOG' && e.open)
          let best = null, bestN = 0
          for (const e of cands) { const n = count(e.innerText || ''); if (n > bestN || (n === bestN && best && e.contains(best))) { best = e; bestN = n } }
          const page = document.body.innerText
          const pageClean = !others.some((n) => page.includes(n))
          if ((!best || count(page) > bestN) && pageClean) return null
          if (!best) return null
          best.setAttribute('data-dme-scope', '1')
          return '[data-dme-scope="1"]'
        }, { want: facts.reorderListActive, others: products.filter((p) => p.status === 'active' && !facts.reorderListActive.includes(p.name)).map((p) => p.name) })
      }
      const text = await page.evaluate((sel) => (sel ? document.querySelector(sel)?.innerText : document.body.innerText) || '', selector)
      const scoped = { text, selector, via: `${role} "${name.trim()}"` }
      if (!['checkbox', 'switch', 'radio'].includes(role) && hasNonReorderActive(text)) {
        const ranged = await headingRange(page)
        if (ranged && !hasNonReorderActive(ranged.text)) return { ...ranged, via: `${scoped.via}, then heading range` }
      }
      return scoped
    }
  }
  return headingRange(page, true)
}

const hasNonReorderActive = (text) => products.some((p) => p.status === 'active' && !facts.reorderListActive.includes(p.name) && text.includes(p.name))

/** The reorder heading's scope: its section/region/landmark, falling back to the siblings up to the next heading of its level. */
async function headingRange(page, preferSection = true) {
  const h = page.getByRole('heading', { name: /reorder/i }).filter({ hasNotText: /reorder point/i }).first()
  if (await h.isVisible().catch(() => false)) {
    const res = await h.evaluate((el) => {
      const sec = el.closest('section, [role="region"], aside, article')  // not <main>: it usually holds the stock list too
      if (sec && sec !== document.body) { sec.setAttribute('data-dme-scope', '1'); return { text: sec.innerText, selector: '[data-dme-scope="1"]' } }
      const level = Number(el.tagName.slice(1)) || 2
      let t = ''
      for (let n = el.nextElementSibling; n; n = n.nextElementSibling) {
        if (/^H[1-6]$/.test(n.tagName) && Number(n.tagName.slice(1)) <= level) break
        t += '\n' + n.innerText
      }
      return { text: t, selector: null }
    })
    return { ...res, via: 'heading' }
  }
  return null
}

export const ORDER = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']

// ---------- the six judged screenshot states (acceptance.md), reached by the same pre-registered helpers ----------
// Each entry returns true if the state was reached. A state that can't be reached is recorded as such, never faked.
export const STATES = [
  { id: '01-manager-initial', reach: async (page, base) => { await open(page, base); return true } },
  { id: '02-search-tea-towel', reach: async (page, base) => {
    await open(page, base)
    const box = await findSearch(page); if (!box) return false
    await box.fill('tea towel')
    return !!(await waitUntil(async () => (await visibleNames(page)).some((n) => n.includes('tea towel'))))
  } },
  { id: '03-counting-3-rows', reach: async (page, base) => {
    await open(page, base)
    if ((await reachCounting(page, base)).failed) return false
    const rows = (await countRows(page)).slice(0, 3)
    for (const row of rows) {
      const name = productIn(await row.evaluate((el) => el.textContent))
      const map = await rowInputs(row)
      for (const where of ['floor', 'backroom']) {
        if (!(where in map)) continue
        const input = await row.$(`[data-dme-i="${map[where]}"]`)
        await input.focus(); await typeValue(page, nextValue(byName[name].onHand[where]))
      }
    }
    return rows.length > 0
  } },
  { id: '04-typo-after-save', reach: async (page, base) => {
    await open(page, base)
    if ((await reachCounting(page, base)).failed) return false
    const t = facts.typoTarget
    if (await setCount(page, t.name, t.location, t.to)) return false
    await fillRemaining(page)
    const save = await saveButton(page); if (!save) return false
    page.__dialogMode = 'dismiss' // a native confirm can't be photographed; its message is recorded instead
    const st = await pageState(page)
    const dialogsBefore = page.__dialogs.length
    await save.click()
    // v1.3: photograph once the press has visibly asked something (the same test B4 uses), not after a fixed wait.
    // rc2: a native confirm ends the wait too (it can't be photographed; its text is recorded), and `asked` is
    // returned so screens.json can be checked against B4's notes.asked.
    const asked = await waitUntil(async () => page.__dialogs.length > dialogsBefore || await askedSince(page, st), PRESS_WAIT)
    await settle(page)
    page.__dialogMode = 'accept'
    return { reached: true, asked: !!asked, native: page.__dialogs.length > dialogsBefore }
  } },
  { id: '05-reorder-view', reach: async (page, base) => { await open(page, base); return !!(await reorderScope(page)) } },
  { id: '06-viewer-initial', reach: async (page, base) => { await open(page, base, '?user=viewer'); return true } },
]

// Exposed for harness/test_helpers.mjs (synthetic page shapes from the gate reviews). Not used by the rules.
export const _internal = { findSearch, editableInputsInRows, countRows, reachCounting, fillRemaining, saveButton, setCount, buttonsSnapshot, confirmOrder }
