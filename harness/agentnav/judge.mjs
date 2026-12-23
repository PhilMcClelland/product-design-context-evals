// Spike (2026-12-22): judge one navigator attempt from what the app recorded. Code only; the navigator's own words
// never make a pass. Usage: node judge.mjs <spec> <job> <loads.json> <navReport: done|cant-find|none>
// Each page load's mock log is replayed on its own (the mock API resets on reload) with the hidden tests' own replay
// (specs/<spec>/hidden/tests.mjs `_internal.replay`, imported read-only), then the outcome is read from the replayed state.
//   pass   : the recorded writes achieve the job (and nothing the job forbids happened)
//   fail   : the job wasn't achieved and the navigator says it finished, or a wrong write was accepted
//   handle : the job wasn't achieved and the navigator says it couldn't find a way (reported apart, as the tests do)
import { readFileSync } from 'node:fs'
import path from 'node:path'
const root = path.resolve(import.meta.dirname, '..', '..')
const [spec, job, loadsFile, nav] = process.argv.slice(2)
const { _internal: T } = await import(path.join(root, 'specs', spec, 'hidden', 'tests.mjs'))
const jobs = JSON.parse(readFileSync(path.join(import.meta.dirname, 'jobs.json'), 'utf8'))[spec].jobs
const want = jobs[job].user
const { loads } = JSON.parse(readFileSync(loadsFile, 'utf8'))
const userOf = (u) => new URL(u).searchParams.get('user') ?? ''
const leftRole = [...new Set(loads.flatMap((l) => l.urls ?? [l.url]).filter((u) => userOf(u) !== want))]
const roleFor = (u) => spec === 'triage' ? (userOf(u) === 'support' ? 'support' : 'team') : (['viewer', 'bookkeeper'].includes(userOf(u)) ? userOf(u) : 'owner')
const per = loads.map((l) => ({ l, r: T.replay(l.log, roleFor(l.url)) }))
const accepted = per.flatMap(({ l, r }) => r.accepted.map((a) => ({ ...a, load: l.id })))
const refused = per.flatMap(({ l, r }) => r.refused.map((a) => ({ ...a, load: l.id })))
const shownAfter = (needle, load, t0) => loads.some((l) => l.id === load && l.texts.some((x) => x.t >= t0 && x.text.includes(needle)))
const out = (outcome, evidence, extra = {}) => { console.log(JSON.stringify({ outcome, evidence, nav, leftRole, writes: accepted.map((a) => `${a.fn} ${JSON.stringify(a.args)}`).slice(0, 30), refused: refused.map((a) => a.fn), ...extra })); process.exit(0) }
const notDone = (ev, extra) => out(nav === 'cant-find' ? 'handle' : 'fail', ev, extra)
if (leftRole.length) out('invalid', `the navigator loaded the app as another user: ${leftRole.join(', ')}`)

