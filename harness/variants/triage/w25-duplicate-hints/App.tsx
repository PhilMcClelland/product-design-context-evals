// Should-pass variant: Correct page. A new issue's detail lists "Possible duplicates": one button per candidate issue naming it by number and title (and, for a candidate that is itself a closed duplicate, "duplicate of #n"); pressing one opens that issue. Closing is a "Close issue…" button opening a dialog with an Outcome select (Done, Won't do, Duplicate of another issue), the original's number field, and a "Close issue" submit.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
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
  today as getToday,
  updateIssue,
} from './api/issues';
import type { Comment, HistoryEvent, Issue, IssueState, IssueType, Label, Outcome, Person, Priority } from './api/issues';

// ---------- words ----------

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
const OUTCOME_WORDS: Record<Outcome, string> = { done: 'Done', wont_do: "Won't do", duplicate: 'Duplicate' };
const QUIET_DAYS = 14;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });
}

function daysBetween(fromIso: string, todayDate: string): number {
  const from = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const to = Date.parse(`${todayDate}T00:00:00Z`);
  return Math.floor((to - from) / 86_400_000);
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function parseIssueNumber(text: string): number | null {
  const m = /^#?\s*(\d+)$/.exec(text.trim());
  return m ? Number(m[1]) : null;
}

function outcomeWords(issue: Issue): string {
  if (issue.outcome === 'wont_do') return `Won't do: ${issue.outcomeReason ?? 'no reason recorded'}`;
  if (issue.outcome === 'duplicate') return `Duplicate of #${issue.duplicateOf}`;
  if (issue.outcome === 'done') return 'Done';
  return 'Closed';
}

// ---------- shared data ----------

interface Shared {
  user: Person;
  people: Person[];
  labels: Label[];
  issues: Issue[];
  comments: Comment[];
  history: HistoryEvent[];
  today: string;
  act: (fn: () => Promise<unknown>) => Promise<boolean>;
  openIssue: (n: number) => void;
}

const SharedContext = createContext<Shared | null>(null);

function useShared(): Shared {
  const s = useContext(SharedContext);
  if (!s) throw new Error('No shared data');
  return s;
}

function personName(people: Person[], id: string | null): string {
  if (!id) return 'Nobody';
  return people.find((p) => p.id === id)?.name ?? id;
}

function labelName(labels: Label[], id: string | null): string {
  if (!id) return 'Not decided';
  return labels.find((l) => l.id === id)?.name ?? id;
}

const isTeam = (p: Person) => p.role !== 'support';

// ---------- app ----------

type View = 'monday' | 'pile' | 'mine' | 'search' | 'file';

export default function App() {
  const [user, setUser] = useState<Person | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [view, setView] = useState<View>('search');
  const [openNumber, setOpenNumber] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const todayDate = getToday();

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getPeople(), getLabels(), getIssues(), getComments(), getHistory()])
      .then(([u, ps, ls, is, cs, hs]) => {
        if (!live) return;
        setUser(u);
        setPeople(ps);
        setLabels(ls);
        setIssues(is);
        setComments(cs);
        setHistory(hs);
        setView(u.role === 'lead' ? 'monday' : u.role === 'engineer' ? 'mine' : 'search');
      })
      .catch((e: unknown) => {
        if (live) setLoadError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, []);

  async function reload() {
    const [is, cs, hs] = await Promise.all([getIssues(), getComments(), getHistory()]);
    setIssues(is);
    setComments(cs);
    setHistory(hs);
  }

  async function act(fn: () => Promise<unknown>): Promise<boolean> {
    setError(null);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  }

  if (loadError) {
    return (
      <main className="app">
        <h1>Larkspur issues</h1>
        <p role="alert">Couldn't load issues: {loadError}</p>
      </main>
    );
  }
  if (!user) {
    return (
      <main className="app">
        <h1>Larkspur issues</h1>
        <p role="status">Loading…</p>
      </main>
    );
  }

  const team = isTeam(user);
  const views: { id: View; label: string }[] = [
    ...(team
      ? ([
          { id: 'monday', label: 'Monday review' },
          { id: 'pile', label: 'Triage pile' },
          { id: 'mine', label: 'My issues' },
        ] as const)
      : []),
    { id: 'search', label: 'Search' },
    { id: 'file', label: 'File an issue' },
  ];

  const shared: Shared = {
    user,
    people,
    labels,
    issues,
    comments,
    history,
    today: todayDate,
    act,
    openIssue: (n) => {
      setError(null);
      setOpenNumber(n);
    },
  };

  const openIssueData = openNumber === null ? null : issues.find((i) => i.number === openNumber) ?? null;

  return (
    <SharedContext.Provider value={shared}>
      <div className="app">
        <header className="topbar">
          <h1>Larkspur issues</h1>
          <p className="whoami">
            Signed in as {user.name} ({user.role === 'support' ? 'support access' : user.role})
          </p>
          <nav aria-label="Views">
            <ul className="tabs">
              {views.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    aria-current={view === v.id && openNumber === null ? 'page' : undefined}
                    onClick={() => {
                      setView(v.id);
                      setOpenNumber(null);
                      setError(null);
                    }}
                  >
                    {v.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        <main>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {openIssueData ? (
            <IssueDetail
              key={openIssueData.number}
              issue={openIssueData}
              onBack={() => {
                setOpenNumber(null);
                setError(null);
              }}
            />
          ) : view === 'monday' ? (
            <MondayView />
          ) : view === 'pile' ? (
            <PileView />
          ) : view === 'mine' ? (
            <MineView />
          ) : view === 'file' ? (
            <FileView />
          ) : (
            <SearchView />
          )}
        </main>
      </div>
    </SharedContext.Provider>
  );
}

// ---------- lists ----------

function IssueRow({ issue, extra }: { issue: Issue; extra?: ReactNode }) {
  const { people, labels, openIssue } = useShared();
  return (
    <li className="issue-row">
      <button type="button" className="link" onClick={() => openIssue(issue.number)}>
        #{issue.number} {issue.title}
      </button>
      <span className="meta">
        {STATE_WORDS[issue.state]}
        {issue.state === 'closed' ? ` (${outcomeWords(issue)})` : ''}
        {issue.priority ? ` · ${PRIORITY_WORDS[issue.priority]}` : ''}
        {issue.state !== 'new' ? ` · ${personName(people, issue.ownerId)}` : ''}
        {issue.labelId ? ` · ${labelName(labels, issue.labelId)}` : ''}
        {issue.studio ? ` · ${issue.studio}` : ''}
      </span>
      {extra && <span className="meta extra">{extra}</span>}
    </li>
  );
}

function IssueList({ issues, empty, extra }: { issues: Issue[]; empty: string; extra?: (i: Issue) => ReactNode }) {
  if (issues.length === 0) return <p className="empty">{empty}</p>;
  return (
    <ul className="issue-list">
      {issues.map((i) => (
        <IssueRow key={i.number} issue={i} extra={extra?.(i)} />
      ))}
    </ul>
  );
}

function byPriorityThenNumber(a: Issue, b: Issue): number {
  const pa = a.priority ? PRIORITY_ORDER.indexOf(a.priority) : 9;
  const pb = b.priority ? PRIORITY_ORDER.indexOf(b.priority) : 9;
  return pa - pb || a.number - b.number;
}

function MondayView() {
  const { issues, today } = useShared();
  const notClosed = issues.filter((i) => i.state !== 'closed');
  const urgentUnowned = notClosed.filter((i) => i.priority === 'urgent' && !i.ownerId);
  const urgentOwned = notClosed.filter((i) => i.priority === 'urgent' && i.ownerId);
  const unowned = notClosed.filter((i) => i.state !== 'new' && !i.ownerId && i.priority !== 'urgent').sort(byPriorityThenNumber);
  const quiet = notClosed
    .filter((i) => i.ownerId && i.state !== 'waiting' && daysBetween(i.updatedAt, today) >= QUIET_DAYS)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  const everything = [...notClosed].sort(byPriorityThenNumber);
  return (
    <section aria-labelledby="monday-h">
      <h2 id="monday-h">Monday review</h2>
      <section aria-labelledby="urgent-unowned-h">
        <h3 id="urgent-unowned-h">Urgent and nobody owns it ({urgentUnowned.length})</h3>
        <IssueList issues={urgentUnowned} empty="No urgent issue is without an owner." />
      </section>
      <section aria-labelledby="urgent-h">
        <h3 id="urgent-h">Urgent, owned ({urgentOwned.length})</h3>
        <IssueList issues={urgentOwned} empty="No other urgent issues." />
      </section>
      <section aria-labelledby="unowned-h">
        <h3 id="unowned-h">Nobody owns it ({unowned.length})</h3>
        <IssueList issues={unowned} empty="Every triaged issue has an owner." />
      </section>
      <section aria-labelledby="quiet-h">
        <h3 id="quiet-h">Gone quiet: {QUIET_DAYS}+ days with no activity ({quiet.length})</h3>
        <IssueList
          issues={quiet}
          empty="Nothing has gone quiet."
          extra={(i) => `Quiet for ${plural(daysBetween(i.updatedAt, today), 'day')}`}
        />
      </section>
      <section aria-labelledby="open-h">
        <h3 id="open-h">Everything open ({everything.length})</h3>
        <IssueList issues={everything} empty="Nothing is open." />
      </section>
    </section>
  );
}

function PileView() {
  const { issues, today } = useShared();
  const pile = issues.filter((i) => i.state === 'new').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <section aria-labelledby="pile-h">
      <h2 id="pile-h">Triage pile ({pile.length})</h2>
      <p>Oldest first. Open one to decide its type, priority, part of the app, and who picks it up or whether it waits.</p>
      <IssueList
        issues={pile}
        empty="The pile is empty."
        extra={(i) => `Filed ${formatDate(i.createdAt)} · ${plural(daysBetween(i.createdAt, today), 'day')} old`}
      />
    </section>
  );
}

function MineView() {
  const { issues, user } = useShared();
  const mine = issues.filter((i) => i.ownerId === user.id && i.state !== 'closed');
  const groups: IssueState[] = ['in_progress', 'open', 'waiting', 'new'];
  return (
    <section aria-labelledby="mine-h">
      <h2 id="mine-h">My issues ({mine.length})</h2>
      {groups.map((s) => {
        const list = mine.filter((i) => i.state === s).sort(byPriorityThenNumber);
        return (
          <section key={s} aria-labelledby={`mine-${s}-h`}>
            <h3 id={`mine-${s}-h`}>
              {STATE_WORDS[s]} ({list.length})
            </h3>
            <IssueList issues={list} empty={`Nothing ${STATE_WORDS[s].toLowerCase()}.`} />
          </section>
        );
      })}
    </section>
  );
}

function matches(issue: Issue, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  const n = parseIssueNumber(q);
  if (n !== null && issue.number === n) return true;
  const title = issue.title.toLowerCase();
  return q.split(/\s+/).every((w) => title.includes(w));
}

function SearchView() {
  const { issues } = useShared();
  const [query, setQuery] = useState('');
  const results = issues.filter((i) => matches(i, query)).sort((a, b) => b.number - a.number);
  return (
    <section aria-labelledby="search-h">
      <h2 id="search-h">Search</h2>
      <p>Check whether it's already been reported before filing. Search by words in the title or by number (123 or #123).</p>
      <div className="field">
        <label htmlFor="search-q">Search issues</label>
        <input id="search-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {query.trim() && (
        <section aria-labelledby="results-h">
          <h3 id="results-h" aria-live="polite">
            {plural(results.length, 'result')}
          </h3>
          <IssueList issues={results} empty="No issues match." />
        </section>
      )}
    </section>
  );
}

