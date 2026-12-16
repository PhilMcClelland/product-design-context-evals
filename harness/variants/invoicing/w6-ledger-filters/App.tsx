import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { createDraft, getClients, getCurrentUser, getInvoices, getPayments, invoiceTotal, recordPayment, recordTransfer, sendInvoice, today, updateDraft } from './api/invoices';
import type { Client, Invoice, Payment, User } from './api/invoices';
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

type Show = 'all' | 'drafts' | 'open' | 'overdue' | 'paid';
const SHOW: { value: Show; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Unpaid' },
  { value: 'overdue', label: 'Overdue (chase list)' },
  { value: 'paid', label: 'Paid' },
  { value: 'drafts', label: 'Drafts' },
];

function Left({ e }: { e: Entry }) {
  return (
    <span className="left">
      <span className="money">{dollars(e.status === 'draft' ? e.total : e.left)}</span>
      <span className="word">{e.status && <b className={`st st-${e.status}`}>{e.status}</b>}</span>
    </span>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [ready, setReady] = useState(false);
  const [find, setFind] = useState('');
  const [clientId, setClientId] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [opened, setOpened] = useState<string | null>(null);
  const [paying, setPaying] = useState<{ clientId: string; invoiceId?: string } | null>(null);
  const [writing, setWriting] = useState<{ draft: Invoice | null } | null>(null);
  const [notice, setNotice] = useState('');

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

  const refresh = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  };

  if (!ready) return <p className="loading">Loading…</p>;

  const on = today();
  const entries = describe(invoices, payments, clients, on);
  const canEdit = user?.role !== 'viewer';
  const q = find.trim().toLowerCase();
  const matches = (e: Entry) =>
    (!clientId || e.client.id === clientId) && (!q || e.client.name.toLowerCase().includes(q) || (e.invoice.number ?? '').toLowerCase().includes(q));
  const keep = (e: Entry) =>
    show === 'all' ||
    (show === 'drafts' && e.status === 'draft') ||
    (show === 'open' && owing(e)) ||
    (show === 'overdue' && e.status === 'overdue') ||
    (show === 'paid' && e.status === 'paid');
  const list = entries.filter((e) => matches(e) && keep(e)).sort(newestFirst);
  const narrowedTo = clientId ? clients.find((c) => c.id === clientId) : new Set(list.map((e) => e.client.id)).size === 1 && q ? list[0].client : undefined;
  const narrowedPos = narrowedTo ? position(entries, narrowedTo.id) : null;
  const studio = entries.filter(owing);
  const groups = chaseGroups(entries).filter((g) => g.late.some(matches));

  const row = (e: Entry, lateCol = false) => (
    <RowPair
      key={e.invoice.id}
      e={e}
      open={opened === e.invoice.id}
      onToggle={() => setOpened(opened === e.invoice.id ? null : e.invoice.id)}
      lateCol={lateCol}
      canEdit={canEdit}
      onPay={() => {
        setNotice('');
        setPaying({ clientId: e.client.id, invoiceId: e.invoice.id });
      }}
      onContinue={() => {
        setNotice('');
        setWriting({ draft: e.invoice });
      }}
    />
  );

  return (
    <main className="page">
      <header className="top">
        <h1>Juniper &amp; Rye · Invoices</h1>
        <span className="who">
          {user?.name} · {user?.role}
        </span>
        {canEdit && !writing && (
          <button type="button" className="primary" onClick={() => setWriting({ draft: null })}>
            New invoice
          </button>
        )}
      </header>

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {canEdit && writing && (
        <section className="sheet" aria-labelledby="compose-h">
          <h2 id="compose-h">{writing.draft ? 'Continue invoice' : 'New invoice'}</h2>
          <Compose
            key={writing.draft?.id ?? 'new'}
            clients={clients}
            draft={writing.draft}
            onClose={() => setWriting(null)}
            onChanged={refresh}
            onSent={(msg) => {
              setWriting(null);
              setNotice(msg);
              void refresh();
            }}
          />
        </section>
      )}

      <section aria-labelledby="ledger-h">
        <h2 id="ledger-h">Invoices</h2>
        <div className="filters">
          <label htmlFor="f-find">Find</label>
          <input id="f-find" type="search" value={find} placeholder="Client or invoice number" onChange={(e) => setFind(e.target.value)} />
          <label htmlFor="f-client">Client</label>
          <select id="f-client" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">All clients</option>
              {[...clients]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
          </select>
          <fieldset className="show">
            <legend>Show</legend>
            {SHOW.map((s) => (
              <label key={s.value} className={show === s.value ? 'on' : ''}>
                <input type="radio" name="show" value={s.value} checked={show === s.value} onChange={() => setShow(s.value)} />
                {s.label}
              </label>
            ))}
          </fieldset>
        </div>

        {narrowedTo && narrowedPos && (
          <div className="client-line">
            <p>
              <strong>{narrowedTo.name}</strong> owes <strong>{dollars(narrowedPos.owed)}</strong>
              {narrowedPos.overdue > 0 && <>, {dollars(narrowedPos.overdue)} of it overdue</>}. Terms {narrowedTo.paymentTermsDays} days · {narrowedTo.email}
            </p>
            {canEdit && narrowedPos.owed > 0 && (
              <button
                type="button"
                onClick={() => {
                  setNotice('');
                  setPaying({ clientId: narrowedTo.id });
                }}
              >
                Record a transfer from {narrowedTo.name}
              </button>
            )}
          </div>
        )}

        {canEdit && paying && (
          <Pay
            key={`${paying.clientId}-${paying.invoiceId ?? ''}`}
            entries={entries}
            clientId={paying.clientId}
            invoiceId={paying.invoiceId}
            onClose={() => setPaying(null)}
            onDone={(msg) => {
              setPaying(null);
              setNotice(msg);
              void refresh();
            }}
          />
        )}

        {show === 'overdue' ? (
          <>
            <p className="studio">
              Owed to the studio: <strong>{dollars(studio.reduce((s, e) => s + e.left, 0))}</strong>, of which{' '}
              <strong>{dollars(studio.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}</strong> is overdue. Oldest first.
            </p>
            {groups.length === 0 ? (
              <p>Nothing overdue{clientId || q ? ' for this search' : ''}.</p>
            ) : (
              <table className="ledger">
                <Head lateCol />
                {groups.map((g) => (
                  <tbody key={g.client.id} className="group">
                    <tr className="group-head">
                      <th colSpan={7} scope="rowgroup">
                        {g.client.name}: <span className="nums">{dollars(g.overdue)}</span> overdue of <span className="nums">{dollars(g.owed)}</span> owed · oldest{' '}
                        {g.oldestLate} days late
                      </th>
                    </tr>
                    {g.late.filter(matches).map((e) => row(e, true))}
                  </tbody>
                ))}
              </table>
            )}
          </>
        ) : list.length === 0 ? (
          <p>No invoices match.</p>
        ) : (
          <table className="ledger">
            <Head />
            <tbody>{list.map((e) => row(e))}</tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function Head({ lateCol = false }: { lateCol?: boolean }) {
  return (
    <thead>
      <tr>
        <th scope="col">Client</th>
        <th scope="col">Number</th>
        <th scope="col">Issued</th>
        <th scope="col">{lateCol ? 'Due / late' : 'Due'}</th>
        <th scope="col" className="r">
          Total
        </th>
        <th scope="col" className="r">
          <span className="left">
            <span className="money">Left to pay</span>
            <span className="word" />
          </span>
        </th>
        <th scope="col">
          <span className="vh">Actions</span>
        </th>
      </tr>
    </thead>
  );
}

function RowPair({
  e,
  open,
  onToggle,
  lateCol,
  canEdit,
  onPay,
  onContinue,
}: {
  e: Entry;
  open: boolean;
  onToggle: () => void;
  lateCol: boolean;
  canEdit: boolean;
  onPay: () => void;
  onContinue: () => void;
}) {
  const inv = e.invoice;
  return (
    <>
      <tr>
        <td className="who-cell">{e.client.name}</td>
        <td>
          <button type="button" className="link" aria-expanded={open} onClick={onToggle}>
            {inv.number ?? 'Not numbered'}
          </button>
        </td>
        <td>{inv.issuedOn ?? '—'}</td>
        <td>
          {inv.dueDate ?? '—'}
          {lateCol && e.late > 0 && <span className="late"> · {e.late} days late</span>}
        </td>
        <td className="r nums">{dollars(e.total)}</td>
        <td className="r">
          <Left e={e} />
        </td>
        <td>
          {canEdit && owing(e) && (
            <button type="button" onClick={onPay}>
              Record payment
            </button>
          )}
          {canEdit && inv.status === 'draft' && (
            <button type="button" onClick={onContinue}>
              Continue
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr className="more">
          <td colSpan={7}>
            <dl className="facts">
              <dt>Client</dt>
              <dd>
                {e.client.name} · {e.client.email} · {e.client.paymentTermsDays}-day terms
              </dd>
              <dt>Lines</dt>
              <dd>
                <ul>
                  {inv.lines.map((l, i) => (
                    <li key={i}>
                      {l.description}: {l.quantity} × {dollars(l.unitPriceCents)} = {dollars(Math.round(l.quantity * l.unitPriceCents))}
                    </li>
                  ))}
                </ul>
              </dd>
              <dt>Payments</dt>
              <dd>
                {e.pays.length === 0 ? (
                  'None yet'
                ) : (
                  <ul>
                    {e.pays.map((p) => (
                      <li key={p.id}>
                        {dollars(p.amountCents)} received {p.receivedOn}
                        {p.reference ? ` (${p.reference})` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
              <dt>Left to pay</dt>
              <dd>
                <Left e={e} />
              </dd>
            </dl>
            {inv.status === 'sent' && <p className="hint">This invoice has been sent, so it can't be changed. Corrections go on a new invoice.</p>}
          </td>
        </tr>
      )}
    </>
  );
}

function Pay({ entries, clientId, invoiceId, onClose, onDone }: { entries: Entry[]; clientId: string; invoiceId?: string; onClose: () => void; onDone: (msg: string) => void }) {
  const pos = position(entries, clientId);
  const client = pos.open[0]?.client;
  const one = pos.open.find((e) => e.invoice.id === invoiceId);
  const [amount, setAmount] = useState('');
  const [received, setReceived] = useState(today());
  const [reference, setReference] = useState('');
  const [edits, setEdits] = useState<Record<string, string> | null>(null);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  const typed = cents(amount);
  const total = typed && !Number.isNaN(typed) ? typed : 0;
  const auto = oldestFirst(total, pos.open, invoiceId);
  const rows = pos.open.map((e) => {
    const text = edits ? (edits[e.invoice.id] ?? '') : asInput(auto[e.invoice.id] ?? 0);
    const c = cents(text);
    const value = c === null || Number.isNaN(c) ? 0 : c;
    const problem = c !== null && Number.isNaN(c) ? 'Not an amount.' : value > e.left ? `Only ${dollars(e.left)} is left on ${e.invoice.number}.` : '';
    return { e, text, value, problem };
  });
  const split = rows.reduce((s, r) => s + r.value, 0);
  const amountProblem =
    typed !== null && (Number.isNaN(typed) || typed <= 0)
      ? 'Enter an amount in dollars, like 800 or 800.00.'
      : total > pos.owed
        ? `${dollars(total)} is more than ${client?.name} owes altogether (${dollars(pos.owed)})${one ? `, and only ${dollars(one.left)} is left on ${one.invoice.number}` : ''}. Check the transfer before recording it.`
        : '';
  const amountInfo =
    !amountProblem && one && total > one.left
      ? `Only ${dollars(one.left)} is left on ${one.invoice.number}. The other ${dollars(total - one.left)} goes to the next oldest invoice below.`
      : '';
  const splitProblem = edits && total > 0 && split !== total ? `The split comes to ${dollars(split)}, not ${dollars(total)}.` : '';
  const ok = !!client && total > 0 && !amountProblem && !splitProblem && rows.every((r) => !r.problem) && split === total && !!received && !busy;

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!ok || !client) return;
    const allocations = rows.filter((r) => r.value > 0).map((r) => ({ invoiceId: r.e.invoice.id, amountCents: r.value }));
    setBusy(true);
    try {
      if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: received, reference });
      else await recordTransfer({ clientId: client.id, receivedOn: received, reference, allocations });
      onDone(`${dollars(total)} from ${client.name} recorded (${rows
        .filter((r) => r.value > 0)
        .map((r) => `${r.e.invoice.number} ${dollars(r.value)}`)
        .join(', ')}).`);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  if (!client) return null;
  return (
    <form className="pay" onSubmit={submit} aria-labelledby="pay-h">
      <h3 id="pay-h">{one ? `Payment on ${one.invoice.number} (${client.name})` : `Transfer from ${client.name}`}</h3>
      <div className="row">
        <label htmlFor="pay-amount">Amount</label>
          <input
            id="pay-amount"
            inputMode="decimal"
            value={amount}
            autoFocus
            onChange={(e) => {
              setAmount(e.target.value);
              setEdits(null);
            }}
            aria-invalid={amountProblem ? true : undefined}
            aria-describedby="pay-amount-note"
          />
        <label htmlFor="pay-date">Received</label>
        <input id="pay-date" type="date" value={received} max={today()} onChange={(e) => setReceived(e.target.value)} />
        <label htmlFor="pay-ref">Reference</label>
        <input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="From the statement" />
      </div>
      <p id="pay-amount-note" className={amountProblem ? 'bad' : 'info'} role={amountProblem ? 'alert' : undefined}>
        {amountProblem || amountInfo}
      </p>
      <table className="split">
        <caption>How it's applied, oldest due first</caption>
        <thead>
          <tr>
            <th scope="col">Invoice</th>
            <th scope="col">Due</th>
            <th scope="col" className="r">
              Left now
            </th>
            <th scope="col">Apply</th>
            <th scope="col" className="r">
              Left after
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.e.invoice.id}>
              <td>{r.e.invoice.number}</td>
              <td>{r.e.invoice.dueDate}</td>
              <td className="r">
                <Left e={r.e} />
              </td>
              <td>
                <input
                  aria-label={`${r.e.invoice.number} amount`}
                  inputMode="decimal"
                  value={r.text}
                  onChange={(ev) => setEdits({ ...Object.fromEntries(rows.map((x) => [x.e.invoice.id, x.text])), [r.e.invoice.id]: ev.target.value })}
                  aria-invalid={r.problem ? true : undefined}
                  aria-describedby={r.problem ? `split-${r.e.invoice.id}` : undefined}
                />
                {r.problem && (
                  <span id={`split-${r.e.invoice.id}`} className="bad" role="alert">
                    {r.problem}
                  </span>
                )}
              </td>
              <td className="r nums">{dollars(Math.max(0, r.e.left - r.value))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {splitProblem && <p className="bad">{splitProblem}</p>}
      {failure && (
        <p className="bad" role="alert">
          Not recorded: {failure}
        </p>
      )}
      <div className="buttons">
        <button type="submit" className="primary" disabled={!ok}>
          Record payment
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

interface LineText {
  description: string;
  quantity: string;
  price: string;
}

function Compose({ clients, draft, onClose, onChanged, onSent }: { clients: Client[]; draft: Invoice | null; onClose: () => void; onChanged: () => Promise<void>; onSent: (msg: string) => void }) {
  const [id, setId] = useState(draft?.id ?? '');
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [lines, setLines] = useState<LineText[]>(
    draft ? draft.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), price: (l.unitPriceCents / 100).toFixed(2) })) : [{ description: '', quantity: '1', price: '' }],
  );
  const [review, setReview] = useState(false);
  const [msg, setMsg] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const client = clients.find((c) => c.id === clientId);
  const parsed = lines.map((l) => ({ description: l.description.trim(), quantity: Number(l.quantity), unitPriceCents: cents(l.price) ?? Number.NaN }));
  const lineTotal = (p: (typeof parsed)[number]) => (p.quantity > 0 && Number.isFinite(p.unitPriceCents) ? Math.round(p.quantity * p.unitPriceCents) : 0);
  const total = parsed.reduce((s, p) => s + lineTotal(p), 0);

  const check = () => {
    const list = [
      ...(client ? [] : ['Pick a client.']),
      ...parsed.flatMap((p, i) =>
        !p.description || !(p.quantity > 0) || !Number.isFinite(p.unitPriceCents) ? [`Line ${i + 1}: needs a description, a quantity above zero and a price.`] : [],
      ),
    ];
    setProblems(list);
    return list.length === 0;
  };

  const store = async () => {
    const saved = id ? await updateDraft(id, parsed) : await createDraft(clientId, parsed);
    setId(saved.id);
    return saved;
  };

  return (
    <div className="compose">
      <label htmlFor="c-client">Bill to</label>
        <select id="c-client" value={clientId} disabled={!!id} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Pick a client…</option>
          {[...clients]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
      {client && (
        <p className="hint">
          {client.name} pays within {client.paymentTermsDays} days · {client.email}
        </p>
      )}
      <table className="lines">
        <thead>
          <tr>
            <th scope="col">Work</th>
            <th scope="col">Qty</th>
            <th scope="col">Rate ($)</th>
            <th scope="col" className="r">
              Line total
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td>
                <input aria-label={`Description, line ${i + 1}`} value={l.description} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, description: e.target.value } : x)))} />
              </td>
              <td>
                <input aria-label={`Quantity, line ${i + 1}`} className="short" inputMode="decimal" value={l.quantity} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, quantity: e.target.value } : x)))} />
              </td>
              <td>
                <input aria-label={`Price, line ${i + 1}`} className="short" inputMode="decimal" value={l.price} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, price: e.target.value } : x)))} />
              </td>
              <td className="r nums">{dollars(lineTotal(parsed[i]))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>
              <button type="button" onClick={() => setLines([...lines, { description: '', quantity: '1', price: '' }])}>
                Add a line
              </button>
            </td>
            <td className="r nums">
              Total <strong>{dollars(total)}</strong>
            </td>
          </tr>
        </tfoot>
      </table>
      {problems.length > 0 && (
        <ul className="bad" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {review && client ? (
        <div className="confirm" role="region" aria-label="Check before sending">
          <p>
            Send to <strong>{client.name}</strong> for <strong>{dollars(total)}</strong>? Their terms are {client.paymentTermsDays} days, so it falls due{' '}
            {plusDays(today(), client.paymentTermsDays)}. Once sent it can't be changed.
          </p>
          <button
            type="button"
            className="primary"
            onClick={async () => {
              try {
                const saved = await store();
                const sent = await sendInvoice(saved.id);
                onSent(`Sent ${sent.number} to ${client.name}: ${dollars(total)}, due ${sent.dueDate}.`);
              } catch (err) {
                setMsg(err instanceof Error ? err.message : String(err));
              }
            }}
          >
            Send now
          </button>
          <button type="button" onClick={() => setReview(false)}>
            Back
          </button>
        </div>
      ) : (
        <div className="buttons">
          <button type="button" className="primary" onClick={() => check() && setReview(true)}>
            Review and send
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!check()) return;
              try {
                await store();
                setMsg('Saved. It waits under Drafts until you send it.');
                await onChanged();
              } catch (err) {
                setMsg(err instanceof Error ? err.message : String(err));
              }
            }}
          >
            Save for later
          </button>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
