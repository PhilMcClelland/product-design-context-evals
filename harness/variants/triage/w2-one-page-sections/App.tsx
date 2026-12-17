import { useId } from 'react';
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

// One long page: file, triage, mine, Monday review, every issue. A row opens its detail right under itself.

function StatusWord({ issue }: { issue: Issue }) {
  return <span className={`st st-${issue.state}`}>{statusText(issue)}</span>;
}

function Timeline({ entries, names }: { entries: Entry[] | null; names: Names }) {
  if (!entries) return <p className="muted">Loading history…</p>;
  return (
    <ol className="tl">
      {entries.map((e) =>
        e.kind === 'comment' ? (
          <li key={e.id} className="tl-comment">
            <div className="tl-meta"><b>{names.person(e.by)}</b> wrote on <time dateTime={e.at}>{fmtWhen(e.at)}</time></div>
            <div className="tl-text">{e.body}</div>
          </li>
        ) : (
          <li key={e.id} className="tl-change">
            <time dateTime={e.at}>{fmtWhen(e.at)}</time>: {changeText(e.ev, names)}
            {e.ev.reason && <> (“{e.ev.reason}”)</>}
          </li>
        ),
      )}
    </ol>
  );
}

/** Closing: done, not planned (with why) or duplicate (with the original's number), in one form. */
function CloseIssue({ issue, t }: { issue: Issue; t: Tracker }) {
  const id = useId();
  const [kind, setKind] = useState<'done' | 'wont_do' | 'duplicate'>('done');
  const [why, setWhy] = useState('');
  const [orig, setOrig] = useState('');
  const n = Number(orig.replace('#', '').trim());
  const original = orig.trim() && n !== issue.number ? t.issues.find((i) => i.number === n) : undefined;
  const ready = kind === 'done' || (kind === 'wont_do' && why.trim() !== '') || (kind === 'duplicate' && !!original);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const c =
      kind === 'done' ? { outcome: 'done' as const } : kind === 'wont_do' ? { outcome: 'wont_do' as const, reason: why.trim() } : { outcome: 'duplicate' as const, duplicateOf: n };
    await t.act(() => api.close(issue.number, c), `Closed #${issue.number}`);
  }
  return (
    <form className="box" onSubmit={submit}>
      <fieldset>
        <legend>Close this issue as</legend>
        <label className="radio"><input type="radio" name={`${id}-k`} checked={kind === 'done'} onChange={() => setKind('done')} /> Done</label>
        <label className="radio"><input type="radio" name={`${id}-k`} checked={kind === 'wont_do'} onChange={() => setKind('wont_do')} /> Not planned (won't do)</label>
        <label className="radio"><input type="radio" name={`${id}-k`} checked={kind === 'duplicate'} onChange={() => setKind('duplicate')} /> Duplicate</label>
      </fieldset>
      {kind === 'wont_do' && (
        <label>Why it's not planned <textarea rows={2} value={why} onChange={(e) => setWhy(e.target.value)} required /></label>
      )}
      {kind === 'duplicate' && (
        <>
          <label>Duplicate of issue number <input inputMode="numeric" value={orig} onChange={(e) => setOrig(e.target.value)} /></label>
          {original ? (
            <p className="muted">Original: #{original.number} {original.title} ({statusText(original)})</p>
          ) : (
            orig.trim() && <p className="err">{n === issue.number ? "It can't duplicate itself." : `No issue #${orig.replace('#', '')}.`}</p>
          )}
        </>
      )}
      <button type="submit" disabled={!ready}>Close issue</button>
    </form>
  );
}

function ParkIssue({ issue, t, label = 'Park it' }: { issue: Issue; t: Tracker; label?: string }) {
  const id = useId();
  const [why, setWhy] = useState('');
  const problem = moveProblem(issue, 'waiting');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!why.trim() || problem) return;
    await t.act(() => api.move(issue.number, 'waiting', why.trim()), `#${issue.number} is parked (waiting)`);
  }
  return (
    <form className="box" onSubmit={submit}>
      <label htmlFor={`${id}-why`}>Park until… (reason)</label>
      <input id={`${id}-why`} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. after the January release" required />
      {problem && <p className="err">{problem}</p>}
      <button type="submit" disabled={!why.trim() || !!problem}>{label}</button>
      <p className="muted">Parked issues keep their priority and show as waiting.</p>
    </form>
  );
}

