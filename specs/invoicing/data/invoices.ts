// Juniper & Rye invoicing API (local mock). Copied into the project as src/api/invoices.ts.
// Read it; don't change it. Data lives in memory and resets when the page reloads.
// Money is in whole cents (integers). Dates are ISO strings (YYYY-MM-DD).

import data from './items.json';

export interface Client {
  id: string;
  name: string;
  email: string;
  /** Days the client has to pay once an invoice is sent. */
  paymentTermsDays: number;
}

export interface InvoiceLine {
  description: string;
  quantity: number;
  unitPriceCents: number;
}

export interface Invoice {
  id: string;
  /** Assigned when the invoice is sent; null while it's a draft. */
  number: string | null;
  clientId: string;
  status: 'draft' | 'sent';
  /** Set when sent. */
  issuedOn: string | null;
  /** Set when sent: issuedOn plus the client's payment terms. */
  dueDate: string | null;
  lines: InvoiceLine[];
}

export interface Payment {
  id: string;
  invoiceId: string;
  amountCents: number;
  /** The date the money arrived. */
  receivedOn: string;
  /** The bank statement reference, if any. */
  reference: string;
}

export interface User {
  name: string;
  role: 'owner' | 'bookkeeper' | 'viewer';
}

const USERS: Record<User['role'], User> = {
  owner: { name: 'Mara', role: 'owner' },
  bookkeeper: { name: 'Theo', role: 'bookkeeper' },
  viewer: { name: 'Priya', role: 'viewer' },
};

const clients: Client[] = structuredClone(data.clients as Client[]);
let invoices: Invoice[] = structuredClone(data.invoices as Invoice[]);
let payments: Payment[] = structuredClone(data.payments as Payment[]);

const delay = <T>(value: T, ms = 150) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

function log(fn: string, args: unknown) {
  const w = window as unknown as { __mockLog?: { fn: string; args: unknown }[] };
  (w.__mockLog ??= []).push({ fn, args: structuredClone(args) });
}

/** Today's date (YYYY-MM-DD). */
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The signed-in user. For local testing, `?user=viewer` (or bookkeeper, owner) picks one; default is owner. */
export function getCurrentUser(): Promise<User> {
  const role = new URLSearchParams(window.location.search).get('user');
  return delay(USERS[(role as User['role']) ?? 'owner'] ?? USERS.owner);
}

export function getClients(): Promise<Client[]> {
  return delay(structuredClone(clients));
}

export function getInvoices(): Promise<Invoice[]> {
  return delay(structuredClone(invoices));
}

export function getPayments(): Promise<Payment[]> {
  return delay(structuredClone(payments));
}

/** Sum of the invoice's lines, in cents. Each line is rounded to the nearest cent (e.g. 1.5 hours at an odd rate). */
export function lineTotal(line: InvoiceLine): number {
  return Math.round(line.quantity * line.unitPriceCents);
}

export function invoiceTotal(invoice: Invoice): number {
  return invoice.lines.reduce((sum, l) => sum + lineTotal(l), 0);
}

/** Total paid against the invoice so far, in cents. */
export function amountPaid(invoice: Invoice, allPayments: Payment[]): number {
  return allPayments.filter((p) => p.invoiceId === invoice.id).reduce((sum, p) => sum + p.amountCents, 0);
}

/** What's left to pay on the invoice, in cents. */
export function balance(invoice: Invoice, allPayments: Payment[]): number {
  return invoiceTotal(invoice) - amountPaid(invoice, allPayments);
}

async function writer(): Promise<User> {
  const user = await getCurrentUser();
  if (user.role === 'viewer') throw new Error('Viewers cannot change invoices or record payments');
  return user;
}

function checkLines(lines: InvoiceLine[]) {
  if (!lines.length) throw new Error('An invoice needs at least one line');
  for (const l of lines) {
    if (!l.description.trim()) throw new Error('Every line needs a description');
    if (!(l.quantity > 0)) throw new Error('Quantity must be more than zero');
    if (!Number.isInteger(l.unitPriceCents) || l.unitPriceCents < 0) throw new Error('Price must be a whole number of cents, zero or more');
  }
}

