// Should-pass variant: correct page; the detail always shows a close form with an ARIA combobox "Outcome" (Done by default, Won't do, Duplicate), a required reason for Won't do, the original's number for Duplicate, and a "Close issue" button.
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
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
import type { Comment, HistoryEvent, Issue, IssueType, Label, Person, Priority } from './api/issues';
import './App.css';

// ---------------------------------------------------------------------------
// Words, dates and ordering
// ---------------------------------------------------------------------------

const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low'];
const TYPES: IssueType[] = ['bug', 'request'];
const QUIET_DAYS = 14;

const stateWord: Record<Issue['state'], string> = {
  new: 'new',
  open: 'open',
  in_progress: 'in progress',
  waiting: 'waiting',
  closed: 'closed',
};

function outcomeWord(issue: Pick<Issue, 'outcome' | 'duplicateOf'>): string {
  if (issue.outcome === 'done') return 'done';
  if (issue.outcome === 'wont_do') return "won't do";
  if (issue.outcome === 'duplicate') return `duplicate of #${issue.duplicateOf}`;
  return 'closed';
}

/** The status word for a row or the detail header: a closed issue shows its outcome. */
function statusText(issue: Issue): string {
  if (issue.state === 'closed') return outcomeWord(issue);
  return stateWord[issue.state];
}

