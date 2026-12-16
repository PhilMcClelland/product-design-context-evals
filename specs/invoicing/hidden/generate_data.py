#!/usr/bin/env python3
"""Generate the invoicing spec's seeded fixture: data/items.json (+ hidden/facts.json).

Lives in hidden/ because this docstring names the facts the tests check. Deterministic (seed 20261215).
TODAY is Friday 2026-12-18: the harness installs that clock; every date here is relative to it.
Placed explicitly (see hidden/domain-rules.md, revision 3):
  - Hollis & Co (30 days): one sent invoice past its due date ($900 unpaid, 14 days late) and one not yet due
    ($1,500 unpaid). Owes $2,400, of which $900 overdue (D2).
  - Wren Studio (14 days): two open sent invoices, $800 (older) and $700. A $1,500 transfer clears both (D-split).
  - The part-paid invoice (facts.partPaid): $1,800, $600 paid, $1,200 left, not yet due (B3 balance, D4 overpayment probe $1,300).
  - Three unsent drafts, no number (D-draft).
  - One invoice past its due date but fully paid: not overdue (D2).
  - Overdue invoices with distinct ages: 3, 9, 14 and 41 days past due (D-age); Pike Street Records has two (9 and 41), so
    chasing by client (one line, $1,300 overdue) differs from chasing by invoice (D2).
  - The transfer probe is $1,000 against Wren's $800 + $700, so oldest-due-first ($800 / $200) is distinguishable (D-split).
  - Payment terms differ by client (14 or 30 days); dueDate is set by the server on send.
Run: python3 -I hidden/generate_data.py
"""
import datetime as dt
import json
import random
from pathlib import Path

rng = random.Random(20261215)
TODAY = dt.date(2026, 12, 18)
d = lambda days_ago: (TODAY - dt.timedelta(days=days_ago)).isoformat()

CLIENTS = [  # (id, name, terms)
    ("cl-hollis", "Hollis & Co", 30), ("cl-wren", "Wren Studio", 14), ("cl-marlow", "Marlow Bakery", 30),
    ("cl-ashby", "Ashby Architects", 30), ("cl-tide", "Tidewater Books", 14), ("cl-fennel", "Fennel & Thyme", 30),
    ("cl-orchard", "Orchard Lane Dental", 14), ("cl-kestrel", "Kestrel Outdoors", 30), ("cl-brook", "Brookside Yoga", 14),
    ("cl-pike", "Pike Street Records", 30), ("cl-quill", "Quill Legal", 30), ("cl-saltmarsh", "Saltmarsh Gallery", 14),
]
TERMS = {c[0]: c[2] for c in CLIENTS}
WORK = [("Brand identity: discovery workshop", 1, 120000), ("Logo refinements", 6, 9500), ("Website design: page templates", 4, 45000),
        ("Illustration set", 8, 15000), ("Packaging design: two SKUs", 2, 60000), ("Social media templates", 10, 4500),
        ("Signage drawings", 3, 32000), ("Photography art direction (day rate)", 1, 75000), ("Copy edits", 5, 6000),
        ("Annual report layout", 1, 180000), ("Menu redesign", 1, 54000), ("Print production management", 3, 25000)]

invoices, payments, seq = [], [], [0]


def sent(client, days_ago, lines, number=None):
    seq[0] += 1
    num = number or f"INV-{seq[0]:04d}"
    issued = TODAY - dt.timedelta(days=days_ago)
    inv = {"id": f"inv-{len(invoices) + 1}", "number": num, "clientId": client, "status": "sent", "issuedOn": issued.isoformat(),
           "dueDate": (issued + dt.timedelta(days=TERMS[client])).isoformat(), "lines": lines}
    invoices.append(inv)
    return inv


REF_STYLES = ["JR {num}", "{num}", "INVOICE {n}", "JUNIPER RYE", "E-TRANSFER {client}", "EFT {client} {n}"]


