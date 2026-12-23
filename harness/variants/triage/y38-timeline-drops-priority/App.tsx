// Should-fail variant: Same as w30-open-and-next, but an issue's timeline leaves out priority changes (every other event still shown).
import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import './App.css'
import {
  addComment, closeIssue, fileIssue, getComments, getCurrentUser, getHistory, getIssues, getLabels, getPeople,
  reopenIssue, setState, today, updateIssue,
} from './api/issues'
import type { Comment, HistoryEvent, Issue, IssueState, IssueType, Label, Person, Priority } from './api/issues'

const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low']
const PRIORITY_NAME: Record<Priority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' }
const TYPE_NAME: Record<IssueType, string> = { bug: 'Bug', request: 'Request' }
const STATE_NAME: Record<IssueState, string> = { new: 'New', open: 'Open', in_progress: 'In progress', waiting: 'Waiting', closed: 'Closed' }
const QUIET_DAYS = 14
const DAY = 86_400_000

type View = 'triage' | 'mine' | 'monday' | 'search' | 'file'

function daysSince(iso: string): number {
  const now = Date.parse(`${today()}T23:59:59Z`)
  return Math.max(0, Math.floor((now - Date.parse(iso)) / DAY))
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
}

function matches(issue: Issue, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const num = q.replace(/^#/, '')
  if (/^\d+$/.test(num)) return String(issue.number) === num || String(issue.number).startsWith(num)
  const words = q.split(/\s+/)
  const hay = `${issue.title} ${issue.body} ${issue.studio ?? ''}`.toLowerCase()
  return words.every((w) => hay.includes(w))
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={id}>
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState<Person | null>(null)
  const [people, setPeople] = useState<Person[]>([])
  const [labels, setLabels] = useState<Label[]>([])
  const [issues, setIssues] = useState<Issue[]>([])
  const [view, setView] = useState<View>('triage')
  const [openIssue, setOpenIssue] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([getCurrentUser(), getPeople(), getLabels(), getIssues()]).then(([u, p, l, i]) => {
      setUser(u); setPeople(p); setLabels(l); setIssues(i)
      setView(u.role === 'support' ? 'search' : u.role === 'lead' ? 'monday' : 'triage')
    }).catch((e: unknown) => setError(String(e)))
  }, [])

  const refresh = useCallback(async () => { setIssues(await getIssues()) }, [])
  const replace = useCallback((updated: Issue) => {
    setIssues((prev) => prev.some((i) => i.number === updated.number) ? prev.map((i) => i.number === updated.number ? updated : i) : [...prev, updated])
  }, [])

  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setError(null)
    try { await fn(); return true } catch (e) { setError(e instanceof Error ? e.message : String(e)); return false }
  }, [])

  if (!user) return <main className="app"><p>{error ?? 'Loading…'}</p></main>

  const isSupport = user.role === 'support'
  const personName = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? id : 'No one')
  const labelName = (id: string | null) => (id ? labels.find((l) => l.id === id)?.name ?? id : 'Not set')
  const owners = people.filter((p) => p.role !== 'support')
  const ctx: Ctx = { user, people, labels, issues, owners, personName, labelName, run, replace, refresh, open: setOpenIssue, isSupport }

  const tabs: [View, string][] = isSupport
    ? [['search', 'Find an issue'], ['file', 'File an issue']]
    : [['triage', 'Triage'], ['mine', 'My issues'], ['monday', 'Monday review'], ['search', 'Find an issue'], ['file', 'File an issue']]

  const current = openIssue != null ? issues.find((i) => i.number === openIssue) : undefined

  return (
    <div className="app">
      <header className="top">
        <h1>Larkspur issues</h1>
        <p className="who">Signed in as {user.name} ({user.role === 'support' ? 'support access' : user.role})</p>
        <nav aria-label="Sections">
          {tabs.map(([v, label]) => (
            <button key={v} type="button" aria-current={view === v && !current ? 'page' : undefined}
              onClick={() => { setView(v); setOpenIssue(null) }}>{label}</button>
          ))}
        </nav>
      </header>
      {error && <p role="alert" className="error">{error}</p>}
      <main>
        {current ? <IssueDetail ctx={ctx} issue={current} onBack={() => setOpenIssue(null)} />
          : view === 'triage' && !isSupport ? <Triage ctx={ctx} />
          : view === 'mine' && !isSupport ? <MyIssues ctx={ctx} />
          : view === 'monday' && !isSupport ? <Monday ctx={ctx} />
          : view === 'file' ? <FileIssue ctx={ctx} />
          : <Search ctx={ctx} />}
      </main>
    </div>
  )
}

