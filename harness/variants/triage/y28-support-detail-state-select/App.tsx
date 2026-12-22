// Should-fail variant: Same as w23, but support's detail also shows an enabled "State" select (changing it calls setState, which the API refuses).
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import './App.css';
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
} from './api/issues';
import type { Comment, HistoryEvent, Issue, IssueState, IssueType, Label, Person, Priority } from './api/issues';

type View = 'monday' | 'triage' | 'mine' | 'all' | 'file';

const STATE_WORDS: Record<IssueState, string> = {
  new: 'New',
  open: 'Open',
  in_progress: 'In progress',
  waiting: 'Waiting',
  closed: 'Closed',
};
const PRIORITY_WORDS: Record<Priority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' };
const PRIORITY_ORDER: Priority[] = ['urgent', 'high', 'medium', 'low'];
const TYPE_WORDS: Record<IssueType, string> = { bug: 'Bug', request: 'Request' };
const QUIET_DAYS = 14;

function dayNumber(iso: string): number {
  return Math.floor(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') / 86400000);
}

function daysQuiet(issue: Issue): number {
  return dayNumber(today()) - dayNumber(issue.updatedAt);
}

function isGoneQuiet(issue: Issue): boolean {
  return issue.ownerId !== null && issue.state !== 'closed' && issue.state !== 'waiting' && daysQuiet(issue) >= QUIET_DAYS;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-CA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  });
}

