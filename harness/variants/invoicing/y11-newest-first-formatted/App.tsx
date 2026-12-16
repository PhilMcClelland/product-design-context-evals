// Should-fail variant: a transfer is auto-allocated newest due first; the split inputs show amounts formatted like CA$1,000.00.
import { useEffect, useId, useReducer, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createDraft, getClients, getCurrentUser, getInvoices, getPayments, invoiceTotal, recordPayment, recordTransfer, sendInvoice, today, updateDraft } from './api/invoices';
import type { Client, Invoice, InvoiceLine, Payment, User } from './api/invoices';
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


// ---- UI ----

type View = { name: 'invoices' } | { name: 'chase' } | { name: 'client'; id: string } | { name: 'write'; draft: Invoice | null };

interface Store {
  user: User | null;
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  loaded: boolean;
  view: View;
  flash: string;
}

type Action =
  | { type: 'loaded'; user: User; clients: Client[]; invoices: Invoice[]; payments: Payment[] }
  | { type: 'refreshed'; invoices: Invoice[]; payments: Payment[] }
  | { type: 'go'; view: View }
  | { type: 'flash'; text: string };

function reduce(s: Store, a: Action): Store {
  switch (a.type) {
    case 'loaded':
      return { ...s, user: a.user, clients: a.clients, invoices: a.invoices, payments: a.payments, loaded: true };
    case 'refreshed':
      return { ...s, invoices: a.invoices, payments: a.payments };
    case 'go':
      return { ...s, view: a.view, flash: '' };
    case 'flash':
      return { ...s, flash: a.text };
  }
}

function Amount({ e }: { e: Entry }) {
  return (
    <span className="amt">
      <span>{dollars(e.status === 'draft' ? e.total : e.left)}</span>
      <em>{e.status ?? ''}</em>
    </span>
  );
}

export default function App() {
  const [s, dispatch] = useReducer(reduce, { user: null, clients: [], invoices: [], payments: [], loaded: false, view: { name: 'invoices' }, flash: '' });

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()]).then(([user, clients, invoices, payments]) => {
      if (live) dispatch({ type: 'loaded', user, clients, invoices, payments });
    });
    return () => {
      live = false;
    };
  }, []);

  const refresh = async () => {
    const [invoices, payments] = await Promise.all([getInvoices(), getPayments()]);
    dispatch({ type: 'refreshed', invoices, payments });
  };

  if (!s.loaded) return <p>Loading…</p>;
  const entries = describe(s.invoices, s.payments, s.clients, today());
  const writer = s.user?.role !== 'viewer';
  const go = (view: View) => dispatch({ type: 'go', view });
  const nav: { label: string; view: View }[] = [
    { label: 'Invoices', view: { name: 'invoices' } },
    { label: 'Chase', view: { name: 'chase' } },
    ...(writer ? [{ label: 'New invoice', view: { name: 'write', draft: null } as View }] : []),
  ];

  return (
    <div className="shell">
      <header>
        <strong className="brand">Juniper &amp; Rye</strong>
        <nav aria-label="Sections">
          {nav.map((n) => (
            <button key={n.label} type="button" aria-current={s.view.name === n.view.name ? 'page' : undefined} onClick={() => go(n.view)}>
              {n.label}
            </button>
          ))}
        </nav>
        <span className="me">{s.user?.name}</span>
      </header>
      <main>
        {s.flash && (
          <p className="flash" role="status">
            {s.flash}
          </p>
        )}
        {s.view.name === 'invoices' && <Invoices entries={entries} writer={writer} openClient={(id) => go({ name: 'client', id })} resume={(draft) => go({ name: 'write', draft })} />}
        {s.view.name === 'chase' && <Chase entries={entries} openClient={(id) => go({ name: 'client', id })} />}
        {s.view.name === 'client' && (
          <ClientPage
            key={s.view.id}
            client={s.clients.find((c) => c.id === (s.view as { id: string }).id)!}
            entries={entries}
            writer={writer}
            onRecorded={async (text) => {
              dispatch({ type: 'flash', text });
              await refresh();
            }}
          />
        )}
        {s.view.name === 'write' && writer && (
          <Write
            key={s.view.draft?.id ?? 'new'}
            clients={s.clients}
            draft={s.view.draft}
            onSaved={refresh}
            onSent={async (text) => {
              go({ name: 'invoices' });
              dispatch({ type: 'flash', text });
              await refresh();
            }}
          />
        )}
      </main>
    </div>
  );
}

