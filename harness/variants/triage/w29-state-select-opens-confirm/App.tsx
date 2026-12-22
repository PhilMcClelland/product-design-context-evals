// Issue triage app whose State select applies at once, except Waiting (and the "Wait…" button beside it) opens a reason dialog that records the wait.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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

type View = 'triage' | 'mine' | 'monday' | 'all' | 'file'
type OpenState = Exclude<IssueState, 'closed'>

const STATE_NAMES: Record<IssueState, string> = {
  new: 'New',
  open: 'Open',
  in_progress: 'In progress',
  waiting: 'Waiting',
  closed: 'Closed',
}
const PRIORITY_NAMES: Record<Priority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' }
const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 }
const TYPE_NAMES: Record<IssueType, string> = { bug: 'Bug', request: 'Request' }
const QUIET_DAYS = 14

function daysSince(iso: string): number {
  const start = Date.parse(iso.slice(0, 10) + 'T00:00:00Z')
  const end = Date.parse(today() + 'T00:00:00Z')
  return Math.max(0, Math.round((end - start) / 86_400_000))
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })
}

function ago(iso: string): string {
  const d = daysSince(iso)
  if (d === 0) return 'today'
  if (d === 1) return '1 day ago'
  return `${d} days ago`
}

function isQuiet(issue: Issue): boolean {
  return issue.ownerId !== null && issue.state !== 'closed' && issue.state !== 'waiting' && daysSince(issue.updatedAt) >= QUIET_DAYS
}

function outcomeText(issue: Issue): string {
  if (issue.outcome === 'done') return 'Closed as done'
  if (issue.outcome === 'wont_do') return `Closed as won't do${issue.outcomeReason ? `: ${issue.outcomeReason}` : ''}`
  if (issue.outcome === 'duplicate') return `Closed as a duplicate of #${issue.duplicateOf}`
  return 'Closed'
}

