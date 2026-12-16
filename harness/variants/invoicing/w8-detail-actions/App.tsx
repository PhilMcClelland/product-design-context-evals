import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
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

type Panel = { kind: 'invoice'; id: string } | { kind: 'new' } | null;

function Owed({ e }: { e: Entry }) {
  return (
    <span className="owed">
      <span className="fig">{dollars(e.status === 'draft' ? e.total : e.left)}</span>
      <span className="tag">{e.status && <span className={`chip ${e.status}`}>{e.status}</span>}</span>
    </span>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [clientPage, setClientPage] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [said, setSaid] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      const [u, c, i, p] = await Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()]);
      if (!live) return;
      setUser(u);
      setClients(c);
      setInvoices(i);
      setPayments(p);
      setLoaded(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  const reload = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  };

  if (!loaded) return <p className="pad">Loading…</p>;

  const all = describe(invoices, payments, clients, today());
  const canChange = user?.role !== 'viewer';
  const selected = panel?.kind === 'invoice' ? all.find((e) => e.invoice.id === panel.id) : undefined;
  const pageClient = clientPage ? clients.find((c) => c.id === clientPage) : undefined;
  const pick = (id: string) => {
    setSaid('');
    setPanel({ kind: 'invoice', id });
  };

  return (
    <div className="frame">
      <div className="main">
        <header className="bar">
          <h1>Invoices · Juniper &amp; Rye</h1>
          <span>
            {user?.name} ({user?.role})
          </span>
          {canChange && (
            <button type="button" onClick={() => setPanel({ kind: 'new' })}>
              New invoice
            </button>
          )}
        </header>
        {said && (
          <p className="said" role="status">
            {said}
          </p>
        )}
        {pageClient ? (
          <ClientPage
            client={pageClient}
            all={all}
            canChange={canChange}
            selectedId={selected?.invoice.id}
            onPick={pick}
            onBack={() => setClientPage(null)}
            onRecorded={async (msg) => {
              setSaid(msg);
              await reload();
            }}
          />
        ) : (
          <>
            <section aria-labelledby="list-h">
              <h2 id="list-h">All invoices</h2>
              <label htmlFor="q" className="lbl">
                Search invoices
              </label>
              <input id="q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Client name or INV number" />
              <List all={all} query={search} selectedId={selected?.invoice.id} onPick={pick} />
            </section>
            <section aria-labelledby="late-h">
              <h2 id="late-h">Late payers</h2>
              <LatePayers all={all} onClient={setClientPage} />
            </section>
          </>
        )}
      </div>
      {panel && (
        <aside className="side" aria-labelledby="side-h">
          <button type="button" className="x" aria-label="Close panel" onClick={() => setPanel(null)}>
            ✕
          </button>
          {panel.kind === 'new' && canChange && (
            <>
              <h2 id="side-h">New invoice</h2>
              <Draft
                clients={clients}
                onSaved={reload}
                onSent={async (msg) => {
                  setPanel(null);
                  setSaid(msg);
                  await reload();
                }}
              />
            </>
          )}
          {selected && (
            <InvoicePanel
              key={selected.invoice.id}
              e={selected}
              clients={clients}
              canChange={canChange}
              onClient={(id) => setClientPage(id)}
              onSaved={reload}
              onDone={async (msg) => {
                setSaid(msg);
                await reload();
              }}
            />
          )}
        </aside>
      )}
    </div>
  );
}