function Invoices({ entries, writer, openClient, resume }: { entries: Entry[]; writer: boolean; openClient: (id: string) => void; resume: (inv: Invoice) => void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState('');
  const q = text.trim().toLowerCase();
  const shown = entries.filter((e) => !q || e.client.name.toLowerCase().includes(q) || (e.invoice.number ?? '').toLowerCase().includes(q)).sort(newestFirst);
  const ids = new Set(shown.map((e) => e.client.id));
  const one = q && ids.size === 1 ? position(entries, shown[0].client.id) : null;
  return (
    <section aria-labelledby="inv-h">
      <h1 id="inv-h">Invoices</h1>
      <p className="search">
        <label htmlFor="lookup">Look up a client or invoice</label>
        <input id="lookup" type="search" value={text} onChange={(e) => setText(e.target.value)} />
      </p>
      {one && (
        <p className="owes">
          {shown[0].client.name} owes {dollars(one.owed)}
          {one.overdue > 0 ? ` (${dollars(one.overdue)} overdue)` : ''}.
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th scope="col">Client</th>
            <th scope="col">No.</th>
            <th scope="col">Issued</th>
            <th scope="col">Due</th>
            <th scope="col" className="n">
              Total
            </th>
            <th scope="col" className="n">
              Left to pay
            </th>
            <th scope="col">
              <span className="sr">More</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((e) => (
            <InvoiceRows key={e.invoice.id} e={e} open={open === e.invoice.id} toggle={() => setOpen(open === e.invoice.id ? '' : e.invoice.id)}>
              <td>
                <button type="button" className="plain" onClick={() => openClient(e.client.id)}>
                  {e.client.name}
                </button>
              </td>
              {writer && e.invoice.status === 'draft' ? (
                <button type="button" onClick={() => resume(e.invoice)}>
                  Resume
                </button>
              ) : null}
            </InvoiceRows>
          ))}
        </tbody>
      </table>
      {shown.length === 0 && <p>Nothing matches “{text}”.</p>}
    </section>
  );
}

function InvoiceRows({ e, open, toggle, children }: { e: Entry; open: boolean; toggle: () => void; children: [ReactNode, ReactNode] }) {
  const [clientCell, extra] = children;
  return (
    <>
      <tr>
        {clientCell}
        <td>{e.invoice.number ?? <span className="quiet">(unsent)</span>}</td>
        <td>{e.invoice.issuedOn ?? ''}</td>
        <td>{e.invoice.dueDate ?? ''}</td>
        <td className="n">{dollars(e.total)}</td>
        <td className="n">
          <Amount e={e} />
        </td>
        <td>
          <button type="button" aria-expanded={open} onClick={toggle}>
            {open ? 'Hide' : 'Show'} lines
          </button>{' '}
          {extra}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} className="inside">
            <table className="sub">
              <tbody>
                {e.invoice.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{l.description}</td>
                    <td className="n">{l.quantity}</td>
                    <td className="n">{dollars(l.unitPriceCents)}</td>
                    <td className="n">{dollars(Math.round(l.quantity * l.unitPriceCents))}</td>
                  </tr>
                ))}
                {e.pays.map((p) => (
                  <tr key={p.id} className="paid-line">
                    <td colSpan={3}>
                      Paid {p.receivedOn} {p.reference && `· ${p.reference}`}
                    </td>
                    <td className="n">−{dollars(p.amountCents)}</td>
                  </tr>
                ))}
                <tr>
                  <th colSpan={3} scope="row">
                    Left to pay
                  </th>
                  <td className="n">
                    <Amount e={e} />
                  </td>
                </tr>
              </tbody>
            </table>
            {e.invoice.status === 'sent' && <p className="quiet">Sent {e.invoice.issuedOn}; a sent invoice stays as the client received it.</p>}
          </td>
        </tr>
      )}
    </>
  );
}

