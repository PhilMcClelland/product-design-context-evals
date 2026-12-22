// Issue triage app; support gets two tabs, "Search" and "File new", and the filing form lives only in "File new".
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, ReactNode } from 'react'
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
import type { Comment, HistoryEvent, Issue, IssueState, IssueType, Label, Outcome, Person, Priority } from './api/issues'
import './App.css'

interface Data {
  user: Person
  people: Person[]
  labels: Label[]
  issues: Issue[]
  comments: Comment[]
  history: HistoryEvent[]
}

const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low']
const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 }
const PRIORITY_NAMES: Record<Priority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' }
const TYPE_NAMES: Record<IssueType, string> = { bug: 'Bug', request: 'Request' }
const STATE_NAMES: Record<IssueState, string> = {
  new: 'To triage',
  open: 'Open',
  in_progress: 'In progress',
  waiting: 'Waiting',
  closed: 'Closed',
}
const OUTCOME_NAMES: Record<Outcome, string> = { done: 'Done', wont_do: "Won't do", duplicate: 'Duplicate' }
const QUIET_DAYS = 14
const STOP_WORDS = new Set(['when', 'with', 'from', 'that', 'this', 'their', 'there', 'into', 'have', 'they', 'after', 'before', 'doesn', 'isn'])

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function fmt(iso: string): string {
  return new Date(iso).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' })
}

function daysSince(iso: string): number {
  return Math.round((Date.parse(today() + 'T00:00:00Z') - Date.parse(iso.slice(0, 10) + 'T00:00:00Z')) / 86400000)
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function outcomeText(i: Issue): string {
  if (i.outcome === 'wont_do') return i.outcomeReason ? `Won't do: ${i.outcomeReason}` : "Won't do"
  if (i.outcome === 'duplicate') return `Duplicate of #${i.duplicateOf}`
  if (i.outcome === 'done') return 'Done'
  return ''
}

function matchesSearch(issue: Issue, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return false
  const num = q.replace(/^#/, '')
  if (/^\d+$/.test(num) && String(issue.number) === num) return true
  const title = issue.title.toLowerCase()
  return q.split(/\s+/).every((w) => title.includes(w))
}

function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w))
}

function similarIssues(issues: Issue[], title: string, exclude?: number): Issue[] {
  const words = new Set(keywords(title))
  if (words.size === 0) return []
  return issues
    .filter((i) => i.number !== exclude)
    .map((i) => ({ i, score: keywords(i.title).filter((w) => words.has(w)).length }))
    .filter((x) => x.score >= Math.min(2, words.size))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.i)
}

function byPriority(a: Issue, b: Issue): number {
  const pa = a.priority ? PRIORITY_RANK[a.priority] : 9
  const pb = b.priority ? PRIORITY_RANK[b.priority] : 9
  return pa - pb || a.createdAt.localeCompare(b.createdAt)
}

