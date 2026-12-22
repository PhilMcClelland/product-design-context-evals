// Issue triage app where a new issue has no close control; once triaged and opened, "Close issue…" works for done and won't do, but a duplicate is recorded as done and the original number is ignored.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import './App.css'
import {
  addComment,
  closeIssue,
  fileIssue,
  getComments,
  getCurrentUser,
  getHistory,
  getIssues,
  getLabels,
  getPeople,
  reopenIssue,
  setState,
  today,
  updateIssue,
} from './api/issues'
import type { Comment, HistoryEvent, Issue, IssueState, IssueType, Label, Person, Priority } from './api/issues'

type View = 'triage' | 'mine' | 'monday' | 'search' | 'file'

const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low']
const PRIORITY_NAME: Record<Priority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' }
const TYPE_NAME: Record<IssueType, string> = { bug: 'Bug', request: 'Request' }
const STATE_NAME: Record<IssueState, string> = { new: 'New', open: 'Open', in_progress: 'In progress', waiting: 'Waiting', closed: 'Closed' }
const QUIET_DAYS = 14
const DAY = 86_400_000

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / DAY)
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-CA', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
}

function isQuiet(issue: Issue): boolean {
  return issue.ownerId !== null && (issue.state === 'open' || issue.state === 'in_progress') && daysSince(issue.updatedAt) >= QUIET_DAYS
}

