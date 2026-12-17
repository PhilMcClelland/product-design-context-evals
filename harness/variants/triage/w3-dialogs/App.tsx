import { useId, useRef } from 'react';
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

// Cards in a list; an issue opens in a dialog. Waiting, closing and reopening confirm in a second dialog with the reason.

type View = 'triage' | 'mine' | 'all' | 'monday';

/** A native modal dialog, open while it's rendered. Escape or the dismiss button calls onDismiss. */
function Modal({ title, onDismiss, dismissLabel, children, wide }: { title: ReactNode; onDismiss: () => void; dismissLabel: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className={wide ? 'modal wide' : 'modal'} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onDismiss(); }}>
      <div className="modal-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="ghost" onClick={onDismiss}>{dismissLabel}</button>
      </div>
      {children}
    </dialog>
  );
}

function Chip({ issue }: { issue: Issue }) {
  return <span className={`chip chip-${issue.state}`}>{statusText(issue)}</span>;
}

function IssueCards({ issues, t, onOpen, note, empty }: { issues: Issue[]; t: Tracker; onOpen: (n: number) => void; note?: (i: Issue) => string | null; empty: string }) {
  if (issues.length === 0) return <p className="quiet">{empty}</p>;
  return (
    <ul className="cards">
      {issues.map((i) => (
        <li key={i.number} className="card">
          <div className="card-title">
            <button type="button" className="open" onClick={() => onOpen(i.number)}>
              #{i.number} {i.title}
            </button>
          </div>
          <dl className="card-facts">
            <div><dt>Status</dt><dd><Chip issue={i} /></dd></div>
            <div><dt>Priority</dt><dd>{priorityWord(i.priority)}</dd></div>
            <div><dt>Owner</dt><dd>{i.ownerId ? t.names.person(i.ownerId) : <strong>No owner</strong>}</dd></div>
            <div><dt>Area</dt><dd>{t.names.label(i.labelId)}</dd></div>
            <div><dt>Age</dt><dd>{daysText(daysSince(i.createdAt, t.todayIso))}</dd></div>
            {i.studio && <div><dt>Studio</dt><dd>{i.studio}</dd></div>}
          </dl>
          {note && note(i) && <p className="card-note">{note(i)}</p>}
        </li>
      ))}
    </ul>
  );
}

type Confirm = 'wait' | 'close' | 'reopen' | 'duplicate';

