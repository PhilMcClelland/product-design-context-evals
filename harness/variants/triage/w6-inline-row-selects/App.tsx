import { Fragment, useId, useRef } from 'react';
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

// Triage happens in the table: each new issue's row holds its type, priority, area and owner, and a Done button.
// Wait and duplicate are in the row's menu. Other lists open an issue in a drawer on the right.

type View = 'triage' | 'mine' | 'everything' | 'monday';

function Word({ issue }: { issue: Issue }) {
  return <span className={`word w-${issue.state}`}>{statusText(issue)}</span>;
}

// ---------------------------------------------------------------------------
// Triage table
// ---------------------------------------------------------------------------

type RowForm = { n: number; kind: 'wait' | 'duplicate' } | null;

function RowMenu({ issue, onPick, onDetails }: { issue: Issue; onPick: (kind: 'wait' | 'duplicate') => void; onDetails: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const pick = (f: () => void) => {
    setOpen(false);
    f();
  };
  return (
    <div className="menu-wrap" onKeyDown={(e) => { if (e.key === 'Escape' && open) { setOpen(false); btn.current?.focus(); } }}>
      <button ref={btn} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={id} aria-label={`More actions for #${issue.number}`} onClick={() => setOpen(!open)}>
        More ▾
      </button>
      {open && (
        <ul className="menu" role="menu" id={id} aria-label={`Actions for #${issue.number}`}>
          <li role="none"><button type="button" role="menuitem" onClick={() => pick(() => onPick('wait'))}>Wait…</button></li>
          <li role="none"><button type="button" role="menuitem" onClick={() => pick(() => onPick('duplicate'))}>Duplicate of…</button></li>
          <li role="none"><button type="button" role="menuitem" onClick={() => pick(onDetails)}>Open details</button></li>
        </ul>
      )}
    </div>
  );
}

function InlineForm({ form, issue, t, onDone }: { form: NonNullable<RowForm>; issue: Issue; t: Tracker; onDone: () => void }) {
  const id = useId();
  const [value, setValue] = useState('');
  const n = issue.number;
  const num = Number(value.replace('#', '').trim());
  const original = form.kind === 'duplicate' && value.trim() && num !== n ? t.issues.find((i) => i.number === num) : undefined;
  const waitProblem = form.kind === 'wait' ? moveProblem(issue, 'waiting') : null;
  const ready = form.kind === 'wait' ? value.trim() !== '' && !waitProblem : !!original;
  const suggestions = form.kind === 'duplicate' ? similarIssues(t.issues, issue.title, { exclude: n, labelId: issue.labelId, limit: 4 }) : [];
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const ok =
      form.kind === 'wait'
        ? await t.act(() => api.move(n, 'waiting', value.trim()), `#${n} is waiting: ${value.trim()}`)
        : await t.act(() => api.close(n, { outcome: 'duplicate', duplicateOf: num }), `#${n} closed as a duplicate of #${num}`);
    if (ok) onDone();
  }
  return (
    <form className="inline-form" onSubmit={submit} aria-label={form.kind === 'wait' ? `Wait #${n}` : `Mark #${n} as a duplicate`}>
      {form.kind === 'wait' ? (
        <>
          <label htmlFor={`${id}-v`}>Reason #{n} waits</label>
          <input id={`${id}-v`} value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. needs the payments rewrite" required autoFocus />
          {waitProblem && <span className="bad">{waitProblem}</span>}
          <button type="submit" className="go" disabled={!ready}>Wait</button>
        </>
      ) : (
        <>
          <label htmlFor={`${id}-v`}>#{n} duplicates issue number</label>
          <input id={`${id}-v`} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} required autoFocus />
          <span className={original ? 'match' : 'bad'}>
            {original ? `#${original.number} ${original.title} (${statusText(original)})` : value.trim() ? (num === n ? "Can't duplicate itself" : `No issue #${value.replace('#', '')}`) : ''}
          </span>
          <button type="submit" className="go" disabled={!ready}>Close as duplicate</button>
          {suggestions.length > 0 && (
            <span className="sugg">
              Likely: {suggestions.map((s) => (
                <button key={s.number} type="button" className="chiplink" onClick={() => setValue(String(s.number))} title={s.title}>#{s.number} {s.title}</button>
              ))}
            </span>
          )}
        </>
      )}
      <button type="button" onClick={onDone}>Cancel</button>
    </form>
  );
}