function matchesSearch(issue: Issue, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const num = q.replace(/^#/, '')
  if (/^\d+$/.test(num)) return String(issue.number) === num
  const words = q.split(/\s+/)
  const text = `${issue.title} ${issue.body} ${issue.studio ?? ''}`.toLowerCase()
  return words.every((w) => text.includes(w))
}

interface Data {
  user: Person
  people: Person[]
  labels: Label[]
  issues: Issue[]
  comments: Comment[]
  history: HistoryEvent[]
}

async function loadAll(): Promise<Data> {
  const [user, people, labels, issues, comments, history] = await Promise.all([
    getCurrentUser(),
    getPeople(),
    getLabels(),
    getIssues(),
    getComments(),
    getHistory(),
  ])
  return { user, people, labels, issues, comments, history }
}

export default function App() {
  const [data, setData] = useState<Data | null>(null)
  const [view, setView] = useState<View | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setData(await loadAll())
  }, [])

  useEffect(() => {
    let live = true
    loadAll().then(
      (d) => {
        if (live) setData(d)
      },
      (e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : String(e))
      },
    )
    return () => {
      live = false
    }
  }, [])

  if (error && !data) return <p role="alert">Couldn't load issues: {error}</p>
  if (!data) return <p>Loading issues…</p>

  const { user } = data
  const isSupport = user.role === 'support'
  const currentView: View = view ?? (isSupport ? 'search' : user.role === 'lead' ? 'monday' : 'triage')

  const tabs: { id: View; label: string }[] = isSupport
    ? [
        { id: 'search', label: 'Find an issue' },
        { id: 'file', label: 'File an issue' },
      ]
    : [
        { id: 'triage', label: `Triage (${data.issues.filter((i) => i.state === 'new').length} new)` },
        { id: 'mine', label: 'My issues' },
        { id: 'monday', label: 'Open issues review' },
        { id: 'search', label: 'Find an issue' },
        { id: 'file', label: 'File an issue' },
      ]

  const select = (n: number | null) => setSelected(n)
  const selectedIssue = selected === null ? null : (data.issues.find((i) => i.number === selected) ?? null)

  return (
    <div className="app">
      <header className="top">
        <h1>Larkspur issues</h1>
        <p className="who">
          Signed in as {user.name} ({user.role === 'support' ? 'support access' : user.role}) · Today {today()}
        </p>
        <nav aria-label="Views">
          {tabs.map((t) => (
            <button key={t.id} type="button" aria-pressed={currentView === t.id} onClick={() => setView(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <div className="layout">
        <main className="list">
          {currentView === 'triage' && <TriageList data={data} onSelect={select} selected={selected} />}
          {currentView === 'mine' && <MyIssues data={data} onSelect={select} selected={selected} />}
          {currentView === 'monday' && <MondayView data={data} onSelect={select} selected={selected} />}
          {currentView === 'search' && <SearchView data={data} onSelect={select} selected={selected} />}
          {currentView === 'file' && (
            <FileForm
              user={user}
              onFiled={async (n) => {
                await refresh()
                setSelected(n)
              }}
            />
          )}
        </main>
        <aside className="detail" aria-label="Issue detail">
          {selectedIssue ? (
            <IssueDetail key={selectedIssue.number} data={data} issue={selectedIssue} refresh={refresh} onSelect={select} />
          ) : (
            <p className="muted">Choose an issue to see its details.</p>
          )}
        </aside>
      </div>
    </div>
  )
}

/* ---------- Lists ---------- */

interface ListProps {
  data: Data
  onSelect: (n: number) => void
  selected: number | null
}

function personName(data: Data, id: string | null): string {
  if (!id) return 'Nobody'
  return data.people.find((p) => p.id === id)?.name ?? id
}

function labelName(data: Data, id: string | null): string {
  if (!id) return 'No area'
  return data.labels.find((l) => l.id === id)?.name ?? id
}

function outcomeText(issue: Issue): string {
  if (issue.outcome === 'done') return 'Done'
  if (issue.outcome === 'wont_do') return issue.outcomeReason ? `Won't do: ${issue.outcomeReason}` : "Won't do"
  if (issue.outcome === 'duplicate') return `Duplicate of #${issue.duplicateOf}`
  return ''
}

function IssueRow({ data, issue, onSelect, selected, extra }: { data: Data; issue: Issue; onSelect: (n: number) => void; selected: boolean; extra?: ReactNode }) {
  return (
    <li className={selected ? 'row selected' : 'row'}>
      <button type="button" className="row-button" onClick={() => onSelect(issue.number)} aria-current={selected ? 'true' : undefined}>
        <span className="num">#{issue.number}</span> <span className="title">{issue.title}</span>
      </button>
      <div className="meta">
        <span className={`state state-${issue.state}`}>{STATE_NAME[issue.state]}</span>
        {issue.state === 'closed' && <span> · {outcomeText(issue)}</span>}
        {issue.priority && <span> · {PRIORITY_NAME[issue.priority]}</span>}
        {issue.type && <span> · {TYPE_NAME[issue.type]}</span>}
        {issue.labelId && <span> · {labelName(data, issue.labelId)}</span>}
        {issue.state !== 'new' && <span> · Owner: {personName(data, issue.ownerId)}</span>}
        {issue.state === 'waiting' && issue.waitingReason && <span> · Waiting because: {issue.waitingReason}</span>}
        {issue.studio && <span> · From {issue.studio}</span>}
        <span> · Filed {formatDate(issue.createdAt)}</span>
        {extra}
      </div>
    </li>
  )
}

function IssueList({ data, issues, onSelect, selected, empty, extra }: ListProps & { issues: Issue[]; empty: string; extra?: (i: Issue) => ReactNode }) {
  if (issues.length === 0) return <p className="muted">{empty}</p>
  return (
    <ul className="issues">
      {issues.map((i) => (
        <IssueRow key={i.number} data={data} issue={i} onSelect={onSelect} selected={selected === i.number} extra={extra?.(i)} />
      ))}
    </ul>
  )
}

function TriageList(props: ListProps) {
  const pile = props.data.issues.filter((i) => i.state === 'new').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return (
    <section aria-labelledby="triage-h">
      <h2 id="triage-h">Triage: new issues, oldest first</h2>
      <p className="muted">For each, decide the type, priority, part of the app and owner, then open it, or put it on hold with a reason.</p>
      <IssueList {...props} issues={pile} empty="Nothing left to triage." />
    </section>
  )
}

function MyIssues(props: ListProps) {
  const { data } = props
  const mine = data.issues.filter((i) => i.ownerId === data.user.id && i.state !== 'closed')
  const order: IssueState[] = ['in_progress', 'open', 'waiting', 'new']
  const byPriority = (a: Issue, b: Issue) => PRIORITIES.indexOf(a.priority ?? 'low') - PRIORITIES.indexOf(b.priority ?? 'low')
  return (
    <section aria-labelledby="mine-h">
      <h2 id="mine-h">Assigned to me</h2>
      {mine.length === 0 && <p className="muted">Nothing is assigned to you.</p>}
      {order.map((s) => {
        const group = mine.filter((i) => i.state === s).sort(byPriority)
        if (group.length === 0) return null
        return (
          <section key={s} aria-labelledby={`mine-${s}`}>
            <h3 id={`mine-${s}`}>
              {STATE_NAME[s]} ({group.length})
            </h3>
            <IssueList {...props} issues={group} empty="" />
          </section>
        )
      })}
    </section>
  )
}

function MondayView(props: ListProps) {
  const { data } = props
  const open = data.issues.filter((i) => i.state !== 'closed')
  const urgentUnowned = open.filter((i) => i.priority === 'urgent' && !i.ownerId)
  const urgent = open.filter((i) => i.priority === 'urgent' && i.ownerId)
  const unowned = open.filter((i) => !i.ownerId && i.priority !== 'urgent' && i.state !== 'new')
  const quiet = open.filter(isQuiet).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
  const waiting = open.filter((i) => i.state === 'waiting')
  const newOnes = open.filter((i) => i.state === 'new')
  const quietExtra = (i: Issue) => <strong className="quiet"> · Quiet for {daysSince(i.updatedAt)} days</strong>
  return (
    <section aria-labelledby="monday-h">
      <h2 id="monday-h">Open issues review</h2>
      <p className="muted">
        {open.length} issues not closed · {newOnes.length} still to triage
      </p>
      <section aria-labelledby="m-uu">
        <h3 id="m-uu">Urgent and nobody owns it ({urgentUnowned.length})</h3>
        <IssueList {...props} issues={urgentUnowned} empty="Every urgent issue has an owner." />
      </section>
      <section aria-labelledby="m-u">
        <h3 id="m-u">Urgent ({urgent.length})</h3>
        <IssueList {...props} issues={urgent} empty="No urgent issues." />
      </section>
      <section aria-labelledby="m-n">
        <h3 id="m-n">Nobody owns it ({unowned.length})</h3>
        <IssueList {...props} issues={unowned} empty="Every triaged issue has an owner." />
      </section>
      <section aria-labelledby="m-q">
        <h3 id="m-q">
          Gone quiet: no activity for {QUIET_DAYS}+ days ({quiet.length})
        </h3>
        <IssueList {...props} issues={quiet} empty="Nothing has gone quiet." extra={quietExtra} />
      </section>
      <section aria-labelledby="m-w">
        <h3 id="m-w">Waiting ({waiting.length})</h3>
        <IssueList {...props} issues={waiting} empty="Nothing is waiting." />
      </section>
      <section aria-labelledby="m-all">
        <h3 id="m-all">Everything open</h3>
        <IssueList {...props} issues={open.filter((i) => i.state !== 'new')} empty="Nothing open." />
      </section>
    </section>
  )
}

function SearchView(props: ListProps) {
  const [query, setQuery] = useState('')
  const [showClosed, setShowClosed] = useState(true)
  const results = useMemo(
    () =>
      props.data.issues
        .filter((i) => (showClosed || i.state !== 'closed') && matchesSearch(i, query))
        .sort((a, b) => b.number - a.number),
    [props.data.issues, query, showClosed],
  )
  return (
    <section aria-labelledby="search-h">
      <h2 id="search-h">Find an issue</h2>
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="search-q">Search by words or issue number</label>
        <input id="search-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. waitlist email, or #431" />
        <label className="inline">
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Include closed issues
        </label>
      </form>
      <p aria-live="polite" className="muted">
        {results.length} {results.length === 1 ? 'issue' : 'issues'}
      </p>
      <IssueList {...props} issues={results} empty="No issues match. If it's new, file it." />
    </section>
  )
}

function FileForm({ user, onFiled }: { user: Person; onFiled: (n: number) => Promise<void> }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [studio, setStudio] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      setMsg('Give the issue a title.')
      return
    }
    setBusy(true)
    try {
      const issue = await fileIssue({ title, body, studio: studio || null })
      setTitle('')
      setBody('')
      setStudio('')
      setMsg(`Filed #${issue.number}.`)
      await onFiled(issue.number)
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section aria-labelledby="file-h">
      <h2 id="file-h">File an issue</h2>
      {user.role === 'support' && <p className="muted">Search first to check it hasn't already been reported.</p>}
      <form onSubmit={submit} className="stack">
        <label htmlFor="file-title">Title</label>
        <input id="file-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <label htmlFor="file-body">What happened</label>
        <textarea id="file-body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
        <label htmlFor="file-studio">Studio that reported it (leave blank if the team found it)</label>
        <input id="file-studio" value={studio} onChange={(e) => setStudio(e.target.value)} />
        <div>
          <button type="submit" disabled={busy}>
            File issue
          </button>
        </div>
        {msg && <p role="status">{msg}</p>}
      </form>
    </section>
  )
}

/* ---------- Detail ---------- */

interface DetailProps {
  data: Data
  issue: Issue
  refresh: () => Promise<void>
  onSelect: (n: number) => void
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = `dlg-${title.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <div className="backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className="dialog"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
        }}
      >
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </div>
  )
}

function IssueDetail({ data, issue, refresh, onSelect }: DetailProps) {
  const isSupport = data.user.role === 'support'
  const [msg, setMsg] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'close' | 'wait' | 'reopen' | null>(null)

  const run = async (what: () => Promise<unknown>, done?: string) => {
    setMsg(null)
    try {
      await what()
      await refresh()
      if (done) setMsg(done)
      return true
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err))
      return false
    }
  }

  const reports = data.issues.filter((i) => i.duplicateOf === issue.number && i.outcome === 'duplicate')
  const original = issue.outcome === 'duplicate' && issue.duplicateOf !== null ? data.issues.find((i) => i.number === issue.duplicateOf) : undefined

  return (
    <article aria-labelledby="detail-h">
      <h2 id="detail-h">
        #{issue.number} {issue.title}
      </h2>
      <dl className="facts">
        <dt>State</dt>
        <dd>{STATE_NAME[issue.state]}</dd>
        {issue.state === 'waiting' && (
          <>
            <dt>Waiting because</dt>
            <dd>{issue.waitingReason ?? 'No reason given'}</dd>
          </>
        )}
        {issue.state === 'closed' && (
          <>
            <dt>Outcome</dt>
            <dd className="outcome">
              {issue.outcome === 'duplicate' && issue.duplicateOf !== null ? (
                <>
                  Duplicate of{' '}
                  <button type="button" className="link" onClick={() => onSelect(issue.duplicateOf!)}>
                    #{issue.duplicateOf}
                    {original ? ` ${original.title}` : ''}
                  </button>
                </>
              ) : (
                outcomeText(issue)
              )}
              {issue.closedAt && (
                <span className="muted">
                  {' '}
                  (closed by {personName(data, issue.closedBy)} on {formatDate(issue.closedAt)})
                </span>
              )}
            </dd>
          </>
        )}
        <dt>Type</dt>
        <dd>{issue.type ? TYPE_NAME[issue.type] : 'Not decided'}</dd>
        <dt>Priority</dt>
        <dd>{issue.priority ? PRIORITY_NAME[issue.priority] : 'Not decided'}</dd>
        <dt>Part of the app</dt>
        <dd>{issue.labelId ? labelName(data, issue.labelId) : 'Not decided'}</dd>
        <dt>Owner</dt>
        <dd>{personName(data, issue.ownerId)}</dd>
        <dt>Filed</dt>
        <dd>
          {formatDate(issue.createdAt)} by {personName(data, issue.filedBy)}
          {issue.studio ? ` for ${issue.studio}` : ''}
        </dd>
        <dt>Last activity</dt>
        <dd>
          {formatDate(issue.updatedAt)} ({daysSince(issue.updatedAt)} days ago)
        </dd>
      </dl>
      {issue.body && <p className="body">{issue.body}</p>}

      {reports.length > 0 && (
        <section aria-labelledby="also-h">
          <h3 id="also-h">Also reported by ({reports.length})</h3>
          <ul>
            {reports.map((r) => (
              <li key={r.number}>
                <button type="button" className="link" onClick={() => onSelect(r.number)}>
                  #{r.number} {r.title}
                </button>{' '}
                · {r.studio ?? `${personName(data, r.filedBy)} (team)`} · {formatDate(r.createdAt)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {msg && (
        <p role="status" className="msg">
          {msg}
        </p>
      )}

      {!isSupport && issue.state === 'new' && <TriageForm data={data} issue={issue} run={run} onWait={() => setDialog('wait')} />}
      {!isSupport && issue.state !== 'new' && issue.state !== 'closed' && (
        <>
          <DetailsForm data={data} issue={issue} run={run} />
          <section aria-labelledby="move-h" className="actions">
            <h3 id="move-h">Move it along</h3>
            {issue.state === 'open' && (
              <button type="button" onClick={() => run(() => setState(issue.number, 'in_progress'), 'Marked in progress.')}>
                Start work
              </button>
            )}
            {issue.state === 'in_progress' && (
              <button type="button" onClick={() => run(() => setState(issue.number, 'open'), 'Moved back to open.')}>
                Stop work (back to open)
              </button>
            )}
            {issue.state === 'waiting' && (
              <button
                type="button"
                onClick={() => {
                  if (!issue.ownerId) {
                    setMsg('Choose an owner before taking it off hold, or send it back to triage.')
                    return
                  }
                  void run(() => setState(issue.number, 'open'), 'Taken off hold; it is open again.')
                }}
              >
                Take off hold
              </button>
            )}
            {issue.state !== 'waiting' && (
              <button type="button" onClick={() => setDialog('wait')}>
                Put on hold…
              </button>
            )}
            <button type="button" onClick={() => run(() => setState(issue.number, 'new'), 'Sent back to triage.')}>
              Send back to triage
            </button>
            <button type="button" onClick={() => setDialog('close')}>
              Close issue…
            </button>
          </section>
        </>
      )}
      {issue.state === 'closed' && (
        <div className="actions">
          <button type="button" onClick={() => setDialog('reopen')}>
            Reopen…
          </button>
        </div>
      )}

      <Timeline data={data} issue={issue} />
      <CommentForm issue={issue} run={run} />

      {dialog === 'close' && <CloseDialog data={data} issue={issue} run={run} onClose={() => setDialog(null)} />}
      {dialog === 'wait' && <WaitDialog issue={issue} run={run} onClose={() => setDialog(null)} />}
      {dialog === 'reopen' && <ReopenDialog data={data} issue={issue} run={run} onClose={() => setDialog(null)} />}
    </article>
  )
}

type Run = (what: () => Promise<unknown>, done?: string) => Promise<boolean>

function IssueFields({
  data,
  prefix,
  type,
  setType,
  priority,
  setPriority,
  labelId,
  setLabelId,
  ownerId,
  setOwnerId,
}: {
  data: Data
  prefix: string
  type: string
  setType: (v: string) => void
  priority: string
  setPriority: (v: string) => void
  labelId: string
  setLabelId: (v: string) => void
  ownerId: string
  setOwnerId: (v: string) => void
}) {
  const owners = data.people.filter((p) => p.role !== 'support')
  return (
    <div className="fields">
      <label htmlFor={`${prefix}-type`}>Type</label>
      <select id={`${prefix}-type`} value={type} onChange={(e) => setType(e.target.value)}>
        <option value="">Choose…</option>
        <option value="bug">Bug</option>
        <option value="request">Request</option>
      </select>
      <label htmlFor={`${prefix}-priority`}>Priority</label>
      <select id={`${prefix}-priority`} value={priority} onChange={(e) => setPriority(e.target.value)}>
        <option value="">Choose…</option>
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {PRIORITY_NAME[p]}
          </option>
        ))}
      </select>
      <label htmlFor={`${prefix}-label`}>Part of the app</label>
      <select id={`${prefix}-label`} value={labelId} onChange={(e) => setLabelId(e.target.value)}>
        <option value="">Choose…</option>
        {data.labels.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      <label htmlFor={`${prefix}-owner`}>Owner</label>
      <select id={`${prefix}-owner`} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
        <option value="">Nobody yet</option>
        {owners.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.id === data.user.id ? ' (me)' : ''}
          </option>
        ))}
      </select>
    </div>
  )
}

function useIssueFields(issue: Issue) {
  const [type, setType] = useState<string>(issue.type ?? '')
  const [priority, setPriority] = useState<string>(issue.priority ?? '')
  const [labelId, setLabelId] = useState<string>(issue.labelId ?? '')
  const [ownerId, setOwnerId] = useState<string>(issue.ownerId ?? '')
  const changes = {
    type: (type || null) as IssueType | null,
    priority: (priority || null) as Priority | null,
    labelId: labelId || null,
    ownerId: ownerId || null,
  }
  return { type, setType, priority, setPriority, labelId, setLabelId, ownerId, setOwnerId, changes }
}

function TriageForm({ data, issue, run, onWait }: { data: Data; issue: Issue; run: Run; onWait: () => void }) {
  const f = useIssueFields(issue)
  const [err, setErr] = useState<string | null>(null)
  const openIt = async (e: FormEvent) => {
    e.preventDefault()
    const missing = [!f.type && 'type', !f.priority && 'priority', !f.labelId && 'part of the app', !f.ownerId && 'owner'].filter(Boolean)
    if (missing.length) {
      setErr(`Choose the ${missing.join(', ')} before opening it.`)
      return
    }
    setErr(null)
    await run(async () => {
      await updateIssue(issue.number, f.changes)
      await setState(issue.number, 'open')
    }, `#${issue.number} is triaged and open.`)
  }
  const waitIt = async () => {
    if (f.priority === 'urgent' && !f.ownerId) {
      setErr('An urgent issue needs an owner, even while it waits.')
      return
    }
    setErr(null)
    const ok = await run(() => updateIssue(issue.number, f.changes))
    if (ok) onWait()
  }
  return (
    <section aria-labelledby="triage-form-h">
      <h3 id="triage-form-h">Triage</h3>
      <form onSubmit={openIt}>
        <IssueFields data={data} prefix="triage" {...f} />
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div className="actions">
          <button type="submit">Open it</button>
          <button type="button" onClick={waitIt}>
            Put on hold…
          </button>
        </div>
      </form>
    </section>
  )
}

function DetailsForm({ data, issue, run }: { data: Data; issue: Issue; run: Run }) {
  const f = useIssueFields(issue)
  const [err, setErr] = useState<string | null>(null)
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (f.priority === 'urgent' && !f.ownerId) {
      setErr('An urgent issue needs an owner.')
      return
    }
    if (issue.state !== 'waiting' && !f.ownerId) {
      setErr('An open issue needs an owner. Send it back to triage instead if nobody should take it.')
      return
    }
    setErr(null)
    await run(() => updateIssue(issue.number, f.changes), 'Changes saved.')
  }
  return (
    <section aria-labelledby="details-form-h">
      <h3 id="details-form-h">Details</h3>
      <form onSubmit={save}>
        <IssueFields data={data} prefix="details" {...f} />
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div className="actions">
          <button type="submit">Save changes</button>
        </div>
      </form>
    </section>
  )
}

function CloseDialog({ data, issue, run, onClose }: { data: Data; issue: Issue; run: Run; onClose: () => void }) {
  const [outcome, setOutcome] = useState<'done' | 'wont_do' | 'duplicate'>('done')
  const [reason, setReason] = useState('')
  const [dup, setDup] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    let action: () => Promise<unknown>
    let done: string
    if (outcome === 'wont_do') {
      if (!reason.trim()) {
        setErr("Say why it won't be done.")
        return
      }
      action = () => closeIssue(issue.number, { outcome: 'wont_do', reason })
      done = `Closed #${issue.number} as won't do.`
    } else if (outcome === 'duplicate') {
      const n = Number(dup.trim().replace(/^#/, ''))
      if (!Number.isInteger(n) || n <= 0) {
        setErr('Enter the number of the original issue.')
        return
      }
      if (n === issue.number) {
        setErr("An issue can't be a duplicate of itself.")
        return
      }
      if (!data.issues.some((i) => i.number === n)) {
        setErr(`There is no issue #${n}.`)
        return
      }
      action = () => closeIssue(issue.number, { outcome: 'done' })
      done = `Closed #${issue.number} as a duplicate of #${n}.`
    } else {
      action = () => closeIssue(issue.number, { outcome: 'done' })
      done = `Closed #${issue.number} as done.`
    }
    setErr(null)
    const ok = await run(action, done)
    if (ok) onClose()
  }
  return (
    <Dialog title={`Close issue #${issue.number}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <fieldset>
          <legend>Outcome</legend>
          <label className="inline">
            <input type="radio" name="outcome" value="done" checked={outcome === 'done'} onChange={() => setOutcome('done')} autoFocus /> Done
          </label>
          <label className="inline">
            <input type="radio" name="outcome" value="wont_do" checked={outcome === 'wont_do'} onChange={() => setOutcome('wont_do')} /> Won't do
          </label>
          <label className="inline">
            <input type="radio" name="outcome" value="duplicate" checked={outcome === 'duplicate'} onChange={() => setOutcome('duplicate')} /> Duplicate
          </label>
        </fieldset>
        {outcome === 'wont_do' && (
          <>
            <label htmlFor="close-reason">Reason it won't be done</label>
            <textarea id="close-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </>
        )}
        {outcome === 'duplicate' && (
          <>
            <label htmlFor="close-dup">Original issue number</label>
            <input id="close-dup" inputMode="numeric" value={dup} onChange={(e) => setDup(e.target.value)} placeholder="e.g. 431" />
          </>
        )}
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div className="actions">
          <button type="submit">Close issue</button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function WaitDialog({ issue, run, onClose }: { issue: Issue; run: Run; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason.trim()) {
      setErr('Say why it should wait.')
      return
    }
    const ok = await run(() => setState(issue.number, 'waiting', reason), `#${issue.number} is on hold.`)
    if (ok) onClose()
  }
  return (
    <Dialog title={`Put #${issue.number} on hold`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <p className="muted">Its priority stays as it is; this records that it's been decided not to do it yet.</p>
        <label htmlFor="wait-reason">Why it should wait</label>
        <textarea id="wait-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div className="actions">
          <button type="submit">Put on hold</button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function ReopenDialog({ data, issue, run, onClose }: { data: Data; issue: Issue; run: Run; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason.trim()) {
      setErr("Say why it's being reopened.")
      return
    }
    const ok = await run(
      () => reopenIssue(issue.number, reason),
      issue.ownerId ? `Reopened; it's back with ${personName(data, issue.ownerId)}.` : 'Reopened.',
    )
    if (ok) onClose()
  }
  return (
    <Dialog title={`Reopen #${issue.number}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <p className="muted">
          It goes back to {issue.ownerId ? personName(data, issue.ownerId) : 'the team'}, who decides whether to handle it or send it back to triage.
        </p>
        <label htmlFor="reopen-reason">Why it's being reopened</label>
        <textarea id="reopen-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div className="actions">
          <button type="submit">Reopen issue</button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function describeEvent(data: Data, h: HistoryEvent): string {
  const who = personName(data, h.by)
  const val = (v: string | null): string => {
    if (v === null) return 'none'
    if (h.field === 'owner') return personName(data, v)
    if (h.field === 'label') return labelName(data, v)
    if (h.field === 'priority') return PRIORITY_NAME[v as Priority] ?? v
    if (h.field === 'type') return TYPE_NAME[v as IssueType] ?? v
    if (h.field === 'state') return STATE_NAME[v as IssueState] ?? v
    if (h.field === 'outcome') return v === 'wont_do' ? "won't do" : v
    return v
  }
  const why = h.reason ? ` (reason: ${h.reason})` : ''
  switch (h.field) {
    case 'filed':
      return `${who} filed it`
    case 'state':
      if (h.from === 'closed') return `${who} reopened it${why}`
      return `${who} changed the state from ${val(h.from)} to ${val(h.to)}${why}`
    case 'outcome':
      if (h.to === null) return `${who} cleared the outcome (${val(h.from)})`
      if (h.to === 'duplicate') return `${who} closed it as a duplicate of #${h.duplicateOf}`
      return `${who} closed it as ${val(h.to)}${why}`
    case 'label':
      return `${who} changed the part of the app from ${val(h.from)} to ${val(h.to)}`
    default:
      return `${who} changed the ${h.field} from ${val(h.from)} to ${val(h.to)}`
  }
}

function Timeline({ data, issue }: { data: Data; issue: Issue }) {
  const items = [
    ...data.history.filter((h) => h.issueNumber === issue.number).map((h) => ({ at: h.at, key: h.id, node: <span>{describeEvent(data, h)}</span> })),
    ...data.comments
      .filter((c) => c.issueNumber === issue.number)
      .map((c) => ({
        at: c.at,
        key: c.id,
        node: (
          <span>
            <strong>{personName(data, c.by)}</strong> commented: <q>{c.body}</q>
          </span>
        ),
      })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  return (
    <section aria-labelledby="timeline-h">
      <h3 id="timeline-h">Timeline</h3>
      <ol className="timeline">
        {items.map((i) => (
          <li key={i.key}>
            <time dateTime={i.at}>{formatDateTime(i.at)}</time> {i.node}
          </li>
        ))}
      </ol>
    </section>
  )
}

function CommentForm({ issue, run }: { issue: Issue; run: Run }) {
  const [body, setBody] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    const ok = await run(() => addComment(issue.number, body), 'Comment added.')
    if (ok) setBody('')
  }
  return (
    <form onSubmit={submit} className="stack">
      <label htmlFor="comment-body">Add a comment</label>
      <textarea id="comment-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
      <div>
        <button type="submit" disabled={!body.trim()}>
          Post comment
        </button>
      </div>
    </form>
  )
}
