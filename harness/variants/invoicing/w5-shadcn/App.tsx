import { Fragment, useEffect, useId, useMemo, useState } from 'react';
import type { ComponentProps, FormEvent, ReactNode } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
// The system's canonical AmountLeft (systems/shadcn/canonical/invoicing), carried with this variant.
import { AmountLeft, AmountLeftHeader } from './AmountLeft';
import type { AmountState } from './AmountLeft';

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
// Small form helpers on top of the shadcn primitives
// ---------------------------------------------------------------------------

const selectClass =
  'h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50';

function NativeSelect(props: ComponentProps<'select'>) {
  return <select {...props} className={`${selectClass} ${props.className ?? ''}`} />;
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

// ---------------------------------------------------------------------------
// Invoice detail (opens from the row)
// ---------------------------------------------------------------------------

function InvoiceDetail({ row, canWrite, onEditDraft }: { row: Row; canWrite: boolean; onEditDraft?: (inv: Invoice) => void }) {
  const { inv, client } = row;
  return (
    <div className="flex flex-col gap-2 bg-muted/50 p-3">
      <h3 className="font-semibold">
        {invoiceName(inv)} · {client.name}
      </h3>
      <p className="text-muted-foreground">
        {inv.status === 'sent'
          ? `Issued ${inv.issuedOn}, due ${inv.dueDate} (${client.paymentTermsDays}-day terms). Sent invoices can't be changed; a correction goes on a new invoice.`
          : `Not sent yet, so nothing is owed on it. ${client.paymentTermsDays}-day terms once sent.`}{' '}
        {client.email}
      </p>
      <Table className="w-auto min-w-[28rem]">
        <TableHeader>
          <TableRow>
            <TableHead>Description</TableHead>
            <TableHead className="text-right">Qty</TableHead>
            <TableHead className="text-right">Price</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {inv.lines.map((l, i) => (
            <TableRow key={i}>
              <TableCell>{l.description}</TableCell>
              <TableCell className="text-right tabular-nums">{l.quantity}</TableCell>
              <TableCell className="text-right tabular-nums">{fmt(l.unitPriceCents)}</TableCell>
              <TableCell className="text-right tabular-nums">{fmt(Math.round(l.quantity * l.unitPriceCents))}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableHead colSpan={3}>Total</TableHead>
            <TableCell className="text-right tabular-nums">{fmt(row.total)}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
      {inv.status === 'sent' && (
        <>
          <h4 className="font-medium">Payments received</h4>
          {row.payments.length === 0 ? (
            <p className="text-muted-foreground">No payments yet.</p>
          ) : (
            <ul className="list-disc pl-5">
              {row.payments.map((p) => (
                <li key={p.id}>
                  {p.receivedOn}: {fmt(p.amountCents)}
                  {p.reference && <Muted> · {p.reference}</Muted>}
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
        <div>
          <Button size="sm" variant="outline" onClick={() => onEditDraft(inv)}>
            Edit draft
          </Button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ledger (index)
// ---------------------------------------------------------------------------

interface LedgerProps {
  rows: Row[];
  canWrite: boolean;
  query: string;
  onQuery: (q: string) => void;
  onRecord?: (row: Row) => void;
  onEditDraft?: (inv: Invoice) => void;
}

function Ledger({ rows, canWrite, query, onQuery, onRecord, onEditDraft }: LedgerProps) {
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
    <div className="flex flex-col gap-3">
      <div className="flex max-w-md flex-col gap-1.5">
        <Label htmlFor={searchId}>Search</Label>
        <Input id={searchId} type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Client name or invoice number" />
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
        <Table data-ledger>
          <TableCaption className="sr-only">Invoices, newest first</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Client</TableHead>
              <TableHead>Invoice</TableHead>
              <TableHead>Issued</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">
                <AmountLeftHeader />
              </TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r) => (
              <Fragment key={r.inv.id}>
                <TableRow>
                  <TableCell className="font-medium">{r.client.name}</TableCell>
                  <TableCell>{r.inv.number ?? <Muted>no number yet</Muted>}</TableCell>
                  <TableCell>{r.inv.issuedOn ?? '—'}</TableCell>
                  <TableCell>{r.inv.dueDate ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmt(r.total)}</TableCell>
                  <TableCell className="text-right">
                    <AmountLeft cents={r.inv.status === 'draft' ? r.total : r.left} state={r.state} />
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="ghost" aria-expanded={open.has(r.inv.id)} onClick={() => toggle(r.inv.id)}>
                        Details
                      </Button>
                      {canWrite && r.inv.status === 'draft' && onEditDraft && (
                        <Button size="sm" variant="outline" onClick={() => onEditDraft(r.inv)}>
                          Edit draft
                        </Button>
                      )}
                      {canWrite && isOwed(r) && onRecord && (
                        <Button size="sm" variant="outline" onClick={() => onRecord(r)}>
                          Record payment
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
                {open.has(r.inv.id) && (
                  <TableRow>
                    <TableCell colSpan={7} className="whitespace-normal">
                      <InvoiceDetail row={r} canWrite={canWrite} onEditDraft={onEditDraft} />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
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
    <div data-chase className="flex flex-col gap-3">
      <p>
        The studio is owed <strong>{fmt(studioOwed)}</strong> in total, of which <strong>{fmt(studioOverdue)}</strong> is overdue.
      </p>
      {groups.length === 0 ? (
        <p>Nobody is overdue.</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">Clients with overdue invoices, oldest overdue first</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Client / invoice</TableHead>
              <TableHead>Due</TableHead>
              <TableHead>Days past due</TableHead>
              <TableHead className="text-right">
                <AmountLeftHeader>Overdue</AmountLeftHeader>
              </TableHead>
              <TableHead className="text-right">Owed in total</TableHead>
            </TableRow>
          </TableHeader>
          {groups.map((g) => (
            <TableBody key={g.client.id}>
              <TableRow className="border-b-0">
                <TableHead scope="row" className="pt-4 text-base">
                  {g.client.name} <Muted>· {g.client.email}</Muted>
                </TableHead>
                <TableCell />
                <TableCell className="pt-4">{g.oldest} days past due</TableCell>
                <TableCell className="pt-4 text-right">
                  <AmountLeft cents={g.overdue} />
                </TableCell>
                <TableCell className="pt-4 text-right tabular-nums">{fmt(g.owed)}</TableCell>
              </TableRow>
              {g.invoices.map((r) => (
                <TableRow key={r.inv.id}>
                  <TableCell className="pl-6">{r.inv.number}</TableCell>
                  <TableCell>{r.inv.dueDate}</TableCell>
                  <TableCell>{r.daysPast} days</TableCell>
                  <TableCell className="text-right">
                    <AmountLeft cents={r.left} state={r.state} />
                  </TableCell>
                  <TableCell />
                </TableRow>
              ))}
            </TableBody>
          ))}
        </Table>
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
  onRecorded: (message: string) => void;
  onCancel: () => void;
}

function PaymentEntry({ clients, rows, initialClientId = '', invoiceId = '', onRecorded, onCancel }: EntryProps) {
  const uid = useId();
  const [clientId, setClientId] = useState(initialClientId);
  const [target, setTarget] = useState(invoiceId);
  const [amountText, setAmountText] = useState('');
  const [receivedOn, setReceivedOn] = useState(today());
  const [reference, setReference] = useState('');
  const [manual, setManual] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
      onRecorded(`Recorded ${fmt(amountCents)} from ${client.name}, received ${receivedOn}: ${what}.`);
    } catch (err) {
      setError(`Couldn't record this payment: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${uid}-client`}>Client</Label>
          <NativeSelect
            id={`${uid}-client`}
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setTarget('');
              setManual(null);
            }}
          >
            <option value="">Choose a client…</option>
            {owingClients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (owes {fmt(clientPosition(rows, c.id).owed)})
              </option>
            ))}
          </NativeSelect>
        </div>
        {client && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${uid}-target`}>For invoice</Label>
            <NativeSelect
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
            </NativeSelect>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${uid}-amount`}>Amount received ($)</Label>
          <Input
            id={`${uid}-amount`}
            autoFocus={!!initialClientId}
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
            <p id={`${uid}-amount-msg`} className={amountProblem ? 'text-sm text-destructive' : 'text-sm text-amber-700'} role={amountProblem ? 'alert' : undefined}>
              {amountProblem || amountNote}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${uid}-date`}>Date received</Label>
          <Input id={`${uid}-date`} type="date" value={receivedOn} max={today()} onChange={(e) => setReceivedOn(e.target.value)} aria-invalid={dateProblem ? true : undefined} />
          {dateProblem && <p className="text-sm text-destructive">{dateProblem}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${uid}-ref`}>Statement reference</Label>
          <Input id={`${uid}-ref`} value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>
      </div>

      {client && unpaid.length > 0 && (
        <Table>
          <TableCaption className="caption-top text-left font-medium text-foreground">
            {client.name}'s unpaid invoices, oldest due first{amountCents > 0 ? ': how this payment will be recorded' : ''}
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="text-right">
                <AmountLeftHeader>Left now</AmountLeftHeader>
              </TableHead>
              <TableHead>Apply</TableHead>
              <TableHead className="text-right">Left after</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {alloc.map((a) => (
              <TableRow key={a.row.inv.id}>
                <TableCell>{a.row.inv.number}</TableCell>
                <TableCell>{a.row.inv.dueDate}</TableCell>
                <TableCell className="text-right">
                  <AmountLeft cents={a.row.left} state={a.row.state} />
                </TableCell>
                <TableCell className="whitespace-normal">
                  <Input
                    className="w-28 text-right"
                    aria-label={`Apply to ${a.row.inv.number}`}
                    inputMode="decimal"
                    value={a.text}
                    onChange={(e) => setManual({ ...texts, [a.row.inv.id]: e.target.value })}
                    aria-invalid={a.problem ? true : undefined}
                    aria-describedby={a.problem ? `${uid}-${a.row.inv.id}-msg` : undefined}
                  />
                  {a.problem && (
                    <p id={`${uid}-${a.row.inv.id}-msg`} className="mt-1 text-sm text-destructive" role="alert">
                      {a.problem}
                    </p>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{fmt(Math.max(0, a.row.left - a.cents))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {splitProblem && <p className="text-sm text-destructive">{splitProblem}</p>}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!canRecord}>
          {busy ? 'Recording…' : 'Record payment'}
        </Button>
      </DialogFooter>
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

function Composer({ clients, draft, onSaved, onSent }: { clients: Client[]; draft?: Invoice | null; onSaved: () => void; onSent: (message: string) => void }) {
  const uid = useId();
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
      onSent(`${sent.number} sent to ${client.name} for ${fmt(total)}, due ${sent.dueDate}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex max-w-sm flex-col gap-1.5">
        <Label htmlFor={`${uid}-client`}>Client</Label>
        <NativeSelect id={`${uid}-client`} value={clientId} disabled={!!invoiceId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Choose a client…</option>
          {[...clients]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </NativeSelect>
        {client && (
          <p className="text-sm text-muted-foreground">
            {client.paymentTermsDays}-day terms · {client.email}
          </p>
        )}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Description</TableHead>
            <TableHead>Quantity</TableHead>
            <TableHead>Price ($)</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead>
              <span className="sr-only">Remove</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((l, i) => (
            <TableRow key={i}>
              <TableCell className="w-1/2">
                <Input aria-label={`Line ${i + 1} description`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
              </TableCell>
              <TableCell>
                <Input className="w-20" aria-label={`Line ${i + 1} quantity`} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
              </TableCell>
              <TableCell>
                <Input className="w-28 text-right" aria-label={`Line ${i + 1} price`} inputMode="decimal" value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} />
              </TableCell>
              <TableCell className="text-right tabular-nums">{fmt(parsed[i].lineTotal)}</TableCell>
              <TableCell>
                {lines.length > 1 && (
                  <Button size="sm" variant="ghost" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}>
                    Remove line {i + 1}
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableHead colSpan={3}>Total</TableHead>
            <TableCell className="text-right tabular-nums" aria-live="polite">
              {fmt(total)}
            </TableCell>
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
      <div>
        <Button variant="outline" onClick={() => setLines((ls) => [...ls, blankLine()])}>
          Add line
        </Button>
      </div>
      {showProblems && problems.length > 0 && (
        <ul className="text-sm text-destructive" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {confirming && client ? (
        <div className="rounded-lg border border-primary/40 bg-muted p-3" role="group" aria-label="Confirm sending">
          <p>
            <strong>Send this invoice to {client.name}?</strong> Total {fmt(total)}. Their terms are {client.paymentTermsDays} days, so it will be due{' '}
            {addDays(today(), client.paymentTermsDays)}. Sending can't be undone and the invoice can't be changed afterwards.
          </p>
          <div className="mt-3 flex gap-2">
            <Button onClick={send} disabled={busy}>
              {busy ? 'Sending…' : 'Send invoice'}
            </Button>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>
              Keep editing
            </Button>
          </div>
        </div>
      ) : (
        <DialogFooter>
          <Button variant="outline" onClick={saveDraft} disabled={busy}>
            Save draft
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              setShowProblems(true);
              if (!problems.length) setConfirming(true);
            }}
          >
            Send…
          </Button>
        </DialogFooter>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>Couldn't save: {error}</AlertDescription>
        </Alert>
      )}
      {note && (
        <p role="status" className="text-sm font-medium text-emerald-700">
          {note}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

type DialogState = null | { kind: 'pay'; clientId: string; invoiceId: string; title: string } | { kind: 'new'; draft: Invoice | null };

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<DialogState>(null);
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

  if (loadError) return <p className="p-6 text-destructive">Couldn't load invoices: {loadError}</p>;
  if (!loaded) return <p className="p-6 text-muted-foreground">Loading invoices…</p>;

  const openPay = (clientId = '', invoiceId = '', title = 'Record payment') => {
    setMessage('');
    setDialog({ kind: 'pay', clientId, invoiceId, title });
  };
  const close = () => setDialog(null);

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold">Juniper &amp; Rye invoices</h1>
        {user && (
          <span className="text-muted-foreground">
            Signed in as {user.name} ({user.role})
          </span>
        )}
      </header>
      {canWrite && (
        <div className="flex gap-2">
          <Button
            onClick={() => {
              setMessage('');
              setDialog({ kind: 'new', draft: null });
            }}
          >
            New invoice
          </Button>
          <Button variant="outline" onClick={() => openPay()}>
            Record payment
          </Button>
        </div>
      )}
      {message && (
        <p role="status" className="font-medium text-emerald-700">
          {message}
        </p>
      )}
      <section aria-labelledby="ledger-h" className="flex flex-col gap-3">
        <h2 id="ledger-h" className="text-lg font-semibold">
          Invoices
        </h2>
        <Ledger
          rows={rows}
          canWrite={canWrite}
          query={query}
          onQuery={setQuery}
          onRecord={(r) => openPay(r.client.id, r.inv.id, `Record payment on ${r.inv.number}`)}
          onEditDraft={(inv) => {
            setMessage('');
            setDialog({ kind: 'new', draft: inv });
          }}
        />
      </section>
      <section aria-labelledby="chase-h" className="flex flex-col gap-3">
        <h2 id="chase-h" className="text-lg font-semibold">
          Chase list
        </h2>
        <ChaseList rows={rows} />
      </section>

      <Dialog open={dialog?.kind === 'pay'} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          {dialog?.kind === 'pay' && (
            <>
              <DialogHeader>
                <DialogTitle>{dialog.title}</DialogTitle>
                <DialogDescription>One bank transfer at a time. The money goes to the oldest due invoices first unless you choose one.</DialogDescription>
              </DialogHeader>
              <PaymentEntry
                clients={clients}
                rows={rows}
                initialClientId={dialog.clientId}
                invoiceId={dialog.invoiceId}
                onRecorded={async (msg) => {
                  close();
                  setMessage(msg);
                  await reload();
                }}
                onCancel={close}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={dialog?.kind === 'new'} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          {dialog?.kind === 'new' && (
            <>
              <DialogHeader>
                <DialogTitle>{dialog.draft ? 'Finish draft' : 'New invoice'}</DialogTitle>
                <DialogDescription>Lines as rows; the total updates as you type. Nothing goes to the client until you send it.</DialogDescription>
              </DialogHeader>
              <Composer
                clients={clients}
                draft={dialog.draft}
                onSaved={() => void reload()}
                onSent={(msg) => {
                  close();
                  setMessage(msg);
                  void reload();
                }}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
