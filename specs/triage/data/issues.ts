// Larkspur issues API (local mock). Copied into the project as src/api/issues.ts.
// Read it; don't change it. Data lives in memory and resets when the page reloads.
// Issues are identified by their number (shown as #123). Times are ISO strings in UTC (YYYY-MM-DDTHH:MM:SSZ).

import data from './items.json';

export interface Person {
  id: string;
  name: string;
  role: 'lead' | 'engineer' | 'support';
}

/** A part of the app an issue can be about. */
export interface Label {
  id: string;
  name: string;
}

export type IssueType = 'bug' | 'request';
export type Priority = 'urgent' | 'high' | 'medium' | 'low';
export type IssueState = 'new' | 'open' | 'in_progress' | 'waiting' | 'closed';
export type Outcome = 'done' | 'wont_do' | 'duplicate';

export interface Issue {
  number: number;
  title: string;
  body: string;
  /** Null until someone decides. */
  type: IssueType | null;
  priority: Priority | null;
  /** The label for the part of the app it's about. */
  labelId: string | null;
  /** Person id of whoever should pick it up. */
  ownerId: string | null;
  state: IssueState;
  /** Set while the state is 'waiting'. */
  waitingReason: string | null;
  /** Person id of whoever filed it. */
  filedBy: string;
  /** The studio that reported it, when it came in through support; null when the team filed it. */
  studio: string | null;
  createdAt: string;
  /** The last time anything happened on the issue: a change or a comment. */
  updatedAt: string;
  /** Set while the state is 'closed'. */
  outcome: Outcome | null;
  /** Set when the outcome is 'wont_do'. */
  outcomeReason: string | null;
  /** Set when the outcome is 'duplicate': the number of the issue it duplicates. */
  duplicateOf: number | null;
  closedAt: string | null;
  closedBy: string | null;
}

export interface Comment {
  id: string;
  issueNumber: number;
  /** Person id. */
  by: string;
  at: string;
  body: string;
}

/** One recorded change to an issue. `from` and `to` are the field's values before and after (person ids for owner, label ids for label). */
export interface HistoryEvent {
  id: string;
  issueNumber: number;
  /** Person id. */
  by: string;
  at: string;
  field: 'filed' | 'state' | 'type' | 'priority' | 'label' | 'owner' | 'outcome';
  from: string | null;
  to: string | null;
  /** The reason given, for waiting, won't do and reopening. */
  reason: string | null;
  /** For an outcome of 'duplicate': the number of the issue it duplicates. */
  duplicateOf: number | null;
}

const people: Person[] = structuredClone(data.people as Person[]);
const labels: Label[] = structuredClone(data.labels as Label[]);
let issues: Issue[] = structuredClone(data.issues as Issue[]);
let comments: Comment[] = structuredClone(data.comments as Comment[]);
let history: HistoryEvent[] = structuredClone(data.history as HistoryEvent[]);

const delay = <T>(value: T, ms = 150) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

function log(fn: string, args: unknown) {
  const w = window as unknown as { __mockLog?: { fn: string; args: unknown }[] };
  (w.__mockLog ??= []).push({ fn, args: structuredClone(args) });
}

/** Today's date (YYYY-MM-DD). */
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function now(): string {
  return new Date().toISOString().slice(0, 19) + 'Z';
}

/**
 * The signed-in user. For local use, `?user=support` (or lead, engineer, or a person's id such as `?user=kofi`) picks one;
 * `engineer` is the first engineer. Default is the lead.
 */
export function getCurrentUser(): Promise<Person> {
  const key = new URLSearchParams(window.location.search).get('user');
  const lead = people.find((p) => p.role === 'lead')!;
  const user = people.find((p) => p.id === key) ?? people.find((p) => p.role === key) ?? lead;
  return delay(structuredClone(user));
}

export function getPeople(): Promise<Person[]> {
  return delay(structuredClone(people));
}

export function getLabels(): Promise<Label[]> {
  return delay(structuredClone(labels));
}

export function getIssues(): Promise<Issue[]> {
  return delay(structuredClone(issues));
}

/** Comments on every issue, or on one issue when a number is given. */
export function getComments(issueNumber?: number): Promise<Comment[]> {
  return delay(structuredClone(comments.filter((c) => issueNumber === undefined || c.issueNumber === issueNumber)));
}

/** Recorded changes on every issue, or on one issue when a number is given. */
export function getHistory(issueNumber?: number): Promise<HistoryEvent[]> {
  return delay(structuredClone(history.filter((h) => issueNumber === undefined || h.issueNumber === issueNumber)));
}

async function teamMember(): Promise<Person> {
  const user = await getCurrentUser();
  if (user.role === 'support') throw new Error('Support access can file, comment on and reopen issues, but not change type, priority, label, owner or state');
  return user;
}

function find(issueNumber: number): Issue {
  const issue = issues.find((i) => i.number === issueNumber);
  if (!issue) throw new Error(`No issue #${issueNumber}`);
  return issue;
}

function record(issue: Issue, by: Person, at: string, field: HistoryEvent['field'], from: string | null, to: string | null, reason: string | null = null, duplicateOf: number | null = null) {
  history = [...history, { id: `h-${history.length + 1}-${Date.now()}`, issueNumber: issue.number, by: by.id, at, field, from, to, reason, duplicateOf }];
  issue.updatedAt = at;
}

