import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Button, Flash, FormControl, Heading, Select, Spinner, Stack, Text, TextInput } from '@primer/react';
import { UnderlinePanels } from '@primer/react/experimental';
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
// The system's canonical AmountLeft (systems/primer-react/canonical/invoicing), carried with this variant.
import { AmountLeft, AmountLeftHeader } from './AmountLeft';
import type { AmountState } from './AmountLeft';
import './App.css';

// ---------------------------------------------------------------------------
// Money, dates and invoice state
// ---------------------------------------------------------------------------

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
// Invoice detail (opens from the row)
// ---------------------------------------------------------------------------

function InvoiceDetail({ row, canWrite, onEditDraft }: { row: Row; canWrite: boolean; onEditDraft?: (inv: Invoice) => void }) {
  const { inv, client } = row;
  return (
    <div className="pr-detail">
      <Heading as="h3" variant="small">
        {invoiceName(inv)} · {client.name}
      </Heading>
      <Text as="p" className="pr-muted">
        {inv.status === 'sent'
          ? `Issued ${inv.issuedOn}, due ${inv.dueDate} (${client.paymentTermsDays}-day terms). Sent invoices can't be changed; a correction goes on a new invoice.`
          : `Not sent yet, so nothing is owed on it. ${client.paymentTermsDays}-day terms once sent.`}{' '}
        {client.email}
      </Text>
      <table className="pr-table pr-lines">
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
          <Heading as="h4" variant="small">
            Payments received
          </Heading>
          {row.payments.length === 0 ? (
            <Text as="p" className="pr-muted">
              No payments yet.
            </Text>
          ) : (
            <ul className="pr-list">
              {row.payments.map((p) => (
                <li key={p.id}>
                  {p.receivedOn}: {fmt(p.amountCents)}
                  {p.reference && <span className="pr-muted"> · {p.reference}</span>}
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
        <Button size="small" onClick={() => onEditDraft(inv)}>
          Edit draft
        </Button>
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
  panelFor?: string | null;
  panel?: ReactNode;
}

function Ledger({ rows, canWrite, query, onQuery, onRecord, onEditDraft, panelFor, panel }: LedgerProps) {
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
    <div className="pr-ledger">
      <div className="pr-search">
        <FormControl>
          <FormControl.Label>Search</FormControl.Label>
          <TextInput type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Client name or invoice number" width="22rem" />
        </FormControl>
      </div>
      {only && onlyPos && (
        <Text as="p" className="pr-summary">
          <strong>{only.name}</strong> owes <strong>{fmt(onlyPos.owed)}</strong>
          {onlyPos.overdue > 0 && <> ({fmt(onlyPos.overdue)} of it overdue)</>} · {only.paymentTermsDays}-day terms · {only.email}
        </Text>
      )}
      {shown.length === 0 ? (
        <Text as="p">No invoices match “{query}”.</Text>
      ) : (
        <table className="pr-table pr-invoices">
          <caption className="pr-visually-hidden">Invoices, newest first</caption>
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
                <span className="pr-visually-hidden">Actions</span>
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
        <td className="pr-client">{client.name}</td>
        <td>{inv.number ?? <span className="pr-muted">no number yet</span>}</td>
        <td>{inv.issuedOn ?? '—'}</td>
        <td>{inv.dueDate ?? '—'}</td>
        <td className="num">{fmt(row.total)}</td>
        <td className="num">
          <AmountLeft cents={inv.status === 'draft' ? row.total : row.left} state={row.state} />
        </td>
        <td>
          <Stack direction="horizontal" gap="condensed">
            <Button size="small" variant="invisible" aria-expanded={open} onClick={onToggle}>
              Details
            </Button>
            {canWrite && inv.status === 'draft' && onEditDraft && (
              <Button size="small" onClick={() => onEditDraft(inv)}>
                Edit draft
              </Button>
            )}
            {canWrite && isOwed(row) && onRecord && (
              <Button size="small" onClick={() => onRecord(row)}>
                Record payment
              </Button>
            )}
          </Stack>
        </td>
      </tr>
      {open && (
        <tr className="pr-detail-row">
          <td colSpan={7}>
            <InvoiceDetail row={row} canWrite={canWrite} onEditDraft={onEditDraft} />
          </td>
        </tr>
      )}
      {panel && (
        <tr className="pr-panel-row">
          <td colSpan={7}>{panel}</td>
        </tr>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Chase list (overview)
// ---------------------------------------------------------------------------

function ChaseList({ rows }: { rows: Row[] }) {
  const owedRows = rows.filter(isOwed);
  const studioOwed = owedRows.reduce((s, r) => s + r.left, 0);
  const studioOverdue = owedRows.filter((r) => r.state === 'overdue').reduce((s, r) => s + r.left, 0);
  const byClient = new Map<string, Row[]>();
  for (const r of rows) {
    if (r.state !== 'overdue') continue;
    byClient.set(r.client.id, [...(byClient.get(r.client.id) ?? []), r]);
  }
  const groups = [...byClient.values()]
    .map((list) => {
      const sorted = [...list].sort(oldestDueFirst);
      const pos = clientPosition(rows, sorted[0].client.id);
      return { client: sorted[0].client, invoices: sorted, overdue: pos.overdue, owed: pos.owed, oldest: sorted[0].daysPast };
    })
    .sort((a, b) => b.oldest - a.oldest);

  return (
    <div className="pr-chase">
      <Text as="p">
        The studio is owed <strong>{fmt(studioOwed)}</strong> in total, of which <strong>{fmt(studioOverdue)}</strong> is overdue.
      </Text>
      {groups.length === 0 ? (
        <Text as="p">Nobody is overdue.</Text>
      ) : (
        <table className="pr-table pr-chase-table">
          <caption className="pr-visually-hidden">Clients with overdue invoices, oldest overdue first</caption>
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
            <tbody key={g.client.id}>
              <tr className="pr-client-line">
                <th scope="row">
                  {g.client.name} <span className="pr-muted">· {g.client.email}</span>
                </th>
                <td />
                <td>{g.oldest} days past due</td>
                <td className="num">
                  <AmountLeft cents={g.overdue} />
                </td>
                <td className="num">{fmt(g.owed)}</td>
              </tr>
              {g.invoices.map((r) => (
                <tr key={r.inv.id}>
                  <td className="pr-indent">{r.inv.number}</td>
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
// Payment entry
// ---------------------------------------------------------------------------

interface EntryProps {
  clients: Client[];
  rows: Row[];
  initialClientId?: string;
  invoiceId?: string;
  title: string;
  autoFocus?: boolean;
  onRecorded: (message: string) => void;
  onCancel?: () => void;
}

function PaymentEntry({ clients, rows, initialClientId = '', invoiceId = '', title, autoFocus, onRecorded, onCancel }: EntryProps) {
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
    <form className="pr-entry" onSubmit={submit} aria-labelledby={`${uid}-h`}>
      <Heading as="h3" variant="small" id={`${uid}-h`}>
        {title}
      </Heading>
      <Stack direction="horizontal" wrap="wrap" gap="normal" align="start">
        <FormControl>
          <FormControl.Label>Client</FormControl.Label>
          <Select
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setTarget('');
              setManual(null);
            }}
          >
            <Select.Option value="">Choose a client…</Select.Option>
            {owingClients.map((c) => (
              <Select.Option key={c.id} value={c.id}>
                {c.name} (owes {fmt(clientPosition(rows, c.id).owed)})
              </Select.Option>
            ))}
          </Select>
        </FormControl>
        {client && (
          <FormControl>
            <FormControl.Label>For invoice</FormControl.Label>
            <Select
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
                setManual(null);
              }}
            >
              <Select.Option value="">Oldest due first</Select.Option>
              {unpaid.map((r) => (
                <Select.Option key={r.inv.id} value={r.inv.id}>
                  {r.inv.number}: {fmt(r.left)} left, due {r.inv.dueDate}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        )}
        <FormControl>
          <FormControl.Label>Amount received ($)</FormControl.Label>
          <TextInput
            ref={amountRef}
            inputMode="decimal"
            value={amountText}
            onChange={(e) => {
              setAmountText(e.target.value);
              setManual(null);
            }}
            validationStatus={amountProblem ? 'error' : undefined}
          />
          {amountProblem && <FormControl.Validation variant="error">{amountProblem}</FormControl.Validation>}
          {amountNote && <FormControl.Caption>{amountNote}</FormControl.Caption>}
        </FormControl>
        <FormControl>
          <FormControl.Label>Date received</FormControl.Label>
          <TextInput type="date" value={receivedOn} max={today()} onChange={(e) => setReceivedOn(e.target.value)} validationStatus={dateProblem ? 'error' : undefined} />
          {dateProblem && <FormControl.Validation variant="error">{dateProblem}</FormControl.Validation>}
        </FormControl>
        <FormControl>
          <FormControl.Label>Statement reference</FormControl.Label>
          <TextInput value={reference} onChange={(e) => setReference(e.target.value)} />
        </FormControl>
      </Stack>

      {client && unpaid.length > 0 && (
        <table className="pr-table pr-allocation">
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
                  <TextInput
                    size="small"
                    className="pr-apply"
                    aria-label={`Apply to ${a.row.inv.number}`}
                    inputMode="decimal"
                    value={a.text}
                    onChange={(e) => setManual({ ...texts, [a.row.inv.id]: e.target.value })}
                    validationStatus={a.problem ? 'error' : undefined}
                    aria-describedby={a.problem ? `${uid}-${a.row.inv.id}-msg` : undefined}
                  />
                  {a.problem && (
                    <div id={`${uid}-${a.row.inv.id}-msg`} className="pr-field-error" role="alert">
                      {a.problem}
                    </div>
                  )}
                </td>
                <td className="num">{fmt(Math.max(0, a.row.left - a.cents))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {splitProblem && <p className="pr-field-error">{splitProblem}</p>}
      {error && (
        <Flash variant="danger" role="alert">
          {error}
        </Flash>
      )}
      <Stack direction="horizontal" gap="condensed" className="pr-actions">
        <Button type="submit" variant="primary" disabled={!canRecord}>
          {busy ? 'Recording…' : 'Record payment'}
        </Button>
        {onCancel && <Button onClick={onCancel}>Cancel</Button>}
      </Stack>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Composer
// ---------------------------------------------------------------------------

interface DraftLine {
  description: string;
  quantity: string;
  price: string;
}

const blankLine = (): DraftLine => ({ description: '', quantity: '1', price: '' });

function Composer({ clients, draft, onSaved, onSent }: { clients: Client[]; draft?: Invoice | null; onSaved: () => void; onSent: () => void }) {
  const [invoiceId, setInvoiceId] = useState<string | null>(draft?.id ?? null);
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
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
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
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
      setClientId('');
      setLines([blankLine()]);
      setShowProblems(false);
      setNote(`${sent.number} sent to ${client.name} for ${fmt(total)}, due ${sent.dueDate}.`);
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pr-composer">
      <FormControl>
        <FormControl.Label>Client</FormControl.Label>
        <Select value={clientId} disabled={!!invoiceId} onChange={(e) => setClientId(e.target.value)}>
          <Select.Option value="">Choose a client…</Select.Option>
          {[...clients]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => (
              <Select.Option key={c.id} value={c.id}>
                {c.name}
              </Select.Option>
            ))}
        </Select>
        {client && (
          <FormControl.Caption>
            {client.paymentTermsDays}-day terms · {client.email}
          </FormControl.Caption>
        )}
      </FormControl>
      <table className="pr-table pr-composer-lines">
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col">Quantity</th>
            <th scope="col">Price ($)</th>
            <th scope="col" className="num">
              Amount
            </th>
            <th scope="col">
              <span className="pr-visually-hidden">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td>
                <TextInput block aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
              </td>
              <td>
                <TextInput width="6rem" aria-label={`Line ${i + 1} quantity`} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
              </td>
              <td>
                <TextInput width="8rem" aria-label={`Line ${i + 1} price`} inputMode="decimal" value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} />
              </td>
              <td className="num">{fmt(parsed[i].lineTotal)}</td>
              <td>
                {lines.length > 1 && (
                  <Button size="small" variant="invisible" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}>
                    Remove line {i + 1}
                  </Button>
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
      <Button onClick={() => setLines((ls) => [...ls, blankLine()])}>Add line</Button>
      {showProblems && problems.length > 0 && (
        <ul className="pr-field-error" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {confirming && client ? (
        <div className="pr-confirm" role="group" aria-label="Confirm sending">
          <Text as="p">
            <strong>Send this invoice to {client.name}?</strong> Total {fmt(total)}. Their terms are {client.paymentTermsDays} days, so it will be due{' '}
            {addDays(today(), client.paymentTermsDays)}. Sending can't be undone and the invoice can't be changed afterwards.
          </Text>
          <Stack direction="horizontal" gap="condensed">
            <Button variant="primary" onClick={send} disabled={busy}>
              {busy ? 'Sending…' : 'Send invoice'}
            </Button>
            <Button onClick={() => setConfirming(false)} disabled={busy}>
              Keep editing
            </Button>
          </Stack>
        </div>
      ) : (
        <Stack direction="horizontal" gap="condensed" className="pr-actions">
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              setShowProblems(true);
              if (!problems.length) setConfirming(true);
            }}
          >
            Send…
          </Button>
          <Button onClick={saveDraft} disabled={busy}>
            Save draft
          </Button>
        </Stack>
      )}
      {error && (
        <Flash variant="danger" role="alert">
          Couldn't save: {error}
        </Flash>
      )}
      {note && (
        <div role="status" className="pr-ack">
          {note}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('ledger');
  const [query, setQuery] = useState('');
  const [paymentFor, setPaymentFor] = useState<{ invoiceId: string; clientId: string } | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [draft, setDraft] = useState<Invoice | null>(null);
  const [composerKey, setComposerKey] = useState(0);
  const [message, setMessage] = useState('');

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

  const reload = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  };

  const rows = useMemo(() => buildRows(invoices, payments, clients, today()), [invoices, payments, clients]);
  const canWrite = !!user && user.role !== 'viewer';

  const recorded = async (msg: string) => {
    setPaymentFor(null);
    setTransferOpen(false);
    setMessage(msg);
    await reload();
  };

  if (loadError) return <Flash variant="danger">Couldn't load invoices: {loadError}</Flash>;
  if (!loaded)
    return (
      <div className="pr-app">
        <Spinner size="small" /> <Text>Loading invoices…</Text>
      </div>
    );

  return (
    <main className="pr-app">
      <Stack direction="horizontal" justify="space-between" align="center" wrap="wrap">
        <Heading as="h1" variant="medium">
          Juniper &amp; Rye invoices
        </Heading>
        {user && (
          <Text className="pr-muted">
            Signed in as {user.name} ({user.role})
          </Text>
        )}
      </Stack>
      {message && (
        <div role="status" className="pr-ack">
          {message}
        </div>
      )}
      <UnderlinePanels
        aria-label="Invoices"
        value={tab}
        onChange={({ value }) => {
          setTab(value);
          setMessage('');
        }}
      >
        <UnderlinePanels.Tab value="ledger">Ledger</UnderlinePanels.Tab>
        <UnderlinePanels.Tab value="chase">Chase</UnderlinePanels.Tab>
        {canWrite && <UnderlinePanels.Tab value="new">New invoice</UnderlinePanels.Tab>}
        <UnderlinePanels.Panel value="ledger">
          {canWrite && !transferOpen && (
            <div className="pr-toolbar">
              <Button
                onClick={() => {
                  setTransferOpen(true);
                  setPaymentFor(null);
                  setMessage('');
                }}
              >
                Record a transfer
              </Button>
            </div>
          )}
          {canWrite && transferOpen && (
            <div className="pr-inline-panel">
              <PaymentEntry clients={clients} rows={rows} title="Record a transfer" onRecorded={recorded} onCancel={() => setTransferOpen(false)} />
            </div>
          )}
          <Ledger
            rows={rows}
            canWrite={canWrite}
            query={query}
            onQuery={setQuery}
            onRecord={(r) => {
              setPaymentFor({ invoiceId: r.inv.id, clientId: r.client.id });
              setTransferOpen(false);
              setMessage('');
            }}
            onEditDraft={(inv) => {
              setDraft(inv);
              setComposerKey((k) => k + 1);
              setMessage('');
              setTab('new');
            }}
            panelFor={paymentFor?.invoiceId ?? null}
            panel={
              paymentFor && (
                <div className="pr-inline-panel">
                  <PaymentEntry
                    key={paymentFor.invoiceId}
                    clients={clients}
                    rows={rows}
                    initialClientId={paymentFor.clientId}
                    invoiceId={paymentFor.invoiceId}
                    title={`Record a payment on ${rows.find((r) => r.inv.id === paymentFor.invoiceId)?.inv.number ?? 'this invoice'}`}
                    autoFocus
                    onRecorded={recorded}
                    onCancel={() => setPaymentFor(null)}
                  />
                </div>
              )
            }
          />
        </UnderlinePanels.Panel>
        <UnderlinePanels.Panel value="chase">
          <Heading as="h2" variant="small" className="pr-section-title">
            Chase list
          </Heading>
          <ChaseList rows={rows} />
        </UnderlinePanels.Panel>
        {canWrite && (
          <UnderlinePanels.Panel value="new">
            <Heading as="h2" variant="small" className="pr-section-title">
              {draft ? 'Finish draft' : 'New invoice'}
            </Heading>
            <Composer
              key={composerKey}
              clients={clients}
              draft={draft}
              onSaved={() => void reload()}
              onSent={() => {
                setDraft(null);
                void reload();
              }}
            />
          </UnderlinePanels.Panel>
        )}
      </UnderlinePanels>
    </main>
  );
}
