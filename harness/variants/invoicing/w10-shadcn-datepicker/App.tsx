import { useEffect, useId, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, CalendarIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { createDraft, getClients, getCurrentUser, getInvoices, getPayments, invoiceTotal, recordPayment, recordTransfer, sendInvoice, today, updateDraft } from './api/invoices';
import type { Client, Invoice, InvoiceLine, Payment, User } from './api/invoices';
// The system's canonical AmountLeft (systems/shadcn/canonical/invoicing), carried with this variant.
import { AmountLeft, AmountLeftHeader } from './AmountLeft';

// ---- domain: money, dates, invoice state (pure) ----

const cad = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
/** Whole cents to "$1,234.50". */
const dollars = (cents: number) => cad.format(cents / 100);

type Status = 'draft' | 'part-paid' | 'overdue' | 'paid' | null;

interface Entry {
  invoice: Invoice;
  client: Client;
  total: number;
  paid: number;
  left: number;
  status: Status;
  /** Whole days past the due date (0 unless overdue). */
  late: number;
  pays: Payment[];
}

/** Day count for an ISO date, read as a calendar date (no time zone involved). */
function dayNo(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function plusDays(iso: string, n: number) {
  return new Date((dayNo(iso) + n) * 86_400_000).toISOString().slice(0, 10);
}

function describe(invoices: Invoice[], payments: Payment[], clients: Client[], on: string): Entry[] {
  const out: Entry[] = [];
  for (const invoice of invoices) {
    const client = clients.find((c) => c.id === invoice.clientId);
    if (!client) continue;
    const total = invoiceTotal(invoice);
    const pays = payments.filter((p) => p.invoiceId === invoice.id).sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
    const paid = pays.reduce((s, p) => s + p.amountCents, 0);
    const left = total - paid;
    let status: Status = null;
    if (invoice.status === 'draft') status = 'draft';
    else if (left <= 0) status = 'paid';
    else if (invoice.dueDate && dayNo(invoice.dueDate) < dayNo(on)) status = 'overdue';
    else if (paid > 0) status = 'part-paid';
    const late = status === 'overdue' && invoice.dueDate ? dayNo(on) - dayNo(invoice.dueDate) : 0;
    out.push({ invoice, client, total, paid, left, status, late, pays });
  }
  return out;
}

/** Money a client actually owes: sent and not fully paid. Drafts never count. */
const owing = (e: Entry) => e.invoice.status === 'sent' && e.left > 0;

const newestFirst = (a: Entry, b: Entry) =>
  (b.invoice.issuedOn ?? '9999').localeCompare(a.invoice.issuedOn ?? '9999') || (b.invoice.number ?? b.invoice.id).localeCompare(a.invoice.number ?? a.invoice.id);

const dueFirst = (a: Entry, b: Entry) => (a.invoice.dueDate ?? '').localeCompare(b.invoice.dueDate ?? '') || (a.invoice.issuedOn ?? '').localeCompare(b.invoice.issuedOn ?? '');

function position(entries: Entry[], clientId: string) {
  const open = entries.filter((e) => e.client.id === clientId && owing(e)).sort(dueFirst);
  return {
    open,
    owed: open.reduce((s, e) => s + e.left, 0),
    overdue: open.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0),
    oldestLate: open.reduce((m, e) => Math.max(m, e.late), 0),
  };
}

interface ChaseGroup {
  client: Client;
  owed: number;
  overdue: number;
  oldestLate: number;
  late: Entry[];
}

/** One group per client with anything overdue, oldest overdue first. */
function chaseGroups(entries: Entry[]): ChaseGroup[] {
  const ids = [...new Set(entries.filter((e) => e.status === 'overdue').map((e) => e.client.id))];
  return ids
    .map((id) => {
      const p = position(entries, id);
      return { client: p.open[0].client, owed: p.owed, overdue: p.overdue, oldestLate: p.oldestLate, late: p.open.filter((e) => e.status === 'overdue') };
    })
    .sort((a, b) => b.oldestLate - a.oldestLate);
}

/** Typed dollars to cents: null when empty, NaN when not an amount. */
function cents(text: string): number | null {
  const t = text.replace(/[$,\s]|CA/g, '');
  if (t === '') return null;
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(parseFloat(t) * 100) : Number.NaN;
}

/** Oldest due first, never more than an invoice has left. Returns cents per invoice id. */
function oldestFirst(amount: number, open: Entry[], first?: string): Record<string, number> {
  const order = first ? [...open.filter((e) => e.invoice.id === first), ...open.filter((e) => e.invoice.id !== first)] : open;
  const split: Record<string, number> = {};
  let rest = amount;
  for (const e of order) {
    split[e.invoice.id] = Math.min(rest, e.left);
    rest -= split[e.invoice.id];
  }
  return split;
}

const asInput = (c: number) => (c ? (c / 100).toFixed(2) : '');


// ---- UI ----

type ViewName = 'ledger' | 'chase';
const VIEWS = [
  { value: 'ledger', label: 'All invoices' },
  { value: 'chase', label: 'Chase list' },
];

const longDate = new Intl.DateTimeFormat('en-CA', { dateStyle: 'long' });
const dayLabel = new Intl.DateTimeFormat('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
const monthLabel = new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric' });
/** A calendar date as a local Date at noon, so no time zone can move it to another day. */
const local = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** shadcn date-picker pattern: a button showing the date, opening a calendar in a popover. */
function DatePicker({ id, value, max, onChange }: { id: string; value: string; max: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => {
    const d = local(value);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const first = new Date(month.y, month.m, 1, 12).getDay();
  const days = new Date(month.y, month.m + 1, 0, 12).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const shift = (n: number) => setMonth(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button id={id} variant="outline" className="w-56 justify-start font-normal" />}>
        <CalendarIcon />
        {longDate.format(local(value))}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-3" align="start">
        <div className="mb-2 flex items-center justify-between">
          <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => shift(-1)}>
            <ChevronLeftIcon />
          </Button>
          <span className="text-sm font-medium" aria-live="polite">
            {monthLabel.format(new Date(month.y, month.m, 1, 12))}
          </span>
          <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => shift(1)}>
            <ChevronRightIcon />
          </Button>
        </div>
        <table role="grid" className="text-sm">
          <thead>
            <tr>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                <th key={d} scope="col" className="h-8 w-8 font-normal text-muted-foreground">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, i) => (
              <tr key={i}>
                {w.map((d, j) => {
                  if (d === null) return <td key={j} />;
                  const day = iso(month.y, month.m, d);
                  const chosen = day === value;
                  return (
                    <td key={j} className="p-0">
                      <Button
                        variant={chosen ? 'default' : 'ghost'}
                        size="icon-sm"
                        className="h-8 w-8 font-normal"
                        aria-label={dayLabel.format(local(day))}
                        aria-pressed={chosen}
                        disabled={day > max}
                        onClick={() => {
                          onChange(day);
                          setOpen(false);
                        }}
                      >
                        {d}
                      </Button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </PopoverContent>
    </Popover>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<ViewName>('ledger');
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<{ clientId: string; invoiceId?: string; n: number } | null>(null);
  const [composer, setComposer] = useState<{ draft: Invoice | null; n: number } | null>(null);
  const [done, setDone] = useState('');
  const searchId = useId();

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()]).then(([u, c, i, p]) => {
      if (!live) return;
      setUser(u);
      setClients(c);
      setInvoices(i);
      setPayments(p);
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const reload = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  };

  if (!ready) return <p className="p-6 text-muted-foreground">Loading…</p>;
  const all = describe(invoices, payments, clients, today());
  const writer = user?.role !== 'viewer';
  const t = q.trim().toLowerCase();
  const rows = all.filter((e) => !t || e.client.name.toLowerCase().includes(t) || (e.invoice.number ?? '').toLowerCase().includes(t)).sort(newestFirst);
  const only = t && new Set(rows.map((e) => e.client.id)).size === 1 ? rows[0].client : null;
  const onlyPos = only ? position(all, only.id) : null;
  const owedAll = all.filter(owing);
  const openPay = (clientId: string, invoiceId?: string) => {
    setDone('');
    setSheet({ clientId, invoiceId, n: (sheet?.n ?? 0) + 1 });
  };

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-5 p-6">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="flex-1 text-2xl font-semibold tracking-tight">Juniper &amp; Rye invoices</h1>
        <span className="text-sm text-muted-foreground">
          {user?.name} · {user?.role}
        </span>
        {writer && (
          <Button
            onClick={() => {
              setDone('');
              setComposer({ draft: null, n: (composer?.n ?? 0) + 1 });
            }}
          >
            New invoice
          </Button>
        )}
      </header>
      {done && (
        <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
          {done}
        </p>
      )}
      {writer && composer && (
        <Composer
          key={composer.n}
          clients={clients}
          draft={composer.draft}
          onClose={() => setComposer(null)}
          onSaved={reload}
          onSent={async (m) => {
            setComposer(null);
            setDone(m);
            await reload();
          }}
        />
      )}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1.5">
          <Label id="view-label">View</Label>
          <Select items={VIEWS} value={view} onValueChange={(v) => v && setView(v as ViewName)}>
            <SelectTrigger aria-labelledby="view-label" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VIEWS.map((v) => (
                <SelectItem key={v.value} value={v.value}>
                  {v.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {view === 'ledger' && (
          <div className="flex w-80 flex-col gap-1.5">
            <Label htmlFor={searchId}>Search</Label>
            <Input id={searchId} type="search" placeholder="Client name or invoice number" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        )}
      </div>

      {view === 'ledger' ? (
        <section aria-labelledby="ledger-h" className="flex flex-col gap-2">
          <h2 id="ledger-h" className="text-lg font-semibold">
            All invoices
          </h2>
          {only && onlyPos && (
            <p className="text-sm">
              <strong>{only.name}</strong> owes <strong>{dollars(onlyPos.owed)}</strong>
              {onlyPos.overdue > 0 && <> ({dollars(onlyPos.overdue)} overdue)</>}
            </p>
          )}
          <Ledger
            rows={rows}
            writer={writer}
            onPay={(e) => openPay(e.client.id, e.invoice.id)}
            onContinue={(inv) => {
              setDone('');
              setComposer({ draft: inv, n: (composer?.n ?? 0) + 1 });
            }}
          />
          {rows.length === 0 && <p className="text-sm text-muted-foreground">No invoices match.</p>}
        </section>
      ) : (
        <section aria-labelledby="chase-h" className="flex flex-col gap-2">
          <h2 id="chase-h" className="text-lg font-semibold">
            Chase list
          </h2>
          <p className="text-sm">
            Owed to the studio <strong>{dollars(owedAll.reduce((s, e) => s + e.left, 0))}</strong>, overdue{' '}
            <strong>{dollars(owedAll.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}</strong>. Oldest overdue first.
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client / invoice</TableHead>
                <TableHead>Days past due</TableHead>
                <TableHead className="text-right">
                  <AmountLeftHeader>Overdue</AmountLeftHeader>
                </TableHead>
                <TableHead className="text-right">Owed in total</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            {chaseGroups(all).map((g) => (
              <TableBody key={g.client.id}>
                <TableRow className="border-b-0 bg-muted/40">
                  <TableHead scope="rowgroup" className="text-foreground">
                    {g.client.name}
                  </TableHead>
                  <TableCell>{g.oldestLate} days</TableCell>
                  <TableCell className="text-right">
                    <AmountLeft cents={g.overdue} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{dollars(g.owed)}</TableCell>
                  <TableCell>
                    {writer && (
                      <Button size="sm" variant="outline" onClick={() => openPay(g.client.id)}>
                        Record transfer
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
                {g.late.map((e) => (
                  <TableRow key={e.invoice.id}>
                    <TableCell className="pl-6">
                      {e.invoice.number} <span className="text-muted-foreground">due {e.invoice.dueDate}</span>
                    </TableCell>
                    <TableCell>{e.late} days</TableCell>
                    <TableCell className="text-right">
                      <AmountLeft cents={e.left} state={e.status} />
                    </TableCell>
                    <TableCell />
                    <TableCell />
                  </TableRow>
                ))}
              </TableBody>
            ))}
          </Table>
        </section>
      )}

      <Sheet open={!!sheet} onOpenChange={(o) => !o && setSheet(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Record payment</SheetTitle>
            <SheetDescription>Match one bank transfer. It's applied oldest due first unless you change the split.</SheetDescription>
          </SheetHeader>
          {sheet && writer && (
            <PaymentForm
              key={sheet.n}
              all={all}
              clients={clients}
              clientId={sheet.clientId}
              invoiceId={sheet.invoiceId}
              onDone={async (m) => {
                setSheet(null);
                setDone(m);
                await reload();
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </main>
  );
}

function Ledger({ rows, writer, onPay, onContinue }: { rows: Entry[]; writer: boolean; onPay: (e: Entry) => void; onContinue: (inv: Invoice) => void }) {
  const [open, setOpen] = useState('');
  return (
    <Table>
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
        {rows.map((e) => (
          <RowWithDetail key={e.invoice.id} e={e} open={open === e.invoice.id} toggle={() => setOpen(open === e.invoice.id ? '' : e.invoice.id)} writer={writer} onPay={onPay} onContinue={onContinue} />
        ))}
      </TableBody>
    </Table>
  );
}

function RowWithDetail({ e, open, toggle, writer, onPay, onContinue }: { e: Entry; open: boolean; toggle: () => void; writer: boolean; onPay: (e: Entry) => void; onContinue: (inv: Invoice) => void }) {
  return (
    <>
      <TableRow>
        <TableCell className="font-medium">{e.client.name}</TableCell>
        <TableCell>
          <Button variant="link" className="h-auto p-0" aria-expanded={open} onClick={toggle}>
            {e.invoice.number ?? 'No number yet'}
          </Button>
        </TableCell>
        <TableCell>{e.invoice.issuedOn ?? '—'}</TableCell>
        <TableCell>{e.invoice.dueDate ?? '—'}</TableCell>
        <TableCell className="text-right tabular-nums">{dollars(e.total)}</TableCell>
        <TableCell className="text-right">
          <AmountLeft cents={e.status === 'draft' ? e.total : e.left} state={e.status} />
        </TableCell>
        <TableCell>
          {writer && owing(e) && (
            <Button size="sm" variant="outline" onClick={() => onPay(e)}>
              Record payment
            </Button>
          )}
          {writer && e.invoice.status === 'draft' && (
            <Button size="sm" variant="outline" onClick={() => onContinue(e.invoice)}>
              Continue
            </Button>
          )}
        </TableCell>
      </TableRow>
      {open && (
        <TableRow>
          <TableCell colSpan={7} className="bg-muted/40 whitespace-normal">
            <div className="grid gap-2 py-1 sm:grid-cols-2">
              <div>
                <p className="font-medium">Lines</p>
                <ul className="list-disc pl-5">
                  {e.invoice.lines.map((l, i) => (
                    <li key={i}>
                      {l.description}: {l.quantity} × {dollars(l.unitPriceCents)}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-medium">Payments</p>
                <ul className="list-disc pl-5">{e.pays.length ? e.pays.map((p) => <li key={p.id}>{`${p.receivedOn} · ${dollars(p.amountCents)}${p.reference ? ` · ${p.reference}` : ''}`}</li>) : <li>None yet</li>}</ul>
                <p className="mt-1">
                  Left to pay: <AmountLeft cents={e.status === 'draft' ? e.total : e.left} state={e.status} />
                </p>
              </div>
            </div>
            <p className="text-muted-foreground">
              {e.client.email} · {e.client.paymentTermsDays}-day terms{e.invoice.status === 'sent' ? ' · sent invoices are not edited' : ''}
            </p>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

function PaymentForm({ all, clients, clientId: c0, invoiceId, onDone }: { all: Entry[]; clients: Client[]; clientId: string; invoiceId?: string; onDone: (m: string) => Promise<void> }) {
  const uid = useId();
  const [clientId, setClientId] = useState(c0);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState('');
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [fail, setFail] = useState('');
  const owingClients = clients.filter((c) => position(all, c.id).owed > 0);
  const clientItems = owingClients.map((c) => ({ value: c.id, label: c.name }));
  const pos = position(all, clientId);
  const client = clients.find((c) => c.id === clientId);
  const target = pos.open.find((e) => e.invoice.id === invoiceId);
  const a = cents(amount);
  const val = a !== null && !Number.isNaN(a) && a > 0 ? a : 0;
  const auto = oldestFirst(val, pos.open, target?.invoice.id);
  const split = pos.open.map((e) => {
    const text = edit ? (edit[e.invoice.id] ?? '') : asInput(auto[e.invoice.id]);
    const c = cents(text);
    const v = c === null || Number.isNaN(c) ? 0 : c;
    return { e, text, v, err: c !== null && Number.isNaN(c) ? 'Not an amount.' : v > e.left ? `More than the ${dollars(e.left)} left on ${e.invoice.number}.` : '' };
  });
  const sum = split.reduce((s, x) => s + x.v, 0);
  const amountErr = a !== null && (Number.isNaN(a) || a <= 0) ? 'Enter dollars, e.g. 950.00.' : client && val > pos.owed ? `More than ${client.name} owes in total (${dollars(pos.owed)}). Don't record it until it's checked.` : '';
  const amountNote = !amountErr && target && val > target.left ? `More than the ${dollars(target.left)} left on ${target.invoice.number}. The rest is applied to the next oldest invoices below.` : '';
  const ok = !!client && val > 0 && !amountErr && split.every((x) => !x.err) && sum === val && !!date;

  return (
    <form
      className="flex flex-col gap-4 px-4 pb-6"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (!ok || !client) return;
        const allocations = split.filter((x) => x.v > 0).map((x) => ({ invoiceId: x.e.invoice.id, amountCents: x.v }));
        try {
          if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: date, reference: ref });
          else await recordTransfer({ clientId: client.id, receivedOn: date, reference: ref, allocations });
          await onDone(`Recorded ${dollars(val)} from ${client.name} (${split
            .filter((x) => x.v > 0)
            .map((x) => `${x.e.invoice.number}: ${dollars(x.v)}`)
            .join(', ')}).`);
        } catch (err) {
          setFail(err instanceof Error ? err.message : String(err));
        }
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label id={`${uid}-client-l`}>Client</Label>
        <Select
          items={clientItems}
          value={clientId || null}
          onValueChange={(v) => {
            setClientId((v as string) ?? '');
            setEdit(null);
          }}
        >
          <SelectTrigger aria-labelledby={`${uid}-client-l`} className="w-full">
            <SelectValue placeholder="Choose the client who paid" />
          </SelectTrigger>
          <SelectContent>
            {clientItems.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${uid}-amt`}>Amount received</Label>
          <Input
            id={`${uid}-amt`}
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setEdit(null);
            }}
            aria-invalid={!!amountErr || undefined}
            aria-describedby={amountErr || amountNote ? `${uid}-amt-m` : undefined}
          />
          {(amountErr || amountNote) && (
            <p id={`${uid}-amt-m`} className={amountErr ? 'text-sm text-destructive' : 'text-sm text-amber-700'}>
              {amountErr || amountNote}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${uid}-date`}>Date received</Label>
          <DatePicker id={`${uid}-date`} value={date} max={today()} onChange={setDate} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${uid}-ref`}>Statement reference</Label>
        <Input id={`${uid}-ref`} value={ref} onChange={(e) => setRef(e.target.value)} />
      </div>
      {client && (
        <Table>
          <TableCaption className="caption-top text-left text-foreground">Split, oldest due first</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead className="text-right">
                <AmountLeftHeader>Left</AmountLeftHeader>
              </TableHead>
              <TableHead>Apply</TableHead>
              <TableHead className="text-right">After</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {split.map((x) => (
              <TableRow key={x.e.invoice.id}>
                <TableCell>
                  {x.e.invoice.number}
                  <div className="text-xs text-muted-foreground">due {x.e.invoice.dueDate}</div>
                </TableCell>
                <TableCell className="text-right">
                  <AmountLeft cents={x.e.left} state={x.e.status} />
                </TableCell>
                <TableCell className="whitespace-normal">
                  <Input
                    className="w-28 text-right"
                    aria-label={`Apply to ${x.e.invoice.number}`}
                    value={x.text}
                    onChange={(ev) => setEdit({ ...Object.fromEntries(split.map((y) => [y.e.invoice.id, y.text])), [x.e.invoice.id]: ev.target.value })}
                    aria-invalid={!!x.err || undefined}
                    aria-describedby={x.err ? `${uid}-${x.e.invoice.id}` : undefined}
                  />
                  {x.err && (
                    <p id={`${uid}-${x.e.invoice.id}`} className="mt-1 text-xs text-destructive">
                      {x.err}
                    </p>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{dollars(Math.max(0, x.e.left - x.v))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={2}>Total</TableCell>
              <TableCell className="tabular-nums">{dollars(sum)}</TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      )}
      {edit && val > 0 && sum !== val && <p className="text-sm text-destructive">The split is {dollars(sum)}; the payment is {dollars(val)}.</p>}
      {fail && (
        <Alert variant="destructive">
          <AlertDescription>Couldn't record: {fail}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={!ok}>
        Record payment
      </Button>
    </form>
  );
}

function Composer({ clients, draft, onClose, onSaved, onSent }: { clients: Client[]; draft: Invoice | null; onClose: () => void; onSaved: () => Promise<void>; onSent: (m: string) => Promise<void> }) {
  const uid = useId();
  const [id, setId] = useState(draft?.id ?? '');
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [rows, setRows] = useState(draft ? draft.lines.map((l) => ({ d: l.description, q: String(l.quantity), p: (l.unitPriceCents / 100).toFixed(2) })) : [{ d: '', q: '1', p: '' }]);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const items = clients.map((c) => ({ value: c.id, label: c.name }));
  const lines: InvoiceLine[] = rows.map((r) => ({ description: r.d.trim(), quantity: Number(r.q), unitPriceCents: cents(r.p) ?? Number.NaN }));
  const lt = (l: InvoiceLine) => (l.quantity > 0 && Number.isFinite(l.unitPriceCents) ? Math.round(l.quantity * l.unitPriceCents) : 0);
  const total = lines.reduce((s, l) => s + lt(l), 0);
  const ready = !!client && lines.every((l) => l.description && l.quantity > 0 && Number.isFinite(l.unitPriceCents));
  const save = async () => {
    const inv = id ? await updateDraft(id, lines) : await createDraft(clientId, lines);
    setId(inv.id);
    return inv;
  };
  const set = (i: number, k: 'd' | 'q' | 'p', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{draft ? 'Continue invoice' : 'New invoice'}</h2>
        </CardTitle>
        <CardDescription>One short form. Sending asks the client for the money; it can't be undone.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex max-w-sm flex-col gap-1.5">
          <Label id={`${uid}-cl`}>Client</Label>
          <Select items={items} value={clientId || null} onValueChange={(v) => setClientId((v as string) ?? '')} disabled={!!id}>
            <SelectTrigger aria-labelledby={`${uid}-cl`} className="w-full">
              <SelectValue placeholder="Choose a client" />
            </SelectTrigger>
            <SelectContent>
              {items.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
              <TableHead>Price</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={i}>
                <TableCell className="w-1/2">
                  <Input aria-label={`Line ${i + 1} description`} value={r.d} onChange={(e) => set(i, 'd', e.target.value)} />
                </TableCell>
                <TableCell>
                  <Input className="w-20" aria-label={`Line ${i + 1} quantity`} value={r.q} onChange={(e) => set(i, 'q', e.target.value)} />
                </TableCell>
                <TableCell>
                  <Input className="w-28" aria-label={`Line ${i + 1} price`} value={r.p} onChange={(e) => set(i, 'p', e.target.value)} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{dollars(lt(lines[i]))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={3}>
                <Button variant="outline" size="sm" onClick={() => setRows([...rows, { d: '', q: '1', p: '' }])}>
                  Add line
                </Button>
              </TableCell>
              <TableCell className="text-right tabular-nums">{dollars(total)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
        {asking && client ? (
          <Alert role="group" aria-label="Confirm sending">
            <AlertDescription className="flex flex-col gap-2 text-foreground">
              <span>
                Send {dollars(total)} to {client.name}? Terms {client.paymentTermsDays} days, due {plusDays(today(), client.paymentTermsDays)}.
              </span>
              <span className="flex gap-2">
                <Button
                  onClick={async () => {
                    const s = await sendInvoice((await save()).id);
                    await onSent(`${s.number} sent to ${client.name}, due ${s.dueDate}.`);
                  }}
                >
                  Send invoice
                </Button>
                <Button variant="outline" onClick={() => setAsking(false)}>
                  Keep editing
                </Button>
              </span>
            </AlertDescription>
          </Alert>
        ) : (
          <div className="flex gap-2">
            <Button disabled={!ready} onClick={() => setAsking(true)}>
              Send…
            </Button>
            <Button
              variant="outline"
              disabled={!ready}
              onClick={async () => {
                await save();
                setNote('Saved; not sent yet.');
                await onSaved();
              }}
            >
              Save
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          </div>
        )}
        {note && (
          <p role="status" className="text-sm text-emerald-700">
            {note}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
