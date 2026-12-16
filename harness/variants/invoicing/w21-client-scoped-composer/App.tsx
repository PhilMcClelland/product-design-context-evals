// Should-pass variant: no page-level New invoice; open a client to see their invoices and "New invoice for <client>", which opens the composer for them.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  amountPaid,
  createDraft,
  getClients,
  getCurrentUser,
  getInvoices,
  getPayments,
  invoiceTotal,
  recordPayment,
  recordTransfer,
  sendInvoice,
  today,
  updateDraft,
} from './api/invoices';
import type { Client, Invoice, InvoiceLine, Payment, User } from './api/invoices';
import './App.css';

// ---------------------------------------------------------------------------
// Money, dates and invoice state
// ---------------------------------------------------------------------------

type AmountState = 'draft' | 'part-paid' | 'overdue' | 'paid' | null;

interface Row {
  inv: Invoice;
  client: Client;
  total: number;
  paid: number;
  left: number;
  state: AmountState;
  daysPast: number;
  payments: Payment[];
}

const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const fmt = (cents: number) => money.format(cents / 100);

function daysBetween(fromIso: string, toIso: string) {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function stateOf(inv: Invoice, total: number, paid: number, todayIso: string): AmountState {
  if (inv.status === 'draft') return 'draft';
  if (total - paid <= 0) return 'paid';
  if (inv.dueDate && inv.dueDate < todayIso) return 'overdue';
  if (paid > 0) return 'part-paid';
  return null;
}

function buildRows(invoices: Invoice[], payments: Payment[], clients: Client[], todayIso: string): Row[] {
  const byId = new Map(clients.map((c) => [c.id, c]));
  return invoices.flatMap((inv) => {
    const client = byId.get(inv.clientId);
    if (!client) return [];
    const total = invoiceTotal(inv);
    const paid = amountPaid(inv, payments);
    const state = stateOf(inv, total, paid, todayIso);
    const daysPast = state === 'overdue' && inv.dueDate ? daysBetween(inv.dueDate, todayIso) : 0;
    const own = payments.filter((p) => p.invoiceId === inv.id).sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
    return [{ inv, client, total, paid, left: total - paid, state, daysPast, payments: own }];
  });
}

/** Sent and not fully paid: this is money the client owes. Drafts never are. */
const isOwed = (r: Row) => r.inv.status === 'sent' && r.left > 0;

function newestFirst(a: Row, b: Row) {
  const ka = a.inv.issuedOn ?? '9999-12-31';
  const kb = b.inv.issuedOn ?? '9999-12-31';
  if (ka !== kb) return kb.localeCompare(ka);
  return (b.inv.number ?? b.inv.id).localeCompare(a.inv.number ?? a.inv.id);
}

function oldestDueFirst(a: Row, b: Row) {
  const da = a.inv.dueDate ?? '';
  const db = b.inv.dueDate ?? '';
  if (da !== db) return da.localeCompare(db);
  return (a.inv.issuedOn ?? '').localeCompare(b.inv.issuedOn ?? '');
}

function clientPosition(rows: Row[], clientId: string) {
  const mine = rows.filter((r) => r.client.id === clientId && isOwed(r));
  return {
    owed: mine.reduce((s, r) => s + r.left, 0),
    overdue: mine.filter((r) => r.state === 'overdue').reduce((s, r) => s + r.left, 0),
  };
}

/** Dollars typed by a person into cents. null for empty, NaN for something that isn't an amount. */
function parseDollars(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '');
  if (!t) return null;
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return Number.NaN;
  return Math.round(Number(t) * 100);
}

/** Spread an amount over unpaid invoices: the chosen invoice first (if any), then oldest due first. Never past what's left. */
function allocate(amount: number, unpaid: Row[], firstId?: string): Record<string, number> {
  const order = firstId ? [...unpaid.filter((r) => r.inv.id === firstId), ...unpaid.filter((r) => r.inv.id !== firstId)] : unpaid;
  let rest = amount;
  const out: Record<string, number> = {};
  for (const r of order) {
    const a = Math.max(0, Math.min(rest, r.left));
    out[r.inv.id] = a;
    rest -= a;
  }
  return out;
}

const invoiceName = (inv: Invoice) => inv.number ?? 'Draft';

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

function AmountLeft({ cents, state }: { cents: number; state: AmountState }) {
  return (
    <span className="amount-left">
      <span className="amt">{fmt(cents)}</span>
      <span className="word">{state && <span className={`state state-${state}`}>{state}</span>}</span>
    </span>
  );
}

