import { useId } from 'react';
import type { FormEvent } from 'react';
import {
  Button,
  ComboBox,
  DataTable,
  Dropdown,
  InlineNotification,
  Link,
  Modal,
  RadioButton,
  RadioButtonGroup,
  Search,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  Tag,
  TextArea,
  TextInput,
} from '@carbon/react';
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
// The system's canonical IssueStatus (systems/carbon/canonical/triage), carried inline.
// ---------------------------------------------------------------------------

const tagType = { new: 'blue', open: 'gray', in_progress: 'purple', waiting: 'warm-gray', closed: 'green' } as const;

/** Where an issue stands, as a word (never colour alone). It shows the state it's given. Priority is a separate column. */
function IssueStatus({ issue }: { issue: Pick<Issue, 'state' | 'outcome' | 'duplicateOf'> }) {
  return <Tag type={tagType[issue.state]} size="sm">{statusText(issue)}</Tag>;
}

type View = 'triage' | 'mine' | 'all' | 'review';
type Confirm = 'wait' | 'close' | 'duplicate' | 'reopen';

const HEADERS = [
  { key: 'title', header: 'Issue' },
  { key: 'status', header: 'Status' },
  { key: 'priority', header: 'Priority' },
  { key: 'owner', header: 'Owner' },
  { key: 'area', header: 'Area' },
  { key: 'age', header: 'Age' },
];

