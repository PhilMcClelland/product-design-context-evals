import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import {
  createDraft,
  getClients,
  getCurrentUser,
  getInvoices,
  getPayments,
  invoiceTotal,
  lineTotal,
  recordPayment,
  recordTransfer,
  sendInvoice,
  today,
  updateDraft,
} from './api/invoices';
import type { Client, Invoice, InvoiceLine, Payment, User } from './api/invoices';
import './App.css';

/* ---------- formatting ---------- */

const cad = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const fmt = (cents: number) => cad.format(cents / 100);
const dateFormat = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const fmtDate = (iso: string | null) => (iso ? dateFormat.format(new Date(`${iso}T00:00:00Z`)) : '—');
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const centsToInput = (c: number) => (c / 100).toFixed(2);

/** Dollars typed by a person ("1,500", "$450.5") to cents. null = empty, NaN = not a sum of money. */
function parseMoney(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '');
  if (t === '') return null;
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
}
const isCents = (c: number | null): c is number => c !== null && !Number.isNaN(c);

/* ---------- domain ---------- */

type Status = 'draft' | 'paid' | 'overdue' | 'part-paid' | 'sent';
const STATUS_LABEL: Record<Status, string> = {
  draft: 'Draft',
  paid: 'Paid',
  overdue: 'Overdue',
  'part-paid': 'Part-paid',
  sent: 'Sent',
};

interface Row {
  inv: Invoice;
  client: Client;
  total: number;
  paid: number;
  owed: number;
  status: Status;
  daysLate: number;
  payments: Payment[];
}

function describe(inv: Invoice, client: Client, allPayments: Payment[], now: string): Row {
  const payments = allPayments.filter((p) => p.invoiceId === inv.id).sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
  const total = invoiceTotal(inv);
  const paid = payments.reduce((s, p) => s + p.amountCents, 0);
  const owed = total - paid;
  const daysLate = inv.dueDate ? Math.max(0, daysBetween(inv.dueDate, now)) : 0;
  let status: Status = 'sent';
  if (inv.status === 'draft') status = 'draft';
  else if (owed <= 0) status = 'paid';
  else if (inv.dueDate && inv.dueDate < now) status = 'overdue';
  else if (paid > 0) status = 'part-paid';
  return { inv, client, total, paid, owed, status, daysLate, payments };
}

/** Oldest first: by due date, then issue date, then number. */
const byOldest = (a: Row, b: Row) =>
  (a.inv.dueDate ?? '').localeCompare(b.inv.dueDate ?? '') ||
  (a.inv.issuedOn ?? '').localeCompare(b.inv.issuedOn ?? '') ||
  (a.inv.number ?? '').localeCompare(b.inv.number ?? '');

interface ClientOwed {
  client: Client;
  owed: number;
  overdue: number;
  notDue: number;
  open: Row[];
  overdueRows: Row[];
  oldestDaysLate: number;
}

function owedByClient(rows: Row[], clients: Client[]): ClientOwed[] {
  return clients.map((client) => {
    const open = rows.filter((r) => r.client.id === client.id && r.inv.status === 'sent' && r.owed > 0).sort(byOldest);
    const overdueRows = open.filter((r) => r.status === 'overdue');
    const owed = open.reduce((s, r) => s + r.owed, 0);
    const overdue = overdueRows.reduce((s, r) => s + r.owed, 0);
    return { client, owed, overdue, notDue: owed - overdue, open, overdueRows, oldestDaysLate: overdueRows[0]?.daysLate ?? 0 };
  });
}

const byName = (a: Client, b: Client) => a.name.localeCompare(b.name);

function StatusBadge({ row }: { row: Row }) {
  return (
    <span className={`badge badge-${row.status}`}>
      {STATUS_LABEL[row.status]}
      {row.status === 'overdue' ? ` · ${plural(row.daysLate, 'day')}` : ''}
    </span>
  );
}

/* ---------- generic pieces ---------- */

function Modal({
  open,
  onClose,
  labelledBy,
  describedBy,
  role,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  describedBy?: string;
  role?: 'alertdialog';
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      role={role}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={className}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {open ? children : null}
    </dialog>
  );
}

