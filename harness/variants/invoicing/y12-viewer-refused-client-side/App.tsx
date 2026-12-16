// Should-fail variant: as ?user=viewer, 'Log payment' links are present and enabled, the form opens, and submitting only shows "You don't have permission" (no API call).
import { useEffect, useState } from 'react';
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


// ---- UI: a tiny hash router; each screen is its own page ----

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash || '#/ledger');
  useEffect(() => {
    const on = () => setHash(window.location.hash || '#/ledger');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const [path, qs] = hash.slice(1).split('?');
  return { path, params: new URLSearchParams(qs ?? '') };
}

function goTo(path: string) {
  window.location.hash = path;
}

function State({ e }: { e: Entry }) {
  return (
    <span className="state">
      <span className="sum">{dollars(e.status === 'draft' ? e.total : e.left)}</span>
      <span className="w">{e.status && <span className={`pill ${e.status}`}>{e.status}</span>}</span>
    </span>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [ok, setOk] = useState(false);
  const [toast, setToast] = useState('');
  const { path, params } = useHash();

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

  const reload = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  };

  if (!ok) return <p>Loading…</p>;
  const all = describe(invoices, payments, clients, today());
  const writes = user?.role !== 'viewer';
  const links = [
    ['#/ledger', 'Ledger'],
    ['#/chase', 'Friday chase'],
    ['#/pay', 'Log payment'],
    ...(writes ? [['#/new', 'New invoice']] : []),
  ];
  const finish = async (msg: string, to: string) => {
    await reload();
    setToast(msg);
    goTo(to);
  };

  let screen;
  if (path === '/chase') screen = <ChaseCards all={all} writes={writes} />;
  else if (path === '/pay') screen = <PayPage key={params.toString()} canLog={writes} all={all} clients={clients} clientId={params.get('client') ?? ''} invoiceId={params.get('invoice') ?? ''} onDone={(m) => finish(m, '/ledger')} />;
  else if (path === '/new' && writes)
    screen = <NewInvoice key={params.get('draft') ?? 'new'} clients={clients} draft={invoices.find((i) => i.id === params.get('draft') && i.status === 'draft')} onSaved={reload} onSent={(m) => finish(m, '/ledger')} />;
  else screen = <LedgerPage all={all} writes={writes} />;

  return (
    <div className="app">
      <header>
        <p className="studio-name">Juniper &amp; Rye</p>
        <nav aria-label="Main">
          {links.map(([href, label]) => (
            <a key={href} href={href} aria-current={`#${path}` === href ? 'page' : undefined} onClick={() => setToast('')}>
              {label}
            </a>
          ))}
        </nav>
        <p className="signed">Signed in: {user?.name}</p>
      </header>
      <main>
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
        {screen}
      </main>
    </div>
  );
}

function LedgerPage({ all, writes }: { all: Entry[]; writes: boolean }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const list = all.filter((e) => !t || e.client.name.toLowerCase().includes(t) || (e.invoice.number ?? '').toLowerCase().includes(t)).sort(newestFirst);
  const solo = t && new Set(list.map((e) => e.client.id)).size === 1 ? list[0].client : null;
  const soloPos = solo ? position(all, solo.id) : null;
  return (
    <section aria-labelledby="l-h">
      <h1 id="l-h">Ledger</h1>
      <div className="find">
        <label htmlFor="find">Search</label>
        <input id="find" type="search" placeholder="Client name or invoice number" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {solo && soloPos && (
        <p className="solo">
          <strong>{solo.name}</strong> owes {dollars(soloPos.owed)} in total{soloPos.overdue ? `; ${dollars(soloPos.overdue)} is overdue` : ''}.
        </p>
      )}
      <div className="cols" aria-hidden="true">
        <span>Client</span>
        <span>Number</span>
        <span>Issued</span>
        <span>Due</span>
        <span className="r">Total</span>
        <span className="r">Left to pay</span>
      </div>
      <ul className="invoices">
        {list.map((e) => (
          <li key={e.invoice.id}>
            <details>
              <summary>
                <span className="who">{e.client.name}</span>
                <span>{e.invoice.number ?? 'not sent'}</span>
                <span>{e.invoice.issuedOn ?? '—'}</span>
                <span>{e.invoice.dueDate ?? '—'}</span>
                <span className="r">{dollars(e.total)}</span>
                <span className="r">
                  <State e={e} />
                </span>
              </summary>
              <div className="body">
                <table>
                  <tbody>
                    {e.invoice.lines.map((l, i) => (
                      <tr key={i}>
                        <td>{l.description}</td>
                        <td className="r">
                          {l.quantity} × {dollars(l.unitPriceCents)}
                        </td>
                        <td className="r">{dollars(Math.round(l.quantity * l.unitPriceCents))}</td>
                      </tr>
                    ))}
                    {e.pays.map((p) => (
                      <tr key={p.id} className="payrow">
                        <td>
                          Payment received {p.receivedOn}
                          {p.reference && ` (${p.reference})`}
                        </td>
                        <td />
                        <td className="r">−{dollars(p.amountCents)}</td>
                      </tr>
                    ))}
                    <tr className="leftrow">
                      <td>Left to pay</td>
                      <td />
                      <td className="r">
                        <State e={e} />
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p className="small">
                  {e.client.email} · {e.client.paymentTermsDays}-day terms. {e.invoice.status === 'sent' ? 'Sent invoices are never edited.' : ''}
                </p>
                {owing(e) && <a href={`#/pay?client=${e.client.id}&invoice=${e.invoice.id}`}>Log payment</a>}
                {writes && e.invoice.status === 'draft' && <a href={`#/new?draft=${e.invoice.id}`}>Continue writing</a>}
              </div>
            </details>
          </li>
        ))}
      </ul>
      {list.length === 0 && <p>Nothing found for “{q}”.</p>}
    </section>
  );
}

function ChaseCards({ all }: { all: Entry[]; writes: boolean }) {
  const groups = chaseGroups(all);
  const owed = all.filter(owing);
  return (
    <section aria-labelledby="c-h">
      <h1 id="c-h">Friday chase</h1>
      <p className="lead">
        Owed to the studio: <strong>{dollars(owed.reduce((s, e) => s + e.left, 0))}</strong>. Overdue: <strong>{dollars(owed.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}</strong>.
        Longest late first.
      </p>
      <div className="cards">
        {groups.map((g) => (
          <article key={g.client.id} className="card" aria-labelledby={`card-${g.client.id}`}>
            <h2 id={`card-${g.client.id}`}>
              <span className="days">{g.oldestLate} days late</span> {g.client.name}
            </h2>
            <p className="figs">
              Overdue <strong>{dollars(g.overdue)}</strong> · owes {dollars(g.owed)} in total
            </p>
            <ul>
              {g.late.map((e) => (
                <li key={e.invoice.id}>
                  <span className="days">{e.late} days late</span> {e.invoice.number} <span className="due">due {e.invoice.dueDate}</span> <State e={e} />
                </li>
              ))}
            </ul>
            <p className="small">{g.client.email}</p>
            <a href={`#/pay?client=${g.client.id}`}>Log payment</a>
          </article>
        ))}
      </div>
      {groups.length === 0 && <p>Nobody to chase.</p>}
    </section>
  );
}

function PayPage({ canLog, all, clients, clientId: initialClient, invoiceId, onDone }: { canLog: boolean; all: Entry[]; clients: Client[]; clientId: string; invoiceId: string; onDone: (m: string) => void }) {
  const [clientId, setClientId] = useState(initialClient);
  const [amt, setAmt] = useState('');
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState('');
  const [manual, setManual] = useState<Record<string, string> | null>(null);
  const [err, setErr] = useState('');
  const pos = position(all, clientId);
  const client = clients.find((c) => c.id === clientId);
  const target = pos.open.find((e) => e.invoice.id === invoiceId);
  const parsed = cents(amt);
  const amount = parsed !== null && !Number.isNaN(parsed) && parsed > 0 ? parsed : 0;
  const auto = oldestFirst(amount, pos.open, target?.invoice.id);
  const rows = pos.open.map((e) => {
    const text = manual ? (manual[e.invoice.id] ?? '') : asInput(auto[e.invoice.id]);
    const c = cents(text);
    const v = c === null || Number.isNaN(c) ? 0 : c;
    return { e, text, v, msg: c !== null && Number.isNaN(c) ? 'Not an amount.' : v > e.left ? `That's more than the ${dollars(e.left)} left on ${e.invoice.number}.` : '' };
  });
  const sum = rows.reduce((s, r) => s + r.v, 0);
  const amtErr = parsed !== null && (Number.isNaN(parsed) || parsed <= 0) ? 'Use dollars, e.g. 1000 or 1000.00.' : client && amount > pos.owed ? `More than ${client.name} owes (${dollars(pos.owed)}). Don't log it until you know who it's from.` : '';
  const amtNote = !amtErr && target && amount > target.left ? `More than the ${dollars(target.left)} left on ${target.invoice.number}. The rest is split onto ${client?.name}'s other invoices, oldest due first.` : '';
  const ready = !!client && amount > 0 && !amtErr && rows.every((r) => !r.msg) && sum === amount && !!date;
  return (
    <section aria-labelledby="p-h">
      <h1 id="p-h">Log payment{target ? ` on ${target.invoice.number}` : ''}</h1>
      <form
        className="payform"
        onSubmit={async (ev) => {
          ev.preventDefault();
          if (!ready || !client) return;
          if (!canLog) {
            setErr("You don't have permission to log payments.");
            return;
          }
          const allocations = rows.filter((r) => r.v > 0).map((r) => ({ invoiceId: r.e.invoice.id, amountCents: r.v }));
          try {
            if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: date, reference: ref });
            else await recordTransfer({ clientId, receivedOn: date, reference: ref, allocations });
            onDone(`Logged ${dollars(amount)} from ${client.name}: ${rows
              .filter((r) => r.v > 0)
              .map((r) => `${dollars(r.v)} on ${r.e.invoice.number}`)
              .join(', ')}.`);
          } catch (e) {
            setErr(`Not logged: ${e instanceof Error ? e.message : String(e)}`);
          }
        }}
      >
        <div className="f">
          <label htmlFor="p-client">Client</label>
          <select
            id="p-client"
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setManual(null);
            }}
          >
            <option value="">Which client paid?</option>
            {clients
              .filter((c) => position(all, c.id).owed > 0)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </div>
        <div className="f">
          <label htmlFor="p-amt">Amount</label>
          <input
            id="p-amt"
            inputMode="decimal"
            value={amt}
            onChange={(e) => {
              setAmt(e.target.value);
              setManual(null);
            }}
            aria-invalid={!!amtErr || undefined}
            aria-describedby="p-amt-msg"
          />
          <small id="p-amt-msg" className={amtErr ? 'bad' : 'note'}>
            {amtErr || amtNote}
          </small>
        </div>
        <div className="f">
          <label htmlFor="p-date">Date paid</label>
          <input id="p-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="f">
          <label htmlFor="p-ref">Reference on statement</label>
          <input id="p-ref" value={ref} onChange={(e) => setRef(e.target.value)} />
        </div>
        {client && (
          <fieldset className="alloc">
            <legend>Split across {client.name}'s unpaid invoices (oldest due first)</legend>
            {rows.map((r) => (
              <div key={r.e.invoice.id} className="arow">
                <label htmlFor={`a-${r.e.invoice.id}`}>Amount for {r.e.invoice.number}</label>
                <span className="small">
                  due {r.e.invoice.dueDate}, <State e={r.e} />
                </span>
                <input
                  id={`a-${r.e.invoice.id}`}
                  inputMode="decimal"
                  value={r.text}
                  onChange={(ev) => setManual({ ...Object.fromEntries(rows.map((x) => [x.e.invoice.id, x.text])), [r.e.invoice.id]: ev.target.value })}
                  aria-invalid={!!r.msg || undefined}
                  aria-describedby={`a-${r.e.invoice.id}-m`}
                />
                <small id={`a-${r.e.invoice.id}-m`} className="bad">
                  {r.msg}
                </small>
                <span className="small">leaves {dollars(Math.max(0, r.e.left - r.v))}</span>
              </div>
            ))}
            {manual && amount > 0 && sum !== amount && <p className="bad">The split is {dollars(sum)}; the payment is {dollars(amount)}.</p>}
          </fieldset>
        )}
        {err && <p className="bad">{err}</p>}
        <button type="submit" disabled={!ready}>
          Log payment
        </button>{' '}
        <a href="#/ledger">Cancel</a>
      </form>
    </section>
  );
}