function ConfirmDialog({ kind, issue, t, onDismiss, onDone }: { kind: Confirm; issue: Issue; t: Tracker; onDismiss: () => void; onDone: () => void }) {
  const id = useId();
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<'done' | 'wont_do'>('done');
  const [orig, setOrig] = useState('');
  const n = issue.number;
  const origNo = Number(orig.replace('#', '').trim());
  const original = orig.trim() && origNo !== n ? t.issues.find((i) => i.number === origNo) : undefined;
  const waitProblem = kind === 'wait' ? moveProblem(issue, 'waiting') : null;
  const needsReason = kind === 'wait' || kind === 'reopen' || (kind === 'close' && outcome === 'wont_do');
  const ready = (!needsReason || reason.trim() !== '') && (kind !== 'duplicate' || !!original) && !waitProblem;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const r = reason.trim();
    let ok: unknown = null;
    if (kind === 'wait') ok = await t.act(() => api.move(n, 'waiting', r), `#${n} is waiting`);
    if (kind === 'reopen') ok = await t.act(() => api.reopen(n, r), `#${n} reopened`);
    if (kind === 'close') ok = await t.act(() => api.close(n, outcome === 'done' ? { outcome: 'done' } : { outcome: 'wont_do', reason: r }), `#${n} closed`);
    if (kind === 'duplicate') ok = await t.act(() => api.close(n, { outcome: 'duplicate', duplicateOf: origNo }), `#${n} closed as a duplicate of #${origNo}`);
    if (ok) onDone();
  }

  const titles: Record<Confirm, string> = { wait: `Set #${n} to waiting`, close: `Close #${n}`, reopen: `Reopen #${n}`, duplicate: `Close #${n} as a duplicate` };
  const buttons: Record<Confirm, string> = { wait: 'Confirm waiting', close: outcome === 'done' ? 'Close as done' : "Close as won't do", reopen: 'Confirm reopen', duplicate: 'Close as duplicate' };

  return (
    <Modal title={titles[kind]} onDismiss={onDismiss} dismissLabel="Cancel">
      <form className="stack" onSubmit={submit}>
        {kind === 'close' && (
          <fieldset>
            <legend>Outcome</legend>
            <label className="opt"><input type="radio" name={`${id}-o`} checked={outcome === 'done'} onChange={() => setOutcome('done')} /> Done: it's fixed or built</label>
            <label className="opt"><input type="radio" name={`${id}-o`} checked={outcome === 'wont_do'} onChange={() => setOutcome('wont_do')} /> Won't do</label>
          </fieldset>
        )}
        {kind === 'duplicate' && (
          <>
            <label htmlFor={`${id}-orig`}>Number of the original issue</label>
            <input id={`${id}-orig`} inputMode="numeric" value={orig} onChange={(e) => setOrig(e.target.value)} autoFocus />
            {original && <p className="preview">#{original.number} {original.title} ({statusText(original)})</p>}
            {orig.trim() && !original && <p className="problem">{origNo === n ? "An issue can't duplicate itself." : `No issue #${orig.replace('#', '')}.`}</p>}
          </>
        )}
        {needsReason && (
          <>
            <label htmlFor={`${id}-why`}>
              {kind === 'wait' ? 'Why is it waiting?' : kind === 'reopen' ? 'Why is it being reopened?' : "Why won't we do it?"}
            </label>
            <textarea id={`${id}-why`} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus />
          </>
        )}
        {kind === 'wait' && <p className="quiet">It keeps its {issue.priority ? `${issue.priority} ` : ''}priority while it waits.</p>}
        {kind === 'reopen' && <p className="quiet">It goes back to {issue.ownerId ? t.names.person(issue.ownerId) : 'no one yet'}, who decides whether to handle it or send it to triage.</p>}
        {waitProblem && <p className="problem">{waitProblem}</p>}
        <div className="buttons">
          <button type="submit" className="primary" disabled={!ready}>{buttons[kind]}</button>
        </div>
      </form>
    </Modal>
  );
}

