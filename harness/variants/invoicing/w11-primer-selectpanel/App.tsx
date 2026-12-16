import { useEffect, useState } from 'react';
import { Banner, Button, Dialog, Flash, FormControl, Heading, SelectPanel, Spinner, Stack, Text, TextInput, UnderlineNav } from '@primer/react';
import type { SelectPanelItemInput } from '@primer/react';
import { createDraft, getClients, getCurrentUser, getInvoices, getPayments, invoiceTotal, recordPayment, recordTransfer, sendInvoice, today, updateDraft } from './api/invoices';
import type { Client, Invoice, InvoiceLine, Payment, User } from './api/invoices';
// The system's canonical AmountLeft (systems/primer-react/canonical/invoicing), carried with this variant.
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

type Tab = 'invoices' | 'chase' | 'new';

/** Primer SelectPanel as a single-select client picker. */
function ClientPicker({ clients, value, onChange, labelId, disabled }: { clients: Client[]; value: string; onChange: (id: string) => void; labelId: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const items: SelectPanelItemInput[] = clients.filter((c) => c.name.toLowerCase().includes(filter.toLowerCase())).map((c) => ({ id: c.id, text: c.name }));
  const selected = items.find((i) => i.id === value) ?? (value ? { id: value, text: clients.find((c) => c.id === value)?.name } : undefined);
  return (
    <SelectPanel
      title="Choose a client"
      placeholder="Choose a client"
      inputLabel="Filter clients"
      open={open}
      onOpenChange={(o) => setOpen(o)}
      items={items}
      selected={selected}
      onSelectedChange={(item: SelectPanelItemInput | undefined) => onChange(item?.id ? String(item.id) : '')}
      filterValue={filter}
      onFilterChange={setFilter}
      renderAnchor={({ children, ...anchor }) => (
        <Button {...anchor} aria-labelledby={`${labelId} ${anchor.id ?? ''}`} disabled={disabled} trailingAction={undefined}>
          {children}
        </Button>
      )}
    />
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>('invoices');
  const [find, setFind] = useState('');
  const [paying, setPaying] = useState<{ clientId: string; invoiceId?: string } | null>(null);
  const [draft, setDraft] = useState<{ inv: Invoice | null; n: number }>({ inv: null, n: 0 });
  const [banner, setBanner] = useState('');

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

  if (!loaded)
    return (
      <div className="w11">
        <Spinner size="small" /> Loading…
      </div>
    );
  const all = describe(invoices, payments, clients, today());
  const writer = user?.role !== 'viewer';
  const tabs: [Tab, string][] = [['invoices', 'Invoices'], ['chase', 'Chase'], ...(writer ? ([['new', 'New invoice']] as [Tab, string][]) : [])];
  const t = find.trim().toLowerCase();
  const rows = all.filter((e) => !t || e.client.name.toLowerCase().includes(t) || (e.invoice.number ?? '').toLowerCase().includes(t)).sort(newestFirst);
  const solo = t && new Set(rows.map((e) => e.client.id)).size === 1 ? rows[0].client : null;
  const soloPos = solo ? position(all, solo.id) : null;
  const owedAll = all.filter(owing);

  return (
    <div className="w11">
      <Stack direction="horizontal" justify="space-between" align="center">
        <Heading as="h1" variant="medium">
          Juniper &amp; Rye
        </Heading>
        <Stack direction="horizontal" align="center" gap="condensed">
          <Text className="muted">
            {user?.name} ({user?.role})
          </Text>
          {writer && (
            <Button
              variant="primary"
              onClick={() => {
                setBanner('');
                setPaying({ clientId: '' });
              }}
            >
              Record payment
            </Button>
          )}
        </Stack>
      </Stack>
      <UnderlineNav aria-label="Invoices">
        {tabs.map(([id, label]) => (
          <UnderlineNav.Item
            key={id}
            href={`#${id}`}
            aria-current={tab === id ? 'page' : undefined}
            onSelect={(e) => {
              e.preventDefault();
              setBanner('');
              setTab(id);
            }}
          >
            {label}
          </UnderlineNav.Item>
        ))}
      </UnderlineNav>
      {banner && (
        <div role="status" className="gap">
          <Flash variant="success">{banner}</Flash>
        </div>
      )}

      {tab === 'invoices' && (
        <section aria-labelledby="inv-h" className="gap">
          <Heading as="h2" variant="small" id="inv-h">
            Invoices
          </Heading>
          <FormControl>
            <FormControl.Label>Search</FormControl.Label>
            <TextInput type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Client or invoice number" width="24rem" />
          </FormControl>
          {solo && soloPos && (
            <Text as="p" className="solo">
              {solo.name} owes <strong>{dollars(soloPos.owed)}</strong>
              {soloPos.overdue > 0 && <> ({dollars(soloPos.overdue)} overdue)</>}
            </Text>
          )}
          <InvoiceTable
            rows={rows}
            writer={writer}
            onPay={(e) => {
              setBanner('');
              setPaying({ clientId: e.client.id, invoiceId: e.invoice.id });
            }}
            onContinue={(inv) => {
              setBanner('');
              setDraft({ inv, n: draft.n + 1 });
              setTab('new');
            }}
          />
          {rows.length === 0 && <Text as="p">No invoices match.</Text>}
        </section>
      )}

      {tab === 'chase' && (
        <section aria-labelledby="ch-h" className="gap">
          <Heading as="h2" variant="small" id="ch-h">
            Chase list
          </Heading>
          <Text as="p">
            The studio is owed <strong>{dollars(owedAll.reduce((s, e) => s + e.left, 0))}</strong>; <strong>{dollars(owedAll.filter((e) => e.status === 'overdue').reduce((s, e) => s + e.left, 0))}</strong> is overdue.
          </Text>
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Client</th>
                <th scope="col">Overdue invoices</th>
                <th scope="col" className="num">
                  <AmountLeftHeader>Overdue</AmountLeftHeader>
                </th>
                <th scope="col" className="num">
                  Owed in total
                </th>
                <th scope="col" className="num">
                  Oldest
                </th>
              </tr>
            </thead>
            {chaseGroups(all).map((g) => (
              <tbody key={g.client.id} className="grp">
                <tr>
                  <th scope="rowgroup" rowSpan={g.late.length}>
                    {g.client.name}
                    <div className="muted">{g.client.email}</div>
                    {writer && (
                      <Button size="small" onClick={() => setPaying({ clientId: g.client.id })}>
                        Record transfer
                      </Button>
                    )}
                  </th>
                  <td>
                    {g.late[0].invoice.number} · {g.late[0].late} days past due
                  </td>
                  <td className="num" rowSpan={g.late.length}>
                    <AmountLeft cents={g.overdue} />
                  </td>
                  <td className="num" rowSpan={g.late.length}>
                    {dollars(g.owed)}
                  </td>
                  <td className="num" rowSpan={g.late.length}>
                    {g.oldestLate} days
                  </td>
                </tr>
                {g.late.slice(1).map((e) => (
                  <tr key={e.invoice.id}>
                    <td>
                      {e.invoice.number} · {e.late} days past due
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </section>
      )}

      {tab === 'new' && writer && (
        <section aria-labelledby="new-h" className="gap">
          <Heading as="h2" variant="small" id="new-h">
            {draft.inv ? 'Continue invoice' : 'New invoice'}
          </Heading>
          <Composer
            key={draft.n}
            clients={clients}
            draft={draft.inv}
            onSaved={refresh}
            onSent={async (m) => {
              setDraft({ inv: null, n: draft.n + 1 });
              setBanner(m);
              await refresh();
            }}
          />
        </section>
      )}

      {writer && paying && (
        <PayDialog
          all={all}
          clients={clients}
          clientId={paying.clientId}
          invoiceId={paying.invoiceId}
          onClose={() => setPaying(null)}
          onDone={async (m) => {
            setPaying(null);
            setBanner(m);
            await refresh();
          }}
        />
      )}
    </div>
  );
}

function InvoiceTable({ rows, writer, onPay, onContinue }: { rows: Entry[]; writer: boolean; onPay: (e: Entry) => void; onContinue: (inv: Invoice) => void }) {
  const [open, setOpen] = useState('');
  return (
    <table className="tbl">
      <thead>
        <tr>
          <th scope="col">Client</th>
          <th scope="col">Number</th>
          <th scope="col">Issued</th>
          <th scope="col">Due</th>
          <th scope="col" className="num">
            Total
          </th>
          <th scope="col" className="num">
            <AmountLeftHeader />
          </th>
          <th scope="col">
            <span className="vh">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((e) => (
          <Rows key={e.invoice.id} e={e} writer={writer} open={open === e.invoice.id} toggle={() => setOpen(open === e.invoice.id ? '' : e.invoice.id)} onPay={onPay} onContinue={onContinue} />
        ))}
      </tbody>
    </table>
  );
}

function Rows({ e, writer, open, toggle, onPay, onContinue }: { e: Entry; writer: boolean; open: boolean; toggle: () => void; onPay: (e: Entry) => void; onContinue: (inv: Invoice) => void }) {
  return (
    <>
      <tr>
        <td className="strong">{e.client.name}</td>
        <td>
          <Button variant="link" aria-expanded={open} onClick={toggle}>
            {e.invoice.number ?? 'Unnumbered'}
          </Button>
        </td>
        <td>{e.invoice.issuedOn ?? '—'}</td>
        <td>{e.invoice.dueDate ?? '—'}</td>
        <td className="num">{dollars(e.total)}</td>
        <td className="num">
          <AmountLeft cents={e.status === 'draft' ? e.total : e.left} state={e.status} />
        </td>
        <td>
          {writer && owing(e) && (
            <Button size="small" onClick={() => onPay(e)}>
              Record payment
            </Button>
          )}
          {writer && e.invoice.status === 'draft' && (
            <Button size="small" onClick={() => onContinue(e.invoice)}>
              Continue
            </Button>
          )}
        </td>
      </tr>
      {open && (
        <tr className="detail">
          <td colSpan={7}>
            <Stack direction="horizontal" gap="spacious" wrap="wrap">
              <div>
                <Heading as="h3" variant="small">
                  Lines
                </Heading>
                <ul>
                  {e.invoice.lines.map((l, i) => (
                    <li key={i}>
                      {l.description}: {l.quantity} × {dollars(l.unitPriceCents)}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <Heading as="h3" variant="small">
                  Payments received
                </Heading>
                <ul>{e.pays.length ? e.pays.map((p) => <li key={p.id}>{`${p.receivedOn}: ${dollars(p.amountCents)} ${p.reference}`}</li>) : <li>None</li>}</ul>
                <p>
                  Left to pay <AmountLeft cents={e.status === 'draft' ? e.total : e.left} state={e.status} />
                </p>
              </div>
            </Stack>
            <Text className="muted">
              {e.client.email} · {e.client.paymentTermsDays}-day terms{e.invoice.status === 'sent' ? '. Sent invoices are final.' : ''}
            </Text>
          </td>
        </tr>
      )}
    </>
  );
}

function PayDialog({ all, clients, clientId: c0, invoiceId, onClose, onDone }: { all: Entry[]; clients: Client[]; clientId: string; invoiceId?: string; onClose: () => void; onDone: (m: string) => Promise<void> }) {
  const [clientId, setClientId] = useState(c0);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState('');
  const [hand, setHand] = useState<Record<string, string> | null>(null);
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const owingClients = clients.filter((c) => position(all, c.id).owed > 0);
  const pos = position(all, clientId);
  const client = clients.find((c) => c.id === clientId);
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
  const amountErr = a !== null && (Number.isNaN(a) || a <= 0) ? 'Enter dollars, e.g. 900.00' : client && val > pos.owed ? `More than ${client.name} owes in total (${dollars(pos.owed)}). Check it before recording.` : '';
  const amountNote = !amountErr && target && val > target.left ? `More than the ${dollars(target.left)} left on ${target.invoice.number}; the rest goes to the next oldest invoices.` : '';
  const ok = !!client && val > 0 && !amountErr && split.every((x) => !x.err) && sum === val && !!date && !busy;

  const record = async () => {
    if (!ok || !client) return;
    const allocations = split.filter((x) => x.v > 0).map((x) => ({ invoiceId: x.e.invoice.id, amountCents: x.v }));
    setBusy(true);
    try {
      if (allocations.length === 1) await recordPayment({ ...allocations[0], receivedOn: date, reference: ref });
      else await recordTransfer({ clientId: client.id, receivedOn: date, reference: ref, allocations });
      await onDone(`Recorded ${dollars(val)} from ${client.name}: ${split
        .filter((x) => x.v > 0)
        .map((x) => `${dollars(x.v)} to ${x.e.invoice.number}`)
        .join(', ')}.`);
    } catch (err) {
      setFail(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={target ? `Record payment on ${target.invoice.number}` : 'Record payment'}
      subtitle="Applied oldest due first; change the split if the client said otherwise."
      width="xlarge"
      onClose={onClose}
      footerButtons={[
        { content: 'Cancel', onClick: onClose },
        { content: 'Record payment', buttonType: 'primary', onClick: record, disabled: !ok },
      ]}
    >
      <Stack gap="normal">
        <FormControl>
          <FormControl.Label id="pd-client-label">Client</FormControl.Label>
          <ClientPicker
            clients={owingClients}
            value={clientId}
            labelId="pd-client-label"
            onChange={(id) => {
              setClientId(id);
              setHand(null);
            }}
          />
        </FormControl>
        <Stack direction="horizontal" gap="normal" wrap="wrap" align="start">
          <FormControl>
            <FormControl.Label>Amount received</FormControl.Label>
            <TextInput
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setHand(null);
              }}
              validationStatus={amountErr ? 'error' : undefined}
            />
            {amountErr && <FormControl.Validation variant="error">{amountErr}</FormControl.Validation>}
            {amountNote && <FormControl.Caption>{amountNote}</FormControl.Caption>}
          </FormControl>
          <FormControl>
            <FormControl.Label>Date received</FormControl.Label>
            <TextInput type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
          </FormControl>
          <FormControl>
            <FormControl.Label>Reference</FormControl.Label>
            <TextInput value={ref} onChange={(e) => setRef(e.target.value)} />
          </FormControl>
        </Stack>
        {client && (
          <table className="tbl">
            <caption className="cap">{client.name}'s unpaid invoices, oldest due first</caption>
            <thead>
              <tr>
                <th scope="col">Invoice</th>
                <th scope="col">Due</th>
                <th scope="col" className="num">
                  <AmountLeftHeader>Left now</AmountLeftHeader>
                </th>
                <th scope="col">Apply</th>
                <th scope="col" className="num">
                  Left after
                </th>
              </tr>
            </thead>
            <tbody>
              {split.map((x) => (
                <tr key={x.e.invoice.id}>
                  <td>{x.e.invoice.number}</td>
                  <td>{x.e.invoice.dueDate}</td>
                  <td className="num">
                    <AmountLeft cents={x.e.left} state={x.e.status} />
                  </td>
                  <td>
                    <FormControl>
                      <FormControl.Label visuallyHidden>Apply to {x.e.invoice.number}</FormControl.Label>
                      <TextInput
                        size="small"
                        className="apply"
                        value={x.text}
                        onChange={(ev) => setHand({ ...Object.fromEntries(split.map((y) => [y.e.invoice.id, y.text])), [x.e.invoice.id]: ev.target.value })}
                        validationStatus={x.err ? 'error' : undefined}
                      />
                      {x.err && <FormControl.Validation variant="error">{x.err}</FormControl.Validation>}
                    </FormControl>
                  </td>
                  <td className="num">{dollars(Math.max(0, x.e.left - x.v))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hand && val > 0 && sum !== val && <Banner variant="critical" title="Split doesn't match" description={`The lines add up to ${dollars(sum)}; ${dollars(val)} was received.`} hideTitle />}
        {fail && <Flash variant="danger">Not recorded: {fail}</Flash>}
      </Stack>
    </Dialog>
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
    <Stack gap="normal">
      <FormControl>
        <FormControl.Label id="nc-client-label">Client</FormControl.Label>
        <ClientPicker clients={clients} value={clientId} labelId="nc-client-label" onChange={setClientId} disabled={!!id} />
        {client && (
          <FormControl.Caption>
            {client.paymentTermsDays}-day terms · {client.email}
          </FormControl.Caption>
        )}
      </FormControl>
      <table className="tbl">
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col">Quantity</th>
            <th scope="col">Price</th>
            <th scope="col" className="num">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>
                <TextInput block aria-label={`Line ${i + 1} description`} value={r.d} onChange={(e) => set(i, 'd', e.target.value)} />
              </td>
              <td>
                <TextInput width="6rem" aria-label={`Line ${i + 1} quantity`} value={r.q} onChange={(e) => set(i, 'q', e.target.value)} />
              </td>
              <td>
                <TextInput width="8rem" aria-label={`Line ${i + 1} price`} value={r.p} onChange={(e) => set(i, 'p', e.target.value)} />
              </td>
              <td className="num">{dollars(lt(lines[i]))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>
              <Button size="small" onClick={() => setRows([...rows, { d: '', q: '1', p: '' }])}>
                Add line
              </Button>
            </td>
            <td className="num strong">{dollars(total)}</td>
          </tr>
        </tfoot>
      </table>
      <Stack direction="horizontal" gap="condensed">
        <Button variant="primary" disabled={!ok} onClick={() => setConfirm(true)}>
          Send…
        </Button>
        <Button
          disabled={!ok}
          onClick={async () => {
            await keep();
            setSaved('Saved. It stays unsent until you send it.');
            await onSaved();
          }}
        >
          Save
        </Button>
      </Stack>
      {saved && <div role="status">{saved}</div>}
      {confirm && client && (
        <Dialog
          title={`Send to ${client.name}?`}
          onClose={() => setConfirm(false)}
          footerButtons={[
            { content: 'Keep editing', onClick: () => setConfirm(false) },
            {
              content: 'Send invoice',
              buttonType: 'primary',
              onClick: async () => {
                const s = await sendInvoice((await keep()).id);
                setConfirm(false);
                await onSent(`${s.number} sent to ${client.name} for ${dollars(total)}, due ${s.dueDate}.`);
              },
            },
          ]}
        >
          <Text as="p">
            Total {dollars(total)}. {client.name}'s terms are {client.paymentTermsDays} days, so it's due {plusDays(today(), client.paymentTermsDays)}. Sent invoices can't be changed.
          </Text>
        </Dialog>
      )}
    </Stack>
  );
}
