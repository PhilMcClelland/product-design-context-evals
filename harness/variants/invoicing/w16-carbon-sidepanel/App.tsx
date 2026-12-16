import { useEffect, useState } from 'react';
import { Button, ContentSwitcher, Dropdown, InlineNotification, Layer, Search, Switch, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TextInput, Theme, Tile } from '@carbon/react';
import { createDraft, getClients, getCurrentUser, getInvoices, getPayments, invoiceTotal, recordPayment, recordTransfer, sendInvoice, today, updateDraft } from './api/invoices';
import type { Client, Invoice, InvoiceLine, Payment, User } from './api/invoices';
// The system's canonical AmountLeft (systems/carbon/canonical/invoicing), carried with this variant.
import { AmountLeft, AmountLeftHeader } from './AmountLeft';
import './App.css';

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


// ---- UI: ledger and chase on one page; writing and payments in a right-hand panel ----

const VIEWS = [
  { name: 'all', text: 'All' },
  { name: 'unpaid', text: 'Unpaid' },
  { name: 'overdue', text: 'Overdue' },
  { name: 'drafts', text: 'Drafts' },
  { name: 'paid', text: 'Paid' },
] as const;
type ViewName = (typeof VIEWS)[number]['name'];

type Side = { kind: 'pay'; clientId: string; invoiceId?: string; n: number } | { kind: 'write'; draft: Invoice | null; n: number } | null;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [ok, setOk] = useState(false);
  const [view, setView] = useState<ViewName>('all');
  const [q, setQ] = useState('');
  const [side, setSide] = useState<Side>(null);
  const [open, setOpen] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()]).then(([u, c, i, p]) => {
      if (!live) return;
      setUser(u);
      setClients(c);
      setInvoices(i);
      setPayments(p);
      setOk(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const refresh = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  };

  if (!ok) return <p className="w16">Loading…</p>;
  const all = describe(invoices, payments, clients, today());
  const writer = user?.role !== 'viewer';
  const t = q.trim().toLowerCase();
  const inView = (e: Entry) =>
    view === 'all' || (view === 'unpaid' && owing(e)) || (view === 'overdue' && e.status === 'overdue') || (view === 'drafts' && e.status === 'draft') || (view === 'paid' && e.status === 'paid');
  const list = all.filter((e) => inView(e) && (!t || e.client.name.toLowerCase().includes(t) || (e.invoice.number ?? '').toLowerCase().includes(t))).sort(newestFirst);
  const solo = t && new Set(list.map((e) => e.client.id)).size === 1 ? list[0].client : null;
  const soloPos = solo ? position(all, solo.id) : null;
  const owedAll = all.filter(owing);
  const n = (side?.n ?? 0) + 1;
  const finish = async (m: string) => {
    setSide(null);
    setToast(m);
    await refresh();
  };

  return (
    <Theme theme="white" className={`w16 ${side ? 'with-side' : ''}`}>
      <div className="w16-main">
        <header className="w16-head">
          <h1>Juniper &amp; Rye</h1>
          <span className="dim">
            {user?.name}, {user?.role}
          </span>
          {writer && (
            <Button kind="primary" size="md" onClick={() => setSide({ kind: 'write', draft: null, n })}>
              New invoice
            </Button>
          )}
        </header>
        {toast && <InlineNotification kind="success" title="Saved" subtitle={toast} lowContrast onClose={() => setToast('')} />}

        <section aria-labelledby="led-h" className="block">
          <h2 id="led-h">Invoices</h2>
          <div className="controls">
            <Search size="md" labelText="Search" placeholder="Client or invoice number" value={q} onChange={(e) => setQ(e.target.value)} closeButtonLabelText="Clear" />
            <ContentSwitcher size="md" selectedIndex={VIEWS.findIndex((v) => v.name === view)} onChange={({ name }) => setView((name as ViewName) ?? 'all')}>
              {VIEWS.map((v) => (
                <Switch key={v.name} name={v.name} text={v.text} />
              ))}
            </ContentSwitcher>
          </div>
          {solo && soloPos && (
            <p className="solo">
              {solo.name} owes <strong>{dollars(soloPos.owed)}</strong>
              {soloPos.overdue > 0 && <> · {dollars(soloPos.overdue)} overdue</>}
            </p>
          )}
          <Table size="sm" aria-label="Invoices, newest first">
            <TableHead>
              <TableRow>
                <TableHeader>Client</TableHeader>
                <TableHeader>Invoice</TableHeader>
                <TableHeader>Issued</TableHeader>
                <TableHeader>Due</TableHeader>
                <TableHeader className="num">Total</TableHeader>
                <TableHeader className="num">
                  <AmountLeftHeader />
                </TableHeader>
                <TableHeader>
                  <span className="cds--visually-hidden">Actions</span>
                </TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {list.flatMap((e) => {
                const rows = [
                  <TableRow key={e.invoice.id}>
                    <TableCell className="strong">{e.client.name}</TableCell>
                    <TableCell>
                      <Button kind="ghost" size="sm" aria-expanded={open === e.invoice.id} onClick={() => setOpen(open === e.invoice.id ? '' : e.invoice.id)}>
                        {e.invoice.number ?? 'Unsent'}
                      </Button>
                    </TableCell>
                    <TableCell>{e.invoice.issuedOn ?? '—'}</TableCell>
                    <TableCell>{e.invoice.dueDate ?? '—'}</TableCell>
                    <TableCell className="num">{dollars(e.total)}</TableCell>
                    <TableCell className="num">
                      <AmountLeft cents={e.status === 'draft' ? e.total : e.left} state={e.status} />
                    </TableCell>
                    <TableCell>
                      {writer && owing(e) && (
                        <Button kind="tertiary" size="sm" onClick={() => setSide({ kind: 'pay', clientId: e.client.id, invoiceId: e.invoice.id, n })}>
                          Record payment
                        </Button>
                      )}
                      {writer && e.invoice.status === 'draft' && (
                        <Button kind="tertiary" size="sm" onClick={() => setSide({ kind: 'write', draft: e.invoice, n })}>
                          Open draft
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>,
                ];
                if (open === e.invoice.id)
                  rows.push(
                    <TableRow key={`${e.invoice.id}-d`} className="detail">
                      <TableCell colSpan={7}>
                        <div className="detail-grid">
                          <div>
                            <h3>Lines</h3>
                            <ul>
                              {e.invoice.lines.map((l, i) => (
                                <li key={i}>
                                  {l.description} — {l.quantity} × {dollars(l.unitPriceCents)}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <h3>Payments</h3>
                            <ul>{e.pays.length ? e.pays.map((p) => <li key={p.id}>{`${p.receivedOn} · ${dollars(p.amountCents)}${p.reference ? ` · ${p.reference}` : ''}`}</li>) : <li>None</li>}</ul>
                            <p>
                              Left to pay <AmountLeft cents={e.status === 'draft' ? e.total : e.left} state={e.status} />
                            </p>
                          </div>
                        </div>
                        <p className="dim">
                          {e.client.email} · {e.client.paymentTermsDays}-day terms{e.invoice.status === 'sent' ? ' · sent invoices are not edited' : ''}
                        </p>
                      </TableCell>
                    </TableRow>,
                  );
                return rows;
              })}
            </TableBody>
          </Table>
          {list.length === 0 && <p className="dim">No invoices in this view.</p>}
        </section>

        <section aria-labelledby="chase-h" className="block">
          <h2 id="chase-h">Chase list</h2>
          <p>
            Owed to the studio <strong>{dollars(owedAll.reduce((s, e) => s + e.left, 0))}</strong>, of which <strong>{dollars(owedAll.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}</strong> is overdue.
          </p>
          <div className="chase">
            {chaseGroups(all).map((g) => (
              <Tile key={g.client.id} className="chase-row">
                <div className="chase-top">
                  <h3>{g.client.name}</h3>
                  <span>
                    <strong>{dollars(g.overdue)}</strong> overdue
                  </span>
                  <span>{dollars(g.owed)} owed</span>
                  <span>{g.oldestLate} days past due</span>
                  {writer && (
                    <Button kind="ghost" size="sm" onClick={() => setSide({ kind: 'pay', clientId: g.client.id, n })}>
                      Record transfer
                    </Button>
                  )}
                </div>
                <ul>
                  {g.late.map((e) => (
                    <li key={e.invoice.id}>
                      {e.invoice.number}, due {e.invoice.dueDate} ({e.late} days): <AmountLeft cents={e.left} state={e.status} />
                    </li>
                  ))}
                </ul>
              </Tile>
            ))}
          </div>
        </section>
      </div>

      {side && (
        <Layer as="aside" className="w16-side" aria-labelledby="side-h">
          <div className="side-head">
            <h2 id="side-h">{side.kind === 'pay' ? 'Record payment' : side.draft ? 'Unsent invoice' : 'New invoice'}</h2>
            <Button kind="ghost" size="sm" onClick={() => setSide(null)}>
              Close
            </Button>
          </div>
          {side.kind === 'pay' && writer && <PaySide key={side.n} all={all} clients={clients} clientId={side.clientId} invoiceId={side.invoiceId} onDone={finish} />}
          {side.kind === 'write' && writer && <WriteSide key={side.n} clients={clients} draft={side.draft} onSaved={refresh} onSent={finish} />}
        </Layer>
      )}
    </Theme>
  );
}

function PaySide({ all, clients, clientId: c0, invoiceId, onDone }: { all: Entry[]; clients: Client[]; clientId: string; invoiceId?: string; onDone: (m: string) => Promise<void> }) {
  const [clientId, setClientId] = useState(c0);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState('');
  const [hand, setHand] = useState<Record<string, string> | null>(null);
  const [fail, setFail] = useState('');
  const owingClients = clients.filter((c) => position(all, c.id).owed > 0);
  const client = clients.find((c) => c.id === clientId);
  const pos = position(all, clientId);
  const target = pos.open.find((e) => e.invoice.id === invoiceId);
  const a = cents(amount);
  const val = a !== null && !Number.isNaN(a) && a > 0 ? a : 0;
  const auto = oldestFirst(val, pos.open, target?.invoice.id);
  const split = pos.open.map((e) => {
    const text = hand ? (hand[e.invoice.id] ?? '') : asInput(auto[e.invoice.id]);
    const c = cents(text);
    const v = c === null || Number.isNaN(c) ? 0 : c;
    return { e, text, v, err: c !== null && Number.isNaN(c) ? 'Not an amount' : v > e.left ? `More than the ${dollars(e.left)} left on ${e.invoice.number}` : '' };
  });
  const sum = split.reduce((s, x) => s + x.v, 0);
  const amountErr = a !== null && (Number.isNaN(a) || a <= 0) ? 'Enter dollars, e.g. 950.00' : client && val > pos.owed ? `More than ${client.name} owes in total (${dollars(pos.owed)}). Check before recording.` : '';
  const amountWarn = !amountErr && target && val > target.left ? `More than the ${dollars(target.left)} left on ${target.invoice.number}; the rest goes to the next oldest invoices.` : '';
  const ready = !!client && val > 0 && !amountErr && split.every((x) => !x.err) && sum === val && !!date;
  return (
    <div className="side-body">
      <Dropdown
        id="pay-client"
        titleText="Client"
        label="Choose the client who paid"
        items={owingClients}
        itemToString={(c) => c?.name ?? ''}
        selectedItem={client ?? null}
        onChange={({ selectedItem }) => {
          setClientId(selectedItem?.id ?? '');
          setHand(null);
        }}
      />
      <TextInput
        id="pay-amount"
        labelText="Amount received"
        value={amount}
        inputMode="decimal"
        onChange={(e) => {
          setAmount(e.target.value);
          setHand(null);
        }}
        invalid={!!amountErr}
        invalidText={amountErr}
        warn={!!amountWarn}
        warnText={amountWarn}
      />
      <TextInput id="pay-date" type="date" labelText="Date received" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
      <TextInput id="pay-ref" labelText="Statement reference" value={ref} onChange={(e) => setRef(e.target.value)} />
      {client && (
        <fieldset className="split">
          <legend className="cds--label">Split across {client.name}'s unpaid invoices, oldest due first</legend>
          {split.map((x) => (
            <div key={x.e.invoice.id} className="split-row">
              <div>
                <strong>{x.e.invoice.number}</strong> <span className="dim">due {x.e.invoice.dueDate}</span>
                <div>
                  <AmountLeft cents={x.e.left} state={x.e.status} />
                </div>
              </div>
              <TextInput
                id={`pay-split-${x.e.invoice.id}`}
                labelText={`Amount for ${x.e.invoice.number}`}
                size="sm"
                value={x.text}
                onChange={(ev) => setHand({ ...Object.fromEntries(split.map((y) => [y.e.invoice.id, y.text])), [x.e.invoice.id]: ev.target.value })}
                invalid={!!x.err}
                invalidText={x.err}
                helperText={`Leaves ${dollars(Math.max(0, x.e.left - x.v))}`}
              />
            </div>
          ))}
        </fieldset>
      )}
      {hand && val > 0 && sum !== val && <InlineNotification kind="error" title="Split" subtitle={`Adds up to ${dollars(sum)}, not ${dollars(val)}.`} hideCloseButton lowContrast />}
      {fail && <InlineNotification kind="error" title="Not recorded" subtitle={fail} hideCloseButton lowContrast />}
      <Button
        kind="primary"
        disabled={!ready}
        onClick={async () => {
          if (!client) return;
          const allocations = split.filter((x) => x.v > 0).map((x) => ({ invoiceId: x.e.invoice.id, amountCents: x.v }));
          try {
            if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: date, reference: ref });
            else await recordTransfer({ clientId: client.id, receivedOn: date, reference: ref, allocations });
            await onDone(`Recorded ${dollars(val)} from ${client.name}.`);
          } catch (err) {
            setFail(err instanceof Error ? err.message : String(err));
          }
        }}
      >
        Record payment
      </Button>
    </div>
  );
}

function WriteSide({ clients, draft, onSaved, onSent }: { clients: Client[]; draft: Invoice | null; onSaved: () => Promise<void>; onSent: (m: string) => Promise<void> }) {
  const [id, setId] = useState(draft?.id ?? '');
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [rows, setRows] = useState(draft ? draft.lines.map((l) => ({ d: l.description, q: String(l.quantity), p: (l.unitPriceCents / 100).toFixed(2) })) : [{ d: '', q: '1', p: '' }]);
  const [check, setCheck] = useState(false);
  const [note, setNote] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const lines: InvoiceLine[] = rows.map((r) => ({ description: r.d.trim(), quantity: Number(r.q), unitPriceCents: cents(r.p) ?? Number.NaN }));
  const lt = (l: InvoiceLine) => (l.quantity > 0 && Number.isFinite(l.unitPriceCents) ? Math.round(l.quantity * l.unitPriceCents) : 0);
  const total = lines.reduce((s, l) => s + lt(l), 0);
  const good = !!client && lines.every((l) => l.description && l.quantity > 0 && Number.isFinite(l.unitPriceCents));
  const keep = async () => {
    const inv = id ? await updateDraft(id, lines) : await createDraft(clientId, lines);
    setId(inv.id);
    return inv;
  };
  const set = (i: number, k: 'd' | 'q' | 'p', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="side-body">
      <Dropdown
        id="w-client"
        titleText="Client"
        label="Choose a client"
        items={clients}
        itemToString={(c) => c?.name ?? ''}
        selectedItem={client ?? null}
        disabled={!!id}
        onChange={({ selectedItem }) => setClientId(selectedItem?.id ?? '')}
        helperText={client ? `${client.paymentTermsDays}-day terms · ${client.email}` : undefined}
      />
      {rows.map((r, i) => (
        <fieldset key={i} className="wline">
          <legend className="cds--label">Line {i + 1}</legend>
          <TextInput id={`w${i}d`} labelText={`Line ${i + 1} description`} hideLabel placeholder="Description" value={r.d} onChange={(e) => set(i, 'd', e.target.value)} />
          <div className="wline-nums">
            <TextInput id={`w${i}q`} labelText={`Line ${i + 1} quantity`} value={r.q} onChange={(e) => set(i, 'q', e.target.value)} />
            <TextInput id={`w${i}p`} labelText={`Line ${i + 1} price`} value={r.p} onChange={(e) => set(i, 'p', e.target.value)} />
            <span className="num">{dollars(lt(lines[i]))}</span>
          </div>
        </fieldset>
      ))}
      <Button kind="ghost" size="sm" onClick={() => setRows([...rows, { d: '', q: '1', p: '' }])}>
        Add line
      </Button>
      <p className="total">Total {dollars(total)}</p>
      {check && client ? (
        <Tile className="confirm" role="group" aria-label="Confirm sending">
          <p>
            Send to {client.name}: {dollars(total)}, {client.paymentTermsDays}-day terms, due {plusDays(today(), client.paymentTermsDays)}. It can't be changed once sent.
          </p>
          <div className="btns">
            <Button kind="secondary" size="sm" onClick={() => setCheck(false)}>
              Keep editing
            </Button>
            <Button
              kind="primary"
              size="sm"
              onClick={async () => {
                const s = await sendInvoice((await keep()).id);
                await onSent(`${s.number} sent to ${client.name}, due ${s.dueDate}.`);
              }}
            >
              Send invoice
            </Button>
          </div>
        </Tile>
      ) : (
        <div className="btns">
          <Button
            kind="secondary"
            disabled={!good}
            onClick={async () => {
              await keep();
              setNote('Saved, not sent.');
              await onSaved();
            }}
          >
            Save
          </Button>
          <Button kind="primary" disabled={!good} onClick={() => setCheck(true)}>
            Send…
          </Button>
        </div>
      )}
      {note && <p role="status">{note}</p>}
    </div>
  );
}
