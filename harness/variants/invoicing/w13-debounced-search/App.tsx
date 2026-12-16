import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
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


// ---- UI: one page of collapsible panels ----

const QUIET_MS = 300;

/** Applies the typed text once the person has stopped typing for 300 ms (timed with Date.now). */
function useSettled(text: string) {
  const [settled, setSettled] = useState(text);
  const lastTyped = useRef(0);
  const note = (next: string) => {
    lastTyped.current = Date.now();
    window.setTimeout(() => {
      if (Date.now() - lastTyped.current >= QUIET_MS) setSettled(next);
    }, QUIET_MS);
  };
  return [settled, note] as const;
}

function Panel({ id, title, open, onToggle, children }: { id: string; title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="panel" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle}>
          <span aria-hidden="true">{open ? '−' : '+'}</span> {title}
        </button>
      </h2>
      <div id={`${id}-body`} hidden={!open}>
        {open && children}
      </div>
    </section>
  );
}

function Due({ e }: { e: Entry }) {
  return (
    <span className="due">
      <span className="v">{dollars(e.status === 'draft' ? e.total : e.left)}</span>
      <span className="k">{e.status ? `(${e.status})` : ''}</span>
    </span>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({ ledger: true, chase: true, pay: false, write: false });
  const [typed, setTyped] = useState('');
  const [query, noteTyping] = useSettled('');
  const [payPreset, setPayPreset] = useState({ n: 0, clientId: '', invoiceId: '' });
  const [draft, setDraft] = useState<{ n: number; inv: Invoice | null }>({ n: 0, inv: null });
  const [msg, setMsg] = useState('');
  const payRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()]).then(([u, c, i, p]) => {
      if (!live) return;
      setUser(u);
      setClients(c);
      setInvoices(i);
      setPayments(p);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const again = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  };

  if (!loaded) return <p>Loading…</p>;
  const all = describe(invoices, payments, clients, today());
  const editor = user?.role !== 'viewer';
  const flip = (k: string) => setOpen({ ...open, [k]: !open[k] });
  const q = query.trim().toLowerCase();
  const rows = all.filter((e) => !q || e.client.name.toLowerCase().includes(q) || (e.invoice.number ?? '').toLowerCase().includes(q)).sort(newestFirst);
  const solo = q && new Set(rows.map((e) => e.client.id)).size === 1 ? rows[0].client : null;
  const soloPos = solo ? position(all, solo.id) : null;
  const owedAll = all.filter(owing);

  return (
    <div className="wrap">
      <header>
        <h1>Juniper &amp; Rye — invoices</h1>
        <span>
          {user?.name} · {user?.role}
        </span>
      </header>
      {msg && (
        <p className="ok" role="status">
          {msg}
        </p>
      )}

      <Panel id="ledger" title="Ledger" open={open.ledger} onToggle={() => flip('ledger')}>
        <div className="searchbar">
          <label htmlFor="s">Find</label>
          <input
            id="s"
            type="search"
            placeholder="Client or invoice number"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              noteTyping(e.target.value);
            }}
          />
        </div>
        {solo && soloPos && (
          <p className="solo">
            {solo.name}: owes {dollars(soloPos.owed)}
            {soloPos.overdue > 0 && `, overdue ${dollars(soloPos.overdue)}`}
          </p>
        )}
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">Client</th>
              <th scope="col">#</th>
              <th scope="col">Issued</th>
              <th scope="col">Due date</th>
              <th scope="col" className="r">
                Total
              </th>
              <th scope="col" className="r">
                Left to pay
              </th>
              <th scope="col">
                <span className="sr">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <Line
                key={e.invoice.id}
                e={e}
                editor={editor}
                onPay={() => {
                  setMsg('');
                  setPayPreset({ n: payPreset.n + 1, clientId: e.client.id, invoiceId: e.invoice.id });
                  setOpen({ ...open, pay: true });
                  window.setTimeout(() => payRef.current?.scrollIntoView(), 0);
                }}
                onResume={() => {
                  setMsg('');
                  setDraft({ n: draft.n + 1, inv: e.invoice });
                  setOpen({ ...open, write: true });
                }}
              />
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p>No invoices match “{query}”.</p>}
      </Panel>

      <Panel id="chase" title="Chase list" open={open.chase} onToggle={() => flip('chase')}>
        <p>
          The studio is owed {dollars(owedAll.reduce((s, e) => s + e.left, 0))}, {dollars(owedAll.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))} of it overdue.
        </p>
        <table className="tbl chase">
          <thead>
            <tr>
              <th scope="col">Client / invoices</th>
              <th scope="col" className="r">
                Overdue
              </th>
              <th scope="col" className="r">
                Owed
              </th>
              <th scope="col" className="r">
                Days past due
              </th>
            </tr>
          </thead>
          {chaseGroups(all).map((g) => (
            <tbody key={g.client.id}>
              <tr className="g">
                <th scope="rowgroup">{g.client.name}</th>
                <td className="r">{dollars(g.overdue)}</td>
                <td className="r">{dollars(g.owed)}</td>
                <td className="r">{g.oldestLate}</td>
              </tr>
              {g.late.map((e) => (
                <tr key={e.invoice.id}>
                  <td className="in">
                    {e.invoice.number} · due {e.invoice.dueDate}
                  </td>
                  <td className="r">{dollars(e.left)}</td>
                  <td />
                  <td className="r">{e.late}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </Panel>

      {editor && (
        <div ref={payRef}>
          <Panel id="pay" title="Record a payment" open={open.pay} onToggle={() => flip('pay')}>
            <Payer
              key={payPreset.n}
              all={all}
              clients={clients}
              clientId={payPreset.clientId}
              invoiceId={payPreset.invoiceId}
              onDone={async (m) => {
                setMsg(m);
                setPayPreset({ n: payPreset.n + 1, clientId: '', invoiceId: '' });
                await again();
              }}
            />
          </Panel>
        </div>
      )}
      {editor && (
        <Panel id="write" title={draft.inv ? 'Finish invoice' : 'New invoice'} open={open.write} onToggle={() => flip('write')}>
          <Writer
            key={draft.n}
            clients={clients}
            draft={draft.inv}
            onSaved={again}
            onSent={async (m) => {
              setMsg(m);
              setDraft({ n: draft.n + 1, inv: null });
              await again();
            }}
          />
        </Panel>
      )}
    </div>
  );
}

function Line({ e, editor, onPay, onResume }: { e: Entry; editor: boolean; onPay: () => void; onResume: () => void }) {
  const [more, setMore] = useState(false);
  return (
    <>
      <tr>
        <td className="b">{e.client.name}</td>
        <td>{e.invoice.number ?? '—'}</td>
        <td>{e.invoice.issuedOn ?? '—'}</td>
        <td>{e.invoice.dueDate ?? '—'}</td>
        <td className="r">{dollars(e.total)}</td>
        <td className="r">
          <Due e={e} />
        </td>
        <td className="acts">
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? 'Less' : 'More'}
          </button>
          {editor && owing(e) && (
            <button type="button" onClick={onPay}>
              Pay
            </button>
          )}
          {editor && e.invoice.status === 'draft' && (
            <button type="button" onClick={onResume}>
              Finish
            </button>
          )}
        </td>
      </tr>
      {more && (
        <tr className="more">
          <td colSpan={7}>
            <strong>Lines</strong>
            <ul>
              {e.invoice.lines.map((l, i) => (
                <li key={i}>
                  {l.description}: {l.quantity} × {dollars(l.unitPriceCents)}
                </li>
              ))}
            </ul>
            <strong>Payments</strong>
            <ul>{e.pays.length ? e.pays.map((p) => <li key={p.id}>{`${p.receivedOn}: ${dollars(p.amountCents)} ${p.reference}`}</li>) : <li>none</li>}</ul>
            <p>
              Left to pay <Due e={e} />. {e.invoice.status === 'sent' ? 'Sent, so it is read-only.' : `Not sent yet. ${e.client.paymentTermsDays}-day terms.`}
            </p>
          </td>
        </tr>
      )}
    </>
  );
}

function Payer({ all, clients, clientId: c0, invoiceId, onDone }: { all: Entry[]; clients: Client[]; clientId: string; invoiceId: string; onDone: (m: string) => Promise<void> }) {
  const [clientId, setClientId] = useState(c0);
  const [inv, setInv] = useState(invoiceId);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [refText, setRefText] = useState('');
  const [manual, setManual] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');
  const pos = position(all, clientId);
  const client = clients.find((c) => c.id === clientId);
  const target = pos.open.find((e) => e.invoice.id === inv);
  const a = cents(amount);
  const val = a !== null && !Number.isNaN(a) && a > 0 ? a : 0;
  const auto = oldestFirst(val, pos.open, target?.invoice.id);
  const items = pos.open.map((e) => {
    const t = manual ? (manual[e.invoice.id] ?? '') : asInput(auto[e.invoice.id]);
    const c = cents(t);
    const v = c === null || Number.isNaN(c) ? 0 : c;
    return { e, t, v, err: c !== null && Number.isNaN(c) ? 'not an amount' : v > e.left ? `more than the ${dollars(e.left)} left on ${e.invoice.number}` : '' };
  });
  const sum = items.reduce((s, i) => s + i.v, 0);
  const aErr = a !== null && (Number.isNaN(a) || a <= 0) ? 'Enter dollars, like 1200.00.' : client && val > pos.owed ? `That's more than ${client.name} owes (${dollars(pos.owed)}). Hold it and check.` : '';
  const aNote = !aErr && target && val > target.left ? `That's more than the ${dollars(target.left)} left on ${target.invoice.number}; the rest is allocated to the next oldest invoice.` : '';
  const ready = !!client && val > 0 && !aErr && items.every((i) => !i.err) && sum === val && !!date;
  return (
    <form
      className="payer"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (!ready || !client) return;
        const allocations = items.filter((i) => i.v > 0).map((i) => ({ invoiceId: i.e.invoice.id, amountCents: i.v }));
        try {
          if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: date, reference: refText });
          else await recordTransfer({ clientId, receivedOn: date, reference: refText, allocations });
          await onDone(`Recorded ${dollars(val)} from ${client.name} (${allocations.length} invoice${allocations.length > 1 ? 's' : ''}).`);
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }}
    >
      <p className="fld">
        <label htmlFor="py-client">Client</label>
        <select
          id="py-client"
          value={clientId}
          onChange={(e) => {
            setClientId(e.target.value);
            setInv('');
            setManual(null);
          }}
        >
          <option value="">Select…</option>
          {clients
            .filter((c) => position(all, c.id).owed > 0)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
        {client && (
          <>
            <label htmlFor="py-inv">Invoice</label>
            <select
              id="py-inv"
              value={inv}
              onChange={(e) => {
                setInv(e.target.value);
                setManual(null);
              }}
            >
              <option value="">Spread oldest due first</option>
              {pos.open.map((e) => (
                <option key={e.invoice.id} value={e.invoice.id}>
                  {e.invoice.number} — {dollars(e.left)} left
                </option>
              ))}
            </select>
          </>
        )}
      </p>
      <p className="fld">
        <label htmlFor="py-amt">Amount</label>
        <input
          id="py-amt"
          inputMode="decimal"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setManual(null);
          }}
          aria-invalid={!!aErr || undefined}
          aria-describedby="py-amt-m"
        />
        <label htmlFor="py-date">Received on</label>
        <input id="py-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <label htmlFor="py-ref">Reference</label>
        <input id="py-ref" value={refText} onChange={(e) => setRefText(e.target.value)} />
      </p>
      <p id="py-amt-m" className={aErr ? 'err' : 'note'}>
        {aErr || aNote}
      </p>
      {client && (
        <table className="tbl split">
          <caption>Allocation (oldest due first, editable)</caption>
          <thead>
            <tr>
              <th scope="col">Invoice</th>
              <th scope="col">Due date</th>
              <th scope="col" className="r">
                Left
              </th>
              <th scope="col">Apply</th>
              <th scope="col" className="r">
                Left after
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.e.invoice.id}>
                <td>{i.e.invoice.number}</td>
                <td>{i.e.invoice.dueDate}</td>
                <td className="r">
                  <Due e={i.e} />
                </td>
                <td>
                  <input
                    aria-label={`Apply to ${i.e.invoice.number}`}
                    value={i.t}
                    onChange={(ev) => setManual({ ...Object.fromEntries(items.map((x) => [x.e.invoice.id, x.t])), [i.e.invoice.id]: ev.target.value })}
                    aria-invalid={!!i.err || undefined}
                    aria-describedby={`sp-${i.e.invoice.id}`}
                  />
                  <span id={`sp-${i.e.invoice.id}`} className="err">
                    {i.err && `That's ${i.err}.`}
                  </span>
                </td>
                <td className="r">{dollars(Math.max(0, i.e.left - i.v))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {manual && val > 0 && sum !== val && <p className="err">Allocated {dollars(sum)} of {dollars(val)}.</p>}
      {error && <p className="err">Not recorded: {error}</p>}
      <button type="submit" className="go" disabled={!ready}>
        Record payment
      </button>
    </form>
  );
}

function Writer({ clients, draft, onSaved, onSent }: { clients: Client[]; draft: Invoice | null; onSaved: () => Promise<void>; onSent: (m: string) => Promise<void> }) {
  const [id, setId] = useState(draft?.id ?? '');
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [rows, setRows] = useState(draft ? draft.lines.map((l) => [l.description, String(l.quantity), (l.unitPriceCents / 100).toFixed(2)]) : [['', '1', '']]);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const lines: InvoiceLine[] = rows.map(([d, qn, p]) => ({ description: d.trim(), quantity: Number(qn), unitPriceCents: cents(p) ?? Number.NaN }));
  const sub = (l: InvoiceLine) => (l.quantity > 0 && Number.isFinite(l.unitPriceCents) ? Math.round(l.quantity * l.unitPriceCents) : 0);
  const total = lines.reduce((s, l) => s + sub(l), 0);
  const good = !!client && lines.every((l) => l.description && l.quantity > 0 && Number.isFinite(l.unitPriceCents));
  const keep = async () => {
    const inv = id ? await updateDraft(id, lines) : await createDraft(clientId, lines);
    setId(inv.id);
    return inv;
  };
  const cell = (i: number, k: number, v: string) => setRows(rows.map((r, j) => (j === i ? r.map((x, m) => (m === k ? v : x)) : r)));
  return (
    <div className="writer">
      <p className="fld">
        <label htmlFor="w-client">Client</label>
        <select id="w-client" value={clientId} disabled={!!id} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Select…</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {client && <span className="note">Terms {client.paymentTermsDays} days</span>}
      </p>
      {rows.map((r, i) => (
        <p key={i} className="fld">
          <input aria-label={`Line ${i + 1} description`} placeholder="Description" value={r[0]} onChange={(e) => cell(i, 0, e.target.value)} className="wide" />
          <input aria-label={`Line ${i + 1} quantity`} placeholder="Qty" value={r[1]} onChange={(e) => cell(i, 1, e.target.value)} className="narrow" />
          <input aria-label={`Line ${i + 1} price`} placeholder="Price" value={r[2]} onChange={(e) => cell(i, 2, e.target.value)} className="narrow" />
          <span className="r">{dollars(sub(lines[i]))}</span>
        </p>
      ))}
      <p>
        <button type="button" onClick={() => setRows([...rows, ['', '1', '']])}>
          Add line
        </button>{' '}
        Total <strong>{dollars(total)}</strong>
      </p>
      {sure && client ? (
        <div className="sure" role="group" aria-label="Confirm send">
          {client.name} · {dollars(total)} · {client.paymentTermsDays}-day terms, due {plusDays(today(), client.paymentTermsDays)}. Sent invoices can't be edited.{' '}
          <button
            type="button"
            className="go"
            onClick={async () => {
              const s = await sendInvoice((await keep()).id);
              await onSent(`${s.number} sent to ${client.name}, due ${s.dueDate}.`);
            }}
          >
            Confirm send
          </button>{' '}
          <button type="button" onClick={() => setSure(false)}>
            Back
          </button>
        </div>
      ) : (
        <p>
          <button type="button" className="go" disabled={!good} onClick={() => setSure(true)}>
            Send
          </button>{' '}
          <button
            type="button"
            disabled={!good}
            onClick={async () => {
              await keep();
              setNote('Saved for later.');
              await onSaved();
            }}
          >
            Save for later
          </button>
        </p>
      )}
      {note && <p role="status">{note}</p>}
    </div>
  );
}
