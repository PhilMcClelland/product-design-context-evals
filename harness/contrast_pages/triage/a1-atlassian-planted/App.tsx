import { useId } from 'react';
import type { FormEvent } from 'react';
import Avatar from '@atlaskit/avatar';
import Button from '@atlaskit/button/new';
import AkComment, { CommentAuthor, CommentTime } from '@atlaskit/comment';
import DynamicTable from '@atlaskit/dynamic-table';
import { Label as FieldLabel } from '@atlaskit/form';
import Heading from '@atlaskit/heading';
import Link from '@atlaskit/link';
import Lozenge from '@atlaskit/lozenge';
import Modal, { ModalBody, ModalFooter, ModalHeader, ModalTitle, ModalTransition } from '@atlaskit/modal-dialog';
import { RadioGroup } from '@atlaskit/radio';
import SectionMessage from '@atlaskit/section-message';
import Select from '@atlaskit/select';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import TextArea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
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
import { Planted } from './Planted';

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
// The system's canonical IssueStatus (systems/atlassian/canonical/triage), carried inline.
// ---------------------------------------------------------------------------

const appearance = { new: 'new', open: 'default', in_progress: 'inprogress', waiting: 'moved', closed: 'success' } as const;

/** Where an issue stands, as a word (never colour alone). It shows the state it's given. Priority is a separate column. */
function IssueStatus({ issue }: { issue: Pick<Issue, 'state' | 'outcome' | 'duplicateOf'> }) {
  return <Lozenge appearance={appearance[issue.state]}>{statusText(issue)}</Lozenge>;
}

type View = 'triage' | 'mine' | 'all' | 'review';
type Confirm = 'wait' | 'close' | 'duplicate' | 'reopen';

interface Opt {
  label: string;
  value: string;
}

/** A labelled Atlaskit Select for one field of the issue. */
function Field({ label, value, options, placeholder, onChange, clearable }: { label: string; value: string | null; options: Opt[]; placeholder: string; onChange: (v: string | null) => void; clearable?: boolean }) {
  const id = useId();
  return (
    <div className="field">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select<Opt>
        inputId={id}
        options={options}
        value={options.find((o) => o.value === value) ?? null}
        placeholder={placeholder}
        isClearable={clearable}
        onChange={(o) => onChange(o ? o.value : null)}
      />
    </div>
  );
}