export default function App() {
  const [data, setData] = useState<Data | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState('')
  const [openNumber, setOpenNumber] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    let live = true
    Promise.all([getCurrentUser(), getPeople(), getLabels(), getIssues(), getComments(), getHistory()])
      .then(([user, people, labels, issues, comments, history]) => {
        if (live) setData({ user, people, labels, issues, comments, history })
      })
      .catch((e: unknown) => {
        if (live) setLoadError(errorText(e))
      })
    return () => {
      live = false
    }
  }, [])

  const reload = useCallback(async () => {
    const [issues, comments, history] = await Promise.all([getIssues(), getComments(), getHistory()])
    setData((d) => (d ? { ...d, issues, comments, history } : d))
  }, [])

  const openIssue = useCallback((n: number) => {
    if (document.activeElement instanceof HTMLElement && !document.activeElement.closest('[role="dialog"]')) {
      opener.current = document.activeElement
    }
    setNotice(null)
    setOpenNumber(n)
  }, [])

  const closeDialog = useCallback(() => {
    setOpenNumber(null)
    setNotice(null)
    opener.current?.focus()
  }, [])

  if (loadError) return <main className="app"><h1>Issues</h1><p className="error" role="alert">Couldn't load issues: {loadError}</p></main>
  if (!data) return <main className="app"><h1>Issues</h1><p role="status">Loading…</p></main>

  const { user } = data
  const isSupport = user.role === 'support'
  const tabs: { id: string; label: string; panel: ReactNode }[] = isSupport
    ? [
        { id: 'search', label: 'Search', panel: <SearchPanel data={data} onOpen={openIssue} /> },
        { id: 'file', label: 'File new', panel: <FilePanel data={data} onFiled={reload} onOpen={openIssue} /> },
      ]
    : [
        { id: 'triage', label: 'Triage', panel: <TriagePanel data={data} onOpen={openIssue} /> },
        { id: 'mine', label: 'My issues', panel: <MinePanel data={data} onOpen={openIssue} /> },
        ...(user.role === 'lead' ? [{ id: 'monday', label: 'Monday review', panel: <MondayPanel data={data} onOpen={openIssue} /> }] : []),
        { id: 'search', label: 'Search', panel: <SearchPanel data={data} onOpen={openIssue} /> },
        { id: 'file', label: 'File new', panel: <FilePanel data={data} onFiled={reload} onOpen={openIssue} /> },
      ]
  const current = tabs.some((t) => t.id === tab) ? tab : tabs[0].id
  const openIssueData = openNumber === null ? undefined : data.issues.find((i) => i.number === openNumber)

  return (
    <div className="app">
      <header>
        <h1>Larkspur issues</h1>
        <p>
          Signed in as <strong>{user.name}</strong> ({user.role === 'support' ? 'support access' : user.role})
        </p>
      </header>
      <Tabs tabs={tabs} current={current} onChange={setTab} />
      {tabs.map((t) => (
        <section key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={t.id !== current} tabIndex={0}>
          {t.panel}
        </section>
      ))}
      {openIssueData && (
        <IssueDialog
          key={openIssueData.number}
          issue={openIssueData}
          data={data}
          notice={notice}
          setNotice={setNotice}
          reload={reload}
          onOpen={openIssue}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}

function Tabs({ tabs, current, onChange }: { tabs: { id: string; label: string }[]; current: string; onChange: (id: string) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  function onKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = -1
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = tabs.length - 1
    if (next < 0) return
    e.preventDefault()
    onChange(tabs[next].id)
    refs.current[tabs[next].id]?.focus()
  }
  return (
    <div role="tablist" aria-label="Views">
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[t.id] = el
          }}
          type="button"
          role="tab"
          id={`tab-${t.id}`}
          aria-selected={t.id === current}
          aria-controls={`panel-${t.id}`}
          tabIndex={t.id === current ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

function IssueList({ issues, data, onOpen, extra, empty }: { issues: Issue[]; data: Data; onOpen: (n: number) => void; extra?: (i: Issue) => ReactNode; empty: string }) {
  if (issues.length === 0) return <p>{empty}</p>
  const nameOf = (id: string | null) => data.people.find((p) => p.id === id)?.name ?? 'Nobody'
  const labelOf = (id: string | null) => data.labels.find((l) => l.id === id)?.name
  return (
    <ul className="issues">
      {issues.map((i) => (
        <li key={i.number}>
          <button type="button" className="link" onClick={() => onOpen(i.number)}>
            #{i.number} {i.title}
          </button>
          <div className="meta">
            {i.state === 'closed' ? `Closed: ${outcomeText(i)}` : STATE_NAMES[i.state]}
            {i.priority && (
              <>
                {' · '}
                <span className={i.priority === 'urgent' ? 'urgent' : undefined}>{PRIORITY_NAMES[i.priority]}</span>
              </>
            )}
            {i.type && ` · ${TYPE_NAMES[i.type]}`}
            {labelOf(i.labelId) && ` · ${labelOf(i.labelId)}`}
            {i.state !== 'closed' && ` · Owner: ${nameOf(i.ownerId)}`}
            {i.studio && ` · From ${i.studio}`}
            {extra && <> · {extra(i)}</>}
          </div>
        </li>
      ))}
    </ul>
  )
}

function TriagePanel({ data, onOpen }: { data: Data; onOpen: (n: number) => void }) {
  const pile = data.issues.filter((i) => i.state === 'new').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return (
    <>
      <h2>Triage pile ({pile.length})</h2>
      <p>Oldest first. For each one decide the type, priority, part of the app and owner, or make it wait with a reason. Close repeats as duplicates.</p>
      <IssueList issues={pile} data={data} onOpen={onOpen} empty="Nothing left to triage." extra={(i) => `filed ${plural(daysSince(i.createdAt), 'day')} ago`} />
    </>
  )
}

const STATE_ORDER: Record<IssueState, number> = { in_progress: 0, open: 1, new: 2, waiting: 3, closed: 4 }

function MinePanel({ data, onOpen }: { data: Data; onOpen: (n: number) => void }) {
  const mine = data.issues
    .filter((i) => i.ownerId === data.user.id && i.state !== 'closed')
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || byPriority(a, b))
  const closed = data.issues
    .filter((i) => i.ownerId === data.user.id && i.state === 'closed')
    .sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? ''))
    .slice(0, 5)
  return (
    <>
      <h2>Assigned to me ({mine.length})</h2>
      <IssueList issues={mine} data={data} onOpen={onOpen} empty="Nothing assigned to you." extra={(i) => `last activity ${plural(daysSince(i.updatedAt), 'day')} ago`} />
      <h3>Recently closed</h3>
      <IssueList issues={closed} data={data} onOpen={onOpen} empty="None yet." />
    </>
  )
}

