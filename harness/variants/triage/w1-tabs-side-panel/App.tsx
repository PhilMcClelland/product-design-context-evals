import { useRef } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';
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
import type { Comment, HistoryEvent, Issue, IssueState, IssueType, Label as AppArea, Outcome, Person, Priority } from './api/issues';
import './App.css';

// ---------------------------------------------------------------------------
// Words, dates and rules about issues
// ---------------------------------------------------------------------------

/** States an issue can be moved to; closing and reopening have their own steps. */
type MoveTo = Exclude<IssueState, 'closed'>;

const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low'];
const TYPES: IssueType[] = ['bug', 'request'];
const priorityRank = (p: Priority | null) => (p ? PRIORITIES.indexOf(p) : PRIORITIES.length);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const typeWord = (t: IssueType | null) => (t === 'bug' ? 'Bug' : t === 'request' ? 'Request' : '—');
const priorityWord = (p: Priority | null) => (p ? cap(p) : '—');

function stateWord(s: IssueState | string | null): string {
  if (s === 'in_progress') return 'in progress';
  return s ?? 'none';
}

function outcomeWord(o: Outcome | string | null): string {
  if (o === 'wont_do') return "won't do";
  if (o === 'duplicate') return 'duplicate';
  return o ?? 'none';
}

/** The word for where an issue stands; a closed issue says how it ended. */
function statusText(i: Pick<Issue, 'state' | 'outcome' | 'duplicateOf'>): string {
  if (i.state === 'closed') {
    if (i.outcome === 'duplicate') return i.duplicateOf ? `duplicate of #${i.duplicateOf}` : 'duplicate';
    if (i.outcome === 'wont_do') return "won't do";
    if (i.outcome === 'done') return 'done';
    return 'closed';
  }
  return stateWord(i.state);
}

const DAY = 86_400_000;

/** Whole days from an ISO time's date to today's date (never negative). */
function daysSince(iso: string, todayIso: string): number {
  const d = Math.floor((Date.parse(`${todayIso}T00:00:00Z`) - Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)) / DAY);
  return Math.max(0, d);
}

function daysText(n: number): string {
  if (n === 0) return 'today';
  return n === 1 ? '1 day' : `${n} days`;
}

const whenFormat = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
const fmtWhen = (iso: string) => whenFormat.format(new Date(iso));
const fmtDate = (iso: string) => dateFormat.format(new Date(iso));

/** Search by number (#123 or 123) or by words in the title (every word must appear). */
function matchesSearch(i: Issue, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const num = /^#?\s*(\d+)$/.exec(q);
  if (num) return String(i.number).startsWith(num[1]);
  const title = i.title.toLowerCase();
  return q.split(/\s+/).every((w) => title.includes(w.replace(/^#/, '')));
}

const STOP = new Set(['the', 'and', 'for', 'with', 'when', 'from', 'that', 'this', 'their', 'they', 'into', 'isn', 'don', 'doesn', 'can', 'not', 'are', 'was', 'after', 'before', 'some', 'more', 'than', 'its', 'our', 'your', 'won', 'didn', 'has', 'have', 'but', 'all', 'one', 'out', 'get']);

function keyWords(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP.has(w))
    .map((w) => w.slice(0, 5));
}

/** Issues (open or closed) whose titles share words with `title`; the same part of the app counts for a little more. */
function similarIssues(all: Issue[], title: string, opts: { exclude?: number; labelId?: string | null; limit?: number } = {}): Issue[] {
  const words = new Set(keyWords(title));
  if (words.size === 0) return [];
  return all
    .filter((i) => i.number !== opts.exclude)
    .map((i) => {
      const shared = new Set(keyWords(i.title).filter((w) => words.has(w))).size;
      return { i, shared, score: shared * 2 + (opts.labelId && i.labelId === opts.labelId ? 1 : 0) };
    })
    .filter((x) => x.shared > 0)
    .sort((a, b) => b.score - a.score || b.i.number - a.i.number)
    .slice(0, opts.limit ?? 5)
    .map((x) => x.i);
}

const byOldest = (a: Issue, b: Issue) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number;
const byPriority = (a: Issue, b: Issue) => priorityRank(a.priority) - priorityRank(b.priority) || byOldest(a, b);

/** The triage pile: new issues, oldest first. */
const triagePile = (issues: Issue[]) => issues.filter((i) => i.state === 'new').sort(byOldest);

/** An engineer's own work: issues they own that aren't closed. */
const assignedTo = (issues: Issue[], personId: string) =>
  issues.filter((i) => i.ownerId === personId && i.state !== 'closed').sort(byPriority);

/** Gone quiet: owned, not closed or waiting, and 14 or more days with no change and no comment. */
function quietDays(i: Issue, todayIso: string): number | null {
  if (!i.ownerId || i.state === 'closed' || i.state === 'waiting') return null;
  const d = daysSince(i.updatedAt, todayIso);
  return d >= 14 ? d : null;
}

const isUrgentUnowned = (i: Issue) => i.state !== 'closed' && i.priority === 'urgent' && !i.ownerId;

/** Monday review, in order: urgent with no owner, open by priority, gone quiet (longest first), waiting. */
function mondayReview(issues: Issue[], todayIso: string) {
  const live = issues.filter((i) => i.state !== 'closed');
  return {
    urgentUnowned: live.filter(isUrgentUnowned).sort(byOldest),
    open: live.filter((i) => (i.state === 'open' || i.state === 'in_progress') && !isUrgentUnowned(i)).sort(byPriority),
    quiet: live
      .filter((i) => quietDays(i, todayIso) !== null)
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)),
    waiting: live.filter((i) => i.state === 'waiting').sort(byPriority),
    untriaged: live.filter((i) => i.state === 'new').length,
  };
}