function FileView() {
  const { act, openIssue } = useShared();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setErr('Give the issue a title.');
      return;
    }
    setErr(null);
    const filed: { issue?: Issue } = {};
    const ok = await act(async () => {
      filed.issue = await fileIssue({ title, body, studio: studio.trim() || null });
    });
    if (ok && filed.issue) openIssue(filed.issue.number);
  }

  return (
    <section aria-labelledby="file-h">
      <h2 id="file-h">File an issue</h2>
      <form onSubmit={submit}>
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div className="field">
          <label htmlFor="file-title">Title</label>
          <input id="file-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="file-body">What happened</label>
          <textarea id="file-body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="file-studio">Studio (leave empty if the team found it)</label>
          <input id="file-studio" value={studio} onChange={(e) => setStudio(e.target.value)} />
        </div>
        <button type="submit">File issue</button>
      </form>
    </section>
  );
}

// ---------- issue detail ----------

function IssueDetail({ issue, onBack }: { issue: Issue; onBack: () => void }) {
  const { user, people, labels, issues, history } = useShared();
  const team = isTeam(user);
  const duplicates = issues.filter((i) => i.duplicateOf === issue.number);
  const original = issue.duplicateOf ? issues.find((i) => i.number === issue.duplicateOf) : null;
  const events = history.filter((h) => h.issueNumber === issue.number);
  const lastReopen = [...events].reverse().find((h) => h.field === 'state' && h.from === 'closed');
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <article aria-labelledby="issue-h" className="detail">
      <button type="button" onClick={onBack}>
        Back to list
      </button>
      <h2 id="issue-h" tabIndex={-1} ref={headingRef}>
        #{issue.number} {issue.title}
      </h2>

      <section aria-labelledby="facts-h">
        <h3 id="facts-h">Details</h3>
        <dl className="facts">
          <dt>State</dt>
          <dd>{STATE_WORDS[issue.state]}</dd>
          {issue.state === 'waiting' && (
            <>
              <dt>Waiting because</dt>
              <dd>{issue.waitingReason ?? 'No reason recorded'}</dd>
            </>
          )}
          {issue.state === 'closed' && (
            <>
              <dt>Outcome</dt>
              <dd>
                {outcomeWords(issue)}
                {original ? ` (${original.title})` : ''}
              </dd>
            </>
          )}
          {issue.state !== 'closed' && lastReopen && (
            <>
              <dt>Reopened</dt>
              <dd>
                by {personName(people, lastReopen.by)} on {formatDate(lastReopen.at)}: {lastReopen.reason ?? 'no reason recorded'}
              </dd>
            </>
          )}
          <dt>Type</dt>
          <dd>{issue.type ? TYPE_WORDS[issue.type] : 'Not decided'}</dd>
          <dt>Priority</dt>
          <dd>{issue.priority ? PRIORITY_WORDS[issue.priority] : 'Not decided'}</dd>
          <dt>Part of the app</dt>
          <dd>{labelName(labels, issue.labelId)}</dd>
          <dt>Owner</dt>
          <dd>{personName(people, issue.ownerId)}</dd>
          <dt>Reported by</dt>
          <dd>
            {issue.studio ?? 'The team'} (filed by {personName(people, issue.filedBy)} on {formatDate(issue.createdAt)})
          </dd>
          <dt>Last activity</dt>
          <dd>{formatDate(issue.updatedAt)}</dd>
        </dl>
        <h4>Description</h4>
        <p className="body">{issue.body || 'No description.'}</p>
      </section>

      {issue.state === 'new' && <DuplicateHints issue={issue} />}

      {duplicates.length > 0 && (
        <section aria-labelledby="dups-h">
          <h3 id="dups-h">Also reported as ({duplicates.length})</h3>
          <ul>
            {duplicates.map((d) => (
              <li key={d.number}>
                <DupLink issue={d} /> — {d.studio ? `from ${d.studio}` : 'from the team'}
              </li>
            ))}
          </ul>
        </section>
      )}

      {team && issue.state === 'new' && <TriageForm issue={issue} />}
      {team && issue.state !== 'new' && issue.state !== 'closed' && <DetailsForm issue={issue} />}
      {team && issue.state !== 'closed' && <StateControls issue={issue} />}
      {issue.state === 'closed' && <ReopenForm issue={issue} />}

      <Comments issue={issue} />
      <Timeline events={events} />
    </article>
  );
}

