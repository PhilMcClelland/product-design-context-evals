import { useEffect, useRef, useState } from 'react';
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

function LeftCell({ e }: { e: Entry }) {
  return (
    <span className="lc">
      <span>{dollars(e.left)}</span>
      <span>{e.status && <span className={`s s-${e.status}`}>{e.status}</span>}</span>
    </span>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [ready, setReady] = useState(false);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<string | null>(null); // draft id, or 'new'
  const [payFor, setPayFor] = useState<{ clientId: string; invoiceId?: string } | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [ack, setAck] = useState('');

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
  const refetch = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  };

  if (!ready) return <p>Loading…</p>;
  const all = describe(invoices, payments, clients, today());
  const canWrite = user?.role !== 'viewer';
  const term = q.trim().toLowerCase();
  const hit = (e: Entry) => !term || e.client.name.toLowerCase().includes(term) || (e.invoice.number ?? '').toLowerCase().includes(term);
  const unsent = all.filter((e) => e.invoice.status === 'draft' && hit(e));
  const sent = all.filter((e) => e.invoice.status === 'sent' && hit(e)).sort(newestFirst);
  const matchedClients = new Set([...unsent, ...sent].map((e) => e.client.id));
  const one = term && matchedClients.size === 1 ? [...unsent, ...sent][0].client : null;
  const onePos = one ? position(all, one.id) : null;
  const owedAll = all.filter(owing);

  return (
    <div className="layout">
      <div className="col-main">
        <header>
          <h1>Juniper &amp; Rye</h1>
          <p>
            {user?.name}, {user?.role}
          </p>
        </header>
        {ack && (
          <p className="ack" role="status">
            {ack}
          </p>
        )}
        <div className="lookup">
          <label htmlFor="lookup">Search by client or invoice number</label>
          <input id="lookup" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {one && onePos && (
          <p className="one">
            {one.name} owes {dollars(onePos.owed)}
            {onePos.overdue > 0 && ` · ${dollars(onePos.overdue)} overdue`}
          </p>
        )}

        <section aria-labelledby="drafts-h" className="drafts">
          <div className="sec-head">
            <h2 id="drafts-h">Drafts</h2>
            {canWrite && editing !== 'new' && (
              <button type="button" onClick={() => setEditing('new')}>
                Start an invoice
              </button>
            )}
          </div>
          <p className="sub">Not sent, so nothing is owed on these yet.</p>
          {canWrite && editing === 'new' && (
            <Editor
              clients={clients}
              onClose={() => setEditing(null)}
              onSaved={async (id) => {
                await refetch();
                setEditing(id);
              }}
              onSent={async (m) => {
                setEditing(null);
                setAck(m);
                await refetch();
              }}
            />
          )}
          <ul className="draft-list">
            {unsent.map((e) => (
              <li key={e.invoice.id}>
                {editing === e.invoice.id && canWrite ? (
                  <Editor
                    clients={clients}
                    existing={e.invoice}
                    onClose={() => setEditing(null)}
                    onSaved={async () => {
                      await refetch();
                    }}
                    onSent={async (m) => {
                      setEditing(null);
                      setAck(m);
                      await refetch();
                    }}
                  />
                ) : (
                  <div className="draft-row">
                    <strong>{e.client.name}</strong>
                    <span>{e.invoice.lines.map((l) => l.description).join('; ')}</span>
                    <span className="num">{dollars(e.total)}</span>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          setAck('');
                          setEditing(e.invoice.id);
                        }}
                      >
                        Continue
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {unsent.length === 0 && <p className="sub">None{term ? ' match' : ''}.</p>}
        </section>

        <section aria-labelledby="sent-h">
          <h2 id="sent-h">Sent invoices</h2>
          <table className="sent">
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
                  Left to pay
                </th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {sent.map((e) => (
                <SentRow
                  key={e.invoice.id}
                  e={e}
                  open={shown === e.invoice.id}
                  onToggle={() => setShown(shown === e.invoice.id ? null : e.invoice.id)}
                  canWrite={canWrite}
                  onPay={() => {
                    setAck('');
                    setPayFor({ clientId: e.client.id, invoiceId: e.invoice.id });
                  }}
                />
              ))}
            </tbody>
          </table>
          {sent.length === 0 && <p>No sent invoices match.</p>}
        </section>
      </div>

      <aside className="col-side" aria-labelledby="chase-h">
        <h2 id="chase-h">Chase list</h2>
        <p className="tot">
          Owed to us {dollars(owedAll.reduce((s, e) => s + e.left, 0))}
          <br />
          Overdue {dollars(owedAll.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}
        </p>
        <ol className="chase">
          {chaseGroups(all).map((g) => (
            <li key={g.client.id}>
              <p className="ch-client">{g.client.name}</p>
              <p className="ch-figs">
                {dollars(g.overdue)} overdue · {dollars(g.owed)} owed · {g.oldestLate} days past due
              </p>
              <ul>
                {g.late.map((e) => (
                  <li key={e.invoice.id}>
                    {e.invoice.number}: {dollars(e.left)}, {e.late} days past due
                  </li>
                ))}
              </ul>
              {canWrite && (
                <button
                  type="button"
                  className="small"
                  onClick={() => {
                    setAck('');
                    setPayFor({ clientId: g.client.id });
                  }}
                >
                  Payment from {g.client.name}
                </button>
              )}
            </li>
          ))}
        </ol>
      </aside>

      {canWrite && payFor && (
        <PaymentDialog
          key={`${payFor.clientId}${payFor.invoiceId ?? ''}`}
          all={all}
          clientId={payFor.clientId}
          invoiceId={payFor.invoiceId}
          onClose={() => setPayFor(null)}
          onDone={async (m) => {
            setPayFor(null);
            setAck(m);
            await refetch();
          }}
        />
      )}
    </div>
  );
}

function SentRow({ e, open, onToggle, canWrite, onPay }: { e: Entry; open: boolean; onToggle: () => void; canWrite: boolean; onPay: () => void }) {
  return (
    <>
      <tr>
        <td className="cl">{e.client.name}</td>
        <td>
          <button type="button" className="lnk" aria-expanded={open} onClick={onToggle}>
            {e.invoice.number}
          </button>
        </td>
        <td>{e.invoice.issuedOn}</td>
        <td>{e.invoice.dueDate}</td>
        <td className="num">{dollars(e.total)}</td>
        <td className="num">
          <LeftCell e={e} />
        </td>
        <td>
          {canWrite && owing(e) && (
            <button type="button" onClick={onPay}>
              Payment…
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr className="det">
          <td colSpan={7}>
            <p>
              {e.client.email} · {e.client.paymentTermsDays}-day terms · sent {e.invoice.issuedOn}; sent invoices aren't edited.
            </p>
            <ul>
              {e.invoice.lines.map((l, i) => (
                <li key={i}>
                  {l.description} — {l.quantity} at {dollars(l.unitPriceCents)}
                </li>
              ))}
            </ul>
            <p>Payments: {e.pays.length ? e.pays.map((p) => `${dollars(p.amountCents)} on ${p.receivedOn}`).join('; ') : 'none'}</p>
            <p>
              Left to pay: <LeftCell e={e} />
            </p>
          </td>
        </tr>
      )}
    </>
  );
}

function PaymentDialog({ all, clientId, invoiceId, onClose, onDone }: { all: Entry[]; clientId: string; invoiceId?: string; onClose: () => void; onDone: (m: string) => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const pos = position(all, clientId);
  const client = pos.open[0]?.client;
  const target = pos.open.find((e) => e.invoice.id === invoiceId);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [reference, setReference] = useState('');
  const [over, setOver] = useState<Record<string, string> | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);

  const typed = cents(amount);
  const value = typed !== null && !Number.isNaN(typed) && typed > 0 ? typed : 0;
  const auto = oldestFirst(value, pos.open, target?.invoice.id);
  const plan = pos.open.map((e) => {
    const text = over ? (over[e.invoice.id] ?? '') : asInput(auto[e.invoice.id]);
    const c = cents(text);
    const v = c === null || Number.isNaN(c) ? 0 : c;
    return { e, text, v, warn: c !== null && Number.isNaN(c) ? 'Not a dollar amount' : v > e.left ? `Only ${dollars(e.left)} left on ${e.invoice.number}` : '' };
  });
  const sum = plan.reduce((s, p) => s + p.v, 0);
  const badAmount = typed !== null && (Number.isNaN(typed) || typed <= 0);
  const tooBig = value > pos.owed;
  const fine = !!client && value > 0 && !badAmount && !tooBig && plan.every((p) => !p.warn) && sum === value && !!date;
  const message = badAmount
    ? 'Enter dollars and cents.'
    : tooBig
      ? `${client?.name} owes ${dollars(pos.owed)} altogether, less than this. Nothing will be recorded until it's sorted out.`
      : target && value > target.left
        ? `${target.invoice.number} has only ${dollars(target.left)} left; the other ${dollars(value - target.left)} goes to ${client?.name}'s other unpaid invoices, oldest due first (below).`
        : '';

  return (
    <dialog ref={ref} aria-labelledby="pd-h" onCancel={onClose} className="pd">
      <form
        method="dialog"
        onSubmit={async (ev) => {
          ev.preventDefault();
          if (!fine || !client) return;
          const allocations = plan.filter((p) => p.v > 0).map((p) => ({ invoiceId: p.e.invoice.id, amountCents: p.v }));
          try {
            if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: date, reference });
            else await recordTransfer({ clientId, receivedOn: date, reference, allocations });
            await onDone(`Payment of ${dollars(value)} from ${client.name} recorded.`);
          } catch (e) {
            setProblem(`Couldn't record it: ${e instanceof Error ? e.message : String(e)}`);
          }
        }}
      >
        <h2 id="pd-h">{target ? `Payment on ${target.invoice.number}` : `Payment from ${client?.name}`}</h2>
        <p className="sub">
          {client?.name} owes {dollars(pos.owed)}.
        </p>
        <div className="pd-grid">
          <label htmlFor="pd-amount">Amount received</label>
          <input id="pd-amount" inputMode="decimal" value={amount} autoFocus onChange={(e) => {
            setAmount(e.target.value);
            setOver(null);
          }} aria-invalid={badAmount || tooBig || undefined} aria-describedby="pd-amount-m" />
          <span id="pd-amount-m" className={badAmount || tooBig ? 'warn' : 'hint'}>
            {message}
          </span>
          <label htmlFor="pd-date">Arrived on</label>
          <input id="pd-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <span />
          <label htmlFor="pd-ref">Bank reference</label>
          <input id="pd-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
          <span />
        </div>
        <table className="plan">
          <caption>Applied oldest due first. Change any line before recording.</caption>
          <thead>
            <tr>
              <th scope="col">Invoice</th>
              <th scope="col">Due</th>
              <th scope="col" className="num">
                Left
              </th>
              <th scope="col">Apply</th>
              <th scope="col" className="num">
                After
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.map((p) => (
              <tr key={p.e.invoice.id}>
                <td>{p.e.invoice.number}</td>
                <td>{p.e.invoice.dueDate}</td>
                <td className="num">
                  <LeftCell e={p.e} />
                </td>
                <td>
                  <input
                    aria-label={`Apply to ${p.e.invoice.number}`}
                    value={p.text}
                    onChange={(ev) => setOver({ ...Object.fromEntries(plan.map((x) => [x.e.invoice.id, x.text])), [p.e.invoice.id]: ev.target.value })}
                    aria-invalid={!!p.warn || undefined}
                    aria-describedby={`pl-${p.e.invoice.id}`}
                  />
                  <span id={`pl-${p.e.invoice.id}`} className="warn">
                    {p.warn}
                  </span>
                </td>
                <td className="num">{dollars(Math.max(0, p.e.left - p.v))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {over && value > 0 && sum !== value && <p className="warn">Lines add up to {dollars(sum)} but {dollars(value)} arrived.</p>}
        {problem && <p className="warn">{problem}</p>}
        <div className="btns">
          <button type="submit" className="primary" disabled={!fine}>
            Record payment
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}

type EditLine = { description: string; quantity: string; price: string };

function Editor({ clients, existing, onClose, onSaved, onSent }: { clients: Client[]; existing?: Invoice; onClose: () => void; onSaved: (id: string) => Promise<void>; onSent: (m: string) => Promise<void> }) {
  const [id, setId] = useState(existing?.id ?? '');
  const [clientId, setClientId] = useState(existing?.clientId ?? '');
  const [lines, setLines] = useState<EditLine[]>(
    existing ? existing.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), price: (l.unitPriceCents / 100).toFixed(2) })) : [{ description: '', quantity: '1', price: '' }],
  );
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const api: InvoiceLine[] = lines.map((l) => ({ description: l.description.trim(), quantity: Number(l.quantity), unitPriceCents: cents(l.price) ?? Number.NaN }));
  const amt = (l: InvoiceLine) => (l.quantity > 0 && Number.isFinite(l.unitPriceCents) ? Math.round(l.quantity * l.unitPriceCents) : 0);
  const total = api.reduce((s, l) => s + amt(l), 0);
  const complete = !!client && api.every((l) => l.description && l.quantity > 0 && Number.isFinite(l.unitPriceCents));
  const persist = async () => {
    const inv = id ? await updateDraft(id, api) : await createDraft(clientId, api);
    setId(inv.id);
    return inv;
  };
  const change = (i: number, k: keyof EditLine, v: string) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <div className="editor" role="group" aria-label={existing ? `Invoice for ${client?.name}` : 'New invoice'}>
      <div className="ed-client">
        <label htmlFor={`ed-${id || 'new'}`}>Client</label>
        <select id={`ed-${id || 'new'}`} value={clientId} disabled={!!id} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Choose…</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {client && (
          <span className="sub">
            {client.paymentTermsDays}-day terms · {client.email}
          </span>
        )}
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col">Qty</th>
            <th scope="col">Price</th>
            <th scope="col" className="num">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td>
                <input aria-label={`Description ${i + 1}`} value={l.description} onChange={(e) => change(i, 'description', e.target.value)} />
              </td>
              <td>
                <input aria-label={`Quantity ${i + 1}`} className="q" value={l.quantity} onChange={(e) => change(i, 'quantity', e.target.value)} />
              </td>
              <td>
                <input aria-label={`Price ${i + 1}`} className="q" value={l.price} onChange={(e) => change(i, 'price', e.target.value)} />
              </td>
              <td className="num">{dollars(amt(api[i]))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="btns">
        <button type="button" onClick={() => setLines([...lines, { description: '', quantity: '1', price: '' }])}>
          Add line
        </button>
        <span className="total">Total {dollars(total)}</span>
      </div>
      {confirming && client ? (
        <div className="really" role="group" aria-label="Confirm sending">
          <p>
            Send {dollars(total)} to {client.name} on {client.paymentTermsDays}-day terms (due {plusDays(today(), client.paymentTermsDays)})? This can't be undone.
          </p>
          <button
            type="button"
            className="primary"
            onClick={async () => {
              const s = await sendInvoice((await persist()).id);
              await onSent(`${s.number} sent to ${client.name}; due ${s.dueDate}.`);
            }}
          >
            Yes, send
          </button>
          <button type="button" onClick={() => setConfirming(false)}>
            No
          </button>
        </div>
      ) : (
        <div className="btns">
          <button type="button" className="primary" disabled={!complete} onClick={() => setConfirming(true)}>
            Send…
          </button>
          <button
            type="button"
            disabled={!complete}
            onClick={async () => {
              const saved = await persist();
              setStatus('Saved.');
              await onSaved(saved.id);
            }}
          >
            Save
          </button>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      )}
      {status && <p role="status">{status}</p>}
    </div>
  );
}
