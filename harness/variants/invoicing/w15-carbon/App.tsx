import { Fragment, useEffect, useState } from 'react';
import {
  Button,
  ComboBox,
  DataTable,
  DatePicker,
  DatePickerInput,
  InlineNotification,
  Modal,
  Search,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableExpandedRow,
  TableExpandHeader,
  TableExpandRow,
  TableHead,
  TableHeader,
  TableRow,
  TableToolbar,
  TableToolbarContent,
  Tabs,
  TextInput,
  Theme,
} from '@carbon/react';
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


// ---- UI ----

/** flatpickr hands back local Dates; read their calendar fields, never toISOString. */
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const HEADERS = [
  { key: 'client', header: 'Client' },
  { key: 'number', header: 'Invoice' },
  { key: 'issued', header: 'Issued' },
  { key: 'due', header: 'Due' },
  { key: 'total', header: 'Total' },
  { key: 'left', header: 'Left to pay' },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState('');
  const [transfer, setTransfer] = useState(0);
  const [draft, setDraft] = useState<{ inv: Invoice | null; n: number }>({ inv: null, n: 0 });
  const [notice, setNotice] = useState('');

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
  const refresh = async () => {
    const [i, p] = await Promise.all([getInvoices(), getPayments()]);
    setInvoices(i);
    setPayments(p);
  };

  if (!loaded) return <p className="w15">Loading…</p>;
  const all = describe(invoices, payments, clients, today());
  const writer = user?.role !== 'viewer';
  const t = q.trim().toLowerCase();
  const list = all.filter((e) => !t || e.client.name.toLowerCase().includes(t) || (e.invoice.number ?? '').toLowerCase().includes(t)).sort(newestFirst);
  const solo = t && new Set(list.map((e) => e.client.id)).size === 1 ? list[0].client : null;
  const soloPos = solo ? position(all, solo.id) : null;
  const owedAll = all.filter(owing);
  const done = async (m: string) => {
    setNotice(m);
    await refresh();
  };

  return (
    <Theme theme="white" as="main" className="w15">
      <header className="w15-head">
        <h1 className="cds--type-heading-04">Juniper &amp; Rye invoices</h1>
        <span className="cds--type-body-compact-01 dim">
          {user?.name} · {user?.role}
        </span>
      </header>
      {notice && (
        <InlineNotification kind="success" title="Done" subtitle={notice} lowContrast onClose={() => setNotice('')} />
      )}
      <Tabs selectedIndex={tab} onChange={({ selectedIndex }) => setTab(selectedIndex)}>
        <TabList aria-label="Invoices">
          <Tab>Ledger</Tab>
          <Tab>Chase</Tab>
          {writer ? <Tab>New invoice</Tab> : <></>}
        </TabList>
        <TabPanels>
          <TabPanel>
            <Search size="lg" labelText="Search" placeholder="Client name or invoice number" value={q} onChange={(e) => setQ(e.target.value)} closeButtonLabelText="Clear search" />
            {solo && soloPos && (
              <p className="solo">
                <strong>{solo.name}</strong> owes {dollars(soloPos.owed)}
                {soloPos.overdue > 0 && `, ${dollars(soloPos.overdue)} of it overdue`}.
              </p>
            )}
            {writer && transfer > 0 && (
              <div className="transfer-box">
                <h2 className="cds--type-heading-02">Record a transfer</h2>
                <PaymentEntry
                  key={transfer}
                  all={all}
                  clients={clients}
                  onCancel={() => setTransfer(0)}
                  onDone={async (m) => {
                    setTransfer(0);
                    await done(m);
                  }}
                />
              </div>
            )}
            <Ledger
              list={list}
              all={all}
              clients={clients}
              writer={writer}
              onTransfer={() => {
                setNotice('');
                setTransfer(transfer + 1);
              }}
              onContinue={(inv) => {
                setDraft({ inv, n: draft.n + 1 });
                setTab(2);
              }}
              onDone={done}
            />
            {list.length === 0 && <p>No invoices match.</p>}
          </TabPanel>
          <TabPanel>
            <h2 className="cds--type-heading-03">Chase list</h2>
            <p className="studio">
              Owed to the studio <strong>{dollars(owedAll.reduce((s, e) => s + e.left, 0))}</strong> · overdue{' '}
              <strong>{dollars(owedAll.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}</strong>
            </p>
            <Table aria-label="Clients with overdue invoices, oldest overdue first" size="md">
              <TableHead>
                <TableRow>
                  <TableHeader>Client / invoice</TableHeader>
                  <TableHeader>Days past due</TableHeader>
                  <TableHeader className="num">
                    <AmountLeftHeader>Overdue</AmountLeftHeader>
                  </TableHeader>
                  <TableHeader className="num">Owed in total</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {chaseGroups(all).map((g) => (
                  <Fragment key={g.client.id}>
                    <TableRow className="grp">
                      <TableCell>
                        <strong>{g.client.name}</strong> <span className="dim">{g.client.email}</span>
                      </TableCell>
                      <TableCell>{g.oldestLate} days (oldest)</TableCell>
                      <TableCell className="num">
                        <AmountLeft cents={g.overdue} />
                      </TableCell>
                      <TableCell className="num">{dollars(g.owed)}</TableCell>
                    </TableRow>
                    {g.late.map((e) => (
                      <TableRow key={e.invoice.id}>
                        <TableCell className="indent">
                          {e.invoice.number} · due {e.invoice.dueDate}
                        </TableCell>
                        <TableCell>{e.late} days</TableCell>
                        <TableCell className="num">
                          <AmountLeft cents={e.left} state={e.status} />
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    ))}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </TabPanel>
          {writer ? (
            <TabPanel>
              <Composer
                key={draft.n}
                clients={clients}
                draft={draft.inv}
                onSaved={refresh}
                onSent={async (m) => {
                  setDraft({ inv: null, n: draft.n + 1 });
                  await done(m);
                }}
              />
            </TabPanel>
          ) : (
            <></>
          )}
        </TabPanels>
      </Tabs>
    </Theme>
  );
}

function Ledger({
  list,
  all,
  clients,
  writer,
  onTransfer,
  onContinue,
  onDone,
}: {
  list: Entry[];
  all: Entry[];
  clients: Client[];
  writer: boolean;
  onTransfer: () => void;
  onContinue: (inv: Invoice) => void;
  onDone: (m: string) => Promise<void>;
}) {
  const byId = new Map(all.map((e) => [e.invoice.id, e]));
  const rows = list.map((e) => ({
    id: e.invoice.id,
    client: e.client.name,
    number: e.invoice.number ?? 'Not numbered',
    issued: e.invoice.issuedOn ?? '—',
    due: e.invoice.dueDate ?? '—',
    total: dollars(e.total),
    left: dollars(e.left),
  }));
  return (
    <DataTable rows={rows} headers={HEADERS}>
      {({ rows: rs, headers, getTableProps, getHeaderProps, getRowProps, getExpandHeaderProps, getTableContainerProps }) => (
        <TableContainer title="Ledger" description="Every invoice, newest first" {...getTableContainerProps()}>
          {writer && (
            <TableToolbar aria-label="Ledger actions">
              <TableToolbarContent>
                <Button kind="primary" onClick={onTransfer}>
                  Record a transfer
                </Button>
              </TableToolbarContent>
            </TableToolbar>
          )}
          <Table {...getTableProps()} size="md">
            <TableHead>
              <TableRow>
                <TableExpandHeader {...getExpandHeaderProps()} />
                {headers.map((h) => {
                  const { key, ...hp } = getHeaderProps({ header: h });
                  return (
                    <TableHeader key={key} {...hp} className={h.key === 'total' || h.key === 'left' ? 'num' : undefined}>
                      {h.key === 'left' ? <AmountLeftHeader /> : h.header}
                    </TableHeader>
                  );
                })}
              </TableRow>
            </TableHead>
            <TableBody>
              {rs.map((r) => {
                const e = byId.get(r.id)!;
                const { key, ...rp } = getRowProps({ row: r });
                return (
                  <Fragment key={key}>
                    <TableExpandRow {...rp}>
                      {r.cells.map((c) =>
                        c.info.header === 'left' ? (
                          <TableCell key={c.id} className="num">
                            <AmountLeft cents={e.status === 'draft' ? e.total : e.left} state={e.status} />
                          </TableCell>
                        ) : (
                          <TableCell key={c.id} className={c.info.header === 'total' ? 'num' : c.info.header === 'client' ? 'strong' : undefined}>
                            {c.value}
                          </TableCell>
                        ),
                      )}
                    </TableExpandRow>
                    {r.isExpanded && (
                      <TableExpandedRow colSpan={headers.length + 1}>
                        <Detail e={e} all={all} clients={clients} writer={writer} onContinue={onContinue} onDone={onDone} />
                      </TableExpandedRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </DataTable>
  );
}

function Detail({ e, all, clients, writer, onContinue, onDone }: { e: Entry; all: Entry[]; clients: Client[]; writer: boolean; onContinue: (inv: Invoice) => void; onDone: (m: string) => Promise<void> }) {
  const [paying, setPaying] = useState(false);
  return (
    <div className="detail">
      <div className="detail-cols">
        <div>
          <h3 className="cds--type-heading-01">Lines</h3>
          <ul>
            {e.invoice.lines.map((l, i) => (
              <li key={i}>
                {l.description}: {l.quantity} × {dollars(l.unitPriceCents)} = {dollars(Math.round(l.quantity * l.unitPriceCents))}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="cds--type-heading-01">Payments</h3>
          <ul>{e.pays.length ? e.pays.map((p) => <li key={p.id}>{`${p.receivedOn}: ${dollars(p.amountCents)}${p.reference ? ` (${p.reference})` : ''}`}</li>) : <li>None yet</li>}</ul>
          <p>
            Left to pay <AmountLeft cents={e.status === 'draft' ? e.total : e.left} state={e.status} />
          </p>
        </div>
      </div>
      <p className="dim">
        {e.client.email} · {e.client.paymentTermsDays}-day terms{e.invoice.status === 'sent' ? ' · a sent invoice is never edited; corrections go on a new one' : ''}
      </p>
      {writer && e.invoice.status === 'draft' && (
        <Button kind="tertiary" size="sm" onClick={() => onContinue(e.invoice)}>
          Continue writing
        </Button>
      )}
      {writer && owing(e) && !paying && (
        <Button kind="primary" size="sm" onClick={() => setPaying(true)}>
          Record payment
        </Button>
      )}
      {writer && paying && (
        <PaymentEntry
          all={all}
          clients={clients}
          clientId={e.client.id}
          invoiceId={e.invoice.id}
          onCancel={() => setPaying(false)}
          onDone={async (m) => {
            setPaying(false);
            await onDone(m);
          }}
        />
      )}
    </div>
  );
}

function PaymentEntry({ all, clients, clientId: c0 = '', invoiceId, onCancel, onDone }: { all: Entry[]; clients: Client[]; clientId?: string; invoiceId?: string; onCancel: () => void; onDone: (m: string) => Promise<void> }) {
  const tag = invoiceId ?? 'transfer';
  const [clientId, setClientId] = useState(c0);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState('');
  const [hand, setHand] = useState<Record<string, string> | null>(null);
  const [confirming, setConfirming] = useState(false);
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
  const amountErr = a !== null && (Number.isNaN(a) || a <= 0) ? 'Enter dollars, e.g. 950.00' : client && val > pos.owed ? `More than ${client.name} owes in total (${dollars(pos.owed)}). Check it before recording.` : '';
  const amountWarn = !amountErr && target && val > target.left ? `More than the ${dollars(target.left)} left on ${target.invoice.number}; the rest goes to the next oldest invoices.` : '';
  const ok = !!client && val > 0 && !amountErr && split.every((x) => !x.err) && sum === val && !!date;

  return (
    <div className="entry">
      {!c0 && (
        <ComboBox
          id={`${tag}-client`}
          titleText="Client"
          placeholder="Choose the client who paid"
          items={owingClients}
          itemToString={(c) => c?.name ?? ''}
          selectedItem={client ?? null}
          onChange={({ selectedItem }) => {
            setClientId(selectedItem?.id ?? '');
            setHand(null);
          }}
        />
      )}
      <div className="entry-row">
        <TextInput
          id={`${tag}-amount`}
          labelText="Amount received"
          value={amount}
          inputMode="decimal"
          onChange={(ev) => {
            setAmount(ev.target.value);
            setHand(null);
          }}
          invalid={!!amountErr}
          invalidText={amountErr}
          warn={!!amountWarn}
          warnText={amountWarn}
        />
        <DatePicker datePickerType="single" dateFormat="Y-m-d" value={date} maxDate={today()} onChange={(dates) => dates[0] && setDate(isoOf(dates[0]))}>
          <DatePickerInput id={`${tag}-date`} labelText="Date received" placeholder="yyyy-mm-dd" />
        </DatePicker>
        <TextInput id={`${tag}-ref`} labelText="Statement reference" value={ref} onChange={(ev) => setRef(ev.target.value)} />
      </div>
      {client && (
        <Table aria-label={`${client.name}'s unpaid invoices, oldest due first`} size="sm" className="alloc">
          <TableHead>
            <TableRow>
              <TableHeader>Invoice (oldest due first)</TableHeader>
              <TableHeader>Due</TableHeader>
              <TableHeader className="num">
                <AmountLeftHeader>Left now</AmountLeftHeader>
              </TableHeader>
              <TableHeader>Apply</TableHeader>
              <TableHeader className="num">Left after</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {split.map((x) => (
              <TableRow key={x.e.invoice.id}>
                <TableCell>{x.e.invoice.number}</TableCell>
                <TableCell>{x.e.invoice.dueDate}</TableCell>
                <TableCell className="num">
                  <AmountLeft cents={x.e.left} state={x.e.status} />
                </TableCell>
                <TableCell>
                  <TextInput
                    id={`${tag}-apply-${x.e.invoice.id}`}
                    labelText={`Apply to ${x.e.invoice.number}`}
                    hideLabel
                    size="sm"
                    value={x.text}
                    onChange={(ev) => setHand({ ...Object.fromEntries(split.map((y) => [y.e.invoice.id, y.text])), [x.e.invoice.id]: ev.target.value })}
                    invalid={!!x.err}
                    invalidText={x.err}
                  />
                </TableCell>
                <TableCell className="num">{dollars(Math.max(0, x.e.left - x.v))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {hand && val > 0 && sum !== val && <InlineNotification kind="error" title="Split doesn't add up" subtitle={`${dollars(sum)} allocated of ${dollars(val)} received.`} hideCloseButton lowContrast />}
      {fail && <InlineNotification kind="error" title="Not recorded" subtitle={fail} hideCloseButton lowContrast />}
      <div className="btns">
        <Button kind="secondary" size="md" onClick={onCancel}>
          Cancel
        </Button>
        <Button kind="primary" size="md" disabled={!ok} onClick={() => setConfirming(true)}>
          Record payment
        </Button>
      </div>
      {client && (
        <Modal
          open={confirming}
          modalHeading={`Record ${dollars(val)} from ${client.name}?`}
          primaryButtonText="Record"
          secondaryButtonText="Back"
          onRequestClose={() => setConfirming(false)}
          onRequestSubmit={async () => {
            const allocations = split.filter((x) => x.v > 0).map((x) => ({ invoiceId: x.e.invoice.id, amountCents: x.v }));
            try {
              if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: date, reference: ref });
              else await recordTransfer({ clientId: client.id, receivedOn: date, reference: ref, allocations });
              setConfirming(false);
              await onDone(`Recorded ${dollars(val)} from ${client.name} (received ${date}).`);
            } catch (err) {
              setConfirming(false);
              setFail(err instanceof Error ? err.message : String(err));
            }
          }}
        >
          <p>Received {date}. It will be applied like this:</p>
          <ul className="confirm-list">
            {split
              .filter((x) => x.v > 0)
              .map((x) => (
                <li key={x.e.invoice.id}>
                  {x.e.invoice.number}: {dollars(x.v)}, leaving {dollars(x.e.left - x.v)}
                </li>
              ))}
          </ul>
        </Modal>
      )}
    </div>
  );
}

function Composer({ clients, draft, onSaved, onSent }: { clients: Client[]; draft: Invoice | null; onSaved: () => Promise<void>; onSent: (m: string) => Promise<void> }) {
  const [id, setId] = useState(draft?.id ?? '');
  const [clientId, setClientId] = useState(draft?.clientId ?? '');
  const [rows, setRows] = useState(draft ? draft.lines.map((l) => ({ d: l.description, q: String(l.quantity), p: (l.unitPriceCents / 100).toFixed(2) })) : [{ d: '', q: '1', p: '' }]);
  const [confirm, setConfirm] = useState(false);
  const [saved, setSaved] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const lines: InvoiceLine[] = rows.map((r) => ({ description: r.d.trim(), quantity: Number(r.q), unitPriceCents: cents(r.p) ?? Number.NaN }));
  const lt = (l: InvoiceLine) => (l.quantity > 0 && Number.isFinite(l.unitPriceCents) ? Math.round(l.quantity * l.unitPriceCents) : 0);
  const total = lines.reduce((s, l) => s + lt(l), 0);
  const ok = !!client && lines.every((l) => l.description && l.quantity > 0 && Number.isFinite(l.unitPriceCents));
  const keep = async () => {
    const inv = id ? await updateDraft(id, lines) : await createDraft(clientId, lines);
    setId(inv.id);
    return inv;
  };
  const set = (i: number, k: 'd' | 'q' | 'p', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <section className="composer" aria-labelledby="cmp-h">
      <h2 id="cmp-h" className="cds--type-heading-03">
        {draft ? 'Continue invoice' : 'New invoice'}
      </h2>
      <ComboBox
        id="cmp-client"
        titleText="Client"
        placeholder="Choose a client"
        items={clients}
        itemToString={(c) => c?.name ?? ''}
        selectedItem={client ?? null}
        onChange={({ selectedItem }) => setClientId(selectedItem?.id ?? '')}
        disabled={!!id}
        helperText={client ? `${client.paymentTermsDays}-day terms · ${client.email}` : undefined}
      />
      <div className="lines">
        {rows.map((r, i) => (
          <div key={i} className="line">
            <TextInput id={`l${i}-d`} labelText={`Line ${i + 1} description`} value={r.d} onChange={(e) => set(i, 'd', e.target.value)} />
            <TextInput id={`l${i}-q`} labelText={`Line ${i + 1} quantity`} value={r.q} onChange={(e) => set(i, 'q', e.target.value)} />
            <TextInput id={`l${i}-p`} labelText={`Line ${i + 1} price`} value={r.p} onChange={(e) => set(i, 'p', e.target.value)} />
            <span className="num line-total">{dollars(lt(lines[i]))}</span>
          </div>
        ))}
      </div>
      <Button kind="ghost" size="sm" onClick={() => setRows([...rows, { d: '', q: '1', p: '' }])}>
        Add line
      </Button>
      <p className="cds--type-heading-02">Total {dollars(total)}</p>
      <div className="btns">
        <Button
          kind="secondary"
          disabled={!ok}
          onClick={async () => {
            await keep();
            setSaved('Saved; not sent.');
            await onSaved();
          }}
        >
          Save
        </Button>
        <Button kind="primary" disabled={!ok} onClick={() => setConfirm(true)}>
          Send…
        </Button>
      </div>
      {saved && <p role="status">{saved}</p>}
      {client && (
        <Modal
          open={confirm}
          modalHeading={`Send to ${client.name}?`}
          primaryButtonText="Send invoice"
          secondaryButtonText="Keep editing"
          onRequestClose={() => setConfirm(false)}
          onRequestSubmit={async () => {
            const s = await sendInvoice((await keep()).id);
            setConfirm(false);
            await onSent(`${s.number} sent to ${client.name} for ${dollars(total)}, due ${s.dueDate}.`);
          }}
        >
          <p>
            Total {dollars(total)}. Payment terms {client.paymentTermsDays} days, so it's due {plusDays(today(), client.paymentTermsDays)}. A sent invoice can't be changed.
          </p>
        </Modal>
      )}
    </section>
  );
}