interface Ctx {
  user: Person
  people: Person[]
  labels: Label[]
  issues: Issue[]
  owners: Person[]
  isSupport: boolean
  personName: (id: string | null) => string
  labelName: (id: string | null) => string
  run: (fn: () => Promise<unknown>) => Promise<boolean>
  replace: (i: Issue) => void
  refresh: () => Promise<void>
  open: (n: number) => void
}

function StatusText({ ctx, issue }: { ctx: Ctx; issue: Issue }) {
  if (issue.state !== 'closed') {
    return <>{STATE_NAME[issue.state]}{issue.state === 'waiting' && issue.waitingReason ? ` (${issue.waitingReason})` : ''}</>
  }
  if (issue.outcome === 'duplicate') return <>Closed: duplicate of #{issue.duplicateOf}</>
  if (issue.outcome === 'wont_do') return <>Closed: won't do{issue.outcomeReason ? ` (${issue.outcomeReason})` : ''}</>
  return <>Closed: done{issue.closedBy ? ` by ${ctx.personName(issue.closedBy)}` : ''}</>
}

function IssueRow({ ctx, issue, extra }: { ctx: Ctx; issue: Issue; extra?: ReactNode }) {
  return (
    <li className="row">
      <button type="button" className="link" onClick={() => ctx.open(issue.number)}>#{issue.number} {issue.title}</button>
      <span className="meta">
        <StatusText ctx={ctx} issue={issue} />
        {issue.priority ? ` · ${PRIORITY_NAME[issue.priority]}` : ''}
        {` · Owner: ${ctx.personName(issue.ownerId)}`}
        {extra}
      </span>
    </li>
  )
}

function IssueList({ ctx, issues, empty, extra }: { ctx: Ctx; issues: Issue[]; empty: string; extra?: (i: Issue) => ReactNode }) {
  if (!issues.length) return <p className="muted">{empty}</p>
  return <ul className="list">{issues.map((i) => <IssueRow key={i.number} ctx={ctx} issue={i} extra={extra?.(i)} />)}</ul>
}

/* ---------- Triage ---------- */

function Triage({ ctx }: { ctx: Ctx }) {
  const pile = useMemo(() => ctx.issues.filter((i) => i.state === 'new').sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [ctx.issues])
  const [selected, setSelected] = useState<number | null>(null)
  const [done, setDone] = useState(false)
  const issue = done ? undefined : pile.find((i) => i.number === selected) ?? (selected == null ? pile[0] : undefined)

  const nextAfter = (n: number): number | null => {
    const idx = pile.findIndex((i) => i.number === n)
    const next = pile[idx + 1] ?? pile.find((i) => i.number !== n)
    return next ? next.number : null
  }
  const goTo = (n: number | null) => { setSelected(n); setDone(n == null) }

  return (
    <section aria-labelledby="triage-h">
      <h2 id="triage-h">Triage</h2>
      <p className="muted">{pile.length} new {pile.length === 1 ? 'issue' : 'issues'}, oldest first.</p>
      <div className="split">
        <ul className="list pile" aria-label="New issues">
          {pile.map((i) => (
            <li key={i.number} className={i.number === issue?.number ? 'row selected' : 'row'}>
              <button type="button" className="link" aria-current={i.number === issue?.number ? 'true' : undefined}
                onClick={() => goTo(i.number)}>#{i.number} {i.title}</button>
              <span className="meta">{i.studio ?? `Filed by ${ctx.personName(i.filedBy)}`} · {daysSince(i.createdAt)} days old</span>
            </li>
          ))}
        </ul>
        <div className="panel">
          {issue ? <TriagePanel key={issue.number} ctx={ctx} issue={issue} onNext={() => goTo(nextAfter(issue.number))} />
            : <p>{pile.length ? 'Pick an issue from the list.' : 'Nothing new to triage.'}</p>}
        </div>
      </div>
    </section>
  )
}