function TriageTable({ t, onDetails }: { t: Tracker; onDetails: (n: number) => void }) {
  const [form, setForm] = useState<RowForm>(null);
  const pile = triagePile(t.issues);
  if (pile.length === 0) return <p className="none">Nothing new. The pile is empty.</p>;
  const save = (n: number, changes: Parameters<typeof api.update>[1]) => t.act(() => api.update(n, changes), `Saved #${n}`);
  return (
    <table className="grid triage">
      <caption>New issues, oldest first ({pile.length})</caption>
      <thead>
        <tr>
          <th scope="col">Issue</th>
          <th scope="col">Age</th>
          <th scope="col">Type</th>
          <th scope="col">Priority</th>
          <th scope="col">Area</th>
          <th scope="col">Owner</th>
          <th scope="col"><span className="vh">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {pile.map((i) => {
          const missing = stillToDecide(i);
          const done = moveProblem(i, 'open');
          return (
            <Fragment key={i.number}>
              <tr>
                <th scope="row">
                  <span className="num">#{i.number}</span> {i.title}
                  <div className="sub">{i.studio ?? 'Team'} · <Word issue={i} /></div>
                </th>
                <td className="age">{daysText(daysSince(i.createdAt, t.todayIso))}</td>
                <td>
                  <select aria-label={`Type for #${i.number}`} value={i.type ?? ''} onChange={(e) => save(i.number, { type: e.target.value as IssueType })}>
                    {!i.type && <option value="">Type…</option>}
                    {TYPES.map((x) => <option key={x} value={x}>{typeWord(x)}</option>)}
                  </select>
                </td>
                <td>
                  <select aria-label={`Priority for #${i.number}`} value={i.priority ?? ''} onChange={(e) => save(i.number, { priority: e.target.value as Priority })}>
                    {!i.priority && <option value="">Priority…</option>}
                    {PRIORITIES.map((x) => <option key={x} value={x}>{priorityWord(x)}</option>)}
                  </select>
                </td>
                <td>
                  <select aria-label={`Area for #${i.number}`} value={i.labelId ?? ''} onChange={(e) => save(i.number, { labelId: e.target.value })}>
                    {!i.labelId && <option value="">Area…</option>}
                    {t.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </td>
                <td>
                  <select aria-label={`Owner for #${i.number}`} value={i.ownerId ?? ''} onChange={(e) => save(i.number, { ownerId: e.target.value || null })} className={i.priority === 'urgent' && !i.ownerId ? 'needs' : undefined}>
                    <option value="">Owner…</option>
                    {owners(t.people).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </td>
                <td className="acts">
                  <button type="button" className="go" disabled={!!done} aria-label={`Done triaging #${i.number}`} title={done ?? undefined}
                    onClick={() => t.act(() => api.move(i.number, 'open'), `#${i.number} triaged and assigned to ${t.names.person(i.ownerId)}`)}>
                    Done
                  </button>
                  <RowMenu issue={i} onPick={(kind) => setForm({ n: i.number, kind })} onDetails={() => onDetails(i.number)} />
                </td>
              </tr>
              {(missing.length > 0 && missing.length < 4) || (i.priority === 'urgent' && !i.ownerId) ? (
                <tr className="row-note">
                  <td colSpan={7}>{i.priority === 'urgent' && !i.ownerId ? 'Urgent: choose an owner before Done.' : `Still to decide: ${missing.join(', ')}.`}</td>
                </tr>
              ) : null}
              {form && form.n === i.number && (
                <tr className="row-form">
                  <td colSpan={7}><InlineForm form={form} issue={i} t={t} onDone={() => setForm(null)} /></td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------
// Lists and the drawer
// ---------------------------------------------------------------------------

function List({ issues, t, onOpen, extra }: { issues: Issue[]; t: Tracker; onOpen: (n: number) => void; extra?: [string, (i: Issue) => string] }) {
  if (issues.length === 0) return <p className="none">None.</p>;
  return (
    <table className="grid">
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Title</th>
          <th scope="col">Status</th>
          <th scope="col">Priority</th>
          <th scope="col">Owner</th>
          <th scope="col">Area</th>
          <th scope="col">Age</th>
          {extra && <th scope="col">{extra[0]}</th>}
        </tr>
      </thead>
      <tbody>
        {issues.map((i) => (
          <tr key={i.number}>
            <td className="num">#{i.number}</td>
            <td><button type="button" className="rowlink" onClick={() => onOpen(i.number)}>{i.title}</button></td>
            <td><Word issue={i} /></td>
            <td>{priorityWord(i.priority)}</td>
            <td>{i.ownerId ? t.names.person(i.ownerId) : <span className="flag">Unowned</span>}</td>
            <td>{t.names.label(i.labelId)}</td>
            <td className="age">{daysText(daysSince(i.createdAt, t.todayIso))}</td>
            {extra && <td>{extra[1](i)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Drawer({ issue, t, onOpen, onShut }: { issue: Issue; t: Tracker; onOpen: (n: number) => void; onShut: () => void }) {
  const id = useId();
  const entries = useTimeline(issue.number, t.version);
  const [step, setStep] = useState<'wait' | 'close' | 'reopen' | null>(null);
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<'done' | 'wont_do' | 'duplicate'>('done');
  const [dupOf, setDupOf] = useState('');
  const [note, setNote] = useState('');
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headRef.current?.focus(), [issue.number]);
  const team = isTeam(t.user);
  const editable = team && issue.state !== 'closed';
  const n = issue.number;
  const original = issue.duplicateOf ? t.issues.find((i) => i.number === issue.duplicateOf) : undefined;
  const dups = t.issues.filter((i) => i.outcome === 'duplicate' && i.duplicateOf === n);
  const dupNo = Number(dupOf.replace('#', '').trim());
  const dupTarget = dupOf.trim() && dupNo !== n ? t.issues.find((i) => i.number === dupNo) : undefined;
  const save = (changes: Parameters<typeof api.update>[1]) => t.act(() => api.update(n, changes), 'Saved');
  const move = (to: MoveTo) => {
    const problem = moveProblem(issue, to);
    return problem ? t.act(() => Promise.reject(new Error(problem))) : t.act(() => api.move(n, to), `Now ${stateWord(to)}`);
  };
  const reset = () => { setStep(null); setReason(''); setDupOf(''); setOutcome('done'); };

  async function confirm(e: FormEvent) {
    e.preventDefault();
    const r = reason.trim();
    let ok: unknown = null;
    if (step === 'wait') { if (!r) return; ok = await t.act(() => api.move(n, 'waiting', r), `#${n} is waiting`); }
    if (step === 'reopen') { if (!r) return; ok = await t.act(() => api.reopen(n, r), `#${n} reopened`); }
    if (step === 'close') {
      if (outcome === 'wont_do' && !r) return;
      if (outcome === 'duplicate' && !dupTarget) return;
      const c = outcome === 'done' ? { outcome: 'done' as const } : outcome === 'wont_do' ? { outcome: 'wont_do' as const, reason: r } : { outcome: 'duplicate' as const, duplicateOf: dupNo };
      ok = await t.act(() => api.close(n, c), `#${n} closed`);
    }
    if (ok) reset();
  }
  async function comment(e: FormEvent) {
    e.preventDefault();
    if (note.trim() && (await t.act(() => api.comment(n, note.trim()), 'Comment added'))) setNote('');
  }
  const confirmReady =
    step === 'close' ? outcome === 'done' || (outcome === 'wont_do' && !!reason.trim()) || (outcome === 'duplicate' && !!dupTarget) : !!reason.trim() && !(step === 'wait' && moveProblem(issue, 'waiting'));

  return (
    <section className="drawer" aria-labelledby={`${id}-h`}>
      <header>
        <h2 id={`${id}-h`} ref={headRef} tabIndex={-1}>#{n} {issue.title}</h2>
        <button type="button" onClick={onShut}>Hide</button>
      </header>
      <p><Word issue={issue} />{' '}
        {issue.state === 'waiting' && <span>Waiting because {issue.waitingReason ?? '(no reason recorded)'}</span>}
        {issue.outcome === 'wont_do' && <span>Reason: {issue.outcomeReason ?? '(none recorded)'}</span>}
      </p>
      <p className="bodytext">{issue.body}</p>
      <p className="sub">{issue.studio ?? 'Team'} · filed by {t.names.person(issue.filedBy)} {fmtDate(issue.createdAt)}{issue.closedAt ? ` · closed ${fmtDate(issue.closedAt)} by ${t.names.person(issue.closedBy)}` : ''}</p>
      {original && <p>Duplicate of <button type="button" className="rowlink" onClick={() => onOpen(original.number)}>#{original.number} {original.title}</button> ({statusText(original)})</p>}
      {dups.length > 0 && (
        <div>
          <h3>Duplicates</h3>
          <ul>{dups.map((d) => <li key={d.number}><button type="button" className="rowlink" onClick={() => onOpen(d.number)}>#{d.number}</button> from {d.studio ?? 'the team'}: {d.title}</li>)}</ul>
        </div>
      )}

      {editable ? (
        <div className="fields">
          <label>Type<select value={issue.type ?? ''} onChange={(e) => save({ type: e.target.value as IssueType })}>{!issue.type && <option value="">—</option>}{TYPES.map((x) => <option key={x} value={x}>{typeWord(x)}</option>)}</select></label>
          <label>Priority<select value={issue.priority ?? ''} onChange={(e) => save({ priority: e.target.value as Priority })}>{!issue.priority && <option value="">—</option>}{PRIORITIES.map((x) => <option key={x} value={x}>{priorityWord(x)}</option>)}</select></label>
          <label>Area<select value={issue.labelId ?? ''} onChange={(e) => save({ labelId: e.target.value })}>{!issue.labelId && <option value="">—</option>}{t.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
          <label>Owner<select value={issue.ownerId ?? ''} onChange={(e) => save({ ownerId: e.target.value || null })}><option value="" disabled={!!issue.ownerId && !canClearOwner(issue)}>Unowned</option>{owners(t.people).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        </div>
      ) : (
        <p className="sub">Type {typeWord(issue.type)} · Priority {priorityWord(issue.priority)} · Area {t.names.label(issue.labelId)} · Owner {issue.ownerId ? t.names.person(issue.ownerId) : 'unowned'}</p>
      )}

      <div className="drawer-acts">
        {editable && issue.state === 'new' && <button type="button" className="go" disabled={!!moveProblem(issue, 'open')} onClick={() => move('open')}>Done triaging</button>}
        {editable && issue.state === 'open' && <button type="button" onClick={() => move('in_progress')}>In progress</button>}
        {editable && issue.state === 'in_progress' && <button type="button" onClick={() => move('open')}>Not started</button>}
        {editable && issue.state === 'waiting' && <button type="button" onClick={() => move('open')}>Stop waiting</button>}
        {editable && (issue.state === 'open' || issue.state === 'in_progress') && <button type="button" onClick={() => move('new')}>Back to triage</button>}
        {editable && issue.state !== 'waiting' && <button type="button" onClick={() => setStep('wait')}>Wait…</button>}
        {editable && <button type="button" onClick={() => setStep('close')}>Close…</button>}
        {issue.state === 'closed' && <button type="button" className="go" onClick={() => setStep('reopen')}>Reopen…</button>}
      </div>

      {step && (
        <form className="confirm" onSubmit={confirm} aria-label={step === 'wait' ? 'Wait' : step === 'close' ? 'Close' : 'Reopen'}>
          {step === 'close' && (
            <fieldset>
              <legend>Close as</legend>
              <label className="r"><input type="radio" name={`${id}-oc`} checked={outcome === 'done'} onChange={() => setOutcome('done')} /> Completed (done)</label>
              <label className="r"><input type="radio" name={`${id}-oc`} checked={outcome === 'wont_do'} onChange={() => setOutcome('wont_do')} /> Won't do</label>
              <label className="r"><input type="radio" name={`${id}-oc`} checked={outcome === 'duplicate'} onChange={() => setOutcome('duplicate')} /> Duplicate</label>
            </fieldset>
          )}
          {step === 'close' && outcome === 'duplicate' && (
            <label>Original issue number<input inputMode="numeric" value={dupOf} onChange={(e) => setDupOf(e.target.value)} /></label>
          )}
          {step === 'close' && outcome === 'duplicate' && dupTarget && <p className="match">#{dupTarget.number} {dupTarget.title}</p>}
          {(step !== 'close' || outcome === 'wont_do') && (
            <label>
              {step === 'wait' ? 'Why wait?' : step === 'reopen' ? 'Why reopen? (e.g. the studio says it is back)' : "Why won't we do it?"}
              <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required />
            </label>
          )}
          {step === 'wait' && moveProblem(issue, 'waiting') && <p className="bad">{moveProblem(issue, 'waiting')}</p>}
          {step === 'reopen' && <p className="sub">Goes back to {issue.ownerId ? t.names.person(issue.ownerId) : 'no owner'} to decide.</p>}
          <div className="drawer-acts">
            <button type="submit" className="go" disabled={!confirmReady}>{step === 'wait' ? 'Confirm wait' : step === 'reopen' ? 'Confirm reopen' : 'Confirm close'}</button>
            <button type="button" onClick={reset}>Cancel</button>
          </div>
        </form>
      )}

      <h3>Activity</h3>
      {entries ? (
        <ol className="activity">
          {entries.map((e) => (
            <li key={e.id}>
              {e.kind === 'comment' ? <><b>{t.names.person(e.by)}</b>: {e.body}</> : <>{changeText(e.ev, t.names)}{e.ev.reason ? ` (reason: ${e.ev.reason})` : ''}</>}
              <span className="sub"> · {fmtWhen(e.at)}</span>
            </li>
          ))}
        </ol>
      ) : <p className="sub">Loading…</p>}
      <form className="confirm" onSubmit={comment}>
        <label>New comment<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="drawer-acts"><button type="submit" disabled={!note.trim()}>Comment</button></div>
      </form>
    </section>
  );
}

function NewIssue({ t, onFiled }: { t: Tracker; onFiled: (n: number) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const similar = similarIssues(t.issues, title, { limit: 5 });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const made = await t.act(() => api.file({ title: title.trim(), body: body.trim(), studio: studio.trim() || null }), (i) => `Filed as #${i.number}`);
    if (made) { setTitle(''); setBody(''); setStudio(''); onFiled(made.number); }
  }
  return (
    <form className="newissue" onSubmit={submit} aria-label="New issue">
      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
      <label>Studio<input value={studio} onChange={(e) => setStudio(e.target.value)} placeholder="If a studio reported it" /></label>
      <label className="wide">Description<textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} /></label>
      {similar.length > 0 && (
        <div className="wide similar" aria-live="polite">Similar: {similar.map((s) => `#${s.number} ${s.title} (${statusText(s)})`).join(' · ')}</div>
      )}
      <button type="submit" className="go" disabled={!title.trim()}>File it</button>
    </form>
  );
}

export default function App() {
  const t = useTracker();
  const [view, setView] = useState<View | null>(null);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [filing, setFiling] = useState(false);

  if (!t.loaded || !t.user) return <p className="none">Loading…</p>;
  const user = t.user;
  const team = isTeam(user);
  const views: [View, string][] = team ? [['triage', 'Triage'], ['mine', 'Assigned to me'], ['everything', 'Everything'], ['monday', 'Monday']] : [['everything', 'Everything']];
  const current: View = view && views.some(([v]) => v === view) ? view : team ? 'triage' : 'everything';
  const issue = openNo !== null ? t.issues.find((i) => i.number === openNo) : undefined;
  const open = (n: number) => { t.clearMessages(); setOpenNo(n); };
  const review = mondayReview(t.issues, t.todayIso);
  const found = t.issues.filter((i) => matchesSearch(i, q)).sort((a, b) => b.number - a.number);

  return (
    <div className={issue ? 'frame with-drawer' : 'frame'}>
      <div className="main">
        <header className="head">
          <h1>Issues</h1>
          <nav aria-label="Lists">
            {views.map(([v, label]) => (
              <button key={v} type="button" className="pill" aria-current={current === v ? 'page' : undefined} onClick={() => setView(v)}>{label}</button>
            ))}
          </nav>
          <span className="whoami">{user.name} ({user.role === 'support' ? 'support access' : user.role})</span>
          <button type="button" aria-expanded={filing} onClick={() => setFiling(!filing)}>{filing ? 'Hide new issue' : 'New issue'}</button>
        </header>
        {filing && <NewIssue t={t} onFiled={(n) => { setFiling(false); open(n); }} />}
        {t.error && <p className="bad" role="alert">{t.error}</p>}
        <p className="ok" role="status">{t.notice ?? ''}</p>

        {current === 'triage' && (
          <>
            <h2>Triage</h2>
            <TriageTable t={t} onDetails={open} />
          </>
        )}
        {current === 'mine' && (
          <>
            <h2>Assigned to me</h2>
            <List issues={assignedTo(t.issues, user.id)} t={t} onOpen={open} />
          </>
        )}
        {current === 'everything' && (
          <>
            <h2>Everything</h2>
            <label className="find">Search title or number<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            <List issues={found} t={t} onOpen={open} />
          </>
        )}
        {current === 'monday' && (
          <>
            <h2>Monday</h2>
            <h3>Urgent, nobody on it</h3>
            <List issues={review.urgentUnowned} t={t} onOpen={open} />
            <h3>Open by priority</h3>
            <List issues={review.open} t={t} onOpen={open} />
            <h3>Gone quiet (no activity 14+ days)</h3>
            <List issues={review.quiet} t={t} onOpen={open} extra={['Quiet', (i) => daysText(quietDays(i, t.todayIso) ?? 0)]} />
            <h3>Waiting</h3>
            <List issues={review.waiting} t={t} onOpen={open} extra={['Why', (i) => i.waitingReason ?? '—']} />
          </>
        )}
      </div>
      {issue && <Drawer key={issue.number} issue={issue} t={t} onOpen={open} onShut={() => setOpenNo(null)} />}
    </div>
  );
}
