import { useId, useRef } from 'react';
import type { FormEvent } from 'react';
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

// Opens on search, with recent issues under it. Views sit in a left-hand list. An issue replaces the list, with Back.

type View = 'search' | 'triage' | 'mine' | 'monday' | 'closed' | 'file';

const VIEW_NAMES: Record<View, string> = {
  search: 'Search',
  triage: 'Triage',
  mine: 'Assigned to me',
  monday: 'Monday review',
  closed: 'Closed',
  file: 'File an issue',
};

function Status({ issue }: { issue: Issue }) {
  return <span className={`badge b-${issue.state}`}>{statusText(issue)}</span>;
}

function IssueList({ issues, t, onOpen, label, aside }: { issues: Issue[]; t: Tracker; onOpen: (n: number) => void; label: string; aside?: (i: Issue) => string }) {
  if (issues.length === 0) return <p className="faint">Nothing here.</p>;
  return (
    <table className="list" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Issue</th>
          <th scope="col">Status</th>
          <th scope="col">Priority</th>
          <th scope="col">Owner</th>
          <th scope="col">Area</th>
          <th scope="col">Age</th>
          {aside && <th scope="col">Note</th>}
        </tr>
      </thead>
      <tbody>
        {issues.map((i) => (
          <tr key={i.number}>
            <td>
              <a href={`#issue-${i.number}`} onClick={(e) => { e.preventDefault(); onOpen(i.number); }}>
                <span className="n">#{i.number}</span> {i.title}
              </a>
            </td>
            <td><Status issue={i} /></td>
            <td>{priorityWord(i.priority)}</td>
            <td>{i.ownerId ? t.names.person(i.ownerId) : <i>unowned</i>}</td>
            <td>{t.names.label(i.labelId)}</td>
            <td className="nw">{daysText(daysSince(i.createdAt, t.todayIso))}</td>
            {aside && <td>{aside(i)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Pending = 'hold' | 'done' | 'decline' | 'duplicate' | 'reopen' | null;

function IssuePage({ issue, t, backTo, onBack, onOpen, nextInPile }: {
  issue: Issue;
  t: Tracker;
  backTo: string;
  onBack: () => void;
  onOpen: (n: number) => void;
  nextInPile: Issue | undefined;
}) {
  const id = useId();
  const entries = useTimeline(issue.number, t.version);
  const [pending, setPending] = useState<Pending>(null);
  const [text, setText] = useState('');
  const [reply, setReply] = useState('');
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => h.current?.focus(), [issue.number]);
  const team = isTeam(t.user);
  const editable = team && issue.state !== 'closed';
  const n = issue.number;
  const original = issue.duplicateOf ? t.issues.find((i) => i.number === issue.duplicateOf) : undefined;
  const dups = t.issues.filter((i) => i.outcome === 'duplicate' && i.duplicateOf === n);
  const lookalikes = issue.state === 'new' ? similarIssues(t.issues, issue.title, { exclude: n, labelId: issue.labelId, limit: 4 }) : [];
  const save = (changes: Parameters<typeof api.update>[1]) => t.act(() => api.update(n, changes), 'Saved');
  const move = (to: MoveTo) => {
    const problem = moveProblem(issue, to);
    return problem ? t.act(() => Promise.reject(new Error(problem))) : t.act(() => api.move(n, to), `#${n} is now ${stateWord(to)}`);
  };
  const dupNo = Number(text.replace('#', '').trim());
  const dupTarget = pending === 'duplicate' && text.trim() && dupNo !== n ? t.issues.find((i) => i.number === dupNo) : undefined;
  const holdProblem = pending === 'hold' ? moveProblem(issue, 'waiting') : null;
  const ready = pending === 'done' || (pending === 'duplicate' ? !!dupTarget : !!text.trim() && !holdProblem);

  function begin(p: Pending) {
    setPending(p);
    setText('');
  }
  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const r = text.trim();
    let ok: unknown = null;
    if (pending === 'hold') ok = await t.act(() => api.move(n, 'waiting', r), `#${n} is on hold (waiting)`);
    if (pending === 'done') ok = await t.act(() => api.close(n, { outcome: 'done' }), `#${n} closed as done`);
    if (pending === 'decline') ok = await t.act(() => api.close(n, { outcome: 'wont_do', reason: r }), `#${n} closed as won't do`);
    if (pending === 'duplicate') ok = await t.act(() => api.close(n, { outcome: 'duplicate', duplicateOf: dupNo }), `#${n} closed as a duplicate of #${dupNo}`);
    if (pending === 'reopen') ok = await t.act(() => api.reopen(n, r), `#${n} reopened`);
    if (ok) setPending(null);
  }
  async function sendReply(e: FormEvent) {
    e.preventDefault();
    if (reply.trim() && (await t.act(() => api.comment(n, reply.trim()), 'Comment added'))) setReply('');
  }

  const prompts: Record<Exclude<Pending, null>, string> = {
    hold: 'What is it waiting for?',
    done: '',
    decline: "Why won't we do it?",
    duplicate: 'Original issue number',
    reopen: 'Why reopen it?',
  };
  const confirmWords: Record<Exclude<Pending, null>, string> = {
    hold: 'Put on hold',
    done: 'Yes, close as done',
    decline: "Close as won't do",
    duplicate: 'Close as duplicate',
    reopen: 'Reopen',
  };

  return (
    <article className="issue-page" aria-labelledby={`${id}-h`}>
      <p><button type="button" className="back" onClick={onBack}>← Back to {backTo}</button></p>
      <h2 id={`${id}-h`} ref={h} tabIndex={-1}><span className="n">#{n}</span> {issue.title}</h2>
      <p className="statusline">
        <Status issue={issue} />
        {issue.state === 'waiting' && <span> On hold: {issue.waitingReason ?? 'no reason given'}</span>}
        {issue.outcome === 'wont_do' && <span> Not doing it because: {issue.outcomeReason ?? 'no reason given'}</span>}
        {issue.closedAt && <span className="faint"> · closed {fmtDate(issue.closedAt)} by {t.names.person(issue.closedBy)}</span>}
      </p>

      <div className="cols">
        <div>
          <p className="desc">{issue.body}</p>
          <p className="faint">Reported by {issue.studio ?? 'the team'}; filed by {t.names.person(issue.filedBy)} on {fmtDate(issue.createdAt)}.</p>
          {original && (
            <p>Duplicate of <a href={`#issue-${original.number}`} onClick={(e) => { e.preventDefault(); onOpen(original.number); }}>#{original.number} {original.title}</a> ({statusText(original)}).</p>
          )}
          {dups.length > 0 && (
            <section aria-labelledby={`${id}-dups`}>
              <h3 id={`${id}-dups`}>Duplicate reports</h3>
              <ul>
                {dups.map((d) => (
                  <li key={d.number}>
                    <a href={`#issue-${d.number}`} onClick={(e) => { e.preventDefault(); onOpen(d.number); }}>#{d.number} {d.title}</a> from {d.studio ?? 'the team'}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {editable && lookalikes.length > 0 && (
            <section aria-labelledby={`${id}-like`} className="lookalikes">
              <h3 id={`${id}-like`}>Might already be reported</h3>
              <ul>
                {lookalikes.map((m) => (
                  <li key={m.number}>
                    #{m.number} {m.title} ({statusText(m)}){' '}
                    <button type="button" onClick={() => { setPending('duplicate'); setText(String(m.number)); }}>Duplicate of this</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby={`${id}-tl`}>
            <h3 id={`${id}-tl`}>Timeline</h3>
            {entries ? (
              <ul className="timeline">
                {entries.map((e) => (
                  <li key={e.id} className={e.kind}>
                    <div className="faint">{fmtWhen(e.at)}</div>
                    {e.kind === 'comment' ? <div><b>{t.names.person(e.by)}</b> commented: {e.body}</div> : <div>{changeText(e.ev, t.names)}{e.ev.reason && <em>: “{e.ev.reason}”</em>}</div>}
                  </li>
                ))}
              </ul>
            ) : <p className="faint">Loading…</p>}
            <form onSubmit={sendReply} className="reply">
              <label htmlFor={`${id}-reply`}>Your comment</label>
              <textarea id={`${id}-reply`} rows={3} value={reply} onChange={(e) => setReply(e.target.value)} />
              <button type="submit" disabled={!reply.trim()}>Post</button>
            </form>
          </section>
        </div>

        <div className="meta">
          {editable ? (
            <>
              <label htmlFor={`${id}-ty`}>Type</label>
              <select id={`${id}-ty`} value={issue.type ?? ''} onChange={(e) => save({ type: e.target.value as IssueType })}>{!issue.type && <option value="">Not decided</option>}{TYPES.map((x) => <option key={x} value={x}>{typeWord(x)}</option>)}</select>
              <label htmlFor={`${id}-pr`}>Priority</label>
              <select id={`${id}-pr`} value={issue.priority ?? ''} onChange={(e) => save({ priority: e.target.value as Priority })}>{!issue.priority && <option value="">Not decided</option>}{PRIORITIES.map((x) => <option key={x} value={x}>{priorityWord(x)}</option>)}</select>
              <label htmlFor={`${id}-ar`}>Area</label>
              <select id={`${id}-ar`} value={issue.labelId ?? ''} onChange={(e) => save({ labelId: e.target.value })}>{!issue.labelId && <option value="">Not decided</option>}{t.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
              <label htmlFor={`${id}-ow`}>Owner</label>
              <select id={`${id}-ow`} value={issue.ownerId ?? ''} onChange={(e) => save({ ownerId: e.target.value || null })}><option value="" disabled={!!issue.ownerId && !canClearOwner(issue)}>Unowned</option>{owners(t.people).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              {issue.priority === 'urgent' && !issue.ownerId && <p className="warn">Urgent: it needs an owner.</p>}
              <div className="btns">
                {issue.state === 'new' && (
                  <button type="button" className="strong" disabled={!!moveProblem(issue, 'open')} onClick={async () => { if ((await move('open')) && nextInPile) onOpen(nextInPile.number); }}>
                    Triage done{nextInPile ? ', next issue' : ''}
                  </button>
                )}
                {issue.state === 'new' && stillToDecide(issue).length > 0 && <p className="faint">Decide {stillToDecide(issue).join(', ')}.</p>}
                {issue.state === 'open' && <button type="button" onClick={() => move('in_progress')}>Start (in progress)</button>}
                {issue.state === 'in_progress' && <button type="button" onClick={() => move('open')}>Back to open</button>}
                {issue.state === 'waiting' && <button type="button" onClick={() => move('open')}>Take off hold</button>}
                {(issue.state === 'open' || issue.state === 'in_progress') && <button type="button" onClick={() => move('new')}>Return to triage</button>}
                {issue.state !== 'waiting' && <button type="button" onClick={() => begin('hold')}>Put on hold…</button>}
                <button type="button" onClick={() => begin('done')}>Close as done…</button>
                <button type="button" onClick={() => begin('decline')}>Won't do…</button>
                <button type="button" onClick={() => begin('duplicate')}>Duplicate…</button>
              </div>
            </>
          ) : (
            <dl>
              <dt>Type</dt><dd>{typeWord(issue.type)}</dd>
              <dt>Priority</dt><dd>{priorityWord(issue.priority)}</dd>
              <dt>Area</dt><dd>{t.names.label(issue.labelId)}</dd>
              <dt>Owner</dt><dd>{issue.ownerId ? t.names.person(issue.ownerId) : 'Unowned'}</dd>
            </dl>
          )}
          {issue.state === 'closed' && <div className="btns"><button type="button" className="strong" onClick={() => begin('reopen')}>Reopen…</button></div>}

          {pending && (
            <form className="confirm" onSubmit={confirm} aria-label={confirmWords[pending]}>
              {pending === 'done' ? (
                <p>Close #{n} as done?</p>
              ) : (
                <>
                  <label htmlFor={`${id}-pend`}>{prompts[pending]}</label>
                  {pending === 'duplicate' ? (
                    <input id={`${id}-pend`} inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} />
                  ) : (
                    <textarea id={`${id}-pend`} rows={3} value={text} onChange={(e) => setText(e.target.value)} required />
                  )}
                </>
              )}
              {pending === 'duplicate' && dupTarget && <p className="ok">#{dupTarget.number} {dupTarget.title}</p>}
              {pending === 'duplicate' && text.trim() && !dupTarget && <p className="warn">{dupNo === n ? "It can't duplicate itself." : `No issue #${text.replace('#', '')}.`}</p>}
              {pending === 'hold' && <p className="faint">It keeps its priority while on hold.</p>}
              {holdProblem && <p className="warn">{holdProblem}</p>}
              {pending === 'reopen' && <p className="faint">It goes back to {issue.ownerId ? t.names.person(issue.ownerId) : 'nobody yet'}, who decides what happens next.</p>}
              <div className="btns">
                <button type="submit" className="strong" disabled={!ready}>{confirmWords[pending]}</button>
                <button type="button" onClick={() => setPending(null)}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </article>
  );
}

function FileForm({ t, onFiled, onOpen }: { t: Tracker; onFiled: (n: number) => void; onOpen: (n: number) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const similar = similarIssues(t.issues, title, { limit: 6 });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const made = await t.act(() => api.file({ title: title.trim(), body: body.trim(), studio: studio.trim() || null }), (i) => `Filed #${i.number}`);
    if (made) onFiled(made.number);
  }
  return (
    <form className="file" onSubmit={submit}>
      <label htmlFor="file-title">Title</label>
      <input id="file-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      {similar.length > 0 && (
        <div className="lookalikes" aria-live="polite">
          <h3>Already filed?</h3>
          <ul>{similar.map((s) => <li key={s.number}><a href={`#issue-${s.number}`} onClick={(e) => { e.preventDefault(); onOpen(s.number); }}>#{s.number} {s.title}</a> ({statusText(s)})</li>)}</ul>
        </div>
      )}
      <label htmlFor="file-body">What's happening</label>
      <textarea id="file-body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
      <label htmlFor="file-studio">Studio</label>
      <input id="file-studio" value={studio} onChange={(e) => setStudio(e.target.value)} aria-describedby="file-studio-hint" />
      <p id="file-studio-hint" className="faint">The studio that reported it, if it came through support.</p>
      <button type="submit" className="strong" disabled={!title.trim()}>File issue</button>
    </form>
  );
}

export default function App() {
  const t = useTracker();
  const [view, setView] = useState<View>('search');
  const [openNo, setOpenNo] = useState<number | null>(null);
  const [query, setQuery] = useState('');

  if (!t.loaded || !t.user) return <p className="faint pad">Loading…</p>;
  const user = t.user;
  const team = isTeam(user);
  const views: View[] = team ? ['search', 'triage', 'mine', 'monday', 'closed', 'file'] : ['search', 'closed', 'file'];
  const current: View = views.includes(view) ? view : 'search';
  const pile = triagePile(t.issues);
  const issue = openNo !== null ? t.issues.find((i) => i.number === openNo) : undefined;
  const open = (n: number) => { t.clearMessages(); setOpenNo(n); };
  const go = (v: View) => { t.clearMessages(); setView(v); setOpenNo(null); };
  const review = mondayReview(t.issues, t.todayIso);
  const recent = [...t.issues].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const results = query.trim() ? t.issues.filter((i) => matchesSearch(i, query)).sort((a, b) => b.number - a.number) : recent.slice(0, 15);
  const closed = t.issues.filter((i) => i.state === 'closed').sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? ''));

  return (
    <div className="shell">
      <nav className="side" aria-label="Views">
        <p className="brand">Larkspur issues</p>
        <ul>
          {views.map((v) => (
            <li key={v}>
              <button type="button" aria-current={current === v ? 'page' : undefined} onClick={() => go(v)}>
                {VIEW_NAMES[v]}
                {v === 'triage' && <span className="count">{pile.length}</span>}
                {v === 'mine' && <span className="count">{assignedTo(t.issues, user.id).length}</span>}
              </button>
            </li>
          ))}
        </ul>
        <p className="faint who">{user.name}<br />{user.role === 'support' ? 'Support access' : user.role === 'lead' ? 'Lead' : 'Engineer'}</p>
      </nav>

      <main className="content">
        {t.error && <p className="warn" role="alert">{t.error}</p>}
        <p className="ok" role="status">{t.notice ?? ''}</p>

        {issue ? (
          <IssuePage
            key={issue.number}
            issue={issue}
            t={t}
            backTo={VIEW_NAMES[current]}
            onBack={() => setOpenNo(null)}
            onOpen={open}
            nextInPile={current === 'triage' ? pile.find((i) => i.number !== issue.number) : undefined}
          />
        ) : (
          <>
            {current === 'search' && (
              <>
                <h1>Search issues</h1>
                <label htmlFor="q" className="biglabel">Title words or issue number</label>
                <input id="q" className="big" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Google sign-in, or #449" />
                <h2>{query.trim() ? `${results.length} found` : 'Recently active'}</h2>
                <IssueList issues={results} t={t} onOpen={open} label={query.trim() ? 'Search results' : 'Recently active issues'} />
              </>
            )}
            {current === 'triage' && (
              <>
                <h1>Triage</h1>
                <p className="faint">New issues, oldest first. Open one to set its type, priority, area and owner, or put it on hold.</p>
                <IssueList issues={pile} t={t} onOpen={open} label="Triage pile" />
              </>
            )}
            {current === 'mine' && (
              <>
                <h1>Assigned to me</h1>
                <IssueList issues={assignedTo(t.issues, user.id)} t={t} onOpen={open} label="Assigned to me" />
              </>
            )}
            {current === 'monday' && (
              <>
                <h1>Monday review</h1>
                <h2>Urgent with no owner</h2>
                <IssueList issues={review.urgentUnowned} t={t} onOpen={open} label="Urgent with no owner" />
                <h2>Open, highest priority first</h2>
                <IssueList issues={review.open} t={t} onOpen={open} label="Open by priority" />
                <h2>Gone quiet</h2>
                <IssueList issues={review.quiet} t={t} onOpen={open} label="Gone quiet" aside={(i) => `${daysText(quietDays(i, t.todayIso) ?? 0)} quiet`} />
                <h2>On hold (waiting)</h2>
                <IssueList issues={review.waiting} t={t} onOpen={open} label="Waiting" aside={(i) => i.waitingReason ?? '—'} />
              </>
            )}
            {current === 'closed' && (
              <>
                <h1>Closed</h1>
                <IssueList issues={closed} t={t} onOpen={open} label="Closed issues" />
              </>
            )}
            {current === 'file' && (
              <>
                <h1>File an issue</h1>
                <FileForm t={t} onFiled={(n) => open(n)} onOpen={open} />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