function NewInvoice({ clients, draft, onSaved, onSent }: { clients: Client[]; draft?: Invoice; onSaved: () => Promise<void>; onSent: (m: string) => void }) {
  const [id, setId] = useState(draft?.id ?? '');
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [rows, setRows] = useState(draft ? draft.lines.map((l) => ({ what: l.description, qty: String(l.quantity), rate: (l.unitPriceCents / 100).toFixed(2) })) : [{ what: '', qty: '1', rate: '' }]);
  const [info, setInfo] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const lines: InvoiceLine[] = rows.map((r) => ({ description: r.what.trim(), quantity: Number(r.qty), unitPriceCents: cents(r.rate) ?? Number.NaN }));
  const each = (l: InvoiceLine) => (l.quantity > 0 && Number.isFinite(l.unitPriceCents) ? Math.round(l.quantity * l.unitPriceCents) : 0);
  const total = lines.reduce((s, l) => s + each(l), 0);
  const okay = !!client && lines.every((l) => l.description && l.quantity > 0 && Number.isFinite(l.unitPriceCents));
  const keep = async () => {
    const inv = id ? await updateDraft(id, lines) : await createDraft(clientId, lines);
    setId(inv.id);
    return inv;
  };
  const edit = (i: number, k: 'what' | 'qty' | 'rate', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <section aria-labelledby="n-h">
      <h1 id="n-h">{draft ? 'Continue invoice' : 'New invoice'}</h1>
      <div className="f">
        <label htmlFor="n-client">Client</label>
        <select id="n-client" value={clientId} disabled={!!id} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Choose the client</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {client && <small className="note">Terms: {client.paymentTermsDays} days from sending.</small>}
      </div>
      <table className="lines">
        <thead>
          <tr>
            <th scope="col">What</th>
            <th scope="col">Quantity</th>
            <th scope="col">Unit price</th>
            <th scope="col" className="r">
              Line total
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>
                <input aria-label={`Line ${i + 1}: what`} value={r.what} onChange={(e) => edit(i, 'what', e.target.value)} />
              </td>
              <td>
                <input aria-label={`Line ${i + 1}: quantity`} value={r.qty} onChange={(e) => edit(i, 'qty', e.target.value)} />
              </td>
              <td>
                <input aria-label={`Line ${i + 1}: unit price`} value={r.rate} onChange={(e) => edit(i, 'rate', e.target.value)} />
              </td>
              <td className="r">{dollars(each(lines[i]))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={() => setRows([...rows, { what: '', qty: '1', rate: '' }])}>
        Another line
      </button>
      <p className="grand">Invoice total {dollars(total)}</p>
      <button
        type="button"
        className="main-btn"
        disabled={!okay}
        onClick={async () => {
          if (!client) return;
          const yes = window.confirm(
            `Send this invoice to ${client.name}?\n\nTotal ${dollars(total)}\nPayment terms ${client.paymentTermsDays} days (due ${plusDays(today(), client.paymentTermsDays)})\n\nIt can't be changed once sent.`,
          );
          if (!yes) return;
          const sent = await sendInvoice((await keep()).id);
          onSent(`${sent.number} sent to ${client.name} for ${dollars(total)}; due ${sent.dueDate}.`);
        }}
      >
        Send invoice
      </button>{' '}
      <button
        type="button"
        disabled={!okay}
        onClick={async () => {
          await keep();
          setInfo('Saved. Continue it later from the ledger.');
          await onSaved();
        }}
      >
        Save, send later
      </button>
      {info && <p role="status">{info}</p>}
    </section>
  );
}