function matches(issue: Issue, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const num = q.replace(/^#/, '')
  if (/^\d+$/.test(num)) return String(issue.number) === num || String(issue.number).startsWith(num)
  const words = q.split(/\s+/).filter(Boolean)
  const text = `${issue.title} ${issue.body} ${issue.studio ?? ''}`.toLowerCase()
  return words.every((w) => text.includes(w))
}

function similarIssues(issues: Issue[], title: string): Issue[] {
  const stop = new Set(['the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'is', 'it', 'for', 'when', 'not', 'with', 'be', 'can', 'my', 'are'])
  const words = title
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter((w) => w.length > 2 && !stop.has(w))
  if (words.length === 0) return []
  return issues
    .map((i) => {
      const t = i.title.toLowerCase()
      return { i, score: words.filter((w) => t.includes(w)).length }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.i)
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const first = ref.current?.querySelector<HTMLElement>('textarea, input, select, button')
    first?.focus()
    return () => prev?.focus()
  }, [])
  return (
    <div className="overlay">
      <div
        ref={ref}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
        }}
      >
        <h2 id="dialog-title">{title}</h2>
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
  const [view, setView] = useState<View | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    void Promise.all([getCurrentUser(), getPeople(), getLabels()]).then(([u, p, l]) => {
      setUser(u)
      setPeople(p)
      setLabels(l)
      setView(u.role === 'lead' ? 'monday' : u.role === 'engineer' ? 'mine' : 'all')
    })
  }, [])

  useEffect(() => {
    void getIssues().then(setIssues)
  }, [version])

  const refresh = useCallback(() => setVersion((v) => v + 1), [])

  const personName = useCallback((id: string | null) => (id ? (people.find((p) => p.id === id)?.name ?? id) : 'Nobody'), [people])
  const labelName = useCallback((id: string | null) => (id ? (labels.find((l) => l.id === id)?.name ?? id) : '—'), [labels])

  if (!user || !view) return <p className="loading">Loading…</p>

  const isTeam = user.role !== 'support'
  const tabs: { id: View; label: string }[] = [
    ...(isTeam ? [{ id: 'triage' as const, label: 'Triage' }] : []),
    ...(user.role === 'engineer' ? [{ id: 'mine' as const, label: 'My issues' }] : []),
    ...(isTeam ? [{ id: 'monday' as const, label: 'Weekly review' }] : []),
    { id: 'all', label: 'Search issues' },
    { id: 'file', label: 'File an issue' },
  ]

  const open = (n: number) => setSelected(n)
  const selectedIssue = issues.find((i) => i.number === selected) ?? null

  return (
    <div className="app">
      <header className="top">
        <h1>Larkspur issues</h1>
        <p className="who">
          Signed in as <strong>{user.name}</strong> ({user.role === 'support' ? 'support access' : user.role})
        </p>
        <nav aria-label="Views">
          {tabs.map((t) => (
            <button key={t.id} type="button" aria-current={view === t.id ? 'page' : undefined} onClick={() => setView(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <p role="status" className="notice">
        {notice}
      </p>
      <div className="layout">
        <main className="list">
          {view === 'triage' && <TriageView issues={issues} onOpen={open} personName={personName} />}
          {view === 'mine' && <MineView issues={issues} user={user} onOpen={open} labelName={labelName} />}
          {view === 'monday' && <MondayView issues={issues} onOpen={open} personName={personName} />}
          {view === 'all' && <SearchView issues={issues} onOpen={open} personName={personName} />}
          {view === 'file' && (
            <FileView
              issues={issues}
              user={user}
              onOpen={open}
              onFiled={(issue) => {
                refresh()
                setSelected(issue.number)
                setNotice(`Filed #${issue.number}.`)
              }}
            />
          )}
        </main>
        <aside className="detail" aria-label="Issue detail">
          {selectedIssue ? (
            <IssueDetail
              key={selectedIssue.number}
              issue={selectedIssue}
              issues={issues}
              user={user}
              people={people}
              labels={labels}
              version={version}
              personName={personName}
              labelName={labelName}
              onOpen={open}
              onChanged={(msg) => {
                refresh()
                setNotice(msg)
              }}
              onClose={() => setSelected(null)}
            />
          ) : (
            <p className="muted">Choose an issue to see its details.</p>
          )}
        </aside>
      </div>
    </div>
  )
}

function IssueRow({ issue, onOpen, extra }: { issue: Issue; onOpen: (n: number) => void; extra?: ReactNode }) {
  return (
    <li className="row">
      <button type="button" className="link" onClick={() => onOpen(issue.number)}>
        #{issue.number} {issue.title}
      </button>
      <span className="meta">
        {STATE_NAMES[issue.state]}
        {issue.priority ? ` · ${PRIORITY_NAMES[issue.priority]}` : ''}
        {extra ? <> · {extra}</> : null}
      </span>
    </li>
  )
}

function TriageView({ issues, onOpen, personName }: { issues: Issue[]; onOpen: (n: number) => void; personName: (id: string | null) => string }) {
  const pile = issues.filter((i) => i.state === 'new').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return (
    <section aria-labelledby="triage-h">
      <h2 id="triage-h">Triage: new issues, oldest first</h2>
      <p className="muted">
        For each one decide the type, priority, part of the app and owner, or mark it as waiting. Close repeats as duplicates.
      </p>
      {pile.length === 0 ? (
        <p>Nothing left to triage.</p>
      ) : (
        <ul className="rows">
          {pile.map((i) => (
            <IssueRow
              key={i.number}
              issue={i}
              onOpen={onOpen}
              extra={
                <>
                  filed {ago(i.createdAt)} by {personName(i.filedBy)}
                  {i.studio ? ` for ${i.studio}` : ''}
                </>
              }
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function MineView({ issues, user, onOpen, labelName }: { issues: Issue[]; user: Person; onOpen: (n: number) => void; labelName: (id: string | null) => string }) {
  const mine = issues
    .filter((i) => i.ownerId === user.id && i.state !== 'closed')
    .sort((a, b) => PRIORITY_RANK[a.priority ?? 'low'] - PRIORITY_RANK[b.priority ?? 'low'] || a.createdAt.localeCompare(b.createdAt))
  return (
    <section aria-labelledby="mine-h">
      <h2 id="mine-h">Assigned to me</h2>
      {mine.length === 0 ? (
        <p>Nothing assigned to you.</p>
      ) : (
        <ul className="rows">
          {mine.map((i) => (
            <IssueRow key={i.number} issue={i} onOpen={onOpen} extra={labelName(i.labelId)} />
          ))}
        </ul>
      )}
    </section>
  )
}

function MondayView({ issues, onOpen, personName }: { issues: Issue[]; onOpen: (n: number) => void; personName: (id: string | null) => string }) {
  const active = issues.filter((i) => i.state !== 'closed')
  const urgentUnowned = active.filter((i) => i.priority === 'urgent' && !i.ownerId)
  const urgent = active.filter((i) => i.priority === 'urgent' && i.ownerId)
  const unowned = active.filter((i) => !i.ownerId && i.priority !== 'urgent' && i.state !== 'new')
  const quiet = active.filter(isQuiet).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
  const all = [...active].sort((a, b) => PRIORITY_RANK[a.priority ?? 'low'] - PRIORITY_RANK[b.priority ?? 'low'] || a.number - b.number)
  return (
    <section aria-labelledby="monday-h">
      <h2 id="monday-h">Weekly review</h2>
      <section aria-labelledby="uu-h" className="callout">
        <h3 id="uu-h">Urgent with no owner ({urgentUnowned.length})</h3>
        {urgentUnowned.length === 0 ? (
          <p>Every urgent issue has an owner.</p>
        ) : (
          <ul className="rows">
            {urgentUnowned.map((i) => (
              <IssueRow key={i.number} issue={i} onOpen={onOpen} extra="needs an owner" />
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="urg-h">
        <h3 id="urg-h">Urgent ({urgent.length})</h3>
        <ul className="rows">
          {urgent.map((i) => (
            <IssueRow key={i.number} issue={i} onOpen={onOpen} extra={personName(i.ownerId)} />
          ))}
        </ul>
      </section>
      <section aria-labelledby="un-h">
        <h3 id="un-h">Nobody owns ({unowned.length})</h3>
        <ul className="rows">
          {unowned.map((i) => (
            <IssueRow key={i.number} issue={i} onOpen={onOpen} />
          ))}
        </ul>
      </section>
      <section aria-labelledby="q-h">
        <h3 id="q-h">Gone quiet: no activity for {QUIET_DAYS}+ days ({quiet.length})</h3>
        <ul className="rows">
          {quiet.map((i) => (
            <IssueRow key={i.number} issue={i} onOpen={onOpen} extra={`${personName(i.ownerId)}, quiet for ${daysSince(i.updatedAt)} days`} />
          ))}
        </ul>
      </section>
      <section aria-labelledby="all-h">
        <h3 id="all-h">Everything open ({all.length})</h3>
        <ul className="rows">
          {all.map((i) => (
            <IssueRow key={i.number} issue={i} onOpen={onOpen} extra={personName(i.ownerId)} />
          ))}
        </ul>
      </section>
    </section>
  )
}

function SearchView({ issues, onOpen, personName }: { issues: Issue[]; onOpen: (n: number) => void; personName: (id: string | null) => string }) {
  const [query, setQuery] = useState('')
  const [show, setShow] = useState<'all' | 'open' | 'closed'>('all')
  const results = issues
    .filter((i) => matches(i, query))
    .filter((i) => (show === 'all' ? true : show === 'closed' ? i.state === 'closed' : i.state !== 'closed'))
    .sort((a, b) => b.number - a.number)
  return (
    <section aria-labelledby="search-h">
      <h2 id="search-h">Search issues</h2>
      <div className="fields">
        <label>
          Search by words or number
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. waitlist or #431" />
        </label>
        <label>
          Show
          <select value={show} onChange={(e) => setShow(e.target.value as 'all' | 'open' | 'closed')}>
            <option value="all">All issues</option>
            <option value="open">Not closed</option>
            <option value="closed">Closed</option>
          </select>
        </label>
      </div>
      <p className="muted">{results.length} found</p>
      <ul className="rows">
        {results.map((i) => (
          <IssueRow
            key={i.number}
            issue={i}
            onOpen={onOpen}
            extra={i.state === 'closed' ? outcomeText(i) : personName(i.ownerId)}
          />
        ))}
      </ul>
    </section>
  )
}

function FileView({ issues, user, onOpen, onFiled }: { issues: Issue[]; user: Person; onOpen: (n: number) => void; onFiled: (i: Issue) => void }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [studio, setStudio] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const similar = useMemo(() => similarIssues(issues, title), [issues, title])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) {
      setError('Give the issue a title.')
      return
    }
    setBusy(true)
    try {
      const issue = await fileIssue({ title, body, studio: studio || null })
      setTitle('')
      setBody('')
      setStudio('')
      setError('')
      onFiled(issue)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="file-h">
      <h2 id="file-h">File an issue</h2>
      <p className="muted">Search first: it may already be reported. Similar issues appear as you type the title.</p>
      <form onSubmit={submit} className="stack">
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        {similar.length > 0 && (
          <div className="similar" aria-live="polite">
            <h3>Already reported?</h3>
            <ul className="rows">
              {similar.map((i) => (
                <IssueRow key={i.number} issue={i} onOpen={onOpen} extra={i.state === 'closed' ? outcomeText(i) : undefined} />
              ))}
            </ul>
          </div>
        )}
        <label>
          What happened
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} />
        </label>
        <label>
          Studio (if a studio reported it)
          <input value={studio} onChange={(e) => setStudio(e.target.value)} placeholder={user.role === 'support' ? 'e.g. Lotus Flow Yoga' : ''} />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div>
          <button type="submit" disabled={busy}>
            File issue
          </button>
        </div>
      </form>
    </section>
  )
}

interface DetailProps {
  issue: Issue
  issues: Issue[]
  user: Person
  people: Person[]
  labels: Label[]
  version: number
  personName: (id: string | null) => string
  labelName: (id: string | null) => string
  onOpen: (n: number) => void
  onChanged: (msg: string) => void
  onClose: () => void
}

function describeEvent(h: HistoryEvent, personName: (id: string | null) => string, labelName: (id: string | null) => string): string {
  const val = (v: string | null) => {
    if (v === null) return 'none'
    if (h.field === 'owner') return personName(v)
    if (h.field === 'label') return labelName(v)
    if (h.field === 'state') return STATE_NAMES[v as IssueState] ?? v
    if (h.field === 'priority') return PRIORITY_NAMES[v as Priority] ?? v
    if (h.field === 'type') return TYPE_NAMES[v as IssueType] ?? v
    if (h.field === 'outcome') return v === 'wont_do' ? "won't do" : v
    return v
  }
  const who = personName(h.by)
  let text: string
  switch (h.field) {
    case 'filed':
      text = `${who} filed it`
      break
    case 'outcome':
      if (h.to === null) text = `${who} cleared the outcome (${val(h.from)})`
      else if (h.to === 'duplicate') text = `${who} closed it as a duplicate of #${h.duplicateOf}`
      else text = `${who} closed it as ${val(h.to)}`
      break
    case 'state':
      text = h.from === 'closed' ? `${who} reopened it` : `${who} changed state from ${val(h.from)} to ${val(h.to)}`
      break
    case 'label':
      text = `${who} changed part of the app from ${val(h.from)} to ${val(h.to)}`
      break
    default:
      text = `${who} changed ${h.field} from ${val(h.from)} to ${val(h.to)}`
  }
  return h.reason ? `${text}: “${h.reason}”` : text
}

function IssueDetail({ issue, issues, user, people, labels, version, personName, labelName, onOpen, onChanged, onClose }: DetailProps) {
  const isTeam = user.role !== 'support'
  const [comments, setComments] = useState<Comment[]>([])
  const [history, setHistory] = useState<HistoryEvent[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [comment, setComment] = useState('')
  const [dialog, setDialog] = useState<'wait' | 'close' | 'reopen' | null>(null)

  useEffect(() => {
    void Promise.all([getComments(issue.number), getHistory(issue.number)]).then(([c, h]) => {
      setComments(c)
      setHistory(h)
    })
  }, [issue.number, version])

  const engineers = people.filter((p) => p.role !== 'support')
  const duplicates = issues.filter((i) => i.outcome === 'duplicate' && i.duplicateOf === issue.number)
  const closed = issue.state === 'closed'

  async function run(action: () => Promise<unknown>, msg: string): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      await action()
      onChanged(msg)
      return true
    } catch (err) {
      setError((err as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveDetails(f: { type: string; priority: string; labelId: string; ownerId: string }) {
    if (f.priority === 'urgent' && !f.ownerId) {
      setError('An urgent issue needs an owner. Choose who will pick it up.')
      return
    }
    const decided = Boolean(f.type && f.priority && f.labelId && f.ownerId)
    await run(async () => {
      await updateIssue(issue.number, {
        type: (f.type || null) as IssueType | null,
        priority: (f.priority || null) as Priority | null,
        labelId: f.labelId || null,
        ownerId: f.ownerId || null,
      })
      if (issue.state === 'new' && decided) await setState(issue.number, 'open')
    }, issue.state === 'new' && decided ? `#${issue.number} triaged and assigned to ${personName(f.ownerId)}.` : `Saved #${issue.number}.`)
  }

  function changeState(next: OpenState) {
    if (next === issue.state) return
    if (next === 'waiting') {
      setDialog('wait')
      return
    }
    void run(() => setState(issue.number, next), `#${issue.number} is now ${STATE_NAMES[next]}.`)
  }

  async function submitComment(e: FormEvent) {
    e.preventDefault()
    if (!comment.trim()) return
    const ok = await run(() => addComment(issue.number, comment), `Comment added to #${issue.number}.`)
    if (ok) setComment('')
  }

  const timeline = [
    ...history.map((h) => ({ at: h.at, key: h.id, kind: 'change' as const, text: describeEvent(h, personName, labelName) })),
    ...comments.map((c) => ({ at: c.at, key: c.id, kind: 'comment' as const, text: c.body, by: personName(c.by) })),
  ].sort((a, b) => a.at.localeCompare(b.at))

  return (
    <article aria-labelledby="issue-h">
      <div className="detail-head">
        <h2 id="issue-h">
          #{issue.number} {issue.title}
        </h2>
        <button type="button" onClick={onClose}>
          Close panel
        </button>
      </div>
      <p className="meta">
        Filed {formatDate(issue.createdAt)} by {personName(issue.filedBy)}
        {issue.studio ? ` for ${issue.studio}` : ''} · last activity {ago(issue.updatedAt)}
      </p>
      {issue.body && <p className="body">{issue.body}</p>}

      <dl className="facts">
        <dt>State</dt>
        <dd>{closed ? outcomeText(issue) : STATE_NAMES[issue.state]}</dd>
        {issue.state === 'waiting' && (
          <>
            <dt>Why it's waiting</dt>
            <dd>{issue.waitingReason ?? 'No reason given'}</dd>
          </>
        )}
        <dt>Type</dt>
        <dd>{issue.type ? TYPE_NAMES[issue.type] : 'Not decided'}</dd>
        <dt>Priority</dt>
        <dd>{issue.priority ? PRIORITY_NAMES[issue.priority] : 'Not decided'}</dd>
        <dt>Part of the app</dt>
        <dd>{issue.labelId ? labelName(issue.labelId) : 'Not decided'}</dd>
        <dt>Owner</dt>
        <dd>{personName(issue.ownerId)}</dd>
        {closed && issue.closedBy && (
          <>
            <dt>Closed</dt>
            <dd>
              {formatDate(issue.closedAt ?? issue.updatedAt)} by {personName(issue.closedBy)}
            </dd>
          </>
        )}
      </dl>

      {issue.outcome === 'duplicate' && issue.duplicateOf !== null && (
        <p>
          Duplicate of{' '}
          <button type="button" className="link" onClick={() => onOpen(issue.duplicateOf!)}>
            #{issue.duplicateOf} {issues.find((i) => i.number === issue.duplicateOf)?.title}
          </button>
        </p>
      )}

      {duplicates.length > 0 && (
        <section aria-labelledby="dups-h">
          <h3 id="dups-h">Also reported by ({duplicates.length})</h3>
          <ul className="rows">
            {duplicates.map((d) => (
              <li key={d.number} className="row">
                <button type="button" className="link" onClick={() => onOpen(d.number)}>
                  #{d.number} {d.title}
                </button>
                <span className="meta">
                  {d.studio ?? `${personName(d.filedBy)} (team)`} · {formatDate(d.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {isTeam && !closed && (
        <section aria-labelledby="change-h">
          <h3 id="change-h">{issue.state === 'new' ? 'Triage' : 'Change'}</h3>
          <div className="state-group" role="group" aria-label="State">
            <label>
              State
              <select value={issue.state} disabled={busy} onChange={(e) => changeState(e.target.value as OpenState)}>
                <option value="new">New</option>
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="waiting">Waiting</option>
              </select>
            </label>
            <button type="button" disabled={busy || issue.state === 'waiting'} onClick={() => setDialog('wait')}>
              Wait…
            </button>
          </div>
          <DetailsForm
            key={`${issue.type}-${issue.priority}-${issue.labelId}-${issue.ownerId}`}
            issue={issue}
            labels={labels}
            engineers={engineers}
            busy={busy}
            onSave={saveDetails}
          />
          <div>
            <button type="button" disabled={busy} onClick={() => setDialog('close')}>
              Close issue…
            </button>
          </div>
        </section>
      )}

      {closed && (
        <div>
          <button type="button" disabled={busy} onClick={() => setDialog('reopen')}>
            Reopen…
          </button>
        </div>
      )}

      <section aria-labelledby="timeline-h">
        <h3 id="timeline-h">Timeline</h3>
        <ol className="timeline">
          {timeline.map((t) => (
            <li key={t.key} className={t.kind}>
              <span className="when">{formatDateTime(t.at)}</span>{' '}
              {t.kind === 'comment' ? (
                <>
                  <strong>{t.by}</strong> commented: {t.text}
                </>
              ) : (
                t.text
              )}
            </li>
          ))}
        </ol>
        <form onSubmit={submitComment} className="stack">
          <label>
            Add a comment
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} />
          </label>
          <div>
            <button type="submit" disabled={busy || !comment.trim()}>
              Comment
            </button>
          </div>
        </form>
      </section>

      {dialog === 'wait' && (
        <WaitDialog
          issue={issue}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            const ok = await run(() => setState(issue.number, 'waiting', reason), `#${issue.number} is now waiting.`)
            if (ok) setDialog(null)
          }}
        />
      )}
      {dialog === 'close' && (
        <CloseDialog
          issue={issue}
          issues={issues}
          onCancel={() => setDialog(null)}
          onConfirm={async (c) => {
            const ok = await run(() => closeIssue(issue.number, c), `Closed #${issue.number}.`)
            if (ok) setDialog(null)
          }}
        />
      )}
      {dialog === 'reopen' && (
        <ReopenDialog
          issue={issue}
          ownerName={issue.ownerId ? personName(issue.ownerId) : null}
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            const ok = await run(
              () => reopenIssue(issue.number, reason),
              `Reopened #${issue.number}${issue.ownerId ? `; it's back with ${personName(issue.ownerId)}` : ''}.`,
            )
            if (ok) setDialog(null)
          }}
        />
      )}
    </article>
  )
}

function DetailsForm({
  issue,
  labels,
  engineers,
  busy,
  onSave,
}: {
  issue: Issue
  labels: Label[]
  engineers: Person[]
  busy: boolean
  onSave: (f: { type: string; priority: string; labelId: string; ownerId: string }) => Promise<void>
}) {
  const [type, setType] = useState<string>(issue.type ?? '')
  const [priority, setPriority] = useState<string>(issue.priority ?? '')
  const [labelId, setLabelId] = useState<string>(issue.labelId ?? '')
  const [ownerId, setOwnerId] = useState<string>(issue.ownerId ?? '')
  return (
          <form onSubmit={(e) => {
            e.preventDefault()
            void onSave({ type, priority, labelId, ownerId })
          }} className="fields">
            <label>
              Type
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Not decided</option>
                <option value="bug">Bug</option>
                <option value="request">Request</option>
              </select>
            </label>
            <label>
              Priority
              <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="">Not decided</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label>
              Part of the app
              <select value={labelId} onChange={(e) => setLabelId(e.target.value)}>
                <option value="">Not decided</option>
                {labels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Owner
              <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                <option value="">Nobody</option>
                {engineers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {priority === 'urgent' && !ownerId && <p className="hint">Urgent issues need an owner.</p>}
            <div>
              <button type="submit" disabled={busy}>
                {issue.state === 'new' ? 'Save triage' : 'Save details'}
              </button>
            </div>
          </form>
  )
}

function WaitDialog({ issue, onCancel, onConfirm }: { issue: Issue; onCancel: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal title={`Mark #${issue.number} as waiting`} onClose={onCancel}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!reason.trim()) return
          setBusy(true)
          await onConfirm(reason.trim())
          setBusy(false)
        }}
      >
        <p className="muted">Waiting means you've decided not to do it yet. Its priority stays as it is.</p>
        <label>
          Why is it waiting?
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} required />
        </label>
        <div className="actions">
          <button type="submit" disabled={busy || !reason.trim()}>
            Mark as waiting
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  )
}

type CloseChoice = { outcome: 'done' } | { outcome: 'wont_do'; reason: string } | { outcome: 'duplicate'; duplicateOf: number }

function CloseDialog({ issue, issues, onCancel, onConfirm }: { issue: Issue; issues: Issue[]; onCancel: () => void; onConfirm: (c: CloseChoice) => Promise<void> }) {
  const [outcome, setOutcome] = useState<'done' | 'wont_do' | 'duplicate'>('done')
  const [reason, setReason] = useState('')
  const [dupText, setDupText] = useState('')
  const [busy, setBusy] = useState(false)
  const dupNum = Number(dupText.replace(/^#/, '').trim())
  const original = Number.isInteger(dupNum) && dupNum !== issue.number ? issues.find((i) => i.number === dupNum) : undefined
  const suggestions = useMemo(() => similarIssues(issues.filter((i) => i.number !== issue.number), issue.title), [issues, issue])
  const ready = outcome === 'done' || (outcome === 'wont_do' && reason.trim() !== '') || (outcome === 'duplicate' && original !== undefined)

  return (
    <Modal title={`Close #${issue.number}`} onClose={onCancel}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!ready) return
          setBusy(true)
          const c: CloseChoice =
            outcome === 'done' ? { outcome } : outcome === 'wont_do' ? { outcome, reason: reason.trim() } : { outcome, duplicateOf: dupNum }
          await onConfirm(c)
          setBusy(false)
        }}
      >
        <fieldset>
          <legend>Outcome</legend>
          <label className="inline">
            <input type="radio" name="outcome" checked={outcome === 'done'} onChange={() => setOutcome('done')} /> Done
          </label>
          <label className="inline">
            <input type="radio" name="outcome" checked={outcome === 'wont_do'} onChange={() => setOutcome('wont_do')} /> Won't do
          </label>
          <label className="inline">
            <input type="radio" name="outcome" checked={outcome === 'duplicate'} onChange={() => setOutcome('duplicate')} /> Duplicate
          </label>
        </fieldset>
        {outcome === 'wont_do' && (
          <label>
            Why won't it be done?
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} required />
          </label>
        )}
        {outcome === 'duplicate' && (
          <>
            <label>
              Duplicate of issue number
              <input value={dupText} onChange={(e) => setDupText(e.target.value)} inputMode="numeric" placeholder="e.g. 431" required />
            </label>
            {dupText && !original && <p className="hint">Enter the number of another existing issue.</p>}
            {original && (
              <p className="muted">
                Original: #{original.number} {original.title}
              </p>
            )}
            {suggestions.length > 0 && (
              <div>
                <p className="muted">Possible originals:</p>
                <ul className="rows">
                  {suggestions.map((s) => (
                    <li key={s.number}>
                      <button type="button" className="link" onClick={() => setDupText(String(s.number))}>
                        #{s.number} {s.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        <div className="actions">
          <button type="submit" disabled={busy || !ready}>
            Close issue
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ReopenDialog({ issue, ownerName, onCancel, onConfirm }: { issue: Issue; ownerName: string | null; onCancel: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal title={`Reopen #${issue.number}`} onClose={onCancel}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!reason.trim()) return
          setBusy(true)
          await onConfirm(reason.trim())
          setBusy(false)
        }}
      >
        <p className="muted">
          {ownerName
            ? `It goes back to ${ownerName}, who decides whether to handle it or send it back to triage.`
            : 'It has no owner, so it will need triage.'}
        </p>
        <label>
          Why is it being reopened?
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} required />
        </label>
        <div className="actions">
          <button type="submit" disabled={busy || !reason.trim()}>
            Reopen issue
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  )
}
