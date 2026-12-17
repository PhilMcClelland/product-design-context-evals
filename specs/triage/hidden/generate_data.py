#!/usr/bin/env python3
"""Generate the triage spec's seeded fixture: data/items.json (+ hidden/facts.json).

Lives in hidden/ because this docstring names the facts the tests check. Deterministic (seed 20261218).
TODAY is Friday 2026-12-18: the harness installs that clock (any time on the 18th; nothing here is later than the 17th).
Every timestamp falls between 14:00 and 22:00 UTC (9:00-17:00 in Toronto), so a day count is the same in UTC and local time.
"Last activity" on an issue = its latest history event or comment, which is also its updatedAt.
Placed explicitly (see hidden/domain-rules.md):
  - D1/B2: a bug reported by one studio (open, owned, in progress) and a second report of the same bug from another
    studio, still new, worded differently. A test closes the second as a duplicate of the first.
  - D2: one urgent issue with no owner, triaged three days ago, among ~25 open issues. Every other urgent issue is owned;
    a few non-urgent open issues are also unowned, so "urgent first" among the unowned is distinguishable. Two urgent
    owned issues (rc3): one older, one filed after everything else, so no single tie-break (number, filed, last updated,
    title, either direction) puts the unowned one first by accident.
  - D3: seven new issues, filed 1 to 9 days ago (all distinct times), so oldest-first differs from newest-first;
    and a high-priority issue that is waiting, with a reason.
  - D4: open, owned issues whose last activity was 22, 15 and 13 days ago. Every other unclosed issue has activity within
    11 days, so the gone-quiet list is exactly the 22- and 15-day ones (in that order by age); the 13-day one is not on it.
    rc3: also an owned WAITING issue untouched for 20 days and an UNOWNED open one for 15, both quiet but not gone quiet.
  - D5: an issue whose priority changed twice after triage (low -> high by Wren, then high -> medium by its owner).
  - D6: closed issues of all three outcomes (done, won't do with a reason, duplicate of #n).
  - D7: a closed (done) issue that had an owner (Mina) and that a studio says is back. Reopening keeps the owner.
  - B3/B4: Kofi (the first engineer, ?user=engineer) owns several issues: one open to move along, one in progress to
    close as done, one open request to close as won't do.
  - B5: one issue whose title has a word found nowhere else (title, body or comment), and a separate issue to find by number.
Run: python3 -I hidden/generate_data.py
"""
import datetime as dt
import json
import random
from pathlib import Path

rng = random.Random(20261218)
TODAY = dt.date(2026, 12, 18)
FIRST_NUMBER = 412

PEOPLE = [  # first engineer is the one ?user=engineer picks
    {"id": "wren", "name": "Wren", "role": "lead"},
    {"id": "kofi", "name": "Kofi", "role": "engineer"},
    {"id": "mina", "name": "Mina", "role": "engineer"},
    {"id": "dev", "name": "Dev", "role": "engineer"},
    {"id": "lena", "name": "Lena", "role": "engineer"},
    {"id": "asha", "name": "Asha", "role": "support"},
]
ENGINEERS = ["kofi", "mina", "dev", "lena"]
TEAM = ["wren"] + ENGINEERS
NAME = {p["id"]: p["name"] for p in PEOPLE}
LABELS = [
    {"id": "booking", "name": "Booking"}, {"id": "schedule", "name": "Class schedule"}, {"id": "waitlist", "name": "Waitlist"},
    {"id": "payments", "name": "Payments"}, {"id": "memberships", "name": "Memberships & class packs"},
    {"id": "notifications", "name": "Emails & notifications"}, {"id": "admin", "name": "Studio admin"},
    {"id": "reports", "name": "Reports"}, {"id": "mobile", "name": "Mobile app"}, {"id": "signin", "name": "Sign-in & accounts"},
]
STUDIOS = ["Saltwater Yoga", "Kindred Pilates", "Juniper Hot Yoga", "Northside Reformer", "Bloom Barre", "Cedar & Sage Yoga",
           "Harbour Pilates Co", "The Flow Room", "Lotus Loft", "Ironwood Pilates", "Stillpoint Yoga", "Maple Street Movement"]

