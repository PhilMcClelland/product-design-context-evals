import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
import {
  amountPaid,
  balance,
  createDraft,
  getClients,
  getCurrentUser,
  getInvoices,
  getPayments,
  invoiceTotal,
  lineTotal,
  recordTransfer,
  sendInvoice,
  today,
  updateDraft,
} from './api/invoices';
import type { Client, Invoice, InvoiceLine, Payment, User } from './api/invoices';
import './App.css';

/* ---------- formatting and small helpers ---------- */

const currency = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const fmt = (cents: number) => currency.format(cents / 100);

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-CA', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

/** "1,500.00", "$1500" or "1500" to cents; null when it isn't an amount. */
function parseMoney(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

const centsToField = (cents: number) => (cents / 100).toFixed(2);

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/* ---------- derived rows ---------- */

type InvoiceState = 'draft' | 'paid' | 'overdue' | 'part-paid' | 'sent';

interface Row {
  inv: Invoice;
  client: Client;
  total: number;
  paid: number;
  left: number;
  state: InvoiceState;
  daysLate: number;
}

function buildRows(invoices: Invoice[], payments: Payment[], clients: Client[], now: string): Row[] {
  const byId = new Map(clients.map((c) => [c.id, c]));
  return invoices.map((inv) => {
    const client = byId.get(inv.clientId) ?? { id: inv.clientId, name: inv.clientId, email: '', paymentTermsDays: 30 };
    const total = invoiceTotal(inv);
    const paid = amountPaid(inv, payments);
    const left = balance(inv, payments);
    let state: InvoiceState = 'sent';
    let daysLate = 0;
    if (inv.status === 'draft') state = 'draft';
    else if (left <= 0) state = 'paid';
    else if (inv.dueDate && inv.dueDate < now) {
      state = 'overdue';
      daysLate = daysBetween(inv.dueDate, now);
    } else if (paid > 0) state = 'part-paid';
    return { inv, client, total, paid, left, state, daysLate };
  });
}

/** Oldest first: by due date, then issue date, then number. */
function oldestFirst(a: Row, b: Row): number {
  return (a.inv.dueDate ?? '').localeCompare(b.inv.dueDate ?? '') || (a.inv.issuedOn ?? '').localeCompare(b.inv.issuedOn ?? '') || (a.inv.number ?? '').localeCompare(b.inv.number ?? '');
}

interface ClientOwed {
  client: Client;
  owed: number;
  overdue: number;
  notDue: number;
  oldestDaysLate: number;
  overdueRows: Row[];
}

/** What each client still owes on sent invoices (drafts are never owed). */
function owedByClient(rows: Row[], clients: Client[]): ClientOwed[] {
  return clients
    .map((client) => {
      const open = rows.filter((r) => r.client.id === client.id && r.inv.status === 'sent' && r.left > 0);
      const overdueRows = open.filter((r) => r.state === 'overdue').sort(oldestFirst);
      const overdue = overdueRows.reduce((s, r) => s + r.left, 0);
      const owed = open.reduce((s, r) => s + r.left, 0);
      return { client, owed, overdue, notDue: owed - overdue, oldestDaysLate: overdueRows[0]?.daysLate ?? 0, overdueRows };
    })
    .sort((a, b) => b.owed - a.owed || a.client.name.localeCompare(b.client.name));
}

/** Matches a client name, or an invoice number ("INV-0012", "0012" or "12"). */
function matchesLookup(row: Row, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (row.client.name.toLowerCase().includes(q)) return true;
  const num = row.inv.number;
  if (!num) return false;
  if (num.toLowerCase().includes(q)) return true;
  const digits = q.replace(/\D/g, '');
  return digits !== '' && /^(inv)?[\s-]*\d+$/.test(q) && Number(num.slice(4)) === Number(digits);
}

const STATE_LABEL: Record<InvoiceState, string> = {
  draft: 'Draft',
  paid: 'Paid',
  overdue: 'Overdue',
  'part-paid': 'Part-paid',
  sent: 'Sent',
};

function StateBadge({ row }: { row: Row }) {
  const label = row.state === 'overdue' ? `Overdue ${row.daysLate} ${row.daysLate === 1 ? 'day' : 'days'}` : STATE_LABEL[row.state];
  return <span className={`badge badge-${row.state}`}>{label}</span>;
}

/* ---------- data ---------- */

interface Books {
  user: User;
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
}

async function loadBooks(): Promise<Books> {
  const [user, clients, invoices, payments] = await Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()]);
  return { user, clients, invoices, payments };
}