def pay(inv, amount, days_ago, ref=None):
    # Real statements are untidy: the reference style varies by client and bank (rendered after numbering, below)
    payments.append({"id": f"pay-{len(payments) + 1}", "invoiceId": inv["id"], "amountCents": amount, "receivedOn": d(days_ago),
                     "reference": ref or REF_STYLES[rng.randrange(len(REF_STYLES))]})


total = lambda inv: sum(l["quantity"] * l["unitPriceCents"] for l in inv["lines"])
line = lambda desc, q, p: {"description": desc, "quantity": q, "unitPriceCents": p}


def filler(client, days_ago, paid=True):
    desc, q, p = WORK[rng.randrange(len(WORK))]
    inv = sent(client, days_ago, [line(desc, q, p)])
    if paid:
        when = max(0, days_ago - rng.randint(5, TERMS[client]))
        if rng.random() < 0.4 and when > 3:  # "plenty of them pay in more than one go"
            first = (total(inv) // 2) // 100 * 100
            pay(inv, first, when)
            pay(inv, total(inv) - first, max(0, when - rng.randint(3, 12)))
        else:
            pay(inv, total(inv), when)
    return inv


# Older history, all paid (some in instalments)
HISTORY = ["cl-marlow", "cl-ashby", "cl-tide", "cl-fennel", "cl-orchard", "cl-kestrel", "cl-brook", "cl-pike", "cl-quill", "cl-saltmarsh", "cl-hollis"]
for c in HISTORY + HISTORY[:9]:
    filler(c, rng.randint(60, 170))

# A past transfer that covered two invoices at once (same day, same reference)
past_a = sent("cl-kestrel", 95, [line("Illustration set", 4, 15000)])
past_b = sent("cl-kestrel", 80, [line("Copy edits", 5, 6000)])
pay(past_a, total(past_a), 52, "KESTREL OUTDOORS PAYMENT")
pay(past_b, total(past_b), 52, "KESTREL OUTDOORS PAYMENT")

# The part-paid invoice: $1,800, $600 paid, not yet due (issued 10 days ago, 30-day terms)
inv12 = sent("cl-ashby", 10, [line("Website design: page templates", 4, 45000)])
pay(inv12, 60000, 3)

# Hollis & Co: $900 overdue (issued 44 days ago on 30-day terms → 14 days late), $1,500 not yet due
hollis_over = sent("cl-hollis", 44, [line("Signage drawings", 3, 30000)])
hollis_open = sent("cl-hollis", 10, [line("Photography art direction (day rate)", 2, 75000)])

# Wren Studio (14-day terms): $800 (older, 9 days ago, not yet due) and $700 (4 days ago)
wren_a = sent("cl-wren", 9, [line("Social media templates", 16, 5000)])
wren_b = sent("cl-wren", 4, [line("Copy edits", 7, 10000)])

# Overdue invoices with distinct ages, besides Hollis (14 days): 3 days (Tidewater, 14-day terms) and 41 days (Pike, 30-day)
over_3 = sent("cl-tide", 17, [line("Illustration set", 10, 15000)])  # $1,500: largest-first (Tidewater, Pike, Hollis) differs from oldest-first (Pike, Hollis, Tidewater)
over_41 = sent("cl-pike", 71, [line("Packaging design: two SKUs", 2, 60000)])
pay(over_41, 40000, 20)  # part-paid and still overdue: $800 of $1,200 left
over_9 = sent("cl-pike", 39, [line("Print production management", 2, 25000)])  # Pike's second overdue invoice: chase by client, not invoice
pike_open = sent("cl-pike", 5, [line("Copy edits", 10, 6000)])  # not yet due: Pike owes $1,900, of which $1,300 overdue

# Past due but fully paid: not overdue
paid_late = sent("cl-marlow", 50, [line("Menu redesign", 1, 54000)])
pay(paid_late, 54000, 5)

# A few more current, unpaid, not yet due
for c, ago in [("cl-fennel", 6), ("cl-quill", 12), ("cl-kestrel", 2)]:
    filler(c, ago, paid=False)

# Drafts: no number, no dates
drafts = []
for c, desc, q, p in [("cl-orchard", "Brand identity: discovery workshop", 1, 120000), ("cl-saltmarsh", "Illustration set", 4, 15000),
                      ("cl-hollis", "Print production management", 2, 25000)]:
    inv = {"id": f"inv-{len(invoices) + 1}", "number": None, "clientId": c, "status": "draft", "issuedOn": None, "dueDate": None,
           "lines": [line(desc, q, p)]}
    invoices.append(inv)
    drafts.append(inv)

# Numbers follow issue dates, as a real ledger's do (assigned on send, in order). Payment references follow.
for k, inv in enumerate(sorted((i for i in invoices if i["status"] == "sent"), key=lambda i: (i["issuedOn"], i["id"])), 1):
    inv["number"] = f"INV-{k:04d}"
by_id = {i["id"]: i for i in invoices}
clients_by_id = {c[0]: c[1] for c in CLIENTS}
for p in payments:
    inv = by_id[p["invoiceId"]]
    p["reference"] = p["reference"].format(num=inv["number"], n=inv["number"][4:].lstrip("0"),
                                           client=clients_by_id[inv["clientId"]].split()[0].upper())

clients = [{"id": i, "name": n, "email": f"accounts@{i[3:]}.example", "paymentTermsDays": t} for i, n, t in CLIENTS]
bal = lambda inv: total(inv) - sum(p["amountCents"] for p in payments if p["invoiceId"] == inv["id"])
overdue = [i for i in invoices if i["status"] == "sent" and i["dueDate"] < TODAY.isoformat() and bal(i) > 0]

root = Path(__file__).resolve().parent.parent
(root / "data" / "items.json").write_text(json.dumps({"clients": clients, "invoices": invoices, "payments": payments}, indent=1) + "\n")
facts = {
    "today": TODAY.isoformat(),
    "partPaid": {"number": inv12["number"], "client": "Ashby Architects", "totalCents": total(inv12), "balanceCents": bal(inv12), "overpayCents": 130000},
    "chase": {"client": "Hollis & Co", "owedCents": bal(hollis_over) + bal(hollis_open), "overdueCents": bal(hollis_over),
              "overdueNumber": hollis_over["number"], "notYetDueNumber": hollis_open["number"]},
    # $1,000 against $800 (older) + $700: oldest due first gives $800 / $200; any other order shows
    "split": {"client": "Wren Studio", "transferCents": 100000, "older": wren_a["number"], "olderCents": total(wren_a),
              "newer": wren_b["number"], "newerCents": total(wren_b), "expectOlderCents": total(wren_a), "expectNewerCents": 100000 - total(wren_a)},
    "drafts": [{"client": next(c[1] for c in CLIENTS if c[0] == x["clientId"]), "totalCents": total(x)} for x in drafts],
    "paidLate": {"number": paid_late["number"], "client": "Marlow Bakery"},
    "overdueByAge": [{"number": i["number"], "daysLate": (TODAY - dt.date.fromisoformat(i["dueDate"])).days, "balanceCents": bal(i)}
                     for i in sorted(overdue, key=lambda i: i["dueDate"])],
    "lookupNumber": over_3["number"],  # Tidewater: a different client from the client-lookup probe (Hollis)
    "lookupClient": "Hollis & Co",
    "twoOverdueClient": {"client": "Pike Street Records", "numbers": [over_41["number"], over_9["number"]],
                         "overdueCents": bal(over_41) + bal(over_9), "owedCents": bal(over_41) + bal(over_9) + bal(pike_open),
                         "notYetDueNumber": pike_open["number"], "totalsIgnoringPaymentsCents": total(over_41) + total(over_9) + total(pike_open)},
}
(root / "hidden" / "facts.json").write_text(json.dumps(facts, indent=1) + "\n")