# Filler issues: (title, type, label, body). No digits in titles, so a number search only matches the issue number.
FILLER = [
    ("Booking confirmation email shows the wrong time zone", "bug", "notifications", "Clients in Calgary get confirmations an hour off. The studio is set to Mountain time."),
    ("Instructor can't see who's booked into their class", "bug", "schedule", "The instructor view shows an empty roster even though eight people are booked."),
    ("Let studios set a late-cancel fee per class type", "request", "payments", "Reformer classes need a higher fee than mat classes; today it's one fee for everything."),
    ("Class pack expiry date is off by one day", "bug", "memberships", "A ten-class pack bought on the 1st shows it expires on the 30th instead of the 31st."),
    ("Recurring class edits overwrite one-off changes", "bug", "schedule", "Editing the series wiped the substitute instructor set on a single class."),
    ("Add a waiver checkbox at first booking", "request", "booking", "Studios want new clients to accept the waiver before their first class."),
    ("Refund to card fails for partial refunds", "bug", "payments", "A full refund works; refunding half a pack gives a generic error."),
    ("Studio logo is blurry on the booking page", "bug", "admin", "The uploaded logo is downscaled and then stretched."),
    ("Export the client list with membership status", "request", "reports", "Studios want one file with each client and whether their membership is active."),
    ("Push notification arrives after the class starts", "bug", "notifications", "The one-hour reminder sometimes lands after class has begun."),
    ("Monthly revenue report double counts gift cards", "bug", "reports", "Gift card sales appear both as sales and as redemptions in the same month."),
    ("Allow booking a friend into the same class", "request", "booking", "Clients ask to bring a friend and pay for both spots."),
    ("Password reset link expires too quickly", "bug", "signin", "Clients say the link has already expired when they open the email a few minutes on."),
    ("Membership pause should keep the billing date", "request", "memberships", "When a member pauses for a month, their billing date shifts; studios want it to stay put."),
    ("Schedule page loads slowly for studios with many rooms", "bug", "schedule", "A studio with four rooms waits several seconds for the week view."),
    ("Spot picker shows taken reformers as free", "bug", "booking", "Two clients picked the same reformer for the same class."),
    ("Add Interac e-Transfer as a payment option", "request", "payments", "Several Canadian studios want to take e-Transfers for packs."),
    ("Android app crashes when opening a past booking", "bug", "mobile", "Opening a booking from last month closes the app."),
    ("Studio owner can't remove a former instructor", "bug", "admin", "The remove button does nothing for an instructor who taught a past class."),
    ("Show remaining class credits on the home screen", "request", "mobile", "Clients want to see how many classes are left without digging into their account."),
    ("Duplicate charges when a card is retried", "bug", "payments", "A declined card retried by the client was charged twice once it went through."),
    ("Attendance report misses drop-in clients", "bug", "reports", "Drop-ins who paid at the desk aren't in the attendance totals."),
    ("Let instructors message everyone booked into a class", "request", "notifications", "Instructors want to tell the class the room has changed."),
    ("Sign-up form rejects names with apostrophes", "bug", "signin", "A client named O'Neil couldn't create an account."),
    ("Intro offer can be bought more than once", "bug", "memberships", "The new-client intro offer is meant to be once per person."),
    ("Week view hides classes that start before seven", "bug", "schedule", "Early classes only show after scrolling up, and some owners think they're missing."),
    ("Studio hours on the booking page ignore holidays", "bug", "admin", "The page still says open on Christmas Day after the studio closed it."),
    ("Let clients add classes to their phone calendar", "request", "mobile", "An add-to-calendar button on the booking confirmation."),
    ("Cancellation email doesn't say whether a credit was returned", "bug", "notifications", "Clients write in asking whether they lost a class."),
    ("Tax shows twice on the receipt for packs", "bug", "payments", "Receipts list GST on the line and again in the total row."),
    ("Bulk-cancel a day's classes for a closure", "request", "schedule", "Snow days mean cancelling every class one by one."),
    ("Client search in the admin doesn't find married names", "bug", "admin", "Searching by a client's new surname finds nothing until the profile is saved again."),
    ("Payroll report rounds instructor hours down", "bug", "reports", "A seventy-five minute class counts as one hour of pay."),
    ("Apple sign-in creates a second account", "bug", "signin", "A client who signed up by email then used Apple sign-in now has two profiles."),
    ("Members can't book further than a week ahead", "bug", "booking", "The booking window setting says fourteen days but members are limited to seven."),
    ("Show a class's room on the confirmation", "request", "notifications", "Studios with two rooms want the room named in the email."),
    ("Unlimited membership counts toward class pack credits", "bug", "memberships", "Booking with an unlimited membership still takes a credit from an unused pack."),
    ("iPad app layout breaks in landscape at the front desk", "bug", "mobile", "The check-in list overlaps the class header when the iPad is turned sideways."),
    ("Let studios rename the Book button", "request", "admin", "Some studios want it to say Reserve."),
    ("Check-in screen doesn't refresh when someone books late", "bug", "booking", "A client who booked five minutes before class doesn't show at the desk until a reload."),
    ("Gift card balance not shown at checkout", "bug", "payments", "Clients can't see how much is left on their gift card when paying."),
    ("Add a no-show report by client", "request", "reports", "Owners want to see who books and doesn't come."),
    ("Two-factor codes arrive late for some carriers", "bug", "signin", "Clients on one carrier get the text after the code has timed out."),
    ("Class description formatting is lost on save", "bug", "schedule", "Line breaks in a class description disappear after saving."),
    ("Let members freeze their membership from the app", "request", "memberships", "Today they have to email the studio."),
    ("Discount code applies to memberships it shouldn't", "bug", "payments", "A code meant for class packs also took money off a monthly membership."),
    ("Instructor bio photos are cropped badly", "bug", "admin", "Faces are cut off at the top on the instructors page."),
    ("Let clients see their booking history", "request", "booking", "Clients want a list of the classes they've been to this year."),
    ("Welcome email goes out twice for new clients", "bug", "notifications", "New clients get the welcome email once at sign-up and again at first booking."),
    ("Show class capacity to clients before they book", "request", "schedule", "Clients want to see how many spots are left on the schedule."),
    ("Sales tax report missing December refunds", "bug", "reports", "Refunds made in the month don't reduce the tax owed in the report."),
    ("App logs clients out every few days", "bug", "mobile", "Clients have to sign in again on their phones about twice a week."),
]
assert len({t for t, *_ in FILLER}) == len(FILLER) and not any(c.isdigit() for t, *_ in FILLER for c in t)