/* ---------- generic pieces ---------- */

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} className="dialog">
      <div className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="quiet" onClick={onClose}>
          Close
        </button>
      </div>
      {children}
    </dialog>
  );
}

interface TabDef {
  id: string;
  label: string;
  content: ReactNode;
}

function Tabs({ tabs, active, onChange, label }: { tabs: TabDef[]; active: string; onChange: (id: string) => void; label: string }) {
  const base = useId();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = tabs.findIndex((t) => t.id === active);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next].id);
    refs.current[tabs[next].id]?.focus();
  }
  return (
    <>
      <div role="tablist" aria-label={label} className="tablist" onKeyDown={onKey}>
        {tabs.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${t.id}`}
            aria-controls={`${base}-panel-${t.id}`}
            aria-selected={t.id === active}
            tabIndex={t.id === active ? 0 : -1}
            onClick={() => onChange(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" id={`${base}-panel-${t.id}`} aria-labelledby={`${base}-tab-${t.id}`} hidden={t.id !== active} tabIndex={0} className="panel">
          {t.id === active ? t.content : null}
        </div>
      ))}
    </>
  );
}

/* ---------- what's owed and who's late ---------- */

function OwedSummary({ owed, onOpenClient }: { owed: ClientOwed[]; onOpenClient: (clientId: string) => void }) {
  const total = owed.reduce((s, o) => s + o.owed, 0);
  const overdue = owed.reduce((s, o) => s + o.overdue, 0);
  return (
    <section aria-labelledby="owed-h">
      <h2 id="owed-h">What's still owed</h2>
      <p className="totals">
        Studio total owed <strong>{fmt(total)}</strong>, of which <strong>{fmt(overdue)}</strong> is overdue. Drafts aren't counted until they're sent.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Client</th>
            <th scope="col" className="num">Owed</th>
            <th scope="col" className="num">Overdue</th>
            <th scope="col" className="num">Not yet due</th>
          </tr>
        </thead>
        <tbody>
          {owed.map((o) => (
            <tr key={o.client.id}>
              <th scope="row">
                <button type="button" className="link" onClick={() => onOpenClient(o.client.id)}>
                  {o.client.name}
                </button>
              </th>
              <td className="num">{o.owed ? fmt(o.owed) : 'Nothing owed'}</td>
              <td className={`num ${o.overdue ? 'late' : ''}`}>{o.overdue ? fmt(o.overdue) : '—'}</td>
              <td className="num">{o.notDue ? fmt(o.notDue) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ChaseList({ owed, onOpenInvoice }: { owed: ClientOwed[]; onOpenInvoice: (id: string) => void }) {
  const late = owed.filter((o) => o.overdue > 0).sort((a, b) => b.oldestDaysLate - a.oldestDaysLate);
  const overdue = late.reduce((s, o) => s + o.overdue, 0);
  return (
    <section aria-labelledby="chase-h">
      <h2 id="chase-h">Who to chase</h2>
      <p className="totals">
        {late.length} {late.length === 1 ? 'client is' : 'clients are'} late, <strong>{fmt(overdue)}</strong> overdue in all. Longest overdue first; money that isn't due yet is shown separately.
      </p>
      {late.length === 0 ? (
        <p>Nobody is late.</p>
      ) : (
        <ul className="chase">
          {late.map((o) => (
            <li key={o.client.id}>
              <h3>
                {o.client.name} <span className="late">{fmt(o.overdue)} overdue</span>
              </h3>
              <p className="muted">
                {o.notDue ? `${fmt(o.notDue)} more is owed but not due yet. ` : ''}Total owed {fmt(o.owed)}. {o.client.email}
              </p>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Invoice</th>
                    <th scope="col">Was due</th>
                    <th scope="col" className="num">Days past due</th>
                    <th scope="col" className="num">Left to pay</th>
                  </tr>
                </thead>
                <tbody>
                  {o.overdueRows.map((r) => (
                    <tr key={r.inv.id}>
                      <th scope="row">
                        <button type="button" className="link" onClick={() => onOpenInvoice(r.inv.id)}>
                          {r.inv.number}
                        </button>
                      </th>
                      <td>{fmtDate(r.inv.dueDate)}</td>
                      <td className="num">{r.daysLate}</td>
                      <td className="num">{fmt(r.left)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- ledger and invoice detail ---------- */

function Ledger({ rows, canWrite, onOpenInvoice, onOpenDraft }: { rows: Row[]; canWrite: boolean; onOpenInvoice: (id: string) => void; onOpenDraft: (id: string) => void }) {
  const shown = rows
    .filter((r) => canWrite || r.state !== 'draft')
    .sort((a, b) => (a.state === 'draft' ? 0 : 1) - (b.state === 'draft' ? 0 : 1) || (b.inv.number ?? '').localeCompare(a.inv.number ?? ''));
  if (shown.length === 0) return <p>No invoices match.</p>;
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Invoice</th>
          <th scope="col">Client</th>
          <th scope="col">Issued</th>
          <th scope="col">Due</th>
          <th scope="col" className="num">Total</th>
          <th scope="col" className="num">Paid</th>
          <th scope="col" className="num">Left to pay</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {shown.map((r) => (
          <tr key={r.inv.id}>
            <th scope="row">
              {r.state === 'draft' ? (
                <button type="button" className="link" onClick={() => onOpenDraft(r.inv.id)} aria-label={`Continue draft for ${r.client.name}`}>
                  Continue draft
                </button>
              ) : (
                <button type="button" className="link" onClick={() => onOpenInvoice(r.inv.id)}>
                  {r.inv.number}
                </button>
              )}
            </th>
            <td>{r.client.name}</td>
            <td>{fmtDate(r.inv.issuedOn)}</td>
            <td>{fmtDate(r.inv.dueDate)}</td>
            <td className="num">{fmt(r.total)}</td>
            <td className="num">{r.state === 'draft' ? '—' : fmt(r.paid)}</td>
            <td className="num">{r.state === 'draft' ? 'Not sent' : fmt(r.left)}</td>
            <td>
              <StateBadge row={r} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function InvoiceDetail({ row, payments, canWrite, onRecordPayment }: { row: Row; payments: Payment[]; canWrite: boolean; onRecordPayment: (clientId: string) => void }) {
  const mine = payments.filter((p) => p.invoiceId === row.inv.id).sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
  return (
    <div className="detail">
      <p>
        <StateBadge row={row} /> {row.client.name}, issued {fmtDate(row.inv.issuedOn)}, due {fmtDate(row.inv.dueDate)} (Net {row.client.paymentTermsDays}).
      </p>
      <LinesTable lines={row.inv.lines} />
      <dl className="figures">
        <dt>Total</dt>
        <dd>{fmt(row.total)}</dd>
        <dt>Paid</dt>
        <dd>{fmt(row.paid)}</dd>
        <dt>Left to pay</dt>
        <dd>
          <strong>{fmt(row.left)}</strong>
        </dd>
      </dl>
      <h3>Payments received</h3>
      {mine.length === 0 ? (
        <p>No payments yet.</p>
      ) : (
        <ul>
          {mine.map((p) => (
            <li key={p.id}>
              {fmt(p.amountCents)} arrived {fmtDate(p.receivedOn)}
              {p.reference ? ` (ref. ${p.reference})` : ''}
            </li>
          ))}
        </ul>
      )}
      <p className="muted">This invoice has been sent, so its lines can't be changed.</p>
      {canWrite && row.left > 0 ? (
        <button type="button" onClick={() => onRecordPayment(row.client.id)}>
          Record a payment from {row.client.name}
        </button>
      ) : null}
    </div>
  );
}

function LinesTable({ lines }: { lines: InvoiceLine[] }) {
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Description</th>
          <th scope="col" className="num">Quantity</th>
          <th scope="col" className="num">Rate</th>
          <th scope="col" className="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l, i) => (
          <tr key={i}>
            <td>{l.description}</td>
            <td className="num">{l.quantity}</td>
            <td className="num">{fmt(l.unitPriceCents)}</td>
            <td className="num">{fmt(lineTotal(l))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ---------- draft detail ---------- */

/** A heading that takes focus when it appears, so the draft area is where the user lands. */
function FocusHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <h3 ref={ref} tabIndex={-1}>
      {children}
    </h3>
  );
}

function DraftDetail({ draft, client, onEdit, onSent, onClose }: { draft: Invoice; client: Client | undefined; onEdit: () => void; onSent: (inv: Invoice) => void; onClose: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    setError('');
    try {
      onSent(await sendInvoice(draft.id));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p>
        <span className="badge badge-draft">Draft</span> Not sent yet. {client?.name} pays on Net {client?.paymentTermsDays} terms; the invoice number and due date are set when it's sent.
      </p>
      <LinesTable lines={draft.lines} />
      <p className="totals">
        Total <strong>{fmt(invoiceTotal(draft))}</strong>
      </p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <div className="actions">
        <button type="button" disabled={busy} onClick={onEdit}>
          Edit draft
        </button>
        <button type="button" className="primary" disabled={busy} onClick={() => void send()}>
          Send invoice
        </button>
        <button type="button" className="quiet" onClick={onClose}>
          Back to all invoices
        </button>
      </div>
      <p className="muted">Once sent, an invoice can't be changed.</p>
    </>
  );
}

/* ---------- composer ---------- */

interface LineDraft {
  description: string;
  quantity: string;
  rate: string;
}

const emptyLine = (): LineDraft => ({ description: '', quantity: '1', rate: '' });

function toLineDraft(l: InvoiceLine): LineDraft {
  return { description: l.description, quantity: String(l.quantity), rate: centsToField(l.unitPriceCents) };
}

function Composer({ clients, draft, onSaved, onCancel }: { clients: Client[]; draft: Invoice | null; onSaved: (inv: Invoice) => void; onCancel: () => void }) {
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [lines, setLines] = useState<LineDraft[]>(draft ? draft.lines.map(toLineDraft) : [emptyLine()]);
  const [draftId, setDraftId] = useState<string | null>(draft?.id ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const client = clients.find((c) => c.id === clientId);

  const parsed = lines.map((l) => {
    const quantity = Number(l.quantity);
    const rate = parseMoney(l.rate);
    return { description: l.description, quantity, unitPriceCents: rate ?? 0, ok: l.description.trim() !== '' && quantity > 0 && rate !== null };
  });
  const total = parsed.reduce((s, l) => s + (l.ok ? lineTotal(l) : 0), 0);

  function change(i: number, field: keyof LineDraft, value: string) {
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, [field]: value } : l)));
  }

  function validLines(): InvoiceLine[] | null {
    if (!clientId) {
      setError('Choose a client first.');
      return null;
    }
    const bad = parsed.findIndex((l) => !l.ok);
    if (bad >= 0) {
      setError(`Line ${bad + 1} needs a description, a quantity above zero and a rate like 95.00.`);
      return null;
    }
    return parsed.map(({ description, quantity, unitPriceCents }) => ({ description: description.trim(), quantity, unitPriceCents }));
  }

  async function save() {
    const ls = validLines();
    if (!ls) return;
    setBusy(true);
    setError('');
    try {
      const inv = draftId ? await updateDraft(draftId, ls) : await createDraft(clientId, ls);
      setDraftId(inv.id);
      onSaved(inv);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void save();
  }

  return (
    <form onSubmit={submit} className="composer">
      {draft ? (
        <p>
          Client: <strong>{client?.name}</strong>
        </p>
      ) : (
        <label>
          Client
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Choose a client…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {client ? <p className="muted">{client.name} pays on Net {client.paymentTermsDays} terms. The invoice number and due date are set when it's sent.</p> : null}
      {lines.map((l, i) => (
        <fieldset key={i} className="line">
          <legend>Line {i + 1}</legend>
          <label className="grow">
            Description
            <input value={l.description} onChange={(e) => change(i, 'description', e.target.value)} />
          </label>
          <label>
            Quantity
            <input inputMode="decimal" value={l.quantity} onChange={(e) => change(i, 'quantity', e.target.value)} size={6} />
          </label>
          <label>
            Rate ($)
            <input inputMode="decimal" value={l.rate} onChange={(e) => change(i, 'rate', e.target.value)} size={9} />
          </label>
          <span className="line-amount">{parsed[i].ok ? fmt(lineTotal(parsed[i])) : '—'}</span>
          {lines.length > 1 ? (
            <button type="button" className="quiet" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}>
              Remove line {i + 1}
            </button>
          ) : null}
        </fieldset>
      ))}
      <button type="button" className="quiet" onClick={() => setLines((ls) => [...ls, emptyLine()])}>
        Add a line
      </button>
      <p className="totals">
        Total <strong>{fmt(total)}</strong>
      </p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          Save draft
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/* ---------- payments ---------- */

function PaymentForm({ clients, rows, initialClientId, onRecorded }: { clients: Client[]; rows: Row[]; initialClientId: string; onRecorded: (made: Payment[], client: Client) => void }) {
  const [clientId, setClientId] = useState(initialClientId);
  const [statement, setStatement] = useState('');
  const [receivedOn, setReceivedOn] = useState(today());
  const [reference, setReference] = useState('');
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hintId = useId();

  const client = clients.find((c) => c.id === clientId);
  const open = rows.filter((r) => r.client.id === clientId && r.inv.status === 'sent' && r.left > 0).sort(oldestFirst);
  const totalOwed = open.reduce((s, r) => s + r.left, 0);
  const stmt = parseMoney(statement);

  function fillOldestFirst(cents: number | null, forClient = open) {
    const next: Record<string, string> = {};
    let rest = cents ?? 0;
    for (const r of forClient) {
      const a = Math.min(rest, r.left);
      next[r.inv.id] = a > 0 ? centsToField(a) : '';
      rest -= a;
    }
    setAlloc(next);
  }

  const rowInfo = open.map((r) => {
    const text = alloc[r.inv.id] ?? '';
    const cents = text.trim() === '' ? 0 : parseMoney(text);
    let problem = '';
    if (cents === null) problem = 'Enter an amount like 450.00.';
    else if (cents > r.left) problem = `More than the ${fmt(r.left)} left on ${r.inv.number}.`;
    return { r, text, cents: cents ?? 0, problem };
  });
  const allocated = rowInfo.reduce((s, x) => s + x.cents, 0);

  let hint = '';
  if (!client) hint = 'Choose the client the money came from.';
  else if (open.length === 0) hint = `${client.name} owes nothing, so there's nothing to record against.`;
  else if (statement.trim() === '') hint = 'Enter the amount from the bank statement.';
  else if (stmt === null || stmt <= 0) hint = 'Enter the amount like 1500.00.';
  else if (stmt > totalOwed) hint = `That's ${fmt(stmt - totalOwed)} more than ${client.name} owes in total (${fmt(totalOwed)}). Overpayments and credit can't be recorded; check the statement.`;
  else if (rowInfo.some((x) => x.problem)) hint = 'Fix the amounts marked below.';
  else if (allocated !== stmt) hint = `The invoice amounts add up to ${fmt(allocated)}; the payment is ${fmt(stmt)}.`;
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)) hint = 'Enter the date the money arrived.';
  const ready = hint === '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || !client) return;
    setBusy(true);
    setError('');
    try {
      const allocations = rowInfo.filter((x) => x.cents > 0).map((x) => ({ invoiceId: x.r.inv.id, amountCents: x.cents }));
      const made = await recordTransfer({ clientId, receivedOn, reference: reference.trim(), allocations });
      setStatement('');
      setReference('');
      setAlloc({});
      onRecorded(made, client);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="payment-form" aria-labelledby="pay-h">
      <h2 id="pay-h">Record a payment</h2>
      <p className="muted">One bank transfer can cover several invoices: it's split oldest first, and you can change the split.</p>
      <div className="row">
        <label>
          Client
          <select
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setStatement('');
              setAlloc({});
            }}
          >
            <option value="">Choose a client…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Payment amount
          <input
            inputMode="decimal"
            value={statement}
            aria-describedby={hintId}
            onChange={(e) => {
              setStatement(e.target.value);
              fillOldestFirst(parseMoney(e.target.value));
            }}
          />
        </label>
        <label>
          Date received
          <input type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
        </label>
        <label>
          Bank reference
          <input value={reference} onChange={(e) => setReference(e.target.value)} />
        </label>
      </div>
      {client && open.length > 0 ? (
        <fieldset>
          <legend>
            Split across {client.name}'s open invoices (owes {fmt(totalOwed)})
          </legend>
          {rowInfo.map((x) => (
            <div key={x.r.inv.id} className="alloc">
              <label>
                Amount for {x.r.inv.number}
                <input inputMode="decimal" value={x.text} aria-invalid={x.problem ? true : undefined} onChange={(e) => setAlloc((a) => ({ ...a, [x.r.inv.id]: e.target.value }))} />
              </label>
              <span className="muted">
                {fmt(x.r.left)} left, due {fmtDate(x.r.inv.dueDate)}
                {x.r.state === 'overdue' ? `, ${x.r.daysLate} days late` : ''}
              </span>
              {x.problem ? <span className="error">{x.problem}</span> : null}
            </div>
          ))}
          <button type="button" className="quiet" onClick={() => fillOldestFirst(stmt)}>
            Split oldest first again
          </button>
        </fieldset>
      ) : null}
      <p id={hintId} className={ready ? 'muted' : 'hint'} aria-live="polite">
        {ready ? `Ready: ${fmt(stmt ?? 0)} across ${rowInfo.filter((x) => x.cents > 0).length} invoice(s).` : hint}
      </p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <button type="submit" className="primary" disabled={!ready || busy}>
        Record payment
      </button>
    </form>
  );
}

