// Should-pass variant: triage shows one new issue at a time as a card, oldest first, with Accept (saves the four, opens it, shows the next), Skip for now (next, wrapping) and Wait… (required reason); the card's fields save only on Accept.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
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

type View = 'monday' | 'triage' | 'mine' | 'search' | 'file' | 'issue';

interface Ctx {
  me: Person;
  people: Person[];
  labels: Label[];
  issues: Issue[];
  refresh: () => Promise<void>;
  openIssue: (n: number) => void;
}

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
const URGENT_NEEDS_OWNER = 'An urgent issue needs an owner: choose who will pick it up.';

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function personName(people: Person[], id: string | null): string {
  if (!id) return 'Nobody';
  return people.find((p) => p.id === id)?.name ?? id;
}

function labelName(labels: Label[], id: string | null): string {
  if (!id) return 'Not decided';
  return labels.find((l) => l.id === id)?.name ?? id;
}

function shortDate(iso: string): string {
  return iso.slice(0, 10);
}

function dateTime(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

function daysSince(iso: string): number {
  const t = Date.parse(`${today()}T00:00:00Z`);
  const d = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  return Math.floor((t - d) / 86_400_000);
}

function isGoneQuiet(i: Issue): boolean {
  return i.ownerId !== null && i.state !== 'closed' && i.state !== 'waiting' && daysSince(i.updatedAt) >= 14;
}

function priorityRank(p: Priority | null): number {
  return p ? PRIORITY_ORDER.indexOf(p) : PRIORITY_ORDER.length;
}

function oldestFirst(a: Issue, b: Issue): number {
  return a.createdAt.localeCompare(b.createdAt) || a.number - b.number;
}

function outcomeWords(i: Issue): string {
  if (i.state !== 'closed') return '';
  if (i.outcome === 'done') return 'Closed as done';
  if (i.outcome === 'wont_do') return `Closed as won't do${i.outcomeReason ? `: ${i.outcomeReason}` : ''}`;
  if (i.outcome === 'duplicate') return `Closed as a duplicate of #${i.duplicateOf}`;
  return 'Closed';
}

function stateWords(i: Issue): string {
  return i.state === 'closed' ? outcomeWords(i) : STATE_WORDS[i.state];
}

function matchesSearch(i: Issue, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const num = q.match(/^#?(\d+)$/);
  if (num && i.number === Number(num[1])) return true;
  const title = i.title.toLowerCase();
  return q
    .replace(/^#/, '')
    .split(/\s+/)
    .every((w) => title.includes(w));
}

export default function App() {
  const [me, setMe] = useState<Person | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [view, setView] = useState<View>('search');
  const [previous, setPrevious] = useState<View>('search');
  const [openNumber, setOpenNumber] = useState<number | null>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    Promise.all([getCurrentUser(), getPeople(), getLabels(), getIssues()])
      .then(([u, ps, ls, is]) => {
        setMe(u);
        setPeople(ps);
        setLabels(ls);
        setIssues(is);
        const start: View = u.role === 'lead' ? 'monday' : u.role === 'engineer' ? 'mine' : 'search';
        setView(start);
        setPrevious(start);
      })
      .catch((e: unknown) => setLoadError(errorText(e)));
  }, []);

  const refresh = useCallback(async () => {
    setIssues(await getIssues());
  }, []);

  const openIssue = useCallback(
    (n: number) => {
      if (view !== 'issue') setPrevious(view);
      setOpenNumber(n);
      setView('issue');
    },
    [view],
  );

  if (loadError) return <p role="alert">Couldn't load issues: {loadError}</p>;
  if (!me) return <p>Loading…</p>;

  const ctx: Ctx = { me, people, labels, issues, refresh, openIssue };
  const team = me.role !== 'support';
  const nav: { id: View; label: string }[] = [
    ...(me.role === 'lead' ? [{ id: 'monday' as View, label: "Monday's view" }] : []),
    ...(team ? [{ id: 'triage' as View, label: 'Triage' }, { id: 'mine' as View, label: 'My issues' }] : []),
    { id: 'search', label: 'Search issues' },
    { id: 'file', label: 'File an issue' },
  ];
  const openOne = issues.find((i) => i.number === openNumber);

  return (
    <div className="app">
      <header className="app-header">
        <p className="app-name">Larkspur issues</p>
        <p className="signed-in">
          Signed in as {me.name} ({me.role === 'support' ? 'support access' : me.role})
        </p>
        <nav aria-label="Main">
          <ul className="nav-list">
            {nav.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className="nav-button"
                  aria-current={view === n.id ? 'page' : undefined}
                  onClick={() => setView(n.id)}
                >
                  {n.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main>
        {view === 'monday' && <MondayView ctx={ctx} />}
        {view === 'triage' && team && <TriageView ctx={ctx} />}
        {view === 'mine' && team && <MineView ctx={ctx} />}
        {view === 'search' && <SearchView ctx={ctx} />}
        {view === 'file' && <FileView ctx={ctx} />}
        {view === 'issue' &&
          (openOne ? (
            <>
              <button type="button" className="back" onClick={() => setView(previous)}>
                Back
              </button>
              <IssueDetail key={openOne.number} ctx={ctx} issue={openOne} inTriage={false} headingLevel={1} />
            </>
          ) : (
            <p>That issue wasn't found.</p>
          ))}
      </main>
    </div>
  );
}

function IssueList({ ctx, issues, extra, empty }: { ctx: Ctx; issues: Issue[]; extra?: (i: Issue) => string; empty: string }) {
  if (issues.length === 0) return <p className="empty">{empty}</p>;
  return (
    <ul className="issue-list">
      {issues.map((i) => (
        <li key={i.number}>
          <button type="button" className="link" onClick={() => ctx.openIssue(i.number)}>
            #{i.number} {i.title}
          </button>
          <span className="meta">
            {' '}
            {[
              stateWords(i),
              i.priority ? PRIORITY_WORDS[i.priority] : 'No priority',
              `Owner: ${personName(ctx.people, i.ownerId)}`,
              extra?.(i),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </li>
      ))}
    </ul>
  );
}

function MondayView({ ctx }: { ctx: Ctx }) {
  const live = ctx.issues.filter((i) => i.state !== 'closed');
  const urgentUnowned = live.filter((i) => i.priority === 'urgent' && !i.ownerId).sort(oldestFirst);
  const urgentOwned = live.filter((i) => i.priority === 'urgent' && i.ownerId).sort(oldestFirst);
  const unowned = live.filter((i) => !i.ownerId && i.priority !== 'urgent').sort(oldestFirst);
  const quiet = live.filter(isGoneQuiet).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  const open = [...live].sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || oldestFirst(a, b));
  return (
    <section>
      <h1>Monday's view</h1>
      <p>Everything that isn't closed: {live.length} issues.</p>
      <section>
        <h2>Urgent with no owner ({urgentUnowned.length})</h2>
        <IssueList ctx={ctx} issues={urgentUnowned} empty="No urgent issue is unowned." />
      </section>
      <section>
        <h2>Urgent ({urgentOwned.length})</h2>
        <IssueList ctx={ctx} issues={urgentOwned} empty="Nothing else is urgent." />
      </section>
      <section>
        <h2>Nobody owns ({unowned.length})</h2>
        <IssueList ctx={ctx} issues={unowned} empty="Every issue has an owner." />
      </section>
      <section>
        <h2>Gone quiet: 14 days or more with no activity ({quiet.length})</h2>
        <IssueList
          ctx={ctx}
          issues={quiet}
          extra={(i) => `Quiet for ${daysSince(i.updatedAt)} days`}
          empty="Nothing owned has gone quiet."
        />
      </section>
      <section>
        <h2>Everything open, most important first ({open.length})</h2>
        <IssueList ctx={ctx} issues={open} empty="Nothing is open." />
      </section>
    </section>
  );
}

function MineView({ ctx }: { ctx: Ctx }) {
  const mine = ctx.issues
    .filter((i) => i.ownerId === ctx.me.id && i.state !== 'closed')
    .sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || oldestFirst(a, b));
  return (
    <section>
      <h1>My issues</h1>
      <p>Issues assigned to {ctx.me.name} that aren't closed.</p>
      <IssueList ctx={ctx} issues={mine} empty="Nothing is assigned to you." />
    </section>
  );
}

function SearchView({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState('');
  const results = useMemo(
    () => ctx.issues.filter((i) => matchesSearch(i, query)).sort((a, b) => b.number - a.number),
    [ctx.issues, query],
  );
  return (
    <section>
      <h1>Search issues</h1>
      <p>Look for an existing issue before filing a new one.</p>
      <label htmlFor="search">Search by words in the title or by number (123 or #123)</label>
      <input id="search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      <p aria-live="polite">
        {results.length} {results.length === 1 ? 'issue' : 'issues'}
      </p>
      <IssueList ctx={ctx} issues={results} empty="No issues match." />
    </section>
  );
}

function FileView({ ctx }: { ctx: Ctx }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const [error, setError] = useState('');
  const [filed, setFiled] = useState<Issue | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Give the issue a title.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const issue = await fileIssue({ title, body, studio: studio.trim() || null });
      setFiled(issue);
      setTitle('');
      setBody('');
      setStudio('');
      await ctx.refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>File an issue</h1>
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="file-title">Title</label>
          <input id="file-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="file-body">What's happening</label>
          <textarea id="file-body" value={body} onChange={(e) => setBody(e.target.value)} rows={4} />
        </div>
        <div className="field">
          <label htmlFor="file-studio">Studio that reported it (leave empty if the team found it)</label>
          <input id="file-studio" value={studio} onChange={(e) => setStudio(e.target.value)} />
        </div>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>
          File issue
        </button>
      </form>
      {filed && (
        <p role="status">
          Filed{' '}
          <button type="button" className="link" onClick={() => ctx.openIssue(filed.number)}>
            #{filed.number} {filed.title}
          </button>
        </p>
      )}
    </section>
  );
}

function TriageView({ ctx }: { ctx: Ctx }) {
  const pile = ctx.issues.filter((i) => i.state === 'new').sort(oldestFirst);
  const [currentNumber, setCurrentNumber] = useState<number | null>(null);
  const found = pile.findIndex((i) => i.number === currentNumber);
  const index = found === -1 ? 0 : found;
  const current = pile[index];

  function nextAfter(n: number): number | null {
    const at = pile.findIndex((i) => i.number === n);
    const next = pile[(at + 1) % pile.length];
    return next && next.number !== n ? next.number : null;
  }

  if (!current) {
    return (
      <section>
        <h1>Triage</h1>
        <p className="empty">Nothing new to triage.</p>
      </section>
    );
  }
  return (
    <section>
      <h1>Triage</h1>
      <p>
        {pile.length} new {pile.length === 1 ? 'issue' : 'issues'}, oldest first. Showing {index + 1} of {pile.length}.
      </p>
      <TriageCard
        key={current.number}
        ctx={ctx}
        issue={current}
        onSkip={() => setCurrentNumber(nextAfter(current.number))}
        onDone={async () => {
          const next = nextAfter(current.number);
          await ctx.refresh();
          setCurrentNumber(next);
        }}
      />
    </section>
  );
}

function TriageCard({
  ctx,
  issue,
  onSkip,
  onDone,
}: {
  ctx: Ctx;
  issue: Issue;
  onSkip: () => void;
  onDone: () => Promise<void>;
}) {
  const [type, setType] = useState<string>(issue.type ?? '');
  const [priority, setPriority] = useState<string>(issue.priority ?? '');
  const [labelId, setLabelId] = useState<string>(issue.labelId ?? '');
  const [ownerId, setOwnerId] = useState<string>(issue.ownerId ?? '');
  const [waiting, setWaiting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const id = `card-${issue.number}`;

  async function accept(e: FormEvent) {
    e.preventDefault();
    if (priority === 'urgent' && !ownerId) {
      setError(URGENT_NEEDS_OWNER);
      return;
    }
    if (!type || !priority || !labelId || !ownerId) {
      setError('Decide the type, priority, part of the app and owner before accepting, or make it wait.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await updateIssue(issue.number, {
        type: type as IssueType,
        priority: priority as Priority,
        labelId,
        ownerId,
      });
      await setState(issue.number, 'open');
      await onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  async function wait(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Say why it should wait.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await setState(issue.number, 'waiting', reason.trim());
      await onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <article className="triage-card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>
        #{issue.number} {issue.title}
      </h2>
      <p className="meta">
        Filed {shortDate(issue.createdAt)} by {personName(ctx.people, issue.filedBy)} ·{' '}
        {issue.studio ? `Reported by ${issue.studio}` : 'Filed by the team'}
      </p>
      {issue.body && <p className="body">{issue.body}</p>}
      <form onSubmit={accept} noValidate>
        <DetailsFields
          ctx={ctx}
          idPrefix={id}
          type={type}
          setType={setType}
          priority={priority}
          setPriority={setPriority}
          labelId={labelId}
          setLabelId={setLabelId}
          ownerId={ownerId}
          setOwnerId={setOwnerId}
        />
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="submit" disabled={busy}>
            Accept
          </button>
          <button type="button" onClick={onSkip} disabled={busy}>
            Skip for now
          </button>
          <button type="button" aria-expanded={waiting} onClick={() => setWaiting(true)} disabled={busy}>
            Wait…
          </button>
        </div>
      </form>
      {waiting && (
        <form onSubmit={wait} noValidate className="wait-form">
          <div className="field">
            <label htmlFor={`${id}-reason`}>Why should it wait? (required)</label>
            <textarea id={`${id}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} required />
          </div>
          <div className="actions">
            <button type="submit" disabled={busy}>
              Make it wait
            </button>
            <button type="button" onClick={() => setWaiting(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </article>
  );
}

function describeEvent(ctx: Ctx, h: HistoryEvent): string {
  const word = (v: string | null): string => {
    if (v === null) return 'nothing';
    if (h.field === 'owner') return personName(ctx.people, v);
    if (h.field === 'label') return labelName(ctx.labels, v);
    if (h.field === 'priority') return PRIORITY_WORDS[v as Priority] ?? v;
    if (h.field === 'type') return TYPE_WORDS[v as IssueType] ?? v;
    if (h.field === 'state') return STATE_WORDS[v as IssueState] ?? v;
    return v;
  };
  const reason = h.reason ? `. Reason: ${h.reason}` : '';
  const fieldName: Record<string, string> = {
    type: 'type',
    priority: 'priority',
    label: 'part of the app',
    owner: 'owner',
    state: 'state',
  };
  switch (h.field) {
    case 'filed':
      return 'filed the issue';
    case 'outcome':
      if (h.to === null) return `cleared the outcome (was ${h.from === 'wont_do' ? "won't do" : h.from})${reason}`;
      if (h.to === 'duplicate') return `closed it as a duplicate of #${h.duplicateOf}`;
      if (h.to === 'wont_do') return `closed it as won't do${reason}`;
      return `closed it as ${h.to}${reason}`;
    case 'state':
      if (h.from === 'closed' && h.to === 'open') return `reopened it${reason}`;
      return `changed state from ${word(h.from)} to ${word(h.to)}${reason}`;
    default:
      return `changed ${fieldName[h.field]} from ${word(h.from)} to ${word(h.to)}${reason}`;
  }
}

function IssueDetail({
  ctx,
  issue,
  inTriage,
  headingLevel,
}: {
  ctx: Ctx;
  issue: Issue;
  inTriage: boolean;
  headingLevel: 1 | 2;
}) {
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const team = ctx.me.role !== 'support';
  const H = headingLevel === 1 ? 'h1' : 'h2';
  const S = headingLevel === 1 ? 'h2' : 'h3';

  // Every change and comment moves updatedAt, so refetch the timeline and comments when it does.
  useEffect(() => {
    let live = true;
    Promise.all([getHistory(issue.number), getComments(issue.number)])
      .then(([h, c]) => {
        if (!live) return;
        setHistory(h);
        setComments(c);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [issue.number, issue.updatedAt]);

  const changed = ctx.refresh;

  const duplicates = ctx.issues.filter((i) => i.duplicateOf === issue.number && i.outcome === 'duplicate');
  const original = issue.duplicateOf ? ctx.issues.find((i) => i.number === issue.duplicateOf) : undefined;
  const timeline = [...history].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <article className="issue-detail">
      <H>
        #{issue.number} {issue.title}
      </H>
      <dl className="facts">
        <dt>State</dt>
        <dd>{stateWords(issue)}</dd>
        {issue.state === 'waiting' && (
          <>
            <dt>Waiting because</dt>
            <dd>{issue.waitingReason ?? 'No reason recorded'}</dd>
          </>
        )}
        <dt>Type</dt>
        <dd>{issue.type ? TYPE_WORDS[issue.type] : 'Not decided'}</dd>
        <dt>Priority</dt>
        <dd>{issue.priority ? PRIORITY_WORDS[issue.priority] : 'Not decided'}</dd>
        <dt>Part of the app</dt>
        <dd>{labelName(ctx.labels, issue.labelId)}</dd>
        <dt>Owner</dt>
        <dd>{personName(ctx.people, issue.ownerId)}</dd>
        <dt>Filed by</dt>
        <dd>
          {personName(ctx.people, issue.filedBy)} on {shortDate(issue.createdAt)}
        </dd>
        <dt>Studio</dt>
        <dd>{issue.studio ?? 'Filed by the team'}</dd>
        <dt>Last activity</dt>
        <dd>
          {shortDate(issue.updatedAt)} ({daysSince(issue.updatedAt)} days ago)
        </dd>
      </dl>
      {issue.body && <p className="body">{issue.body}</p>}
      {original && (
        <p>
          Duplicate of{' '}
          <button type="button" className="link" onClick={() => ctx.openIssue(original.number)}>
            #{original.number} {original.title}
          </button>
        </p>
      )}
      {duplicates.length > 0 && (
        <section>
          <S>Also reported as</S>
          <ul>
            {duplicates.map((d) => (
              <li key={d.number}>
                <button type="button" className="link" onClick={() => ctx.openIssue(d.number)}>
                  #{d.number} {d.title}
                </button>{' '}
                ({d.studio ? `reported by ${d.studio}` : `filed by ${personName(ctx.people, d.filedBy)}`})
              </li>
            ))}
          </ul>
        </section>
      )}

      {team && issue.state !== 'closed' && (
        <section>
          <S>Decide the details</S>
          <DetailsForm key={issue.number} ctx={ctx} issue={issue} inTriage={inTriage} onChanged={changed} />
        </section>
      )}
      {team && issue.state !== 'closed' && (
        <section>
          <S>Change state</S>
          <StateForm key={`${issue.number}-${issue.state}`} issue={issue} onChanged={changed} />
        </section>
      )}
      {team && issue.state !== 'closed' && (
        <section>
          <S>Close</S>
          <CloseForm key={issue.number} ctx={ctx} issue={issue} onChanged={changed} />
        </section>
      )}
      {issue.state === 'closed' && (
        <section>
          <S>Reopen</S>
          <ReopenForm key={issue.number} ctx={ctx} issue={issue} onChanged={changed} />
        </section>
      )}

      <section>
        <S>Timeline</S>
        <ol className="timeline">
          {timeline.map((h) => (
            <li key={h.id}>
              <time dateTime={h.at}>{dateTime(h.at)}</time> {personName(ctx.people, h.by)} {describeEvent(ctx, h)}
            </li>
          ))}
        </ol>
      </section>

      <section>
        <S>Comments</S>
        {comments.length === 0 ? (
          <p className="empty">No comments yet.</p>
        ) : (
          <ul className="comments">
            {[...comments]
              .sort((a, b) => a.at.localeCompare(b.at))
              .map((c) => (
                <li key={c.id}>
                  <p className="meta">
                    {personName(ctx.people, c.by)}, <time dateTime={c.at}>{dateTime(c.at)}</time>
                  </p>
                  <p>{c.body}</p>
                </li>
              ))}
          </ul>
        )}
        <CommentForm key={issue.number} issue={issue} onChanged={changed} />
      </section>
    </article>
  );
}

function DetailsFields({
  ctx,
  idPrefix,
  type,
  setType,
  priority,
  setPriority,
  labelId,
  setLabelId,
  ownerId,
  setOwnerId,
}: {
  ctx: Ctx;
  idPrefix: string;
  type: string;
  setType: (v: string) => void;
  priority: string;
  setPriority: (v: string) => void;
  labelId: string;
  setLabelId: (v: string) => void;
  ownerId: string;
  setOwnerId: (v: string) => void;
}) {
  const owners = ctx.people.filter((p) => p.role !== 'support');
  return (
    <div className="fields-grid">
      <div className="field">
        <label htmlFor={`${idPrefix}-type`}>Type</label>
        <select id={`${idPrefix}-type`} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Not decided</option>
          <option value="bug">Bug</option>
          <option value="request">Request</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-priority`}>Priority</label>
        <select id={`${idPrefix}-priority`} value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">Not decided</option>
          {PRIORITY_ORDER.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_WORDS[p]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-label`}>Part of the app</label>
        <select id={`${idPrefix}-label`} value={labelId} onChange={(e) => setLabelId(e.target.value)}>
          <option value="">Not decided</option>
          {ctx.labels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-owner`}>Owner</label>
        <select id={`${idPrefix}-owner`} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
          <option value="">Nobody yet</option>
          {owners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function DetailsForm({
  ctx,
  issue,
  inTriage,
  onChanged,
}: {
  ctx: Ctx;
  issue: Issue;
  inTriage: boolean;
  onChanged: () => Promise<void>;
}) {
  const [type, setType] = useState<string>(issue.type ?? '');
  const [priority, setPriority] = useState<string>(issue.priority ?? '');
  const [labelId, setLabelId] = useState<string>(issue.labelId ?? '');
  const [ownerId, setOwnerId] = useState<string>(issue.ownerId ?? '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setMessage('');
    if (priority === 'urgent' && !ownerId) {
      setError(URGENT_NEEDS_OWNER);
      return;
    }
    setError('');
    setBusy(true);
    try {
      await updateIssue(issue.number, {
        type: (type || null) as IssueType | null,
        priority: (priority || null) as Priority | null,
        labelId: labelId || null,
        ownerId: ownerId || null,
      });
      await onChanged();
      setMessage('Saved.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <DetailsFields
        ctx={ctx}
        idPrefix={`details-${issue.number}${inTriage ? '-triage' : ''}`}
        type={type}
        setType={setType}
        priority={priority}
        setPriority={setPriority}
        labelId={labelId}
        setLabelId={setLabelId}
        ownerId={ownerId}
        setOwnerId={setOwnerId}
      />
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <button type="submit" disabled={busy}>
        Save details
      </button>
    </form>
  );
}

function StateForm({ issue, onChanged }: { issue: Issue; onChanged: () => Promise<void> }) {
  const options: Array<'open' | 'in_progress' | 'waiting'> = issue.state === 'new' ? ['waiting'] : (['open', 'in_progress', 'waiting'] as const).filter((s) => s !== issue.state);
  const [to, setTo] = useState<string>(options[0] ?? '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function apply(e: FormEvent) {
    e.preventDefault();
    if (!to) return;
    if (to === 'waiting' && !reason.trim()) {
      setError('Say why it is waiting.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await setState(issue.number, to as 'open' | 'in_progress' | 'waiting', to === 'waiting' ? reason.trim() : undefined);
      await onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (options.length === 0) return <p>No other state is available.</p>;
  const id = `state-${issue.number}`;
  return (
    <form onSubmit={apply} noValidate>
      <p>Now: {STATE_WORDS[issue.state]}</p>
      <div className="field">
        <label htmlFor={id}>Move to</label>
        <select id={id} value={to} onChange={(e) => setTo(e.target.value)}>
          {options.map((s) => (
            <option key={s} value={s}>
              {STATE_WORDS[s]}
            </option>
          ))}
        </select>
      </div>
      {to === 'waiting' && (
        <div className="field">
          <label htmlFor={`${id}-reason`}>Why is it waiting? (required)</label>
          <textarea id={`${id}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} required />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        Change state
      </button>
    </form>
  );
}

function CloseForm({ ctx, issue, onChanged }: { ctx: Ctx; issue: Issue; onChanged: () => Promise<void> }) {
  const [outcome, setOutcome] = useState<'done' | 'wont_do' | 'duplicate'>('done');
  const [reason, setReason] = useState('');
  const [dup, setDup] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const id = `close-${issue.number}`;

  async function close(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (outcome === 'wont_do') {
        if (!reason.trim()) {
          setError("Say why it won't be done.");
          return;
        }
        setBusy(true);
        await closeIssue(issue.number, { outcome: 'wont_do', reason: reason.trim() });
      } else if (outcome === 'duplicate') {
        const m = dup.trim().match(/^#?(\d+)$/);
        const n = m ? Number(m[1]) : NaN;
        if (!m || !ctx.issues.some((i) => i.number === n)) {
          setError('Give the number of the original issue, like 123 or #123.');
          return;
        }
        if (n === issue.number) {
          setError("An issue can't be a duplicate of itself.");
          return;
        }
        setBusy(true);
        await closeIssue(issue.number, { outcome: 'duplicate', duplicateOf: n });
      } else {
        setBusy(true);
        await closeIssue(issue.number, { outcome: 'done' });
      }
      await onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={close} noValidate>
      <fieldset>
        <legend>Outcome</legend>
        <div>
          <input id={`${id}-done`} type="radio" name={id} checked={outcome === 'done'} onChange={() => setOutcome('done')} />
          <label htmlFor={`${id}-done`}>Done</label>
        </div>
        <div>
          <input
            id={`${id}-wont`}
            type="radio"
            name={id}
            checked={outcome === 'wont_do'}
            onChange={() => setOutcome('wont_do')}
          />
          <label htmlFor={`${id}-wont`}>Won't do</label>
        </div>
        <div>
          <input
            id={`${id}-dup`}
            type="radio"
            name={id}
            checked={outcome === 'duplicate'}
            onChange={() => setOutcome('duplicate')}
          />
          <label htmlFor={`${id}-dup`}>Duplicate of another issue</label>
        </div>
      </fieldset>
      {outcome === 'wont_do' && (
        <div className="field">
          <label htmlFor={`${id}-reason`}>Why won't it be done? (required)</label>
          <textarea id={`${id}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} required />
        </div>
      )}
      {outcome === 'duplicate' && (
        <div className="field">
          <label htmlFor={`${id}-original`}>Number of the original issue (required)</label>
          <input id={`${id}-original`} value={dup} onChange={(e) => setDup(e.target.value)} required />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        Close issue
      </button>
    </form>
  );
}

function ReopenForm({ ctx, issue, onChanged }: { ctx: Ctx; issue: Issue; onChanged: () => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const id = `reopen-${issue.number}`;

  async function reopen(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Say why it is being reopened.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await reopenIssue(issue.number, reason.trim());
      await onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={reopen} noValidate>
      <p>
        It goes back to {issue.ownerId ? personName(ctx.people, issue.ownerId) : 'triage'}, who decides whether to handle it
        or send it back to triage.
      </p>
      <div className="field">
        <label htmlFor={`${id}-reason`}>Why is it being reopened? (required)</label>
        <textarea id={`${id}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} required />
      </div>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        Reopen issue
      </button>
    </form>
  );
}

function CommentForm({ issue, onChanged }: { issue: Issue; onChanged: () => Promise<void> }) {
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const id = `comment-${issue.number}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) {
      setError('Write a comment first.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await addComment(issue.number, body.trim());
      setBody('');
      await onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={id}>Add a comment</label>
        <textarea id={id} value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
      </div>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        Add comment
      </button>
    </form>
  );
}