function IssueDialog({ issue, t, onOpen, onDismiss, onLeftPile }: { issue: Issue; t: Tracker; onOpen: (n: number) => void; onDismiss: () => void; onLeftPile: () => void }) {
  const id = useId();
  const entries = useTimeline(issue.number, t.version);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [comment, setComment] = useState('');
  const team = isTeam(t.user);
  const editable = team && issue.state !== 'closed';
  const n = issue.number;
  const wasNew = issue.state === 'new';
  const original = issue.duplicateOf ? t.issues.find((i) => i.number === issue.duplicateOf) : undefined;
  const dups = t.issues.filter((i) => i.outcome === 'duplicate' && i.duplicateOf === n);
  const maybe = wasNew ? similarIssues(t.issues, issue.title, { exclude: n, labelId: issue.labelId, limit: 4 }) : [];
  const missing = stillToDecide(issue);
  const set = (changes: Parameters<typeof api.update>[1]) => t.act(() => api.update(n, changes), 'Saved');
  const move = async (to: MoveTo) => {
    const problem = moveProblem(issue, to);
    const ok = problem ? await t.act(() => Promise.reject(new Error(problem))) : await t.act(() => api.move(n, to), `#${n} is ${stateWord(to)}`);
    if (ok && wasNew) onLeftPile();
  };

  async function post(e: FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    if (await t.act(() => api.comment(n, comment.trim()), 'Comment added')) setComment('');
  }

  return (
    <Modal title={<>#{n} {issue.title}</>} onDismiss={onDismiss} dismissLabel="Back to list" wide>
      {t.error && <p className="problem" role="alert">{t.error}</p>}
      <div className="detail-grid">
        <div>
          <p className="state-line">
            <Chip issue={issue} />
            {issue.state === 'waiting' && <span> because: {issue.waitingReason ?? 'no reason recorded'}</span>}
            {issue.state === 'closed' && issue.outcome === 'wont_do' && <span> because: {issue.outcomeReason ?? 'no reason recorded'}</span>}
            {issue.state === 'closed' && issue.closedAt && <span className="quiet"> · closed {fmtDate(issue.closedAt)} by {t.names.person(issue.closedBy)}</span>}
          </p>
          <p className="body">{issue.body}</p>
          <p className="quiet">From {issue.studio ?? 'the team'} · filed by {t.names.person(issue.filedBy)} on {fmtDate(issue.createdAt)}</p>
          {original && (
            <p>Duplicate of <button type="button" className="link" onClick={() => onOpen(original.number)}>#{original.number} {original.title}</button> ({statusText(original)})</p>
          )}
          {dups.length > 0 && (
            <>
              <h3>Same problem reported by</h3>
              <ul>
                {dups.map((d) => (
                  <li key={d.number}><button type="button" className="link" onClick={() => onOpen(d.number)}>#{d.number}</button> {d.studio ?? 'the team'}: {d.title}</li>
                ))}
              </ul>
            </>
          )}
          {maybe.length > 0 && editable && (
            <>
              <h3>Possibly already reported</h3>
              <ul>
                {maybe.map((m) => <li key={m.number}><button type="button" className="link" onClick={() => onOpen(m.number)}>#{m.number} {m.title}</button> ({statusText(m)})</li>)}
              </ul>
            </>
          )}
          <h3>Timeline</h3>
          {entries ? (
            <ol className="timeline">
              {entries.map((e) => (
                <li key={e.id} className={e.kind}>
                  <span className="when">{fmtWhen(e.at)}</span>
                  {e.kind === 'comment' ? (
                    <span><b>{t.names.person(e.by)}:</b> {e.body}</span>
                  ) : (
                    <span>{changeText(e.ev, t.names)}{e.ev.reason ? `. Reason: ${e.ev.reason}` : ''}</span>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="quiet">Loading…</p>
          )}
          <form className="stack" onSubmit={post}>
            <label htmlFor={`${id}-c`}>Write a comment</label>
            <textarea id={`${id}-c`} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
            <div className="buttons"><button type="submit" disabled={!comment.trim()}>Add comment</button></div>
          </form>
        </div>

        <aside className="side" aria-label="Issue settings">
          {editable ? (
            <>
              <label htmlFor={`${id}-t`}>Type</label>
              <select id={`${id}-t`} value={issue.type ?? ''} onChange={(e) => set({ type: e.target.value as IssueType })}>
                {!issue.type && <option value="">—</option>}
                {TYPES.map((x) => <option key={x} value={x}>{typeWord(x)}</option>)}
              </select>
              <label htmlFor={`${id}-p`}>Priority</label>
              <select id={`${id}-p`} value={issue.priority ?? ''} onChange={(e) => set({ priority: e.target.value as Priority })}>
                {!issue.priority && <option value="">—</option>}
                {PRIORITIES.map((x) => <option key={x} value={x}>{priorityWord(x)}</option>)}
              </select>
              <label htmlFor={`${id}-l`}>Area of the app</label>
              <select id={`${id}-l`} value={issue.labelId ?? ''} onChange={(e) => set({ labelId: e.target.value })}>
                {!issue.labelId && <option value="">—</option>}
                {t.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <label htmlFor={`${id}-o`}>Owner</label>
              <select id={`${id}-o`} value={issue.ownerId ?? ''} onChange={(e) => set({ ownerId: e.target.value || null })}>
                <option value="" disabled={!!issue.ownerId && !canClearOwner(issue)}>No owner</option>
                {owners(t.people).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {issue.priority === 'urgent' && !issue.ownerId && <p className="problem">Urgent issues need an owner.</p>}
              <div className="side-actions">
                {issue.state === 'new' && (
                  <>
                    <button type="button" className="primary" disabled={missing.length > 0} onClick={() => move('open')}>Accept and assign</button>
                    {missing.length > 0 && <p className="quiet">To accept, set: {missing.join(', ')}.</p>}
                  </>
                )}
                {issue.state === 'open' && <button type="button" onClick={() => move('in_progress')}>Start progress</button>}
                {issue.state === 'in_progress' && <button type="button" onClick={() => move('open')}>Pause (back to open)</button>}
                {issue.state === 'waiting' && <button type="button" onClick={() => move('open')}>Resume (open)</button>}
                {(issue.state === 'open' || issue.state === 'in_progress') && <button type="button" onClick={() => move('new')}>Back to triage</button>}
                {issue.state !== 'waiting' && <button type="button" onClick={() => setConfirm('wait')}>Set to waiting…</button>}
                <button type="button" onClick={() => setConfirm('duplicate')}>Close as duplicate…</button>
                <button type="button" onClick={() => setConfirm('close')}>Close issue…</button>
              </div>
            </>
          ) : (
            <dl className="readonly">
              <dt>Type</dt><dd>{typeWord(issue.type)}</dd>
              <dt>Priority</dt><dd>{priorityWord(issue.priority)}</dd>
              <dt>Area of the app</dt><dd>{t.names.label(issue.labelId)}</dd>
              <dt>Owner</dt><dd>{issue.ownerId ? t.names.person(issue.ownerId) : 'No owner'}</dd>
            </dl>
          )}
          {issue.state === 'closed' && (
            <div className="side-actions">
              <button type="button" className="primary" onClick={() => setConfirm('reopen')}>Reopen…</button>
            </div>
          )}
        </aside>
      </div>
      {confirm && (
        <ConfirmDialog
          kind={confirm}
          issue={issue}
          t={t}
          onDismiss={() => setConfirm(null)}
          onDone={() => {
            setConfirm(null);
            if (wasNew && confirm !== 'reopen') onLeftPile();
          }}
        />
      )}
    </Modal>
  );
}

function ReportDialog({ t, onDismiss, onFiled }: { t: Tracker; onDismiss: () => void; onFiled: (n: number) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const similar = similarIssues(t.issues, title, { limit: 5 });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const made = await t.act(() => api.file({ title: title.trim(), body: body.trim(), studio: studio.trim() || null }), (i) => `Filed #${i.number}`);
    if (made) onFiled(made.number);
  }
  return (
    <Modal title="Report an issue" onDismiss={onDismiss} dismissLabel="Cancel">
      <form className="stack" onSubmit={submit}>
        <label htmlFor="r-title">Title</label>
        <input id="r-title" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
        {similar.length > 0 && (
          <div className="similar" aria-live="polite">
            <p>Is it one of these?</p>
            <ul>{similar.map((s) => <li key={s.number}>#{s.number} {s.title} ({statusText(s)})</li>)}</ul>
          </div>
        )}
        <label htmlFor="r-body">Details</label>
        <textarea id="r-body" rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
        <label htmlFor="r-studio">Studio (leave empty if the team found it)</label>
        <input id="r-studio" value={studio} onChange={(e) => setStudio(e.target.value)} />
        <div className="buttons"><button type="submit" className="primary" disabled={!title.trim()}>Report issue</button></div>
      </form>
    </Modal>
  );
}

export default function App() {
  const t = useTracker();
  const [view, setView] = useState<View | null>(null);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const [reporting, setReporting] = useState(false);
  const [search, setSearch] = useState('');

  if (!t.loaded || !t.user) return <p className="loading">Loading issues…</p>;
  const user = t.user;
  const team = isTeam(user);
  const views: [View, string][] = team
    ? [['triage', 'Triage'], ['mine', 'Assigned to me'], ['all', 'All issues'], ['monday', 'Monday review']]
    : [['all', 'All issues']];
  const current: View = view && views.some(([v]) => v === view) ? view : team ? 'triage' : 'all';
  const pile = triagePile(t.issues);
  const issue = openNo !== null ? t.issues.find((i) => i.number === openNo) : undefined;
  const open = (n: number) => { t.clearMessages(); setOpenNo(n); };
  const review = mondayReview(t.issues, t.todayIso);
  const results = t.issues.filter((i) => matchesSearch(i, search)).sort((a, b) => b.number - a.number);

  return (
    <div className="shell">
      <header className="bar">
        <h1>Larkspur · Issues</h1>
        <span className="me">{user.name} · {user.role === 'support' ? 'support access' : user.role}</span>
        <button type="button" className="primary" onClick={() => setReporting(true)}>Report an issue</button>
      </header>
      <nav className="segments" aria-label="Views">
        {views.map(([v, label]) => (
          <button key={v} type="button" aria-pressed={current === v} onClick={() => setView(v)}>
            {label}{v === 'triage' ? ` (${pile.length})` : ''}
          </button>
        ))}
      </nav>
      {!issue && t.error && <p className="problem" role="alert">{t.error}</p>}
      <p className="notice" role="status">{t.notice ?? ''}</p>

      <main>
        {current === 'triage' && (
          <>
            <h2>Triage</h2>
            <p className="quiet">New issues, oldest first: give each a type, priority, area and owner, or set it to waiting.</p>
            <IssueCards issues={pile} t={t} onOpen={open} empty="The triage pile is empty." />
          </>
        )}
        {current === 'mine' && (
          <>
            <h2>Assigned to me</h2>
            <IssueCards issues={assignedTo(t.issues, user.id)} t={t} onOpen={open} empty="Nothing is assigned to you." />
          </>
        )}
        {current === 'all' && (
          <>
            <h2>All issues</h2>
            <div className="searchbox">
              <label htmlFor="search">Find an issue</label>
              <input id="search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Title words or issue number" />
            </div>
            <IssueCards issues={results} t={t} onOpen={open} empty="No issue matches that." />
          </>
        )}
        {current === 'monday' && (
          <>
            <h2>Monday review</h2>
            <h3>1. Urgent, no owner</h3>
            <IssueCards issues={review.urgentUnowned} t={t} onOpen={open} empty="None: every urgent issue has an owner." />
            <h3>2. Open, by priority</h3>
            <IssueCards issues={review.open} t={t} onOpen={open} empty="Nothing open." />
            <h3>3. Gone quiet</h3>
            <IssueCards issues={review.quiet} t={t} onOpen={open} empty="Nothing has gone quiet." note={(i) => `Quiet for ${daysText(quietDays(i, t.todayIso) ?? 0)}`} />
            <h3>4. Waiting</h3>
            <IssueCards issues={review.waiting} t={t} onOpen={open} empty="Nothing is waiting." note={(i) => `Waiting: ${i.waitingReason ?? 'no reason recorded'}`} />
          </>
        )}
      </main>

      {issue && (
        <IssueDialog
          key={issue.number}
          issue={issue}
          t={t}
          onOpen={open}
          onDismiss={() => setOpenNo(null)}
          onLeftPile={() => {
            const next = pile.find((i) => i.number !== issue.number);
            setOpenNo(current === 'triage' && next ? next.number : null);
          }}
        />
      )}
      {reporting && <ReportDialog t={t} onDismiss={() => setReporting(false)} onFiled={(n) => { setReporting(false); setOpenNo(n); }} />}
    </div>
  );
}