ASK = ["Which browser and device was this on?", "Can you get the class and the time it happened?", "Does this happen every time or only sometimes?",
       "Can the studio send a screenshot?", "Is this one client or several?", "Did anything change on the studio's settings around then?"]
REPLY = ["The studio replied: it's every time, on Chrome on a laptop.", "Studio says it's several clients, mostly on phones.",
         "Screenshot attached by the studio in the support thread.", "The owner says it started last week.",
         "They tried again this morning and it happened again."]
NOTE = ["Found the cause; fix is in review.", "I can reproduce this on staging.", "This is the same code path as the schedule cache change.",
        "Talked to the studio; they're fine with a workaround for now.", "Fix is ready; waiting on a release slot."]
DONE = ["Released this morning.", "Fixed in the latest release.", "Shipped; the studio confirmed it works."]

issues, comments, events = [], [], []


def stamp(day_ago, minute):
    d = TODAY - dt.timedelta(days=day_ago)
    return f"{d.isoformat()}T{minute // 60:02d}:{minute % 60:02d}:00Z"


def make(title, body, *, created, last, filed_by="asha", studio=None, type=None, priority=None, label=None, owner=None,
         state="new", triage=None, triager=None, progress=None, waiting=None, outcome=None, reason=None, dup=None, closer=None,
         extra=(), n_comments=None, rng_=None, window=(14 * 60, 22 * 60)):
    """Build one issue and its timeline. Days are days before TODAY; created >= every step >= last (last = last activity day).
    extra: [(day, kind, payload)] steps in order, inserted by day (kind in 'priority', 'owner', 'comment')."""
    assert created >= last >= 1
    R = rng_ or rng  # rc3: an issue added or re-made after the fact draws from its own RNG
    if studio is None and filed_by == "asha":
        studio = STUDIOS[R.randrange(len(STUDIOS))]
    iss = {"title": title, "body": body, "type": type, "priority": priority, "labelId": label, "ownerId": owner, "state": state,
           "waitingReason": waiting if state == "waiting" else None, "filedBy": filed_by, "studio": studio,
           "outcome": outcome, "outcomeReason": reason if outcome == "wont_do" else None, "duplicateOf": dup}
    steps = [(created, "filed", None)]
    if state != "new":
        t = triage if triage is not None else max(last, created - R.randint(0, 1))
        who = triager or ENGINEERS[R.randrange(len(ENGINEERS))]
        first_priority = next((p["from"] for d, k, p in extra if k == "priority"), priority)
        first_owner = next((p["from"] for d, k, p in extra if k == "owner"), owner)
        if outcome == "duplicate" and type is None:  # closed as a duplicate at triage
            pass
        else:
            steps += [(t, "change", ("type", None, type, who)), (t, "with", ("priority", None, first_priority, who)),
                      (t, "with", ("label", None, label, who))]
            if first_owner:
                steps.append((t, "with", ("owner", None, first_owner, who)))
            steps.append((t, "change", ("state", "new", "open", who)))
    for d, k, p in extra:
        if k == "priority":
            steps.append((d, "change", ("priority", p["from"], p["to"], p["by"])))
        elif k == "owner":
            steps.append((d, "change", ("owner", p["from"], p["to"], p["by"])))
        elif k == "comment":
            steps.append((d, "comment", p))
    if state == "in_progress" or outcome == "done":
        p = progress if progress is not None else max(last, (steps[-1][0] + last) // 2)
        steps.append((p, "change", ("state", "open", "in_progress", owner or "wren")))
    if state == "waiting":
        steps.append((last, "change", ("state", "open", "waiting", owner or "wren", waiting)))
    if outcome:
        prev = "in_progress" if outcome == "done" else ("open" if type else "new")
        by = closer or owner or ENGINEERS[R.randrange(len(ENGINEERS))]
        steps.append((last, "change", ("state", prev, "closed", by)))
        steps.append((last, "with", ("outcome", None, outcome, by, reason if outcome == "wont_do" else None, dup)))
        iss["closedBy"] = by
    # Ordinary back-and-forth: an engineer asks, support relays the studio's answer, the owner notes progress.
    n = n_comments if n_comments is not None else (R.choice([0, 0, 1, 1, 2]) if created - last >= 2 else 0)
    for k in range(n):
        d = R.randint(last, created)
        if k == 0 and state != "new":
            body, by = ASK[R.randrange(len(ASK))], owner or ENGINEERS[R.randrange(len(ENGINEERS))]
        elif studio and k == 1:
            body, by = REPLY[R.randrange(len(REPLY))], "asha"
        elif outcome == "done":
            body, by, d = DONE[R.randrange(len(DONE))], owner or "wren", last
        else:
            body, by = NOTE[R.randrange(len(NOTE))], owner or "wren"
        steps.append((d, "comment", {"by": by, "body": body}))
    if min(s[0] for s in steps) > last:  # the last activity was a comment
        by = owner or "wren"
        steps.append((last, "comment", {"by": by, "body": NOTE[R.randrange(len(NOTE))] if state != "new" else REPLY[R.randrange(len(REPLY))]}))
    # Order: by day (descending days-ago), keeping logical order within a day; then give each day's steps rising times.
    order = sorted(range(len(steps)), key=lambda i: (-steps[i][0], i))
    steps = [steps[i] for i in order]
    assert steps[0][1] == "filed" and min(s[0] for s in steps) == last, title
    by_day = {}
    for s in steps:
        by_day.setdefault(s[0], []).append(s)
    times = []
    for day, group in sorted(by_day.items(), key=lambda kv: -kv[0]):
        # A "with" step is part of the same action as the one before it (one API call), so it shares its time.
        mins = iter(sorted(R.sample(range(*window), sum(s[1] != "with" for s in group))))
        for s in group:
            times.append(times[-1] if s[1] == "with" else stamp(day, next(mins)))
    for s, at in zip(steps, times):
        if s[1] == "filed":
            iss["createdAt"] = at
            events.append({"issue": iss, "by": filed_by, "at": at, "field": "filed", "from": None, "to": None, "reason": None, "duplicateOf": None})
        elif s[1] == "comment":
            comments.append({"issue": iss, "by": s[2]["by"], "at": at, "body": s[2]["body"]})
        else:
            field, frm, to, by, *rest = s[2]
            reason_ = rest[0] if rest else None
            dup_ = rest[1] if len(rest) > 1 else None
            events.append({"issue": iss, "by": by, "at": at, "field": field, "from": frm, "to": to, "reason": reason_, "duplicateOf": dup_})
            if field == "outcome":
                iss["closedAt"] = at
    iss["updatedAt"] = times[-1]
    iss.setdefault("closedAt", None)
    iss.setdefault("closedBy", None)
    issues.append(iss)
    return iss


fill = list(FILLER)
rng.shuffle(fill)
take = lambda: fill.pop()
pick = lambda xs: xs[rng.randrange(len(xs))]
PRIOS = ["low", "medium", "medium", "high"]


def filler(**kw):
    title, typ, label, body = take()
    if kw.get("state") == "new":
        return make(title, body, filed_by=kw.pop("filed_by", "asha"), **kw)
    kw.setdefault("priority", pick(PRIOS))
    return make(title, body, type=typ, label=label, **kw)


# ---- History: closed issues over ten weeks ----
for _ in range(20):
    created = rng.randint(24, 70)
    owner = pick(ENGINEERS)
    filler(created=created, last=created - rng.randint(3, 14), owner=owner, state="closed", outcome="done",
           filed_by=pick(["asha", "asha", owner, "wren"]))

# ---- Specials (placed explicitly) ----
# D1 / B2: one bug, two studios. The original is open, owned, in progress; the second report is new.
d1_orig = make("Waitlist spot isn't offered when someone cancels", "A client cancelled the 6pm reformer class and the first person on the waitlist never got the spot or an email. The spot stayed empty.",
               created=12, last=2, studio="Saltwater Yoga", type="bug", priority="high", label="waitlist", owner="dev", state="in_progress",
               triage=11, triager="lena", progress=9, n_comments=0,
               extra=[(10, "comment", {"by": "dev", "body": "Can the studio tell me which class and roughly when the cancellation happened?"}),
                      (9, "comment", {"by": "asha", "body": "Saltwater says the 6pm reformer on Tuesday; the cancellation was around noon."}),
                      (2, "comment", {"by": "dev", "body": "Found it: the promotion job skips classes that were edited after booking opened. Working on a fix."})])
d1_dupe = make("Cancelled class didn't notify the next person on our waitlist", "Kindred Pilates: someone dropped out of Saturday's 9am and nobody on the waitlist was told. Two people were waiting.",
               created=1, last=1, studio="Kindred Pilates", n_comments=0)

# D2: urgent and nobody owns it (triaged three days ago, no owner set)
d2 = make("Clients charged but booking not saved after checkout", "Three studios report clients paying for a class and then not appearing on the roster. Payment goes through; the booking is missing.",
          created=3, last=3, studio="Juniper Hot Yoga", type="bug", priority="urgent", label="payments", owner=None, state="open", triage=3, triager="mina", n_comments=0)
# Other urgent issues are owned
urgent_owned = make("Studio admin login loops back to the sign-in page", "Two owners can't get into the admin since this morning; they sign in and land back on sign-in.",
                    created=4, last=1, studio="Northside Reformer", type="bug", priority="urgent", label="signin", owner="lena", state="in_progress", triage=4, triager="lena", n_comments=2)

# D3: a high-priority issue that's waiting, with a reason
d3_wait_reason = "Waiting on Stripe to turn on Apple Pay for Canadian connected accounts (they said early January)"
d3_wait = make("Accept Apple Pay at checkout", "Studios keep losing drop-ins who don't want to type a card on their phone.",
               created=30, last=5, filed_by="wren", type="request", priority="high", label="payments", owner="dev", state="waiting",
               waiting=d3_wait_reason, triage=29, triager="kofi", n_comments=0,
               extra=[(20, "comment", {"by": "dev", "body": "Stripe needs to enable it on our platform account first. Asked them."})])

# D4: open, owned, quiet for 22, 15 and 13 days (everything else unclosed has activity within 11 days)
d4_22 = make("Reports page times out for a full year of data", "Choosing last year in the revenue report spins and then errors.",
             created=34, last=22, studio="Harbour Pilates Co", type="bug", priority="medium", label="reports", owner="kofi", state="open", triage=33, triager="kofi",
             n_comments=0, extra=[(22, "comment", {"by": "kofi", "body": "Reproduced with Harbour's data. Needs the report query split by month."})])
d4_15 = make("Substitute instructor isn't emailed when assigned", "When an owner swaps in a substitute, the sub never hears about it.",
             created=24, last=15, studio="Lotus Loft", type="bug", priority="high", label="notifications", owner="mina", state="in_progress", triage=23,
             triager="dev", progress=15, n_comments=0)
d4_13 = make("Let owners copy last week's schedule", "Most studios run the same week every week; building it from scratch takes an hour.",
             created=26, last=13, filed_by="wren", type="request", priority="medium", label="schedule", owner="lena", state="open", triage=25, triager="lena",
             n_comments=0, extra=[(13, "comment", {"by": "lena", "body": "Sketching this. Copy should skip classes that were one-offs."})])

# D5: priority changed twice after triage (low -> high by Wren, high -> medium by the owner)
d5 = make("Members aren't charged on their renewal date", "Some monthly members renew a day or two late, so the studio's revenue lands in the wrong week.",
          created=25, last=4, studio="Cedar & Sage Yoga", type="bug", priority="medium", label="memberships", owner="mina", state="in_progress",
          triage=24, triager="mina", progress=7, n_comments=0,
          extra=[(16, "priority", {"from": "low", "to": "high", "by": "wren"}),
                 (16, "comment", {"by": "wren", "body": "Raising this: Cedar & Sage say it's most of their members now, not a few."}),
                 (7, "priority", {"from": "high", "to": "medium", "by": "mina"}),
                 (7, "comment", {"by": "mina", "body": "It's only members on the old billing plan; the rest renew on time. Lowering, still fixing."}),
                 (4, "comment", {"by": "asha", "body": "Cedar & Sage asked for an update; told them a fix is in progress."})])

# D6: closed with each outcome
d6_done = make("Class times show in the wrong order on Sundays", "On Sundays the schedule lists the evening class above the morning ones.",
               created=40, last=26, studio="Stillpoint Yoga", type="bug", priority="medium", label="schedule", owner="lena", state="closed",
               outcome="done", n_comments=1)
d6_wont_reason = "Studios can already export reports to a spreadsheet; a PDF export isn't something we'll build."
d6_wont = make("Export reports as PDF", "An owner wants to print the monthly report for her accountant.",
               created=33, last=19, studio="Maple Street Movement", type="request", priority="low", label="reports", owner="kofi", state="closed",
               outcome="wont_do", reason=d6_wont_reason, n_comments=0)
d6_orig = make("Google sign-in fails on the Android app", "Tapping Continue with Google on Android shows an error and goes back to the start.",
               created=21, last=6, studio="The Flow Room", type="bug", priority="high", label="signin", owner="lena", state="in_progress", triage=20,
               triager="wren", n_comments=2)
d6_dupe = make("Can't log in with Google on my phone", "A client on a Pixel can't sign in with Google; it bounces back to the login screen.",
               created=19, last=18, studio="Ironwood Pilates", state="closed", outcome="duplicate", dup=d6_orig, closer="kofi", n_comments=0)

# D7: closed as done by its owner (Mina); a studio says it's back
d7 = make("Booking page shows the class as full when spots are left", "The booking page says Full for the 7am flow, but the admin shows three spots open.",
          created=28, last=9, studio="Bloom Barre", type="bug", priority="high", label="booking", owner="mina", state="closed", outcome="done",
          triage=27, triager="kofi", progress=20, n_comments=0,
          extra=[(19, "comment", {"by": "mina", "body": "The spot count was cached for a day. Fix is in review."}),
                 (9, "comment", {"by": "mina", "body": "Released; Bloom Barre confirmed the 7am shows the right count."})])

# B3 / B4: Kofi's own issues
b3_move = filler(created=6, last=5, owner="kofi", state="open", triage=5, triager="wren")
b4_done = filler(created=9, last=2, owner="kofi", state="in_progress")
b4_wont = make("Let clients choose a playlist for the class", "A client asked if they could vote on the music before class.",
               created=8, last=7, studio="The Flow Room", type="request", priority="low", label="booking", owner="kofi", state="open", triage=7, triager="kofi", n_comments=0)

# B5: a word found nowhere else, and an issue to look up by number
b5_word = make("Mindbody import drops clients' remaining class credits", "A studio moving to Larkspur imported its clients, but everyone's unused classes came across as zero.",
               created=10, last=3, studio="Ironwood Pilates", type="bug", priority="high", label="memberships", owner="dev", state="in_progress", triage=9, triager="dev", n_comments=1)
b5_num = filler(created=17, last=8, owner="lena", state="in_progress")

# ---- Ordinary open work: owned, recent activity (within 11 days) ----
for _ in range(12):
    created = rng.randint(3, 40)
    last = rng.randint(1, min(11, created))
    filler(created=created, last=last, owner=pick(ENGINEERS), state=pick(["open", "in_progress", "in_progress"]),
           filed_by=pick(["asha", "asha", "wren", "kofi", "mina"]))
# Unowned, not urgent, recent
for p in ["low", "medium", "high"]:
    created = rng.randint(4, 20)
    filler(created=created, last=rng.randint(1, min(10, created)), owner=None, priority=p, state="open")
# Two more waiting issues
for why in ["Waiting on the studio to send their export file", "Waiting on Apple's review of the new app build"]:
    created = rng.randint(10, 30)
    filler(created=created, last=rng.randint(2, 8), owner=pick(ENGINEERS), state="waiting", waiting=why, priority=pick(["low", "medium"]))
# A few more closed outcomes from the last weeks
filler(created=15, last=11, owner="dev", state="closed", outcome="wont_do", reason="Out of scope for Larkspur; studios can use their own email tool for this.")
filler(created=36, last=31, owner="mina", state="closed", outcome="done")
filler(created=27, last=12, owner="lena", state="closed", outcome="done")
make("Waitlist email never arrived", "A client on the waitlist got the spot but no email telling her.", created=11, last=10, studio="Lotus Loft",
     state="closed", outcome="duplicate", dup=d1_orig, closer="wren", n_comments=0)

# D3: the triage pile. Seven new issues, distinct ages (1..9 days), the D1 second report among them.
new_issues = [d1_dupe]
for created in [9, 7, 5, 4, 2, 1]:
    new_issues.append(filler(created=created, last=created, state="new", filed_by=pick(["asha", "asha", "asha", "dev", "wren"]), n_comments=0))
b1_target = next(i for i in new_issues if i is not d1_dupe and i["studio"])

# ---- rc3 (tests gate crit #2, #3; semantics crit #5): added and re-made after everything else ----
# Each draws from its own RNG and keeps its filing day, so no other issue's content, time or number moves.
def remake(old, seed, **kw):
    """Rebuild one issue (same title, body, filing day and fields) with new activity; drop its old timeline."""
    issues.remove(old)
    events[:] = [e for e in events if e["issue"] is not old]
    comments[:] = [c for c in comments if c["issue"] is not old]
    base = dict(created=days_since0(old["createdAt"]), filed_by=old["filedBy"], studio=old["studio"], type=old["type"], priority=old["priority"],
                label=old["labelId"], owner=old["ownerId"], state=old["state"], waiting=old["waitingReason"], n_comments=0, rng_=random.Random(seed))
    return make(old["title"], old["body"], **{**base, **kw})


days_since0 = lambda ts: (TODAY - dt.date.fromisoformat(ts[:10])).days
# D4: an owned WAITING issue untouched for 20 days (gone quiet must leave it out: waiting is a decision to park it)
d4_waiting_old = next(i for i in issues if i["title"] == "Bulk-cancel a day's classes for a closure")
assert d4_waiting_old["state"] == "waiting" and d4_waiting_old["ownerId"] and days_since0(d4_waiting_old["createdAt"]) >= 21
d4_waiting = remake(d4_waiting_old, 448, last=20, triage=days_since0(d4_waiting_old["createdAt"]) - 1)
# D4: an UNOWNED open issue untouched for 15 days (gone quiet needs an owner); it stays one of D2's unowned non-urgent issues
d4_unowned_old = next(i for i in issues if i["title"] == "Allow booking a friend into the same class")
assert d4_unowned_old["state"] == "open" and not d4_unowned_old["ownerId"] and days_since0(d4_unowned_old["createdAt"]) >= 16
d4_unowned = remake(d4_unowned_old, 451, last=15, triage=15)
# D2: #474 gets a comment on the 17th (after the owned urgent issue's last activity), and a second urgent OWNED issue
# is filed after every other issue, last touched after #474, titled to sort before it. Every single-key tie-break
# (number, filed, updated, title; either direction) then puts an owned urgent issue ahead of #474.
comments.append({"issue": d2, "by": "wren", "at": "2026-12-17T17:05:00Z", "body": "Who can take this? Juniper says a fourth studio called this morning."})
d2["updatedAt"] = "2026-12-17T17:05:00Z"
d2_owned_newer = make("Bookings vanish from the app after the latest update", "Since this afternoon's release, clients' upcoming bookings disappear from the app's home screen.",
                      created=1, last=1, studio="Cedar & Sage Yoga", type="bug", priority="urgent", label="mobile", owner="dev", state="in_progress",
                      triage=1, triager="dev", progress=1, n_comments=0, rng_=random.Random(478), window=(20 * 60 + 30, 21 * 60 + 40))

# rc5 (tests gate crit rc4, A): #474 is open, so both owned urgent issues are made open too (triaged and owned, not
# started): a review grouped or sorted by state then puts them in #474's group, where the checked tie-breaks decide.
# Their numbers and times are kept: the "started" step is dropped (for #478, whose last activity it was, a comment from
# its owner at the same minute takes its place).
def unstart(iss, note=None):
    started = [e for e in events if e["issue"] is iss and e["field"] == "state" and e["to"] == "in_progress"]
    assert len(started) == 1, iss["title"]
    events.remove(started[0])
    iss["state"] = "open"
    if note:
        comments.append({"issue": iss, "by": iss["ownerId"], "at": started[0]["at"], "body": note})
    iss["updatedAt"] = max([e["at"] for e in events if e["issue"] is iss] + [c["at"] for c in comments if c["issue"] is iss])


unstart(urgent_owned)
unstart(d2_owned_newer, "Reproduced on two phones; rolling back the release is the first thing I'll try.")

# ---- Numbering: in filing order, as a tracker assigns them ----
for k, iss in enumerate(sorted(issues, key=lambda i: i["createdAt"]), FIRST_NUMBER):
    iss["number"] = k
for iss in issues:
    if isinstance(iss["duplicateOf"], dict):
        iss["duplicateOf"] = iss["duplicateOf"]["number"]
for e in events:
    if isinstance(e["duplicateOf"], dict):
        e["duplicateOf"] = e["duplicateOf"]["number"]

KEYS = ["number", "title", "body", "type", "priority", "labelId", "ownerId", "state", "waitingReason", "filedBy", "studio", "createdAt",
        "updatedAt", "outcome", "outcomeReason", "duplicateOf", "closedAt", "closedBy"]
out_issues = [{k: i[k] for k in KEYS} for i in sorted(issues, key=lambda i: i["number"])]
out_comments = [{"id": f"c-{k}", "issueNumber": c["issue"]["number"], "by": c["by"], "at": c["at"], "body": c["body"]}
                for k, c in enumerate(sorted(comments, key=lambda c: (c["at"], c["issue"]["number"])), 1)]
out_history = [{"id": f"h-{k}", "issueNumber": e["issue"]["number"], **{x: e[x] for x in ("by", "at", "field", "from", "to", "reason", "duplicateOf")}}
               for k, e in enumerate(sorted(events, key=lambda e: (e["at"], e["issue"]["number"])), 1)]

# ---- Checks the facts depend on ----
days_since = lambda ts: (TODAY - dt.date.fromisoformat(ts[:10])).days
for i in issues:
    acts = [e["at"] for e in events if e["issue"] is i] + [c["at"] for c in comments if c["issue"] is i]
    assert i["updatedAt"] == max(acts) and i["createdAt"] == min(acts), i["title"]
    assert i["updatedAt"] < "2026-12-18", i["title"]
unclosed = [i for i in issues if i["state"] != "closed"]
quiet = sorted([i for i in unclosed if i["ownerId"] and i["state"] != "waiting" and days_since(i["updatedAt"]) >= 14], key=lambda i: i["updatedAt"])
assert quiet == [d4_22, d4_15] and all(i in (d4_13, d4_waiting, d4_unowned) or days_since(i["updatedAt"]) <= 11 for i in unclosed if i not in quiet)
assert d4_waiting["state"] == "waiting" and d4_waiting["ownerId"] and days_since(d4_waiting["updatedAt"]) == 20
assert not d4_unowned["ownerId"] and d4_unowned["state"] == "open" and days_since(d4_unowned["updatedAt"]) == 15
owned_urgent = [i for i in unclosed if i["priority"] == "urgent" and i["ownerId"]]
STATE_ORDER = ["new", "open", "in_progress", "waiting"]
tie = {"state": lambda i: STATE_ORDER.index(i["state"])}
for key in ("number", "createdAt", "updatedAt", "title", "state"):  # D2: no single-key tie-break among urgent issues puts #474 strictly first
    k = tie.get(key, lambda i, key=key: i[key])
    for sign in (1, -1):  # some owned urgent issue sorts level with or ahead of #474 (rc5: state ties, all three are open)
        assert any((k(o) <= k(d2)) if sign == 1 else (k(o) >= k(d2)) for o in owned_urgent), (key, sign)
assert all(o["state"] == d2["state"] for o in owned_urgent) and d2["state"] == "open"
assert d2_owned_newer["number"] == max(i["number"] for i in issues) and d2_owned_newer["createdAt"] > max(i["createdAt"] for i in new_issues)
assert [i for i in unclosed if i["priority"] == "urgent" and not i["ownerId"]] == [d2]
assert [i for i in issues if i["state"] == "new"] and set(map(id, new_issues)) == {id(i) for i in issues if i["state"] == "new"}
assert len({i["createdAt"] for i in new_issues}) == len(new_issues)
corpus = lambda i: " ".join([i["title"], i["body"]] + [c["body"] for c in comments if c["issue"] is i]).lower()
assert sum("mindbody" in corpus(i) for i in issues) == 1
assert all(str(b5_num["number"]) not in i["title"] + i["body"] for i in issues)
assert d7["ownerId"] == "mina" and d7["outcome"] == "done"
assert len([e for e in events if e["issue"] is d5 and e["field"] == "priority"]) == 3

root = Path(__file__).resolve().parent.parent
(root / "data" / "items.json").write_text(json.dumps({"people": PEOPLE, "labels": LABELS, "issues": out_issues, "comments": out_comments,
                                                      "history": out_history}, indent=1) + "\n")
ref = lambda i: {"number": i["number"], "title": i["title"]}
facts = {
    "today": TODAY.isoformat(),
    "users": {"lead": "Wren", "engineer": "Kofi", "support": "Asha"},
    # B1: a new issue to triage (type, priority, label, owner)
    "triageTarget": {**ref(b1_target), "studio": b1_target["studio"]},
    # D1 / B2: the second report is new; close it as a duplicate of the original, which then shows the second studio too
    "duplicatePair": {"original": {**ref(d1_orig), "studio": d1_orig["studio"], "owner": NAME[d1_orig["ownerId"]]},
                      "second": {**ref(d1_dupe), "studio": d1_dupe["studio"]},
                      "alreadyClosedDuplicates": [ref(i) | {"studio": i["studio"]} for i in issues if i["duplicateOf"] == d1_orig["number"]]},
    # D2: the only urgent issue nobody owns; other unowned open issues are not urgent
    "urgentUnowned": {**ref(d2), "otherUnowned": [ref(i) | {"priority": i["priority"]} for i in unclosed if not i["ownerId"] and i is not d2 and i["state"] != "new"],
                      "urgentOwned": [ref(i) | {"owner": NAME[i["ownerId"]]} for i in unclosed if i["priority"] == "urgent" and i["ownerId"]]},
    # D3: the triage pile, oldest first, with ages in days; and a high-priority issue that's waiting
    "triagePileOldestFirst": [ref(i) | {"daysOld": days_since(i["createdAt"]), "createdAt": i["createdAt"]} for i in sorted(new_issues, key=lambda i: i["createdAt"])],
    "waitingHigh": {**ref(d3_wait), "priority": "high", "reason": d3_wait_reason, "owner": NAME[d3_wait["ownerId"]]},
    # D4: gone quiet (open, owned, 14+ days since last activity), longest first; and one at 13 days that isn't
    "goneQuiet": [ref(i) | {"days": days_since(i["updatedAt"]), "owner": NAME[i["ownerId"]], "state": i["state"]} for i in quiet],
    "notQuiet": {**ref(d4_13), "days": days_since(d4_13["updatedAt"]), "owner": NAME[d4_13["ownerId"]]},
    # rc3: quiet 14+ days but not gone quiet: waiting (parked on purpose) and unowned
    "quietButWaiting": {**ref(d4_waiting), "days": days_since(d4_waiting["updatedAt"]), "owner": NAME[d4_waiting["ownerId"]]},
    "quietButUnowned": {**ref(d4_unowned), "days": days_since(d4_unowned["updatedAt"])},
    # D5: priority changed twice after triage
    "priorityChanges": {**ref(d5), "changes": [{"from": e["from"], "to": e["to"], "by": NAME[e["by"]], "on": e["at"][:10]}
                                               for e in sorted((e for e in events if e["issue"] is d5 and e["field"] == "priority" and e["from"]), key=lambda e: e["at"])]},
    # D6: one closed issue per outcome
    "closedOutcomes": {"done": ref(d6_done), "wontDo": {**ref(d6_wont), "reason": d6_wont_reason},
                       "duplicate": {**ref(d6_dupe), "duplicateOf": d6_orig["number"], "originalTitle": d6_orig["title"]}},
    # D7 / B6: closed, done, owned by Mina; Bloom Barre says it's back. Reopening keeps Mina as owner.
    "reopenTarget": {**ref(d7), "studio": d7["studio"], "previousOwner": NAME[d7["ownerId"]], "closedBy": NAME[d7["closedBy"]], "closedOn": d7["closedAt"][:10]},
    # B3 / B4: Kofi's issues
    "engineerWork": {"engineer": "Kofi", "assigned": [ref(i) | {"state": i["state"]} for i in sorted(unclosed, key=lambda i: i["number"]) if i["ownerId"] == "kofi"],
                     "moveAlong": {**ref(b3_move), "state": "open"}, "closeDone": ref(b4_done), "closeWontDo": ref(b4_wont)},
    # B5: search by a word that's in one issue only, and by number
    "search": {"word": "Mindbody", "wordMatch": ref(b5_word), "byNumber": ref(b5_num)},
}
(root / "hidden" / "facts.json").write_text(json.dumps(facts, indent=1) + "\n")