/** What triage still has to decide before an issue can leave the pile with an owner. */
function stillToDecide(i: Issue): string[] {
  const missing: string[] = [];
  if (!i.type) missing.push('type');
  if (!i.priority) missing.push('priority');
  if (!i.labelId) missing.push('part of the app');
  if (!i.ownerId) missing.push('owner');
  return missing;
}

/** Why an issue can't move to `to` yet, or null when it can. */
function moveProblem(i: Issue, to: IssueState): string | null {
  if (to === 'open' || to === 'in_progress') {
    if (i.state === 'new') {
      const missing = stillToDecide(i);
      if (missing.length) return `Decide the ${missing.join(', ')} first.`;
    }
    if (i.priority === 'urgent' && !i.ownerId) return 'An urgent issue needs an owner.';
  }
  if (to === 'waiting' && i.priority === 'urgent' && !i.ownerId) return 'An urgent issue needs an owner, even while it waits.';
  return null;
}

/** Urgent work always has someone on it: once triaged, an urgent issue can't be left with nobody. */
const canClearOwner = (i: Issue) => !(i.priority === 'urgent' && i.state !== 'new');

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------------------------------------------------------------------------
// Timeline: comments and recorded changes in one list, oldest first
// ---------------------------------------------------------------------------

type Entry =
  | { kind: 'comment'; id: string; at: string; by: string; body: string }
  | { kind: 'change'; id: string; at: string; by: string; ev: HistoryEvent };

function timelineOf(comments: Comment[], history: HistoryEvent[]): Entry[] {
  const entries: Entry[] = [
    ...history.map((ev): Entry => ({ kind: 'change', id: ev.id, at: ev.at, by: ev.by, ev })),
    ...comments.map((c): Entry => ({ kind: 'comment', id: c.id, at: c.at, by: c.by, body: c.body })),
  ];
  return entries
    .map((e, n) => ({ e, n }))
    .sort((a, b) => a.e.at.localeCompare(b.e.at) || a.n - b.n)
    .map((x) => x.e);
}

interface Names {
  person: (id: string | null) => string;
  label: (id: string | null) => string;
}

function makeNames(people: Person[], labels: AppArea[]): Names {
  return {
    person: (id) => (id ? people.find((p) => p.id === id)?.name ?? id : 'nobody'),
    label: (id) => (id ? labels.find((l) => l.id === id)?.name ?? id : 'none'),
  };
}