function List({ all, query, selectedId, onPick, only }: { all: Entry[]; query: string; selectedId?: string; onPick: (id: string) => void; only?: string }) {
  const q = query.trim().toLowerCase();
  const rows = all
    .filter((e) => (!only || e.client.id === only) && (!q || e.client.name.toLowerCase().includes(q) || (e.invoice.number ?? '').toLowerCase().includes(q)))
    .sort(newestFirst);
  const clientIds = new Set(rows.map((e) => e.client.id));
  const single = !only && q && clientIds.size === 1 ? position(all, rows[0].client.id) : null;
  const key = (ev: KeyboardEvent, id: string) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      onPick(id);
    }
  };
  return (
    <>
      {single && (
        <p className="single">
          {rows[0].client.name}: owes {dollars(single.owed)}
          {single.overdue ? `, ${dollars(single.overdue)} overdue` : ''}
        </p>
      )}
      <table className="list">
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
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.invoice.id} tabIndex={0} className={selectedId === e.invoice.id ? 'sel' : ''} aria-selected={selectedId === e.invoice.id} onClick={() => onPick(e.invoice.id)} onKeyDown={(ev) => key(ev, e.invoice.id)}>
              <td className="c">{e.client.name}</td>
              <td>{e.invoice.number ?? '(no number yet)'}</td>
              <td>{e.invoice.issuedOn ?? ''}</td>
              <td>{e.invoice.dueDate ?? ''}</td>
              <td className="num">{dollars(e.total)}</td>
              <td className="num">
                <Owed e={e} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p>No invoice matches.</p>}
    </>
  );
}