function MondayPanel({ data, onOpen }: { data: Data; onOpen: (n: number) => void }) {
  const live = data.issues.filter((i) => i.state !== 'closed')
  const urgentUnowned = live.filter((i) => i.priority === 'urgent' && !i.ownerId).sort(byPriority)
  const urgentOwned = live.filter((i) => i.priority === 'urgent' && i.ownerId).sort(byPriority)
  const unowned = live.filter((i) => !i.ownerId && i.priority !== 'urgent').sort(byPriority)
  const quiet = live
    .filter((i) => i.ownerId && i.state !== 'waiting' && daysSince(i.updatedAt) >= QUIET_DAYS)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
  const waiting = live.filter((i) => i.state === 'waiting').sort(byPriority)
  const everything = [...live].sort(byPriority)
  return (
    <>
      <h2>Monday review</h2>
      <h3>Urgent with no owner ({urgentUnowned.length})</h3>
      <IssueList issues={urgentUnowned} data={data} onOpen={onOpen} empty="Every urgent issue has an owner." />
      <h3>Urgent ({urgentOwned.length})</h3>
      <IssueList issues={urgentOwned} data={data} onOpen={onOpen} empty="Nothing else urgent." />
      <h3>Nobody owns ({unowned.length})</h3>
      <IssueList issues={unowned} data={data} onOpen={onOpen} empty="Everything has an owner." />
      <h3>Gone quiet: no activity for {QUIET_DAYS}+ days ({quiet.length})</h3>
      <IssueList issues={quiet} data={data} onOpen={onOpen} empty="Nothing has gone quiet." extra={(i) => `quiet for ${plural(daysSince(i.updatedAt), 'day')}`} />
      <h3>Waiting ({waiting.length})</h3>
      <IssueList issues={waiting} data={data} onOpen={onOpen} empty="Nothing is waiting." extra={(i) => `waiting: ${i.waitingReason ?? 'no reason given'}`} />
      <h3>Everything open ({everything.length})</h3>
      <IssueList issues={everything} data={data} onOpen={onOpen} empty="Nothing open." />
    </>
  )
}

function SearchPanel({ data, onOpen }: { data: Data; onOpen: (n: number) => void }) {
  const [query, setQuery] = useState('')
  const results = data.issues.filter((i) => matchesSearch(i, query)).sort((a, b) => b.number - a.number)
  return (
    <>
      <h2>Search</h2>
      <div className="field">
        <label htmlFor="search-query">Search issues</label>
        <input id="search-query" type="search" aria-describedby="search-hint" value={query} onChange={(e) => setQuery(e.target.value)} />
        <span id="search-hint" className="meta">Words from the issue's name, or its number</span>
      </div>
      {query.trim() && (
        <>
          <p role="status">{plural(results.length, 'matching issue')}</p>
          <IssueList issues={results} data={data} onOpen={onOpen} empty="Nothing matches. It may not have been reported yet." />
        </>
      )}
    </>
  )
}

