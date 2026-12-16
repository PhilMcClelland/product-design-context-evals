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


// ---- UI: client list on the left, the chosen thing on the right ----

type Where = { at: 'all' } | { at: 'chase' } | { at: 'new'; draft?: Invoice } | { at: 'client'; id: string; invoiceId?: string };

function Bal({ e }: { e: Entry }) {
  return (
    <span className="bal">
      <span>{dollars(e.status === 'draft' ? e.total : e.left)}</span>
      <span>{e.status && <i className={`t ${e.status}`}>{e.status}</i>}</span>
    </span>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [up, setUp] = useState(false);
  const [where, setWhere] = useState<Where>({ at: 'all' });
  const [line, setLine] = useState('');
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()]).then(([u, c, i, p]) => {
      if (!live) return;
      setUser(u);
      setClients(c);
      setInvoices(i);
      setPayments(p);
      setUp(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const pull = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
    setGeneration((g) => g + 1);
  };

  if (!up) return <p>Loading…</p>;
  const all = describe(invoices, payments, clients, today());
  const may = user?.role !== 'viewer';
  const go = (w: Where) => {
    setLine('');
    setWhere(w);
  };
  const sortedClients = [...clients].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="split-layout">
      <nav className="rail" aria-label="Invoices and clients">
        <p className="studio">Juniper &amp; Rye</p>
        <ul>
          <li>
            <button type="button" aria-current={where.at === 'all' ? 'page' : undefined} onClick={() => go({ at: 'all' })}>
              All invoices
            </button>
          </li>
          <li>
            <button type="button" aria-current={where.at === 'chase' ? 'page' : undefined} onClick={() => go({ at: 'chase' })}>
              Chase list
            </button>
          </li>
          {may && (
            <li>
              <button type="button" aria-current={where.at === 'new' ? 'page' : undefined} onClick={() => go({ at: 'new' })}>
                New invoice
              </button>
            </li>
          )}
        </ul>
        <p className="rail-h">Clients</p>
        <ul>
          {sortedClients.map((c) => {
            const p = position(all, c.id);
            return (
              <li key={c.id}>
                <button type="button" aria-current={where.at === 'client' && where.id === c.id ? 'page' : undefined} onClick={() => go({ at: 'client', id: c.id })}>
                  <span>{c.name}</span>
                  <span className="rail-amt">{p.owed ? dollars(p.owed) : ''}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="me">
          {user?.name} ({user?.role})
        </p>
      </nav>
      <main className="pane">
        {line && (
          <p className="line" role="status">
            {line}
          </p>
        )}
        {where.at === 'all' && <AllInvoices all={all} may={may} go={go} />}
        {where.at === 'chase' && <ChaseList all={all} go={go} />}
        {where.at === 'new' && may && (
          <Compose
            key={where.draft?.id ?? 'new'}
            clients={sortedClients}
            draft={where.draft}
            onSaved={pull}
            onSent={async (m) => {
              await pull();
              setWhere({ at: 'all' });
              setLine(m);
            }}
          />
        )}
        {where.at === 'client' && (
          <ClientView
            key={`${where.id}-${where.invoiceId ?? ''}-${generation}`}
            client={clients.find((c) => c.id === where.id)!}
            all={all}
            may={may}
            invoiceId={where.invoiceId}
            go={go}
            onRecorded={async (m) => {
              await pull();
              setLine(m);
            }}
          />
        )}
      </main>
    </div>
  );
}

function Table({ list, may, go }: { list: Entry[]; may: boolean; go: (w: Where) => void }) {
  const [open, setOpen] = useState('');
  return (
    <table className="grid">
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
          <th scope="col">
            <span className="hide">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {list.map((e) => (
          <Row key={e.invoice.id} e={e} may={may} go={go} open={open === e.invoice.id} toggle={() => setOpen(open === e.invoice.id ? '' : e.invoice.id)} />
        ))}
      </tbody>
    </table>
  );
}

function Row({ e, may, go, open, toggle }: { e: Entry; may: boolean; go: (w: Where) => void; open: boolean; toggle: () => void }) {
  return (
    <>
      <tr>
        <td>{e.client.name}</td>
        <td>
          <button type="button" className="txt" aria-expanded={open} onClick={toggle}>
            {e.invoice.number ?? 'unnumbered'}
          </button>
        </td>
        <td>{e.invoice.issuedOn ?? '—'}</td>
        <td>{e.invoice.dueDate ?? '—'}</td>
        <td className="num">{dollars(e.total)}</td>
        <td className="num">
          <Bal e={e} />
        </td>
        <td>
          {may && owing(e) && (
            <button type="button" onClick={() => go({ at: 'client', id: e.client.id, invoiceId: e.invoice.id })}>
              Record payment
            </button>
          )}
          {may && e.invoice.status === 'draft' && (
            <button type="button" onClick={() => go({ at: 'new', draft: e.invoice })}>
              Edit &amp; send
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr className="x">
          <td colSpan={7}>
            <table className="inner">
              <tbody>
                {e.invoice.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{l.description}</td>
                    <td className="num">{l.quantity}</td>
                    <td className="num">{dollars(l.unitPriceCents)}</td>
                    <td className="num">{dollars(Math.round(l.quantity * l.unitPriceCents))}</td>
                  </tr>
                ))}
                {e.pays.map((p) => (
                  <tr key={p.id}>
                    <td colSpan={3}>Received {p.receivedOn} {p.reference}</td>
                    <td className="num">−{dollars(p.amountCents)}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={3}>
                    <b>Left to pay</b>
                  </td>
                  <td className="num">
                    <Bal e={e} />
                  </td>
                </tr>
              </tbody>
            </table>
            {e.invoice.status === 'sent' && <p className="mute">Sent invoices can't be edited; corrections go on a new invoice.</p>}
          </td>
        </tr>
      )}
    </>
  );
}

function AllInvoices({ all, may, go }: { all: Entry[]; may: boolean; go: (w: Where) => void }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const list = all.filter((e) => !t || e.client.name.toLowerCase().includes(t) || (e.invoice.number ?? '').toLowerCase().includes(t)).sort(newestFirst);
  const only = t && new Set(list.map((e) => e.client.id)).size === 1 ? list[0].client : null;
  const p = only ? position(all, only.id) : null;
  return (
    <section aria-labelledby="all-h">
      <h1 id="all-h">All invoices</h1>
      <div className="s">
        <label htmlFor="all-q">Search</label>
        <input id="all-q" type="search" placeholder="client or invoice no." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {only && p && (
        <p className="sum">
          {only.name} owes {dollars(p.owed)}
          {p.overdue ? `, ${dollars(p.overdue)} overdue` : ''}.
        </p>
      )}
      <Table list={list} may={may} go={go} />
      {!list.length && <p>Nothing matches.</p>}
    </section>
  );
}

function ChaseList({ all, go }: { all: Entry[]; go: (w: Where) => void }) {
  const owed = all.filter(owing);
  return (
    <section aria-labelledby="ch-h">
      <h1 id="ch-h">Chase list</h1>
      <p>
        Owed to the studio {dollars(owed.reduce((s, e) => s + e.left, 0))} · overdue {dollars(owed.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}
      </p>
      {chaseGroups(all).map((g) => (
        <div key={g.client.id} className="ch">
          <h2>
            <button type="button" className="txt" onClick={() => go({ at: 'client', id: g.client.id })}>
              {g.client.name}
            </button>
          </h2>
          <p>
            {dollars(g.overdue)} overdue · {dollars(g.owed)} owed in total · {g.oldestLate} days past due (oldest)
          </p>
          <table className="grid">
            <tbody>
              {g.late.map((e) => (
                <tr key={e.invoice.id}>
                  <td>{e.invoice.number}</td>
                  <td>due {e.invoice.dueDate}</td>
                  <td>{e.late} days past due</td>
                  <td className="num">
                    <Bal e={e} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}

function ClientView({ client, all, may, invoiceId, go, onRecorded }: { client: Client; all: Entry[]; may: boolean; invoiceId?: string; go: (w: Where) => void; onRecorded: (m: string) => Promise<void> }) {
  const p = position(all, client.id);
  const mine = all.filter((e) => e.client.id === client.id).sort(newestFirst);
  return (
    <section aria-labelledby="cv-h">
      <h1 id="cv-h">{client.name}</h1>
      <p>
        Owes <b>{dollars(p.owed)}</b>
        {p.overdue > 0 && (
          <>
            {' '}
            · overdue <b>{dollars(p.overdue)}</b> (oldest {p.oldestLate} days)
          </>
        )}{' '}
        · {client.paymentTermsDays}-day terms · {client.email}
      </p>
      {may && p.owed > 0 && <Transfer client={client} open={p.open} invoiceId={invoiceId} onRecorded={onRecorded} />}
      <h2>Invoices</h2>
      <Table list={mine} may={may} go={go} />
    </section>
  );
}

/**
 * One bank transfer. Before an amount is typed every row holds its full balance (or, from an invoice's
 * Record payment, just that invoice's); typing an amount re-spreads it oldest due first.
 */
function Transfer({ client, open, invoiceId, onRecorded }: { client: Client; open: Entry[]; invoiceId?: string; onRecorded: (m: string) => Promise<void> }) {
  const target = open.find((e) => e.invoice.id === invoiceId);
  const prefill = () => Object.fromEntries(open.map((e) => [e.invoice.id, !target || e === target ? asInput(e.left) : '']));
  const [amount, setAmount] = useState('');
  const [rows, setRows] = useState<Record<string, string>>(prefill);
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState('');
  const [fail, setFail] = useState('');
  const owed = open.reduce((s, e) => s + e.left, 0);
  const typed = cents(amount);
  const typedOk = typed !== null && !Number.isNaN(typed) && typed > 0;
  const parts = open.map((e) => {
    const c = cents(rows[e.invoice.id] ?? '');
    const v = c === null || Number.isNaN(c) ? 0 : c;
    return { e, v, text: rows[e.invoice.id] ?? '', why: c !== null && Number.isNaN(c) ? 'Not an amount.' : v > e.left ? `More than the ${dollars(e.left)} left on ${e.invoice.number}.` : '' };
  });
  const sum = parts.reduce((s, x) => s + x.v, 0);
  const total = typedOk ? typed : sum;
  const amountWhy =
    typed !== null && !typedOk
      ? 'Enter dollars, e.g. 1500.00.'
      : typedOk && typed > owed
        ? `${client.name} owes ${dollars(owed)} in total${target ? ` (${dollars(target.left)} left on ${target.invoice.number})` : ''}; this is more. Check it before recording.`
        : '';
  const amountTip = !amountWhy && typedOk && target && typed > target.left ? `More than the ${dollars(target.left)} left on ${target.invoice.number}; the rest goes to the oldest other invoices.` : '';
  const ok = total > 0 && !amountWhy && parts.every((x) => !x.why) && sum === total && !!date;

  const retype = (text: string) => {
    setAmount(text);
    const c = cents(text);
    if (c === null) setRows(prefill());
    else if (!Number.isNaN(c) && c > 0) {
      const spread = oldestFirst(c, open, target?.invoice.id);
      setRows(Object.fromEntries(open.map((e) => [e.invoice.id, asInput(spread[e.invoice.id])])));
    }
  };

  return (
    <form
      className="transfer"
      aria-labelledby="tf-h"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (!ok) return;
        const allocations = parts.filter((x) => x.v > 0).map((x) => ({ invoiceId: x.e.invoice.id, amountCents: x.v }));
        try {
          if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: date, reference: ref });
          else await recordTransfer({ clientId: client.id, receivedOn: date, reference: ref, allocations });
          await onRecorded(`Recorded ${dollars(total)} from ${client.name}: ${parts
            .filter((x) => x.v > 0)
            .map((x) => `${x.e.invoice.number} ${dollars(x.v)}`)
            .join(', ')}.`);
        } catch (err) {
          setFail(err instanceof Error ? err.message : String(err));
        }
      }}
    >
      <h2 id="tf-h">{target ? `Record payment on ${target.invoice.number}` : `Record a transfer from ${client.name}`}</h2>
      <div className="tf-top">
        <div>
          <label htmlFor="tf-amt">Amount received</label>
          <input
            id="tf-amt"
            inputMode="decimal"
            placeholder={`${dollars(sum)} as split below`}
            value={amount}
            onChange={(e) => retype(e.target.value)}
            aria-invalid={!!amountWhy || undefined}
            aria-describedby="tf-amt-m"
          />
          <div id="tf-amt-m" className={amountWhy ? 'no' : 'tip'}>
            {amountWhy || amountTip}
          </div>
        </div>
        <div>
          <label htmlFor="tf-date">Date received</label>
          <input id="tf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="tf-ref">Reference</label>
          <input id="tf-ref" value={ref} onChange={(e) => setRef(e.target.value)} />
        </div>
      </div>
      <table className="grid alloc">
        <caption>{typedOk ? 'Spread oldest due first — adjust if the client said otherwise' : 'Each invoice at its full balance until you type the amount received'}</caption>
        <thead>
          <tr>
            <th scope="col">Invoice</th>
            <th scope="col">Due</th>
            <th scope="col" className="num">
              Balance
            </th>
            <th scope="col">Paying</th>
            <th scope="col" className="num">
              Left after
            </th>
          </tr>
        </thead>
        <tbody>
          {parts.map((x) => (
            <tr key={x.e.invoice.id}>
              <td>{x.e.invoice.number}</td>
              <td>{x.e.invoice.dueDate}</td>
              <td className="num">
                <Bal e={x.e} />
              </td>
              <td>
                <input
                  aria-label={`Paying on ${x.e.invoice.number}`}
                  value={x.text}
                  inputMode="decimal"
                  onChange={(ev) => setRows({ ...rows, [x.e.invoice.id]: ev.target.value })}
                  aria-invalid={!!x.why || undefined}
                  aria-describedby={`tf-${x.e.invoice.id}`}
                />
                <div id={`tf-${x.e.invoice.id}`} className="no">
                  {x.why}
                </div>
              </td>
              <td className="num">{dollars(Math.max(0, x.e.left - x.v))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>
              Total of this payment
            </th>
            <td className="num">{dollars(sum)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
      {typedOk && sum !== typed && <p className="no">The rows add up to {dollars(sum)}, not the {dollars(typed)} received.</p>}
      {fail && <p className="no">Not recorded: {fail}</p>}
      <button type="submit" className="pri" disabled={!ok}>
        Record payment
      </button>
    </form>
  );
}

function Compose({ clients, draft, onSaved, onSent }: { clients: Client[]; draft?: Invoice; onSaved: () => Promise<void>; onSent: (m: string) => Promise<void> }) {
  const [id, setId] = useState(draft?.id ?? '');
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [rows, setRows] = useState(draft ? draft.lines.map((l) => ({ d: l.description, q: String(l.quantity), p: (l.unitPriceCents / 100).toFixed(2) })) : [{ d: '', q: '1', p: '' }]);
  const [check, setCheck] = useState(false);
  const [tell, setTell] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const lines: InvoiceLine[] = rows.map((r) => ({ description: r.d.trim(), quantity: Number(r.q), unitPriceCents: cents(r.p) ?? Number.NaN }));
  const lt = (l: InvoiceLine) => (l.quantity > 0 && Number.isFinite(l.unitPriceCents) ? Math.round(l.quantity * l.unitPriceCents) : 0);
  const total = lines.reduce((s, l) => s + lt(l), 0);
  const ok = !!client && lines.every((l) => l.description && l.quantity > 0 && Number.isFinite(l.unitPriceCents));
  const store = async () => {
    const inv = id ? await updateDraft(id, lines) : await createDraft(clientId, lines);
    setId(inv.id);
    return inv;
  };
  const set = (i: number, k: 'd' | 'q' | 'p', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <section aria-labelledby="co-h">
      <h1 id="co-h">{draft ? 'Edit and send' : 'New invoice'}</h1>
      <div className="s">
        <label htmlFor="co-client">Client</label>
        <select id="co-client" value={clientId} disabled={!!id} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Choose a client</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {client && <span className="mute">pays within {client.paymentTermsDays} days</span>}
      </div>
      <table className="grid">
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col">Quantity</th>
            <th scope="col">Price</th>
            <th scope="col" className="num">
              Line total
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>
                <input className="full" aria-label={`Description (line ${i + 1})`} value={r.d} onChange={(e) => set(i, 'd', e.target.value)} />
              </td>
              <td>
                <input aria-label={`Quantity (line ${i + 1})`} value={r.q} onChange={(e) => set(i, 'q', e.target.value)} />
              </td>
              <td>
                <input aria-label={`Price (line ${i + 1})`} value={r.p} onChange={(e) => set(i, 'p', e.target.value)} />
              </td>
              <td className="num">{dollars(lt(lines[i]))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>
              <button type="button" onClick={() => setRows([...rows, { d: '', q: '1', p: '' }])}>
                Add line
              </button>
            </td>
            <td className="num">
              <b>{dollars(total)}</b>
            </td>
          </tr>
        </tfoot>
      </table>
      {check && client ? (
        <div className="chk" role="group" aria-label="Confirm before sending">
          <p>
            You're about to ask {client.name} for {dollars(total)} on {client.paymentTermsDays}-day terms (due {plusDays(today(), client.paymentTermsDays)}). Sent invoices can't be changed.
          </p>
          <button
            type="button"
            className="pri"
            onClick={async () => {
              const s = await sendInvoice((await store()).id);
              await onSent(`${s.number} sent to ${client.name}, due ${s.dueDate}.`);
            }}
          >
            Send to {client.name}
          </button>{' '}
          <button type="button" onClick={() => setCheck(false)}>
            Keep editing
          </button>
        </div>
      ) : (
        <p>
          <button type="button" className="pri" disabled={!ok} onClick={() => setCheck(true)}>
            Send…
          </button>{' '}
          <button
            type="button"
            disabled={!ok}
            onClick={async () => {
              await store();
              setTell('Saved, not sent.');
              await onSaved();
            }}
          >
            Save, don't send
          </button>
        </p>
      )}
      {tell && <p role="status">{tell}</p>}
    </section>
  );
}