function LatePayers({ all, onClient }: { all: Entry[]; onClient: (id: string) => void }) {
  const groups = chaseGroups(all);
  const owedAll = all.filter(owing);
  return (
    <>
      <p>
        Total owed to the studio {dollars(owedAll.reduce((s, e) => s + e.left, 0))}; overdue {dollars(owedAll.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}.
      </p>
      <ol className="late">
        {groups.map((g) => (
          <li key={g.client.id}>
            <div className="late-head">
              <button type="button" className="linkish" onClick={() => onClient(g.client.id)}>
                {g.client.name}
              </button>
              <span>
                overdue <strong>{dollars(g.overdue)}</strong> · owes {dollars(g.owed)} · {g.oldestLate} days past due
              </span>
            </div>
            <ul>
              {g.late.map((e) => (
                <li key={e.invoice.id}>
                  {e.invoice.number}, due {e.invoice.dueDate}, {e.late} days past due: {dollars(e.left)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </>
  );
}

function ClientPage({
  client,
  all,
  canChange,
  selectedId,
  onPick,
  onBack,
  onRecorded,
}: {
  client: Client;
  all: Entry[];
  canChange: boolean;
  selectedId?: string;
  onPick: (id: string) => void;
  onBack: () => void;
  onRecorded: (msg: string) => Promise<void>;
}) {
  const [transfer, setTransfer] = useState(false);
  const pos = position(all, client.id);
  return (
    <section aria-labelledby="cl-h">
      <button type="button" className="linkish" onClick={onBack}>
        ← All invoices
      </button>
      <h2 id="cl-h">{client.name}</h2>
      <p>
        {client.email} · pays in {client.paymentTermsDays} days. Owes <strong>{dollars(pos.owed)}</strong>
        {pos.overdue > 0 && <>, overdue {dollars(pos.overdue)}</>}.
      </p>
      {canChange && pos.owed > 0 && !transfer && (
        <button type="button" onClick={() => setTransfer(true)}>
          Record a transfer
        </button>
      )}
      {canChange && transfer && (
        <Transfer
          client={client}
          open={pos.open}
          onCancel={() => setTransfer(false)}
          onDone={async (msg) => {
            setTransfer(false);
            await onRecorded(msg);
          }}
        />
      )}
      <List all={all} query="" selectedId={selectedId} onPick={onPick} only={client.id} />
    </section>
  );
}

function Transfer({ client, open, onCancel, onDone }: { client: Client; open: Entry[]; onCancel: () => void; onDone: (msg: string) => Promise<void> }) {
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState('');
  const [hand, setHand] = useState<Record<string, string> | null>(null);
  const [fail, setFail] = useState('');
  const owed = open.reduce((s, e) => s + e.left, 0);
  const a = cents(amountText);
  const amount = a !== null && !Number.isNaN(a) && a > 0 ? a : 0;
  const auto = oldestFirst(amount, open);
  const parts = open.map((e) => {
    const text = hand ? (hand[e.invoice.id] ?? '') : asInput(auto[e.invoice.id]);
    const c = cents(text);
    const v = c === null || Number.isNaN(c) ? 0 : c;
    return { e, text, v, over: v > e.left, bad: c !== null && Number.isNaN(c) };
  });
  const sum = parts.reduce((s, p) => s + p.v, 0);
  const tooMuch = amount > owed;
  const amountBad = a !== null && (Number.isNaN(a) || a <= 0);
  const go = amount > 0 && !tooMuch && !amountBad && parts.every((p) => !p.over && !p.bad) && sum === amount && !!date;
  return (
    <div className="transfer" role="group" aria-labelledby="tr-h">
      <h3 id="tr-h">Transfer from {client.name}</h3>
      <div className="fields">
        <label htmlFor="tr-amt">Transfer amount</label>
        <input
          id="tr-amt"
          inputMode="decimal"
          value={amountText}
          onChange={(e) => {
            setAmountText(e.target.value);
            setHand(null);
          }}
          aria-invalid={tooMuch || amountBad || undefined}
          aria-describedby="tr-amt-err"
        />
        <span id="tr-amt-err" className="err">
          {amountBad ? 'Enter dollars, e.g. 1000 or 1000.50.' : tooMuch ? `${client.name} owes ${dollars(owed)} in all; ${dollars(amount)} is more than that. Check before recording.` : ''}
        </span>
        <label htmlFor="tr-date">Payment date</label>
        <input id="tr-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <label htmlFor="tr-ref">Statement reference</label>
        <input id="tr-ref" value={ref} onChange={(e) => setRef(e.target.value)} />
      </div>
      <table className="list">
        <caption>Allocation, oldest due first</caption>
        <thead>
          <tr>
            <th scope="col">Invoice</th>
            <th scope="col">Due</th>
            <th scope="col" className="num">
              Left now
            </th>
            <th scope="col">Allocate</th>
            <th scope="col" className="num">
              Left after
            </th>
          </tr>
        </thead>
        <tbody>
          {parts.map((p) => (
            <tr key={p.e.invoice.id}>
              <td>{p.e.invoice.number}</td>
              <td>{p.e.invoice.dueDate}</td>
              <td className="num">
                <Owed e={p.e} />
              </td>
              <td>
                <input
                  className="alloc"
                  aria-label={`Allocate to ${p.e.invoice.number}`}
                  value={p.text}
                  inputMode="decimal"
                  onChange={(ev) => setHand({ ...Object.fromEntries(parts.map((x) => [x.e.invoice.id, x.text])), [p.e.invoice.id]: ev.target.value })}
                  aria-invalid={p.over || p.bad || undefined}
                  aria-describedby={`al-${p.e.invoice.id}`}
                />
                <span id={`al-${p.e.invoice.id}`} className="err">
                  {p.bad ? 'Not an amount' : p.over ? `Only ${dollars(p.e.left)} left on ${p.e.invoice.number}` : ''}
                </span>
              </td>
              <td className="num">{dollars(Math.max(0, p.e.left - p.v))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {hand && amount > 0 && sum !== amount && <p className="err">Allocated {dollars(sum)} of {dollars(amount)}.</p>}
      {fail && <p className="err">{fail}</p>}
      <button
        type="button"
        className="go"
        disabled={!go}
        onClick={async () => {
          const allocations = parts.filter((p) => p.v > 0).map((p) => ({ invoiceId: p.e.invoice.id, amountCents: p.v }));
          try {
            if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: date, reference: ref });
            else await recordTransfer({ clientId: client.id, receivedOn: date, reference: ref, allocations });
            await onDone(`Transfer of ${dollars(amount)} from ${client.name} recorded across ${allocations.length} invoice${allocations.length > 1 ? 's' : ''}.`);
          } catch (err) {
            setFail(`Couldn't record: ${err instanceof Error ? err.message : String(err)}`);
          }
        }}
      >
        Record transfer
      </button>{' '}
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

function InvoicePanel({
  e,
  clients,
  canChange,
  onClient,
  onSaved,
  onDone,
}: {
  e: Entry;
  clients: Client[];
  canChange: boolean;
  onClient: (id: string) => void;
  onSaved: () => Promise<void>;
  onDone: (msg: string) => Promise<void>;
}) {
  const [paying, setPaying] = useState(false);
  const inv = e.invoice;
  return (
    <div>
      <h2 id="side-h">{inv.number ?? 'Unsent invoice'}</h2>
      <p>
        <button type="button" className="linkish" onClick={() => onClient(e.client.id)}>
          {e.client.name}
        </button>{' '}
        · {e.client.paymentTermsDays}-day terms
      </p>
      {inv.status === 'draft' ? (
        canChange ? (
          <Draft key={inv.id} clients={clients} draft={inv} onSaved={onSaved} onSent={onDone} />
        ) : (
          <ReadLines e={e} />
        )
      ) : (
        <>
          <dl className="kv">
            <dt>Issued</dt>
            <dd>{inv.issuedOn}</dd>
            <dt>Due</dt>
            <dd>
              {inv.dueDate}
              {e.late > 0 && ` (${e.late} days past due)`}
            </dd>
          </dl>
          <ReadLines e={e} />
          <h3>Payments</h3>
          {e.pays.length ? (
            <ul>
              {e.pays.map((p) => (
                <li key={p.id}>
                  {p.receivedOn} · {dollars(p.amountCents)} {p.reference && `· ${p.reference}`}
                </li>
              ))}
            </ul>
          ) : (
            <p>Nothing received yet.</p>
          )}
          <p className="leftline">
            Left to pay <Owed e={e} />
          </p>
          <p className="fine">Sent invoices are final; issue a new invoice to correct one.</p>
          {canChange && owing(e) && !paying && (
            <button type="button" className="go" onClick={() => setPaying(true)}>
              Record payment
            </button>
          )}
          {canChange && paying && (
            <SinglePayment
              e={e}
              onClient={() => onClient(e.client.id)}
              onCancel={() => setPaying(false)}
              onDone={async (msg) => {
                setPaying(false);
                await onDone(msg);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

function ReadLines({ e }: { e: Entry }) {
  return (
    <table className="lines">
      <thead>
        <tr>
          <th scope="col">Description</th>
          <th scope="col" className="num">
            Qty
          </th>
          <th scope="col" className="num">
            Price
          </th>
        </tr>
      </thead>
      <tbody>
        {e.invoice.lines.map((l, i) => (
          <tr key={i}>
            <td>{l.description}</td>
            <td className="num">{l.quantity}</td>
            <td className="num">{dollars(l.unitPriceCents)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colSpan={2}>
            Total
          </th>
          <td className="num">{dollars(e.total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

function SinglePayment({ e, onClient, onCancel, onDone }: { e: Entry; onClient: () => void; onCancel: () => void; onDone: (msg: string) => Promise<void> }) {
  const ref0 = useRef<HTMLInputElement>(null);
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState('');
  const [fail, setFail] = useState('');
  useEffect(() => ref0.current?.focus(), []);
  const a = cents(amountText);
  const bad = a !== null && (Number.isNaN(a) || a <= 0);
  const over = a !== null && !Number.isNaN(a) && a > e.left;
  const ok = a !== null && !bad && !over && !!date;
  return (
    <div className="single-pay" role="group" aria-labelledby="sp-h">
      <h3 id="sp-h">Payment on {e.invoice.number}</h3>
      <label htmlFor="sp-amt">Amount paid</label>
      <input ref={ref0} id="sp-amt" inputMode="decimal" value={amountText} onChange={(ev) => setAmountText(ev.target.value)} aria-invalid={bad || over || undefined} aria-describedby="sp-amt-err" />
      <div id="sp-amt-err" className="err">
        {bad && 'Enter dollars, e.g. 450 or 450.00.'}
        {over && (
          <>
            Only {dollars(e.left)} is left on {e.invoice.number}. If this transfer covers other invoices too, record it as a transfer from{' '}
            <button type="button" className="linkish" onClick={onClient}>
              {e.client.name}
            </button>
            .
          </>
        )}
      </div>
      <label htmlFor="sp-date">Payment date</label>
      <input id="sp-date" type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
      <label htmlFor="sp-ref">Statement reference</label>
      <input id="sp-ref" value={ref} onChange={(ev) => setRef(ev.target.value)} />
      {fail && <p className="err">{fail}</p>}
      <div className="row">
        <button
          type="button"
          className="go"
          disabled={!ok}
          onClick={async () => {
            try {
              await recordPayment({ invoiceId: e.invoice.id, amountCents: a as number, receivedOn: date, reference: ref });
              await onDone(`${dollars(a as number)} recorded on ${e.invoice.number}.`);
            } catch (err) {
              setFail(`Couldn't record: ${err instanceof Error ? err.message : String(err)}`);
            }
          }}
        >
          Record
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

type LineDraft = { d: string; q: string; p: string };

function Draft({ clients, draft, onSaved, onSent }: { clients: Client[]; draft?: Invoice; onSaved: () => Promise<void>; onSent: (msg: string) => Promise<void> }) {
  const [id, setId] = useState(draft?.id ?? '');
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [rows, setRows] = useState<LineDraft[]>(draft ? draft.lines.map((l) => ({ d: l.description, q: String(l.quantity), p: (l.unitPriceCents / 100).toFixed(2) })) : [{ d: '', q: '1', p: '' }]);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const lines: InvoiceLine[] = rows.map((r) => ({ description: r.d.trim(), quantity: Number(r.q), unitPriceCents: cents(r.p) ?? Number.NaN }));
  const sub = (l: InvoiceLine) => (l.quantity > 0 && Number.isFinite(l.unitPriceCents) ? Math.round(l.quantity * l.unitPriceCents) : 0);
  const total = lines.reduce((s, l) => s + sub(l), 0);
  const valid = !!client && lines.every((l) => l.description && l.quantity > 0 && Number.isFinite(l.unitPriceCents));
  const save = async () => {
    const inv = id ? await updateDraft(id, lines) : await createDraft(clientId, lines);
    setId(inv.id);
    return inv;
  };
  const set = (i: number, k: keyof LineDraft, v: string) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
    setMsg('');
  };
  return (
    <div className="draft">
      <label htmlFor="dr-client">Client</label>
      <select id="dr-client" value={clientId} disabled={!!id} onChange={(e) => setClientId(e.target.value)}>
        <option value="">Choose…</option>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {client && <p className="fine">Payment terms {client.paymentTermsDays} days.</p>}
      {rows.map((r, i) => (
        <fieldset key={i} className="line">
          <legend>Line {i + 1}</legend>
          <label htmlFor={`d${i}`}>Description</label>
          <input id={`d${i}`} value={r.d} onChange={(e) => set(i, 'd', e.target.value)} />
          <div className="pair">
            <span>
              <label htmlFor={`q${i}`}>Quantity</label>
              <input id={`q${i}`} inputMode="decimal" value={r.q} onChange={(e) => set(i, 'q', e.target.value)} />
            </span>
            <span>
              <label htmlFor={`p${i}`}>Price ($)</label>
              <input id={`p${i}`} inputMode="decimal" value={r.p} onChange={(e) => set(i, 'p', e.target.value)} />
            </span>
            <span className="num">{dollars(sub(lines[i]))}</span>
          </div>
        </fieldset>
      ))}
      <button type="button" onClick={() => setRows([...rows, { d: '', q: '1', p: '' }])}>
        Add line
      </button>
      <p className="total">Total {dollars(total)}</p>
      {confirm && client ? (
        <div className="confirm" role="group" aria-label="Before sending">
          <p>
            Send to {client.name}: {dollars(total)}, payment terms {client.paymentTermsDays} days (due {plusDays(today(), client.paymentTermsDays)} if sent today). It can't be changed after it's sent.
          </p>
          <button
            type="button"
            className="go"
            onClick={async () => {
              const sent = await sendInvoice((await save()).id);
              await onSent(`${sent.number} sent to ${client.name}, due ${sent.dueDate}.`);
            }}
          >
            Send it
          </button>{' '}
          <button type="button" onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="row">
          <button type="button" className="go" disabled={!valid} onClick={() => setConfirm(true)}>
            Send
          </button>
          <button
            type="button"
            disabled={!valid}
            onClick={async () => {
              await save();
              setMsg('Saved; not sent.');
              await onSaved();
            }}
          >
            Save changes
          </button>
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