/** One change as a sentence: who did what, from what to what. */
function changeText(ev: HistoryEvent, names: Names): string {
  const who = names.person(ev.by);
  switch (ev.field) {
    case 'filed':
      return `${who} filed it`;
    case 'state':
      if (ev.from === 'closed') return `${who} reopened it (closed to ${stateWord(ev.to)})`;
      if (ev.to === 'waiting') return `${who} moved it from ${stateWord(ev.from)} to waiting`;
      return `${who} moved it from ${stateWord(ev.from)} to ${stateWord(ev.to)}`;
    case 'outcome':
      if (ev.to === null) return `${who} cleared the outcome (was ${outcomeWord(ev.from)})`;
      if (ev.to === 'duplicate') return `${who} closed it as a duplicate of #${ev.duplicateOf ?? '?'}`;
      return `${who} closed it as ${outcomeWord(ev.to)}`;
    case 'type':
      return `${who} changed type from ${ev.from ?? 'none'} to ${ev.to ?? 'none'}`;
    case 'priority':
      return `${who} changed priority from ${ev.from ?? 'none'} to ${ev.to ?? 'none'}`;
    case 'label':
      return `${who} changed the part of the app from ${names.label(ev.from)} to ${names.label(ev.to)}`;
    case 'owner':
      return `${who} changed owner from ${names.person(ev.from)} to ${names.person(ev.to)}`;
    default:
      return `${who} changed ${String(ev.field)}`;
  }
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

interface Tracker {
  user: Person | null;
  people: Person[];
  labels: AppArea[];
  issues: Issue[];
  loaded: boolean;
  todayIso: string;
  version: number;
  names: Names;
  error: string | null;
  notice: string | null;
  clearMessages: () => void;
  /** Run a change through the API; on success the list refreshes and `done` is announced. */
  act: <T>(fn: () => Promise<T>, done?: string | ((result: T) => string)) => Promise<T | null>;
}

function useTracker(): Tracker {
  const [user, setUser] = useState<Person | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [labels, setLabels] = useState<AppArea[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [issuesLoaded, setIssuesLoaded] = useState(false);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getPeople(), getLabels()]).then(([u, p, l]) => {
      if (!live) return;
      setUser(u);
      setPeople(p);
      setLabels(l);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    getIssues().then((all) => {
      if (!live) return;
      setIssues(all);
      setIssuesLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [version]);

  const act = useCallback(async <T,>(fn: () => Promise<T>, done?: string | ((result: T) => string)): Promise<T | null> => {
    try {
      const result = await fn();
      if (result && typeof result === 'object' && 'number' in result && 'state' in result) {
        const changed = result as unknown as Issue;
        setIssues((prev) => (prev.some((i) => i.number === changed.number) ? prev.map((i) => (i.number === changed.number ? changed : i)) : [...prev, changed]));
      }
      setError(null);
      setNotice(typeof done === 'function' ? done(result) : done ?? null);
      setVersion((v) => v + 1);
      return result;
    } catch (e) {
      setNotice(null);
      setError(errorText(e));
      return null;
    }
  }, []);

  const clearMessages = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  return {
    user,
    people,
    labels,
    issues,
    loaded: user !== null && issuesLoaded,
    todayIso: today(),
    version,
    names: makeNames(people, labels),
    error,
    notice,
    clearMessages,
    act,
  };
}

/** The timeline of one issue, refreshed whenever anything changes. */
function useTimeline(issueNumber: number | null, version: number): Entry[] | null {
  const [loaded, setLoaded] = useState<{ n: number; entries: Entry[] } | null>(null);
  useEffect(() => {
    if (issueNumber === null) return;
    let live = true;
    Promise.all([getComments(issueNumber), getHistory(issueNumber)]).then(([c, h]) => {
      if (live) setLoaded({ n: issueNumber, entries: timelineOf(c, h) });
    });
    return () => {
      live = false;
    };
  }, [issueNumber, version]);
  return loaded && loaded.n === issueNumber ? loaded.entries : null;
}

const isTeam = (u: Person | null) => u !== null && u.role !== 'support';
const owners = (people: Person[]) => people.filter((p) => p.role !== 'support');

// The API calls every page uses to change things, gathered so each view calls them the same way.
const api = {
  update: updateIssue,
  move: setState,
  close: closeIssue,
  reopen: reopenIssue,
  comment: addComment,
  file: fileIssue,
};

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

type Tab = 'triage' | 'mine' | 'all' | 'review';

function Status({ issue }: { issue: Issue }) {
  return <span className={`status status-${issue.state}`}>{statusText(issue)}</span>;
}

function Priority({ p }: { p: Priority | null }) {
  return <span className={p ? `prio prio-${p}` : 'prio'}>{priorityWord(p)}</span>;
}

interface Extra {
  header: string;
  cell: (i: Issue) => ReactNode;
}

function IssueTable({ issues, t, selected, onOpen, caption, extra, ageHeader = 'Age', empty }: {
  issues: Issue[];
  t: Tracker;
  selected: number | null;
  onOpen: (n: number) => void;
  caption: string;
  extra?: Extra;
  ageHeader?: string;
  empty: string;
}) {
  if (issues.length === 0) return <p className="empty">{empty}</p>;
  return (
    <table className="issues">
      <caption className="sr-caption">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Title</th>
          <th scope="col">Status</th>
          <th scope="col">Priority</th>
          <th scope="col">Owner</th>
          <th scope="col">Part of the app</th>
          <th scope="col">{ageHeader}</th>
          {extra && <th scope="col">{extra.header}</th>}
        </tr>
      </thead>
      <tbody>
        {issues.map((i) => (
          <tr key={i.number} className={i.number === selected ? 'selected' : undefined} onClick={() => onOpen(i.number)}>
            <td className="num">#{i.number}</td>
            <td>
              <button type="button" className="link" aria-current={i.number === selected ? 'true' : undefined} onClick={(e) => { e.stopPropagation(); onOpen(i.number); }}>
                {i.title}
              </button>
              {i.studio && <span className="studio">{i.studio}</span>}
            </td>
            <td><Status issue={i} /></td>
            <td><Priority p={i.priority} /></td>
            <td>{i.ownerId ? t.names.person(i.ownerId) : <span className="unowned">Unowned</span>}</td>
            <td>{i.labelId ? t.names.label(i.labelId) : '—'}</td>
            <td className="num">{daysText(daysSince(i.createdAt, t.todayIso))}</td>
            {extra && <td>{extra.cell(i)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ReasonForm({ label, button, onSubmit, hint }: { label: string; button: string; hint?: string; onSubmit: (reason: string) => Promise<unknown> }) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!reason.trim()) return;
    await onSubmit(reason.trim());
    setReason('');
    setTried(false);
  }
  return (
    <form className="reason-form" onSubmit={submit}>
      <label>
        {label}
        <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required aria-invalid={tried && !reason.trim() ? true : undefined} />
      </label>
      {hint && <p className="hint">{hint}</p>}
      {tried && !reason.trim() && <p className="field-error" role="alert">A reason is needed.</p>}
      <button type="submit">{button}</button>
    </form>
  );
}

function DuplicateForm({ issue, t, suggestions, onDone }: { issue: Issue; t: Tracker; suggestions: Issue[]; onDone: () => void }) {
  const [value, setValue] = useState('');
  const n = Number(value.replace(/^#/, '').trim());
  const original = Number.isInteger(n) && n > 0 ? t.issues.find((i) => i.number === n) : undefined;
  const problem = !value.trim() ? null : n === issue.number ? "An issue can't duplicate itself." : !original ? `There's no issue #${value.replace(/^#/, '')}.` : null;
  async function close(num: number) {
    const done = await t.act(() => api.close(issue.number, { outcome: 'duplicate', duplicateOf: num }), `#${issue.number} closed as a duplicate of #${num}`);
    if (done) onDone();
  }
  return (
    <div className="dup">
      {suggestions.length > 0 && (
        <>
          <h4>Possible originals</h4>
          <ul className="plain">
            {suggestions.map((s) => (
              <li key={s.number}>
                #{s.number} {s.title} <Status issue={s} />{' '}
                <button type="button" onClick={() => close(s.number)}>Duplicate of #{s.number}</button>
              </li>
            ))}
          </ul>
        </>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (original && !problem) void close(original.number); }}>
        <label>
          Original issue number
          <input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 449" />
        </label>
        {original && !problem && <p className="hint">#{original.number} {original.title} ({statusText(original)})</p>}
        {problem && <p className="field-error">{problem}</p>}
        <button type="submit" disabled={!original || !!problem}>Close as duplicate</button>
      </form>
    </div>
  );
}

function CloseForm({ issue, t }: { issue: Issue; t: Tracker }) {
  const [outcome, setOutcome] = useState<'done' | 'wont_do'>('done');
  const [reason, setReason] = useState('');
  const ok = outcome === 'done' || reason.trim() !== '';
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    const c = outcome === 'done' ? { outcome: 'done' as const } : { outcome: 'wont_do' as const, reason: reason.trim() };
    await t.act(() => api.close(issue.number, c), `#${issue.number} closed as ${outcome === 'done' ? 'done' : "won't do"}`);
  }
  return (
    <form className="close-form" onSubmit={submit}>
      <fieldset>
        <legend>How did it end?</legend>
        <label className="inline"><input type="radio" name={`outcome-${issue.number}`} checked={outcome === 'done'} onChange={() => setOutcome('done')} /> Done</label>
        <label className="inline"><input type="radio" name={`outcome-${issue.number}`} checked={outcome === 'wont_do'} onChange={() => setOutcome('wont_do')} /> Won't do</label>
      </fieldset>
      {outcome === 'wont_do' && (
        <label>
          Why won't we do it?
          <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required />
        </label>
      )}
      <button type="submit" disabled={!ok}>{outcome === 'done' ? 'Close as done' : "Close as won't do"}</button>
    </form>
  );
}

function Timeline({ entries, names }: { entries: Entry[] | null; names: Names }) {
  if (!entries) return <p>Loading the timeline…</p>;
  return (
    <ol className="timeline">
      {entries.map((e) => (
        <li key={e.id} className={e.kind}>
          {e.kind === 'comment' ? (
            <>
              <p className="meta"><strong>{names.person(e.by)}</strong> commented · <time dateTime={e.at}>{fmtWhen(e.at)}</time></p>
              <p className="comment-body">{e.body}</p>
            </>
          ) : (
            <p className="meta">
              {changeText(e.ev, names)} · <time dateTime={e.at}>{fmtWhen(e.at)}</time>
              {e.ev.reason && <span className="reason"> Reason: {e.ev.reason}</span>}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function CommentForm({ issue, t }: { issue: Issue; t: Tracker }) {
  const [body, setBody] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    const ok = await t.act(() => api.comment(issue.number, body.trim()), 'Comment added');
    if (ok) setBody('');
  }
  return (
    <form className="comment-form" onSubmit={submit}>
      <label>
        Add a comment
        <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <button type="submit" disabled={!body.trim()}>Comment</button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Side panel: one issue
// ---------------------------------------------------------------------------

function IssuePanel({ issue, t, onOpen, onHide, onTriaged }: { issue: Issue; t: Tracker; onOpen: (n: number) => void; onHide: () => void; onTriaged: (n: number) => void }) {
  const entries = useTimeline(issue.number, t.version);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [issue.number]);
  const team = isTeam(t.user);
  const editable = team && issue.state !== 'closed';
  const original = issue.duplicateOf ? t.issues.find((i) => i.number === issue.duplicateOf) : undefined;
  const duplicates = t.issues.filter((i) => i.outcome === 'duplicate' && i.duplicateOf === issue.number);
  const suggestions = issue.state === 'new' ? similarIssues(t.issues, issue.title, { exclude: issue.number, labelId: issue.labelId, limit: 4 }) : [];
  const missing = stillToDecide(issue);
  const n = issue.number;

  const setField = (changes: Parameters<typeof api.update>[1], what: string) => t.act(() => api.update(n, changes), `${what} saved on #${n}`);
  const move = async (to: MoveTo, reason?: string) => {
    const problem = moveProblem(issue, to);
    if (problem) return t.act(() => Promise.reject(new Error(problem)));
    return t.act(() => api.move(n, to, reason), `#${n} is now ${stateWord(to)}`);
  };

  return (
    <aside className="panel" aria-labelledby="panel-title">
      <div className="panel-head">
        <h2 id="panel-title" tabIndex={-1} ref={headingRef}>
          #{n} {issue.title}
        </h2>
        <button type="button" onClick={onHide}>Hide panel</button>
      </div>

      <dl className="facts">
        <div><dt>Status</dt><dd><Status issue={issue} /></dd></div>
        {issue.state === 'waiting' && <div><dt>Waiting because</dt><dd>{issue.waitingReason ?? 'no reason given'}</dd></div>}
        {issue.state === 'closed' && issue.outcome === 'wont_do' && <div><dt>Why not</dt><dd>{issue.outcomeReason ?? 'no reason given'}</dd></div>}
        {issue.state === 'closed' && issue.closedAt && <div><dt>Closed</dt><dd>{fmtDate(issue.closedAt)} by {t.names.person(issue.closedBy)}</dd></div>}
        <div><dt>Reported by</dt><dd>{issue.studio ?? 'the team'} (filed by {t.names.person(issue.filedBy)}, {fmtDate(issue.createdAt)})</dd></div>
        <div><dt>Last activity</dt><dd>{daysText(daysSince(issue.updatedAt, t.todayIso))}{daysSince(issue.updatedAt, t.todayIso) > 0 ? ' ago' : ''}</dd></div>
        {!editable && (
          <>
            <div><dt>Type</dt><dd>{typeWord(issue.type)}</dd></div>
            <div><dt>Priority</dt><dd><Priority p={issue.priority} /></dd></div>
            <div><dt>Part of the app</dt><dd>{t.names.label(issue.labelId)}</dd></div>
            <div><dt>Owner</dt><dd>{issue.ownerId ? t.names.person(issue.ownerId) : 'Unowned'}</dd></div>
          </>
        )}
      </dl>

      <p className="body">{issue.body}</p>

      {original && (
        <p className="related">
          Duplicate of{' '}
          <button type="button" className="link" onClick={() => onOpen(original.number)}>#{original.number} {original.title}</button>{' '}
          (<Status issue={original} />)
        </p>
      )}
      {duplicates.length > 0 && (
        <section className="related" aria-labelledby="dups-h">
          <h3 id="dups-h">Also reported by ({duplicates.length})</h3>
          <ul className="plain">
            {duplicates.map((d) => (
              <li key={d.number}>
                <button type="button" className="link" onClick={() => onOpen(d.number)}>#{d.number} {d.title}</button> from {d.studio ?? 'the team'}
              </li>
            ))}
          </ul>
        </section>
      )}

      {editable && (
        <section aria-labelledby="decide-h">
          <h3 id="decide-h">{issue.state === 'new' ? 'Triage' : 'Details'}</h3>
          <div className="fields">
            <label>
              Type
              <select value={issue.type ?? ''} onChange={(e) => setField({ type: e.target.value as IssueType }, 'Type')}>
                {!issue.type && <option value="">Choose…</option>}
                {TYPES.map((x) => <option key={x} value={x}>{typeWord(x)}</option>)}
              </select>
            </label>
            <label>
              Priority
              <select value={issue.priority ?? ''} onChange={(e) => setField({ priority: e.target.value as Priority }, 'Priority')}>
                {!issue.priority && <option value="">Choose…</option>}
                {PRIORITIES.map((x) => <option key={x} value={x}>{priorityWord(x)}</option>)}
              </select>
            </label>
            <label>
              Part of the app
              <select value={issue.labelId ?? ''} onChange={(e) => setField({ labelId: e.target.value }, 'Part of the app')}>
                {!issue.labelId && <option value="">Choose…</option>}
                {t.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
            <label>
              Owner
              <select value={issue.ownerId ?? ''} onChange={(e) => setField({ ownerId: e.target.value || null }, 'Owner')}>
                <option value="" disabled={!!issue.ownerId && !canClearOwner(issue)}>Nobody</option>
                {owners(t.people).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </div>
          {issue.priority === 'urgent' && !issue.ownerId && <p className="warn" role="note">Urgent: pick an owner before it leaves triage.</p>}

          {issue.state === 'new' && (
            <div className="actions">
              <button type="button" className="primary" disabled={missing.length > 0} onClick={async () => { if (await move('open')) onTriaged(n); }}>
                Triaged: assign and next
              </button>
              {missing.length > 0 && <p className="hint">Still to decide: {missing.join(', ')}.</p>}
            </div>
          )}
          {issue.state === 'open' && (
            <div className="actions">
              <button type="button" onClick={() => move('in_progress')}>Start work</button>
              <button type="button" onClick={() => move('new')}>Send back to triage</button>
            </div>
          )}
          {issue.state === 'in_progress' && (
            <div className="actions">
              <button type="button" onClick={() => move('open')}>Stop work (back to open)</button>
              <button type="button" onClick={() => move('new')}>Send back to triage</button>
            </div>
          )}
          {issue.state === 'waiting' && (
            <div className="actions">
              <button type="button" onClick={() => move('open')}>Stop waiting (back to open)</button>
            </div>
          )}

          {issue.state !== 'waiting' && (
            <details className="step">
              <summary>Wait…</summary>
              <ReasonForm
                label="Why is it waiting?"
                button="Wait"
                hint="Waiting keeps its priority; it leaves the pile and the work in hand."
                onSubmit={async (reason) => { if ((await move('waiting', reason)) && issue.state === 'new') onTriaged(n); }}
              />
            </details>
          )}
          <details className="step" open={issue.state === 'new' && suggestions.length > 0}>
            <summary>Close as duplicate…</summary>
            <DuplicateForm issue={issue} t={t} suggestions={suggestions} onDone={() => { if (issue.state === 'new') onTriaged(n); }} />
          </details>
          <details className="step">
            <summary>Close…</summary>
            <CloseForm issue={issue} t={t} />
          </details>
        </section>
      )}

      {issue.state === 'closed' && (
        <section aria-labelledby="reopen-h">
          <h3 id="reopen-h">Reopen</h3>
          <ReasonForm
            label="Why is it back?"
            button="Reopen"
            hint={`It goes back to ${issue.ownerId ? t.names.person(issue.ownerId) : 'whoever triages it'}, who decides what happens next.`}
            onSubmit={(reason) => t.act(() => api.reopen(n, reason), `#${n} reopened`)}
          />
        </section>
      )}

      <section aria-labelledby="tl-h">
        <h3 id="tl-h">Timeline</h3>
        <Timeline entries={entries} names={t.names} />
        <CommentForm issue={issue} t={t} />
      </section>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Filing
// ---------------------------------------------------------------------------

function NewIssuePanel({ t, onFiled, onOpen, onHide }: { t: Tracker; onFiled: (n: number) => void; onOpen: (n: number) => void; onHide: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const matches = similarIssues(t.issues, title, { limit: 6 });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const issue = await t.act(() => api.file({ title: title.trim(), body: body.trim(), studio: studio.trim() || null }), (i) => `Filed #${i.number}`);
    if (issue) onFiled(issue.number);
  }
  return (
    <aside className="panel" aria-labelledby="new-h">
      <div className="panel-head">
        <h2 id="new-h">New issue</h2>
        <button type="button" onClick={onHide}>Cancel</button>
      </div>
      <form className="composer" onSubmit={submit}>
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        {matches.length > 0 && (
          <div className="matches" aria-live="polite">
            <h3>Already reported?</h3>
            <ul className="plain">
              {matches.map((m) => (
                <li key={m.number}>
                  <button type="button" className="link" onClick={() => onOpen(m.number)}>#{m.number} {m.title}</button> <Status issue={m} />
                </li>
              ))}
            </ul>
          </div>
        )}
        <label>
          What happened
          <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <label>
          Studio (if a studio reported it)
          <input value={studio} onChange={(e) => setStudio(e.target.value)} />
        </label>
        <button type="submit" className="primary" disabled={!title.trim()}>File issue</button>
      </form>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

export default function App() {
  const t = useTracker();
  const [tab, setTab] = useState<Tab | null>(null);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const [filing, setFiling] = useState(false);
  const [query, setQuery] = useState('');

  if (!t.loaded || !t.user) return <main className="app"><p>Loading issues…</p></main>;

  const user = t.user;
  const team = isTeam(user);
  const tabs: [Tab, string][] = team
    ? [['triage', 'Triage'], ['mine', 'My issues'], ['all', 'All issues'], ['review', 'Review']]
    : [['all', 'All issues']];
  const current: Tab = tab && tabs.some(([k]) => k === tab) ? tab : team ? 'triage' : 'all';
  const pile = triagePile(t.issues);
  const open = (n: number) => { setFiling(false); setOpenNo(n); t.clearMessages(); };
  const selected = openNo !== null ? t.issues.find((i) => i.number === openNo) ?? null : null;
  const afterTriage = (n: number) => {
    const rest = pile.filter((i) => i.number !== n);
    setOpenNo(current === 'triage' && rest.length ? rest[0].number : null);
  };
  const review = mondayReview(t.issues, t.todayIso);
  const results = t.issues.filter((i) => matchesSearch(i, query)).sort((a, b) => b.number - a.number);
  const common = { t, selected: openNo, onOpen: open };

  return (
    <div className="app">
      <header className="top">
        <h1>Larkspur issues</h1>
        <p className="who">Signed in as {user.name} ({user.role === 'support' ? 'support access' : user.role})</p>
        <button type="button" className="primary" onClick={() => { setFiling(true); setOpenNo(null); }}>New issue</button>
      </header>

      <div role="tablist" aria-label="Views" className="tabs">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={current === k} aria-controls="view" onClick={() => setTab(k)}>
            {label}
            {k === 'triage' && <span className="count"> ({pile.length})</span>}
          </button>
        ))}
      </div>

      {t.error && <p className="error" role="alert">{t.error}</p>}
      <p className="notice" role="status">{t.notice ?? ''}</p>

      <div className={selected || filing ? 'layout with-panel' : 'layout'}>
        <section id="view" role="tabpanel" aria-labelledby={`tab-${current}`}>
          {current === 'triage' && (
            <>
              <h2>Triage pile</h2>
              <p className="hint">New issues, oldest first. Set type, priority, part of the app and owner, or decide it waits.</p>
              <IssueTable {...common} issues={pile} caption="New issues, oldest first" ageHeader="Waiting for triage" empty="Nothing to triage." />
            </>
          )}
          {current === 'mine' && (
            <>
              <h2>My issues</h2>
              <IssueTable {...common} issues={assignedTo(t.issues, user.id)} caption="Issues assigned to me" empty="Nothing assigned to you." />
            </>
          )}
          {current === 'all' && (
            <>
              <h2>All issues</h2>
              <label className="search">
                Search by title or number
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. waitlist or #449" />
              </label>
              <p className="hint">{results.length} of {t.issues.length} issues</p>
              <IssueTable {...common} issues={results} caption="All issues" empty="No issues match." />
            </>
          )}
          {current === 'review' && (
            <>
              <h2>Monday review</h2>
              <section aria-labelledby="r1">
                <h3 id="r1">Urgent and unowned</h3>
                <IssueTable {...common} issues={review.urgentUnowned} caption="Urgent issues nobody owns" empty="Every urgent issue has an owner." />
              </section>
              <section aria-labelledby="r2">
                <h3 id="r2">Open, by priority</h3>
                <IssueTable {...common} issues={review.open} caption="Open issues by priority" empty="Nothing open." />
                {review.untriaged > 0 && <p className="hint">{review.untriaged} more still in triage.</p>}
              </section>
              <section aria-labelledby="r3">
                <h3 id="r3">Gone quiet (14+ days)</h3>
                <IssueTable {...common} issues={review.quiet} caption="Owned issues with no activity for 14 days or more" empty="Nothing has gone quiet."
                  extra={{ header: 'Quiet for', cell: (i) => daysText(quietDays(i, t.todayIso) ?? 0) }} />
              </section>
              <section aria-labelledby="r4">
                <h3 id="r4">Waiting</h3>
                <IssueTable {...common} issues={review.waiting} caption="Waiting issues and why" empty="Nothing is waiting."
                  extra={{ header: 'Why it waits', cell: (i) => i.waitingReason ?? '—' }} />
              </section>
            </>
          )}
        </section>

        {filing && <NewIssuePanel t={t} onFiled={(n) => { setFiling(false); setOpenNo(n); }} onOpen={open} onHide={() => setFiling(false)} />}
        {selected && !filing && <IssuePanel issue={selected} t={t} onOpen={open} onHide={() => setOpenNo(null)} onTriaged={afterTriage} />}
      </div>
    </div>
  );
}