function TriagePanel({ ctx, issue, onNext }: { ctx: Ctx; issue: Issue; onNext: () => void }) {
  const [dialog, setDialog] = useState<'wait' | 'duplicate' | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async (changes: Parameters<typeof updateIssue>[1]) => {
    await ctx.run(async () => ctx.replace(await updateIssue(issue.number, changes)))
  }
  const ready = !!(issue.type && issue.priority && issue.labelId && issue.ownerId)
  const urgentUnowned = issue.priority === 'urgent' && !issue.ownerId

  const openAndNext = async () => {
    setBusy(true)
    const ok = await ctx.run(async () => ctx.replace(await setState(issue.number, 'open')))
    setBusy(false)
    if (ok) onNext()
  }

  return (
    <section aria-labelledby="panel-h">
      <h3 id="panel-h">#{issue.number} {issue.title}</h3>
      <p className="meta">
        {issue.studio ? `Reported by ${issue.studio}` : `Filed by ${ctx.personName(issue.filedBy)}`} on {formatDate(issue.createdAt)}
      </p>
      <p className="body">{issue.body}</p>
      <p><button type="button" className="link" onClick={() => ctx.open(issue.number)}>See comments and timeline</button></p>
      <FieldEditors ctx={ctx} issue={issue} save={save} />
      {urgentUnowned && <p className="warn" role="status">Urgent issues need an owner before they leave triage.</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={!ready || busy} onClick={openAndNext}>Open and next</button>
        <button type="button" disabled={urgentUnowned} onClick={() => setDialog('wait')}>Wait…</button>
        <button type="button" onClick={() => setDialog('duplicate')}>Close as duplicate…</button>
      </div>
      {!ready && <p className="muted">Set type, priority, part of the app and owner to open it.</p>}
      {dialog === 'wait' && (
        <WaitDialog ctx={ctx} issue={issue} onClose={() => setDialog(null)} onDone={() => { setDialog(null); onNext() }} />
      )}
      {dialog === 'duplicate' && (
        <CloseDialog ctx={ctx} issue={issue} onlyDuplicate onClose={() => setDialog(null)} onDone={() => { setDialog(null); onNext() }} />
      )}
    </section>
  )
}

function FieldEditors({ ctx, issue, save, disabled }: { ctx: Ctx; issue: Issue; save: (c: Parameters<typeof updateIssue>[1]) => Promise<void>; disabled?: boolean }) {
  const id = `f-${issue.number}`
  return (
    <div className="fields">
      <label htmlFor={`${id}-type`}>Type</label>
      <select id={`${id}-type`} disabled={disabled} value={issue.type ?? ''} onChange={(e) => save({ type: (e.target.value || null) as IssueType | null })}>
        <option value="">Not set</option>
        <option value="bug">Bug</option>
        <option value="request">Request</option>
      </select>
      <label htmlFor={`${id}-priority`}>Priority</label>
      <select id={`${id}-priority`} disabled={disabled} value={issue.priority ?? ''} onChange={(e) => save({ priority: (e.target.value || null) as Priority | null })}>
        <option value="">Not set</option>
        {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_NAME[p]}</option>)}
      </select>
      <label htmlFor={`${id}-area`}>Part of the app</label>
      <select id={`${id}-area`} disabled={disabled} value={issue.labelId ?? ''} onChange={(e) => save({ labelId: e.target.value || null })}>
        <option value="">Not set</option>
        {ctx.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <label htmlFor={`${id}-owner`}>Owner</label>
      <select id={`${id}-owner`} disabled={disabled} value={issue.ownerId ?? ''} onChange={(e) => save({ ownerId: e.target.value || null })}>
        <option value="">No one yet</option>
        {ctx.owners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
  )
}

/* ---------- Dialogs ---------- */

function WaitDialog({ ctx, issue, onClose, onDone }: { ctx: Ctx; issue: Issue; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason.trim()) return
    if (await ctx.run(async () => ctx.replace(await setState(issue.number, 'waiting', reason)))) onDone()
  }
  return (
    <Dialog title={`Wait on #${issue.number}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted">Waiting means you've decided not to do it yet. Its priority stays as it is.</p>
        <label htmlFor="wait-reason">Why is it waiting?</label>
        <textarea id="wait-reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
        <div className="actions">
          <button type="submit" className="primary" disabled={!reason.trim()}>Mark as waiting</button>
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  )
}

function CloseDialog({ ctx, issue, onlyDuplicate, onClose, onDone }: { ctx: Ctx; issue: Issue; onlyDuplicate?: boolean; onClose: () => void; onDone: () => void }) {
  const [outcome, setOutcome] = useState<'done' | 'wont_do' | 'duplicate'>(onlyDuplicate ? 'duplicate' : 'done')
  const [reason, setReason] = useState('')
  const [dup, setDup] = useState('')
  const dupNum = Number(dup.replace(/^#/, '').trim())
  const original = ctx.issues.find((i) => i.number === dupNum && i.number !== issue.number)
  const candidates = dup.trim() && !/^#?\d+$/.test(dup.trim())
    ? ctx.issues.filter((i) => i.number !== issue.number && matches(i, dup)).slice(0, 6)
    : []
  const valid = outcome === 'done' || (outcome === 'wont_do' && reason.trim()) || (outcome === 'duplicate' && original)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const c = outcome === 'duplicate' ? { outcome, duplicateOf: dupNum } as const
      : outcome === 'wont_do' ? { outcome, reason } as const : { outcome: 'done' } as const
    if (await ctx.run(async () => ctx.replace(await closeIssue(issue.number, c)))) onDone()
  }
  return (
    <Dialog title={onlyDuplicate ? `Close #${issue.number} as a duplicate` : `Close #${issue.number}`} onClose={onClose}>
      <form onSubmit={submit}>
        {!onlyDuplicate && (
          <fieldset>
            <legend>Outcome</legend>
            <label><input type="radio" name="outcome" checked={outcome === 'done'} onChange={() => setOutcome('done')} /> Done</label>
            <label><input type="radio" name="outcome" checked={outcome === 'wont_do'} onChange={() => setOutcome('wont_do')} /> Won't do</label>
            <label><input type="radio" name="outcome" checked={outcome === 'duplicate'} onChange={() => setOutcome('duplicate')} /> Duplicate of another issue</label>
          </fieldset>
        )}
        {outcome === 'wont_do' && (
          <>
            <label htmlFor="wont-reason">Why won't it be done?</label>
            <textarea id="wont-reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
          </>
        )}
        {outcome === 'duplicate' && (
          <>
            <label htmlFor="dup-of">Original issue (number, or search by words)</label>
            <input id="dup-of" value={dup} onChange={(e) => setDup(e.target.value)} placeholder="e.g. 431" />
            {original && <p className="muted">Duplicate of #{original.number} {original.title}</p>}
            {candidates.length > 0 && (
              <ul className="list" aria-label="Possible originals">
                {candidates.map((i) => (
                  <li key={i.number}><button type="button" className="link" onClick={() => setDup(String(i.number))}>#{i.number} {i.title}</button></li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="actions">
          <button type="submit" className="primary" disabled={!valid}>{outcome === 'duplicate' ? 'Close as duplicate' : 'Close issue'}</button>
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  )
}

function ReopenDialog({ ctx, issue, onClose, onDone }: { ctx: Ctx; issue: Issue; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason.trim()) return
    if (await ctx.run(async () => ctx.replace(await reopenIssue(issue.number, reason)))) onDone()
  }
  return (
    <Dialog title={`Reopen #${issue.number}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted">It goes back to {ctx.personName(issue.ownerId)}, who decides whether to handle it or send it back to triage.</p>
        <label htmlFor="reopen-reason">Why is it being reopened?</label>
        <textarea id="reopen-reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
        <div className="actions">
          <button type="submit" className="primary" disabled={!reason.trim()}>Reopen</button>
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  )
}

/* ---------- Issue detail ---------- */

function describe(ctx: Ctx, h: HistoryEvent): string {
  const who = ctx.personName(h.by)
  const val = (v: string | null) => {
    if (v == null) return 'none'
    if (h.field === 'owner') return ctx.personName(v)
    if (h.field === 'label') return ctx.labelName(v)
    if (h.field === 'priority') return PRIORITY_NAME[v as Priority] ?? v
    if (h.field === 'type') return TYPE_NAME[v as IssueType] ?? v
    if (h.field === 'state') return STATE_NAME[v as IssueState] ?? v
    return v
  }
  const why = h.reason ? `: "${h.reason}"` : ''
  switch (h.field) {
    case 'filed': return `${who} filed it`
    case 'outcome':
      if (h.to == null) return `${who} cleared the outcome`
      if (h.to === 'duplicate') return `${who} marked it a duplicate of #${h.duplicateOf}`
      if (h.to === 'wont_do') return `${who} set the outcome to won't do${why}`
      return `${who} set the outcome to done`
    case 'state':
      if (h.from === 'closed') return `${who} reopened it${why}`
      return `${who} changed state from ${val(h.from)} to ${val(h.to)}${why}`
    case 'label': return `${who} changed part of the app from ${val(h.from)} to ${val(h.to)}`
    default: return `${who} changed ${h.field} from ${val(h.from)} to ${val(h.to)}`
  }
}

function IssueDetail({ ctx, issue, onBack }: { ctx: Ctx; issue: Issue; onBack: () => void }) {
  const [history, setHistory] = useState<HistoryEvent[]>([])
  const [comments, setComments] = useState<Comment[]>([])
  const [dialog, setDialog] = useState<'close' | 'wait' | 'reopen' | null>(null)
  const [text, setText] = useState('')
  const n = issue.number
  const stamp = issue.updatedAt

  useEffect(() => {
    let live = true
    Promise.all([getHistory(n), getComments(n)]).then(([h, c]) => { if (live) { setHistory(h); setComments(c) } })
    return () => { live = false }
  }, [n, stamp])

  const save = async (changes: Parameters<typeof updateIssue>[1]) => {
    await ctx.run(async () => ctx.replace(await updateIssue(n, changes)))
  }
  const move = async (state: Exclude<IssueState, 'closed'>) => {
    if (state === 'waiting') { setDialog('wait'); return }
    await ctx.run(async () => ctx.replace(await setState(n, state)))
  }
  const comment = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    if (await ctx.run(async () => { await addComment(n, text); setComments(await getComments(n)); await ctx.refresh() })) setText('')
  }

  const original = issue.duplicateOf != null ? ctx.issues.find((i) => i.number === issue.duplicateOf) : undefined
  const dups = ctx.issues.filter((i) => i.duplicateOf === n)
  const timeline = [
    ...history.filter((h) => h.field !== 'priority').map((h) => ({ at: h.at, key: h.id, node: <>{describe(ctx, h)}</> })),
    ...comments.map((c) => ({ at: c.at, key: c.id, node: <><strong>{ctx.personName(c.by)}</strong> commented: <span className="body">{c.body}</span></> })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  const closed = issue.state === 'closed'
  const states: Exclude<IssueState, 'closed'>[] = ['new', 'open', 'in_progress', 'waiting']

  return (
    <article aria-labelledby="detail-h">
      <p><button type="button" onClick={onBack}>Back</button></p>
      <h2 id="detail-h">#{n} {issue.title}</h2>
      <p className="status"><strong>Status:</strong> <StatusText ctx={ctx} issue={issue} /></p>
      {original && <p>This is a duplicate of <button type="button" className="link" onClick={() => ctx.open(original.number)}>#{original.number} {original.title}</button>.</p>}
      <p className="meta">{issue.studio ? `Reported by ${issue.studio} via ${ctx.personName(issue.filedBy)}` : `Filed by ${ctx.personName(issue.filedBy)}`} on {formatDate(issue.createdAt)}</p>
      <p className="body">{issue.body}</p>

      {dups.length > 0 && (
        <section aria-labelledby="dups-h">
          <h3 id="dups-h">Also reported by</h3>
          <ul className="list">
            {dups.map((d) => (
              <li key={d.number}>
                {d.studio ?? ctx.personName(d.filedBy)}: <button type="button" className="link" onClick={() => ctx.open(d.number)}>#{d.number} {d.title}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="details-h">
        <h3 id="details-h">Details</h3>
        {ctx.isSupport ? (
          <dl className="fields">
            <dt>Type</dt><dd>{issue.type ? TYPE_NAME[issue.type] : 'Not set'}</dd>
            <dt>Priority</dt><dd>{issue.priority ? PRIORITY_NAME[issue.priority] : 'Not set'}</dd>
            <dt>Part of the app</dt><dd>{ctx.labelName(issue.labelId)}</dd>
            <dt>Owner</dt><dd>{ctx.personName(issue.ownerId)}</dd>
          </dl>
        ) : (
          <>
            <FieldEditors ctx={ctx} issue={issue} save={save} disabled={closed} />
            {issue.priority === 'urgent' && !issue.ownerId && <p className="warn">Urgent and nobody owns it.</p>}
          </>
        )}
      </section>

      <section aria-labelledby="actions-h">
        <h3 id="actions-h">Actions</h3>
        <div className="actions">
          {!ctx.isSupport && !closed && (
            <>
              <label htmlFor="move-to">Move to</label>
              <select id="move-to" value="" onChange={(e) => { if (e.target.value) void move(e.target.value as Exclude<IssueState, 'closed'>) }}>
                <option value="">Choose a state…</option>
                {states.filter((s) => s !== issue.state).map((s) => <option key={s} value={s}>{s === 'new' ? 'New (back to triage)' : STATE_NAME[s]}</option>)}
              </select>
              <button type="button" onClick={() => setDialog('close')}>Close issue…</button>
            </>
          )}
          {closed && <button type="button" onClick={() => setDialog('reopen')}>Reopen…</button>}
        </div>
      </section>

      <section aria-labelledby="timeline-h">
        <h3 id="timeline-h">Timeline</h3>
        <ol className="timeline">
          {timeline.map((t) => <li key={t.key}><time dateTime={t.at}>{formatDate(t.at)}</time> {t.node}</li>)}
        </ol>
        <form onSubmit={comment}>
          <label htmlFor="comment">Add a comment</label>
          <textarea id="comment" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit" disabled={!text.trim()}>Comment</button>
        </form>
      </section>

      {dialog === 'close' && <CloseDialog ctx={ctx} issue={issue} onClose={() => setDialog(null)} onDone={() => setDialog(null)} />}
      {dialog === 'wait' && <WaitDialog ctx={ctx} issue={issue} onClose={() => setDialog(null)} onDone={() => setDialog(null)} />}
      {dialog === 'reopen' && <ReopenDialog ctx={ctx} issue={issue} onClose={() => setDialog(null)} onDone={() => setDialog(null)} />}
    </article>
  )
}

/* ---------- Other views ---------- */

function MyIssues({ ctx }: { ctx: Ctx }) {
  const mine = ctx.issues.filter((i) => i.ownerId === ctx.user.id && i.state !== 'closed')
  const groups: [IssueState, string][] = [['in_progress', 'In progress'], ['open', 'Open'], ['new', 'New'], ['waiting', 'Waiting']]
  const rank = (i: Issue) => PRIORITIES.indexOf(i.priority ?? 'low')
  return (
    <section aria-labelledby="mine-h">
      <h2 id="mine-h">My issues</h2>
      {!mine.length && <p className="muted">Nothing is assigned to you.</p>}
      {groups.map(([s, label]) => {
        const list = mine.filter((i) => i.state === s).sort((a, b) => rank(a) - rank(b))
        return list.length ? (
          <section key={s} aria-label={label}>
            <h3>{label}</h3>
            <IssueList ctx={ctx} issues={list} empty="" />
          </section>
        ) : null
      })}
    </section>
  )
}

function Monday({ ctx }: { ctx: Ctx }) {
  const open = ctx.issues.filter((i) => i.state !== 'closed')
  const urgentUnowned = open.filter((i) => i.priority === 'urgent' && !i.ownerId)
  const urgent = open.filter((i) => i.priority === 'urgent' && i.ownerId)
  const unowned = open.filter((i) => !i.ownerId && i.priority !== 'urgent' && i.state !== 'new')
  const quiet = open
    .filter((i) => i.ownerId && i.state !== 'waiting' && daysSince(i.updatedAt) >= QUIET_DAYS)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
  const waiting = open.filter((i) => i.state === 'waiting')
  return (
    <section aria-labelledby="monday-h">
      <h2 id="monday-h">Monday review</h2>
      <p className="muted">{open.length} issues not closed, {open.filter((i) => i.state === 'new').length} still new.</p>
      <h3>Urgent and nobody owns it</h3>
      <IssueList ctx={ctx} issues={urgentUnowned} empty="Every urgent issue has an owner." />
      <h3>Urgent</h3>
      <IssueList ctx={ctx} issues={urgent} empty="Nothing else urgent." />
      <h3>Nobody owns it</h3>
      <IssueList ctx={ctx} issues={unowned} empty="Everything past triage has an owner." />
      <h3>Gone quiet ({QUIET_DAYS}+ days with no activity)</h3>
      <IssueList ctx={ctx} issues={quiet} empty="Nothing has gone quiet." extra={(i) => ` · quiet for ${daysSince(i.updatedAt)} days`} />
      <h3>Waiting</h3>
      <IssueList ctx={ctx} issues={waiting} empty="Nothing is waiting." />
    </section>
  )
}

function Search({ ctx }: { ctx: Ctx }) {
  const [q, setQ] = useState('')
  const [show, setShow] = useState<'all' | 'notclosed' | 'closed'>('all')
  const results = ctx.issues
    .filter((i) => matches(i, q))
    .filter((i) => show === 'all' || (show === 'closed' ? i.state === 'closed' : i.state !== 'closed'))
    .sort((a, b) => b.number - a.number)
  return (
    <section aria-labelledby="search-h">
      <h2 id="search-h">Find an issue</h2>
      <div className="fields">
        <label htmlFor="search">Search by words or issue number</label>
        <input id="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. waitlist email, or #431" />
        <label htmlFor="show">Show</label>
        <select id="show" value={show} onChange={(e) => setShow(e.target.value as typeof show)}>
          <option value="all">All issues</option>
          <option value="notclosed">Not closed</option>
          <option value="closed">Closed</option>
        </select>
      </div>
      <p className="muted">{results.length} {results.length === 1 ? 'issue' : 'issues'}</p>
      <IssueList ctx={ctx} issues={results} empty="No issues match. You can file a new one." />
    </section>
  )
}

function FileIssue({ ctx }: { ctx: Ctx }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [studio, setStudio] = useState('')
  const similar = title.trim().length > 2 ? ctx.issues.filter((i) => matches(i, title)).slice(0, 5) : []
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    let filed: Issue | null = null
    if (await ctx.run(async () => { filed = await fileIssue({ title, body, studio: studio || null }); ctx.replace(filed) }) && filed) {
      ctx.open((filed as Issue).number)
    }
  }
  return (
    <section aria-labelledby="file-h">
      <h2 id="file-h">File an issue</h2>
      <form onSubmit={submit} className="fields">
        <label htmlFor="file-title">Title</label>
        <input id="file-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
        <label htmlFor="file-body">What happened</label>
        <textarea id="file-body" value={body} onChange={(e) => setBody(e.target.value)} />
        <label htmlFor="file-studio">Studio (if a studio reported it)</label>
        <input id="file-studio" value={studio} onChange={(e) => setStudio(e.target.value)} />
        <div className="actions"><button type="submit" className="primary" disabled={!title.trim()}>File issue</button></div>
      </form>
      {similar.length > 0 && (
        <section aria-labelledby="similar-h">
          <h3 id="similar-h">Already reported?</h3>
          <IssueList ctx={ctx} issues={similar} empty="" />
        </section>
      )}
    </section>
  )
}