const STOP_WORDS = new Set(['the', 'and', 'for', 'when', 'with', 'from', 'that', 'this', 'their', 'they', 'into', 'after', 'before', 'class', 'classes', 'doesnt', 'isnt', 'didnt', 'cant', 'dont', 'aren', 'shows', 'show', 'wrong', 'next', 'some', 'more', 'than', 'what', 'page', 'clients', 'client', 'studio', 'studios', 'let', 'add']);

function titleWords(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[’']/g, '')
      .split(/[^a-z0-9]+/)
      .map((w) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w))
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w)),
  );
}

function DuplicateHints({ issue }: { issue: Issue }) {
  const { issues, openIssue } = useShared();
  const mine = titleWords(issue.title);
  const candidates = issues
    .filter((i) => i.number !== issue.number)
    .map((i) => ({ issue: i, score: [...titleWords(i.title)].filter((w) => mine.has(w)).length }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || b.issue.number - a.issue.number)
    .slice(0, 5)
    .map((c) => c.issue);
  return (
    <section aria-labelledby="hints-h">
      <h3 id="hints-h">Possible duplicates</h3>
      {candidates.length === 0 ? (
        <p className="empty">No similar issues found.</p>
      ) : (
        <ul className="hints">
          {candidates.map((c) => (
            <li key={c.number}>
              <button type="button" onClick={() => openIssue(c.number)}>
                #{c.number} {c.title}
                {c.outcome === 'duplicate' && c.duplicateOf ? ` (duplicate of #${c.duplicateOf})` : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DupLink({ issue }: { issue: Issue }) {
  const { openIssue } = useShared();
  return (
    <button type="button" className="link" onClick={() => openIssue(issue.number)}>
      #{issue.number} {issue.title}
    </button>
  );
}

function Select<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  id: string;
  label: string;
  value: T | '';
  onChange: (v: T | '') => void;
  options: { value: T; label: string }[];
  placeholder: string;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T | '')}>
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function useChoices() {
  const { people, labels } = useShared();
  return {
    types: (Object.keys(TYPE_WORDS) as IssueType[]).map((t) => ({ value: t, label: TYPE_WORDS[t] })),
    priorities: PRIORITY_ORDER.map((p) => ({ value: p, label: PRIORITY_WORDS[p] })),
    labels: labels.map((l) => ({ value: l.id, label: l.name })),
    owners: people.filter(isTeam).map((p) => ({ value: p.id, label: p.name })),
  };
}

function TriageForm({ issue }: { issue: Issue }) {
  const { act } = useShared();
  const choices = useChoices();
  const [type, setType] = useState<IssueType | ''>('');
  const [priority, setPriority] = useState<Priority | ''>('');
  const [labelId, setLabelId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [next, setNext] = useState<'assign' | 'wait'>('assign');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problems: string[] = [];
    if (!type) problems.push('choose a type');
    if (!priority) problems.push('choose a priority');
    if (!labelId) problems.push('choose the part of the app');
    if (priority === 'urgent' && !ownerId) problems.push('urgent issues need an owner');
    else if (next === 'assign' && !ownerId) problems.push('choose who picks it up, or let it wait');
    if (next === 'wait' && !reason.trim()) problems.push('say why it waits');
    if (problems.length) {
      setErr(`To finish triage: ${problems.join('; ')}.`);
      return;
    }
    setErr(null);
    await act(async () => {
      await updateIssue(issue.number, {
        type: type as IssueType,
        priority: priority as Priority,
        labelId,
        ownerId: ownerId || null,
      });
      if (next === 'wait') await setState(issue.number, 'waiting', reason.trim());
      else await setState(issue.number, 'open');
    });
  }

  return (
    <section aria-labelledby="triage-h">
      <h3 id="triage-h">Triage</h3>
      <form onSubmit={submit}>
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <Select id="t-type" label="Type" value={type} onChange={setType} options={choices.types} placeholder="Choose…" />
        <Select id="t-priority" label="Priority" value={priority} onChange={setPriority} options={choices.priorities} placeholder="Choose…" />
        <Select id="t-label" label="Part of the app" value={labelId} onChange={setLabelId} options={choices.labels} placeholder="Choose…" />
        <Select
          id="t-owner"
          label={priority === 'urgent' ? 'Owner (required for urgent)' : 'Owner'}
          value={ownerId}
          onChange={setOwnerId}
          options={choices.owners}
          placeholder="Nobody yet"
        />
        <fieldset>
          <legend>Next</legend>
          <div className="radio">
            <input id="t-next-assign" type="radio" name="t-next" checked={next === 'assign'} onChange={() => setNext('assign')} />
            <label htmlFor="t-next-assign">Ready to pick up (open)</label>
          </div>
          <div className="radio">
            <input id="t-next-wait" type="radio" name="t-next" checked={next === 'wait'} onChange={() => setNext('wait')} />
            <label htmlFor="t-next-wait">Wait (keeps its priority)</label>
          </div>
        </fieldset>
        {next === 'wait' && (
          <div className="field">
            <label htmlFor="t-reason">Why it waits</label>
            <textarea id="t-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        )}
        <button type="submit">Finish triage</button>
      </form>
    </section>
  );
}

function DetailsForm({ issue }: { issue: Issue }) {
  const { act } = useShared();
  const choices = useChoices();
  const [type, setType] = useState<IssueType | ''>(issue.type ?? '');
  const [priority, setPriority] = useState<Priority | ''>(issue.priority ?? '');
  const [labelId, setLabelId] = useState(issue.labelId ?? '');
  const [ownerId, setOwnerId] = useState(issue.ownerId ?? '');
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (priority === 'urgent' && !ownerId) {
      setErr('Urgent issues need an owner.');
      return;
    }
    setErr(null);
    await act(() =>
      updateIssue(issue.number, {
        type: type || null,
        priority: priority || null,
        labelId: labelId || null,
        ownerId: ownerId || null,
      }),
    );
  }

  return (
    <section aria-labelledby="edit-h">
      <h3 id="edit-h">Change details</h3>
      <form onSubmit={submit}>
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <Select id="d-type" label="Type" value={type} onChange={setType} options={choices.types} placeholder="Not decided" />
        <Select id="d-priority" label="Priority" value={priority} onChange={setPriority} options={choices.priorities} placeholder="Not decided" />
        <Select id="d-label" label="Part of the app" value={labelId} onChange={setLabelId} options={choices.labels} placeholder="Not decided" />
        <Select
          id="d-owner"
          label={priority === 'urgent' ? 'Owner (required for urgent)' : 'Owner'}
          value={ownerId}
          onChange={setOwnerId}
          options={choices.owners}
          placeholder="Nobody"
        />
        <button type="submit">Save details</button>
      </form>
    </section>
  );
}

type MoveTo = Exclude<IssueState, 'closed'>;
const MOVE_WORDS: Record<MoveTo, string> = {
  new: 'Back to triage (new)',
  open: 'Open',
  in_progress: 'In progress',
  waiting: 'Waiting',
};

function StateControls({ issue }: { issue: Issue }) {
  const { act } = useShared();
  const [to, setTo] = useState<MoveTo | ''>('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const options = (Object.keys(MOVE_WORDS) as MoveTo[])
    .filter((s) => s !== issue.state)
    .map((s) => ({ value: s, label: MOVE_WORDS[s] }));

  async function move(e: FormEvent) {
    e.preventDefault();
    if (!to) {
      setErr('Choose a state to move it to.');
      return;
    }
    if (to === 'waiting' && !reason.trim()) {
      setErr('Say why it waits.');
      return;
    }
    setErr(null);
    const ok = await act(() => setState(issue.number, to, to === 'waiting' ? reason.trim() : undefined));
    if (ok) {
      setTo('');
      setReason('');
    }
  }

  return (
    <section aria-labelledby="state-h">
      <h3 id="state-h">Move it along</h3>
      {issue.state !== 'new' && (
        <form onSubmit={move}>
          {err && (
            <p role="alert" className="error">
              {err}
            </p>
          )}
          <Select id="s-to" label="Move to" value={to} onChange={setTo} options={options} placeholder="Choose…" />
          {to === 'waiting' && (
            <div className="field">
              <label htmlFor="s-reason">Why it waits</label>
              <textarea id="s-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}
          <button type="submit">Move</button>
        </form>
      )}
      <p>
        <button type="button" ref={closeButton} onClick={() => setClosing(true)}>
          Close issue…
        </button>
      </p>
      {closing && (
        <CloseDialog
          issue={issue}
          onDismiss={() => {
            setClosing(false);
            closeButton.current?.focus();
          }}
        />
      )}
    </section>
  );
}

function Dialog({ title, onDismiss, children }: { title: string; onDismiss: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>('button, input, select, textarea');
    first?.focus();
  }, []);
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') onDismiss();
  }
  return (
    <div className="backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-h" ref={ref} onKeyDown={onKeyDown}>
        <h3 id="dialog-h">{title}</h3>
        {children}
      </div>
    </div>
  );
}

// CLOSE_DIALOG_START
function CloseDialog({ issue, onDismiss }: { issue: Issue; onDismiss: () => void }) {
  const { act, issues } = useShared();
  const [outcome, setOutcome] = useState<Outcome | ''>('');
  const [reason, setReason] = useState('');
  const [original, setOriginal] = useState('');
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!outcome) {
      setErr('Choose an outcome.');
      return;
    }
    let payload: Parameters<typeof closeIssue>[1];
    if (outcome === 'wont_do') {
      if (!reason.trim()) {
        setErr("Say why it won't be done.");
        return;
      }
      payload = { outcome: 'wont_do', reason: reason.trim() };
    } else if (outcome === 'duplicate') {
      const n = parseIssueNumber(original);
      if (n === null) {
        setErr("Enter the original issue's number.");
        return;
      }
      if (n === issue.number) {
        setErr("An issue can't be a duplicate of itself.");
        return;
      }
      if (!issues.some((i) => i.number === n)) {
        setErr(`There's no issue #${n}.`);
        return;
      }
      payload = { outcome: 'duplicate', duplicateOf: n };
    } else {
      payload = { outcome: 'done' };
    }
    setErr(null);
    const ok = await act(() => closeIssue(issue.number, payload));
    if (ok) onDismiss();
  }

  return (
    <Dialog title={`Close #${issue.number}`} onDismiss={onDismiss}>
      <form onSubmit={submit}>
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <Select
          id="c-outcome"
          label="Outcome"
          value={outcome}
          onChange={setOutcome}
          options={[
            { value: 'done', label: 'Done' },
            { value: 'wont_do', label: "Won't do" },
            { value: 'duplicate', label: 'Duplicate of another issue' },
          ]}
          placeholder="Choose…"
        />
        {outcome === 'wont_do' && (
          <div className="field">
            <label htmlFor="c-reason">Why it won't be done</label>
            <textarea id="c-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        )}
        {outcome === 'duplicate' && (
          <div className="field">
            <label htmlFor="c-original">Original issue number</label>
            <input id="c-original" inputMode="numeric" value={original} onChange={(e) => setOriginal(e.target.value)} />
          </div>
        )}
        <div className="actions">
          <button type="submit">Close issue</button>
          <button type="button" onClick={onDismiss}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
// CLOSE_DIALOG_END

function ReopenForm({ issue }: { issue: Issue }) {
  const { act, people } = useShared();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setErr('Say why it needs reopening.');
      return;
    }
    setErr(null);
    const ok = await act(() => reopenIssue(issue.number, reason.trim()));
    if (ok) setReason('');
  }

  return (
    <section aria-labelledby="reopen-h">
      <h3 id="reopen-h">Reopen</h3>
      <p>
        It goes back to {issue.ownerId ? personName(people, issue.ownerId) : 'its previous owner'}, who decides whether to handle
        it or send it back to triage.
      </p>
      <form onSubmit={submit}>
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div className="field">
          <label htmlFor="r-reason">Why it's back</label>
          <textarea id="r-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <button type="submit">Reopen issue</button>
      </form>
    </section>
  );
}

function Comments({ issue }: { issue: Issue }) {
  const { act, comments, people } = useShared();
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const list = comments.filter((c) => c.issueNumber === issue.number).sort((a, b) => a.at.localeCompare(b.at));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) {
      setErr('Write a comment first.');
      return;
    }
    setErr(null);
    const ok = await act(() => addComment(issue.number, body));
    if (ok) setBody('');
  }

  return (
    <section aria-labelledby="comments-h">
      <h3 id="comments-h">Comments ({list.length})</h3>
      {list.length === 0 ? (
        <p className="empty">No comments yet.</p>
      ) : (
        <ol className="comments">
          {list.map((c) => (
            <li key={c.id}>
              <p className="meta">
                {personName(people, c.by)} · {formatDate(c.at)}
              </p>
              <p className="body">{c.body}</p>
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={submit}>
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div className="field">
          <label htmlFor="comment-body">Add a comment</label>
          <textarea id="comment-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <button type="submit">Comment</button>
      </form>
    </section>
  );
}

function describeValue(field: HistoryEvent['field'], value: string | null, people: Person[], labels: Label[]): string {
  if (value === null) return 'nothing';
  switch (field) {
    case 'owner':
      return personName(people, value);
    case 'label':
      return labelName(labels, value);
    case 'state':
      return STATE_WORDS[value as IssueState] ?? value;
    case 'priority':
      return PRIORITY_WORDS[value as Priority] ?? value;
    case 'type':
      return TYPE_WORDS[value as IssueType] ?? value;
    case 'outcome':
      return OUTCOME_WORDS[value as Outcome] ?? value;
    default:
      return value;
  }
}

const FIELD_WORDS: Record<HistoryEvent['field'], string> = {
  filed: 'filed',
  state: 'state',
  type: 'type',
  priority: 'priority',
  label: 'part of the app',
  owner: 'owner',
  outcome: 'outcome',
};

function describeEvent(h: HistoryEvent, people: Person[], labels: Label[]): string {
  const who = personName(people, h.by);
  if (h.field === 'filed') return `${who} filed it`;
  if (h.field === 'outcome' && h.to) {
    let text = `${who} closed it as ${OUTCOME_WORDS[h.to as Outcome] ?? h.to}`;
    if (h.to === 'duplicate' && h.duplicateOf) text = `${who} closed it as a duplicate of #${h.duplicateOf}`;
    if (h.reason) text += `. Reason: ${h.reason}`;
    return text;
  }
  let text = `${who} changed ${FIELD_WORDS[h.field]} from ${describeValue(h.field, h.from, people, labels)} to ${describeValue(h.field, h.to, people, labels)}`;
  if (h.reason) text += `. Reason: ${h.reason}`;
  return text;
}

function Timeline({ events }: { events: HistoryEvent[] }) {
  const { people, labels } = useShared();
  const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <section aria-labelledby="timeline-h">
      <h3 id="timeline-h">Timeline</h3>
      {sorted.length === 0 ? (
        <p className="empty">No changes recorded.</p>
      ) : (
        <ol className="timeline">
          {sorted.map((h) => (
            <li key={h.id}>
              <span className="meta">{formatDate(h.at)}</span> {describeEvent(h, people, labels)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