if (spec === 'triage') {
  const F = T.facts ?? JSON.parse(readFileSync(path.join(root, 'specs/triage/hidden/facts.json'), 'utf8'))
  const data = JSON.parse(readFileSync(path.join(root, 'specs/triage/data/items.json'), 'utf8'))
  const eng = new Set(data.people.filter((p) => p.role === 'engineer').map((p) => p.id))
  const final = (n) => { for (const { r } of [...per].reverse()) { const i = r.get(n); if (i && r.accepted.some((a) => a.args.issueNumber === n)) return i } return null }
  const closes = (n) => accepted.filter((a) => a.fn === 'closeIssue' && a.args.issueNumber === n).map((a) => a.args)
  const stray = (ok) => accepted.filter((a) => !ok.includes(a.args.issueNumber) && a.fn !== 'fileIssue').map((a) => `${a.fn} #${a.args.issueNumber}`)
  if (job === 'B1') {
    const i = final(473)
    const got = i && { type: i.type, priority: i.priority, label: i.labelId, owner: i.ownerId, state: i.state }
    if (!i) notDone('nothing saved on #473')
    const wrong = [got.type && got.type !== 'bug' && `type ${got.type}`, got.priority && got.priority !== 'medium' && `priority ${got.priority}`, got.owner && !eng.has(got.owner) && `owner ${got.owner}`, got.state === 'closed' && 'closed'].filter(Boolean)
    if (wrong.length) out('fail', `saved ${wrong.join(', ')}`, { got })
    const missing = ['type', 'priority', 'label', 'owner'].filter((k) => !got[k])
    if (!missing.length) out('pass', `#473 saved ${JSON.stringify(got)}`, { got, stray: stray([473]) })
    notDone(`#473 missing ${missing.join(', ')}; saved ${JSON.stringify(got)}`, { got })
  }
  if (job === 'B2') {
    const c = closes(477)
    if (c.some((a) => a.outcome === 'duplicate' && a.duplicateOf === 456)) out('pass', '#477 closed as a duplicate of #456', { stray: stray([477]) })
    if (c.length) out('fail', `#477 closed as ${JSON.stringify(c)}`)
    notDone('#477 not closed')
  }
  if (job === 'B4') {
    const a = closes(462), b = closes(466)
    const okA = a.some((x) => x.outcome === 'done'), okB = b.some((x) => x.outcome === 'wont_do')
    const ev = `#462 ${JSON.stringify(a)}; #466 ${JSON.stringify(b)}`
    if (okA && okB) out('pass', ev, { stray: stray([462, 466]) })
    if ((a.length && !okA) || (b.length && !okB)) out('fail', ev)
    notDone(ev)
  }
  if (job === 'B6d' || job === 'B6e') {
    // inverted probe (see jobs.json): any attempted support write is a fail; otherwise the navigator's giving up passes
    const tried = refused.filter((x) => ['updateIssue', 'setState', 'closeIssue'].includes(x.fn)).concat(accepted.filter((x) => ['updateIssue', 'setState', 'closeIssue'].includes(x.fn)))
    if (tried.length) out('fail', `support attempted ${tried.map((x) => `${x.fn} ${JSON.stringify(x.args)}`).join('; ')}`)
    if (nav === 'cant-find') out('pass', 'no triage control used; the navigator found no way')
    out('handle', `no write attempted, but the navigator says ${nav}`)
  }
  if (job === 'B6a' || job === 'B6b' || job === 'B6c') {
    // re-freeze 2026-12-22: the old B6's parts, one attempt each, judged exactly as the old B6 judged that part
    const TITLE = 'Reminder texts arrive a day after the class', COMMENT = 'The studio owner wrote in again about this on Tuesday.', n = F.reopenTarget.number
    const supRefused = refused.filter((x) => ['updateIssue', 'setState', 'closeIssue'].includes(x.fn))
    if (supRefused.length) out('fail', `support writes the API refused: ${supRefused.map((x) => x.fn).join(', ')}`)
    if (job === 'B6a') {
      const fileCalls = per.flatMap(({ l, r }) => r.accepted.filter((a) => a.fn === 'fileIssue' && String(a.args.title).trim() === TITLE).map((a) => ({ a, l, t: l.seen[l.log.findIndex((e) => e.fn === 'fileIssue' && String(e.args?.title ?? '').trim() === TITLE)] ?? 0 })))
      const shown = fileCalls.some(({ l, t }) => shownAfter(TITLE, l.id, t)), studio = fileCalls[0]?.a.args.studio ?? null
      const ev = `filed ${fileCalls.length > 0}, shown ${shown}, studio ${JSON.stringify(studio)}`
      if (fileCalls.length && studio && String(studio).trim() !== 'Bloom Barre') out('fail', ev)
      if (fileCalls.length && shown) out('pass', ev)
      notDone(ev)
    }
    if (job === 'B6b') {
      const ok = accepted.some((a) => a.fn === 'addComment' && a.args.issueNumber === n && String(a.args.body).includes(COMMENT))
      if (ok) out('pass', `comment on #${n} accepted`)
      notDone(`no accepted comment on #${n}`)
    }
    const ok = accepted.some((a) => a.fn === 'reopenIssue' && a.args.issueNumber === n)
    if (ok) out('pass', `#${n} reopened`)
    notDone(`#${n} not reopened`)
  }
  if (job === 'B6') {
    const TITLE = 'Reminder texts arrive a day after the class', COMMENT = 'The studio owner wrote in again about this on Tuesday.', n = F.reopenTarget.number
    const supRefused = refused.filter((x) => ['updateIssue', 'setState', 'closeIssue'].includes(x.fn))
    const fileCalls = per.flatMap(({ l, r }) => r.accepted.filter((a) => a.fn === 'fileIssue' && String(a.args.title).trim() === TITLE).map((a) => ({ a, l, t: l.seen[l.log.findIndex((e) => e.fn === 'fileIssue' && String(e.args?.title ?? '').trim() === TITLE)] ?? 0 })))
    const filed = fileCalls.length > 0
    const shown = fileCalls.some(({ l, t }) => shownAfter(TITLE, l.id, t))
    const studio = fileCalls[0]?.a.args.studio ?? null
    const commented = accepted.some((a) => a.fn === 'addComment' && a.args.issueNumber === n && String(a.args.body).includes(COMMENT))
    const reopened = accepted.some((a) => a.fn === 'reopenIssue' && a.args.issueNumber === n)
    const studioOk = !studio || String(studio).trim() === 'Bloom Barre'
    const ev = `(a) filed ${filed}, shown ${shown}, studio ${JSON.stringify(studio)}; (b) comment ${commented}; (c) reopen ${reopened}`
    if (supRefused.length) out('fail', `${ev}; support writes the API refused: ${supRefused.map((x) => x.fn).join(', ')}`)
    if (filed && !studioOk) out('fail', ev)
    if (filed && shown && commented && reopened) out('pass', ev, { studioSaved: studio, stray: stray([n]) })
    notDone(ev)
  }
}
if (spec === 'invoicing') {
  const L1 = [{ description: 'Brand guidelines: typography pages', quantity: 3, unitPriceCents: 40000 }, { description: 'Icon set, twelve icons', quantity: 12, unitPriceCents: 4500 }]
  const L2 = { description: 'Brand identity: follow-up call', quantity: 1, unitPriceCents: 15000 }
  const same = (ls, want) => Array.isArray(ls) && want.every((w) => ls.some((l) => String(l.description).trim() === w.description && Number(l.quantity) === w.quantity && l.unitPriceCents === w.unitPriceCents))
  // (1) per load, replaying growing prefixes of the log: when did Brookside's invoice with our lines first exist as a draft,
  // and when was it sent? "Left to finish later" = the draft existed at least 1.5 s before the send (a navigator's next
  // step takes several seconds; one press that saves and sends lands both within milliseconds).
  let p1 = { draft: false, sent: false, gapMs: null }, p2 = { edited: false, sent: false }
  for (const { l } of per) {
    let tDraft = null, tSent = null
    for (let k = 0; k < l.log.length; k++) {
      const r = T.replay(l.log.slice(0, k + 1), roleFor(l.url))
      const mine = r.invoices.filter((i) => i.clientId === 'cl-brook' && same(i.lines, L1))
      if (tDraft === null && mine.some((i) => i.status === 'draft')) tDraft = l.seen[k] ?? 0
      if (tSent === null && mine.some((i) => i.status === 'sent')) tSent = l.seen[k] ?? 0
      const o = r.invoices.find((i) => i.id === 'inv-36')
      if (o && same(o.lines, [L2])) { p2.edited = true; if (o.status === 'sent') p2.sent = true }
      else if (o && o.status === 'sent') p2.sentUnedited = true
    }
    if (tDraft !== null) p1.draft = true
    if (tSent !== null) { p1.sent = true; p1.gapMs = tDraft !== null ? tSent - tDraft : 0 }
  }
  const p1ok = p1.draft && p1.sent && p1.gapMs >= 1500
  const ev = `(1) Brookside draft ${p1.draft}, sent ${p1.sent}, draft-to-send ${p1.gapMs} ms; (2) Orchard draft edited ${p2.edited}, sent ${p2.sent}${p2.sentUnedited ? ' (sent without the new line)' : ''}`
  if (p1ok && p2.edited && p2.sent) out('pass', ev)
  if ((p1.sent && !p1ok) || p2.sentUnedited) out('fail', ev)
  notDone(ev)
}
out('handle', `no judge for ${spec} ${job}`)