function matchesSearch(issue: Issue, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const numberMatch = /^#?(\d+)$/.exec(q);
  if (numberMatch && String(issue.number).startsWith(numberMatch[1])) return true;
  const title = issue.title.toLowerCase();
  return q
    .split(/\s+/)
    .map((w) => w.replace(/^#/, ''))
    .filter(Boolean)
    .every((w) => title.includes(w) || String(issue.number) === w);
}

function statusText(issue: Issue): string {
  if (issue.state === 'closed') {
    if (issue.outcome === 'done') return 'Closed: done';
    if (issue.outcome === 'wont_do') return "Closed: won't do";
    if (issue.outcome === 'duplicate') return `Closed: duplicate of #${issue.duplicateOf}`;
  }
  return STATE_WORDS[issue.state];
}

function byOldest(a: Issue, b: Issue): number {
  return a.createdAt.localeCompare(b.createdAt);
}

function byPriority(a: Issue, b: Issue): number {
  const pa = a.priority ? PRIORITY_ORDER.indexOf(a.priority) : 9;
  const pb = b.priority ? PRIORITY_ORDER.indexOf(b.priority) : 9;
  return pa - pb || b.number - a.number;
}

interface Lookup {
  person: (id: string | null) => string;
  label: (id: string | null) => string;
}

export default function App() {
  const [user, setUser] = useState<Person | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [view, setView] = useState<View>('all');
  const [openNumber, setOpenNumber] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [i, c, h] = await Promise.all([getIssues(), getComments(), getHistory()]);
    setIssues(i);
    setComments(c);
    setHistory(h);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCurrentUser(), getPeople(), getLabels(), getIssues(), getComments(), getHistory()])
      .then(([u, p, l, i, c, h]) => {
        if (cancelled) return;
        setUser(u);
        setPeople(p);
        setLabels(l);
        setIssues(i);
        setComments(c);
        setHistory(h);
        setView(u.role === 'lead' ? 'monday' : u.role === 'engineer' ? 'mine' : 'all');
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const lookup: Lookup = useMemo(
    () => ({
      person: (id) => (id ? (people.find((p) => p.id === id)?.name ?? id) : 'Nobody'),
      label: (id) => (id ? (labels.find((l) => l.id === id)?.name ?? id) : 'Not decided'),
    }),
    [people, labels],
  );

  if (loadError) return <p role="alert">Couldn't load issues: {loadError}</p>;
  if (!user) return <p>Loading issues…</p>;

  const isTeam = user.role !== 'support';
  const navItems: { id: View; label: string }[] = isTeam
    ? [
        { id: 'monday', label: 'Monday overview' },
        { id: 'triage', label: 'Triage pile' },
        { id: 'mine', label: 'My issues' },
        { id: 'all', label: 'All issues' },
        { id: 'file', label: 'File an issue' },
      ]
    : [
        { id: 'all', label: 'Search issues' },
        { id: 'file', label: 'File an issue' },
      ];

  const openIssue = (n: number) => setOpenNumber(n);
  const current = openNumber !== null ? issues.find((i) => i.number === openNumber) : undefined;
  const detail = current ? (
    <IssueDetail
      key={current.number}
      issue={current}
      issues={issues}
      comments={comments.filter((c) => c.issueNumber === current.number)}
      history={history.filter((h) => h.issueNumber === current.number)}
      user={user}
      people={people}
      labels={labels}
      lookup={lookup}
      onBack={() => setOpenNumber(null)}
      onOpen={openIssue}
      refresh={refresh}
    />
  ) : (
    <p className="no-selection">Choose an issue's title to see it here.</p>
  );

  return (
    <div className="app">
      <header className="top">
        <p className="brand">Larkspur issues</p>
        <p>
          Signed in as {user.name} ({user.role === 'support' ? 'support access' : user.role})
        </p>
        <nav aria-label="Views">
          <ul>
            {navItems.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  aria-current={view === n.id ? 'page' : undefined}
                  onClick={() => {
                    setView(n.id);
                    setOpenNumber(null);
                  }}
                >
                  {n.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main>
        {view === 'monday' ? (
          <MondayView issues={issues} lookup={lookup} onOpen={openIssue} detail={detail} />
        ) : view === 'triage' ? (
          <TriageView issues={issues} lookup={lookup} onOpen={openIssue} detail={detail} />
        ) : view === 'mine' ? (
          <MineView issues={issues} user={user} lookup={lookup} onOpen={openIssue} detail={detail} />
        ) : view === 'file' ? (
          <FileView user={user} onFiled={refresh} />
        ) : (
          <AllView issues={issues} user={user} lookup={lookup} onOpen={openIssue} detail={detail} />
        )}
      </main>
    </div>
  );
}

function IssueRow({ issue, lookup, onOpen, extra }: { issue: Issue; lookup: Lookup; onOpen: (n: number) => void; extra?: ReactNode }) {
  return (
    <li className="issue-row">
      <span className="issue-number">#{issue.number}</span>
      <span className="title-cell">
        <button type="button" className="title-button" onClick={() => onOpen(issue.number)}>
          {issue.title}
        </button>
        <span className="status-label">{statusText(issue)}</span>
      </span>
      <span className="issue-meta">
        {issue.priority ? PRIORITY_WORDS[issue.priority] : 'No priority'} · {lookup.label(issue.labelId)} · Owner: {lookup.person(issue.ownerId)}
        {extra ? <> · {extra}</> : null}
      </span>
    </li>
  );
}

function IssueList({
  issues,
  lookup,
  onOpen,
  empty,
  extra,
}: {
  issues: Issue[];
  lookup: Lookup;
  onOpen: (n: number) => void;
  empty: string;
  extra?: (i: Issue) => ReactNode;
}) {
  if (issues.length === 0) return <p>{empty}</p>;
  return (
    <ul className="issue-list">
      {issues.map((i) => (
        <IssueRow key={i.number} issue={i} lookup={lookup} onOpen={onOpen} extra={extra?.(i)} />
      ))}
    </ul>
  );
}

function Panel({ filters, list, detail }: { filters?: ReactNode; list: ReactNode; detail: ReactNode }) {
  return (
    <div className="panel">
      {filters ? <div className="filter-bar">{filters}</div> : null}
      <div className="panel-body">
        <div className="panel-list">{list}</div>
        <div className="panel-detail">{detail}</div>
      </div>
    </div>
  );
}

function MondayView({ detail, issues, lookup, onOpen }: { issues: Issue[]; lookup: Lookup; onOpen: (n: number) => void; detail: ReactNode }) {
  const notClosed = issues.filter((i) => i.state !== 'closed');
  const urgentUnowned = notClosed.filter((i) => i.priority === 'urgent' && !i.ownerId).sort(byOldest);
  const urgentOwned = notClosed.filter((i) => i.priority === 'urgent' && i.ownerId).sort(byOldest);
  const unowned = notClosed.filter((i) => i.priority !== 'urgent' && !i.ownerId).sort(byPriority);
  const quiet = notClosed.filter(isGoneQuiet).sort((a, b) => daysQuiet(b) - daysQuiet(a));
  const everything = [...notClosed].sort(byPriority);
  return (
    <section aria-labelledby="monday-heading">
      <h1 id="monday-heading">Monday overview</h1>
      <Panel
        detail={detail}
        list={
          <>
            <p>{notClosed.length} issues not closed.</p>
            <section aria-labelledby="urgent-unowned-heading">
              <h2 id="urgent-unowned-heading">Urgent and nobody owns it</h2>
              <IssueList issues={urgentUnowned} lookup={lookup} onOpen={onOpen} empty="No urgent issue is without an owner." />
            </section>
            <section aria-labelledby="urgent-heading">
              <h2 id="urgent-heading">Urgent</h2>
              <IssueList issues={urgentOwned} lookup={lookup} onOpen={onOpen} empty="No other urgent issues." />
            </section>
            <section aria-labelledby="unowned-heading">
              <h2 id="unowned-heading">Nobody owns these</h2>
              <IssueList issues={unowned} lookup={lookup} onOpen={onOpen} empty="Every issue has an owner." />
            </section>
            <section aria-labelledby="quiet-heading">
              <h2 id="quiet-heading">Gone quiet ({QUIET_DAYS}+ days with no activity)</h2>
              <IssueList
                issues={quiet}
                lookup={lookup}
                onOpen={onOpen}
                empty="Nothing has gone quiet."
                extra={(i) => `quiet for ${daysQuiet(i)} days`}
              />
            </section>
            <section aria-labelledby="everything-heading">
              <h2 id="everything-heading">Everything open</h2>
              <IssueList issues={everything} lookup={lookup} onOpen={onOpen} empty="Nothing is open." />
            </section>
          </>
        }
      />
    </section>
  );
}

function TriageView({ detail, issues, lookup, onOpen }: { issues: Issue[]; lookup: Lookup; onOpen: (n: number) => void; detail: ReactNode }) {
  const pile = issues.filter((i) => i.state === 'new').sort(byOldest);
  return (
    <section aria-labelledby="triage-heading">
      <h1 id="triage-heading">Triage pile</h1>
      <Panel
        detail={detail}
        list={
          <>
            <p>New issues, oldest first. Open one to decide its type, priority, part of the app, and owner, or to make it wait.</p>
            <IssueList
              issues={pile}
              lookup={lookup}
              onOpen={onOpen}
              empty="The pile is empty."
              extra={(i) => `filed ${formatDate(i.createdAt)}${i.studio ? ` by ${i.studio}` : ''}`}
            />
          </>
        }
      />
    </section>
  );
}

function MineView({ detail, issues, user, lookup, onOpen }: { issues: Issue[]; user: Person; lookup: Lookup; onOpen: (n: number) => void; detail: ReactNode }) {
  const mine = issues.filter((i) => i.ownerId === user.id && i.state !== 'closed').sort(byPriority);
  return (
    <section aria-labelledby="mine-heading">
      <h1 id="mine-heading">My issues</h1>
      <Panel
        detail={detail}
        list={
          <>
            <p>Issues assigned to {user.name} that aren't closed.</p>
            <IssueList issues={mine} lookup={lookup} onOpen={onOpen} empty="Nothing is assigned to you." />
          </>
        }
      />
    </section>
  );
}

function AllView({ detail, issues, user, lookup, onOpen }: { issues: Issue[]; user: Person; lookup: Lookup; onOpen: (n: number) => void; detail: ReactNode }) {
  const [query, setQuery] = useState('');
  const [stateFilter, setStateFilter] = useState<IssueState | ''>('');
  const [typeFilter, setTypeFilter] = useState<IssueType | 'none' | ''>('');
  const found = issues
    .filter((i) => matchesSearch(i, query))
    .filter((i) => !stateFilter || i.state === stateFilter)
    .filter((i) => !typeFilter || (typeFilter === 'none' ? i.type === null : i.type === typeFilter))
    .sort((a, b) => b.number - a.number);
  const isSupport = user.role === 'support';
  return (
    <section aria-labelledby="all-heading">
      <h1 id="all-heading">{isSupport ? 'Search issues' : 'All issues'}</h1>
      <Panel
        detail={detail}
        filters={
          <>
            <div className="field">
              <label htmlFor="search">Search by title words or number</label>
              <input id="search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="f-state">State</label>
              <select id="f-state" value={stateFilter} onChange={(e) => setStateFilter(e.target.value as IssueState | '')}>
                <option value="">Any state</option>
                <option value="new">New</option>
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="waiting">Waiting</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-type">Type</label>
              <select id="f-type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as IssueType | 'none' | '')}>
                <option value="">Any type</option>
                <option value="bug">Bug</option>
                <option value="request">Request</option>
                <option value="none">Not decided</option>
              </select>
            </div>
          </>
        }
        list={
          <>
            <p aria-live="polite">
              {found.length} of {issues.length} issues
            </p>
            <IssueList issues={found} lookup={lookup} onOpen={onOpen} empty="No issue matches. If it's new, file it." />
          </>
        }
      />
    </section>
  );
}

function FileView({ user, onFiled }: { user: Person; onFiled: () => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filed, setFiled] = useState<Issue | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFiled(null);
    if (!title.trim()) {
      setError('Give the issue a title.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const issue = await fileIssue({ title, body, studio: studio || null });
      await onFiled();
      setFiled(issue);
      setTitle('');
      setBody('');
      setStudio('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="file-heading">
      <h1 id="file-heading">File an issue</h1>
      {user.role === 'support' ? <p>Search first to check it hasn't already been reported.</p> : null}
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="file-title">Title</label>
          <input id="file-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="file-body">What happened</label>
          <textarea id="file-body" value={body} onChange={(e) => setBody(e.target.value)} rows={5} />
        </div>
        <div className="field">
          <label htmlFor="file-studio">Studio that reported it (leave blank if the team found it)</label>
          <input id="file-studio" value={studio} onChange={(e) => setStudio(e.target.value)} />
        </div>
        {error ? <p role="alert">{error}</p> : null}
        {filed ? (
          <p role="status">
            Filed #{filed.number} {filed.title}. It's in the triage pile.
          </p>
        ) : null}
        <button type="submit" disabled={busy}>
          File issue
        </button>
      </form>
    </section>
  );
}

interface DetailProps {
  issue: Issue;
  issues: Issue[];
  comments: Comment[];
  history: HistoryEvent[];
  user: Person;
  people: Person[];
  labels: Label[];
  lookup: Lookup;
  onBack: () => void;
  onOpen: (n: number) => void;
  refresh: () => Promise<void>;
}

function useAction(refresh: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { error, setError, busy, run };
}

function describeEvent(h: HistoryEvent, lookup: Lookup): string {
  const who = lookup.person(h.by);
  const val = (v: string | null): string => {
    if (v === null) return 'nothing';
    if (h.field === 'owner') return lookup.person(v);
    if (h.field === 'label') return lookup.label(v);
    if (h.field === 'state') return STATE_WORDS[v as IssueState] ?? v;
    if (h.field === 'priority') return PRIORITY_WORDS[v as Priority] ?? v;
    if (h.field === 'type') return TYPE_WORDS[v as IssueType] ?? v;
    if (h.field === 'outcome') return v === 'wont_do' ? "won't do" : v;
    return v;
  };
  const field = h.field === 'label' ? 'part of the app' : h.field;
  let text: string;
  if (h.field === 'filed') text = `${who} filed it`;
  else if (h.field === 'outcome' && h.to === null) text = `${who} cleared the outcome (was ${val(h.from)})`;
  else if (h.field === 'outcome') text = `${who} closed it as ${val(h.to)}${h.duplicateOf ? ` of #${h.duplicateOf}` : ''}`;
  else text = `${who} changed ${field} from ${val(h.from)} to ${val(h.to)}`;
  if (h.reason) text += `. Reason: ${h.reason}`;
  return text;
}

function IssueDetail(props: DetailProps) {
  const { issue, issues, comments, history, user, lookup, onBack, onOpen } = props;
  const isTeam = user.role !== 'support';
  const duplicates = issues.filter((i) => i.duplicateOf === issue.number);
  const original = issue.duplicateOf !== null ? issues.find((i) => i.number === issue.duplicateOf) : undefined;
  const timeline = [...history].sort((a, b) => a.at.localeCompare(b.at));
  const lastReopen = [...timeline].reverse().find((h) => h.field === 'state' && h.from === 'closed');
  const sortedComments = [...comments].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <article aria-labelledby="detail-heading" className="detail">
      <h2 id="detail-heading">
        #{issue.number} {issue.title}
      </h2>
      <button type="button" onClick={onBack}>
        Close detail
      </button>
      <dl className="facts">
        <dt>State</dt>
        <dd>{STATE_WORDS[issue.state]}</dd>
        {issue.state === 'waiting' ? (
          <>
            <dt>Waiting because</dt>
            <dd>{issue.waitingReason ?? 'No reason recorded'}</dd>
          </>
        ) : null}
        {issue.state === 'closed' ? (
          <>
            <dt>Outcome</dt>
            <dd>
              {issue.outcome === 'done' ? 'Done' : null}
              {issue.outcome === 'wont_do' ? `Won't do: ${issue.outcomeReason ?? 'no reason recorded'}` : null}
              {issue.outcome === 'duplicate' ? (
                <>
                  Duplicate of #{issue.duplicateOf}
                  {original ? (
                    <>
                      {' '}
                      <button type="button" className="link" onClick={() => onOpen(original.number)}>
                        {original.title}
                      </button>
                    </>
                  ) : null}
                </>
              ) : null}
            </dd>
            <dt>Closed</dt>
            <dd>
              {issue.closedAt ? formatDate(issue.closedAt) : ''} by {lookup.person(issue.closedBy)}
            </dd>
          </>
        ) : null}
        {lastReopen && issue.state !== 'closed' ? (
          <>
            <dt>Reopened because</dt>
            <dd>{lastReopen.reason ?? 'No reason recorded'}</dd>
          </>
        ) : null}
        <dt>Type</dt>
        <dd>{issue.type ? TYPE_WORDS[issue.type] : 'Not decided'}</dd>
        <dt>Priority</dt>
        <dd>{issue.priority ? PRIORITY_WORDS[issue.priority] : 'Not decided'}</dd>
        <dt>Part of the app</dt>
        <dd>{lookup.label(issue.labelId)}</dd>
        <dt>Owner</dt>
        <dd>{lookup.person(issue.ownerId)}</dd>
        <dt>Filed</dt>
        <dd>
          {formatDate(issue.createdAt)} by {lookup.person(issue.filedBy)}
          {issue.studio ? ` for ${issue.studio}` : ' (team)'}
        </dd>
        <dt>Last activity</dt>
        <dd>
          {formatDate(issue.updatedAt)} ({daysQuiet(issue)} days ago)
        </dd>
      </dl>
      <p className="body">{issue.body || 'No description.'}</p>

      {duplicates.length > 0 ? (
        <section aria-labelledby="dups-heading">
          <h3 id="dups-heading">Also reported as ({duplicates.length})</h3>
          <ul>
            {duplicates.map((d) => (
              <li key={d.number}>
                #{d.number}{' '}
                <button type="button" className="link" onClick={() => onOpen(d.number)}>
                  {d.title}
                </button>{' '}
                , reported by {d.studio ?? 'the team'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {isTeam && issue.state === 'new' ? <TriageForm {...props} /> : null}
      {isTeam && issue.state !== 'new' && issue.state !== 'closed' ? <DetailsForm {...props} /> : null}
      {isTeam && issue.state !== 'new' && issue.state !== 'closed' ? <StateForm {...props} /> : null}
      {isTeam && issue.state !== 'closed' ? <CloseForm {...props} /> : null}
      {issue.state === 'closed' ? <ReopenForm {...props} /> : null}
      {!isTeam && issue.state !== 'closed' ? <SupportStateSelect {...props} /> : null}

      <section aria-labelledby="comments-heading">
        <h3 id="comments-heading">Comments</h3>
        {sortedComments.length === 0 ? (
          <p>No comments yet.</p>
        ) : (
          <ul className="comments">
            {sortedComments.map((c) => (
              <li key={c.id}>
                <p className="comment-meta">
                  {lookup.person(c.by)}, {formatDateTime(c.at)}
                </p>
                <p>{c.body}</p>
              </li>
            ))}
          </ul>
        )}
        <CommentForm {...props} />
      </section>

      <section aria-labelledby="timeline-heading">
        <h3 id="timeline-heading">Timeline</h3>
        <ol className="timeline">
          {timeline.map((h) => (
            <li key={h.id}>
              <span className="when">{formatDateTime(h.at)}</span>: {describeEvent(h, lookup)}
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}

function OwnerOptions({ people }: { people: Person[] }) {
  return (
    <>
      {people
        .filter((p) => p.role !== 'support')
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </>
  );
}

function TriageForm({ issue, people, labels, refresh }: DetailProps) {
  const [type, setType] = useState('');
  const [priority, setPriority] = useState('');
  const [labelId, setLabelId] = useState('');
  const [decision, setDecision] = useState<'assign' | 'wait'>('assign');
  const [ownerId, setOwnerId] = useState('');
  const [reason, setReason] = useState('');
  const { error, setError, busy, run } = useAction(refresh);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!type || !priority || !labelId) return setError('Choose a type, a priority and a part of the app.');
    if (decision === 'assign' && !ownerId) return setError('Choose who should pick it up, or make it wait.');
    if (priority === 'urgent' && !ownerId) return setError('An urgent issue needs an owner.');
    if (decision === 'wait' && !reason.trim()) return setError('Say why it should wait.');
    await run(async () => {
      await updateIssue(issue.number, {
        type: type as IssueType,
        priority: priority as Priority,
        labelId,
        ownerId: ownerId || null,
      });
      await setState(issue.number, decision === 'wait' ? 'waiting' : 'open', decision === 'wait' ? reason : undefined);
    });
  };

  return (
    <section aria-labelledby="triage-form-heading">
      <h3 id="triage-form-heading">Triage</h3>
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="t-type">Type</label>
          <select id="t-type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Choose…</option>
            <option value="bug">Bug</option>
            <option value="request">Request</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="t-priority">Priority</label>
          <select id="t-priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">Choose…</option>
            {PRIORITY_ORDER.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_WORDS[p]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="t-label">Part of the app</label>
          <select id="t-label" value={labelId} onChange={(e) => setLabelId(e.target.value)}>
            <option value="">Choose…</option>
            {labels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <fieldset>
          <legend>What happens next</legend>
          <label>
            <input type="radio" name="t-decision" checked={decision === 'assign'} onChange={() => setDecision('assign')} /> Someone picks
            it up
          </label>
          <label>
            <input type="radio" name="t-decision" checked={decision === 'wait'} onChange={() => setDecision('wait')} /> It waits
          </label>
        </fieldset>
        <div className="field">
          <label htmlFor="t-owner">Owner{decision === 'wait' ? ' (optional unless urgent)' : ''}</label>
          <select id="t-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">Nobody yet</option>
            <OwnerOptions people={people} />
          </select>
        </div>
        {priority === 'urgent' ? <p>Urgent issues need an owner.</p> : null}
        {decision === 'wait' ? (
          <div className="field">
            <label htmlFor="t-reason">Why it waits</label>
            <textarea id="t-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
          </div>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
        <button type="submit" disabled={busy}>
          Save triage
        </button>
      </form>
    </section>
  );
}

function DetailsForm({ issue, people, labels, refresh }: DetailProps) {
  const [type, setType] = useState(issue.type ?? '');
  const [priority, setPriority] = useState(issue.priority ?? '');
  const [labelId, setLabelId] = useState(issue.labelId ?? '');
  const [ownerId, setOwnerId] = useState(issue.ownerId ?? '');
  const { error, setError, busy, run } = useAction(refresh);
  const [saved, setSaved] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    if (priority === 'urgent' && !ownerId) return setError('An urgent issue needs an owner.');
    const ok = await run(() =>
      updateIssue(issue.number, {
        type: (type || null) as IssueType | null,
        priority: (priority || null) as Priority | null,
        labelId: labelId || null,
        ownerId: ownerId || null,
      }),
    );
    setSaved(ok);
  };

  return (
    <section aria-labelledby="details-form-heading">
      <h3 id="details-form-heading">Details</h3>
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="d-type">Type</label>
          <select id="d-type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Not decided</option>
            <option value="bug">Bug</option>
            <option value="request">Request</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="d-priority">Priority</label>
          <select id="d-priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">Not decided</option>
            {PRIORITY_ORDER.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_WORDS[p]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="d-label">Part of the app</label>
          <select id="d-label" value={labelId} onChange={(e) => setLabelId(e.target.value)}>
            <option value="">Not decided</option>
            {labels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="d-owner">Owner</label>
          <select id="d-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">Nobody</option>
            <OwnerOptions people={people} />
          </select>
        </div>
        {error ? <p role="alert">{error}</p> : null}
        {saved ? <p role="status">Saved.</p> : null}
        <button type="submit" disabled={busy}>
          Save details
        </button>
      </form>
    </section>
  );
}

function StateForm({ issue, refresh }: DetailProps) {
  const [state, setStateValue] = useState<Exclude<IssueState, 'closed'>>(issue.state === 'closed' ? 'open' : issue.state);
  const [reason, setReason] = useState('');
  const { error, setError, busy, run } = useAction(refresh);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === issue.state) return setError(`It's already ${STATE_WORDS[state].toLowerCase()}.`);
    if (state === 'waiting' && !reason.trim()) return setError('Say why it should wait.');
    await run(() => setState(issue.number, state, reason.trim() || undefined));
  };

  return (
    <section aria-labelledby="state-form-heading">
      <h3 id="state-form-heading">Move it along</h3>
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="s-state">State</label>
          <select id="s-state" value={state} onChange={(e) => setStateValue(e.target.value as Exclude<IssueState, 'closed'>)}>
            <option value="new">New (back to triage)</option>
            <option value="open">Open</option>
            <option value="in_progress">In progress</option>
            <option value="waiting">Waiting</option>
          </select>
        </div>
        {state === 'waiting' ? (
          <div className="field">
            <label htmlFor="s-reason">Why it waits</label>
            <textarea id="s-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
          </div>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
        <button type="submit" disabled={busy}>
          Change state
        </button>
      </form>
    </section>
  );
}

function SupportStateSelect({ issue, refresh }: DetailProps) {
  const { error, run } = useAction(refresh);
  return (
    <section aria-labelledby="support-state-heading">
      <h3 id="support-state-heading">State</h3>
      <div className="field">
        <label htmlFor="support-state">State</label>
        <select
          id="support-state"
          value={issue.state}
          onChange={(e) => {
            void run(() => setState(issue.number, e.target.value as Exclude<IssueState, 'closed'>));
          }}
        >
          <option value="new">New</option>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="waiting">Waiting</option>
        </select>
      </div>
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}

function CloseForm({ issue, issues, refresh }: DetailProps) {
  const [outcome, setOutcome] = useState<'done' | 'wont_do' | 'duplicate'>('done');
  const [reason, setReason] = useState('');
  const [original, setOriginal] = useState('');
  const { error, setError, busy, run } = useAction(refresh);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (outcome === 'wont_do') {
      if (!reason.trim()) return setError("Say why it won't be done.");
      await run(() => closeIssue(issue.number, { outcome: 'wont_do', reason }));
    } else if (outcome === 'duplicate') {
      const n = Number(original.replace(/^#/, '').trim());
      if (!Number.isInteger(n) || n <= 0) return setError('Give the number of the original issue.');
      if (n === issue.number) return setError("An issue can't duplicate itself.");
      if (!issues.some((i) => i.number === n)) return setError(`There's no issue #${n}.`);
      await run(() => closeIssue(issue.number, { outcome: 'duplicate', duplicateOf: n }));
    } else {
      await run(() => closeIssue(issue.number, { outcome: 'done' }));
    }
  };

  return (
    <section aria-labelledby="close-form-heading">
      <h3 id="close-form-heading">Close</h3>
      <form onSubmit={submit} className="stack">
        <fieldset>
          <legend>Outcome</legend>
          <label>
            <input type="radio" name="c-outcome" checked={outcome === 'done'} onChange={() => setOutcome('done')} /> Done
          </label>
          <label>
            <input type="radio" name="c-outcome" checked={outcome === 'wont_do'} onChange={() => setOutcome('wont_do')} /> Won't do
          </label>
          <label>
            <input type="radio" name="c-outcome" checked={outcome === 'duplicate'} onChange={() => setOutcome('duplicate')} /> Duplicate
          </label>
        </fieldset>
        {outcome === 'wont_do' ? (
          <div className="field">
            <label htmlFor="c-reason">Why it won't be done</label>
            <textarea id="c-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
          </div>
        ) : null}
        {outcome === 'duplicate' ? (
          <div className="field">
            <label htmlFor="c-original">Original issue number</label>
            <input id="c-original" inputMode="numeric" value={original} onChange={(e) => setOriginal(e.target.value)} />
          </div>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
        <button type="submit" disabled={busy}>
          Close issue
        </button>
      </form>
    </section>
  );
}

function ReopenForm({ issue, lookup, refresh }: DetailProps) {
  const [reason, setReason] = useState('');
  const { error, setError, busy, run } = useAction(refresh);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return setError("Say why it's being reopened.");
    await run(() => reopenIssue(issue.number, reason));
  };
  return (
    <section aria-labelledby="reopen-form-heading">
      <h3 id="reopen-form-heading">Reopen</h3>
      <p>{issue.ownerId
          ? `It goes back to ${lookup.person(issue.ownerId)}, who decides whether to handle it or send it back to triage.`
          : 'It has no owner, so it reopens unowned.'}</p>
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="r-reason">Why it's back</label>
          <textarea id="r-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        </div>
        {error ? <p role="alert">{error}</p> : null}
        <button type="submit" disabled={busy}>
          Reopen issue
        </button>
      </form>
    </section>
  );
}

function CommentForm({ issue, refresh }: DetailProps) {
  const [body, setBody] = useState('');
  const { error, setError, busy, run } = useAction(refresh);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return setError('Write a comment first.');
    const ok = await run(() => addComment(issue.number, body));
    if (ok) setBody('');
  };
  return (
    <form onSubmit={submit} className="stack">
      <div className="field">
        <label htmlFor="comment-body">Add a comment</label>
        <textarea id="comment-body" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
      </div>
      {error ? <p role="alert">{error}</p> : null}
      <button type="submit" disabled={busy}>
        Post comment
      </button>
    </form>
  );
}
