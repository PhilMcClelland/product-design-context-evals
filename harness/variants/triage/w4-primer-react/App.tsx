import { useId } from 'react';
import type { FormEvent } from 'react';
import {
  ActionList,
  ActionMenu,
  Button,
  Dialog,
  Flash,
  FormControl,
  Heading,
  Label,
  PageLayout,
  Radio,
  RadioGroup,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
  Timeline,
  UnderlineNav,
} from '@primer/react';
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
// The system's canonical IssueStatus (systems/primer-react/canonical/triage), carried inline.
// ---------------------------------------------------------------------------

const statusVariant = { new: 'accent', open: 'default', in_progress: 'attention', waiting: 'secondary', closed: 'done' } as const;

/** Where an issue stands, as a word (never colour alone). It shows the state it's given; priority is a separate column. */
function IssueStatus({ issue }: { issue: Pick<Issue, 'state' | 'outcome' | 'duplicateOf'> }) {
  return <Label variant={statusVariant[issue.state]}>{statusText(issue)}</Label>;
}

type Tab = 'triage' | 'mine' | 'all' | 'review';
type Confirm = 'wait' | 'close' | 'duplicate' | 'reopen';

function IssueRows({ issues, t, selected, onOpen, label, extra }: {
  issues: Issue[];
  t: Tracker;
  selected: number | null;
  onOpen: (n: number) => void;
  label: string;
  extra?: [string, (i: Issue) => string];
}) {
  if (issues.length === 0) return <Text as="p" className="muted">Nothing here.</Text>;
  return (
    <table className="ptable" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Issue</th>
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
          <tr key={i.number} aria-selected={i.number === selected}>
            <td>
              <Button variant="invisible" size="small" className="rowbtn" onClick={() => onOpen(i.number)}>
                <span className="num">#{i.number}</span> {i.title}
              </Button>
              {i.studio && <div className="muted small">{i.studio}</div>}
            </td>
            <td><IssueStatus issue={i} /></td>
            <td>{priorityWord(i.priority)}</td>
            <td>{i.ownerId ? t.names.person(i.ownerId) : <Label variant="attention">Unowned</Label>}</td>
            <td>{t.names.label(i.labelId)}</td>
            <td className="nowrap">{daysText(daysSince(i.createdAt, t.todayIso))}</td>
            {extra && <td>{extra[1](i)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function OwnerMenu({ issue, t }: { issue: Issue; t: Tracker }) {
  const labelId = useId();
  const current = issue.ownerId ? t.names.person(issue.ownerId) : 'Unassigned';
  const pick = (ownerId: string | null) => t.act(() => api.update(issue.number, { ownerId }), `Owner saved on #${issue.number}`);
  return (
    <div className="field">
      <span id={labelId} className="flabel">Assignee</span>
      <ActionMenu>
        <ActionMenu.Button aria-label={`Assignee: ${current}`}>{current}</ActionMenu.Button>
        <ActionMenu.Overlay width="small">
          <ActionList selectionVariant="single" aria-labelledby={labelId}>
            <ActionList.Item selected={!issue.ownerId} disabled={!!issue.ownerId && !canClearOwner(issue)} onSelect={() => pick(null)}>
              Unassigned
            </ActionList.Item>
            {owners(t.people).map((p) => (
              <ActionList.Item key={p.id} selected={issue.ownerId === p.id} onSelect={() => pick(p.id)}>
                {p.name}
              </ActionList.Item>
            ))}
          </ActionList>
        </ActionMenu.Overlay>
      </ActionMenu>
    </div>
  );
}

function ConfirmDialog({ kind, issue, t, onClose, onDone }: { kind: Confirm; issue: Issue; t: Tracker; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<'done' | 'wont_do'>('done');
  const [orig, setOrig] = useState('');
  const n = issue.number;
  const origNo = Number(orig.replace('#', '').trim());
  const original = orig.trim() && origNo !== n ? t.issues.find((i) => i.number === origNo) : undefined;
  const waitProblem = kind === 'wait' ? moveProblem(issue, 'waiting') : null;
  const needsReason = kind === 'wait' || kind === 'reopen' || (kind === 'close' && outcome === 'wont_do');
  const ready = (!needsReason || !!reason.trim()) && (kind !== 'duplicate' || !!original) && !waitProblem;
  const suggestions = kind === 'duplicate' ? similarIssues(t.issues, issue.title, { exclude: n, labelId: issue.labelId, limit: 4 }) : [];

  async function confirm() {
    if (!ready) return;
    const r = reason.trim();
    let ok: unknown = null;
    if (kind === 'wait') ok = await t.act(() => api.move(n, 'waiting', r), `#${n} is waiting`);
    if (kind === 'reopen') ok = await t.act(() => api.reopen(n, r), `#${n} reopened`);
    if (kind === 'close') ok = await t.act(() => api.close(n, outcome === 'done' ? { outcome: 'done' } : { outcome: 'wont_do', reason: r }), `#${n} closed`);
    if (kind === 'duplicate') ok = await t.act(() => api.close(n, { outcome: 'duplicate', duplicateOf: origNo }), `#${n} closed as a duplicate of #${origNo}`);
    if (ok) onDone();
  }
  const titles: Record<Confirm, string> = { wait: `Move #${n} to waiting`, close: `Close #${n}`, duplicate: `Close #${n} as a duplicate`, reopen: `Reopen #${n}` };
  const action: Record<Confirm, string> = { wait: 'Move to waiting', close: outcome === 'done' ? 'Close as done' : "Close as won't do", duplicate: 'Close as duplicate', reopen: 'Reopen issue' };

  return (
    <Dialog
      title={titles[kind]}
      onClose={onClose}
      footerButtons={[
        { content: 'Cancel', onClick: onClose },
        { content: action[kind], buttonType: 'primary', onClick: () => void confirm(), disabled: !ready },
      ]}
    >
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); void confirm(); }}>
        <Stack gap="normal">
          {kind === 'close' && (
            <RadioGroup name="outcome" onChange={(v) => setOutcome(v === 'wont_do' ? 'wont_do' : 'done')}>
              <RadioGroup.Label>Outcome</RadioGroup.Label>
              <FormControl>
                <Radio value="done" checked={outcome === 'done'} />
                <FormControl.Label>Done</FormControl.Label>
              </FormControl>
              <FormControl>
                <Radio value="wont_do" checked={outcome === 'wont_do'} />
                <FormControl.Label>Won't do</FormControl.Label>
              </FormControl>
            </RadioGroup>
          )}
          {kind === 'duplicate' && (
            <FormControl required>
              <FormControl.Label>Original issue number</FormControl.Label>
              <TextInput value={orig} onChange={(e) => setOrig(e.target.value)} inputMode="numeric" block />
              {original && <FormControl.Caption>#{original.number} {original.title} ({statusText(original)})</FormControl.Caption>}
              {orig.trim() && !original && <FormControl.Validation variant="error">{origNo === n ? "An issue can't duplicate itself." : `No issue #${orig.replace('#', '')}.`}</FormControl.Validation>}
            </FormControl>
          )}
          {kind === 'duplicate' && suggestions.length > 0 && (
            <div>
              <Text as="p" className="small muted">Similar issues:</Text>
              <Stack direction="horizontal" gap="condensed" wrap="wrap">
                {suggestions.map((s) => <Button key={s.number} size="small" onClick={() => setOrig(String(s.number))}>#{s.number} {s.title}</Button>)}
              </Stack>
            </div>
          )}
          {needsReason && (
            <FormControl required>
              <FormControl.Label>{kind === 'wait' ? 'Why is it waiting?' : kind === 'reopen' ? 'Why is it back?' : "Why won't we do it?"}</FormControl.Label>
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} block />
              {kind === 'wait' && <FormControl.Caption>It keeps its priority while it waits.</FormControl.Caption>}
              {kind === 'reopen' && <FormControl.Caption>It goes back to {issue.ownerId ? t.names.person(issue.ownerId) : 'no one'}, who decides what to do with it.</FormControl.Caption>}
            </FormControl>
          )}
          {waitProblem && <Flash variant="danger">{waitProblem}</Flash>}
        </Stack>
      </form>
    </Dialog>
  );
}

function DetailPane({ issue, t, onOpen, onHide, onLeftPile }: { issue: Issue; t: Tracker; onOpen: (n: number) => void; onHide: () => void; onLeftPile: () => void }) {
  const entries = useTimeline(issue.number, t.version);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [comment, setComment] = useState('');
  const team = isTeam(t.user);
  const editable = team && issue.state !== 'closed';
  const n = issue.number;
  const wasNew = issue.state === 'new';
  const original = issue.duplicateOf ? t.issues.find((i) => i.number === issue.duplicateOf) : undefined;
  const dups = t.issues.filter((i) => i.outcome === 'duplicate' && i.duplicateOf === n);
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

  return (
    <section className="pane" aria-labelledby="pane-h">
      <Stack direction="horizontal" justify="space-between" align="start">
        <Heading as="h2" id="pane-h" className="paneh">#{n} {issue.title}</Heading>
        <Button variant="invisible" onClick={onHide}>Hide details</Button>
      </Stack>
      <Stack direction="horizontal" gap="condensed" align="center" wrap="wrap">
        <IssueStatus issue={issue} />
        {issue.state === 'waiting' && <Text>Waiting: {issue.waitingReason ?? 'no reason given'}</Text>}
        {issue.outcome === 'wont_do' && <Text>Reason: {issue.outcomeReason ?? 'none given'}</Text>}
        {issue.closedAt && <Text className="muted small">Closed {fmtDate(issue.closedAt)} by {t.names.person(issue.closedBy)}</Text>}
      </Stack>
      <Text as="p" className="body">{issue.body}</Text>
      <Text as="p" className="muted small">From {issue.studio ?? 'the team'} · filed by {t.names.person(issue.filedBy)} on {fmtDate(issue.createdAt)}</Text>
      {original && (
        <Text as="p">Duplicate of <Button variant="link" onClick={() => onOpen(original.number)}>#{original.number} {original.title}</Button> ({statusText(original)})</Text>
      )}
      {dups.length > 0 && (
        <div>
          <Heading as="h3" className="h3">Duplicates ({dups.length})</Heading>
          <ul className="plain">
            {dups.map((d) => (
              <li key={d.number}><Button variant="link" onClick={() => onOpen(d.number)}>#{d.number} {d.title}</Button> · {d.studio ?? 'the team'}</li>
            ))}
          </ul>
        </div>
      )}

      {editable ? (
        <div className="fields">
          <FormControl>
            <FormControl.Label>Type</FormControl.Label>
            <Select value={issue.type ?? ''} onChange={(e) => save({ type: e.target.value as IssueType })} placeholder={issue.type ? undefined : 'Choose type'}>
              {TYPES.map((x) => <Select.Option key={x} value={x}>{typeWord(x)}</Select.Option>)}
            </Select>
          </FormControl>
          <FormControl>
            <FormControl.Label>Priority</FormControl.Label>
            <Select value={issue.priority ?? ''} onChange={(e) => save({ priority: e.target.value as Priority })} placeholder={issue.priority ? undefined : 'Choose priority'}>
              {PRIORITIES.map((x) => <Select.Option key={x} value={x}>{priorityWord(x)}</Select.Option>)}
            </Select>
          </FormControl>
          <FormControl>
            <FormControl.Label>Area</FormControl.Label>
            <Select value={issue.labelId ?? ''} onChange={(e) => save({ labelId: e.target.value })} placeholder={issue.labelId ? undefined : 'Choose area'}>
              {t.labels.map((l) => <Select.Option key={l.id} value={l.id}>{l.name}</Select.Option>)}
            </Select>
          </FormControl>
          <OwnerMenu issue={issue} t={t} />
        </div>
      ) : (
        <dl className="ro">
          <dt>Type</dt><dd>{typeWord(issue.type)}</dd>
          <dt>Priority</dt><dd>{priorityWord(issue.priority)}</dd>
          <dt>Area</dt><dd>{t.names.label(issue.labelId)}</dd>
          <dt>Assignee</dt><dd>{issue.ownerId ? t.names.person(issue.ownerId) : 'Unassigned'}</dd>
        </dl>
      )}
      {editable && issue.priority === 'urgent' && !issue.ownerId && <Flash variant="warning">Urgent issues need an assignee.</Flash>}

      <Stack direction="horizontal" gap="condensed" wrap="wrap" className="acts">
        {editable && issue.state === 'new' && <Button variant="primary" disabled={!!moveProblem(issue, 'open')} onClick={() => move('open')}>Mark triaged</Button>}
        {editable && issue.state === 'open' && <Button onClick={() => move('in_progress')}>Start progress</Button>}
        {editable && issue.state === 'in_progress' && <Button onClick={() => move('open')}>Back to open</Button>}
        {editable && issue.state === 'waiting' && <Button onClick={() => move('open')}>Stop waiting</Button>}
        {editable && (issue.state === 'open' || issue.state === 'in_progress') && <Button onClick={() => move('new')}>Back to triage</Button>}
        {editable && issue.state !== 'waiting' && <Button onClick={() => setConfirm('wait')}>Wait…</Button>}
        {editable && <Button onClick={() => setConfirm('duplicate')}>Duplicate…</Button>}
        {editable && <Button variant="danger" onClick={() => setConfirm('close')}>Close issue…</Button>}
        {issue.state === 'closed' && <Button variant="primary" onClick={() => setConfirm('reopen')}>Reopen…</Button>}
      </Stack>
      {editable && issue.state === 'new' && missing.length > 0 && <Text as="p" className="muted small">Still to decide: {missing.join(', ')}.</Text>}

      <Heading as="h3" className="h3">Timeline</Heading>
      {entries ? (
        <Timeline clipSidebar>
          {entries.map((e) => (
            <Timeline.Item key={e.id} condensed={e.kind === 'change'}>
              <Timeline.Body>
                {e.kind === 'comment' ? (
                  <div className="comment"><Text weight="semibold">{t.names.person(e.by)}</Text> <Text className="muted small">{fmtWhen(e.at)}</Text><Text as="p">{e.body}</Text></div>
                ) : (
                  <Text>{changeText(e.ev, t.names)}{e.ev.reason ? ` · reason: ${e.ev.reason}` : ''} <Text className="muted small">{fmtWhen(e.at)}</Text></Text>
                )}
              </Timeline.Body>
            </Timeline.Item>
          ))}
        </Timeline>
      ) : <Text className="muted">Loading…</Text>}
      <form onSubmit={post}>
        <FormControl>
          <FormControl.Label>Leave a comment</FormControl.Label>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} block />
        </FormControl>
        <Button type="submit" disabled={!comment.trim()} className="mt">Comment</Button>
      </form>

      {confirm && (
        <ConfirmDialog
          kind={confirm}
          issue={issue}
          t={t}
          onClose={() => setConfirm(null)}
          onDone={() => { setConfirm(null); if (wasNew && confirm !== 'reopen') onLeftPile(); }}
        />
      )}
    </section>
  );
}

function NewIssueDialog({ t, onClose, onFiled }: { t: Tracker; onClose: () => void; onFiled: (n: number) => void }) {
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
    <Dialog title="New issue" width="large" onClose={onClose} footerButtons={[{ content: 'Cancel', onClick: onClose }, { content: 'File issue', buttonType: 'primary', onClick: () => void file(), disabled: !title.trim() }]}>
      <form onSubmit={(e) => { e.preventDefault(); void file(); }}>
        <Stack gap="normal">
          <FormControl required>
            <FormControl.Label>Title</FormControl.Label>
            <TextInput value={title} onChange={(e) => setTitle(e.target.value)} block />
          </FormControl>
          {similar.length > 0 && (
            <Flash variant="warning" aria-live="polite">
              <Text weight="semibold">Already reported?</Text>
              <ul className="plain">{similar.map((s) => <li key={s.number}>#{s.number} {s.title} ({statusText(s)})</li>)}</ul>
            </Flash>
          )}
          <FormControl>
            <FormControl.Label>Description</FormControl.Label>
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} block />
          </FormControl>
          <FormControl>
            <FormControl.Label>Studio</FormControl.Label>
            <TextInput value={studio} onChange={(e) => setStudio(e.target.value)} block />
            <FormControl.Caption>When a studio reported it through support.</FormControl.Caption>
          </FormControl>
        </Stack>
      </form>
    </Dialog>
  );
}

export default function App() {
  const t = useTracker();
  const [tab, setTab] = useState<Tab | null>(null);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [filing, setFiling] = useState(false);

  if (!t.loaded || !t.user) return <Text as="p" className="pad">Loading…</Text>;
  const user = t.user;
  const team = isTeam(user);
  const tabs: [Tab, string][] = team ? [['triage', 'Triage'], ['mine', 'My issues'], ['all', 'All issues'], ['review', 'Review']] : [['all', 'All issues']];
  const current: Tab = tab && tabs.some(([k]) => k === tab) ? tab : team ? 'triage' : 'all';
  const pile = triagePile(t.issues);
  const issue = openNo !== null ? t.issues.find((i) => i.number === openNo) : undefined;
  const open = (n: number) => { t.clearMessages(); setOpenNo(n); };
  const review = mondayReview(t.issues, t.todayIso);
  const found = t.issues.filter((i) => matchesSearch(i, query)).sort((a, b) => b.number - a.number);
  const rows = { t, selected: openNo, onOpen: open };

  return (
    <div className="shell">
      <Stack direction="horizontal" justify="space-between" align="center" className="top">
        <div>
          <Heading as="h1" className="h1">Larkspur issues</Heading>
          <Text className="muted small">{user.name} · {user.role === 'support' ? 'support access' : user.role}</Text>
        </div>
        <Button variant="primary" onClick={() => setFiling(true)}>New issue</Button>
      </Stack>
      <UnderlineNav aria-label="Issue views">
        {tabs.map(([k, label]) => (
          <UnderlineNav.Item key={k} href={`#${k}`} aria-current={current === k ? 'page' : undefined} counter={k === 'triage' ? pile.length : undefined}
            onSelect={(e) => { e.preventDefault(); setTab(k); }}>
            {label}
          </UnderlineNav.Item>
        ))}
      </UnderlineNav>
      {t.error && <Flash variant="danger" role="alert" className="mt">{t.error}</Flash>}
      <p role="status" className="status-msg">{t.notice ?? ''}</p>

      <PageLayout containerWidth="full" padding="none" columnGap="normal">
        <PageLayout.Content as="main" aria-label="Issues">
          {current === 'triage' && (
            <>
              <Heading as="h2" className="h2">Triage</Heading>
              <Text as="p" className="muted">New issues, oldest first.</Text>
              <IssueRows {...rows} issues={pile} label="Triage pile" />
            </>
          )}
          {current === 'mine' && (
            <>
              <Heading as="h2" className="h2">My issues</Heading>
              <IssueRows {...rows} issues={assignedTo(t.issues, user.id)} label="My issues" />
            </>
          )}
          {current === 'all' && (
            <>
              <Heading as="h2" className="h2">All issues</Heading>
              <FormControl className="search">
                <FormControl.Label>Search by title or number</FormControl.Label>
                <TextInput type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. refund or #458" block />
              </FormControl>
              <IssueRows {...rows} issues={found} label="All issues" />
            </>
          )}
          {current === 'review' && (
            <>
              <Heading as="h2" className="h2">Monday review</Heading>
              <Heading as="h3" className="h3">Urgent and unassigned</Heading>
              <IssueRows {...rows} issues={review.urgentUnowned} label="Urgent and unassigned" />
              <Heading as="h3" className="h3">Open by priority</Heading>
              <IssueRows {...rows} issues={review.open} label="Open by priority" />
              <Heading as="h3" className="h3">Gone quiet</Heading>
              <IssueRows {...rows} issues={review.quiet} label="Gone quiet" extra={['Quiet for', (i) => daysText(quietDays(i, t.todayIso) ?? 0)]} />
              <Heading as="h3" className="h3">Waiting</Heading>
              <IssueRows {...rows} issues={review.waiting} label="Waiting" extra={['Reason', (i) => i.waitingReason ?? '—']} />
            </>
          )}
        </PageLayout.Content>
        {issue && (
          <PageLayout.Pane position="end" width="large" aria-label={`Issue #${issue.number}`} sticky>
            <DetailPane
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
          </PageLayout.Pane>
        )}
      </PageLayout>
      {filing && <NewIssueDialog t={t} onClose={() => setFiling(false)} onFiled={(n) => { setFiling(false); open(n); }} />}
    </div>
  );
}