function Tabs({
  label,
  tabs,
  current,
  onSelect,
}: {
  label: string;
  tabs: { id: string; label: string }[];
  current: string;
  onSelect: (id: string) => void;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === current);
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = tabs.length - 1;
    if (n < 0) return;
    e.preventDefault();
    onSelect(tabs[n].id);
    refs.current[tabs[n].id]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="tabs" onKeyDown={onKey}>
      {tabs.map((t) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[t.id] = el;
          }}
          type="button"
          role="tab"
          id={`tab-${t.id}`}
          aria-selected={t.id === current}
          aria-controls={t.id === current ? `panel-${t.id}` : undefined}
          tabIndex={t.id === current ? 0 : -1}
          onClick={() => onSelect(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- invoice lines ---------- */

interface LineDraft {
  key: number;
  description: string;
  quantity: string;
  rate: string;
}
let lineKey = 0;
const blankLine = (): LineDraft => ({ key: ++lineKey, description: '', quantity: '1', rate: '' });
const toLineDrafts = (lines: InvoiceLine[]): LineDraft[] =>
  lines.map((l) => ({ key: ++lineKey, description: l.description, quantity: String(l.quantity), rate: centsToInput(l.unitPriceCents) }));

function checkLines(lines: LineDraft[]): { lines: InvoiceLine[]; problems: Record<number, string>; total: number } {
  const problems: Record<number, string> = {};
  const out: InvoiceLine[] = [];
  let total = 0;
  for (const l of lines) {
    const quantity = Number(l.quantity.replace(',', '.'));
    const cents = parseMoney(l.rate);
    const issues: string[] = [];
    if (!l.description.trim()) issues.push('say what the work was');
    if (!(quantity > 0)) issues.push('enter a quantity above zero');
    if (!isCents(cents)) issues.push('enter a rate in dollars, like 95 or 1,200.00');
    if (issues.length) problems[l.key] = `This line needs you to ${issues.join(', ')}.`;
    if (quantity > 0 && isCents(cents)) {
      const line = { description: l.description.trim(), quantity, unitPriceCents: cents };
      total += lineTotal(line);
      out.push(line);
    }
  }
  return { lines: out, problems, total };
}

function LineEditor({ lines, onChange, showProblems }: { lines: LineDraft[]; onChange: (l: LineDraft[]) => void; showProblems: boolean }) {
  const id = useId();
  const { problems, total } = checkLines(lines);
  const set = (key: number, patch: Partial<LineDraft>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  return (
    <fieldset className="lines">
      <legend>Work done</legend>
      {lines.map((l, i) => {
        const q = Number(l.quantity.replace(',', '.'));
        const r = parseMoney(l.rate);
        const amount = q > 0 && isCents(r) ? lineTotal({ description: '', quantity: q, unitPriceCents: r }) : null;
        const problemId = `${id}-p-${l.key}`;
        const bad = showProblems && problems[l.key];
        return (
          <div className="line" key={l.key} role="group" aria-label={`Line ${i + 1}`}>
            <div className="field grow">
              <label htmlFor={`${id}-d-${l.key}`}>Description</label>
              <input
                id={`${id}-d-${l.key}`}
                value={l.description}
                placeholder="e.g. Brand guidelines, phase 2"
                aria-invalid={bad && !l.description.trim() ? true : undefined}
                aria-describedby={bad ? problemId : undefined}
                onChange={(e) => set(l.key, { description: e.target.value })}
              />
            </div>
            <div className="field qty">
              <label htmlFor={`${id}-q-${l.key}`}>Quantity</label>
              <input id={`${id}-q-${l.key}`} inputMode="decimal" value={l.quantity} onChange={(e) => set(l.key, { quantity: e.target.value })} />
            </div>
            <div className="field rate">
              <label htmlFor={`${id}-r-${l.key}`}>Rate ($)</label>
              <input id={`${id}-r-${l.key}`} inputMode="decimal" value={l.rate} placeholder="0.00" onChange={(e) => set(l.key, { rate: e.target.value })} />
            </div>
            <div className="line-amount">
              <span className="small muted">Amount</span>
              <span>{amount === null ? '—' : fmt(amount)}</span>
            </div>
            {lines.length > 1 && (
              <button type="button" className="quiet" aria-label={`Remove line ${i + 1}`} onClick={() => onChange(lines.filter((x) => x.key !== l.key))}>
                Remove
              </button>
            )}
            {bad && (
              <p className="error line-problem" id={problemId}>
                {problems[l.key]}
              </p>
            )}
          </div>
        );
      })}
      <div className="lines-foot">
        <button type="button" onClick={() => onChange([...lines, blankLine()])}>
          Add line
        </button>
        <p className="total">
          Total <strong>{fmt(total)}</strong>
        </p>
      </div>
    </fieldset>
  );
}

function ConfirmSend({ open, client, total, onCancel, onConfirm }: { open: boolean; client: Client | undefined; total: number; onCancel: () => void; onConfirm: () => void }) {
  const id = useId();
  return (
    <Modal open={open} role="alertdialog" labelledBy={`${id}-t`} describedBy={`${id}-d`} onClose={onCancel} className="confirm">
      <h2 id={`${id}-t`}>Send invoice to {client?.name}?</h2>
      <p id={`${id}-d`}>
        {fmt(total)}, on {client?.paymentTermsDays}-day terms. It gets the next invoice number and today's date, and its due date is set from
        those terms. A sent invoice can't be changed.
      </p>
      <div className="actions">
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="primary" onClick={onConfirm}>
          Send invoice
        </button>
      </div>
    </Modal>
  );
}

/* ---------- composer ---------- */

function ClientPicker({ clients, value, onChange }: { clients: Client[]; value: string; onChange: (id: string) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Client</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose a client…</option>
        {[...clients].sort(byName).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function Composer({ clients, draft, onClose, onDone }: { clients: Client[]; draft: Invoice | null; onClose: () => void; onDone: (msg: string) => Promise<void> }) {
  const hid = useId();
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [lines, setLines] = useState<LineDraft[]>(() => (draft ? toLineDrafts(draft.lines) : [blankLine()]));
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const savedId = useRef<string | null>(draft?.id ?? null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  const client = clients.find((c) => c.id === clientId);
  const check = checkLines(lines);

  const ready = (): InvoiceLine[] | null => {
    setShowProblems(true);
    if (!client) {
      setError('Choose the client this invoice is for.');
      return null;
    }
    if (!lines.length) {
      setError('Add at least one line of work.');
      return null;
    }
    if (Object.keys(check.problems).length) {
      setError('Some lines need fixing; see the notes under them.');
      return null;
    }
    setError('');
    return check.lines;
  };

  const persist = async (l: InvoiceLine[], c: Client) => {
    if (savedId.current) return updateDraft(savedId.current, l);
    const made = await createDraft(c.id, l);
    savedId.current = made.id;
    return made;
  };

  const save = async () => {
    const l = ready();
    if (!l || !client) return;
    setBusy(true);
    try {
      await persist(l, client);
      await onDone(`Draft for ${client.name} saved (${fmt(check.total)}). Finish it any time from Drafts.`);
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  const send = async () => {
    setConfirming(false);
    const l = ready();
    if (!l || !client) return;
    setBusy(true);
    try {
      const saved = await persist(l, client);
      const sent = await sendInvoice(saved.id);
      await onDone(`${sent.number} sent to ${client.name}: ${fmt(invoiceTotal(sent))}, due ${fmtDate(sent.dueDate)}.`);
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  return (
    <section className="composer card" aria-labelledby={hid}>
      <h2 id={hid} tabIndex={-1} ref={headingRef}>
        {draft ? `Finish draft for ${client?.name ?? ''}` : 'New invoice'}
      </h2>
      {draft ? (
        <p>
          Client: <strong>{client?.name}</strong> <span className="muted">(a draft keeps the client it was started for)</span>
        </p>
      ) : (
        <ClientPicker clients={clients} value={clientId} onChange={setClientId} />
      )}
      {client && (
        <p className="muted">
          {client.name} pays on {client.paymentTermsDays}-day terms. The due date is set when the invoice is sent.
        </p>
      )}
      <LineEditor lines={lines} onChange={setLines} showProblems={showProblems} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => {
            if (ready()) setConfirming(true);
          }}
        >
          Send invoice
        </button>
        <button type="button" disabled={busy} onClick={save}>
          Save draft
        </button>
        <button type="button" className="quiet" disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
      <ConfirmSend open={confirming} client={client} total={check.total} onCancel={() => setConfirming(false)} onConfirm={send} />
    </section>
  );
}

/* ---------- drafts ---------- */

function DraftPanel({
  row,
  onClose,
  onSaved,
  onSent,
}: {
  row: Row;
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
  onSent: (msg: string) => Promise<void>;
}) {
  const hid = useId();
  const [lines, setLines] = useState<LineDraft[]>(() => toLineDrafts(row.inv.lines));
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  const check = checkLines(lines);

  const ready = (): InvoiceLine[] | null => {
    setShowProblems(true);
    if (!lines.length) {
      setError('Add at least one line of work.');
      return null;
    }
    if (Object.keys(check.problems).length) {
      setError('Some lines need fixing; see the notes under them.');
      return null;
    }
    setError('');
    return check.lines;
  };

  const save = async () => {
    const l = ready();
    if (!l) return;
    setBusy(true);
    try {
      await updateDraft(row.inv.id, l);
      setBusy(false);
      await onSaved(`Draft for ${row.client.name} saved (${fmt(check.total)}).`);
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  const send = async () => {
    setConfirming(false);
    const l = ready();
    if (!l) return;
    setBusy(true);
    try {
      await updateDraft(row.inv.id, l);
      const sent = await sendInvoice(row.inv.id);
      await onSent(`${sent.number} sent to ${row.client.name}: ${fmt(invoiceTotal(sent))}, due ${fmtDate(sent.dueDate)}.`);
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  return (
    <aside
      className="side-panel"
      aria-labelledby={hid}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !confirming) onClose();
      }}
    >
      <div className="side-head">
        <h2 id={hid} tabIndex={-1} ref={headingRef}>
          Draft for {row.client.name}
        </h2>
        <button type="button" className="quiet" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="muted">
        Not sent yet, so it has no number and nothing is owed on it. {row.client.name} pays on {row.client.paymentTermsDays}-day terms; the due date is
        set when it's sent.
      </p>
      <LineEditor lines={lines} onChange={setLines} showProblems={showProblems} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => {
            if (ready()) setConfirming(true);
          }}
        >
          Send invoice
        </button>
        <button type="button" disabled={busy} onClick={save}>
          Save draft
        </button>
      </div>
      <ConfirmSend open={confirming} client={row.client} total={check.total} onCancel={() => setConfirming(false)} onConfirm={send} />
    </aside>
  );
}

function DraftsTab({ rows, onChanged }: { rows: Row[]; onChanged: (msg: string) => Promise<void> }) {
  const id = useId();
  const [openId, setOpenId] = useState<string | null>(null);
  const drafts = rows.filter((r) => r.status === 'draft');
  const current = drafts.find((r) => r.inv.id === openId);
  const close = () => {
    const was = openId;
    setOpenId(null);
    requestAnimationFrame(() => document.getElementById(`${id}-b-${was}`)?.focus());
  };
  return (
    <>
      <h2>Drafts</h2>
      <p className="muted">Drafts haven't been sent: they have no number yet, nobody owes them, and they can't take a payment. Open one from its status to finish it.</p>
      {drafts.length === 0 ? (
        <p>No drafts. Everything written has been sent.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Client</th>
              <th scope="col">Work</th>
              <th scope="col" className="num">
                Total
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {drafts.map((r) => (
              <tr key={r.inv.id} className={r.inv.id === openId ? 'chosen' : undefined}>
                <th scope="row" id={`${id}-c-${r.inv.id}`}>
                  {r.client.name}
                </th>
                <td>{r.inv.lines.map((l) => l.description).join('; ')}</td>
                <td className="num">{fmt(r.total)}</td>
                <td>
                  <button
                    type="button"
                    id={`${id}-b-${r.inv.id}`}
                    className="badge-button"
                    aria-describedby={`${id}-c-${r.inv.id}`}
                    aria-expanded={r.inv.id === openId}
                    onClick={() => setOpenId(r.inv.id === openId ? null : r.inv.id)}
                  >
                    Draft
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {current && (
        <DraftPanel
          key={current.inv.id}
          row={current}
          onClose={close}
          onSaved={onChanged}
          onSent={async (msg) => {
            setOpenId(null);
            await onChanged(msg);
          }}
        />
      )}
    </>
  );
}

/* ---------- lookup ---------- */

function InvoiceDetail({ row }: { row: Row }) {
  return (
    <div className="detail">
      <table className="inner">
        <caption>Work on {row.inv.number}</caption>
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col" className="num">
              Quantity
            </th>
            <th scope="col" className="num">
              Rate
            </th>
            <th scope="col" className="num">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {row.inv.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.description}</td>
              <td className="num">{l.quantity}</td>
              <td className="num">{fmt(l.unitPriceCents)}</td>
              <td className="num">{fmt(lineTotal(l))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4>Payments received</h4>
      {row.payments.length === 0 ? (
        <p>No payments received yet.</p>
      ) : (
        <ul className="payments">
          {row.payments.map((p) => (
            <li key={p.id}>
              {fmtDate(p.receivedOn)}: <strong>{fmt(p.amountCents)}</strong>
              {p.reference ? <span className="muted"> · ref “{p.reference}”</span> : null}
            </li>
          ))}
        </ul>
      )}
      <p>
        Issued {fmtDate(row.inv.issuedOn)}, due {fmtDate(row.inv.dueDate)}. Total {fmt(row.total)}, paid {fmt(row.paid)}, still owed{' '}
        <strong>{fmt(row.owed)}</strong>. Sent invoices are read-only.
      </p>
    </div>
  );
}

function LookupTab({ rows, clients, owed, rowAction }: { rows: Row[]; clients: Client[]; owed: ClientOwed[]; rowAction?: (r: Row) => ReactNode }) {
  const id = useId();
  const [numberQ, setNumberQ] = useState('');
  const [clientQ, setClientQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const q = numberQ.trim().toUpperCase().replace(/\s/g, '');
  const matchNumber = (n: string) => !q || n.includes(q) || (/^\d+$/.test(q) && Number(n.slice(4)) === Number(q));
  const shown = rows
    .filter((r) => r.inv.status === 'sent' && (!clientQ || r.client.id === clientQ) && matchNumber(r.inv.number ?? ''))
    .sort((a, b) => (b.inv.issuedOn ?? '').localeCompare(a.inv.issuedOn ?? '') || (b.inv.number ?? '').localeCompare(a.inv.number ?? ''));
  const summary = owed.find((o) => o.client.id === clientQ);
  return (
    <>
      <h2>Find an invoice</h2>
      <form role="search" className="search" onSubmit={(e) => e.preventDefault()}>
        <div className="field">
          <label htmlFor={`${id}-n`}>Invoice number</label>
          <input id={`${id}-n`} type="search" placeholder="e.g. INV-0025 or 25" value={numberQ} onChange={(e) => setNumberQ(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-c`}>Client</label>
          <select id={`${id}-c`} value={clientQ} onChange={(e) => setClientQ(e.target.value)}>
            <option value="">All clients</option>
            {[...clients].sort(byName).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </form>
      {summary && (
        <div className="summary card" aria-live="polite">
          <h3>{summary.client.name}</h3>
          {summary.owed === 0 ? (
            <p>Owes nothing: every sent invoice is paid.</p>
          ) : (
            <p>
              Still owes <strong className="big">{fmt(summary.owed)}</strong> across {plural(summary.open.length, 'invoice')}:{' '}
              {fmt(summary.overdue)} overdue, {fmt(summary.notDue)} not yet due.
            </p>
          )}
          <p className="small muted">
            {summary.client.email} · {summary.client.paymentTermsDays}-day terms
          </p>
        </div>
      )}
      <p className="muted small" aria-live="polite">
        {plural(shown.length, 'sent invoice')} shown. Drafts have no number until they're sent, so they aren't listed here.
      </p>
      {shown.length > 0 && (
        <table>
          <thead>
            <tr>
              <th scope="col">Invoice</th>
              <th scope="col">Client</th>
              <th scope="col">Issued</th>
              <th scope="col">Due</th>
              <th scope="col" className="num">
                Total
              </th>
              <th scope="col" className="num">
                Paid
              </th>
              <th scope="col" className="num">
                Still owed
              </th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const open = openId === r.inv.id;
              const detailId = `${id}-detail-${r.inv.id}`;
              return [
                <tr key={r.inv.id}>
                  <th scope="row">{r.inv.number}</th>
                  <td>{r.client.name}</td>
                  <td>{fmtDate(r.inv.issuedOn)}</td>
                  <td>{fmtDate(r.inv.dueDate)}</td>
                  <td className="num">{fmt(r.total)}</td>
                  <td className="num">{fmt(r.paid)}</td>
                  <td className="num">
                    <strong>{fmt(r.owed)}</strong>
                  </td>
                  <td>
                    <StatusBadge row={r} />
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" aria-expanded={open} aria-controls={open ? detailId : undefined} onClick={() => setOpenId(open ? null : r.inv.id)}>
                        {open ? 'Hide details' : 'Details'}
                        <span className="sr-only"> for {r.inv.number}</span>
                      </button>
                      {rowAction?.(r)}
                    </div>
                  </td>
                </tr>,
                open ? (
                  <tr key={`${r.inv.id}-d`} id={detailId}>
                    <td colSpan={9}>
                      <InvoiceDetail row={r} />
                    </td>
                  </tr>
                ) : null,
              ];
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

/* ---------- payments ---------- */

function TransferForm({
  client,
  open,
  preselectId,
  onRecorded,
  onCancel,
}: {
  client: Client;
  open: Row[];
  preselectId?: string;
  onRecorded: (msg: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const id = useId();
  const first = open.find((r) => r.inv.id === preselectId);
  const order = first ? [first, ...open.filter((r) => r !== first)] : open;
  const allocate = (cents: number) => {
    let left = cents;
    const out: Record<string, string> = {};
    for (const r of order) {
      const a = Math.min(left, r.owed);
      out[r.inv.id] = a > 0 ? centsToInput(a) : '';
      left -= Math.max(a, 0);
    }
    return out;
  };
  const [receivedOn, setReceivedOn] = useState(today());
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState(first ? centsToInput(first.owed) : '');
  const [alloc, setAlloc] = useState<Record<string, string>>(() => (first ? allocate(first.owed) : {}));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const totalOwed = open.reduce((s, r) => s + r.owed, 0);
  const amountCents = parseMoney(amount);
  const checked = open.map((r) => {
    const c = parseMoney(alloc[r.inv.id] ?? '');
    let err = '';
    if (c !== null && Number.isNaN(c)) err = 'Enter an amount like 450 or 450.00.';
    else if (isCents(c) && c > r.owed) err = `That's more than the ${fmt(r.owed)} left on ${r.inv.number}.`;
    return { r, cents: isCents(c) ? c : 0, err };
  });
  const allocated = checked.reduce((s, x) => s + x.cents, 0);

  const problems: string[] = [];
  if (amountCents === null) problems.push('Enter the amount that arrived.');
  else if (Number.isNaN(amountCents)) problems.push('Enter the amount like 1500 or 1,500.00.');
  else if (amountCents <= 0) problems.push('The amount must be more than zero.');
  else if (amountCents > totalOwed)
    problems.push(
      `${client.name} owes ${fmt(totalOwed)} in all, so ${fmt(amountCents)} is ${fmt(amountCents - totalOwed)} more than they owe. Check the statement: part of the transfer may be for something else.`,
    );
  else if (allocated < amountCents) problems.push(`${fmt(amountCents - allocated)} of the transfer isn't applied to an invoice yet.`);
  else if (allocated > amountCents) problems.push(`The amounts applied add up to ${fmt(allocated)}, more than the ${fmt(amountCents)} received.`);
  for (const x of checked) if (x.err) problems.push(`${x.r.inv.number}: ${x.err}`);
  if (!receivedOn) problems.push('Enter the date the money arrived.');
  else if (receivedOn > today()) problems.push("The date received can't be in the future.");
  const canRecord = problems.length === 0 && !busy;

  const submit = async () => {
    if (!canRecord || !isCents(amountCents)) return;
    const allocations = checked.filter((x) => x.cents > 0).map((x) => ({ invoiceId: x.r.inv.id, amountCents: x.cents }));
    setBusy(true);
    setError('');
    try {
      if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn, reference: reference.trim() });
      else await recordTransfer({ clientId: client.id, receivedOn, reference: reference.trim(), allocations });
      const parts = checked
        .filter((x) => x.cents > 0)
        .map((x) => (x.cents === x.r.owed ? `${x.r.inv.number} paid in full` : `${fmt(x.cents)} on ${x.r.inv.number}, ${fmt(x.r.owed - x.cents)} still owed`));
      setAmount('');
      setAlloc({});
      setReference('');
      setBusy(false);
      await onRecorded(`Recorded ${fmt(amountCents)} from ${client.name}, received ${fmtDate(receivedOn)}: ${parts.join('; ')}.`);
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  return (
    <form
      className="transfer"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="fields-row">
        <div className="field">
          <label htmlFor={`${id}-date`}>Date received</label>
          <input id={`${id}-date`} type="date" max={today()} value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-ref`}>Bank reference (optional)</label>
          <input id={`${id}-ref`} value={reference} placeholder="As on the statement" onChange={(e) => setReference(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-amt`}>Amount received ($)</label>
          <input
            id={`${id}-amt`}
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              const c = parseMoney(e.target.value);
              if (isCents(c)) setAlloc(allocate(c));
              else if (c === null) setAlloc({});
            }}
          />
        </div>
      </div>
      <table className="alloc">
        <caption>
          Apply it to {client.name}'s unpaid invoices. The amount fills {first ? `${first.inv.number} first, then the rest oldest first` : 'the oldest first'}; change
          any amount to split it differently.
        </caption>
        <thead>
          <tr>
            <th scope="col">Invoice</th>
            <th scope="col">Due</th>
            <th scope="col" className="num">
              Still owed
            </th>
            <th scope="col">Apply</th>
            <th scope="col" className="num">
              Left after
            </th>
          </tr>
        </thead>
        <tbody>
          {checked.map(({ r, cents, err }) => (
            <tr key={r.inv.id} className={r.inv.id === preselectId ? 'chosen' : undefined}>
              <th scope="row">
                {r.inv.number}
                {r.inv.id === preselectId ? <span className="small muted"> (this invoice)</span> : null}
              </th>
              <td>
                {fmtDate(r.inv.dueDate)} <StatusBadge row={r} />
              </td>
              <td className="num">{fmt(r.owed)}</td>
              <td>
                <label className="small" htmlFor={`${id}-a-${r.inv.id}`}>
                  Amount for {r.inv.number} ($)
                </label>
                <input
                  id={`${id}-a-${r.inv.id}`}
                  className="money"
                  inputMode="decimal"
                  value={alloc[r.inv.id] ?? ''}
                  aria-invalid={err ? true : undefined}
                  onChange={(e) => setAlloc({ ...alloc, [r.inv.id]: e.target.value })}
                />
              </td>
              <td className="num">{fmt(Math.max(0, r.owed - cents))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Applied <strong>{fmt(allocated)}</strong>
        {isCents(amountCents) ? ` of ${fmt(amountCents)} received` : ''}. {client.name} owes {fmt(totalOwed)} in all.
      </p>
      {problems.length > 0 && amount !== '' && (
        <ul className="problems" id={`${id}-problems`}>
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={!canRecord} aria-describedby={problems.length && amount !== '' ? `${id}-problems` : undefined}>
          Record payment
        </button>
        {onCancel && (
          <button type="button" className="quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function PaymentTab({ clients, owed, onRecorded }: { clients: Client[]; owed: ClientOwed[]; onRecorded: (msg: string) => Promise<void> }) {
  const id = useId();
  const [clientId, setClientId] = useState('');
  const entry = owed.find((o) => o.client.id === clientId);
  return (
    <>
      <h2>Record a payment</h2>
      <p className="muted">Work from the bank statement: choose who paid, then enter the transfer. One transfer can cover several invoices.</p>
      <div className="field">
        <label htmlFor={id}>Client</label>
        <select id={id} value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Choose who paid…</option>
          {[...owed]
            .sort((a, b) => byName(a.client, b.client))
            .map((o) => (
              <option key={o.client.id} value={o.client.id}>
                {o.client.name} {o.owed ? `(owes ${fmt(o.owed)})` : '(owes nothing)'}
              </option>
            ))}
        </select>
      </div>
      {entry &&
        (entry.open.length ? (
          <TransferForm key={entry.client.id} client={entry.client} open={entry.open} onRecorded={onRecorded} />
        ) : (
          <p>{entry.client.name} has no unpaid sent invoices, so there's nothing to record against. Drafts can't take a payment until they're sent.</p>
        ))}
      {clients.length === 0 && <p>No clients yet.</p>}
    </>
  );
}

/* ---------- late view ---------- */

function ChaseTable({ owed, caption }: { owed: ClientOwed[]; caption?: string }) {
  const late = owed.filter((o) => o.overdue > 0).sort((a, b) => b.oldestDaysLate - a.oldestDaysLate || b.overdue - a.overdue);
  if (late.length === 0) return <p>Nobody is past due. Every unpaid invoice is still within its terms.</p>;
  return (
    <table>
      {caption && <caption>{caption}</caption>}
      <thead>
        <tr>
          <th scope="col">Client</th>
          <th scope="col" className="num">
            Overdue
          </th>
          <th scope="col" className="num">
            Oldest, days late
          </th>
          <th scope="col">Overdue invoices</th>
          <th scope="col" className="num">
            Not yet due
          </th>
          <th scope="col" className="num">
            Total owed
          </th>
          <th scope="col">Contact</th>
        </tr>
      </thead>
      <tbody>
        {late.map((o) => (
          <tr key={o.client.id}>
            <th scope="row">{o.client.name}</th>
            <td className="num">
              <strong>{fmt(o.overdue)}</strong>
            </td>
            <td className="num">{o.oldestDaysLate}</td>
            <td>
              <ul className="plain">
                {o.overdueRows.map((r) => (
                  <li key={r.inv.id}>
                    {r.inv.number}: {fmt(r.owed)}, due {fmtDate(r.inv.dueDate)} ({plural(r.daysLate, 'day')} late)
                  </li>
                ))}
              </ul>
            </td>
            <td className="num">{fmt(o.notDue)}</td>
            <td className="num">{fmt(o.owed)}</td>
            <td>
              <a href={`mailto:${o.client.email}`}>{o.client.email}</a>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StudioTotals({ owed }: { owed: ClientOwed[] }) {
  const total = owed.reduce((s, o) => s + o.owed, 0);
  const overdue = owed.reduce((s, o) => s + o.overdue, 0);
  return (
    <p className="totals">
      Studio total still owed: <strong>{fmt(total)}</strong>, of which <strong>{fmt(overdue)}</strong> is past due and {fmt(total - overdue)} is not due yet.
      Drafts aren't counted.
    </p>
  );
}

function LateTab({ owed, now }: { owed: ClientOwed[]; now: string }) {
  return (
    <>
      <h2>Who's late</h2>
      <p className="muted">
        As of {fmtDate(now)}: clients with money past its due date, longest overdue first. Money that isn't due yet is shown apart; it isn't late.
      </p>
      <StudioTotals owed={owed} />
      <ChaseTable owed={owed} />
    </>
  );
}

/* ---------- app ---------- */

interface Data {
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('invoices');
  const [composer, setComposer] = useState<{ draft: Invoice | null } | null>(null);
  const [flash, setFlash] = useState('');
  const now = today();

  useEffect(() => {
    let live = true;
    Promise.all([getCurrentUser(), getClients(), getInvoices(), getPayments()])
      .then(([u, clients, invoices, payments]) => {
        if (!live) return;
        setUser(u);
        setData({ clients, invoices, payments });
      })
      .catch((e) => live && setLoadError(errText(e)));
    return () => {
      live = false;
    };
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const byId = new Map(data.clients.map((c) => [c.id, c]));
    return data.invoices.flatMap((inv) => {
      const client = byId.get(inv.clientId);
      return client ? [describe(inv, client, data.payments, now)] : [];
    });
  }, [data, now]);
  const owed = useMemo(() => (data ? owedByClient(rows, data.clients) : []), [rows, data]);

  const refresh = async () => {
    const [clients, invoices, payments] = await Promise.all([getClients(), getInvoices(), getPayments()]);
    setData({ clients, invoices, payments });
  };
  const finished = async (msg: string) => {
    await refresh();
    setComposer(null);
    setFlash(msg);
  };

  if (loadError) return <p className="error">Couldn't load invoices: {loadError}</p>;
  if (!user || !data) return <p role="status">Loading invoices…</p>;

  const canWrite = user.role !== 'viewer';
  const draftCount = rows.filter((r) => r.status === 'draft').length;
  const tabs = [
    { id: 'invoices', label: 'Invoices' },
    ...(canWrite
      ? [
          { id: 'drafts', label: `Drafts (${draftCount})` },
          { id: 'payment', label: 'Record payment' },
        ]
      : []),
    { id: 'late', label: "Who's late" },
  ];
  const current = tabs.some((t) => t.id === tab) ? tab : 'invoices';

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>Juniper &amp; Rye invoices</h1>
          <p className="muted">
            Signed in as {user.name} ({user.role === 'viewer' ? 'viewer, look-up only' : user.role})
          </p>
        </div>
        {canWrite && !composer && (
          <button
            type="button"
            className="primary"
            onClick={() => {
              setFlash('');
              setComposer({ draft: null });
            }}
          >
            New invoice
          </button>
        )}
      </header>
      {!canWrite && <p className="note">You can look up invoices, payments and what clients owe. Writing invoices and recording payments is for Mara and Theo.</p>}
      <p role="status" className={flash ? 'flash' : 'sr-only'}>
        {flash}
      </p>
      <main>
        {composer ? (
          <Composer clients={data.clients} draft={composer.draft} onClose={() => setComposer(null)} onDone={finished} />
        ) : (
          <>
            <Tabs label="Invoicing" tabs={tabs} current={current} onSelect={setTab} />
            <section role="tabpanel" id={`panel-${current}`} aria-labelledby={`tab-${current}`} className="panel">
              {current === 'invoices' && <LookupTab rows={rows} clients={data.clients} owed={owed} />}
              {current === 'drafts' && canWrite && (
                <DraftsTab rows={rows} onChanged={finished} />
              )}
              {current === 'payment' && canWrite && <PaymentTab clients={data.clients} owed={owed} onRecorded={finished} />}
              {current === 'late' && <LateTab owed={owed} now={now} />}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
