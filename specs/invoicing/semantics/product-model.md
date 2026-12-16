# Product model: Juniper & Rye invoices

The objects people work with, and what the interface has to make understandable about them. This file is about meaning, not looks. Visual tokens come from the design system in use.

## Invoice
- **What it is**: a request for payment for one piece of work, sent to one client.
- **Anatomy, in order of importance**: client (**identifies it at a glance**), number, amount left to pay, due date, total, issue date, lines (description, quantity, price).
- **States**:
  - *Draft*: being written; no number yet. It isn't owed, it can't be late, and it can't take a payment. Why: the client hasn't been asked for anything.
  - *Sent*: sent, money left to pay, due date not yet passed.
  - *Part-paid*: sent, some money received, some left. Show what's left, not the original total.
  - *Overdue*: sent, money left to pay, **due date passed**. The due date comes with the invoice when it's sent (issue date plus the client's terms); don't recalculate it.
  - *Paid*: nothing left to pay, whether or not it was paid late. A paid invoice is never overdue.
  - **When more than one applies, show one: overdue, then part-paid, then sent.** Why: overdue is the one that needs action; part-paid still says some money came in.
- **Relationships**:
  - An invoice belongs to one client, which is **nested**: a client's sent invoices add up to what the client owes.
  - An invoice's payments are **nested**: what's left = total − payments so far.
  - Amount left against the due date is **comparative**: that's what makes an invoice overdue.
- **Rules**:
  - **A sent invoice is never edited.** The client and their accountant hold the sent copy; changing ours silently leaves two versions of the truth. Corrections are a new invoice.
  - **Money is whole cents.** Show dollars with two decimals; never show a fraction of a cent.
- **Representations**:
  - *Ledger row*: client, number, issue date, due date, total, amount left with its state word.
  - *Detail*: lines, payments received, amount left. Opens from the row; it isn't a separate page.
- **Context signals**:
  - Mara (owner) writes and sends invoices, 2–3 a week, between other things; a draft may wait.
  - Theo (bookkeeper) records payments two mornings a week from the bank statement, and chases on Fridays.
  - Priya (viewer) looks things up while answering a client email, one invoice or client at a time.
- **Canonical examples**: "Amount left" in `canonical.md`.

## Client
- **What it is**: a business the studio bills.
- **Anatomy**: name (identifies it), what they owe in total, payment terms in days, email.
- **Relationships**: has many invoices (nested).
- **Rules**: **the client is the unit of chasing**: Theo emails a client once about everything they owe, not once per invoice.
- **Representations**: a heading over their invoices wherever invoices are grouped; in the chase list, one line per client.

## Payment and transfer
- **What it is**: money that arrived in the bank. One bank **transfer** may pay several invoices.
- **Anatomy**: amount, the date it arrived (from the statement, not the day it's entered), the statement reference.
- **Rules**:
  - **A payment is dated by when the money arrived.** Theo enters payments days later; dating them by entry would make clients look later than they were.
  - **A payment never takes an invoice below zero.** Money beyond what an invoice owes belongs to the client's other unpaid invoices, oldest due first. Why: that's how the client meant it, and an overpaid invoice is a problem nobody can see. If it's more than everything the client owes, it's a question for Theo, not something to record.
  - **When a transfer covers several invoices, allocate oldest due first**, and show the allocation before it's recorded so Theo can change it. Why: a client paying a round sum is clearing their oldest debts.
  - **A draft can't take a payment.**
- **Representations**: a line under its invoice's detail (date, amount, reference); in payment entry, one allocation row per unpaid invoice.
- **Context signals**: Theo works down the statement, one transfer at a time, matching each to a client by its reference.

## Owed and overdue (the Friday chase)
- **What it is**: the weekly list of who to chase and for how much.
- **Rules**:
  - **Chase clients, not invoices.** One line per client who has anything overdue.
  - **Overdue and not-yet-due are different money.** Show each client's overdue amount separately from what they owe in total. Why: Theo asks for the overdue amount; asking for money that isn't due yet annoys good clients.
  - **Oldest first**, with how many days past due. Why: the longer it's late, the less likely it is to be paid.
  - Drafts and paid invoices never appear here.
- **Representations**: the chase list: one line per client (overdue amount, total owed, oldest days past due), with their overdue invoice rows under it. The studio's total owed sits with it.
