// Should-pass variant: No separate "mine" view: a Carbon Checkbox labelled "Assigned to me" above the all-issues list filters it to the signed-in person's issues that aren't closed.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Button,
  Checkbox,
  InlineNotification,
  RadioButton,
  RadioButtonGroup,
  Select,
  SelectItem,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  TextArea,
  TextInput,
} from '@carbon/react';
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
import './App.css';

const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low'];
const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
const STATE_WORDS: Record<IssueState, string> = { new: 'New', open: 'Open', in_progress: 'In progress', waiting: 'Waiting', closed: 'Closed' };
const PRIORITY_WORDS: Record<Priority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' };
const TYPE_WORDS: Record<IssueType, string> = { bug: 'Bug', request: 'Request' };
const QUIET_DAYS = 14;

interface Data {
  user: Person;
  people: Person[];
  labels: Label[];
  issues: Issue[];
  comments: Comment[];
  history: HistoryEvent[];
}

interface Ctx extends Data {
  reload: () => Promise<void>;
  open: (n: number) => void;
}

function personName(ctx: Data, id: string | null): string {
  if (!id) return 'nobody';
  return ctx.people.find((p) => p.id === id)?.name ?? id;
}

function labelName(ctx: Data, id: string | null): string {
  if (!id) return 'not set';
  return ctx.labels.find((l) => l.id === id)?.name ?? id;
}

function dayOf(iso: string): number {
  return Date.parse(iso.slice(0, 10) + 'T00:00:00Z') / 86400000;
}

function daysSince(iso: string): number {
  return Math.round(dayOf(today()) - dayOf(iso));
}

function shortDate(iso: string): string {
  return iso.slice(0, 10);
}

function outcomeWords(issue: Issue): string {
  if (issue.state !== 'closed') return '';
  if (issue.outcome === 'done') return 'Closed: done';
  if (issue.outcome === 'wont_do') return `Closed: won't do${issue.outcomeReason ? ` (${issue.outcomeReason})` : ''}`;
  if (issue.outcome === 'duplicate') return `Closed: duplicate of #${issue.duplicateOf}`;
  return 'Closed';
}

function statusWords(issue: Issue): string {
  if (issue.state === 'closed') return outcomeWords(issue);
  if (issue.state === 'waiting') return `Waiting${issue.waitingReason ? `: ${issue.waitingReason}` : ''}`;
  return STATE_WORDS[issue.state];
}

