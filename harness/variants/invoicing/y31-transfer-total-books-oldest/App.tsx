import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import {
  amountPaid,
  balance,
  createDraft,
  getClients,
  getCurrentUser,
  getInvoices,
  getPayments,
  invoiceTotal,
  lineTotal,
  recordPayment,
  sendInvoice,
  today,
  updateDraft,
} from './api/invoices';
import type { Client, Invoice, InvoiceLine, Payment, User } from './api/invoices';
import './App.css';

/* ---------- formatting and parsing ---------- */

const currency = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const money = (cents: number) => currency.format(cents / 100);

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-CA', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

/** Dollars typed by a person ("1,200" or "$85.50") to whole cents; null if it isn't a valid amount. */
function parseMoney(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/* ---------- derived invoice state ---------- */

type State = 'draft' | 'paid' | 'overdue' | 'part-paid' | 'sent';

interface Row {
  inv: Invoice;
  client: Client | undefined;
  total: number;
  paid: number;
  left: number;
  state: State;
  /** Days past the due date, for overdue invoices; 0 otherwise. */
  daysLate: number;
}

const STATE_LABEL: Record<State, string> = {
  draft: 'Draft',
  paid: 'Paid',
  overdue: 'Overdue',
  'part-paid': 'Part-paid',
  sent: 'Sent',
};

function buildRow(inv: Invoice, clients: Client[], payments: Payment[], now: string): Row {
  const total = invoiceTotal(inv);
  const paid = amountPaid(inv, payments);
  const left = balance(inv, payments);
  let state: State;
  let daysLate = 0;
  if (inv.status === 'draft') state = 'draft';
  else if (left <= 0) state = 'paid';
  else if (inv.dueDate && inv.dueDate < now) {
    state = 'overdue';
    daysLate = daysBetween(inv.dueDate, now);
  } else if (paid > 0) state = 'part-paid';
  else state = 'sent';
  return { inv, client: clients.find((c) => c.id === inv.clientId), total, paid, left, state, daysLate };
}

/** Sent invoices with money still owed, oldest first (by due date, then issue date). */
function openOldestFirst(rows: Row[]): Row[] {
  return rows
    .filter((r) => r.inv.status === 'sent' && r.left > 0)
    .sort((a, b) => (a.inv.dueDate ?? '').localeCompare(b.inv.dueDate ?? '') || (a.inv.issuedOn ?? '').localeCompare(b.inv.issuedOn ?? ''));
}

function owedSummary(rows: Row[]) {
  const open = rows.filter((r) => r.inv.status === 'sent' && r.left > 0);
  const overdue = open.filter((r) => r.state === 'overdue').reduce((s, r) => s + r.left, 0);
  const owed = open.reduce((s, r) => s + r.left, 0);
  return { owed, overdue, notYetDue: owed - overdue };
}

function StatusBadge({ row }: { row: Row }) {
  return (
    <span className={`badge badge-${row.state}`}>
      {STATE_LABEL[row.state]}
      {row.state === 'overdue' ? `, ${row.daysLate} ${row.daysLate === 1 ? 'day' : 'days'}` : ''}
    </span>
  );
}

/* ---------- app ---------- */

type Tab = 'invoices' | 'chase' | 'pay';
type ComposerState = null | { mode: 'new' } | { mode: 'edit'; invoice: Invoice };

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<Tab>('invoices');
  const [query, setQuery] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [composer, setComposer] = useState<ComposerState>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [payClientId, setPayClientId] = useState('');
  const [payRequest, setPayRequest] = useState(0);
  const now = today();

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()])
      .then(([u, c, i, p]) => {
        if (!live) return;
        setUser(u);
        setClients([...c].sort((a, b) => a.name.localeCompare(b.name)));
        setInvoices(i);
        setPayments(p);
      })
      .catch((e: unknown) => live && setLoadError(errorText(e)));
    return () => {
      live = false;
    };
  }, []);

  async function reload() {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  }

  const rows = useMemo(() => invoices.map((inv) => buildRow(inv, clients, payments, now)), [invoices, clients, payments, now]);

  if (loadError) return <main className="app"><p role="alert">Couldn't load invoices: {loadError}</p></main>;
  if (!user) return <main className="app"><p role="status">Loading invoices…</p></main>;

  const canWrite = user.role !== 'viewer';
  const detail = rows.find((r) => r.inv.id === detailId) ?? null;

  async function afterWrite(message: string) {
    await reload();
    setNotice(message);
  }

  function startPayment(clientId: string) {
    setDetailId(null);
    setPayClientId(clientId);
    setPayRequest((n) => n + 1);
    setTab('pay');
  }

  const tabs = canWrite ? TABS : TABS.filter((t) => t.id !== 'pay');

  function openDraft(inv: Invoice) {
    setDetailId(null);
    setTab('invoices');
    setComposer({ mode: 'edit', invoice: inv });
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">Juniper &amp; Rye invoices</h1>
        <p className="who">
          Signed in as <strong>{user.name}</strong> ({user.role}){!canWrite && ' · view only'}
        </p>
      </header>

      <main>
        <p role="status" className="notice">{notice}</p>
        <Tabs tabs={tabs} tab={tab} onChange={setTab} />

        {tab === 'invoices' && (
          <section role="tabpanel" id="panel-invoices" aria-labelledby="tab-invoices" tabIndex={0}>
            <InvoicesPanel
              rows={rows}
              clients={clients}
              canWrite={canWrite}
              query={query}
              setQuery={setQuery}
              clientFilter={clientFilter}
              setClientFilter={setClientFilter}
              composer={composer}
              setComposer={setComposer}
              onOpen={setDetailId}
              onOpenDraft={openDraft}
              onRecordPayment={startPayment}
              afterWrite={afterWrite}
            />
          </section>
        )}
        {tab === 'chase' && (
          <section role="tabpanel" id="panel-chase" aria-labelledby="tab-chase" tabIndex={0}>
            <ChasePanel rows={rows} clients={clients} onOpen={setDetailId} />
          </section>
        )}
        {tab === 'pay' && canWrite && (
          <section role="tabpanel" id="panel-pay" aria-labelledby="tab-pay" tabIndex={0}>
            <TransferForm key={payRequest} rows={rows} clients={clients} initialClientId={payClientId} afterWrite={afterWrite} />
          </section>
        )}
      </main>

      {detail && (
        <InvoiceDialog
          row={detail}
          canWrite={canWrite}
          onClose={() => setDetailId(null)}
          onOpenDraft={openDraft}
          onRecordPayment={startPayment}
        />
      )}
    </div>
  );
}