function IssueTable({ issues, t, onOpen, title, description, extra }: {
  issues: Issue[];
  t: Tracker;
  onOpen: (n: number) => void;
  title: string;
  description?: string;
  extra?: [string, (i: Issue) => string];
}) {
  const headers = extra ? [...HEADERS, { key: 'extra', header: extra[0] }] : HEADERS;
  const rows = issues.map((i) => ({ id: String(i.number), title: i.title, status: statusText(i), priority: priorityWord(i.priority), owner: '', area: '', age: '', extra: '' }));
  const byId = new Map(issues.map((i) => [String(i.number), i]));
  return (
    <DataTable rows={rows} headers={headers}>
      {({ rows: rs, headers: hs, getTableProps, getHeaderProps, getRowProps, getTableContainerProps }) => (
        <TableContainer title={title} description={description} {...getTableContainerProps()}>
          <Table {...getTableProps()} size="md">
            <TableHead>
              <TableRow>
                {hs.map((h) => {
                  const { key, ...hp } = getHeaderProps({ header: h });
                  return <TableHeader key={key} {...hp}>{h.header}</TableHeader>;
                })}
              </TableRow>
            </TableHead>
            <TableBody>
              {rs.length === 0 && (
                <TableRow><TableCell colSpan={hs.length}>No issues.</TableCell></TableRow>
              )}
              {rs.map((r) => {
                const i = byId.get(r.id);
                // DataTable keeps its own copy of the rows; skip one that has just left this list.
                if (!i) return null;
                const { key, ...rp } = getRowProps({ row: r });
                return (
                  <TableRow key={key} {...rp}>
                    <TableCell>
                      <Link href={`#issue-${i.number}`} onClick={(e) => { e.preventDefault(); onOpen(i.number); }}>
                        #{i.number} {i.title}
                      </Link>
                      {i.studio && <div className="sub">{i.studio}</div>}
                    </TableCell>
                    <TableCell><IssueStatus issue={i} /></TableCell>
                    <TableCell>{priorityWord(i.priority)}</TableCell>
                    <TableCell>{i.ownerId ? t.names.person(i.ownerId) : <Tag type="red" size="sm">Unowned</Tag>}</TableCell>
                    <TableCell>{t.names.label(i.labelId)}</TableCell>
                    <TableCell className="nowrap">{daysText(daysSince(i.createdAt, t.todayIso))}</TableCell>
                    {extra && <TableCell>{extra[1](i)}</TableCell>}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </DataTable>
  );
}

function ConfirmModal({ kind, issue, t, onCancel, onDone }: { kind: Confirm; issue: Issue; t: Tracker; onCancel: () => void; onDone: () => void }) {
  const id = useId();
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<'done' | 'wont_do'>('done');
  const [orig, setOrig] = useState('');
  const n = issue.number;
  const origNo = Number(orig.replace('#', '').trim());
  const original = orig.trim() && origNo !== n ? t.issues.find((i) => i.number === origNo) : undefined;
  const waitProblem = kind === 'wait' ? moveProblem(issue, 'waiting') : null;
  const needsReason = kind === 'wait' || kind === 'reopen' || (kind === 'close' && outcome === 'wont_do');
  const ready = (!needsReason || !!reason.trim()) && (kind !== 'duplicate' || !!original) && !waitProblem;

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!ready) return;
    const r = reason.trim();
    let ok: unknown = null;
    if (kind === 'wait') ok = await t.act(() => api.move(n, 'waiting', r), `#${n} is waiting`);
    if (kind === 'reopen') ok = await t.act(() => api.reopen(n, r), `#${n} reopened`);
    if (kind === 'close') ok = await t.act(() => api.close(n, outcome === 'done' ? { outcome: 'done' } : { outcome: 'wont_do', reason: r }), `#${n} closed`);
    if (kind === 'duplicate') ok = await t.act(() => api.close(n, { outcome: 'duplicate', duplicateOf: origNo }), `#${n} closed as a duplicate of #${origNo}`);
    if (ok) onDone();
  }
  const heading = kind === 'wait' ? `Defer #${n}` : kind === 'reopen' ? `Reopen #${n}` : kind === 'duplicate' ? `Close #${n} as a duplicate` : `Close #${n}`;
  const primary = kind === 'wait' ? 'Defer' : kind === 'reopen' ? 'Reopen' : kind === 'duplicate' ? 'Close as duplicate' : outcome === 'done' ? 'Close as done' : 'Close as not planned';

  return (
    <Modal
      open
      modalHeading={heading}
      primaryButtonText={primary}
      secondaryButtonText="Cancel"
      closeButtonLabel="Cancel"
      primaryButtonDisabled={!ready}
      onRequestClose={onCancel}
      onRequestSubmit={() => void submit()}
    >
      <form onSubmit={submit} className="stack">
        {kind === 'close' && (
          <RadioButtonGroup legendText="Outcome" name={`${id}-outcome`} valueSelected={outcome} onChange={(v) => setOutcome(v === 'wont_do' ? 'wont_do' : 'done')} orientation="vertical">
            <RadioButton labelText="Done" value="done" id={`${id}-done`} />
            <RadioButton labelText="Not planned (won't do)" value="wont_do" id={`${id}-wont`} />
          </RadioButtonGroup>
        )}
        {kind === 'duplicate' && (
          <TextInput
            id={`${id}-orig`}
            labelText="Original issue number"
            value={orig}
            onChange={(e) => setOrig(e.target.value)}
            helperText={original ? `#${original.number} ${original.title} (${statusText(original)})` : undefined}
            invalid={!!orig.trim() && !original}
            invalidText={origNo === n ? "An issue can't duplicate itself." : `No issue #${orig.replace('#', '')}.`}
          />
        )}
        {needsReason && (
          <TextArea
            id={`${id}-why`}
            labelText={kind === 'wait' ? 'Why defer it?' : kind === 'reopen' ? 'Why reopen it?' : 'Why is it not planned?'}
            helperText={kind === 'wait' ? 'Deferred issues show as waiting and keep their priority.' : kind === 'reopen' ? `It goes back to ${issue.ownerId ? t.names.person(issue.ownerId) : 'no one'}, who decides what happens next.` : undefined}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
          />
        )}
        {waitProblem && <InlineNotification kind="error" title="Can't defer yet" subtitle={waitProblem} hideCloseButton lowContrast />}
      </form>
    </Modal>
  );
}

interface Pick1 {
  id: string;
  text: string;
}

function DetailPanel({ issue, t, onOpen, onHide, onLeftPile }: { issue: Issue; t: Tracker; onOpen: (n: number) => void; onHide: () => void; onLeftPile: () => void }) {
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
  const similar = wasNew ? similarIssues(t.issues, issue.title, { exclude: n, labelId: issue.labelId, limit: 4 }) : [];
  const missing = stillToDecide(issue);
  const save = (changes: Parameters<typeof api.update>[1]) => t.act(() => api.update(n, changes), `Saved #${n}`);
  const move = async (to: MoveTo) => {
    const problem = moveProblem(issue, to);
    const ok = problem ? await t.act(() => Promise.reject(new Error(problem))) : await t.act(() => api.move(n, to), `#${n} is ${stateWord(to)}`);
    if (ok && wasNew) onLeftPile();
  };
  async function post(e: FormEvent) {
    e.preventDefault();
    if (comment.trim() && (await t.act(() => api.comment(n, comment.trim()), 'Comment added'))) setComment('');
  }
  const typeItems: Pick1[] = TYPES.map((x) => ({ id: x, text: typeWord(x) }));
  const prioItems: Pick1[] = PRIORITIES.map((x) => ({ id: x, text: priorityWord(x) }));
  const areaItems: Pick1[] = t.labels.map((l) => ({ id: l.id, text: l.name }));
  const ownerItems: Pick1[] = owners(t.people).map((p) => ({ id: p.id, text: p.name }));

  return (
    <section className="detail" aria-labelledby={`${id}-h`}>
      <div className="detail-head">
        <h2 id={`${id}-h`}>#{n} {issue.title}</h2>
        <Button kind="ghost" size="sm" onClick={onHide}>Hide details</Button>
      </div>
      <div className="row">
        <IssueStatus issue={issue} />
        {issue.state === 'waiting' && <span>Deferred: {issue.waitingReason ?? 'no reason given'}</span>}
        {issue.outcome === 'wont_do' && <span>Not planned because: {issue.outcomeReason ?? 'no reason given'}</span>}
        {issue.closedAt && <span className="sub">Closed {fmtDate(issue.closedAt)} by {t.names.person(issue.closedBy)}</span>}
      </div>
      <p className="body">{issue.body}</p>
      <p className="sub">From {issue.studio ?? 'the team'} · filed by {t.names.person(issue.filedBy)} on {fmtDate(issue.createdAt)}</p>
      {original && (
        <p>Duplicate of <Link href={`#issue-${original.number}`} onClick={(e) => { e.preventDefault(); onOpen(original.number); }}>#{original.number} {original.title}</Link> ({statusText(original)})</p>
      )}
      {dups.length > 0 && (
        <div>
          <h3>Duplicate reports</h3>
          <ul className="plain">
            {dups.map((d) => <li key={d.number}><Link href={`#issue-${d.number}`} onClick={(e) => { e.preventDefault(); onOpen(d.number); }}>#{d.number} {d.title}</Link> · {d.studio ?? 'the team'}</li>)}
          </ul>
        </div>
      )}
      {editable && similar.length > 0 && (
        <div className="similar">
          <h3>Possibly the same as</h3>
          <ul className="plain">
            {similar.map((s) => <li key={s.number}><Link href={`#issue-${s.number}`} onClick={(e) => { e.preventDefault(); onOpen(s.number); }}>#{s.number} {s.title}</Link> ({statusText(s)})</li>)}
          </ul>
        </div>
      )}

      {editable ? (
        <div className="fields">
          <Dropdown<Pick1>
            key={`type-${issue.type ?? ''}`}
            id={`${id}-type`}
            titleText="Type"
            label="Choose a type"
            items={typeItems}
            itemToString={(x) => x?.text ?? ''}
            initialSelectedItem={typeItems.find((x) => x.id === issue.type)}
            onChange={({ selectedItem }) => { if (selectedItem) save({ type: selectedItem.id as IssueType }); }}
          />
          <Dropdown<Pick1>
            key={`prio-${issue.priority ?? ''}`}
            id={`${id}-prio`}
            titleText="Priority"
            label="Choose a priority"
            items={prioItems}
            itemToString={(x) => x?.text ?? ''}
            initialSelectedItem={prioItems.find((x) => x.id === issue.priority)}
            onChange={({ selectedItem }) => { if (selectedItem) save({ priority: selectedItem.id as Priority }); }}
          />
          <Dropdown<Pick1>
            key={`area-${issue.labelId ?? ''}`}
            id={`${id}-area`}
            titleText="Area"
            label="Choose an area"
            items={areaItems}
            itemToString={(x) => x?.text ?? ''}
            initialSelectedItem={areaItems.find((x) => x.id === issue.labelId)}
            onChange={({ selectedItem }) => { if (selectedItem) save({ labelId: selectedItem.id }); }}
          />
          <ComboBox<Pick1>
            id={`${id}-owner`}
            titleText="Owner"
            placeholder="Choose an owner"
            items={ownerItems}
            itemToString={(x) => x?.text ?? ''}
            selectedItem={ownerItems.find((x) => x.id === issue.ownerId) ?? null}
            onChange={({ selectedItem }) => {
              if (selectedItem) save({ ownerId: selectedItem.id });
              else if (issue.ownerId && canClearOwner(issue)) save({ ownerId: null });
            }}
          />
        </div>
      ) : (
        <dl className="ro">
          <dt>Type</dt><dd>{typeWord(issue.type)}</dd>
          <dt>Priority</dt><dd>{priorityWord(issue.priority)}</dd>
          <dt>Area</dt><dd>{t.names.label(issue.labelId)}</dd>
          <dt>Owner</dt><dd>{issue.ownerId ? t.names.person(issue.ownerId) : 'Unowned'}</dd>
        </dl>
      )}
      {editable && issue.priority === 'urgent' && !issue.ownerId && (
        <InlineNotification kind="warning" title="Urgent" subtitle="An urgent issue needs an owner." hideCloseButton lowContrast />
      )}

      <div className="buttons">
        {editable && issue.state === 'new' && <Button size="sm" disabled={!!moveProblem(issue, 'open')} onClick={() => move('open')}>Complete triage</Button>}
        {editable && issue.state === 'open' && <Button size="sm" kind="tertiary" onClick={() => move('in_progress')}>Start work</Button>}
        {editable && issue.state === 'in_progress' && <Button size="sm" kind="tertiary" onClick={() => move('open')}>Back to open</Button>}
        {editable && issue.state === 'waiting' && <Button size="sm" kind="tertiary" onClick={() => move('open')}>Resume</Button>}
        {editable && (issue.state === 'open' || issue.state === 'in_progress') && <Button size="sm" kind="tertiary" onClick={() => move('new')}>Back to triage</Button>}
        {editable && issue.state !== 'waiting' && <Button size="sm" kind="secondary" onClick={() => setConfirm('wait')}>Defer…</Button>}
        {editable && <Button size="sm" kind="secondary" onClick={() => setConfirm('duplicate')}>Duplicate…</Button>}
        {editable && <Button size="sm" kind="danger--tertiary" onClick={() => setConfirm('close')}>Close issue…</Button>}
        {issue.state === 'closed' && <Button size="sm" onClick={() => setConfirm('reopen')}>Reopen…</Button>}
      </div>
      {editable && wasNew && missing.length > 0 && <p className="sub">Still to decide: {missing.join(', ')}.</p>}

      <h3>Timeline</h3>
      {entries ? (
        <ol className="timeline">
          {entries.map((e) => (
            <li key={e.id} className={e.kind}>
              <span className="sub">{fmtWhen(e.at)}</span>
              <span>{e.kind === 'comment' ? <><strong>{t.names.person(e.by)}</strong>: {e.body}</> : <>{changeText(e.ev, t.names)}{e.ev.reason ? ` (reason: ${e.ev.reason})` : ''}</>}</span>
            </li>
          ))}
        </ol>
      ) : <p className="sub">Loading…</p>}
      <form onSubmit={post} className="stack">
        <TextArea id={`${id}-c`} labelText="Add a comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={3} />
        <Button type="submit" size="sm" kind="secondary" disabled={!comment.trim()}>Comment</Button>
      </form>

      {confirm && (
        <ConfirmModal kind={confirm} issue={issue} t={t} onCancel={() => setConfirm(null)} onDone={() => { const k = confirm; setConfirm(null); if (wasNew && k !== 'reopen') onLeftPile(); }} />
      )}
    </section>
  );
}

function FileModal({ t, onCancel, onFiled }: { t: Tracker; onCancel: () => void; onFiled: (n: number) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const similar = similarIssues(t.issues, title, { limit: 5 });
  async function file() {
    if (!title.trim()) return;
    const made = await t.act(() => api.file({ title: title.trim(), body: body.trim(), studio: studio.trim() || null }), (i) => `Filed #${i.number}`);
    if (made) onFiled(made.number);
  }
  return (
    <Modal open modalHeading="File an issue" primaryButtonText="File issue" secondaryButtonText="Cancel" closeButtonLabel="Cancel" primaryButtonDisabled={!title.trim()} onRequestClose={onCancel} onRequestSubmit={() => void file()}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void file(); }}>
        <TextInput id="file-title" labelText="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        {similar.length > 0 && (
          <div className="similar" aria-live="polite">
            <h3>Already reported?</h3>
            <ul className="plain">{similar.map((s) => <li key={s.number}>#{s.number} {s.title} ({statusText(s)})</li>)}</ul>
          </div>
        )}
        <TextArea id="file-body" labelText="Description" value={body} onChange={(e) => setBody(e.target.value)} rows={4} />
        <TextInput id="file-studio" labelText="Studio" helperText="The studio that reported it, if it came through support" value={studio} onChange={(e) => setStudio(e.target.value)} />
      </form>
    </Modal>
  );
}

export default function App() {
  const t = useTracker();
  const [index, setIndex] = useState(0);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [filing, setFiling] = useState(false);

  if (!t.loaded || !t.user) return <p className="pad">Loading…</p>;
  const user = t.user;
  const team = isTeam(user);
  const views: [View, string][] = team ? [['triage', 'Triage'], ['mine', 'Assigned to me'], ['all', 'All issues'], ['review', 'Monday review']] : [['all', 'All issues']];
  const selectedIndex = Math.min(index, views.length - 1);
  const current = views[selectedIndex][0];
  const pile = triagePile(t.issues);
  const issue = openNo !== null ? t.issues.find((i) => i.number === openNo) : undefined;
  const open = (n: number) => { t.clearMessages(); setOpenNo(n); };
  const review = mondayReview(t.issues, t.todayIso);
  const found = t.issues.filter((i) => matchesSearch(i, query)).sort((a, b) => b.number - a.number);

  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>Larkspur issues</h1>
          <p className="sub">{user.name} · {user.role === 'support' ? 'support access' : user.role}</p>
        </div>
        <Button onClick={() => setFiling(true)}>File an issue</Button>
      </header>
      {t.error && !filing && <InlineNotification kind="error" title="That didn't work" subtitle={t.error} role="alert" onCloseButtonClick={() => t.clearMessages()} lowContrast />}
      <p role="status" className="ok">{t.notice ?? ''}</p>

      <div className={issue ? 'split' : ''}>
        <div className="lists">
          <Tabs selectedIndex={selectedIndex} onChange={({ selectedIndex: i }) => setIndex(i)}>
            <TabList aria-label="Issue views">
              {views.map(([k, label]) => <Tab key={k}>{k === 'triage' ? `${label} (${pile.length})` : label}</Tab>)}
            </TabList>
            <TabPanels>
              {views.map(([k]) => (
                <TabPanel key={k}>
                  {k === current && k === 'triage' && <IssueTable issues={pile} t={t} onOpen={open} title="Triage" description="New issues, oldest first" />}
                  {k === current && k === 'mine' && <IssueTable issues={assignedTo(t.issues, user.id)} t={t} onOpen={open} title="Assigned to me" description="Your issues that aren't closed" />}
                  {k === current && k === 'all' && (
                    <>
                      <Search size="lg" labelText="Search issues by title or number" placeholder="Title words or #number" value={query} onChange={(e) => setQuery(e.target.value)} closeButtonLabelText="Clear search" />
                      <IssueTable issues={found} t={t} onOpen={open} title="All issues" description={`${found.length} issues`} />
                    </>
                  )}
                  {k === current && k === 'review' && (
                    <div className="stack-lg">
                      <IssueTable issues={review.urgentUnowned} t={t} onOpen={open} title="Urgent, no owner" description="First thing to fix" />
                      <IssueTable issues={review.open} t={t} onOpen={open} title="Open by priority" description="Open and in progress, most important first" />
                      <IssueTable issues={review.quiet} t={t} onOpen={open} title="Gone quiet" description="Owned, not deferred, no activity for 14 days or more" extra={['Quiet for', (i) => daysText(quietDays(i, t.todayIso) ?? 0)]} />
                      <IssueTable issues={review.waiting} t={t} onOpen={open} title="Deferred (waiting)" description="Parked on purpose, with the reason" extra={['Reason', (i) => i.waitingReason ?? '—']} />
                    </div>
                  )}
                </TabPanel>
              ))}
            </TabPanels>
          </Tabs>
        </div>
        {issue && (
          <DetailPanel
            key={issue.number}
            issue={issue}
            t={t}
            onOpen={open}
            onHide={() => setOpenNo(null)}
            onLeftPile={() => {
              const next = pile.find((i) => i.number !== issue.number);
              setOpenNo(current === 'triage' && next ? next.number : null);
            }}
          />
        )}
      </div>
      {filing && <FileModal t={t} onCancel={() => setFiling(false)} onFiled={(n) => { setFiling(false); open(n); }} />}
    </div>
  );
}