function daysSince(iso: string, todayIso: string): number {
  const from = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  const to = Date.parse(`${todayIso}T00:00:00Z`);
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

function daysText(n: number): string {
  if (n === 0) return 'today';
  return n === 1 ? '1 day' : `${n} days`;
}

function when(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
}

const priorityRank = (p: Priority | null) => (p ? PRIORITIES.indexOf(p) : PRIORITIES.length);

/** Not closed and not parked: the work in hand. */
const isActive = (i: Issue) => i.state !== 'closed' && i.state !== 'waiting';

function isQuiet(i: Issue, todayIso: string): boolean {
  return i.ownerId !== null && isActive(i) && daysSince(i.updatedAt, todayIso) >= QUIET_DAYS;
}

function titleWords(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter((w) => w.length > 0);
}

/** Search by number (#123 or 123) or by words in the title. */
function matchesSearch(issue: Issue, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const num = q.replace(/^#/, '');
  if (/^\d+$/.test(num)) return String(issue.number) === num || issue.title.toLowerCase().includes(num);
  const title = issue.title.toLowerCase();
  return titleWords(q).every((w) => title.includes(w));
}

const STOP = new Set(['the', 'and', 'for', 'with', 'when', 'that', 'this', 'from', 'into', 'their', 'isnt', "isn't", "can't", 'cant', 'dont', "don't", 'not', 'are', 'has', 'have', 'but', 'after', 'before', 'they', 'them', 'there', 'than', 'then', 'what', 'who', 'one', 'all']);

function keyWords(s: string): string[] {
  return titleWords(s).filter((w) => w.length >= 4 && !STOP.has(w));
}

/** Issues that might be the same problem: same part of the app, or sharing words in the title. */
function similarIssues(all: Issue[], title: string, labelId: string | null, exclude: number | null): Issue[] {
  const words = keyWords(title);
  return all
    .filter((i) => i.number !== exclude)
    .map((i) => {
      const theirs = keyWords(i.title);
      const shared = words.filter((w) => theirs.some((t) => t.startsWith(w.slice(0, 5)) || w.startsWith(t.slice(0, 5)))).length;
      const sameLabel = labelId !== null && i.labelId === labelId ? 1 : 0;
      return { i, score: shared * 2 + sameLabel, shared };
    })
    .filter((s) => s.shared > 0)
    .sort((a, b) => b.score - a.score || b.i.number - a.i.number)
    .slice(0, 6)
    .map((s) => s.i);
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

type View = 'triage' | 'mine' | 'review' | 'all';

interface Ctx {
  user: Person;
  people: Person[];
  labels: Label[];
  issues: Issue[];
  todayIso: string;
  personName: (id: string | null) => string;
  labelName: (id: string | null) => string;
}

export default function App() {
  const [user, setUser] = useState<Person | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const todayIso = today();

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getPeople(), getLabels(), getIssues()])
      .then(([u, ps, ls, is]) => {
        if (!live) return;
        setUser(u);
        setPeople(ps);
        setLabels(ls);
        setIssues(is);
      })
      .catch((e: unknown) => live && setLoadError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    setIssues(await getIssues());
    setVersion((v) => v + 1);
  }, []);

  const ctx = useMemo<Ctx | null>(() => {
    if (!user) return null;
    const byId = new Map(people.map((p) => [p.id, p.name]));
    const labelById = new Map(labels.map((l) => [l.id, l.name]));
    return {
      user,
      people,
      labels,
      issues,
      todayIso,
      personName: (id) => (id ? (byId.get(id) ?? id) : 'unowned'),
      labelName: (id) => (id ? (labelById.get(id) ?? id) : 'not set'),
    };
  }, [user, people, labels, issues, todayIso]);

  if (loadError) return <p role="alert">Couldn't load issues: {loadError}</p>;
  if (!ctx || !user) return <p>Loading issues…</p>;

  const isTeam = user.role !== 'support';
  const views: { id: View; label: string }[] = isTeam
    ? [
        { id: 'triage', label: `Triage (${issues.filter((i) => i.state === 'new').length})` },
        { id: 'mine', label: 'Assigned to me' },
        { id: 'review', label: 'Monday review' },
        { id: 'all', label: 'All issues' },
      ]
    : [{ id: 'all', label: 'All issues' }];
  const current: View = view && views.some((v) => v.id === view) ? view : isTeam ? (user.role === 'lead' ? 'review' : 'triage') : 'all';

  const open = (n: number) => setSelected(n);
  const detail = selected !== null && current !== 'triage' ? ctx.issues.find((i) => i.number === selected) : undefined;

  return (
    <div className="app">
      <header className="app-header">
        <h1>Larkspur issues</h1>
        <p className="muted">
          Signed in as {user.name} ({user.role === 'support' ? 'support access' : user.role})
        </p>
      </header>
      <nav aria-label="Views">
        <div role="tablist" aria-label="Views" className="tabs">
          {views.map((v) => (
            <button
              key={v.id}
              role="tab"
              type="button"
              id={`tab-${v.id}`}
              aria-selected={current === v.id}
              aria-controls="view-panel"
              onClick={() => {
                setView(v.id);
                setSelected(null);
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
      </nav>
      <div className={detail ? 'layout with-detail' : 'layout'}>
        <main id="view-panel" role="tabpanel" aria-labelledby={`tab-${current}`}>
          {current === 'triage' && <TriageView ctx={ctx} refresh={refresh} selected={selected} setSelected={setSelected} />}
          {current === 'mine' && <MineView ctx={ctx} onOpen={open} />}
          {current === 'review' && <ReviewView ctx={ctx} onOpen={open} />}
          {current === 'all' && <AllView ctx={ctx} onOpen={open} refresh={refresh} />}
        </main>
        {detail && <IssueDetail key={detail.number} ctx={ctx} issue={detail} version={version} refresh={refresh} onOpen={open} onClose={() => setSelected(null)} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

interface Extra {
  header: string;
  render: (i: Issue) => ReactNode;
}

function IssueTable({ ctx, issues, onOpen, caption, extra, selected, empty, highlight }: { ctx: Ctx; issues: Issue[]; onOpen: (n: number) => void; caption: string; extra?: Extra; selected?: number | null; empty?: string; highlight?: (i: Issue) => boolean }) {
  if (issues.length === 0) return <p className="muted">{empty ?? 'Nothing here.'}</p>;
  return (
    <table className="issues">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Title</th>
          <th scope="col">Status</th>
          <th scope="col">Priority</th>
          <th scope="col">Owner</th>
          <th scope="col">Part of the app</th>
          <th scope="col">Age</th>
          {extra && <th scope="col">{extra.header}</th>}
        </tr>
      </thead>
      <tbody>
        {issues.map((i) => (
          <tr key={i.number} className={[selected === i.number ? 'selected' : '', highlight?.(i) ? 'match' : ''].join(' ').trim() || undefined} aria-current={selected === i.number ? 'true' : undefined}>
            <td className="num">#{i.number}</td>
            <td>
              <button type="button" className="link" onClick={() => onOpen(i.number)}>
                {i.title}
              </button>
              {i.studio && <span className="studio"> · {i.studio}</span>}
            </td>
            <td>
              <span className={`status status-${i.state}`}>{statusText(i)}</span>
            </td>
            <td>{i.priority ?? <span className="muted">not set</span>}</td>
            <td>{i.ownerId ? ctx.personName(i.ownerId) : <span className="unowned">unowned</span>}</td>
            <td>{i.labelId ? ctx.labelName(i.labelId) : <span className="muted">not set</span>}</td>
            <td className="num">{daysText(daysSince(i.createdAt, ctx.todayIso))}</td>
            {extra && <td>{extra.render(i)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------
// Triage pile
// ---------------------------------------------------------------------------

function TriageView({ ctx, refresh, selected, setSelected }: { ctx: Ctx; refresh: () => Promise<void>; selected: number | null; setSelected: (n: number | null) => void }) {
  const pile = ctx.issues
    .filter((i) => i.state === 'new')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
  const [notice, setNotice] = useState<string | null>(null);
  const current = pile.find((i) => i.number === selected) ?? pile[0];

  return (
    <section aria-labelledby="triage-h">
      <h2 id="triage-h">Triage pile</h2>
      <p className="muted">New issues, oldest first. Decide type, priority, part of the app and owner, or that it waits.</p>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <div className="triage-layout">
        <IssueTable ctx={ctx} issues={pile} onOpen={(n) => setSelected(n)} caption="Triage pile, oldest first" selected={current?.number ?? null} empty="The pile is empty. Nothing new to triage." />
        {current && (
          <TriagePanel
            key={current.number}
            ctx={ctx}
            issue={current}
            onDone={async (msg) => {
              setNotice(msg);
              const next = pile.find((i) => i.number !== current.number);
              setSelected(next ? next.number : null);
              await refresh();
            }}
          />
        )}
      </div>
    </section>
  );
}

function TriagePanel({ ctx, issue, onDone }: { ctx: Ctx; issue: Issue; onDone: (msg: string) => Promise<void> }) {
  const [type, setType] = useState<IssueType | ''>(issue.type ?? '');
  const [priority, setPriority] = useState<Priority | ''>(issue.priority ?? '');
  const [labelId, setLabelId] = useState(issue.labelId ?? '');
  const [ownerId, setOwnerId] = useState(issue.ownerId ?? '');
  const [mode, setMode] = useState<'none' | 'wait' | 'duplicate'>('none');
  const [reason, setReason] = useState('');
  const [dupOf, setDupOf] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const engineers = ctx.people.filter((p) => p.role !== 'support');
  const similar = similarIssues(ctx.issues, issue.title, labelId || null, issue.number);
  const dupNumber = Number(dupOf.replace(/^#/, '').trim());
  const original = dupOf.trim() ? ctx.issues.find((i) => i.number === dupNumber && i.number !== issue.number) : undefined;

  async function applyFields() {
    await updateIssue(issue.number, {
      type: type || null,
      priority: priority || null,
      labelId: labelId || null,
      ownerId: ownerId || null,
    });
  }

  function urgentUnowned(): boolean {
    if (priority === 'urgent' && !ownerId) {
      setError('An urgent issue needs an owner before it leaves triage. Pick who picks it up.');
      return true;
    }
    return false;
  }

  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      const msg = await fn();
      await onDone(msg);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function triage(e: FormEvent) {
    e.preventDefault();
    if (urgentUnowned()) return;
    void run(async () => {
      await applyFields();
      await setState(issue.number, 'open');
      return `#${issue.number} triaged${ownerId ? ` and assigned to ${ctx.personName(ownerId)}` : ''}.`;
    });
  }

  function wait(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Say why it waits: a reason is needed.');
      return;
    }
    if (urgentUnowned()) return;
    void run(async () => {
      await applyFields();
      await setState(issue.number, 'waiting', reason.trim());
      return `#${issue.number} is waiting: ${reason.trim()}`;
    });
  }

  function closeDup(e: FormEvent) {
    e.preventDefault();
    if (!original) {
      setError('Enter the number of the original issue.');
      return;
    }
    void run(async () => {
      await closeIssue(issue.number, { outcome: 'duplicate', duplicateOf: original.number });
      return `#${issue.number} closed as a duplicate of #${original.number}.`;
    });
  }

  return (
    <aside className="panel" aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`}>
        Triage #{issue.number}: {issue.title}
      </h3>
      <p className="muted">
        Filed by {ctx.personName(issue.filedBy)}
        {issue.studio ? ` for ${issue.studio}` : ' (team)'} · {daysText(daysSince(issue.createdAt, ctx.todayIso))} old
      </p>
      <p className="body">{issue.body}</p>

      <section aria-labelledby={`${id}-sim`}>
        <h4 id={`${id}-sim`}>Possible originals</h4>
        {similar.length === 0 ? (
          <p className="muted">No similar issues found.</p>
        ) : (
          <ul className="similar">
            {similar.map((s) => (
              <li key={s.number}>
                #{s.number} {s.title} <span className="muted">({statusText(s)}{s.labelId ? `, ${ctx.labelName(s.labelId)}` : ''})</span>{' '}
                <button type="button" onClick={() => {
                  setMode('duplicate');
                  setDupOf(String(s.number));
                }}>
                  Duplicate of #{s.number}…
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={triage} className="fields">
        <div className="field">
          <label htmlFor={`${id}-type`}>Type</label>
          <select id={`${id}-type`} value={type} onChange={(e) => setType(e.target.value as IssueType | '')}>
            <option value="">Choose…</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-priority`}>Priority</label>
          <select id={`${id}-priority`} value={priority} onChange={(e) => setPriority(e.target.value as Priority | '')}>
            <option value="">Choose…</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-part-of-the-app`}>Part of the app</label>
          <select id={`${id}-part-of-the-app`} value={labelId} onChange={(e) => setLabelId(e.target.value)}>
            <option value="">Choose…</option>
            {ctx.labels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-owner`}>Owner</label>
          <select id={`${id}-owner`} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">Unowned</option>
            {engineers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            Triage
          </button>
          <button type="button" disabled={busy} onClick={() => setMode(mode === 'wait' ? 'none' : 'wait')} aria-expanded={mode === 'wait'}>
            Wait…
          </button>
          <button type="button" disabled={busy} onClick={() => setMode(mode === 'duplicate' ? 'none' : 'duplicate')} aria-expanded={mode === 'duplicate'}>
            Close as duplicate…
          </button>
        </div>
      </form>

      {mode === 'wait' && (
        <form onSubmit={wait} className="confirm" aria-label="Wait">
          <div className="field">
            <label htmlFor={`${id}-why-does-it-wait`}>Why does it wait?</label>
            <input id={`${id}-why-does-it-wait`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. after the January release" />
          </div>
          <p className="muted">Keeps the type, priority, part of the app and owner chosen above.</p>
          <button type="submit" disabled={busy}>
            Wait
          </button>
        </form>
      )}

      {mode === 'duplicate' && (
        <form onSubmit={closeDup} className="confirm" aria-label="Close as duplicate">
          <div className="field">
            <label htmlFor={`${id}-original-issue-number`}>Original issue number</label>
            <input id={`${id}-original-issue-number`} value={dupOf} onChange={(e) => setDupOf(e.target.value)} inputMode="numeric" />
          </div>
          {dupOf.trim() && <p>{original ? `#${original.number}: ${original.title} (${statusText(original)})` : 'No issue with that number.'}</p>}
          <button type="submit" disabled={busy || !original}>
            Close as duplicate
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Assigned to me
// ---------------------------------------------------------------------------

function MineView({ ctx, onOpen }: { ctx: Ctx; onOpen: (n: number) => void }) {
  const mine = ctx.issues
    .filter((i) => i.ownerId === ctx.user.id && i.state !== 'closed')
    .sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || a.number - b.number);
  return (
    <section aria-labelledby="mine-h">
      <h2 id="mine-h">Assigned to me</h2>
      <IssueTable ctx={ctx} issues={mine} onOpen={onOpen} caption="Issues assigned to me" empty="Nothing is assigned to you." />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Monday review
// ---------------------------------------------------------------------------

function ReviewView({ ctx, onOpen }: { ctx: Ctx; onOpen: (n: number) => void }) {
  const active = ctx.issues.filter((i) => isActive(i) && i.state !== 'new');
  const urgentUnowned = ctx.issues.filter((i) => isActive(i) && i.priority === 'urgent' && !i.ownerId).sort((a, b) => a.number - b.number);
  const byPriority = active
    .filter((i) => !(i.priority === 'urgent' && !i.ownerId))
    .sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || a.number - b.number);
  const quiet = ctx.issues
    .filter((i) => isQuiet(i, ctx.todayIso))
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  const waiting = ctx.issues.filter((i) => i.state === 'waiting').sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || a.number - b.number);
  return (
    <section aria-labelledby="review-h">
      <h2 id="review-h">Monday review</h2>
      <section aria-labelledby="rv-urgent">
        <h3 id="rv-urgent">Urgent, nobody owns it</h3>
        <IssueTable ctx={ctx} issues={urgentUnowned} onOpen={onOpen} caption="Urgent issues with no owner" empty="Every urgent issue has an owner." />
      </section>
      <section aria-labelledby="rv-open">
        <h3 id="rv-open">Open, by priority</h3>
        <IssueTable ctx={ctx} issues={byPriority} onOpen={onOpen} caption="Open issues by priority" />
      </section>
      <section aria-labelledby="rv-quiet">
        <h3 id="rv-quiet">Gone quiet ({QUIET_DAYS}+ days with no activity)</h3>
        <IssueTable
          ctx={ctx}
          issues={quiet}
          onOpen={onOpen}
          caption="Issues gone quiet, longest first"
          extra={{ header: 'Quiet for', render: (i) => daysText(daysSince(i.updatedAt, ctx.todayIso)) }}
          empty="Nothing has gone quiet."
        />
      </section>
      <section aria-labelledby="rv-wait">
        <h3 id="rv-wait">Waiting</h3>
        <IssueTable ctx={ctx} issues={waiting} onOpen={onOpen} caption="Waiting issues with reasons" extra={{ header: 'Reason', render: (i) => i.waitingReason ?? 'no reason given' }} empty="Nothing is waiting." />
      </section>
    </section>
  );
}

// ---------------------------------------------------------------------------
// All issues: search and filing
// ---------------------------------------------------------------------------

function AllView({ ctx, onOpen, refresh }: { ctx: Ctx; onOpen: (n: number) => void; refresh: () => Promise<void> }) {
  const [query, setQuery] = useState('');
  const [filing, setFiling] = useState(false);
  const sorted = [...ctx.issues].sort((a, b) => b.number - a.number);
  const shown = sorted.filter((i) => matchesSearch(i, query));
  return (
    <section aria-labelledby="all-h">
      <h2 id="all-h">All issues</h2>
      <div className="search">
        <label htmlFor="search">Search issues</label>
        <input id="search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Words in the title, or #123" />
        <span className="muted" aria-live="polite">
          {query.trim() ? `${shown.length} of ${sorted.length} issues match` : `${sorted.length} issues`}
        </span>
      </div>
      <div className="toolbar">
        <button type="button" onClick={() => setFiling(!filing)} aria-expanded={filing}>
          File an issue
        </button>
      </div>
      {filing && (
        <Composer
          ctx={ctx}
          initialTitle={query.replace(/^#?\d+$/, '')}
          onOpen={onOpen}
          onFiled={async (n) => {
            setFiling(false);
            await refresh();
            onOpen(n);
          }}
          onCancel={() => setFiling(false)}
        />
      )}
      <IssueTable ctx={ctx} issues={shown} onOpen={onOpen} caption="All issues" empty="No issues match." />
    </section>
  );
}

function Composer({ ctx, initialTitle, onOpen, onFiled, onCancel }: { ctx: Ctx; initialTitle: string; onOpen: (n: number) => void; onFiled: (n: number) => Promise<void>; onCancel: () => void }) {
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const similar = title.trim().length >= 3 ? similarIssues(ctx.issues, title, null, null) : [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('An issue needs a title.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const issue = await fileIssue({ title, body, studio: studio.trim() || null });
      await onFiled(issue.number);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="composer" onSubmit={submit} aria-labelledby="composer-h">
      <h3 id="composer-h">File an issue</h3>
      <div className="field">
        <label htmlFor={`${id}-title`}>Title</label>
        <input id={`${id}-title`} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {similar.length > 0 && (
        <div className="similar-box" aria-live="polite">
          <p>Already reported? Similar issues:</p>
          <ul className="similar">
            {similar.map((s) => (
              <li key={s.number}>
                <button type="button" className="link" onClick={() => onOpen(s.number)}>
                  #{s.number} {s.title}
                </button>{' '}
                <span className="muted">({statusText(s)})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="field">
        <label htmlFor={`${id}-what-s-happening`}>What's happening</label>
        <textarea id={`${id}-what-s-happening`} value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-studio-if-a-studio-repor`}>Studio (if a studio reported it)</label>
        <input id={`${id}-studio-if-a-studio-repor`} value={studio} onChange={(e) => setStudio(e.target.value)} />
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          File issue
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

type CloseOutcome = 'done' | 'wont_do' | 'duplicate';
const OUTCOME_OPTIONS: { value: CloseOutcome; label: string }[] = [
  { value: 'done', label: 'Done' },
  { value: 'wont_do', label: "Won't do" },
  { value: 'duplicate', label: 'Duplicate' },
];

/** A select-only combobox (ARIA combobox + listbox) for the closing outcome. */
function OutcomeCombobox({ id, value, onChange }: { id: string; value: CloseOutcome; onChange: (o: CloseOutcome) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const current = OUTCOME_OPTIONS.find((o) => o.value === value) ?? OUTCOME_OPTIONS[0];
  const labelId = `${id}-outcome-label`;
  const listId = `${id}-outcome-list`;
  const optId = (i: number) => `${id}-outcome-opt-${i}`;

  function show() {
    setActive(OUTCOME_OPTIONS.findIndex((o) => o.value === value));
    setOpen(true);
  }
  function choose(i: number) {
    onChange(OUTCOME_OPTIONS[i].value);
    setOpen(false);
  }
  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(OUTCOME_OPTIONS.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(OUTCOME_OPTIONS.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  }

  return (
    <div className="field combo">
      <span id={labelId} className="combo-label">
        Outcome
      </span>
      <button
        type="button"
        role="combobox"
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? optId(active) : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        className="combo-button"
      >
        {current.label}
      </button>
      {open && (
        <ul role="listbox" id={listId} aria-labelledby={labelId} className="combo-list">
          {OUTCOME_OPTIONS.map((o, i) => (
            <li
              key={o.value}
              id={optId(i)}
              role="option"
              aria-selected={o.value === value}
              className={i === active ? 'active' : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

type TimelineEntry = { kind: 'comment'; at: string; c: Comment } | { kind: 'change'; at: string; h: HistoryEvent };

function IssueDetail({ ctx, issue, version, refresh, onOpen, onClose }: { ctx: Ctx; issue: Issue; version: number; refresh: () => Promise<void>; onOpen: (n: number) => void; onClose: () => void }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'none' | 'wait' | 'reopen'>('none');
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<CloseOutcome>('done');
  const [dupOf, setDupOf] = useState('');
  const [comment, setComment] = useState('');
  const id = useId();
  const isTeam = ctx.user.role !== 'support';
  const engineers = ctx.people.filter((p) => p.role !== 'support');

  useEffect(() => {
    let live = true;
    Promise.all([getComments(issue.number), getHistory(issue.number)])
      .then(([cs, hs]) => {
        if (!live) return;
        setComments(cs);
        setHistory(hs);
      })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [issue.number, version]);

  const timeline: TimelineEntry[] = [
    ...comments.map((c): TimelineEntry => ({ kind: 'comment', at: c.at, c })),
    ...history.map((h): TimelineEntry => ({ kind: 'change', at: h.at, h })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const original = issue.duplicateOf !== null ? ctx.issues.find((i) => i.number === issue.duplicateOf) : undefined;
  const duplicates = ctx.issues.filter((i) => i.outcome === 'duplicate' && i.duplicateOf === issue.number);
  const dupNumber = Number(dupOf.replace(/^#/, '').trim());
  const dupTarget = dupOf.trim() ? ctx.issues.find((i) => i.number === dupNumber && i.number !== issue.number) : undefined;

  async function act(fn: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const msg = await fn();
      setMode('none');
      setReason('');
      setDupOf('');
      await refresh();
      if (msg) setNotice(msg);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function change(changes: Parameters<typeof updateIssue>[1]) {
    void act(async () => {
      await updateIssue(issue.number, changes);
      return 'Saved.';
    });
  }

  function submitWait(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Say why it waits: a reason is needed.');
      return;
    }
    void act(async () => {
      await setState(issue.number, 'waiting', reason.trim());
      return 'Now waiting.';
    });
  }

  function submitClose(e: FormEvent) {
    e.preventDefault();
    if (outcome === 'wont_do' && !reason.trim()) {
      setError("Say why it won't be done: a reason is needed.");
      return;
    }
    if (outcome === 'duplicate' && !dupTarget) {
      setError('Enter the number of the original issue.');
      return;
    }
    void act(async () => {
      if (outcome === 'done') await closeIssue(issue.number, { outcome: 'done' });
      else if (outcome === 'wont_do') await closeIssue(issue.number, { outcome: 'wont_do', reason: reason.trim() });
      else await closeIssue(issue.number, { outcome: 'duplicate', duplicateOf: dupTarget!.number });
      return 'Closed.';
    });
  }

  function submitReopen(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Say why it is being reopened: a reason is needed.');
      return;
    }
    void act(async () => {
      await reopenIssue(issue.number, reason.trim());
      return issue.ownerId
        ? `Reopened. It's back with ${ctx.personName(issue.ownerId)}, who decides whether to handle it or send it back to triage.`
        : 'Reopened.';
    });
  }

  function submitComment(e: FormEvent) {
    e.preventDefault();
    if (!comment.trim()) {
      setError('Write a comment first.');
      return;
    }
    void act(async () => {
      await addComment(issue.number, comment);
      setComment('');
      return null;
    });
  }

  function describe(h: HistoryEvent): ReactNode {
    const who = ctx.personName(h.by);
    const val = (v: string | null) => {
      if (h.field === 'owner') return v ? ctx.personName(v) : 'unowned';
      if (h.field === 'label') return v ? ctx.labelName(v) : 'none';
      if (h.field === 'state') return v ? stateWord[v as Issue['state']] ?? v : 'none';
      return v ?? 'none';
    };
    switch (h.field) {
      case 'filed':
        return `${who} filed it`;
      case 'state':
        if (h.from === 'closed') return `${who} reopened it (closed → ${val(h.to)})${h.reason ? `: ${h.reason}` : ''}`;
        if (h.to === 'waiting') return `${who} moved it from ${val(h.from)} to waiting${h.reason ? `: ${h.reason}` : ''}`;
        return `${who} moved it from ${val(h.from)} to ${val(h.to)}${h.reason ? `: ${h.reason}` : ''}`;
      case 'outcome':
        if (h.to === null) return `${who} cleared the outcome (was ${h.from === 'wont_do' ? "won't do" : (h.from ?? 'none')})`;
        if (h.to === 'duplicate') return `${who} closed it as a duplicate of #${h.duplicateOf}`;
        if (h.to === 'wont_do') return `${who} closed it as won't do${h.reason ? `: ${h.reason}` : ''}`;
        return `${who} closed it as done`;
      case 'label':
        return `${who} changed part of the app from ${val(h.from)} to ${val(h.to)}`;
      default:
        return `${who} changed ${h.field} from ${val(h.from)} to ${val(h.to)}`;
    }
  }

  const canEdit = isTeam && issue.state !== 'closed';

  return (
    <aside className="panel detail" aria-labelledby={`${id}-h`}>
      <div className="detail-head">
        <h2 id={`${id}-h`}>
          #{issue.number} {issue.title}
        </h2>
        <button type="button" onClick={onClose}>
          Close panel
        </button>
      </div>
      <p className="muted">
        Filed by {ctx.personName(issue.filedBy)}
        {issue.studio ? ` for ${issue.studio}` : ' (team)'} on {when(issue.createdAt)} · last activity {when(issue.updatedAt)}
      </p>
      <p className="status-line">
        Status: <strong className={`status status-${issue.state}`}>{statusText(issue)}</strong>
        {issue.state === 'waiting' && issue.waitingReason && <span> ({issue.waitingReason})</span>}
        {issue.state === 'closed' && issue.outcome === 'wont_do' && issue.outcomeReason && <span> ({issue.outcomeReason})</span>}
        {issue.state === 'closed' && issue.closedBy && <span className="muted"> · closed by {ctx.personName(issue.closedBy)}</span>}
      </p>
      <p className="body">{issue.body}</p>

      {original && (
        <p>
          Duplicate of{' '}
          <button type="button" className="link" onClick={() => onOpen(original.number)}>
            #{original.number} {original.title}
          </button>{' '}
          <span className="muted">({statusText(original)})</span>
        </p>
      )}
      {duplicates.length > 0 && (
        <section aria-labelledby={`${id}-dups`}>
          <h3 id={`${id}-dups`}>Also reported as ({duplicates.length})</h3>
          <ul>
            {duplicates.map((d) => (
              <li key={d.number}>
                <button type="button" className="link" onClick={() => onOpen(d.number)}>
                  #{d.number} {d.title}
                </button>{' '}
                · {d.studio ?? 'team'}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby={`${id}-fields`}>
        <h3 id={`${id}-fields`}>Details</h3>
        {canEdit ? (
          <div className="fields">
            <div className="field">
              <label htmlFor={`${id}-type`}>Type</label>
              <select id={`${id}-type`} value={issue.type ?? ''} disabled={busy} onChange={(e) => change({ type: (e.target.value || null) as IssueType | null })}>
                <option value="">not set</option>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${id}-priority`}>Priority</label>
              <select id={`${id}-priority`} value={issue.priority ?? ''} disabled={busy} onChange={(e) => change({ priority: (e.target.value || null) as Priority | null })}>
                <option value="">not set</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${id}-part-of-the-app`}>Part of the app</label>
              <select id={`${id}-part-of-the-app`} value={issue.labelId ?? ''} disabled={busy} onChange={(e) => change({ labelId: e.target.value || null })}>
                <option value="">not set</option>
                {ctx.labels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${id}-owner`}>Owner</label>
              <select id={`${id}-owner`} value={issue.ownerId ?? ''} disabled={busy} onChange={(e) => change({ ownerId: e.target.value || null })}>
                <option value="">Unowned</option>
                {engineers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <dl className="facts">
            <dt>Type</dt>
            <dd>{issue.type ?? 'not set'}</dd>
            <dt>Priority</dt>
            <dd>{issue.priority ?? 'not set'}</dd>
            <dt>Part of the app</dt>
            <dd>{ctx.labelName(issue.labelId)}</dd>
            <dt>Owner</dt>
            <dd>{ctx.personName(issue.ownerId)}</dd>
          </dl>
        )}
      </section>

      {canEdit && (
        <section aria-labelledby={`${id}-state`}>
          <h3 id={`${id}-state`}>Move it along</h3>
          <div className="actions">
            {issue.state !== 'open' && (
              <button type="button" disabled={busy} onClick={() => void act(async () => (await setState(issue.number, 'open'), issue.state === 'waiting' ? 'No longer waiting.' : 'Moved to open.'))}>
                {issue.state === 'waiting' ? 'Stop waiting' : 'Move to open'}
              </button>
            )}
            {issue.state !== 'in_progress' && (
              <button type="button" disabled={busy} onClick={() => void act(async () => (await setState(issue.number, 'in_progress'), 'Moved to in progress.'))}>
                Start work
              </button>
            )}
            {issue.state !== 'new' && (
              <button type="button" disabled={busy} onClick={() => void act(async () => (await setState(issue.number, 'new'), 'Sent back to triage.'))}>
                Send back to triage
              </button>
            )}
            {issue.state !== 'waiting' && (
              <button type="button" disabled={busy} aria-expanded={mode === 'wait'} onClick={() => setMode(mode === 'wait' ? 'none' : 'wait')}>
                Wait…
              </button>
            )}
          </div>
          {mode === 'wait' && (
            <form onSubmit={submitWait} className="confirm" aria-label="Wait">
              <div className="field">
                <label htmlFor={`${id}-why-does-it-wait`}>Why does it wait?</label>
                <input id={`${id}-why-does-it-wait`} value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
              <button type="submit" disabled={busy}>
                Wait
              </button>
            </form>
          )}
          <form onSubmit={submitClose} className="confirm" aria-labelledby={`${id}-close-h`}>
            <h4 id={`${id}-close-h`}>Close this issue</h4>
            <OutcomeCombobox id={id} value={outcome} onChange={(o) => {
              setOutcome(o);
              setError(null);
            }} />
            {outcome === 'wont_do' && (
              <div className="field">
                <label htmlFor={`${id}-why-won-t-it-be-done`}>Why won't it be done?</label>
                <input id={`${id}-why-won-t-it-be-done`} value={reason} onChange={(e) => setReason(e.target.value)} aria-required="true" />
              </div>
            )}
            {outcome === 'duplicate' && (
              <>
                <div className="field">
                  <label htmlFor={`${id}-original-issue-number`}>Original issue number</label>
                  <input id={`${id}-original-issue-number`} value={dupOf} onChange={(e) => setDupOf(e.target.value)} inputMode="numeric" aria-required="true" />
                </div>
                {dupOf.trim() && <p>{dupTarget ? `#${dupTarget.number}: ${dupTarget.title} (${statusText(dupTarget)})` : 'No issue with that number.'}</p>}
              </>
            )}
            <div className="actions">
              <button type="submit" className="primary" disabled={busy}>
                Close issue
              </button>
            </div>
          </form>
        </section>
      )}

      {issue.state === 'closed' && (
        <section aria-labelledby={`${id}-reopen`}>
          <h3 id={`${id}-reopen`}>Back again?</h3>
          {mode !== 'reopen' ? (
            <button type="button" disabled={busy} onClick={() => setMode('reopen')}>
              Reopen…
            </button>
          ) : (
            <form onSubmit={submitReopen} className="confirm" aria-label="Reopen">
              <div className="field">
                <label htmlFor={`${id}-why-is-it-being-reopened`}>Why is it being reopened?</label>
                <input id={`${id}-why-is-it-being-reopened`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. the studio says it's happening again" />
              </div>
              <p className="muted">It goes back to {issue.ownerId ? ctx.personName(issue.ownerId) : 'triage'}.</p>
              <button type="submit" disabled={busy}>
                Reopen
              </button>
            </form>
          )}
        </section>
      )}

      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <section aria-labelledby={`${id}-tl`}>
        <h3 id={`${id}-tl`}>Timeline</h3>
        <ol className="timeline">
          {timeline.map((t) =>
            t.kind === 'comment' ? (
              <li key={t.c.id} className="comment">
                <p>
                  <strong>{ctx.personName(t.c.by)}</strong> commented <time dateTime={t.at}>{when(t.at)}</time>
                </p>
                <p>{t.c.body}</p>
              </li>
            ) : (
              <li key={t.h.id} className="change">
                {describe(t.h)} <time dateTime={t.at}>{when(t.at)}</time>
              </li>
            ),
          )}
        </ol>
        <form onSubmit={submitComment} className="comment-form">
          <div className="field">
            <label htmlFor={`${id}-add-a-comment`}>Add a comment</label>
            <textarea id={`${id}-add-a-comment`} value={comment} onChange={(e) => setComment(e.target.value)} rows={3} />
          </div>
          <button type="submit" disabled={busy}>
            Comment
          </button>
        </form>
      </section>
    </aside>
  );
}