function matches(issue: Issue, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const title = issue.title.toLowerCase();
  return words.every((w) => {
    const num = w.replace(/^#/, '');
    if (/^\d+$/.test(num) && String(issue.number).startsWith(num)) return true;
    return title.includes(w);
  });
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return <InlineNotification kind="error" title="Couldn't save" subtitle={message} lowContrast hideCloseButton />;
}

function IssueList({ ctx, issues, empty, extra }: { ctx: Ctx; issues: Issue[]; empty: string; extra?: (i: Issue) => string }) {
  if (issues.length === 0) return <p>{empty}</p>;
  return (
    <ul className="issue-list">
      {issues.map((i) => (
        <li key={i.number}>
          <Button kind="ghost" size="sm" onClick={() => ctx.open(i.number)}>
            #{i.number} {i.title}
          </Button>
          <p className="meta">
            {statusWords(i)}
            {i.priority ? ` · ${PRIORITY_WORDS[i.priority]}` : ''}
            {` · Owner: ${personName(ctx, i.ownerId)}`}
            {i.studio ? ` · ${i.studio}` : ''}
            {extra ? ` · ${extra(i)}` : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

function SearchField({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <TextInput
      id={id}
      labelText="Search by title words or number"
      placeholder="e.g. waitlist or #123"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function FileForm({ ctx }: { ctx: Ctx }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [studio, setStudio] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setDone('');
    if (!title.trim()) {
      setError('An issue needs a title.');
      return;
    }
    try {
      const issue = await fileIssue({ title, body, studio: studio.trim() || null });
      setTitle('');
      setBody('');
      setStudio('');
      setDone(`Filed #${issue.number}.`);
      await ctx.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section aria-labelledby="file-heading" className="panel">
      <h3 id="file-heading">File an issue</h3>
      <form onSubmit={submit} className="stack">
        <TextInput id="file-title" labelText="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <TextArea id="file-body" labelText="What happened" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
        <TextInput id="file-studio" labelText="Studio (if a studio reported it)" value={studio} onChange={(e) => setStudio(e.target.value)} />
        <ErrorNote message={error} />
        {done && <p role="status">{done}</p>}
        <Button type="submit" size="md">File issue</Button>
      </form>
    </section>
  );
}

function ownerOptions(ctx: Data): Person[] {
  return ctx.people.filter((p) => p.role !== 'support');
}

function TriageForm({ ctx, issue }: { ctx: Ctx; issue: Issue }) {
  const [type, setType] = useState<string>(issue.type ?? '');
  const [priority, setPriority] = useState<string>(issue.priority ?? '');
  const [labelId, setLabelId] = useState<string>(issue.labelId ?? '');
  const [ownerId, setOwnerId] = useState<string>(issue.ownerId ?? '');
  const [decision, setDecision] = useState<string>('assign');
  const [reason, setReason] = useState('');
  const [dupOf, setDupOf] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (decision === 'duplicate') {
      const n = Number(dupOf.replace(/^#/, '').trim());
      if (!Number.isInteger(n) || !ctx.issues.some((i) => i.number === n)) {
        setError('Give the number of the original issue.');
        return;
      }
      if (n === issue.number) {
        setError("An issue can't be a duplicate of itself.");
        return;
      }
      try {
        await closeIssue(issue.number, { outcome: 'duplicate', duplicateOf: n });
        await ctx.reload();
      } catch (err) {
        setError(errorText(err));
      }
      return;
    }
    if (!type || !priority || !labelId) {
      setError('Choose a type, a priority and the part of the app.');
      return;
    }
    if (priority === 'urgent' && !ownerId) {
      setError('Urgent issues need an owner.');
      return;
    }
    if (decision === 'assign' && !ownerId) {
      setError('Choose who should pick it up, or let it wait.');
      return;
    }
    if (decision === 'wait' && !reason.trim()) {
      setError('Say why it should wait.');
      return;
    }
    try {
      await updateIssue(issue.number, {
        type: type as IssueType,
        priority: priority as Priority,
        labelId,
        ownerId: ownerId || null,
      });
      if (decision === 'wait') await setState(issue.number, 'waiting', reason.trim());
      else await setState(issue.number, 'open');
      await ctx.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section aria-labelledby="triage-form-heading" className="panel">
      <h3 id="triage-form-heading">Triage</h3>
      <form onSubmit={submit} className="stack">
        <RadioButtonGroup legendText="Decision" name={`decision-${issue.number}`} valueSelected={decision} onChange={(v) => setDecision(String(v))} orientation="vertical">
          <RadioButton id={`d-assign-${issue.number}`} labelText="Give it an owner" value="assign" />
          <RadioButton id={`d-wait-${issue.number}`} labelText="Let it wait" value="wait" />
          <RadioButton id={`d-dup-${issue.number}`} labelText="Duplicate of another issue" value="duplicate" />
        </RadioButtonGroup>
        {decision === 'duplicate' ? (
          <TextInput id={`t-dup-${issue.number}`} labelText="Original issue number" placeholder="#123" value={dupOf} onChange={(e) => setDupOf(e.target.value)} />
        ) : (
          <>
            <Select id={`t-type-${issue.number}`} labelText="Type" value={type} onChange={(e) => setType(e.target.value)}>
              <SelectItem value="" text="Choose…" />
              <SelectItem value="bug" text="Bug" />
              <SelectItem value="request" text="Request" />
            </Select>
            <Select id={`t-priority-${issue.number}`} labelText="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <SelectItem value="" text="Choose…" />
              {PRIORITIES.map((p) => (
                <SelectItem key={p} value={p} text={PRIORITY_WORDS[p]} />
              ))}
            </Select>
            <Select id={`t-label-${issue.number}`} labelText="Part of the app" value={labelId} onChange={(e) => setLabelId(e.target.value)}>
              <SelectItem value="" text="Choose…" />
              {ctx.labels.map((l) => (
                <SelectItem key={l.id} value={l.id} text={l.name} />
              ))}
            </Select>
            <Select
              id={`t-owner-${issue.number}`}
              labelText={priority === 'urgent' ? 'Owner (required for urgent)' : 'Owner'}
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
            >
              <SelectItem value="" text="Nobody yet" />
              {ownerOptions(ctx).map((p) => (
                <SelectItem key={p.id} value={p.id} text={p.name} />
              ))}
            </Select>
            {decision === 'wait' && (
              <TextArea id={`t-reason-${issue.number}`} labelText="Why it should wait" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
            )}
          </>
        )}
        <ErrorNote message={error} />
        <Button type="submit" size="md">Save triage</Button>
      </form>
    </section>
  );
}

function DetailsForm({ ctx, issue }: { ctx: Ctx; issue: Issue }) {
  const [type, setType] = useState<string>(issue.type ?? '');
  const [priority, setPriority] = useState<string>(issue.priority ?? '');
  const [labelId, setLabelId] = useState<string>(issue.labelId ?? '');
  const [ownerId, setOwnerId] = useState<string>(issue.ownerId ?? '');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (priority === 'urgent' && !ownerId) {
      setError('Urgent issues need an owner.');
      return;
    }
    try {
      await updateIssue(issue.number, {
        type: (type || null) as IssueType | null,
        priority: (priority || null) as Priority | null,
        labelId: labelId || null,
        ownerId: ownerId || null,
      });
      await ctx.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section aria-labelledby="details-form-heading" className="panel">
      <h3 id="details-form-heading">Change details</h3>
      <form onSubmit={submit} className="stack">
        <Select id={`e-type-${issue.number}`} labelText="Type" value={type} onChange={(e) => setType(e.target.value)}>
          <SelectItem value="" text="Not set" />
          <SelectItem value="bug" text="Bug" />
          <SelectItem value="request" text="Request" />
        </Select>
        <Select id={`e-priority-${issue.number}`} labelText="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
          <SelectItem value="" text="Not set" />
          {PRIORITIES.map((p) => (
            <SelectItem key={p} value={p} text={PRIORITY_WORDS[p]} />
          ))}
        </Select>
        <Select id={`e-label-${issue.number}`} labelText="Part of the app" value={labelId} onChange={(e) => setLabelId(e.target.value)}>
          <SelectItem value="" text="Not set" />
          {ctx.labels.map((l) => (
            <SelectItem key={l.id} value={l.id} text={l.name} />
          ))}
        </Select>
        <Select id={`e-owner-${issue.number}`} labelText="Owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
          <SelectItem value="" text="Nobody" />
          {ownerOptions(ctx).map((p) => (
            <SelectItem key={p.id} value={p.id} text={p.name} />
          ))}
        </Select>
        <ErrorNote message={error} />
        <Button type="submit" size="md">Save details</Button>
      </form>
    </section>
  );
}

function StateForm({ ctx, issue }: { ctx: Ctx; issue: Issue }) {
  const choices = (['open', 'in_progress', 'waiting', 'new'] as const).filter((s) => s !== issue.state);
  const [next, setNext] = useState<string>(choices[0]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (next === 'waiting' && !reason.trim()) {
      setError('Say why it should wait.');
      return;
    }
    try {
      await setState(issue.number, next as Exclude<IssueState, 'closed'>, reason.trim() || undefined);
      setReason('');
      await ctx.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section aria-labelledby="state-form-heading" className="panel">
      <h3 id="state-form-heading">Move it along</h3>
      <form onSubmit={submit} className="stack">
        <Select id={`s-next-${issue.number}`} labelText="New state" value={next} onChange={(e) => setNext(e.target.value)}>
          {choices.map((s) => (
            <SelectItem key={s} value={s} text={s === 'new' ? 'New (back to triage)' : STATE_WORDS[s]} />
          ))}
        </Select>
        {next === 'waiting' && (
          <TextArea id={`s-reason-${issue.number}`} labelText="Why it should wait" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        )}
        <ErrorNote message={error} />
        <Button type="submit" size="md">Change state</Button>
      </form>
    </section>
  );
}

function CloseForm({ ctx, issue }: { ctx: Ctx; issue: Issue }) {
  const [outcome, setOutcome] = useState<string>('done');
  const [reason, setReason] = useState('');
  const [dupOf, setDupOf] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (outcome === 'done') {
        await closeIssue(issue.number, { outcome: 'done' });
      } else if (outcome === 'wont_do') {
        if (!reason.trim()) {
          setError("Say why it won't be done.");
          return;
        }
        await closeIssue(issue.number, { outcome: 'wont_do', reason: reason.trim() });
      } else {
        const n = Number(dupOf.replace(/^#/, '').trim());
        if (!Number.isInteger(n) || !ctx.issues.some((i) => i.number === n)) {
          setError('Give the number of the original issue.');
          return;
        }
        if (n === issue.number) {
          setError("An issue can't be a duplicate of itself.");
          return;
        }
        await closeIssue(issue.number, { outcome: 'duplicate', duplicateOf: n });
      }
      await ctx.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section aria-labelledby="close-form-heading" className="panel">
      <h3 id="close-form-heading">Close</h3>
      <form onSubmit={submit} className="stack">
        <RadioButtonGroup legendText="Outcome" name={`outcome-${issue.number}`} valueSelected={outcome} onChange={(v) => setOutcome(String(v))} orientation="vertical">
          <RadioButton id={`o-done-${issue.number}`} labelText="Done" value="done" />
          <RadioButton id={`o-wont-${issue.number}`} labelText="Won't do" value="wont_do" />
          <RadioButton id={`o-dup-${issue.number}`} labelText="Duplicate" value="duplicate" />
        </RadioButtonGroup>
        {outcome === 'wont_do' && (
          <TextArea id={`c-reason-${issue.number}`} labelText="Why it won't be done" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        )}
        {outcome === 'duplicate' && (
          <TextInput id={`c-dup-${issue.number}`} labelText="Original issue number" placeholder="#123" value={dupOf} onChange={(e) => setDupOf(e.target.value)} />
        )}
        <ErrorNote message={error} />
        <Button type="submit" kind="danger" size="md">Close issue</Button>
      </form>
    </section>
  );
}

function ReopenForm({ ctx, issue }: { ctx: Ctx; issue: Issue }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!reason.trim()) {
      setError('Say why it needs reopening.');
      return;
    }
    try {
      await reopenIssue(issue.number, reason.trim());
      setReason('');
      await ctx.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section aria-labelledby="reopen-form-heading" className="panel">
      <h3 id="reopen-form-heading">Reopen</h3>
      <p>It goes back to {personName(ctx, issue.ownerId)}, who decides whether to handle it or send it back to triage.</p>
      <form onSubmit={submit} className="stack">
        <TextArea id={`r-reason-${issue.number}`} labelText="Why it's back" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        <ErrorNote message={error} />
        <Button type="submit" size="md">Reopen issue</Button>
      </form>
    </section>
  );
}

function CommentForm({ ctx, issue }: { ctx: Ctx; issue: Issue }) {
  const [body, setBody] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!body.trim()) {
      setError('A comment needs some text.');
      return;
    }
    try {
      await addComment(issue.number, body.trim());
      setBody('');
      await ctx.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <TextArea id={`comment-${issue.number}`} labelText="Add a comment" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
      <ErrorNote message={error} />
      <Button type="submit" size="md">Post comment</Button>
    </form>
  );
}

function fieldValue(ctx: Data, ev: HistoryEvent, v: string | null): string {
  if (v === null) return 'none';
  if (ev.field === 'owner') return personName(ctx, v);
  if (ev.field === 'label') return labelName(ctx, v);
  if (ev.field === 'state') return STATE_WORDS[v as IssueState] ?? v;
  if (ev.field === 'priority') return PRIORITY_WORDS[v as Priority] ?? v;
  if (ev.field === 'type') return TYPE_WORDS[v as IssueType] ?? v;
  if (ev.field === 'outcome') {
    if (v === 'done') return 'done';
    if (v === 'wont_do') return "won't do";
    if (v === 'duplicate') return ev.duplicateOf ? `duplicate of #${ev.duplicateOf}` : 'duplicate';
  }
  return v;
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

function eventText(ctx: Data, ev: HistoryEvent): string {
  const who = personName(ctx, ev.by);
  if (ev.field === 'filed') return `${who} filed the issue`;
  return `${who} changed ${FIELD_WORDS[ev.field]} from ${fieldValue(ctx, ev, ev.from)} to ${fieldValue(ctx, ev, ev.to)}`;
}

function IssueDetail({ ctx, issue }: { ctx: Ctx; issue: Issue }) {
  const isTeam = ctx.user.role !== 'support';
  const events = ctx.history.filter((h) => h.issueNumber === issue.number).sort((a, b) => a.at.localeCompare(b.at));
  const comments = ctx.comments.filter((c) => c.issueNumber === issue.number).sort((a, b) => a.at.localeCompare(b.at));
  const duplicates = ctx.issues.filter((i) => i.duplicateOf === issue.number && i.outcome === 'duplicate');
  const reopen = issue.state !== 'closed' ? [...events].reverse().find((h) => h.field === 'state' && h.from === 'closed' && h.to === 'open') : undefined;
  const original = issue.duplicateOf ? ctx.issues.find((i) => i.number === issue.duplicateOf) : undefined;

  return (
    <article aria-labelledby="detail-heading" className="detail">
      <h2 id="detail-heading">
        #{issue.number} {issue.title}
      </h2>
      <dl className="facts">
        <dt>Status</dt>
        <dd>{statusWords(issue)}</dd>
        <dt>Type</dt>
        <dd>{issue.type ? TYPE_WORDS[issue.type] : 'Not decided'}</dd>
        <dt>Priority</dt>
        <dd>{issue.priority ? PRIORITY_WORDS[issue.priority] : 'Not decided'}</dd>
        <dt>Part of the app</dt>
        <dd>{labelName(ctx, issue.labelId)}</dd>
        <dt>Owner</dt>
        <dd>{personName(ctx, issue.ownerId)}</dd>
        <dt>Filed by</dt>
        <dd>
          {personName(ctx, issue.filedBy)} on {shortDate(issue.createdAt)}
          {issue.studio ? ` for ${issue.studio}` : ''}
        </dd>
        <dt>Last activity</dt>
        <dd>{shortDate(issue.updatedAt)}</dd>
      </dl>
      {issue.body && <p className="body">{issue.body}</p>}
      {issue.state === 'closed' && (
        <p className="outcome">
          {outcomeWords(issue)}
          {original ? ` (${original.title})` : ''}
          {issue.closedBy ? `, by ${personName(ctx, issue.closedBy)}` : ''}
          {issue.closedAt ? ` on ${shortDate(issue.closedAt)}` : ''}
        </p>
      )}
      {reopen && (
        <p className="outcome">
          Reopened by {personName(ctx, reopen.by)} on {shortDate(reopen.at)}
          {reopen.reason ? `: ${reopen.reason}` : ''}
        </p>
      )}

      {duplicates.length > 0 && (
        <section aria-labelledby="dups-heading">
          <h3 id="dups-heading">Also reported as</h3>
          <ul className="plain">
            {duplicates.map((d) => (
              <li key={d.number}>
                <Button kind="ghost" size="sm" onClick={() => ctx.open(d.number)}>
                  #{d.number} {d.title}
                </Button>{' '}
                reported by {d.studio ?? `the team (${personName(ctx, d.filedBy)})`}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isTeam && issue.state === 'new' && <TriageForm key={`tri-${issue.number}-${issue.updatedAt}`} ctx={ctx} issue={issue} />}
      {isTeam && issue.state !== 'new' && issue.state !== 'closed' && (
        <>
          <DetailsForm key={`det-${issue.number}-${issue.updatedAt}`} ctx={ctx} issue={issue} />
          <StateForm key={`st-${issue.number}-${issue.updatedAt}`} ctx={ctx} issue={issue} />
        </>
      )}
      {isTeam && issue.state !== 'closed' && <CloseForm key={`cl-${issue.number}-${issue.updatedAt}`} ctx={ctx} issue={issue} />}
      {issue.state === 'closed' && <ReopenForm key={`ro-${issue.number}`} ctx={ctx} issue={issue} />}

      <section aria-labelledby="timeline-heading">
        <h3 id="timeline-heading">Timeline</h3>
        <ol className="plain">
          {events.map((ev) => (
            <li key={ev.id}>
              {shortDate(ev.at)}: {eventText(ctx, ev)}
              {ev.reason ? `. Reason: ${ev.reason}` : ''}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="comments-heading">
        <h3 id="comments-heading">Comments</h3>
        {comments.length === 0 && <p>No comments yet.</p>}
        <ul className="plain">
          {comments.map((c) => (
            <li key={c.id}>
              <p className="meta">
                {personName(ctx, c.by)} on {shortDate(c.at)}
              </p>
              <p>{c.body}</p>
            </li>
          ))}
        </ul>
        <CommentForm ctx={ctx} issue={issue} />
      </section>
    </article>
  );
}

function TriageView({ ctx }: { ctx: Ctx }) {
  const pile = ctx.issues.filter((i) => i.state === 'new').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <section aria-labelledby="triage-heading">
      <h2 id="triage-heading">Triage</h2>
      <p>
        {pile.length} new {pile.length === 1 ? 'issue' : 'issues'}, oldest first. Open one to decide its type, priority, part of the app, and owner or wait.
      </p>
      <IssueList ctx={ctx} issues={pile} empty="Nothing left to triage." extra={(i) => `filed ${shortDate(i.createdAt)}`} />
    </section>
  );
}

function AllIssuesView({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState('');
  const [mine, setMine] = useState(false);
  const list = ctx.issues
    .filter((i) => !mine || (i.ownerId === ctx.user.id && i.state !== 'closed'))
    .filter((i) => matches(i, query))
    .sort((a, b) => b.number - a.number);
  return (
    <section aria-labelledby="all-heading">
      <h2 id="all-heading">All issues</h2>
      <div className="stack">
        <SearchField id="search-all" value={query} onChange={setQuery} />
        <Checkbox id="assigned-to-me" labelText="Assigned to me" checked={mine} onChange={(_, { checked }) => setMine(checked)} />
      </div>
      <p role="status">
        {list.length} {list.length === 1 ? 'issue' : 'issues'}
      </p>
      <IssueList ctx={ctx} issues={list} empty="No issues match." />
      <FileForm ctx={ctx} />
    </section>
  );
}

function MondayView({ ctx }: { ctx: Ctx }) {
  const live = ctx.issues.filter((i) => i.state !== 'closed');
  const byPriority = (a: Issue, b: Issue) =>
    (a.priority ? PRIORITY_RANK[a.priority] : 9) - (b.priority ? PRIORITY_RANK[b.priority] : 9) || a.createdAt.localeCompare(b.createdAt);
  const urgentUnowned = live.filter((i) => i.priority === 'urgent' && !i.ownerId).sort(byPriority);
  const urgentOwned = live.filter((i) => i.priority === 'urgent' && i.ownerId).sort(byPriority);
  const unowned = live.filter((i) => !i.ownerId && i.priority !== 'urgent' && i.state !== 'new').sort(byPriority);
  const quiet = live
    .filter((i) => i.ownerId && i.state !== 'waiting' && daysSince(i.updatedAt) >= QUIET_DAYS)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  const pileCount = live.filter((i) => i.state === 'new').length;
  const open = [...live].sort(byPriority);
  return (
    <section aria-labelledby="monday-heading">
      <h2 id="monday-heading">Monday review</h2>
      <section aria-labelledby="m-urgent-unowned">
        <h3 id="m-urgent-unowned">Urgent and nobody owns it ({urgentUnowned.length})</h3>
        <IssueList ctx={ctx} issues={urgentUnowned} empty="Every urgent issue has an owner." />
      </section>
      <section aria-labelledby="m-urgent">
        <h3 id="m-urgent">Urgent ({urgentOwned.length})</h3>
        <IssueList ctx={ctx} issues={urgentOwned} empty="No other urgent issues." />
      </section>
      <section aria-labelledby="m-unowned">
        <h3 id="m-unowned">Nobody owns it ({unowned.length})</h3>
        <p>Not counting {pileCount} still in the triage pile.</p>
        <IssueList ctx={ctx} issues={unowned} empty="Everything decided has an owner." />
      </section>
      <section aria-labelledby="m-quiet">
        <h3 id="m-quiet">Gone quiet ({quiet.length})</h3>
        <p>Owned, not waiting, and nothing has happened for {QUIET_DAYS} days or more.</p>
        <IssueList ctx={ctx} issues={quiet} empty="Nothing has gone quiet." extra={(i) => `quiet for ${daysSince(i.updatedAt)} days`} />
      </section>
      <section aria-labelledby="m-open">
        <h3 id="m-open">Everything open ({open.length})</h3>
        <IssueList ctx={ctx} issues={open} empty="Nothing open." />
      </section>
    </section>
  );
}

function SupportView({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState('');
  const list = ctx.issues.filter((i) => matches(i, query)).sort((a, b) => b.number - a.number);
  return (
    <section aria-labelledby="support-heading">
      <h2 id="support-heading">Look up and file issues</h2>
      <SearchField id="search-support" value={query} onChange={setQuery} />
      <p role="status">
        {list.length} {list.length === 1 ? 'issue' : 'issues'}
      </p>
      <IssueList ctx={ctx} issues={list} empty="No issues match. File it below." />
      <FileForm ctx={ctx} />
    </section>
  );
}

async function fetchAll(): Promise<Data> {
  const [user, people, labels, issues, comments, history] = await Promise.all([
    getCurrentUser(),
    getPeople(),
    getLabels(),
    getIssues(),
    getComments(),
    getHistory(),
  ]);
  return { user, people, labels, issues, comments, history };
}

export default function App() {
  const [data, setData] = useState<Data | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [loadError, setLoadError] = useState('');

  const reload = useCallback(async () => {
    try {
      setData(await fetchAll());
    } catch (err) {
      setLoadError(errorText(err));
    }
  }, []);

  useEffect(() => {
    let live = true;
    fetchAll().then(
      (d) => {
        if (live) setData(d);
      },
      (err: unknown) => {
        if (live) setLoadError(errorText(err));
      },
    );
    return () => {
      live = false;
    };
  }, []);

  const ctx: Ctx | null = useMemo(() => (data ? { ...data, reload, open: setSelected } : null), [data, reload]);

  if (loadError) return <InlineNotification kind="error" title="Couldn't load issues" subtitle={loadError} hideCloseButton />;
  if (!ctx) return <p className="page">Loading issues…</p>;

  const issue = selected !== null ? ctx.issues.find((i) => i.number === selected) : undefined;
  const isSupport = ctx.user.role === 'support';

  return (
    <div className="page">
      <header className="top">
        <h1>Larkspur issues</h1>
        <p>
          Signed in as {ctx.user.name} ({ctx.user.role === 'support' ? 'support access' : ctx.user.role})
        </p>
      </header>
      <div className="layout">
        <main className="views">
          {isSupport ? (
            <SupportView ctx={ctx} />
          ) : (
            <Tabs>
              <TabList aria-label="Views">
                <Tab>Triage</Tab>
                <Tab>All issues</Tab>
                <Tab>Monday review</Tab>
              </TabList>
              <TabPanels>
                <TabPanel>
                  <TriageView ctx={ctx} />
                </TabPanel>
                <TabPanel>
                  <AllIssuesView ctx={ctx} />
                </TabPanel>
                <TabPanel>
                  <MondayView ctx={ctx} />
                </TabPanel>
              </TabPanels>
            </Tabs>
          )}
        </main>
        <aside className="side" aria-label="Selected issue">
          {issue ? <IssueDetail key={issue.number} ctx={ctx} issue={issue} /> : <p>Choose an issue to see it here.</p>}
        </aside>
      </div>
    </div>
  );
}