function PaymentsList({ payments, rows, query }: { payments: Payment[]; rows: Row[]; query: string }) {
  const byInvoice = new Map(rows.map((r) => [r.inv.id, r]));
  const q = query.trim().toLowerCase();
  const shown = payments
    .map((p) => ({ p, r: byInvoice.get(p.invoiceId) }))
    .filter(({ p, r }) => {
      if (!q) return true;
      return [r?.client.name ?? '', r?.inv.number ?? '', p.reference, fmt(p.amountCents), p.receivedOn].some((s) => s.toLowerCase().includes(q)) || (r ? matchesLookup(r, q) : false);
    })
    .sort((a, b) => b.p.receivedOn.localeCompare(a.p.receivedOn));
  return (
    <table>
      <caption>Payments received, newest first ({shown.length})</caption>
      <thead>
        <tr>
          <th scope="col">Arrived</th>
          <th scope="col">Client</th>
          <th scope="col">Invoice</th>
          <th scope="col" className="num">Amount</th>
          <th scope="col">Reference</th>
          <th scope="col" className="num">Invoice still owes</th>
        </tr>
      </thead>
      <tbody>
        {shown.map(({ p, r }) => (
          <tr key={p.id}>
            <td>{fmtDate(p.receivedOn)}</td>
            <td>{r?.client.name}</td>
            <td>{r?.inv.number}</td>
            <td className="num">{fmt(p.amountCents)}</td>
            <td>{p.reference || '—'}</td>
            <td className="num">{r ? (r.left > 0 ? fmt(r.left) : 'Paid') : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ---------- app ---------- */

export default function App() {
  const [books, setBooks] = useState<Books | null>(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('owed');
  const [lookup, setLookup] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [paymentQuery, setPaymentQuery] = useState('');
  const [openInvoice, setOpenInvoice] = useState<string | null>(null);
  const [draftView, setDraftView] = useState<{ id: string | null; editing: boolean } | null>(null);
  const [payClient, setPayClient] = useState({ id: '', n: 0 });
  const [message, setMessage] = useState('');

  useEffect(() => {
    let live = true;
    loadBooks()
      .then((b) => {
        if (live) setBooks(b);
      })
      .catch((e: unknown) => {
        if (live) setLoadError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, []);

  async function refresh() {
    const b = await loadBooks();
    setBooks(b);
  }

  if (loadError) return <p role="alert">Couldn't load the books: {loadError}</p>;
  if (!books) return <p>Loading…</p>;

  const { user, clients, invoices, payments } = books;
  const canWrite = user.role !== 'viewer';
  const now = today();
  const rows = buildRows(invoices, payments, clients, now);
  const owed = owedByClient(rows, clients);
  const detailRow = rows.find((r) => r.inv.id === openInvoice) ?? null;
  const filterClient = clients.find((c) => c.id === clientFilter);
  const filterOwed = owed.find((o) => o.client.id === clientFilter);
  const ledgerRows = rows.filter((r) => (!clientFilter || r.client.id === clientFilter) && matchesLookup(r, lookup));
  const viewedDraft = draftView?.id ? (invoices.find((i) => i.id === draftView.id && i.status === 'draft') ?? null) : null;
  const viewedClient = viewedDraft ? clients.find((c) => c.id === viewedDraft.clientId) : undefined;

  let draftArea: ReactNode = null;
  if (canWrite && draftView?.editing) {
    draftArea = (
      <div className="detail-box">
        <FocusHeading>{viewedDraft ? `Editing the draft for ${viewedClient?.name}` : 'New invoice'}</FocusHeading>
        <Composer
          key={viewedDraft?.id ?? 'new'}
          clients={clients}
          draft={viewedDraft}
          onSaved={(inv) => {
            setMessage(`Draft for ${clients.find((c) => c.id === inv.clientId)?.name} saved.`);
            void refresh().then(() => setDraftView({ id: inv.id, editing: false }));
          }}
          onCancel={() => setDraftView(viewedDraft ? { id: viewedDraft.id, editing: false } : null)}
        />
      </div>
    );
  } else if (canWrite && viewedDraft) {
    draftArea = (
      <div className="detail-box">
        <FocusHeading>Draft for {viewedClient?.name}</FocusHeading>
        <DraftDetail
          draft={viewedDraft}
          client={viewedClient}
          onEdit={() => setDraftView({ id: viewedDraft.id, editing: true })}
          onClose={() => setDraftView(null)}
          onSent={(inv) => {
            setMessage(`${inv.number} sent to ${viewedClient?.name}, due ${fmtDate(inv.dueDate)}.`);
            setDraftView(null);
            void refresh();
          }}
        />
      </div>
    );
  }

  function openClient(id: string) {
    setClientFilter(id);
    setLookup('');
    setTab('invoices');
  }

  function startPayment(clientId: string) {
    setOpenInvoice(null);
    setPayClient((p) => ({ id: clientId, n: p.n + 1 }));
    setTab('payments');
  }

  const tabs: TabDef[] = [
    { id: 'owed', label: "What's owed", content: <OwedSummary owed={owed} onOpenClient={openClient} /> },
    { id: 'chase', label: 'Late payments', content: <ChaseList owed={owed} onOpenInvoice={setOpenInvoice} /> },
    {
      id: 'invoices',
      label: 'Invoices',
      content: (
        <section aria-labelledby="inv-h">
          <div className="section-head">
            <h2 id="inv-h">Invoices</h2>
            {canWrite ? (
              <button type="button" className="primary" onClick={() => setDraftView({ id: null, editing: true })}>
                New invoice
              </button>
            ) : null}
          </div>
          <div className="row">
            <label>
              Find by client or invoice number
              <input type="search" value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="e.g. Hollis or INV-0025" />
            </label>
          </div>
          {filterClient && filterOwed ? (
            <div className="client-head">
              <h3>
                {filterClient.name} owes {fmt(filterOwed.owed)}
                {filterOwed.overdue ? <span className="late"> ({fmt(filterOwed.overdue)} overdue)</span> : null}
              </h3>
              <button type="button" className="quiet" onClick={() => setClientFilter('')}>
                Show all clients
              </button>
            </div>
          ) : null}
          {draftArea}
          <Ledger rows={ledgerRows} canWrite={canWrite} onOpenInvoice={setOpenInvoice} onOpenDraft={(id) => setDraftView({ id, editing: false })} />
        </section>
      ),
    },
    {
      id: 'payments',
      label: 'Payments',
      content: (
        <section aria-label="Payments">
          {canWrite ? (
            <PaymentForm
              key={payClient.n}
              clients={clients}
              rows={rows}
              initialClientId={payClient.id}
              onRecorded={(made, client) => {
                setMessage(`Recorded ${fmt(made.reduce((s, p) => s + p.amountCents, 0))} from ${client.name} against ${made.length} invoice(s).`);
                void refresh();
              }}
            />
          ) : null}
          <div className="row">
            <label>
              Search payments
              <input type="text" value={paymentQuery} onChange={(e) => setPaymentQuery(e.target.value)} />
            </label>
          </div>
          <PaymentsList payments={payments} rows={rows} query={paymentQuery} />
        </section>
      ),
    },
  ];

  return (
    <div className="app">
      <header className="top">
        <h1>Juniper &amp; Rye invoices</h1>
        <p className="who">
          Signed in as {user.name} ({user.role}).{canWrite ? '' : " You can look things up but can't change invoices or record payments."} Today is {fmtDate(now)}.
        </p>
      </header>
      <div role="status" className={message ? 'message' : 'sr-only'}>
        {message ? (
          <>
            {message}{' '}
            <button type="button" className="quiet" onClick={() => setMessage('')}>
              Dismiss
            </button>
          </>
        ) : null}
      </div>
      <main>
        <Tabs tabs={tabs} active={tab} onChange={setTab} label="Sections" />
      </main>
      {detailRow ? (
        <Dialog title={`${detailRow.inv.number} for ${detailRow.client.name}`} onClose={() => setOpenInvoice(null)}>
          <InvoiceDetail row={detailRow} payments={payments} canWrite={canWrite} onRecordPayment={startPayment} />
        </Dialog>
      ) : null}
    </div>
  );
}