function FilePanel({ data, onFiled, onOpen }: { data: Data; onFiled: () => Promise<void>; onOpen: (n: number) => void }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [studio, setStudio] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const similar = similarIssues(data.issues, title)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setStatus(null)
    if (!title.trim()) {
      setError('Give the issue a title.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const issue = await fileIssue({ title, body, studio: studio.trim() || null })
      setTitle('')
      setBody('')
      setStudio('')
      setStatus(`Filed #${issue.number}: ${issue.title}`)
      await onFiled()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2>File new</h2>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="file-title">Title</label>
          <input id="file-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="file-body">Details</label>
          <textarea id="file-body" value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="file-studio">Studio</label>
          <input id="file-studio" type="text" value={studio} onChange={(e) => setStudio(e.target.value)} />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>File issue</button>
        <p role="status" className="notice">{status}</p>
      </form>
      {similar.length > 0 && (
        <>
          <h3>Already reported?</h3>
          <IssueList issues={similar} data={data} onOpen={onOpen} empty="" />
        </>
      )}
    </>
  )
}

function IssueDialog({
  issue,
  data,
  notice,
  setNotice,
  reload,
  onOpen,
  onClose,
}: {
  issue: Issue
  data: Data
  notice: string | null
  setNotice: (s: string | null) => void
  reload: () => Promise<void>
  onOpen: (n: number) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const isTeam = data.user.role !== 'support'
  const nameOf = (id: string | null) => (id ? data.people.find((p) => p.id === id)?.name ?? id : 'Nobody')
  const labelOf = (id: string | null) => (id ? data.labels.find((l) => l.id === id)?.name ?? id : 'Not decided')
  const titleId = `issue-${issue.number}-title`

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  async function run(action: () => Promise<string>) {
    setBusy(true)
    setError(null)
    try {
      const msg = await action()
      await reload()
      setNotice(msg)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const original = issue.duplicateOf ? data.issues.find((i) => i.number === issue.duplicateOf) : undefined
  const duplicates = data.issues.filter((i) => i.duplicateOf === issue.number)

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={dialogRef}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
        }}
      >
        <div className="dialog-head">
          <h2 id={titleId}>
            #{issue.number} {issue.title}
          </h2>
          <button type="button" onClick={onClose}>Close</button>
        </div>
        <p role="status" className="notice">{notice}</p>
        {error && <p className="error" role="alert">{error}</p>}

        <dl className="facts">
          <dt>State</dt>
          <dd>{issue.state === 'closed' ? `Closed: ${outcomeText(issue)}` : STATE_NAMES[issue.state]}</dd>
          {issue.state === 'waiting' && (
            <>
              <dt>Waiting because</dt>
              <dd>{issue.waitingReason ?? 'No reason given'}</dd>
            </>
          )}
          {issue.state === 'closed' && issue.closedAt && (
            <>
              <dt>Closed</dt>
              <dd>
                {fmt(issue.closedAt)} by {nameOf(issue.closedBy)}
              </dd>
            </>
          )}
          <dt>Type</dt>
          <dd>{issue.type ? TYPE_NAMES[issue.type] : 'Not decided'}</dd>
          <dt>Priority</dt>
          <dd className={issue.priority === 'urgent' ? 'urgent' : undefined}>{issue.priority ? PRIORITY_NAMES[issue.priority] : 'Not decided'}</dd>
          <dt>Part of the app</dt>
          <dd>{labelOf(issue.labelId)}</dd>
          <dt>Owner</dt>
          <dd>{nameOf(issue.ownerId)}</dd>
          <dt>Filed</dt>
          <dd>
            {fmt(issue.createdAt)} by {nameOf(issue.filedBy)}
            {issue.studio ? ` for ${issue.studio}` : ''}
          </dd>
          <dt>Last activity</dt>
          <dd>
            {fmt(issue.updatedAt)} ({plural(daysSince(issue.updatedAt), 'day')} ago)
          </dd>
        </dl>
        {issue.body && <p className="body">{issue.body}</p>}

        {issue.outcome === 'duplicate' && issue.duplicateOf && (
          <p>
            Duplicate of{' '}
            <button type="button" className="link" onClick={() => onOpen(issue.duplicateOf!)}>
              #{issue.duplicateOf} {original?.title ?? ''}
            </button>
            {original && ` (${original.state === 'closed' ? `closed: ${outcomeText(original)}` : STATE_NAMES[original.state]})`}
          </p>
        )}
        {duplicates.length > 0 && (
          <>
            <h3>Also reported by ({duplicates.length})</h3>
            <ul>
              {duplicates.map((d) => (
                <li key={d.number}>
                  <button type="button" className="link" onClick={() => onOpen(d.number)}>
                    #{d.number} {d.title}
                  </button>{' '}
                  — {d.studio ?? nameOf(d.filedBy)}, {fmt(d.createdAt)}
                </li>
              ))}
            </ul>
          </>
        )}

        {isTeam && issue.state !== 'closed' && <TeamControls issue={issue} data={data} busy={busy} run={run} onOpen={onOpen} />}
        {issue.state === 'closed' && <ReopenForm issue={issue} data={data} busy={busy} run={run} />}

        <Timeline issue={issue} data={data} />
        <CommentForm issue={issue} busy={busy} run={run} />
      </div>
    </div>
  )
}

type Run = (action: () => Promise<string>) => Promise<void>

function TeamControls({ issue, data, busy, run, onOpen }: { issue: Issue; data: Data; busy: boolean; run: Run; onOpen: (n: number) => void }) {
  const [type, setType] = useState<string>(issue.type ?? '')
  const [priority, setPriority] = useState<string>(issue.priority ?? '')
  const [labelId, setLabelId] = useState<string>(issue.labelId ?? '')
  const [ownerId, setOwnerId] = useState<string>(issue.ownerId ?? '')
  const [waitReason, setWaitReason] = useState('')
  const [outcome, setOutcome] = useState<Outcome>('done')
  const [wontReason, setWontReason] = useState('')
  const [dupOf, setDupOf] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const team = data.people.filter((p) => p.role !== 'support')
  const nameOf = (id: string | null) => data.people.find((p) => p.id === id)?.name ?? 'Nobody'
  const isNew = issue.state === 'new'
  const n = issue.number
  const similar = isNew ? similarIssues(data.issues, issue.title, n) : []

  async function saveDetails() {
    const changes = {
      type: (type || null) as IssueType | null,
      priority: (priority || null) as Priority | null,
      labelId: labelId || null,
      ownerId: ownerId || null,
    }
    const changed = Object.fromEntries(Object.entries(changes).filter(([k, v]) => issue[k as keyof typeof changes] !== v))
    if (Object.keys(changed).length > 0) await updateIssue(n, changed)
  }

  function submitDetails(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    if (priority === 'urgent' && !ownerId) {
      setFormError('An urgent issue needs an owner. Choose who picks it up.')
      return
    }
    if (isNew && (!type || !priority || !labelId || !ownerId)) {
      setFormError('To finish triage, choose a type, priority, part of the app and owner, or make it wait below.')
      return
    }
    void run(async () => {
      await saveDetails()
      if (isNew) {
        await setState(n, 'open')
        return `Triaged: ${nameOf(ownerId)} owns it.`
      }
      return 'Saved.'
    })
  }

  function submitWait(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    if (!waitReason.trim()) {
      setFormError('Say why it should wait.')
      return
    }
    if (priority === 'urgent' && !ownerId) {
      setFormError('An urgent issue needs an owner, even while it waits.')
      return
    }
    void run(async () => {
      await saveDetails()
      await setState(n, 'waiting', waitReason)
      return 'Now waiting. Its priority is kept.'
    })
  }

  function move(state: Exclude<IssueState, 'closed'>, msg: string) {
    setFormError(null)
    if (state !== 'new' && state !== 'waiting' && !issue.ownerId) {
      setFormError('Give it an owner first.')
      return
    }
    void run(async () => {
      await setState(n, state)
      return msg
    })
  }

  function submitClose(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    if (outcome === 'wont_do') {
      if (!wontReason.trim()) {
        setFormError("Say why it won't be done.")
        return
      }
      void run(async () => {
        await closeIssue(n, { outcome: 'wont_do', reason: wontReason })
        return "Closed as won't do."
      })
    } else if (outcome === 'duplicate') {
      const target = Number(dupOf.trim().replace(/^#/, ''))
      if (!Number.isInteger(target) || !data.issues.some((i) => i.number === target)) {
        setFormError('Enter the number of the original issue.')
        return
      }
      if (target === n) {
        setFormError("An issue can't be a duplicate of itself.")
        return
      }
      void run(async () => {
        await closeIssue(n, { outcome: 'duplicate', duplicateOf: target })
        return `Closed as a duplicate of #${target}.`
      })
    } else {
      void run(async () => {
        await closeIssue(n, { outcome: 'done' })
        return 'Closed as done.'
      })
    }
  }

  return (
    <>
      {formError && <p className="error" role="alert">{formError}</p>}
      <form onSubmit={submitDetails}>
        <fieldset>
          <legend>{isNew ? 'Triage' : 'Details'}</legend>
          <div className="row">
            <div className="field">
              <label htmlFor="f-type">Type</label>
              <select id="f-type" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Not decided</option>
                <option value="bug">Bug</option>
                <option value="request">Request</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-priority">Priority</label>
              <select id="f-priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="">Not decided</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY_NAMES[p]}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-label">Part of the app</label>
              <select id="f-label" value={labelId} onChange={(e) => setLabelId(e.target.value)}>
                <option value="">Not decided</option>
                {data.labels.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-owner">Owner</label>
              <select id="f-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                <option value="">Nobody yet</option>
                {team.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <button type="submit" disabled={busy}>{isNew ? 'Save triage' : 'Save details'}</button>
          </div>
        </fieldset>
      </form>

      {similar.length > 0 && (
        <>
          <h3>Possibly the same problem</h3>
          <ul>
            {similar.map((s) => (
              <li key={s.number}>
                <button type="button" className="link" onClick={() => onOpen(s.number)}>
                  #{s.number} {s.title}
                </button>{' '}
                ({s.state === 'closed' ? `closed: ${outcomeText(s)}` : STATE_NAMES[s.state]})
              </li>
            ))}
          </ul>
        </>
      )}

      {!isNew && (
        <fieldset>
          <legend>Move it along</legend>
          <div className="row">
            {issue.state === 'open' && <button type="button" disabled={busy} onClick={() => move('in_progress', 'Work started.')}>Start work</button>}
            {issue.state === 'in_progress' && <button type="button" disabled={busy} onClick={() => move('open', 'Moved back to open.')}>Pause work</button>}
            {issue.state === 'waiting' && <button type="button" disabled={busy} onClick={() => move('open', 'No longer waiting.')}>Stop waiting</button>}
            <button type="button" disabled={busy} onClick={() => move('new', 'Sent back to triage.')}>Send back to triage</button>
          </div>
        </fieldset>
      )}

      {issue.state !== 'waiting' && (
        <form onSubmit={submitWait}>
          <fieldset>
            <legend>Wait</legend>
            <div className="field">
              <label htmlFor="f-wait">Why wait?</label>
              <textarea id="f-wait" value={waitReason} onChange={(e) => setWaitReason(e.target.value)} />
            </div>
            <button type="submit" disabled={busy}>Make it wait</button>
          </fieldset>
        </form>
      )}

      <form onSubmit={submitClose}>
        <fieldset>
          <legend>Close</legend>
          <div className="row">
            <div className="field">
              <label htmlFor="f-outcome">Outcome</label>
              <select id="f-outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as Outcome)}>
                <option value="done">Done</option>
                <option value="wont_do">Won't do</option>
                <option value="duplicate">Duplicate</option>
              </select>
            </div>
            {outcome === 'wont_do' && (
              <div className="field">
                <label htmlFor="f-wont">Why not?</label>
                <textarea id="f-wont" value={wontReason} onChange={(e) => setWontReason(e.target.value)} />
              </div>
            )}
            {outcome === 'duplicate' && (
              <div className="field">
                <label htmlFor="f-dup">Duplicate of issue number</label>
                <input id="f-dup" type="text" inputMode="numeric" value={dupOf} onChange={(e) => setDupOf(e.target.value)} />
              </div>
            )}
            <button type="submit" disabled={busy}>Close issue</button>
          </div>
        </fieldset>
      </form>
    </>
  )
}

function ReopenForm({ issue, data, busy, run }: { issue: Issue; data: Data; busy: boolean; run: Run }) {
  const [reason, setReason] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const owner = data.people.find((p) => p.id === issue.ownerId)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!reason.trim()) {
      setFormError('Say why it is being reopened.')
      return
    }
    setFormError(null)
    void run(async () => {
      await reopenIssue(issue.number, reason)
      return owner
        ? `Reopened. It's back with ${owner.name}, who decides whether to handle it or send it back to triage.`
        : 'Reopened. It has no owner yet.'
    })
  }

  return (
    <form onSubmit={submit}>
      <fieldset>
        <legend>Reopen</legend>
        <p>{owner ? `Reopening sends it back to ${owner.name}.` : 'It has no owner yet.'}</p>
        <div className="field">
          <label htmlFor="f-reopen">Why reopen?</label>
          <textarea id="f-reopen" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {formError && <p className="error" role="alert">{formError}</p>}
        <button type="submit" disabled={busy}>Reopen</button>
      </fieldset>
    </form>
  )
}

function describe(h: HistoryEvent, data: Data): string {
  const person = (id: string | null) => (id ? data.people.find((p) => p.id === id)?.name ?? id : 'nobody')
  const label = (id: string | null) => (id ? data.labels.find((l) => l.id === id)?.name ?? id : 'not set')
  const state = (s: string | null) => (s ? STATE_NAMES[s as IssueState] ?? s : 'not set')
  const prio = (p: string | null) => (p ? PRIORITY_NAMES[p as Priority] ?? p : 'not set')
  const type = (t: string | null) => (t ? TYPE_NAMES[t as IssueType] ?? t : 'not set')
  switch (h.field) {
    case 'filed':
      return 'filed it'
    case 'state':
      if (h.from === 'closed') return 'reopened it'
      if (h.to === 'closed') return 'closed it'
      return `moved it from ${state(h.from)} to ${state(h.to)}`
    case 'type':
      return `changed type from ${type(h.from)} to ${type(h.to)}`
    case 'priority':
      return `changed priority from ${prio(h.from)} to ${prio(h.to)}`
    case 'label':
      return `changed part of the app from ${label(h.from)} to ${label(h.to)}`
    case 'owner':
      return `changed owner from ${person(h.from)} to ${person(h.to)}`
    case 'outcome':
      if (h.to === null) return `cleared the outcome (was ${h.from ? OUTCOME_NAMES[h.from as Outcome] ?? h.from : 'none'})`
      if (h.to === 'duplicate') return `marked it a duplicate of #${h.duplicateOf}`
      return `set the outcome to ${OUTCOME_NAMES[h.to as Outcome] ?? h.to}`
  }
}

function Timeline({ issue, data }: { issue: Issue; data: Data }) {
  const name = (id: string) => data.people.find((p) => p.id === id)?.name ?? id
  const entries = [
    ...data.history.filter((h) => h.issueNumber === issue.number).map((h) => ({ kind: 'change' as const, at: h.at, id: h.id, h })),
    ...data.comments.filter((c) => c.issueNumber === issue.number).map((c) => ({ kind: 'comment' as const, at: c.at, id: c.id, c })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  return (
    <>
      <h3>Timeline</h3>
      <ol className="timeline">
        {entries.map((e) =>
          e.kind === 'change' ? (
            <li key={e.id}>
              <strong>{name(e.h.by)}</strong> {describe(e.h, data)}
              {e.h.reason && <>: “{e.h.reason}”</>} <span className="meta">{fmt(e.at)}</span>
            </li>
          ) : (
            <li key={e.id}>
              <strong>{name(e.c.by)}</strong> commented <span className="meta">{fmt(e.at)}</span>
              <div className="comment">{e.c.body}</div>
            </li>
          ),
        )}
      </ol>
    </>
  )
}

function CommentForm({ issue, busy, run }: { issue: Issue; busy: boolean; run: Run }) {
  const [body, setBody] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!body.trim()) {
      setFormError('Write a comment first.')
      return
    }
    setFormError(null)
    const text = body
    void run(async () => {
      await addComment(issue.number, text)
      setBody('')
      return 'Comment added.'
    })
  }
  return (
    <form onSubmit={submit}>
      <div className="field">
        <label htmlFor="f-comment">Comment</label>
        <textarea id="f-comment" value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      {formError && <p className="error" role="alert">{formError}</p>}
      <button type="submit" disabled={busy}>Add comment</button>
    </form>
  )
}