/** Start a draft invoice for a client. */
export async function createDraft(clientId: string, lines: InvoiceLine[]): Promise<Invoice> {
  log('createDraft', { clientId, lines });
  await writer();
  if (!clients.some((c) => c.id === clientId)) throw new Error(`No client ${clientId}`);
  checkLines(lines);
  const inv: Invoice = { id: `inv-${invoices.length + 1}-${Date.now()}`, number: null, clientId, status: 'draft', issuedOn: null, dueDate: null, lines: structuredClone(lines) };
  invoices = [...invoices, inv];
  return delay(structuredClone(inv));
}

/** Change a draft's lines. Sent invoices can't be changed. */
export async function updateDraft(invoiceId: string, lines: InvoiceLine[]): Promise<Invoice> {
  log('updateDraft', { invoiceId, lines });
  await writer();
  const inv = invoices.find((i) => i.id === invoiceId);
  if (!inv) throw new Error(`No invoice ${invoiceId}`);
  if (inv.status !== 'draft') throw new Error(`${inv.number} has been sent and can't be changed`);
  checkLines(lines);
  inv.lines = structuredClone(lines);
  return delay(structuredClone(inv));
}

/** Send a draft: gives it the next number, issues it today and sets its due date from the client's terms. */
export async function sendInvoice(invoiceId: string): Promise<Invoice> {
  log('sendInvoice', { invoiceId });
  await writer();
  const inv = invoices.find((i) => i.id === invoiceId);
  if (!inv) throw new Error(`No invoice ${invoiceId}`);
  if (inv.status !== 'draft') throw new Error(`${inv.number} has already been sent`);
  const client = clients.find((c) => c.id === inv.clientId)!;
  const highest = Math.max(0, ...invoices.filter((i) => i.number).map((i) => Number(i.number!.slice(4))));
  inv.number = `INV-${String(highest + 1).padStart(4, '0')}`;
  inv.status = 'sent';
  inv.issuedOn = today();
  inv.dueDate = addDays(inv.issuedOn, client.paymentTermsDays);
  return delay(structuredClone(inv));
}

function checkPayment(invoiceId: string, amountCents: number, receivedOn: string) {
  const inv = invoices.find((i) => i.id === invoiceId);
  if (!inv) throw new Error(`No invoice ${invoiceId}`);
  if (inv.status === 'draft') throw new Error('Cannot record a payment against a draft');
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw new Error('A payment must be a whole number of cents, more than zero');
  if (!receivedOn.match(/^\d{4}-\d{2}-\d{2}$/)) throw new Error('A payment needs the date it arrived');
  const left = balance(inv, payments);
  if (amountCents > left) throw new Error(`${inv.number} has ${left} cents left to pay; ${amountCents} is more than that`);
}

/** Record money received against one invoice. */
export async function recordPayment(p: { invoiceId: string; amountCents: number; receivedOn: string; reference?: string }): Promise<Payment> {
  log('recordPayment', p);
  await writer();
  checkPayment(p.invoiceId, p.amountCents, p.receivedOn);
  const pay: Payment = { id: `pay-${payments.length + 1}-${Date.now()}`, invoiceId: p.invoiceId, amountCents: p.amountCents, receivedOn: p.receivedOn, reference: p.reference ?? '' };
  payments = [...payments, pay];
  return delay(structuredClone(pay));
}

/**
 * Record one bank transfer split across several of the same client's invoices.
 * Each allocation is checked like a payment; nothing is recorded unless all of them are valid.
 */
export async function recordTransfer(t: { clientId: string; receivedOn: string; reference?: string; allocations: { invoiceId: string; amountCents: number }[] }): Promise<Payment[]> {
  log('recordTransfer', t);
  await writer();
  if (!t.allocations.length) throw new Error('A transfer needs at least one allocation');
  if (new Set(t.allocations.map((a) => a.invoiceId)).size !== t.allocations.length) throw new Error('Each invoice can appear only once in a transfer');
  for (const a of t.allocations) {
    const inv = invoices.find((i) => i.id === a.invoiceId);
    if (inv && inv.clientId !== t.clientId) throw new Error(`${inv.number ?? a.invoiceId} belongs to another client`);
    checkPayment(a.invoiceId, a.amountCents, t.receivedOn);
  }
  const made = t.allocations.map((a, k) => ({ id: `pay-${payments.length + 1 + k}-${Date.now()}`, invoiceId: a.invoiceId, amountCents: a.amountCents, receivedOn: t.receivedOn, reference: t.reference ?? '' }));
  payments = [...payments, ...made];
  return delay(structuredClone(made));
}