function ReopenIssue({ issue, t }: { issue: Issue; t: Tracker }) {
  const id = useId();
  const [why, setWhy] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!why.trim()) return;
    await t.act(() => api.reopen(issue.number, why.trim()), `Reopened #${issue.number}`);
  }
  return (
    <form className="box" onSubmit={submit}>
      <label htmlFor={`${id}-r`}>Reason for reopening</label>
      <textarea id={`${id}-r`} rows={2} value={why} onChange={(e) => setWhy(e.target.value)} required />
      <button type="submit" disabled={!why.trim()}>Reopen issue</button>
      <p className="muted">It goes back to {issue.ownerId ? t.names.person(issue.ownerId) : 'the team'}, who decides what happens next.</p>
    </form>
  );
}

function Detail({ issue, t, onShow }: { issue: Issue; t: Tracker; onShow: (n: number) => void }) {
  const id = useId();
  const entries = useTimeline(issue.number, t.version);
  const [comment, setComment] = useState('');
  const team = isTeam(t.user);
  const editable = team && issue.state !== 'closed';
  const n = issue.number;
  const original = issue.duplicateOf ? t.issues.find((i) => i.number === issue.duplicateOf) : undefined;
  const dups = t.issues.filter((i) => i.outcome === 'duplicate' && i.duplicateOf === n);
  const lookalikes = issue.state === 'new' ? similarIssues(t.issues, issue.title, { exclude: n, labelId: issue.labelId, limit: 4 }) : [];
  const missing = stillToDecide(issue);
  const save = (changes: Parameters<typeof api.update>[1]) => t.act(() => api.update(n, changes), `Saved #${n}`);
  const go = (to: MoveTo) => {
    const problem = moveProblem(issue, to);
    return problem ? t.act(() => Promise.reject(new Error(problem))) : t.act(() => api.move(n, to), `#${n} moved to ${stateWord(to)}`);
  };

  async function submitComment(e: FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    if (await t.act(() => api.comment(n, comment.trim()), 'Comment posted')) setComment('');
  }

  return (
    <div className="detail" role="region" aria-label={`Issue #${n} details`}>
      <p className="body">{issue.body}</p>
      <p className="muted">
        {issue.studio ? `Reported by ${issue.studio}` : 'Filed by the team'} · filed by {t.names.person(issue.filedBy)} on {fmtDate(issue.createdAt)}
      </p>
      {issue.state === 'waiting' && <p className="callout">Waiting: {issue.waitingReason ?? 'no reason recorded'}</p>}
      {issue.state === 'closed' && (
        <p className="callout">
          Outcome: {statusText(issue)}
          {issue.outcome === 'wont_do' && <> (not planned because: {issue.outcomeReason ?? 'no reason recorded'})</>}
          {issue.closedAt && <>, closed {fmtDate(issue.closedAt)} by {t.names.person(issue.closedBy)}</>}
        </p>
      )}
      {original && (
        <p>
          This is a duplicate of{' '}
          <button type="button" className="linklike" onClick={() => onShow(original.number)}>#{original.number} {original.title}</button> ({statusText(original)}).
        </p>
      )}
      {dups.length > 0 && (
        <div>
          <h4>Duplicates of this issue</h4>
          <ul>
            {dups.map((d) => (
              <li key={d.number}>
                <button type="button" className="linklike" onClick={() => onShow(d.number)}>#{d.number} {d.title}</button>, reported by {d.studio ?? 'the team'}
              </li>
            ))}
          </ul>
        </div>
      )}

      {editable ? (
        <div className="grid4">
          <label htmlFor={`${id}-type`}>Type</label>
          <select id={`${id}-type`} value={issue.type ?? ''} onChange={(e) => save({ type: e.target.value as IssueType })}>
            {!issue.type && <option value="">Not set</option>}
            {TYPES.map((x) => <option key={x} value={x}>{typeWord(x)}</option>)}
          </select>
          <label htmlFor={`${id}-prio`}>Priority</label>
          <select id={`${id}-prio`} value={issue.priority ?? ''} onChange={(e) => save({ priority: e.target.value as Priority })}>
            {!issue.priority && <option value="">Not set</option>}
            {PRIORITIES.map((x) => <option key={x} value={x}>{priorityWord(x)}</option>)}
          </select>
          <label htmlFor={`${id}-area`}>Area</label>
          <select id={`${id}-area`} value={issue.labelId ?? ''} onChange={(e) => save({ labelId: e.target.value })}>
            {!issue.labelId && <option value="">Not set</option>}
            {t.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <label htmlFor={`${id}-owner`}>Assignee</label>
          <select id={`${id}-owner`} value={issue.ownerId ?? ''} onChange={(e) => save({ ownerId: e.target.value || null })}>
            <option value="" disabled={!!issue.ownerId && !canClearOwner(issue)}>Unassigned</option>
            {owners(t.people).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      ) : (
        <p>
          Type: {typeWord(issue.type)} · Priority: {priorityWord(issue.priority)} · Area: {t.names.label(issue.labelId)} · Assignee: {issue.ownerId ? t.names.person(issue.ownerId) : 'unassigned'}
        </p>
      )}

      {editable && (
        <div className="row-actions">
          {issue.state === 'new' && (
            <>
              <button type="button" className="main" disabled={missing.length > 0} onClick={() => go('open')}>Finish triage</button>
              {missing.length > 0 && <span className="muted">Needs {missing.join(', ')}.</span>}
            </>
          )}
          {issue.state === 'open' && <button type="button" onClick={() => go('in_progress')}>Mark in progress</button>}
          {issue.state === 'in_progress' && <button type="button" onClick={() => go('open')}>Mark open (not started)</button>}
          {issue.state === 'waiting' && <button type="button" onClick={() => go('open')}>Unpark (open)</button>}
          {(issue.state === 'open' || issue.state === 'in_progress') && <button type="button" onClick={() => go('new')}>Return to triage</button>}
        </div>
      )}
      {editable && lookalikes.length > 0 && (
        <div className="box">
          <h4>Could be the same as</h4>
          <ul>
            {lookalikes.map((s) => (
              <li key={s.number}>
                <button type="button" className="linklike" onClick={() => onShow(s.number)}>#{s.number} {s.title}</button> ({statusText(s)})
              </li>
            ))}
          </ul>
          <p className="muted">To close this one as a duplicate, choose Duplicate below and enter the original's number.</p>
        </div>
      )}
      {editable && issue.state !== 'waiting' && <ParkIssue issue={issue} t={t} />}
      {editable && <CloseIssue issue={issue} t={t} />}
      {issue.state === 'closed' && <ReopenIssue issue={issue} t={t} />}

      <h4>History and comments</h4>
      <Timeline entries={entries} names={t.names} />
      <form className="box" onSubmit={submitComment}>
        <label htmlFor={`${id}-c`}>Comment</label>
        <textarea id={`${id}-c`} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
        <button type="submit" disabled={!comment.trim()}>Post comment</button>
      </form>
    </div>
  );
}

/** A list of issue rows; each row's detail expands right under it. `section` keeps expansions apart. */
function Rows({ section, issues, t, expanded, toggle, extra }: {
  section: string;
  issues: Issue[];
  t: Tracker;
  expanded: string | null;
  toggle: (key: string | null) => void;
  extra?: { header: string; cell: (i: Issue) => string };
}) {
  if (issues.length === 0) return <p className="muted">None.</p>;
  return (
    <table className="rows">
      <thead>
        <tr>
          <th scope="col">Issue</th>
          <th scope="col">Status</th>
          <th scope="col">Priority</th>
          <th scope="col">Assignee</th>
          <th scope="col">Area</th>
          <th scope="col">Age</th>
          {extra && <th scope="col">{extra.header}</th>}
        </tr>
      </thead>
      {issues.map((i) => {
        const key = `${section}-${i.number}`;
        const open = expanded === key;
        return (
          <tbody key={i.number} className={open ? 'open' : undefined}>
            <tr>
              <th scope="row">
                <button type="button" className="expander" aria-expanded={open} aria-controls={`d-${key}`} onClick={() => toggle(open ? null : key)}>
                  <span className="num">#{i.number}</span> {i.title}
                </button>
                {i.studio && <div className="muted small">{i.studio}</div>}
              </th>
              <td><StatusWord issue={i} /></td>
              <td>{priorityWord(i.priority)}</td>
              <td>{i.ownerId ? t.names.person(i.ownerId) : <em>unassigned</em>}</td>
              <td>{i.labelId ? t.names.label(i.labelId) : '—'}</td>
              <td className="nowrap">{daysText(daysSince(i.createdAt, t.todayIso))}</td>
              {extra && <td>{extra.cell(i)}</td>}
            </tr>
            {open && (
              <tr id={`d-${key}`}>
                <td colSpan={extra ? 7 : 6}>
                  <Detail issue={i} t={t} onShow={(n) => toggle(`all-${n}`)} />
                </td>
              </tr>
            )}
          </tbody>
        );
      })}
    </table>
  );
}

function FileIssue({ t, onFiled }: { t: Tracker; onFiled: (n: number) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const similar = similarIssues(t.issues, title, { limit: 5 });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const made = await t.act(() => api.file({ title: title.trim(), body: body.trim(), studio: studio.trim() || null }), (i) => `Filed #${i.number}: it's in the triage pile.`);
    if (made) {
      setTitle('');
      setBody('');
      setStudio('');
      onFiled(made.number);
    }
  }
  return (
    <form className="file" onSubmit={submit}>
      <label htmlFor="f-title">Title</label>
      <input id="f-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      {similar.length > 0 && (
        <div className="similar" aria-live="polite">
          <strong>Similar issues already filed:</strong>
          <ul>{similar.map((s) => <li key={s.number}>#{s.number} {s.title} ({statusText(s)})</li>)}</ul>
        </div>
      )}
      <label htmlFor="f-body">Description</label>
      <textarea id="f-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
      <label htmlFor="f-studio">Studio that reported it (optional)</label>
      <input id="f-studio" value={studio} onChange={(e) => setStudio(e.target.value)} />
      <button type="submit" disabled={!title.trim()}>File issue</button>
    </form>
  );
}

export default function App() {
  const t = useTracker();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  // Bring an expanded issue into view.
  useEffect(() => {
    if (expanded) document.getElementById(`d-${expanded}`)?.scrollIntoView({ block: 'nearest' });
  }, [expanded]);

  if (!t.loaded || !t.user) return <p className="loading">Loading…</p>;
  const user = t.user;
  const team = isTeam(user);
  const review = mondayReview(t.issues, t.todayIso);
  const found = t.issues.filter((i) => matchesSearch(i, query)).sort((a, b) => b.number - a.number);
  const toggle = (key: string | null) => {
    t.clearMessages();
    setExpanded(key);
    if (key?.startsWith('all-')) setQuery('');
  };
  // Triage moves on: once the expanded pile issue has left the pile, the next one (oldest first) opens.
  let shown = expanded;
  if (expanded?.startsWith('triage-')) {
    const current = t.issues.find((i) => i.number === Number(expanded.slice('triage-'.length)));
    if (current && current.state !== 'new') {
      const next = triagePile(t.issues)[0];
      shown = next ? `triage-${next.number}` : null;
    }
  }
  const common = { t, expanded: shown, toggle };

  return (
    <div className="page">
      <header className="masthead">
        <h1>Larkspur issues</h1>
        <p>{user.name}, {user.role === 'support' ? 'support access' : user.role === 'lead' ? 'team lead' : 'engineer'}</p>
        <nav aria-label="Sections">
          <ul>
            {team && <li><a href="#triage">To triage</a></li>}
            {team && <li><a href="#mine">Assigned to you</a></li>}
            {team && <li><a href="#review">Monday review</a></li>}
            <li><a href="#all">All issues</a></li>
            <li><a href="#file">File an issue</a></li>
          </ul>
        </nav>
      </header>
      <div className="messages">
        {t.error && <p className="err" role="alert">{t.error}</p>}
        <p role="status" className="ok">{t.notice ?? ''}</p>
      </div>

      {team && (
        <section id="triage" aria-labelledby="h-triage">
          <h2 id="h-triage">To triage ({triagePile(t.issues).length})</h2>
          <p className="muted">Oldest first. Decide type, priority, area and assignee, or park it.</p>
          <Rows section="triage" issues={triagePile(t.issues)} {...common} />
        </section>
      )}

      {team && (
        <section id="mine" aria-labelledby="h-mine">
          <h2 id="h-mine">Assigned to you</h2>
          <Rows section="mine" issues={assignedTo(t.issues, user.id)} {...common} />
        </section>
      )}

      {team && (
        <section id="review" aria-labelledby="h-review">
          <h2 id="h-review">Monday review</h2>
          <h3>Urgent with nobody assigned</h3>
          <Rows section="r-urgent" issues={review.urgentUnowned} {...common} />
          <h3>Open work by priority</h3>
          <Rows section="r-open" issues={review.open} {...common} />
          <h3>Gone quiet</h3>
          <p className="muted">Assigned, not parked, and nothing has happened for 14 days or more.</p>
          <Rows section="r-quiet" issues={review.quiet} {...common} extra={{ header: 'No activity for', cell: (i) => daysText(quietDays(i, t.todayIso) ?? 0) }} />
          <h3>Parked (waiting)</h3>
          <Rows section="r-wait" issues={review.waiting} {...common} extra={{ header: 'Reason', cell: (i) => i.waitingReason ?? '—' }} />
        </section>
      )}

      <section id="all" aria-labelledby="h-all">
        <h2 id="h-all">All issues</h2>
        <label htmlFor="q">Search issues by title or number</label>
        <input id="q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Words from the title, or #123" />
        <p className="muted">{query.trim() ? `${found.length} matching` : `${found.length} issues, newest first`}</p>
        <Rows section="all" issues={found} {...common} />
      </section>

      <section id="file" aria-labelledby="h-file">
        <h2 id="h-file">File an issue</h2>
        <FileIssue t={t} onFiled={(n) => setExpanded(team ? `triage-${n}` : `all-${n}`)} />
      </section>
    </div>
  );
}