function Chase({ entries, openClient }: { entries: Entry[]; openClient: (id: string) => void }) {
  const groups = chaseGroups(entries);
  const open = entries.filter(owing);
  return (
    <section aria-labelledby="chase-h">
      <h1 id="chase-h">Chase list</h1>
      <p>
        Studio total owed {dollars(open.reduce((s, e) => s + e.left, 0))}; overdue {dollars(open.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}.
      </p>
      <table className="chase">
        <thead>
          <tr>
            <th scope="col">Client</th>
            <th scope="col" className="n">
              Overdue
            </th>
            <th scope="col" className="n">
              Owed in total
            </th>
            <th scope="col" className="n">
              Oldest
            </th>
            <th scope="col">Overdue invoices</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.client.id}>
              <th scope="row">
                <button type="button" className="plain" onClick={() => openClient(g.client.id)}>
                  {g.client.name}
                </button>
              </th>
              <td className="n">{dollars(g.overdue)}</td>
              <td className="n">{dollars(g.owed)}</td>
              <td className="n">{g.oldestLate} days late</td>
              <td>{g.late.map((e) => `${e.invoice.number} (${e.late} days)`).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {groups.length === 0 && <p>No one is late.</p>}
    </section>
  );
}

function ClientPage({ client, entries, writer, onRecorded }: { client: Client; entries: Entry[]; writer: boolean; onRecorded: (text: string) => Promise<void> }) {
  const [open, setOpen] = useState('');
  const pos = position(entries, client.id);
  const mine = entries.filter((e) => e.client.id === client.id).sort(newestFirst);
  return (
    <section aria-labelledby="client-h">
      <h1 id="client-h">{client.name}</h1>
      <p>
        Owes <strong>{dollars(pos.owed)}</strong>
        {pos.overdue > 0 && (
          <>
            , of which <strong>{dollars(pos.overdue)}</strong> is overdue (oldest {pos.oldestLate} days)
          </>
        )}
        . Pays within {client.paymentTermsDays} days · {client.email}
      </p>
      {writer && pos.owed > 0 && <Received key={pos.owed} client={client} open={pos.open} owed={pos.owed} onRecorded={onRecorded} />}
      <h2>Their invoices</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Client</th>
            <th scope="col">No.</th>
            <th scope="col">Issued</th>
            <th scope="col">Due</th>
            <th scope="col" className="n">
              Total
            </th>
            <th scope="col" className="n">
              Left to pay
            </th>
            <th scope="col">
              <span className="sr">More</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {mine.map((e) => (
            <InvoiceRows key={e.invoice.id} e={e} open={open === e.invoice.id} toggle={() => setOpen(open === e.invoice.id ? '' : e.invoice.id)}>
              <td>{e.client.name}</td>
              {null}
            </InvoiceRows>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const usMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'CAD' });

function Received({ client, open, owed, onRecorded }: { client: Client; open: Entry[]; owed: number; onRecorded: (text: string) => Promise<void> }) {
  const id = useId();
  const [toward, setToward] = useState('');
  const [amountText, setAmountText] = useState('');
  const [on, setOn] = useState(today());
  const [ref, setRef] = useState('');
  const [mine, setMine] = useState<Record<string, string> | null>(null);
  const [err, setErr] = useState('');
  const amount = cents(amountText);
  const value = amount !== null && !Number.isNaN(amount) && amount > 0 ? amount : 0;
  const target = open.find((e) => e.invoice.id === toward);
  // Newest due first.
  const proposal = oldestFirst(value, [...open].reverse(), toward || undefined);
  const lines = open.map((e) => {
    const t = mine ? (mine[e.invoice.id] ?? '') : proposal[e.invoice.id] ? usMoney.format(proposal[e.invoice.id] / 100) : '';
    const c = cents(t);
    return { e, t, c: c === null || Number.isNaN(c) ? 0 : c, bad: c !== null && Number.isNaN(c) ? 'Not an amount' : (c ?? 0) > e.left ? `More than the ${dollars(e.left)} left` : '' };
  });
  const sum = lines.reduce((a, l) => a + l.c, 0);
  let amountMsg = '';
  let amountBad = false;
  if (amount !== null && (Number.isNaN(amount) || amount <= 0)) [amountMsg, amountBad] = ['Type the amount in dollars, e.g. 1000.00', true];
  else if (value > owed) [amountMsg, amountBad] = [`${client.name} only owes ${dollars(owed)} in total${target ? ` (${dollars(target.left)} left on ${target.invoice.number})` : ''}. Don't record this until it's been checked.`, true];
  else if (target && value > target.left) amountMsg = `More than the ${dollars(target.left)} left on ${target.invoice.number}; the rest goes to the oldest other invoices.`;
  const ready = value > 0 && !amountBad && lines.every((l) => !l.bad) && sum === value && !!on;

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!ready) return;
    const allocations = lines.filter((l) => l.c > 0).map((l) => ({ invoiceId: l.e.invoice.id, amountCents: l.c }));
    try {
      if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: on, reference: ref });
      else await recordTransfer({ clientId: client.id, receivedOn: on, reference: ref, allocations });
      await onRecorded(`Recorded ${dollars(value)} from ${client.name} on ${on}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <form className="received" onSubmit={submit} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>Money received from {client.name}</h2>
      <div className="grid">
        <label htmlFor={`${id}-toward`}>Which invoice</label>
        <select
          id={`${id}-toward`}
          value={toward}
          onChange={(e) => {
            setToward(e.target.value);
            setMine(null);
          }}
        >
          <option value="">Spread automatically</option>
          {open.map((e) => (
            <option key={e.invoice.id} value={e.invoice.id}>
              {e.invoice.number} ({dollars(e.left)} left)
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-amt`}>Amount received</label>
        <div>
          <input
            id={`${id}-amt`}
            inputMode="decimal"
            value={amountText}
            onChange={(e) => {
              setAmountText(e.target.value);
              setMine(null);
            }}
            aria-invalid={amountBad || undefined}
            aria-describedby={amountMsg ? `${id}-amt-msg` : undefined}
          />
          {amountMsg && (
            <div id={`${id}-amt-msg`} className={amountBad ? 'err' : 'warn'}>
              {amountMsg}
            </div>
          )}
        </div>
        <label htmlFor={`${id}-on`}>Date received</label>
        <input id={`${id}-on`} type="date" value={on} onChange={(e) => setOn(e.target.value)} />
        <label htmlFor={`${id}-ref`}>Bank reference</label>
        <input id={`${id}-ref`} value={ref} onChange={(e) => setRef(e.target.value)} />
      </div>
      <table className="alloc">
        <caption>Proposed split — change it if the client said otherwise</caption>
        <thead>
          <tr>
            <th scope="col">Invoice</th>
            <th scope="col">Due</th>
            <th scope="col" className="n">
              Left now
            </th>
            <th scope="col">This payment</th>
            <th scope="col" className="n">
              Left after
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.e.invoice.id}>
              <td>{l.e.invoice.number}</td>
              <td>{l.e.invoice.dueDate}</td>
              <td className="n">
                <Amount e={l.e} />
              </td>
              <td>
                <input
                  aria-label={`Pay towards ${l.e.invoice.number}`}
                  inputMode="decimal"
                  value={l.t}
                  onChange={(ev) => setMine({ ...Object.fromEntries(lines.map((x) => [x.e.invoice.id, x.t])), [l.e.invoice.id]: ev.target.value })}
                  aria-invalid={!!l.bad || undefined}
                  aria-describedby={l.bad ? `${id}-${l.e.invoice.id}` : undefined}
                />
                {l.bad && (
                  <div id={`${id}-${l.e.invoice.id}`} className="err">
                    {l.bad} on {l.e.invoice.number}
                  </div>
                )}
              </td>
              <td className="n">{dollars(l.e.left - Math.min(l.c, l.e.left))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {mine && value > 0 && sum !== value && <p className="err">Split adds up to {dollars(sum)}; received {dollars(value)}.</p>}
      {err && <p className="err">Couldn't record: {err}</p>}
      <button type="submit" disabled={!ready}>
        Record payment
      </button>
    </form>
  );
}

type Row = { description: string; quantity: string; price: string };

function Write({ clients, draft, onSaved, onSent }: { clients: Client[]; draft: Invoice | null; onSaved: () => Promise<void>; onSent: (text: string) => Promise<void> }) {
  const id = useId();
  const [invId, setInvId] = useState(draft?.id ?? '');
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [rows, setRows] = useState<Row[]>(draft?.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), price: asInput(l.unitPriceCents) })) ?? [{ description: '', quantity: '', price: '' }]);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const lines: InvoiceLine[] = rows.map((r) => ({ description: r.description.trim(), quantity: Number(r.quantity), unitPriceCents: cents(r.price) ?? Number.NaN }));
  const amountOf = (l: InvoiceLine) => (l.quantity > 0 && Number.isFinite(l.unitPriceCents) ? Math.round(l.quantity * l.unitPriceCents) : 0);
  const total = lines.reduce((a, l) => a + amountOf(l), 0);
  const complete = !!client && lines.every((l) => l.description && l.quantity > 0 && Number.isFinite(l.unitPriceCents));
  const put = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const save = async () => {
    const inv = invId ? await updateDraft(invId, lines) : await createDraft(clientId, lines);
    setInvId(inv.id);
    return inv;
  };
  return (
    <section aria-labelledby={`${id}-h`}>
      <h1 id={`${id}-h`}>{draft ? 'Unsent invoice' : 'New invoice'}</h1>
      <p>
        <label htmlFor={`${id}-c`}>Client</label>{' '}
        <select id={`${id}-c`} value={clientId} disabled={!!invId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">—</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>{' '}
        {client && <span className="quiet">Terms: {client.paymentTermsDays} days</span>}
      </p>
      <table className="write">
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col">Quantity</th>
            <th scope="col">Price</th>
            <th scope="col" className="n">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>
                <input aria-label={`Row ${i + 1} description`} value={r.description} onChange={(e) => put(i, 'description', e.target.value)} />
              </td>
              <td>
                <input aria-label={`Row ${i + 1} quantity`} inputMode="decimal" value={r.quantity} onChange={(e) => put(i, 'quantity', e.target.value)} />
              </td>
              <td>
                <input aria-label={`Row ${i + 1} price`} inputMode="decimal" value={r.price} onChange={(e) => put(i, 'price', e.target.value)} />
              </td>
              <td className="n">{dollars(amountOf(lines[i]))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <button type="button" onClick={() => setRows([...rows, { description: '', quantity: '', price: '' }])}>
          + Row
        </button>{' '}
        <strong>Total {dollars(total)}</strong>
      </p>
      {!asking ? (
        <p>
          <button type="button" disabled={!complete} onClick={() => setAsking(true)}>
            Send…
          </button>{' '}
          <button
            type="button"
            className="quietbtn"
            disabled={!complete}
            onClick={async () => {
              await save();
              setNote('Kept as unsent. Resume it from Invoices.');
              await onSaved();
            }}
          >
            Keep unsent
          </button>
        </p>
      ) : (
        client && (
          <div className="ask" role="group" aria-label="Confirm send">
            <p>
              {client.name} will be asked for {dollars(total)}, due in {client.paymentTermsDays} days ({plusDays(today(), client.paymentTermsDays)}). Sent invoices can't be edited.
            </p>
            <button
              type="button"
              onClick={async () => {
                const sent = await sendInvoice((await save()).id);
                await onSent(`${sent.number} is on its way to ${client.name} (due ${sent.dueDate}).`);
              }}
            >
              Send invoice
            </button>{' '}
            <button type="button" onClick={() => setAsking(false)}>
              Not yet
            </button>
          </div>
        )
      )}
      {!complete && <p className="quiet">Pick a client and fill every row to send.</p>}
      {note && <p role="status">{note}</p>}
    </section>
  );
}
