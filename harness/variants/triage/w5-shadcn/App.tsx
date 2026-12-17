import { useId } from 'react';
import type { FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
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
// The system's canonical IssueStatus (systems/shadcn/canonical/triage), carried inline.
// ---------------------------------------------------------------------------

const statusVariant = { new: 'default', open: 'outline', in_progress: 'secondary', waiting: 'outline', closed: 'secondary' } as const;

/** Where an issue stands, as a word (never colour alone). It shows the state it's given. Priority is a separate column. */
function IssueStatus({ issue }: { issue: Pick<Issue, 'state' | 'outcome' | 'duplicateOf'> }) {
  return <Badge variant={statusVariant[issue.state]}>{statusText(issue)}</Badge>;
}

type Tab = 'triage' | 'mine' | 'all' | 'review';
type Confirm = 'wait' | 'close' | 'duplicate' | 'reopen';

interface Option {
  value: string;
  label: string;
  disabled?: boolean;
}

/** A labelled shadcn Select for one field. */
function Choice({ label, value, options, placeholder, onChange }: { label: string; value: string | null; options: Option[]; placeholder: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label id={id}>{label}</Label>
      <Select value={value} onValueChange={(v) => { if (v !== null && v !== value) onChange(String(v)); }} items={options}>
        <SelectTrigger aria-labelledby={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} disabled={o.disabled}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const NOBODY = 'nobody';

function IssueTable({ issues, t, onOpen, caption, extra }: { issues: Issue[]; t: Tracker; onOpen: (n: number) => void; caption: string; extra?: [string, (i: Issue) => string] }) {
  return (
    <Table>
      <TableCaption className="text-left">{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead className="w-16">#</TableHead>
          <TableHead>Title</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Priority</TableHead>
          <TableHead>Owner</TableHead>
          <TableHead>Area</TableHead>
          <TableHead>Age</TableHead>
          {extra && <TableHead>{extra[0]}</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {issues.length === 0 && (
          <TableRow><TableCell colSpan={extra ? 8 : 7} className="text-muted-foreground">No issues here.</TableCell></TableRow>
        )}
        {issues.map((i) => (
          <TableRow key={i.number} className="cursor-pointer" onClick={() => onOpen(i.number)}>
            <TableCell className="tabular-nums text-muted-foreground">#{i.number}</TableCell>
            <TableCell className="whitespace-normal">
              <button type="button" className="text-left font-medium underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-2" onClick={(e) => { e.stopPropagation(); onOpen(i.number); }}>
                {i.title}
              </button>
              {i.studio && <div className="text-xs text-muted-foreground">{i.studio}</div>}
            </TableCell>
            <TableCell><IssueStatus issue={i} /></TableCell>
            <TableCell>{i.priority ? <Badge variant={i.priority === 'urgent' ? 'destructive' : 'outline'}>{priorityWord(i.priority)}</Badge> : '—'}</TableCell>
            <TableCell>{i.ownerId ? t.names.person(i.ownerId) : <span className="font-medium text-amber-700">Unowned</span>}</TableCell>
            <TableCell>{t.names.label(i.labelId)}</TableCell>
            <TableCell className="tabular-nums">{daysText(daysSince(i.createdAt, t.todayIso))}</TableCell>
            {extra && <TableCell className="whitespace-normal">{extra[1](i)}</TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ConfirmDialog({ kind, issue, t, onCancel, onDone }: { kind: Confirm | null; issue: Issue; t: Tracker; onCancel: () => void; onDone: () => void }) {
  const id = useId();
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<'done' | 'wont_do'>('done');
  const [orig, setOrig] = useState('');
  const n = issue.number;
  const origNo = Number(orig.replace('#', '').trim());
  const original = orig.trim() && origNo !== n ? t.issues.find((i) => i.number === origNo) : undefined;
  const waitProblem = kind === 'wait' ? moveProblem(issue, 'waiting') : null;
  const needsReason = kind === 'wait' || kind === 'reopen' || (kind === 'close' && outcome === 'wont_do');
  const ready = !!kind && (!needsReason || !!reason.trim()) && (kind !== 'duplicate' || !!original) && !waitProblem;
  const reset = () => { setReason(''); setOrig(''); setOutcome('done'); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || !kind) return;
    const r = reason.trim();
    let ok: unknown = null;
    if (kind === 'wait') ok = await t.act(() => api.move(n, 'waiting', r), `#${n} is waiting`);
    if (kind === 'reopen') ok = await t.act(() => api.reopen(n, r), `#${n} reopened`);
    if (kind === 'close') ok = await t.act(() => api.close(n, outcome === 'done' ? { outcome: 'done' } : { outcome: 'wont_do', reason: r }), `#${n} closed`);
    if (kind === 'duplicate') ok = await t.act(() => api.close(n, { outcome: 'duplicate', duplicateOf: origNo }), `#${n} closed as a duplicate of #${origNo}`);
    if (ok) { reset(); onDone(); }
  }

  const title = kind === 'wait' ? `Park #${n}` : kind === 'reopen' ? `Reopen #${n}` : kind === 'duplicate' ? `Close #${n} as a duplicate` : `Close #${n}`;
  return (
    <Dialog open={kind !== null} onOpenChange={(o) => { if (!o) { reset(); onCancel(); } }}>
      <DialogContent showCloseButton={false}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {kind === 'wait' && 'Parked issues show as waiting and keep their priority.'}
              {kind === 'reopen' && `It goes back to ${issue.ownerId ? t.names.person(issue.ownerId) : 'no one yet'}, who decides whether to handle it or send it to triage.`}
              {kind === 'duplicate' && 'The original lists this report and its studio.'}
              {kind === 'close' && 'Say how it ended.'}
            </DialogDescription>
          </DialogHeader>
          {kind === 'close' && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">Outcome</legend>
              <label className="flex items-center gap-2 text-sm"><input type="radio" name={`${id}-o`} checked={outcome === 'done'} onChange={() => setOutcome('done')} /> Done</label>
              <label className="flex items-center gap-2 text-sm"><input type="radio" name={`${id}-o`} checked={outcome === 'wont_do'} onChange={() => setOutcome('wont_do')} /> Won't do</label>
            </fieldset>
          )}
          {kind === 'duplicate' && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-orig`}>Original issue number</Label>
              <Input id={`${id}-orig`} inputMode="numeric" value={orig} onChange={(e) => setOrig(e.target.value)} />
              {original && <p className="text-sm">#{original.number} {original.title} ({statusText(original)})</p>}
              {orig.trim() && !original && <p className="text-sm text-destructive">{origNo === n ? "An issue can't duplicate itself." : `No issue #${orig.replace('#', '')}.`}</p>}
            </div>
          )}
          {needsReason && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-why`}>{kind === 'wait' ? 'Why park it?' : kind === 'reopen' ? 'Why reopen it?' : 'Why not do it?'}</Label>
              <Textarea id={`${id}-why`} value={reason} onChange={(e) => setReason(e.target.value)} required />
            </div>
          )}
          {waitProblem && <p className="text-sm text-destructive">{waitProblem}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { reset(); onCancel(); }}>Cancel</Button>
            <Button type="submit" disabled={!ready}>
              {kind === 'wait' ? 'Park issue' : kind === 'reopen' ? 'Reopen issue' : kind === 'duplicate' ? 'Close as duplicate' : outcome === 'done' ? 'Close as done' : "Close as won't do"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function IssueSheet({ issue, t, onOpen, onHide, onLeftPile }: { issue: Issue; t: Tracker; onOpen: (n: number) => void; onHide: () => void; onLeftPile: () => void }) {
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

  return (
    <>
      <SheetHeader className="pr-4">
        <div className="flex items-start justify-between gap-3">
          <SheetTitle className="text-lg">#{n} {issue.title}</SheetTitle>
          <Button variant="outline" size="sm" onClick={onHide}>Back to list</Button>
        </div>
        <SheetDescription render={<div />} className="flex flex-wrap items-center gap-2">
          <IssueStatus issue={issue} />
          {issue.state === 'waiting' && <span>Parked: {issue.waitingReason ?? 'no reason given'}</span>}
          {issue.outcome === 'wont_do' && <span>Reason: {issue.outcomeReason ?? 'none given'}</span>}
          {issue.closedAt && <span>Closed {fmtDate(issue.closedAt)} by {t.names.person(issue.closedBy)}</span>}
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-8">
        {t.error && <p role="alert" className="text-sm text-destructive">{t.error}</p>}
        {t.notice && <p className="text-sm text-emerald-700">{t.notice}</p>}
        <p className="whitespace-pre-wrap rounded-md bg-muted p-3">{issue.body}</p>
        <p className="text-xs text-muted-foreground">From {issue.studio ?? 'the team'} · filed by {t.names.person(issue.filedBy)} on {fmtDate(issue.createdAt)}</p>
        {original && (
          <p className="text-sm">Duplicate of <Button variant="link" className="h-auto p-0" onClick={() => onOpen(original.number)}>#{original.number} {original.title}</Button> ({statusText(original)})</p>
        )}
        {dups.length > 0 && (
          <section aria-labelledby={`${id}-d`}>
            <h3 id={`${id}-d`} className="text-sm font-semibold">Also reported as</h3>
            <ul className="mt-1 flex flex-col gap-1 text-sm">
              {dups.map((d) => <li key={d.number}><Button variant="link" className="h-auto p-0" onClick={() => onOpen(d.number)}>#{d.number} {d.title}</Button> · {d.studio ?? 'the team'}</li>)}
            </ul>
          </section>
        )}
        {editable && similar.length > 0 && (
          <section aria-labelledby={`${id}-s`} className="rounded-md border p-3">
            <h3 id={`${id}-s`} className="text-sm font-semibold">Maybe the same as</h3>
            <ul className="mt-1 flex flex-col gap-1 text-sm">
              {similar.map((s) => <li key={s.number}><Button variant="link" className="h-auto p-0" onClick={() => onOpen(s.number)}>#{s.number} {s.title}</Button> ({statusText(s)})</li>)}
            </ul>
          </section>
        )}

        {editable ? (
          <div className="grid grid-cols-2 gap-3">
            <Choice label="Type" value={issue.type} placeholder="Choose type" options={TYPES.map((x) => ({ value: x, label: typeWord(x) }))} onChange={(v) => save({ type: v as IssueType })} />
            <Choice label="Priority" value={issue.priority} placeholder="Choose priority" options={PRIORITIES.map((x) => ({ value: x, label: priorityWord(x) }))} onChange={(v) => save({ priority: v as Priority })} />
            <Choice label="Area" value={issue.labelId} placeholder="Choose area" options={t.labels.map((l) => ({ value: l.id, label: l.name }))} onChange={(v) => save({ labelId: v })} />
            <Choice
              label="Owner"
              value={issue.ownerId ?? NOBODY}
              placeholder="Choose owner"
              options={[{ value: NOBODY, label: 'Unowned', disabled: !!issue.ownerId && !canClearOwner(issue) }, ...owners(t.people).map((p) => ({ value: p.id, label: p.name }))]}
              onChange={(v) => save({ ownerId: v === NOBODY ? null : v })}
            />
          </div>
        ) : (
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Type</dt><dd>{typeWord(issue.type)}</dd>
            <dt className="text-muted-foreground">Priority</dt><dd>{priorityWord(issue.priority)}</dd>
            <dt className="text-muted-foreground">Area</dt><dd>{t.names.label(issue.labelId)}</dd>
            <dt className="text-muted-foreground">Owner</dt><dd>{issue.ownerId ? t.names.person(issue.ownerId) : 'Unowned'}</dd>
          </dl>
        )}
        {editable && issue.priority === 'urgent' && !issue.ownerId && <p className="text-sm font-medium text-destructive">Urgent: give it an owner.</p>}

        <div className="flex flex-wrap gap-2">
          {editable && issue.state === 'new' && <Button disabled={!!moveProblem(issue, 'open')} onClick={() => move('open')}>Done: send to owner</Button>}
          {editable && issue.state === 'open' && <Button variant="outline" onClick={() => move('in_progress')}>Start work</Button>}
          {editable && issue.state === 'in_progress' && <Button variant="outline" onClick={() => move('open')}>Back to open</Button>}
          {editable && issue.state === 'waiting' && <Button variant="outline" onClick={() => move('open')}>Unpark</Button>}
          {editable && (issue.state === 'open' || issue.state === 'in_progress') && <Button variant="outline" onClick={() => move('new')}>Return to triage</Button>}
          {editable && issue.state !== 'waiting' && <Button variant="outline" onClick={() => setConfirm('wait')}>Park…</Button>}
          {editable && <Button variant="outline" onClick={() => setConfirm('duplicate')}>Duplicate…</Button>}
          {editable && <Button variant="destructive" onClick={() => setConfirm('close')}>Close issue…</Button>}
          {issue.state === 'closed' && <Button onClick={() => setConfirm('reopen')}>Reopen…</Button>}
        </div>
        {editable && wasNew && missing.length > 0 && <p className="text-xs text-muted-foreground">Still to decide: {missing.join(', ')}.</p>}

        <section aria-labelledby={`${id}-tl`}>
          <h3 id={`${id}-tl`} className="mb-2 text-sm font-semibold">Timeline</h3>
          {entries ? (
            <ol className="flex flex-col gap-2 border-l pl-3 text-sm">
              {entries.map((e) => (
                <li key={e.id} className={e.kind === 'comment' ? 'rounded-md border p-2' : ''}>
                  <span className="text-xs text-muted-foreground">{fmtWhen(e.at)} · </span>
                  {e.kind === 'comment' ? <><b>{t.names.person(e.by)}</b>: {e.body}</> : <>{changeText(e.ev, t.names)}{e.ev.reason ? `, because: ${e.ev.reason}` : ''}</>}
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-muted-foreground">Loading…</p>}
        </section>
        <form onSubmit={post} className="flex flex-col gap-2">
          <Label htmlFor={`${id}-c`}>Add a comment</Label>
          <Textarea id={`${id}-c`} value={comment} onChange={(e) => setComment(e.target.value)} />
          <Button type="submit" variant="outline" className="self-start" disabled={!comment.trim()}>Comment</Button>
        </form>
      </div>
      <ConfirmDialog kind={confirm} issue={issue} t={t} onCancel={() => setConfirm(null)} onDone={() => { const k = confirm; setConfirm(null); if (wasNew && k !== 'reopen') onLeftPile(); }} />
    </>
  );
}

function FileDialog({ open, t, onCancel, onFiled }: { open: boolean; t: Tracker; onCancel: () => void; onFiled: (n: number) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const similar = similarIssues(t.issues, title, { limit: 5 });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const made = await t.act(() => api.file({ title: title.trim(), body: body.trim(), studio: studio.trim() || null }), (i) => `Filed #${i.number}`);
    if (made) { setTitle(''); setBody(''); setStudio(''); onFiled(made.number); }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent showCloseButton={false} className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-3">
          <DialogHeader>
            <DialogTitle>File an issue</DialogTitle>
            <DialogDescription>Triage decides the type, priority, area and owner.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="file-title">Title</Label>
          <Input id="file-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          {similar.length > 0 && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm" aria-live="polite">
              <p className="font-medium">Already reported?</p>
              <ul className="ml-4 list-disc">{similar.map((s) => <li key={s.number}>#{s.number} {s.title} ({statusText(s)})</li>)}</ul>
            </div>
          )}
          <Label htmlFor="file-body">Description</Label>
          <Textarea id="file-body" value={body} onChange={(e) => setBody(e.target.value)} />
          <Label htmlFor="file-studio">Studio (if a studio reported it)</Label>
          <Input id="file-studio" value={studio} onChange={(e) => setStudio(e.target.value)} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
            <Button type="submit" disabled={!title.trim()}>File issue</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function App() {
  const t = useTracker();
  const [tab, setTab] = useState<Tab | null>(null);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [filing, setFiling] = useState(false);

  if (!t.loaded || !t.user) return <p className="p-6 text-muted-foreground">Loading…</p>;
  const user = t.user;
  const team = isTeam(user);
  const tabs: [Tab, string][] = team ? [['triage', 'Triage'], ['mine', 'Assigned to me'], ['all', 'All issues'], ['review', 'Monday review']] : [['all', 'All issues']];
  const current: Tab = tab && tabs.some(([k]) => k === tab) ? tab : team ? 'triage' : 'all';
  const pile = triagePile(t.issues);
  const issue = openNo !== null ? t.issues.find((i) => i.number === openNo) : undefined;
  const open = (n: number) => { t.clearMessages(); setOpenNo(n); };
  const review = mondayReview(t.issues, t.todayIso);
  const found = t.issues.filter((i) => matchesSearch(i, query)).sort((a, b) => b.number - a.number);

  return (
    <div className="mx-auto max-w-6xl p-6">
      <header className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Larkspur issues</h1>
          <p className="text-sm text-muted-foreground">{user.name} · {user.role === 'support' ? 'support access' : user.role}</p>
        </div>
        <Button onClick={() => setFiling(true)}>File an issue</Button>
      </header>
      <p role="status" className="min-h-5 text-sm text-emerald-700">{t.notice ?? ''}</p>
      {!issue && t.error && <p role="alert" className="text-sm text-destructive">{t.error}</p>}

      <Tabs value={current} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList>
          {tabs.map(([k, label]) => (
            <TabsTrigger key={k} value={k}>{label}{k === 'triage' ? ` (${pile.length})` : ''}</TabsTrigger>
          ))}
        </TabsList>
        {team && (
          <TabsContent value="triage">
            <h2 className="mt-2 text-lg font-semibold">Triage</h2>
            <IssueTable issues={pile} t={t} onOpen={open} caption="New issues, oldest first" />
          </TabsContent>
        )}
        {team && (
          <TabsContent value="mine">
            <h2 className="mt-2 text-lg font-semibold">Assigned to me</h2>
            <IssueTable issues={assignedTo(t.issues, user.id)} t={t} onOpen={open} caption="Your issues that aren't closed" />
          </TabsContent>
        )}
        <TabsContent value="all">
          <h2 className="mt-2 text-lg font-semibold">All issues</h2>
          <div className="my-3 flex max-w-md flex-col gap-1.5">
            <Label htmlFor="search">Search title or number</Label>
            <Input id="search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. waitlist or #456" />
          </div>
          <IssueTable issues={found} t={t} onOpen={open} caption={`${found.length} issues`} />
        </TabsContent>
        {team && (
          <TabsContent value="review" className="flex flex-col gap-6">
            <h2 className="mt-2 text-lg font-semibold">Monday review</h2>
            <section><h3 className="font-semibold">Urgent, no owner</h3><IssueTable issues={review.urgentUnowned} t={t} onOpen={open} caption="Urgent issues nobody owns" /></section>
            <section><h3 className="font-semibold">Open by priority</h3><IssueTable issues={review.open} t={t} onOpen={open} caption="Open and in progress, most important first" /></section>
            <section><h3 className="font-semibold">Gone quiet</h3><IssueTable issues={review.quiet} t={t} onOpen={open} caption="Owned, nothing for 14 days or more" extra={['Quiet for', (i) => daysText(quietDays(i, t.todayIso) ?? 0)]} /></section>
            <section><h3 className="font-semibold">Parked (waiting)</h3><IssueTable issues={review.waiting} t={t} onOpen={open} caption="Waiting, with reasons" extra={['Reason', (i) => i.waitingReason ?? '—']} /></section>
          </TabsContent>
        )}
      </Tabs>

      <Sheet open={!!issue} onOpenChange={(o) => { if (!o) setOpenNo(null); }}>
        <SheetContent showCloseButton={false} className="w-full sm:max-w-xl data-[side=right]:sm:max-w-xl">
          {issue && (
            <IssueSheet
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
        </SheetContent>
      </Sheet>
      <FileDialog open={filing} t={t} onCancel={() => setFiling(false)} onFiled={(n) => { setFiling(false); open(n); }} />
    </div>
  );
}