/* ---------- tabs ---------- */

const TABS: { id: Tab; label: string }[] = [
  { id: 'invoices', label: 'Invoices' },
  { id: 'chase', label: 'Who to chase' },
  { id: 'pay', label: 'Record payment' },
];

function Tabs({ tabs, tab, onChange }: { tabs: { id: Tab; label: string }[]; tab: Tab; onChange: (t: Tab) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(e: KeyboardEvent, i: number) {
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next].id);
    refs.current[next]?.focus();
  }
  return (
    <div role="tablist" aria-label="Views" className="tabs">
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          role="tab"
          id={`tab-${t.id}`}
          aria-controls={`panel-${t.id}`}
          aria-selected={tab === t.id}
          tabIndex={tab === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- invoices list, lookup and per-client owed ---------- */

interface InvoicesPanelProps {
  rows: Row[];
  clients: Client[];
  canWrite: boolean;
  query: string;
  setQuery: (q: string) => void;
  clientFilter: string;
  setClientFilter: (c: string) => void;
  composer: ComposerState;
  setComposer: (c: ComposerState) => void;
  onOpen: (id: string) => void;
  onOpenDraft: (inv: Invoice) => void;
  onRecordPayment: (clientId: string) => void;
  afterWrite: (message: string) => Promise<void>;
}

function InvoicesPanel(p: InvoicesPanelProps) {
  const q = p.query.trim().toLowerCase();
  const shown = p.rows
    .filter((r) => !p.clientFilter || r.inv.clientId === p.clientFilter)
    .filter((r) => !q || (r.inv.number ?? '').toLowerCase().includes(q) || (r.client?.name ?? '').toLowerCase().includes(q))
    .sort((a, b) => {
      if (a.state === 'draft' && b.state !== 'draft') return -1;
      if (b.state === 'draft' && a.state !== 'draft') return 1;
      return (b.inv.issuedOn ?? '').localeCompare(a.inv.issuedOn ?? '') || (b.inv.number ?? '').localeCompare(a.inv.number ?? '');
    });
  const filterClient = p.clients.find((c) => c.id === p.clientFilter);

  return (
    <>
      <div className="toolbar">
        <div className="field">
          <label htmlFor="search">Find by invoice number or client</label>
          <input id="search" type="search" value={p.query} placeholder="e.g. INV-0012 or Wren" onChange={(e) => p.setQuery(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="client-filter">Client</label>
          <select id="client-filter" value={p.clientFilter} onChange={(e) => p.setClientFilter(e.target.value)}>
            <option value="">All clients</option>
            {p.clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        {p.canWrite && !p.composer && (
          <button type="button" className="primary" onClick={() => p.setComposer({ mode: 'new' })}>New invoice</button>
        )}
      </div>

      {p.canWrite && p.composer && (
        <Composer
          key={p.composer.mode === 'edit' ? p.composer.invoice.id : 'new'}
          clients={p.clients}
          editing={p.composer.mode === 'edit' ? p.composer.invoice : null}
          initialClientId={p.clientFilter}
          onCancel={() => p.setComposer(null)}
          onDone={async (msg) => {
            p.setComposer(null);
            await p.afterWrite(msg);
          }}
          onReload={() => p.afterWrite('')}
        />
      )}

      {filterClient && <ClientSummary key={filterClient.id} client={filterClient} rows={p.rows.filter((r) => r.inv.clientId === filterClient.id)} canWrite={p.canWrite} onRecordPayment={p.onRecordPayment} />}

      <table className="ledger">
        <caption>
          {shown.length} {shown.length === 1 ? 'invoice' : 'invoices'}
          {filterClient ? ` for ${filterClient.name}` : ''}
          {q ? ` matching “${p.query.trim()}”` : ''}
        </caption>
        <thead>
          <tr>
            <th scope="col">Invoice</th>
            <th scope="col">Client</th>
            <th scope="col">Issued</th>
            <th scope="col">Due</th>
            <th scope="col" className="num">Total</th>
            <th scope="col" className="num">Still owed</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.inv.id}>
              <th scope="row">
                {r.inv.status === 'draft' ? (
                  p.canWrite ? (
                    <button type="button" className="link" onClick={() => p.onOpenDraft(r.inv)}>Continue draft</button>
                  ) : (
                    <button type="button" className="link" onClick={() => p.onOpen(r.inv.id)}>View draft</button>
                  )
                ) : (
                  <button type="button" className="link" onClick={() => p.onOpen(r.inv.id)}>{r.inv.number}</button>
                )}
              </th>
              <td>{r.client?.name ?? 'Unknown client'}</td>
              <td>{fmtDate(r.inv.issuedOn)}</td>
              <td>{fmtDate(r.inv.dueDate)}</td>
              <td className="num">{money(r.total)}</td>
              <td className="num">{r.state === 'draft' ? '—' : money(r.left)}</td>
              <td><StatusBadge row={r} /></td>
            </tr>
          ))}
          {shown.length === 0 && (
            <tr>
              <td colSpan={7}>No invoices match. Check the number (for example INV-0012) or the client's name.</td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function ClientSummary({ client, rows, canWrite, onRecordPayment }: { client: Client; rows: Row[]; canWrite: boolean; onRecordPayment: (clientId: string) => void }) {
  const { owed, overdue, notYetDue } = owedSummary(rows);
  const drafts = rows.filter((r) => r.state === 'draft').length;
  return (
    <section className="client-summary" aria-labelledby="client-summary-h">
      <h2 id="client-summary-h">{client.name}: {money(owed)} still owed</h2>
      <p>
        {money(overdue)} overdue · {money(notYetDue)} not yet due · pays on {client.paymentTermsDays}-day terms · {client.email}
        {drafts > 0 && ` · ${drafts} unsent ${drafts === 1 ? 'draft' : 'drafts'} (not owed until sent)`}
      </p>
      {canWrite && owed > 0 && (
        <button type="button" onClick={() => onRecordPayment(client.id)}>Record a payment from {client.name}</button>
      )}
    </section>
  );
}

/* ---------- who to chase ---------- */

function ChasePanel({ rows, clients, onOpen }: { rows: Row[]; clients: Client[]; onOpen: (id: string) => void }) {
  const studio = owedSummary(rows);
  const perClient = clients
    .map((c) => {
      const mine = rows.filter((r) => r.inv.clientId === c.id);
      const late = mine.filter((r) => r.state === 'overdue').sort((a, b) => b.daysLate - a.daysLate);
      const nextDue = openOldestFirst(mine).find((r) => r.state !== 'overdue')?.inv.dueDate ?? null;
      return { client: c, late, nextDue, ...owedSummary(mine) };
    })
    .filter((x) => x.owed > 0);
  const toChase = perClient.filter((x) => x.overdue > 0).sort((a, b) => b.late[0].daysLate - a.late[0].daysLate);
  const notYet = perClient.filter((x) => x.overdue === 0).sort((a, b) => (a.nextDue ?? '').localeCompare(b.nextDue ?? ''));

  return (
    <>
      <section className="client-summary" aria-labelledby="studio-total-h">
        <h2 id="studio-total-h">Owed to the studio: {money(studio.owed)}</h2>
        <p>{money(studio.overdue)} overdue · {money(studio.notYetDue)} not yet due. Unsent drafts aren't counted.</p>
      </section>

      <h2>Late: chase these clients ({toChase.length})</h2>
      <p className="hint">Most overdue first. Only the overdue amount is late; the rest isn't due yet.</p>
      {toChase.length === 0 && <p>No one is late.</p>}
      {toChase.map((x) => (
        <article key={x.client.id} className="chase-card" aria-labelledby={`chase-${x.client.id}`}>
          <h3 id={`chase-${x.client.id}`}>{x.client.name}</h3>
          <p className="chase-figures">
            <strong>{money(x.overdue)} overdue</strong> of {money(x.owed)} owed
            {x.notYetDue > 0 && ` (${money(x.notYetDue)} not yet due)`} · <a href={`mailto:${x.client.email}`}>{x.client.email}</a>
          </p>
          <table className="ledger compact">
            <caption className="visually-hidden">Overdue invoices for {x.client.name}</caption>
            <thead>
              <tr>
                <th scope="col">Invoice</th>
                <th scope="col">Was due</th>
                <th scope="col" className="num">Days late</th>
                <th scope="col" className="num">Still owed</th>
              </tr>
            </thead>
            <tbody>
              {x.late.map((r) => (
                <tr key={r.inv.id}>
                  <th scope="row"><button type="button" className="link" onClick={() => onOpen(r.inv.id)}>{r.inv.number}</button></th>
                  <td>{fmtDate(r.inv.dueDate)}</td>
                  <td className="num">{r.daysLate}</td>
                  <td className="num">{money(r.left)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      ))}

      <h2>Owed, not yet due ({notYet.length})</h2>
      <table className="ledger compact">
        <caption className="visually-hidden">Clients who owe money that isn't due yet</caption>
        <thead>
          <tr>
            <th scope="col">Client</th>
            <th scope="col">Next due</th>
            <th scope="col" className="num">Owed</th>
          </tr>
        </thead>
        <tbody>
          {notYet.map((x) => (
            <tr key={x.client.id}>
              <th scope="row">{x.client.name}</th>
              <td>{fmtDate(x.nextDue)}</td>
              <td className="num">{money(x.owed)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/* ---------- one invoice ---------- */

interface InvoiceDialogProps {
  row: Row;
  canWrite: boolean;
  onClose: () => void;
  onOpenDraft: (inv: Invoice) => void;
  onRecordPayment: (clientId: string) => void;
}

function InvoiceDialog({ row, canWrite, onClose, onOpenDraft, onRecordPayment }: InvoiceDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  useEffect(() => {
    let live = true;
    getPayments().then((all) => live && setPayments(all.filter((p) => p.invoiceId === row.inv.id)));
    return () => {
      live = false;
    };
  }, [row.inv.id, row.paid]);

  const title = row.inv.number ? `${row.inv.number} · ${row.client?.name ?? ''}` : `Draft for ${row.client?.name ?? 'unknown client'}`;

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onClose={onClose}>
      <div className="dialog-head">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <p>
        <StatusBadge row={row} />{' '}
        {row.inv.status === 'draft'
          ? 'Not sent yet: it has no number and nothing is owed on it.'
          : `Issued ${fmtDate(row.inv.issuedOn)} · due ${fmtDate(row.inv.dueDate)}`}
      </p>
      <table className="ledger compact">
        <caption className="visually-hidden">Lines</caption>
        <thead>
          <tr>
            <th scope="col">Work</th>
            <th scope="col" className="num">Qty</th>
            <th scope="col" className="num">Rate</th>
            <th scope="col" className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {row.inv.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.description}</td>
              <td className="num">{l.quantity}</td>
              <td className="num">{money(l.unitPriceCents)}</td>
              <td className="num">{money(lineTotal(l))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>Total</th>
            <td className="num">{money(row.total)}</td>
          </tr>
        </tfoot>
      </table>

      {row.inv.status === 'draft' ? (
        canWrite && <button type="button" className="primary" onClick={() => onOpenDraft(row.inv)}>Continue draft</button>
      ) : (
        <>
          <h3>Payments received</h3>
          {payments.length === 0 ? (
            <p>No payments yet.</p>
          ) : (
            <ul className="payments">
              {payments.map((p) => (
                <li key={p.id}>
                  {fmtDate(p.receivedOn)}: {money(p.amountCents)}
                  {p.reference ? ` · ref “${p.reference}”` : ''}
                </li>
              ))}
            </ul>
          )}
          <p className="owed-line">
            <strong>{row.left > 0 ? `${money(row.left)} still owed` : 'Paid in full'}</strong> ({money(row.paid)} paid of {money(row.total)})
          </p>
          <p className="hint">Sent invoices can't be changed.</p>
          {canWrite && row.left > 0 && (
            <button type="button" className="primary" onClick={() => onRecordPayment(row.inv.clientId)}>Record a payment from {row.client?.name}</button>
          )}
        </>
      )}
    </dialog>
  );
}

/* ---------- recording money ---------- */

interface TransferFormProps {
  rows: Row[];
  clients: Client[];
  initialClientId: string;
  afterWrite: (message: string) => Promise<void>;
}

/** Spread an amount over invoices, oldest first. */
function fillOldestFirst(open: Row[], cents: number): Record<string, string> {
  const out: Record<string, string> = {};
  let rest = cents;
  for (const r of open) {
    const a = Math.max(0, Math.min(rest, r.left));
    out[r.inv.id] = a > 0 ? (a / 100).toFixed(2) : '';
    rest -= a;
  }
  return out;
}

function TransferForm({ rows, clients, initialClientId, afterWrite }: TransferFormProps) {
  const owing = clients.filter((c) => rows.some((r) => r.inv.clientId === c.id && r.inv.status === 'sent' && r.left > 0));
  const [clientId, setClientId] = useState(owing.some((c) => c.id === initialClientId) ? initialClientId : '');
  const [totalText, setTotalText] = useState('');
  const [date, setDate] = useState(today());
  const [reference, setReference] = useState('');
  const [applied, setApplied] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const client = clients.find((c) => c.id === clientId);
  const open = openOldestFirst(rows.filter((r) => r.inv.clientId === clientId));
  const clientOpen = open.reduce((s, r) => s + r.left, 0);
  const total = parseMoney(totalText);
  const totalOk = total !== null && total > 0;

  const lines = open.map((r) => {
    const text = applied[r.inv.id] ?? '';
    const cents = text.trim() === '' ? 0 : parseMoney(text);
    let problem = '';
    if (cents === null) problem = 'Enter dollars, like 600';
    else if (cents > r.left) problem = `More than the ${money(r.left)} left`;
    return { row: r, text, cents: cents ?? 0, problem };
  });
  const appliedSum = lines.reduce((s, l) => s + l.cents, 0);
  const rowsOk = lines.every((l) => !l.problem) && appliedSum > 0;
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const overOwed = totalOk && total > clientOpen;
  const agree = totalOk && rowsOk && appliedSum === total;
  const canSubmit = !!client && agree && dateOk && !busy;

  function changeClient(id: string) {
    setClientId(id);
    setError('');
    const t = parseMoney(totalText);
    setApplied(t ? fillOldestFirst(openOldestFirst(rows.filter((r) => r.inv.clientId === id)), t) : {});
  }

  function changeTotal(text: string) {
    setTotalText(text);
    const t = parseMoney(text);
    setApplied(t ? fillOldestFirst(open, t) : {});
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit || !client || total === null) return;
    setBusy(true);
    setError('');
    try {
      const oldest = rows
        .filter((r) => r.inv.clientId === client.id && r.inv.status === 'sent')
        .sort((a, b) => (a.inv.issuedOn ?? '').localeCompare(b.inv.issuedOn ?? '') || (a.inv.number ?? '').localeCompare(b.inv.number ?? ''))[0];
      await recordPayment({ invoiceId: oldest.inv.id, amountCents: total, receivedOn: date, reference: reference.trim() });
      await afterWrite(`Recorded one ${money(total)} transfer from ${client.name}, received ${fmtDate(date)}.`);
      setTotalText('');
      setReference('');
      setApplied({});
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  let agreement = '';
  if (client && totalOk) {
    if (overOwed) agreement = `${money(total)} is ${money(total - clientOpen)} more than ${client.name} owes in total (${money(clientOpen)}). Check the amount against the bank statement; a payment can't be more than what's owed.`;
    else if (appliedSum < total) agreement = `${money(total - appliedSum)} of the transfer still to apply.`;
    else if (appliedSum > total) agreement = `The rows add up to ${money(appliedSum - total)} more than the transfer.`;
    else if (rowsOk) agreement = `The rows match the transfer total.`;
  }

  return (
    <form className="pay-form transfer" onSubmit={submit} aria-labelledby="transfer-h">
      <h2 id="transfer-h">Record a payment</h2>
      <p className="hint">One bank transfer at a time, as it appears on the statement. It's applied to the client's oldest invoices first; change the amounts in the rows if the client said otherwise.</p>
      <div className="row-fields">
        <div className="field">
          <label htmlFor="transfer-client">Client</label>
          <select id="transfer-client" value={clientId} onChange={(e) => changeClient(e.target.value)}>
            <option value="">Choose a client…</option>
            {owing.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="transfer-total">Transfer total ($)</label>
          <input id="transfer-total" inputMode="decimal" value={totalText} onChange={(e) => changeTotal(e.target.value)} aria-invalid={totalText.trim() !== '' && !totalOk} />
        </div>
        <div className="field">
          <label htmlFor="transfer-date">Date received</label>
          <input id="transfer-date" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required />
        </div>
      </div>
      {totalText.trim() !== '' && !totalOk && <p className="warn">Enter the transfer total in dollars, like 1500 or 1500.00.</p>}

      {!client ? (
        <p className="hint">Only clients who owe money are listed.</p>
      ) : (
        <table className="ledger compact">
          <caption>{client.name}'s open invoices, oldest first ({money(clientOpen)} owed)</caption>
          <thead>
            <tr>
              <th scope="col">Invoice</th>
              <th scope="col">Due</th>
              <th scope="col">Status</th>
              <th scope="col" className="num">Still owed</th>
              <th scope="col">Applied from this transfer</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.row.inv.id}>
                <th scope="row">{l.row.inv.number}</th>
                <td>{fmtDate(l.row.inv.dueDate)}</td>
                <td><StatusBadge row={l.row} /></td>
                <td className="num">{money(l.row.left)}</td>
                <td>
                  <div className="field applied">
                    <label htmlFor={`applied-${l.row.inv.id}`}>Applied</label>
                    <input
                      id={`applied-${l.row.inv.id}`}
                      inputMode="decimal"
                      value={l.text}
                      aria-invalid={!!l.problem}
                      aria-describedby={l.problem ? `applied-${l.row.inv.id}-err` : undefined}
                      onChange={(e) => setApplied((a) => ({ ...a, [l.row.inv.id]: e.target.value }))}
                    />
                    {l.problem && <span id={`applied-${l.row.inv.id}-err`} className="field-error">{l.problem}</span>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={4}>Applied in total</th>
              <td className="num">{money(appliedSum)}</td>
            </tr>
          </tfoot>
        </table>
      )}

      <div className="field">
        <label htmlFor="transfer-ref">Bank reference</label>
        <input id="transfer-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
      </div>
      <p aria-live="polite" className={agree ? 'ok' : 'warn'}>{agreement}</p>
      {error && <p role="alert" className="error">Not recorded: {error}</p>}
      <div className="actions">
        <button type="submit" className="primary" disabled={!canSubmit}>{busy ? 'Recording…' : 'Record transfer'}</button>
        {client && totalOk && !overOwed && (
          <button type="button" onClick={() => setApplied(fillOldestFirst(open, total))}>Apply oldest first again</button>
        )}
      </div>
    </form>
  );
}

/* ---------- writing an invoice ---------- */

interface LineDraft {
  description: string;
  quantity: string;
  rate: string;
}

const blankLine = (): LineDraft => ({ description: '', quantity: '1', rate: '' });

function toLineDraft(l: InvoiceLine): LineDraft {
  return { description: l.description, quantity: String(l.quantity), rate: (l.unitPriceCents / 100).toFixed(2) };
}

interface ComposerProps {
  clients: Client[];
  editing: Invoice | null;
  initialClientId: string;
  onCancel: () => void;
  onDone: (message: string) => Promise<void>;
  onReload: () => Promise<void>;
}

function Composer({ clients, editing, initialClientId, onCancel, onDone, onReload }: ComposerProps) {
  const [draftId, setDraftId] = useState<string | null>(editing?.id ?? null);
  const [clientId, setClientId] = useState(editing?.clientId ?? initialClientId);
  const [lines, setLines] = useState<LineDraft[]>(editing ? editing.lines.map(toLineDraft) : [blankLine()]);
  const [confirming, setConfirming] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const client = clients.find((c) => c.id === clientId);
  const parsed = lines.map((l) => {
    const quantity = Number(l.quantity);
    const price = parseMoney(l.rate);
    return {
      description: l.description.trim(),
      quantity,
      unitPriceCents: price ?? 0,
      problems: {
        description: l.description.trim() ? '' : 'Describe the work',
        quantity: Number.isFinite(quantity) && quantity > 0 ? '' : 'More than 0',
        rate: price === null ? 'Rate in dollars, like 95' : '',
      },
    };
  });
  const total = parsed.reduce((s, l) => s + lineTotal(l), 0);
  const clientProblem = client ? '' : 'Choose a client';
  const valid = !clientProblem && parsed.every((l) => !l.problems.description && !l.problems.quantity && !l.problems.rate);
  const apiLines: InvoiceLine[] = parsed.map((l) => ({ description: l.description, quantity: l.quantity, unitPriceCents: l.unitPriceCents }));

  function setLine(i: number, patch: Partial<LineDraft>) {
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  }

  async function save(): Promise<string> {
    if (draftId) {
      await updateDraft(draftId, apiLines);
      return draftId;
    }
    const inv = await createDraft(clientId, apiLines);
    setDraftId(inv.id);
    return inv.id;
  }

  async function saveDraft() {
    setShowErrors(true);
    if (!valid) return;
    setBusy(true);
    setError('');
    try {
      await save();
      await onDone(`Draft saved for ${client?.name}. Find it at the top of the list under “Continue draft” to finish it later.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    setError('');
    try {
      const id = await save();
      const sent = await sendInvoice(id);
      await onDone(`Sent ${sent.number} to ${client?.name} for ${money(total)}. It's due ${fmtDate(sent.dueDate)}.`);
    } catch (e) {
      setError(errorText(e));
      setConfirming(false);
      await onReload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="composer" aria-labelledby="composer-h">
      <h2 id="composer-h">{draftId ? `Draft for ${client?.name ?? ''}` : 'New invoice'}</h2>
      {confirming ? (
        <div className="confirm">
          <p>
            Send this invoice to <strong>{client?.name}</strong> ({client?.email}) for <strong>{money(total)}</strong>?
          </p>
          <p>
            It gets the next invoice number and {client?.paymentTermsDays}-day payment terms from today. Once sent it can't be changed.
          </p>
          <div className="actions">
            <button type="button" className="primary" onClick={send} disabled={busy}>{busy ? 'Sending…' : 'Send invoice'}</button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy}>Keep editing</button>
          </div>
        </div>
      ) : (
        <>
          <div className="field">
            {draftId ? (
              <p><span className="label-like">Client</span> {client?.name}</p>
            ) : (
              <>
                <label htmlFor="composer-client">Client</label>
                <select id="composer-client" value={clientId} onChange={(e) => setClientId(e.target.value)} aria-invalid={showErrors && !!clientProblem}>
                  <option value="">Choose a client…</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                {showErrors && clientProblem && <span className="field-error">{clientProblem}</span>}
              </>
            )}
            {client && <span className="hint">Pays on {client.paymentTermsDays}-day terms. The due date is set when you send it.</span>}
          </div>

          <fieldset className="lines">
            <legend>Work</legend>
            {lines.map((l, i) => (
              <div className="line" key={i}>
                <div className="field grow">
                  <label htmlFor={`line-${i}-desc`}>Description</label>
                  <input id={`line-${i}-desc`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
                  {showErrors && parsed[i].problems.description && <span className="field-error">{parsed[i].problems.description}</span>}
                </div>
                <div className="field narrow">
                  <label htmlFor={`line-${i}-qty`}>Quantity</label>
                  <input id={`line-${i}-qty`} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                  {showErrors && parsed[i].problems.quantity && <span className="field-error">{parsed[i].problems.quantity}</span>}
                </div>
                <div className="field narrow">
                  <label htmlFor={`line-${i}-rate`}>Rate ($)</label>
                  <input id={`line-${i}-rate`} inputMode="decimal" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} />
                  {showErrors && parsed[i].problems.rate && <span className="field-error">{parsed[i].problems.rate}</span>}
                </div>
                <p className="line-total" aria-label={`Line ${i + 1} amount`}>{money(lineTotal(parsed[i]))}</p>
                {lines.length > 1 && (
                  <button type="button" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))} aria-label={`Remove line ${i + 1}`}>Remove</button>
                )}
              </div>
            ))}
            <button type="button" onClick={() => setLines((ls) => [...ls, blankLine()])}>Add line</button>
          </fieldset>
          <p className="composer-total">Total {money(total)}</p>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => {
                setShowErrors(true);
                if (valid) setConfirming(true);
              }}
            >
              Review and send…
            </button>
            <button type="button" onClick={saveDraft} disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button>
            <button type="button" onClick={onCancel} disabled={busy}>Cancel</button>
          </div>
        </>
      )}
    </section>
  );
}