function IssueTable({ issues, t, onOpen, caption, extra }: { issues: Issue[]; t: Tracker; onOpen: (n: number) => void; caption: string; extra?: [string, (i: Issue) => string] }) {
  const head = {
    cells: [
      { key: 'issue', content: 'Issue' },
      { key: 'status', content: 'Status' },
      { key: 'priority', content: 'Priority' },
      { key: 'owner', content: 'Assignee' },
      { key: 'area', content: 'Component' },
      { key: 'age', content: 'Age' },
      ...(extra ? [{ key: 'extra', content: extra[0] }] : []),
    ],
  };
  const rows = issues.map((i) => ({
    key: String(i.number),
    cells: [
      {
        key: 'issue',
        content: (
          <div>
            <Link href={`#issue-${i.number}`} onClick={(e) => { e.preventDefault(); onOpen(i.number); }}>#{i.number} {i.title}</Link>
            {i.studio && <div className="subtle">{i.studio}</div>}
          </div>
        ),
      },
      { key: 'status', content: <IssueStatus issue={i} /> },
      { key: 'priority', content: priorityWord(i.priority) },
      { key: 'owner', content: i.ownerId ? t.names.person(i.ownerId) : <Lozenge appearance="removed">Unassigned</Lozenge> },
      { key: 'area', content: t.names.label(i.labelId) },
      { key: 'age', content: daysText(daysSince(i.createdAt, t.todayIso)) },
      ...(extra ? [{ key: 'extra', content: extra[1](i) }] : []),
    ],
  }));
  return <DynamicTable caption={caption} head={head} rows={rows} emptyView={<p className="subtle">No issues.</p>} />;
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
  const title = kind === 'wait' ? `Put #${n} on hold` : kind === 'reopen' ? `Reopen #${n}` : kind === 'duplicate' ? `Resolve #${n} as a duplicate` : `Resolve #${n}`;
  const primary = kind === 'wait' ? 'Put on hold' : kind === 'reopen' ? 'Reopen' : kind === 'duplicate' ? 'Close as duplicate' : outcome === 'done' ? 'Close as done' : "Close as won't do";

  return (
    <Modal onClose={onCancel}>
      <form onSubmit={submit}>
        <ModalHeader>
          <ModalTitle>{title}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <div className="stack">
            {kind === 'close' && (
              <fieldset className="plainset">
                <legend id={`${id}-oc`}>Resolution</legend>
                <RadioGroup
                  aria-labelledby={`${id}-oc`}
                  name={`${id}-oc`}
                  value={outcome}
                  options={[{ name: 'outcome', value: 'done', label: 'Done' }, { name: 'outcome', value: 'wont_do', label: "Won't do" }]}
                  onChange={(e) => setOutcome(e.currentTarget.value === 'wont_do' ? 'wont_do' : 'done')}
                />
              </fieldset>
            )}
            {kind === 'duplicate' && (
              <div className="field">
                <FieldLabel htmlFor={`${id}-orig`}>Original issue number</FieldLabel>
                <Textfield id={`${id}-orig`} value={orig} onChange={(e) => setOrig(e.currentTarget.value)} inputMode="numeric" />
                {original && <p className="subtle">#{original.number} {original.title} ({statusText(original)})</p>}
                {orig.trim() && !original && <p className="err">{origNo === n ? "An issue can't duplicate itself." : `No issue #${orig.replace('#', '')}.`}</p>}
              </div>
            )}
            {needsReason && (
              <div className="field">
                <FieldLabel htmlFor={`${id}-why`}>{kind === 'wait' ? 'Why is it on hold?' : kind === 'reopen' ? 'Why reopen it?' : "Why won't we do it?"}</FieldLabel>
                <TextArea id={`${id}-why`} value={reason} onChange={(e) => setReason(e.currentTarget.value)} minimumRows={3} />
              </div>
            )}
            {kind === 'wait' && <p className="subtle">On hold shows as waiting; the priority stays as it is.</p>}
            {kind === 'reopen' && <p className="subtle">It goes back to {issue.ownerId ? t.names.person(issue.ownerId) : 'no one yet'}, who decides whether to handle it or send it to triage.</p>}
            {waitProblem && <SectionMessage appearance="error"><p>{waitProblem}</p></SectionMessage>}
          </div>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" onClick={onCancel}>Cancel</Button>
          <Button appearance="primary" type="submit" isDisabled={!ready}>{primary}</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

function IssueDetail({ issue, t, onOpen, onHide, onLeftPile }: { issue: Issue; t: Tracker; onOpen: (n: number) => void; onHide: () => void; onLeftPile: () => void }) {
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
  const ownerOpts: Opt[] = owners(t.people).map((p) => ({ value: p.id, label: p.name }));

  return (
    <section className="detail" aria-labelledby={`${id}-h`}>
      <div className="detail-head">
        <Heading size="medium" as="h2" id={`${id}-h`}>#{n} {issue.title}</Heading>
        <Button appearance="subtle" onClick={onHide}>Hide details</Button>
      </div>
      <div className="inline">
        <IssueStatus issue={issue} />
        {issue.state === 'waiting' && <span>On hold: {issue.waitingReason ?? 'no reason given'}</span>}
        {issue.outcome === 'wont_do' && <span>Won't do because: {issue.outcomeReason ?? 'no reason given'}</span>}
        {issue.closedAt && <span className="subtle">Resolved {fmtDate(issue.closedAt)} by {t.names.person(issue.closedBy)}</span>}
      </div>
      <p className="body">{issue.body}</p>
      <p className="subtle">Reporter: {issue.studio ?? 'the team'} · filed by {t.names.person(issue.filedBy)} on {fmtDate(issue.createdAt)}</p>
      {original && (
        <p>Duplicate of <Link href={`#issue-${original.number}`} onClick={(e) => { e.preventDefault(); onOpen(original.number); }}>#{original.number} {original.title}</Link> ({statusText(original)})</p>
      )}
      {dups.length > 0 && (
        <div>
          <Heading size="xsmall" as="h3">Duplicated by</Heading>
          <ul className="plain">
            {dups.map((d) => <li key={d.number}><Link href={`#issue-${d.number}`} onClick={(e) => { e.preventDefault(); onOpen(d.number); }}>#{d.number} {d.title}</Link> · {d.studio ?? 'the team'}</li>)}
          </ul>
        </div>
      )}
      {editable && similar.length > 0 && (
        <SectionMessage appearance="information">
          <p><strong>Possibly already reported</strong></p>
          <ul className="plain">
            {similar.map((s) => <li key={s.number}><Link href={`#issue-${s.number}`} onClick={(e) => { e.preventDefault(); onOpen(s.number); }}>#{s.number} {s.title}</Link> ({statusText(s)})</li>)}
          </ul>
        </SectionMessage>
      )}

      {editable ? (
        <div className="fields">
          <Field label="Type" value={issue.type} placeholder="Choose type" options={TYPES.map((x) => ({ value: x, label: typeWord(x) }))} onChange={(v) => { if (v) save({ type: v as IssueType }); }} />
          <Field label="Priority" value={issue.priority} placeholder="Choose priority" options={PRIORITIES.map((x) => ({ value: x, label: priorityWord(x) }))} onChange={(v) => { if (v) save({ priority: v as Priority }); }} />
          <Field label="Component" value={issue.labelId} placeholder="Choose component" options={t.labels.map((l) => ({ value: l.id, label: l.name }))} onChange={(v) => { if (v) save({ labelId: v }); }} />
          <Field label="Assignee" value={issue.ownerId} placeholder="Unassigned" options={ownerOpts} clearable={canClearOwner(issue)} onChange={(v) => save({ ownerId: v })} />
        </div>
      ) : (
        <dl className="ro">
          <dt>Type</dt><dd>{typeWord(issue.type)}</dd>
          <dt>Priority</dt><dd>{priorityWord(issue.priority)}</dd>
          <dt>Component</dt><dd>{t.names.label(issue.labelId)}</dd>
          <dt>Assignee</dt><dd>{issue.ownerId ? t.names.person(issue.ownerId) : 'Unassigned'}</dd>
        </dl>
      )}
      {editable && issue.priority === 'urgent' && !issue.ownerId && <SectionMessage appearance="warning"><p>Urgent issues need an assignee.</p></SectionMessage>}

      <div className="inline">
        {editable && issue.state === 'new' && <Button appearance="primary" isDisabled={!!moveProblem(issue, 'open')} onClick={() => move('open')}>Accept</Button>}
        {editable && issue.state === 'open' && <Button onClick={() => move('in_progress')}>Start progress</Button>}
        {editable && issue.state === 'in_progress' && <Button onClick={() => move('open')}>Stop progress</Button>}
        {editable && issue.state === 'waiting' && <Button onClick={() => move('open')}>Take off hold</Button>}
        {editable && (issue.state === 'open' || issue.state === 'in_progress') && <Button onClick={() => move('new')}>Back to triage</Button>}
        {editable && issue.state !== 'waiting' && <Button onClick={() => setConfirm('wait')}>Put on hold…</Button>}
        {editable && <Button onClick={() => setConfirm('duplicate')}>Duplicate…</Button>}
        {editable && <Button appearance="warning" onClick={() => setConfirm('close')}>Resolve…</Button>}
        {issue.state === 'closed' && <Button appearance="primary" onClick={() => setConfirm('reopen')}>Reopen…</Button>}
      </div>
      {editable && wasNew && missing.length > 0 && <p className="subtle">To accept, set the {missing.join(', ')}.</p>}

      <Heading size="small" as="h3">Activity</Heading>
      {entries ? (
        <ol className="activity">
          {entries.map((e) => (
            <li key={e.id}>
              {e.kind === 'comment' ? (
                <AkComment
                  avatar={<Avatar name={t.names.person(e.by)} size="small" />}
                  author={<CommentAuthor>{t.names.person(e.by)}</CommentAuthor>}
                  time={<CommentTime>{fmtWhen(e.at)}</CommentTime>}
                  content={<p>{e.body}</p>}
                />
              ) : (
                <p className="change">{changeText(e.ev, t.names)}{e.ev.reason ? ` (reason: ${e.ev.reason})` : ''} <span className="subtle">· {fmtWhen(e.at)}</span></p>
              )}
            </li>
          ))}
        </ol>
      ) : <p className="subtle">Loading…</p>}
      <form onSubmit={post} className="stack">
        <div className="field">
          <FieldLabel htmlFor={`${id}-c`}>Add a comment</FieldLabel>
          <TextArea id={`${id}-c`} value={comment} onChange={(e) => setComment(e.currentTarget.value)} minimumRows={2} />
        </div>
        <div><Button type="submit" isDisabled={!comment.trim()}>Save comment</Button></div>
      </form>

      <ModalTransition>
        {confirm && (
          <ConfirmModal kind={confirm} issue={issue} t={t} onCancel={() => setConfirm(null)} onDone={() => { const k = confirm; setConfirm(null); if (wasNew && k !== 'reopen') onLeftPile(); }} />
        )}
      </ModalTransition>
    </section>
  );
}

function CreateModal({ t, onCancel, onFiled }: { t: Tracker; onCancel: () => void; onFiled: (n: number) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const similar = similarIssues(t.issues, title, { limit: 5 });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const made = await t.act(() => api.file({ title: title.trim(), body: body.trim(), studio: studio.trim() || null }), (i) => `Created #${i.number}`);
    if (made) onFiled(made.number);
  }
  return (
    <Modal onClose={onCancel} width="medium">
      <form onSubmit={submit}>
        <ModalHeader><ModalTitle>Create issue</ModalTitle></ModalHeader>
        <ModalBody>
          <div className="stack">
            <div className="field">
              <FieldLabel htmlFor="create-title">Summary</FieldLabel>
              <Textfield id="create-title" value={title} onChange={(e) => setTitle(e.currentTarget.value)} isRequired />
            </div>
            {similar.length > 0 && (
              <SectionMessage appearance="warning">
                <p><strong>Similar issues</strong></p>
                <ul className="plain">{similar.map((s) => <li key={s.number}>#{s.number} {s.title} ({statusText(s)})</li>)}</ul>
              </SectionMessage>
            )}
            <div className="field">
              <FieldLabel htmlFor="create-body">Description</FieldLabel>
              <TextArea id="create-body" value={body} onChange={(e) => setBody(e.currentTarget.value)} minimumRows={4} />
            </div>
            <div className="field">
              <FieldLabel htmlFor="create-studio">Studio</FieldLabel>
              <Textfield id="create-studio" value={studio} onChange={(e) => setStudio(e.currentTarget.value)} placeholder="If a studio reported it" />
            </div>
          </div>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" onClick={onCancel}>Cancel</Button>
          <Button appearance="primary" type="submit" isDisabled={!title.trim()}>Create</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export default function App() {
  const t = useTracker();
  const [index, setIndex] = useState(0);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);

  if (!t.loaded || !t.user) return <p className="pad">Loading…</p>;
  const user = t.user;
  const team = isTeam(user);
  const views: [View, string][] = team ? [['triage', 'Triage'], ['mine', 'My work'], ['all', 'All issues'], ['review', 'Monday review']] : [['all', 'All issues']];
  const selected = Math.min(index, views.length - 1);
  const current = views[selected][0];
  const pile = triagePile(t.issues);
  const issue = openNo !== null ? t.issues.find((i) => i.number === openNo) : undefined;
  const open = (n: number) => { t.clearMessages(); setOpenNo(n); };
  const review = mondayReview(t.issues, t.todayIso);
  const found = t.issues.filter((i) => matchesSearch(i, query)).sort((a, b) => b.number - a.number);

  return (
    <div className="page">
      <header className="top">
        <div>
          <Heading size="large" as="h1">Larkspur issues</Heading>
          <p className="subtle">{user.name} · {user.role === 'support' ? 'support access' : user.role}</p>
        </div>
        <Button appearance="primary" onClick={() => setCreating(true)}>Create issue</Button>
      </header>
      <Planted />
      {t.error && !creating && <SectionMessage appearance="error"><p role="alert">{t.error}</p></SectionMessage>}
      <p role="status" className="ok">{t.notice ?? ''}</p>

      <div className={issue ? 'split' : ''}>
        <div className="lists">
          <Tabs id="issue-views" selected={selected} onChange={(i) => setIndex(i)}>
            <TabList>
              {views.map(([k, label]) => <Tab key={k}>{k === 'triage' ? `${label} (${pile.length})` : label}</Tab>)}
            </TabList>
            {views.map(([k]) => (
              <TabPanel key={k}>
                <div className="panel">
                  {k === 'triage' && <IssueTable issues={pile} t={t} onOpen={open} caption="New issues, oldest first" />}
                  {k === 'mine' && <IssueTable issues={assignedTo(t.issues, user.id)} t={t} onOpen={open} caption="Assigned to me and not closed" />}
                  {k === 'all' && (
                    <>
                      <div className="field search">
                        <FieldLabel htmlFor="search">Search by summary or number</FieldLabel>
                        <Textfield id="search" type="search" value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder="e.g. refund or #458" />
                      </div>
                      <IssueTable issues={found} t={t} onOpen={open} caption={`All issues (${found.length})`} />
                    </>
                  )}
                  {k === 'review' && (
                    <div className="stack-lg">
                      <IssueTable issues={review.urgentUnowned} t={t} onOpen={open} caption="Urgent and unassigned" />
                      <IssueTable issues={review.open} t={t} onOpen={open} caption="Open, by priority" />
                      <IssueTable issues={review.quiet} t={t} onOpen={open} caption="Gone quiet (no activity for 14+ days)" extra={['Quiet for', (i) => daysText(quietDays(i, t.todayIso) ?? 0)]} />
                      <IssueTable issues={review.waiting} t={t} onOpen={open} caption="On hold (waiting)" extra={['Reason', (i) => i.waitingReason ?? '—']} />
                    </div>
                  )}
                </div>
              </TabPanel>
            ))}
          </Tabs>
        </div>
        {issue && (
          <IssueDetail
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
      <ModalTransition>
        {creating && <CreateModal t={t} onCancel={() => setCreating(false)} onFiled={(n) => { setCreating(false); open(n); }} />}
      </ModalTransition>
    </div>
  );
}