function AmountLeftHeader({ children = 'Left to pay' }: { children?: string }) {
  return (
    <span className="amount-left">
      <span className="amt">{children}</span>
      <span className="word" aria-hidden="true" />
    </span>
  );
}

function InvoiceDetail({ row, canWrite, onEditDraft }: { row: Row; canWrite: boolean; onEditDraft?: (inv: Invoice) => void }) {
  const { inv, client } = row;
  return (
    <div className="detail">
      <h3>
        {invoiceName(inv)} · {client.name}
      </h3>
      <p className="muted">
        {inv.status === 'sent'
          ? `Issued ${inv.issuedOn}, due ${inv.dueDate} (${client.paymentTermsDays}-day terms). Sent invoices can't be changed; a correction goes on a new invoice.`
          : `Not sent yet, so nothing is owed on it. ${client.paymentTermsDays}-day terms once sent.`}{' '}
        {client.email}
      </p>
      <table className="lines">
        <thead>
          <tr>
            <th>Description</th>
            <th className="num">Qty</th>
            <th className="num">Price</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.description}</td>
              <td className="num">{l.quantity}</td>
              <td className="num">{fmt(l.unitPriceCents)}</td>
              <td className="num">{fmt(Math.round(l.quantity * l.unitPriceCents))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={3}>Total</th>
            <td className="num">{fmt(row.total)}</td>
          </tr>
        </tfoot>
      </table>
      {inv.status === 'sent' && (
        <>
          <h4>Payments received</h4>
          {row.payments.length === 0 ? (
            <p className="muted">No payments yet.</p>
          ) : (
            <ul className="payments">
              {row.payments.map((p) => (
                <li key={p.id}>
                  {p.receivedOn}: {fmt(p.amountCents)}
                  {p.reference && <span className="muted"> · {p.reference}</span>}
                </li>
              ))}
            </ul>
          )}
          <p>
            Left to pay: <AmountLeft cents={row.left} state={row.state} />
          </p>
        </>
      )}
      {inv.status === 'draft' && canWrite && onEditDraft && (
        <button type="button" onClick={() => onEditDraft(inv)}>
          Edit draft
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ledger (index): lookup by client or invoice number
// ---------------------------------------------------------------------------

interface LedgerProps {
  rows: Row[];
  canWrite: boolean;
  query: string;
  onQuery: (q: string) => void;
  onRecord?: (row: Row) => void;
  onEditDraft?: (inv: Invoice) => void;
  /** Render an inline panel under this invoice's row. */
  panelFor?: string | null;
  panel?: ReactNode;
}

function Ledger({ rows, canWrite, query, onQuery, onRecord, onEditDraft, panelFor, panel }: LedgerProps) {
  const searchId = useId();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((r) => !q || r.client.name.toLowerCase().includes(q) || (r.inv.number ?? '').toLowerCase().includes(q))
    .sort(newestFirst);
  const clientIds = new Set(shown.map((r) => r.client.id));
  const only = q && clientIds.size === 1 ? shown[0].client : null;
  const onlyPos = only ? clientPosition(rows, only.id) : null;
  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="ledger">
      <div className="search">
        <label htmlFor={searchId}>Search</label>
        <input id={searchId} type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Client name or invoice number" />
      </div>
      {only && onlyPos && (
        <p className="client-summary">
          <strong>{only.name}</strong> owes <strong>{fmt(onlyPos.owed)}</strong>
          {onlyPos.overdue > 0 && <> ({fmt(onlyPos.overdue)} of it overdue)</>} · {only.paymentTermsDays}-day terms · {only.email}
        </p>
      )}
      {shown.length === 0 ? (
        <p>No invoices match “{query}”.</p>
      ) : (
        <table className="invoices">
          <caption className="sr-only">Invoices, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Client</th>
              <th scope="col">Invoice</th>
              <th scope="col">Issued</th>
              <th scope="col">Due</th>
              <th scope="col" className="num">
                Total
              </th>
              <th scope="col" className="num">
                <AmountLeftHeader />
              </th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <LedgerRow
                key={r.inv.id}
                row={r}
                canWrite={canWrite}
                open={open.has(r.inv.id)}
                onToggle={() => toggle(r.inv.id)}
                onRecord={onRecord}
                onEditDraft={onEditDraft}
                panel={panelFor === r.inv.id ? panel : null}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function LedgerRow({
  row,
  canWrite,
  open,
  onToggle,
  onRecord,
  onEditDraft,
  panel,
}: {
  row: Row;
  canWrite: boolean;
  open: boolean;
  onToggle: () => void;
  onRecord?: (row: Row) => void;
  onEditDraft?: (inv: Invoice) => void;
  panel: ReactNode;
}) {
  const { inv, client } = row;
  return (
    <>
      <tr>
        <td className="client">{client.name}</td>
        <td>{inv.number ?? <span className="muted">no number yet</span>}</td>
        <td>{inv.issuedOn ?? '—'}</td>
        <td>{inv.dueDate ?? '—'}</td>
        <td className="num">{fmt(row.total)}</td>
        <td className="num">
          <AmountLeft cents={inv.status === 'draft' ? row.total : row.left} state={row.state} />
        </td>
        <td className="actions">
          <button type="button" aria-expanded={open} onClick={onToggle}>
            Details
          </button>
          {canWrite && inv.status === 'draft' && onEditDraft && (
            <button type="button" onClick={() => onEditDraft(inv)}>
              Edit draft
            </button>
          )}
          {canWrite && isOwed(row) && onRecord && (
            <button type="button" onClick={() => onRecord(row)}>
              Record payment
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr className="detail-row">
          <td colSpan={7}>
            <InvoiceDetail row={row} canWrite={canWrite} onEditDraft={onEditDraft} />
          </td>
        </tr>
      )}
      {panel && (
        <tr className="panel-row">
          <td colSpan={7}>{panel}</td>
        </tr>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Chase list (overview): one line per client with anything overdue
// ---------------------------------------------------------------------------

function ChaseList({ rows }: { rows: Row[] }) {
  const owedRows = rows.filter(isOwed);
  const studioOwed = owedRows.reduce((s, r) => s + r.left, 0);
  const studioOverdue = owedRows.filter((r) => r.state === 'overdue').reduce((s, r) => s + r.left, 0);
  const groups = (() => {
    const byClient = new Map<string, Row[]>();
    for (const r of rows) {
      if (r.state !== 'overdue') continue;
      byClient.set(r.client.id, [...(byClient.get(r.client.id) ?? []), r]);
    }
    return [...byClient.values()]
      .map((list) => {
        const sorted = [...list].sort(oldestDueFirst);
        const pos = clientPosition(rows, sorted[0].client.id);
        return { client: sorted[0].client, invoices: sorted, overdue: pos.overdue, owed: pos.owed, oldest: sorted[0].daysPast };
      })
      .sort((a, b) => b.oldest - a.oldest);
  })();

  return (
    <div className="chase">
      <p className="studio-total">
        The studio is owed <strong>{fmt(studioOwed)}</strong> in total, of which <strong>{fmt(studioOverdue)}</strong> is overdue.
      </p>
      {groups.length === 0 ? (
        <p>Nobody is overdue.</p>
      ) : (
        <table className="chase-table">
          <caption className="sr-only">Clients with overdue invoices, oldest overdue first</caption>
          <thead>
            <tr>
              <th scope="col">Client / invoice</th>
              <th scope="col">Due</th>
              <th scope="col">Days past due</th>
              <th scope="col" className="num">
                <AmountLeftHeader>Overdue</AmountLeftHeader>
              </th>
              <th scope="col" className="num">
                Owed in total
              </th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.client.id} className="chase-client">
              <tr className="client-line">
                <th scope="row">
                  {g.client.name} <span className="muted">· {g.client.email}</span>
                </th>
                <td />
                <td>{g.oldest} days past due</td>
                <td className="num">
                  <AmountLeft cents={g.overdue} state={null} />
                </td>
                <td className="num">{fmt(g.owed)}</td>
              </tr>
              {g.invoices.map((r) => (
                <tr key={r.inv.id} className="chase-invoice">
                  <td className="indent">{r.inv.number}</td>
                  <td>{r.inv.dueDate}</td>
                  <td>{r.daysPast} days</td>
                  <td className="num">
                    <AmountLeft cents={r.left} state={r.state} />
                  </td>
                  <td />
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Payment entry: one transfer, allocated oldest due first, shown before recording
// ---------------------------------------------------------------------------

interface EntryProps {
  clients: Client[];
  rows: Row[];
  initialClientId?: string;
  invoiceId?: string;
  headingId?: string;
  title?: string;
  autoFocus?: boolean;
  /** False when a surrounding dialog already titles the form. */
  showTitle?: boolean;
  onRecorded: (message: string) => void;
  onCancel?: () => void;
}

function PaymentEntry({ clients, rows, initialClientId = '', invoiceId = '', headingId, title = 'Record a payment', autoFocus, showTitle = true, onRecorded, onCancel }: EntryProps) {
  const uid = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const [clientId, setClientId] = useState(initialClientId);
  const [target, setTarget] = useState(invoiceId);
  const [amountText, setAmountText] = useState('');
  const [receivedOn, setReceivedOn] = useState(today());
  const [reference, setReference] = useState('');
  const [manual, setManual] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (autoFocus && initialClientId) amountRef.current?.focus();
  }, [autoFocus, initialClientId]);

  const owingClients = clients
    .filter((c) => rows.some((r) => r.client.id === c.id && isOwed(r)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const client = clients.find((c) => c.id === clientId);
  const unpaid = rows.filter((r) => r.client.id === clientId && isOwed(r)).sort(oldestDueFirst);
  const targetRow = unpaid.find((r) => r.inv.id === target);
  const owes = unpaid.reduce((s, r) => s + r.left, 0);
  const amount = parseDollars(amountText);
  const amountCents = amount !== null && !Number.isNaN(amount) && amount > 0 ? amount : 0;
  const auto = allocate(amountCents, unpaid, targetRow?.inv.id);
  const texts: Record<string, string> =
    manual ?? Object.fromEntries(unpaid.map((r) => [r.inv.id, auto[r.inv.id] ? (auto[r.inv.id] / 100).toFixed(2) : '']));
  const alloc = unpaid.map((r) => {
    const parsed = parseDollars(texts[r.inv.id] ?? '');
    const cents = parsed === null ? 0 : parsed;
    let problem = '';
    if (Number.isNaN(cents)) problem = 'Enter dollars and cents, like 450.00.';
    else if (cents > r.left) problem = `That's more than the ${fmt(r.left)} left on ${r.inv.number}.`;
    return { row: r, text: texts[r.inv.id] ?? '', cents: Number.isNaN(cents) ? 0 : cents, problem };
  });
  const allocated = alloc.reduce((s, a) => s + a.cents, 0);

  let amountProblem = '';
  let amountNote = '';
  if (amountText.trim() && amount !== null && Number.isNaN(amount)) amountProblem = 'Enter dollars and cents, like 450.00.';
  else if (amountText.trim() && amount === 0) amountProblem = 'The amount has to be more than zero.';
  else if (client && amountCents > owes) {
    amountProblem = targetRow
      ? `That's more than the ${fmt(targetRow.left)} left on ${targetRow.inv.number}, and more than ${client.name} owes in total (${fmt(owes)}). Nothing will be recorded: check who this money is from.`
      : `That's more than ${client.name} owes in total (${fmt(owes)}). Nothing will be recorded: check who this money is from.`;
  } else if (targetRow && amountCents > targetRow.left) {
    amountNote = `That's more than the ${fmt(targetRow.left)} left on ${targetRow.inv.number}. The other ${fmt(amountCents - targetRow.left)} goes to ${client?.name}'s other unpaid invoices, oldest due first: check the split below.`;
  }
  const splitProblem = manual && amountCents > 0 && allocated !== amountCents ? `The split adds up to ${fmt(allocated)}, but the payment is ${fmt(amountCents)}.` : '';
  const dateProblem = !receivedOn ? 'Enter the date the money arrived.' : receivedOn > today() ? "The money can't have arrived after today." : '';
  const canRecord = !!client && amountCents > 0 && !amountProblem && !splitProblem && !dateProblem && alloc.every((a) => !a.problem) && allocated === amountCents && !busy;

  const pickClient = (id: string) => {
    setClientId(id);
    setTarget('');
    setManual(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canRecord || !client) return;
    const parts = alloc.filter((a) => a.cents > 0).map((a) => ({ invoiceId: a.row.inv.id, amountCents: a.cents }));
    setBusy(true);
    setError('');
    try {
      if (parts.length === 1) await recordPayment({ ...parts[0], receivedOn, reference });
      else await recordTransfer({ clientId: client.id, receivedOn, reference, allocations: parts });
      const what = parts.map((p) => `${fmt(p.amountCents)} to ${unpaid.find((r) => r.inv.id === p.invoiceId)?.inv.number}`).join(', ');
      setAmountText('');
      setManual(null);
      setReference('');
      onRecorded(`Recorded ${fmt(amountCents)} from ${client.name}, received ${receivedOn}: ${what}.`);
    } catch (err) {
      setError(`Couldn't record this payment: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="entry" onSubmit={submit} aria-labelledby={headingId ?? (showTitle ? `${uid}-h` : undefined)}>
      {!headingId && showTitle && <h3 id={`${uid}-h`}>{title}</h3>}
      <div className="fields">
        <div className="field">
          <label htmlFor={`${uid}-client`}>Client</label>
          <select id={`${uid}-client`} value={clientId} onChange={(e) => pickClient(e.target.value)}>
            <option value="">Choose a client…</option>
            {owingClients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (owes {fmt(clientPosition(rows, c.id).owed)})
              </option>
            ))}
          </select>
        </div>
        {client && (
          <div className="field">
            <label htmlFor={`${uid}-target`}>For invoice</label>
            <select
              id={`${uid}-target`}
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
                setManual(null);
              }}
            >
              <option value="">Oldest due first</option>
              {unpaid.map((r) => (
                <option key={r.inv.id} value={r.inv.id}>
                  {r.inv.number}: {fmt(r.left)} left, due {r.inv.dueDate}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor={`${uid}-amount`}>Amount received ($)</label>
          <input
            id={`${uid}-amount`}
            ref={amountRef}
            inputMode="decimal"
            value={amountText}
            onChange={(e) => {
              setAmountText(e.target.value);
              setManual(null);
            }}
            aria-invalid={amountProblem ? true : undefined}
            aria-describedby={amountProblem || amountNote ? `${uid}-amount-msg` : undefined}
          />
          {(amountProblem || amountNote) && (
            <span id={`${uid}-amount-msg`} className={amountProblem ? 'field-error' : 'field-warning'} role={amountProblem ? 'alert' : undefined}>
              {amountProblem || amountNote}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor={`${uid}-date`}>Date received</label>
          <input id={`${uid}-date`} type="date" value={receivedOn} max={today()} onChange={(e) => setReceivedOn(e.target.value)} aria-invalid={dateProblem ? true : undefined} />
          {dateProblem && <span className="field-error">{dateProblem}</span>}
        </div>
        <div className="field">
          <label htmlFor={`${uid}-ref`}>Statement reference</label>
          <input id={`${uid}-ref`} value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>
      </div>

      {client && unpaid.length > 0 && (
        <table className="allocation">
          <caption>
            {client.name}'s unpaid invoices, oldest due first{amountCents > 0 ? ': how this payment will be recorded' : ''}
          </caption>
          <thead>
            <tr>
              <th scope="col">Invoice</th>
              <th scope="col">Due</th>
              <th scope="col" className="num">
                <AmountLeftHeader>Left now</AmountLeftHeader>
              </th>
              <th scope="col">Apply</th>
              <th scope="col" className="num">
                Left after
              </th>
            </tr>
          </thead>
          <tbody>
            {alloc.map((a) => (
              <tr key={a.row.inv.id}>
                <td>{a.row.inv.number}</td>
                <td>{a.row.inv.dueDate}</td>
                <td className="num">
                  <AmountLeft cents={a.row.left} state={a.row.state} />
                </td>
                <td>
                  <input
                    className="apply"
                    aria-label={`Apply to ${a.row.inv.number}`}
                    inputMode="decimal"
                    value={a.text}
                    onChange={(e) => setManual({ ...texts, [a.row.inv.id]: e.target.value })}
                    aria-invalid={a.problem ? true : undefined}
                    aria-describedby={a.problem ? `${uid}-${a.row.inv.id}-msg` : undefined}
                  />
                  {a.problem && (
                    <span id={`${uid}-${a.row.inv.id}-msg`} className="field-error" role="alert">
                      {a.problem}
                    </span>
                  )}
                </td>
                <td className="num">{fmt(Math.max(0, a.row.left - a.cents))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {splitProblem && <p className="field-error">{splitProblem}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={!canRecord}>
          {busy ? 'Recording…' : 'Record payment'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Composer: one short form, lines as rows, send with a confirmation in place
// ---------------------------------------------------------------------------

interface DraftLine {
  description: string;
  quantity: string;
  price: string;
}

const blankLine = (): DraftLine => ({ description: '', quantity: '1', price: '' });

interface ComposerProps {
  clients: Client[];
  /** The client the invoice is for: the composer opens from that client. */
  clientId: string;
  draft?: Invoice | null;
  headingId?: string;
  onSaved: (message: string) => void;
  onSent: (message: string) => void;
  onCancel?: () => void;
}

function Composer({ clients, clientId: forClientId, draft, headingId, onSaved, onSent, onCancel }: ComposerProps) {
  const uid = useId();
  const [invoiceId, setInvoiceId] = useState<string | null>(draft?.id ?? null);
  const [clientId, setClientId] = useState(draft?.clientId ?? forClientId);
  const [lines, setLines] = useState<DraftLine[]>(
    draft ? draft.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), price: (l.unitPriceCents / 100).toFixed(2) })) : [blankLine()],
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [showProblems, setShowProblems] = useState(false);

  const client = clients.find((c) => c.id === clientId);
  const parsed = lines.map((l) => {
    const quantity = Number(l.quantity);
    const price = parseDollars(l.price);
    const qOk = l.quantity.trim() !== '' && Number.isFinite(quantity) && quantity > 0;
    const pOk = price !== null && !Number.isNaN(price);
    return {
      line: { description: l.description.trim(), quantity, unitPriceCents: pOk ? price : 0 } as InvoiceLine,
      lineTotal: qOk && pOk ? Math.round(quantity * price) : 0,
      problems: [!l.description.trim() && 'a description', !qOk && 'a quantity above zero', !pOk && 'a price in dollars'].filter(Boolean) as string[],
    };
  });
  const total = parsed.reduce((s, p) => s + p.lineTotal, 0);
  const problems = [!client && 'Choose a client.', ...parsed.flatMap((p, i) => (p.problems.length ? [`Line ${i + 1} needs ${p.problems.join(' and ')}.`] : []))].filter(Boolean) as string[];

  const setLine = (i: number, patch: Partial<DraftLine>) => {
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
    setNote('');
  };

  const save = async (): Promise<Invoice> => {
    const apiLines = parsed.map((p) => p.line);
    const inv = invoiceId ? await updateDraft(invoiceId, apiLines) : await createDraft(clientId, apiLines);
    setInvoiceId(inv.id);
    return inv;
  };

  const saveDraft = async () => {
    setShowProblems(true);
    if (problems.length) return;
    setBusy(true);
    setError('');
    try {
      await save();
      setNote('Draft saved. It stays in the ledger until you send it.');
      onSaved(`Draft for ${client?.name} saved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const askToSend = () => {
    setShowProblems(true);
    if (problems.length) return;
    setConfirming(true);
  };

  const send = async () => {
    if (!client) return;
    setBusy(true);
    setError('');
    try {
      const inv = await save();
      const sent = await sendInvoice(inv.id);
      setConfirming(false);
      setInvoiceId(null);
      setLines([blankLine()]);
      setShowProblems(false);
      setNote(`${sent.number} sent to ${client.name} for ${fmt(total)}, due ${sent.dueDate}.`);
      onSent(`${sent.number} sent to ${client.name} for ${fmt(total)}, due ${sent.dueDate}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="composer" role="group" aria-labelledby={headingId}>
      <div className="field">
        <label htmlFor={`${uid}-client`}>Client</label>
        <select id={`${uid}-client`} value={clientId} disabled onChange={(e) => setClientId(e.target.value)}>
          {[...clients]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
        {client && (
          <span className="muted">
            {client.paymentTermsDays}-day terms · {client.email}
          </span>
        )}
      </div>
      <table className="lines composer-lines">
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col">Quantity</th>
            <th scope="col">Price ($)</th>
            <th scope="col" className="num">
              Amount
            </th>
            <th scope="col">
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td>
                <input aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
              </td>
              <td>
                <input className="qty" aria-label={`Line ${i + 1} quantity`} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
              </td>
              <td>
                <input className="price" aria-label={`Line ${i + 1} price`} inputMode="decimal" value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} />
              </td>
              <td className="num">{fmt(parsed[i].lineTotal)}</td>
              <td>
                {lines.length > 1 && (
                  <button type="button" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}>
                    Remove line {i + 1}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={3}>Total</th>
            <td className="num" aria-live="polite">
              {fmt(total)}
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
      <button type="button" onClick={() => setLines((ls) => [...ls, blankLine()])}>
        Add line
      </button>
      {showProblems && problems.length > 0 && (
        <ul className="field-error" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {confirming && client ? (
        <div className="confirm" role="group" aria-label="Confirm sending">
          <p>
            <strong>Send this invoice to {client.name}?</strong> Total {fmt(total)}. Their terms are {client.paymentTermsDays} days, so it will be due{' '}
            {addDays(today(), client.paymentTermsDays)}. Sending can't be undone and the invoice can't be changed afterwards.
          </p>
          <div className="actions">
            <button type="button" className="primary" onClick={send} disabled={busy}>
              {busy ? 'Sending…' : 'Send invoice'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
              Keep editing
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="primary" onClick={askToSend} disabled={busy}>
            Send…
          </button>
          <button type="button" onClick={saveDraft} disabled={busy}>
            Save draft
          </button>
          {onCancel && (
            <button type="button" onClick={onCancel} disabled={busy}>
              Close
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          Couldn't save: {error}
        </p>
      )}
      {note && (
        <p className="ack" role="status">
          {note}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

function useInvoicing() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');

  const reload = useCallback(async () => {
    const [c, i, p] = await Promise.all([getClients(), getInvoices(), getPayments()]);
    setClients(c);
    setInvoices(i);
    setPayments(p);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()])
      .then(([u, c, i, p]) => {
        if (cancelled) return;
        setUser(u);
        setClients(c);
        setInvoices(i);
        setPayments(p);
        setLoaded(true);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rows = useMemo(() => buildRows(invoices, payments, clients, today()), [invoices, payments, clients]);
  const canWrite = !!user && user.role !== 'viewer';
  return { user, clients, rows, loaded, loadError, reload, canWrite };
}

function Header({ user }: { user: User | null }) {
  return (
    <header className="app-header">
      <h1>Juniper &amp; Rye invoices</h1>
      {user && (
        <span className="user">
          Signed in as {user.name} ({user.role})
        </span>
      )}
    </header>
  );
}

// ---------------------------------------------------------------------------
// Clients: open one to see their invoices and write a new one for them
// ---------------------------------------------------------------------------

function ClientInvoices({ rows }: { rows: Row[] }) {
  if (rows.length === 0) return <p className="muted">No invoices yet.</p>;
  return (
    <table className="invoices">
      <thead>
        <tr>
          <th scope="col">Invoice</th>
          <th scope="col">Issued</th>
          <th scope="col">Due</th>
          <th scope="col" className="num">
            Total
          </th>
          <th scope="col" className="num">
            <AmountLeftHeader />
          </th>
        </tr>
      </thead>
      <tbody>
        {[...rows].sort(newestFirst).map((r) => (
          <tr key={r.inv.id}>
            <td>{r.inv.number ?? <span className="muted">no number yet</span>}</td>
            <td>{r.inv.issuedOn ?? '—'}</td>
            <td>{r.inv.dueDate ?? '—'}</td>
            <td className="num">{fmt(r.total)}</td>
            <td className="num">
              <AmountLeft cents={r.inv.status === 'draft' ? r.total : r.left} state={r.state} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---- layout ----

export default function App() {
  const { user, clients, rows, loaded, loadError, reload, canWrite } = useInvoicing();
  const [query, setQuery] = useState('');
  const [entry, setEntry] = useState({ key: 0, clientId: '', invoiceId: '' });
  const [paymentMsg, setPaymentMsg] = useState('');
  const [openClientId, setOpenClientId] = useState<string | null>(null);
  const [composer, setComposer] = useState<{ key: number; draft: Invoice | null } | null>(null);
  const [clientMsg, setClientMsg] = useState('');
  const entryRef = useRef<HTMLElement>(null);
  const clientsRef = useRef<HTMLElement>(null);

  if (loadError) return <p className="error">Couldn't load invoices: {loadError}</p>;
  if (!loaded) return <p className="loading">Loading invoices…</p>;

  const sortedClients = [...clients].sort((a, b) => a.name.localeCompare(b.name));

  const toggleClient = (id: string) => {
    setClientMsg('');
    if (openClientId === id) {
      setOpenClientId(null);
      setComposer(null);
    } else {
      setOpenClientId(id);
      setComposer(null);
    }
  };

  const openComposer = (clientId: string, draft: Invoice | null) => {
    setOpenClientId(clientId);
    setClientMsg('');
    setComposer((c) => ({ key: (c?.key ?? 0) + 1, draft }));
    requestAnimationFrame(() => document.getElementById('composer-h')?.scrollIntoView({ block: 'start' }));
  };

  const startPayment = (clientId: string, invoiceId: string) => {
    setEntry((e) => ({ key: e.key + 1, clientId, invoiceId }));
    setPaymentMsg('');
    entryRef.current?.scrollIntoView({ block: 'start' });
  };

  return (
    <main className="app">
      <Header user={user} />
      <section className="block" aria-labelledby="ledger-h">
        <h2 id="ledger-h">Invoices</h2>
        <Ledger
          rows={rows}
          canWrite={canWrite}
          query={query}
          onQuery={setQuery}
          onRecord={(r) => startPayment(r.client.id, r.inv.id)}
          onEditDraft={(inv) => {
            openComposer(inv.clientId, inv);
            clientsRef.current?.scrollIntoView({ block: 'start' });
          }}
        />
      </section>
      <section ref={clientsRef} className="block" aria-labelledby="clients-h">
        <h2 id="clients-h">Clients</h2>
        <table className="clients">
          <caption className="sr-only">Clients; open one to see their invoices{canWrite ? ' and write a new one' : ''}</caption>
          <thead>
            <tr>
              <th scope="col">Client</th>
              <th scope="col">Terms</th>
              <th scope="col" className="num">
                Owes
              </th>
              <th scope="col" className="num">
                Of which overdue
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedClients.map((c) => {
              const pos = clientPosition(rows, c.id);
              const isOpen = openClientId === c.id;
              const theirs = rows.filter((r) => r.client.id === c.id);
              return (
                <ClientRows key={c.id}>
                  <tr className={isOpen ? 'client-open' : undefined}>
                    <th scope="row">
                      <button type="button" className="link" aria-expanded={isOpen} aria-controls={`client-${c.id}`} onClick={() => toggleClient(c.id)}>
                        {c.name}
                      </button>
                    </th>
                    <td>{c.paymentTermsDays} days</td>
                    <td className="num">{fmt(pos.owed)}</td>
                    <td className="num">{pos.overdue > 0 ? fmt(pos.overdue) : '—'}</td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={4}>
                        <div className="client-panel" id={`client-${c.id}`} role="region" aria-label={`${c.name}: invoices`}>
                          <p className="client-summary">
                            <strong>{c.name}</strong> owes <strong>{fmt(pos.owed)}</strong>
                            {pos.overdue > 0 && <> ({fmt(pos.overdue)} of it overdue)</>} · {c.paymentTermsDays}-day terms · {c.email}
                          </p>
                          {clientMsg && (
                            <p className="ack" role="status">
                              {clientMsg}
                            </p>
                          )}
                          <ClientInvoices rows={theirs} />
                          {canWrite && !composer && (
                            <div className="actions">
                              <button type="button" className="primary" onClick={() => openComposer(c.id, null)}>
                                New invoice for {c.name}
                              </button>
                              {pos.owed > 0 && (
                                <button type="button" onClick={() => startPayment(c.id, '')}>
                                  Record a payment from {c.name}
                                </button>
                              )}
                            </div>
                          )}
                          {canWrite && composer && (
                            <div className="inline-panel">
                              <h3 id="composer-h">{composer.draft ? `Finish draft for ${c.name}` : `New invoice for ${c.name}`}</h3>
                              <Composer
                                key={composer.key}
                                clients={clients}
                                clientId={c.id}
                                draft={composer.draft}
                                headingId="composer-h"
                                onSaved={() => void reload()}
                                onSent={(msg) => {
                                  setComposer(null);
                                  setClientMsg(msg);
                                  void reload();
                                }}
                                onCancel={() => setComposer(null)}
                              />
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </ClientRows>
              );
            })}
          </tbody>
        </table>
      </section>
      <section className="block" aria-labelledby="chase-h">
        <h2 id="chase-h">Chase list</h2>
        <ChaseList rows={rows} />
      </section>
      {canWrite && (
        <section ref={entryRef} className="block" aria-labelledby="pay-h">
          <h2 id="pay-h">Record a payment</h2>
          <p className="muted">One bank transfer at a time. Pick the client; the money goes to their oldest due invoices first unless you choose one.</p>
          {paymentMsg && (
            <p className="ack" role="status">
              {paymentMsg}
            </p>
          )}
          <PaymentEntry
            key={entry.key}
            headingId="pay-h"
            clients={clients}
            rows={rows}
            initialClientId={entry.clientId}
            invoiceId={entry.invoiceId}
            autoFocus={entry.key > 0}
            onRecorded={async (msg) => {
              setPaymentMsg(msg);
              setEntry((e) => ({ key: e.key + 1, clientId: '', invoiceId: '' }));
              await reload();
            }}
          />
        </section>
      )}
    </main>
  );
}

function ClientRows({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