/** File a new issue. It starts in the 'new' state with no type, priority, label or owner. */
export async function fileIssue(f: { title: string; body: string; studio?: string | null }): Promise<Issue> {
  log('fileIssue', f);
  const user = await getCurrentUser();
  if (!f.title.trim()) throw new Error('An issue needs a title');
  const at = now();
  const number = Math.max(0, ...issues.map((i) => i.number)) + 1;
  const issue: Issue = {
    number, title: f.title.trim(), body: f.body, type: null, priority: null, labelId: null, ownerId: null, state: 'new', waitingReason: null,
    filedBy: user.id, studio: f.studio?.trim() || null, createdAt: at, updatedAt: at, outcome: null, outcomeReason: null, duplicateOf: null, closedAt: null, closedBy: null,
  };
  issues = [...issues, issue];
  record(issue, user, at, 'filed', null, null);
  return delay(structuredClone(issue));
}

/** Add a comment to an issue (open or closed). */
export async function addComment(issueNumber: number, body: string): Promise<Comment> {
  log('addComment', { issueNumber, body });
  const user = await getCurrentUser();
  const issue = find(issueNumber);
  if (!body.trim()) throw new Error('A comment needs some text');
  const at = now();
  const comment: Comment = { id: `c-${comments.length + 1}-${Date.now()}`, issueNumber, by: user.id, at, body };
  comments = [...comments, comment];
  issue.updatedAt = at;
  return delay(structuredClone(comment));
}

/** Set any of an issue's type, priority, label and owner (null clears it). Each change is recorded. Doesn't change the state. */
export async function updateIssue(issueNumber: number, changes: { type?: IssueType | null; priority?: Priority | null; labelId?: string | null; ownerId?: string | null }): Promise<Issue> {
  log('updateIssue', { issueNumber, changes });
  const user = await teamMember();
  const issue = find(issueNumber);
  if (issue.state === 'closed') throw new Error(`#${issueNumber} is closed; reopen it to change it`);
  if (changes.type != null && !['bug', 'request'].includes(changes.type)) throw new Error(`Unknown type ${changes.type}`);
  if (changes.priority != null && !['urgent', 'high', 'medium', 'low'].includes(changes.priority)) throw new Error(`Unknown priority ${changes.priority}`);
  if (changes.labelId != null && !labels.some((l) => l.id === changes.labelId)) throw new Error(`No label ${changes.labelId}`);
  if (changes.ownerId != null) {
    const owner = people.find((p) => p.id === changes.ownerId);
    if (!owner) throw new Error(`No person ${changes.ownerId}`);
    if (owner.role === 'support') throw new Error(`${owner.name} has support access and can't own issues`);
  }
  const at = now();
  const fields = [['type', 'type'], ['priority', 'priority'], ['labelId', 'label'], ['ownerId', 'owner']] as const;
  for (const [key, field] of fields) {
    const next = changes[key];
    if (next === undefined || next === issue[key]) continue;
    record(issue, user, at, field, issue[key], next);
    (issue as unknown as Record<string, string | null>)[key] = next;
  }
  return delay(structuredClone(issue));
}

/** Move an open issue to another state, with an optional reason. Closing and reopening have their own functions. */
export async function setState(issueNumber: number, state: Exclude<IssueState, 'closed'>, reason?: string): Promise<Issue> {
  log('setState', { issueNumber, state, reason });
  const user = await teamMember();
  const issue = find(issueNumber);
  if (!['new', 'open', 'in_progress', 'waiting'].includes(state)) throw new Error(`Unknown state ${state}`);
  if (issue.state === 'closed') throw new Error(`#${issueNumber} is closed; reopen it instead`);
  if (issue.state === state) throw new Error(`#${issueNumber} is already ${state.replace('_', ' ')}`);
  const at = now();
  const why = reason?.trim() || null;
  record(issue, user, at, 'state', issue.state, state, why);
  issue.state = state;
  issue.waitingReason = state === 'waiting' ? why : null;
  return delay(structuredClone(issue));
}

/** Close an issue with an outcome: done, won't do (optionally with a reason), or a duplicate of another issue. */
export async function closeIssue(issueNumber: number, c: { outcome: 'done' } | { outcome: 'wont_do'; reason?: string } | { outcome: 'duplicate'; duplicateOf: number }): Promise<Issue> {
  log('closeIssue', { issueNumber, ...c });
  const user = await teamMember();
  const issue = find(issueNumber);
  if (issue.state === 'closed') throw new Error(`#${issueNumber} is already closed`);
  let reason: string | null = null;
  let duplicateOf: number | null = null;
  if (c.outcome === 'wont_do') {
    reason = c.reason?.trim() || null;
  } else if (c.outcome === 'duplicate') {
    if (c.duplicateOf === issueNumber) throw new Error("An issue can't be a duplicate of itself");
    find(c.duplicateOf);
    duplicateOf = c.duplicateOf;
  } else if (c.outcome !== 'done') {
    throw new Error('Unknown outcome');
  }
  const at = now();
  record(issue, user, at, 'state', issue.state, 'closed');
  record(issue, user, at, 'outcome', null, c.outcome, reason, duplicateOf);
  Object.assign(issue, { state: 'closed', waitingReason: null, outcome: c.outcome, outcomeReason: reason, duplicateOf, closedAt: at, closedBy: user.id });
  return delay(structuredClone(issue));
}

/** Reopen a closed issue, with an optional reason. It becomes 'open'; its type, priority, label and owner are kept. */
export async function reopenIssue(issueNumber: number, reason?: string): Promise<Issue> {
  log('reopenIssue', { issueNumber, reason });
  const user = await getCurrentUser();
  const issue = find(issueNumber);
  if (issue.state !== 'closed') throw new Error(`#${issueNumber} isn't closed`);
  const at = now();
  record(issue, user, at, 'outcome', issue.outcome, null);
  record(issue, user, at, 'state', 'closed', 'open', reason?.trim() || null);
  Object.assign(issue, { state: 'open', outcome: null, outcomeReason: null, duplicateOf: null, closedAt: null, closedBy: null });
  return delay(structuredClone(issue));
}
