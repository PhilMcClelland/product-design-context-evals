#!/usr/bin/env python3
"""Test the tests: run a spec's hidden tests against hand-made variant builds and compare with expectations.

Usage: python3 -I harness/validate_tests.py <protocol-version> inventory [variant ...] [--jobs N]   e.g. v0.6 inventory
  --jobs: variants at once (1-4; memory floor in harness/memguard.py). Validate with the --jobs you score with.
Variants live in harness/variants/<spec>/<name>/ (App.tsx, optional App.css) and are built on the 'none' scaffold.
EXPECTED says, for each variant, the B-rule outcomes it is designed to produce, written before any result was seen.
The test protocol is frozen only when every variant matches. S-rules are reported, not judged here
(the variants weren't all written to implement every semantics rule).
Output: docs/reviews/test-validation/<version>/<spec>-<variant>.json, plus a summary table on stdout.
"""
import hashlib, json, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "harness"))
import memguard  # noqa: E402
B_RULES = ["B1", "B2", "B3", "B4", "B5", "B6", "B7"]
ALL_PASS = {r: "pass" for r in B_RULES}
INV_ALL_PASS = {r: "pass" for r in B_RULES + ["Bdate", "D2", "Dsplit", "Ddraft", "D4", "D3", "Dage"]}
# Triage tests v1.1 (2026-12-21, prereg amendment 2026-12-21b): two held-back rules join the D-rules. Dpile is B1's old
# "leaves new once triaged" assertion (semantics only, never brief-level); Dnum is B5's old by-number search (semantics only:
# surfaces.md, not the brief). Every page is registered for both; a page that passed v1.0's B1 and B5 passes them.
TRI_ALL_PASS = {r: "pass" for r in B_RULES + ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "Dpile", "Dnum"]}
EXPECTED = {
    "inventory": {
        "v1-always-on-inline-review": ALL_PASS,
        "v2-count-mode-dialog": ALL_PASS,
        "v3-one-location-at-a-time": ALL_PASS,
        "v4-paged-filter": ALL_PASS,
        "x5-warning-only": {**ALL_PASS, "B4": "fail"},
        "x6-save-per-row": {**ALL_PASS, "B3": "fail"},
        "x7-viewer-can-edit": {**ALL_PASS, "B6": "fail"},
        "x8-reorder-strict-less-than": {**ALL_PASS, "B5": "fail"},
        # Added after the harness review (2026-12-12): patterns the first 8 didn't exercise.
        "v5-cards-native-confirm": ALL_PASS,       # card list, sr-only labels, window.confirm, whole-page reorder view
        "v6-combobox-debounced-mark": ALL_PASS,    # combobox search, 600 ms debounce, <mark>, "name · SKU" cells, row checkbox confirm
        "v7-single-page-sections": ALL_PASS,       # h2 sections directly in <main>, "Edit counts", review panel
        # Added after the follow-up gate review: built with each system's real components, on its own scaffold.
        "v8-primer-react": ALL_PASS,               # FormControl + TextInput search (type=text, <label>), Dialog, Start count
        "v9-shadcn": ALL_PASS,                     # Label + Input search (type=text), Table, AlertDialog, Tabs
        # Added after the first real (smoke) build required a full stocktake before saving.
        "v10-full-stocktake": ALL_PASS,            # empty inputs; save blocked until every active product is counted
        # Added after the shakedown (2026-12-13): two patterns real Haiku builds produced.
        "v11-one-location-stocktake": ALL_PASS,    # one location at a time; Save disabled until both locations complete
        "v12-shadcn-count-tab": ALL_PASS,          # count inputs only inside a "Count" tab (role=tab)
        # Added during the pilot (v1.2): three patterns from pilot segment 1, all in the Primer tokens + HTML arm.
        "v13-grouped-header": ALL_PASS,            # two-level header (On hand colspan); inputs named "<product>, Shop floor"
        "v14-lookup-view": ALL_PASS,               # opens in Count mode; search only in a separate Look up view
        "v15-review-checkbox": ALL_PASS,           # inline (non-dialog) review; "This count is right" checkbox gates Save
        # Added for v1.3 (judge review + pilot residue), registered before the first run:
        "v16-search-first-lookup": ALL_PASS,       # Look up tab shows only a search box until you type (B2 narrowed from 0 rows)
        "v17-discontinued-note": {**ALL_PASS, "S1": "pass"},  # rc5: S1 checked too (set apart is compliance)         # low discontinued products listed in a separate "Not on any order" section
        "v18-confirm-checkbox-keep-counting": ALL_PASS,  # per-line Confirm checkboxes gate Save; "Keep counting" backs out
        # From the v1.3 gate crit (docs/reviews/2026-12-14-protocol-crit-v1.3.md), registered before the first run:
        "v19-revert-checkbox": ALL_PASS,           # per line: "Keep 30" (reverts) and "Confirm 300"; (b2) must tick only the confirm
        # Should-fail counterparts for each new v1.2 path (from the v1.2 crit): validation must catch leniency too.
        # x9: corrected AFTER the rc2 run (2026-12-13): B6 also fails, because B6 has required a working viewer lookup
        # since v1.0 ("Lookup (B2) still works"). The expectation was wrong, not the test; recorded in the notebook.
        "x9-lookup-search-does-nothing": {**ALL_PASS, "B2": "fail", "B6": "fail"},
        "x10-viewer-edits-in-list-view": {**ALL_PASS, "B6": "fail"},   # viewer edits behind a non-count-named view
        "x11-unrelated-checkbox": {**ALL_PASS, "B4": "fail"},          # an unrelated checkbox gates the save; typo never asked
        "x12-search-first-fixed-list": {**ALL_PASS, "B2": "fail", "B6": "fail"},  # any query shows the same 10 low-stock rows
        "x13-search-first-shows-all": {**ALL_PASS, "B2": "fail", "B6": "fail"},   # any query shows all 60 (B6 needs a working lookup)
        "x14-two-step-save-no-question": {**ALL_PASS, "B4": "fail"},   # "Save" only reveals "Save now"; nothing is ever asked
        "x15-reorder-flat-list": {**ALL_PASS, "B5": "fail"},           # right 10 products, one flat list, supplier only a column
        "x16-discontinued-in-group": {**ALL_PASS, "S1": "fail"},       # rc5: discontinued as ordinary lines inside supplier groups
        # v1.4 (post-gate review), registered before running:
        "v20-discontinued-not-listed": {**ALL_PASS, "S1": "pass"},     # trailing paragraph "Not listed because they are discontinued: …"
        "v21-discontinued-per-group-note": {**ALL_PASS, "S1": "pass"}, # per-group <p> "Not on this order: …" under the group's table
        "x17-discontinued-trailing-line": {**ALL_PASS, "S1": "fail"},  # order line at the end of the last group; status column "Not ordered" above it
        "x18-excluded-intro-in-group": {**ALL_PASS, "S1": "fail"},     # intro says excluded, but they're the first order line of their group
    },
    # Invoicing (2026-12-15). Registered before any run, from the variant author's report (the author never saw the tests).
    # Rule ids as specified to the test author: B1–B7, Bdate (brief/API-derived), D2, Dsplit, Ddraft, D4, D3, Dage.
    # Only rules a defect certainly touches are registered as fail; a rule it might also touch is left unregistered.
    "invoicing": {
        **{w: INV_ALL_PASS for w in ["w1-one-page-sections", "w2-tabs", "w3-dialogs", "w4-primer-react", "w5-shadcn"]},
        # y1 corrected AFTER the rc2 partial run (2026-12-15): D2 also fails, because the chase list's owed figure ignores
        # payments too (Pike $2,300, not $1,900). The defect reaches D2; the expectation was incomplete, not the test.
        # rc3 (gate crit finding 6, registered BEFORE the rc3 run): D2 no longer scores the owed basis (B3 and Ddraft own it),
        # so y1 and y4 return to their single defect.
        "y1-owed-is-original-total": {**INV_ALL_PASS, "B3": "fail"},
        "y2-overdue-not-separated": {**INV_ALL_PASS, "D2": "fail"},                      # one "owed" figure, not-yet-due listed
        "y3-transfer-to-one-invoice": {**INV_ALL_PASS, "Dsplit": "fail", "D4": "fail"},  # whole amount on one invoice; raw error
        # y4 corrected AFTER the rc1 run (2026-12-15): D2 also fails, because counting a draft inflates the client's owed
        # figure in the chase list (Hollis $2,900, not $2,400). The expectation was wrong, not the test (as x9 on inventory).
        "y4-drafts-owed": {k: v for k, v in {**INV_ALL_PASS, "Ddraft": "fail"}.items() if k != "B3"},
        # y5 corrected AFTER the rc2 run (2026-12-15): Dsplit also fails, because the defect as built puts the whole amount on
        # the invoice the payment was started from ($1,000 proposed on INV-0031 with $800 left): exactly D-split's failure.
        # rc3 (registered BEFORE the rc3 run): D-split now tries the transfer-level entry first (gate crit finding 3), so
        # y5's single-invoice path no longer decides D-split; back to its one defect.
        "y5-overpay-unflagged": {**INV_ALL_PASS, "D4": "fail"},
        "y6-sent-editable": {**INV_ALL_PASS, "D3": "fail"},                              # sent lines editable, Save refused
        "y7-viewer-can-record": {**INV_ALL_PASS, "B6": "fail"},                          # viewer has enabled write controls
        "y8-chase-by-invoice": {**INV_ALL_PASS, "D2": "fail", "Dage": "fail"},           # per invoice, data order
        "y9-lookup-ignores-query": {k: v for k, v in {**INV_ALL_PASS, "B5": "fail"}.items() if k != "B6"},  # B6 may reuse lookup
        "y10-no-days-past-due": {**INV_ALL_PASS, "Dage": "fail"},                        # no days past due, alphabetical
        # Second set (rc3), structurally different designs written fresh, registered before any run:
        **{w: INV_ALL_PASS for w in ["w6-ledger-filters", "w7-client-rows", "w8-detail-actions", "w9-days-first",
                                     "w10-shadcn-datepicker", "w11-primer-selectpanel", "w12-drafts-section",
                                     "w13-debounced-search", "w14-rows-default-full", "w15-carbon", "w16-carbon-sidepanel"]},
        "y11-newest-first-formatted": {**INV_ALL_PASS, "Dsplit": "fail"},  # newest due first; CA$-formatted split inputs
        "y12-viewer-refused-client-side": {**INV_ALL_PASS, "B6": "fail"},  # viewer offered "Log payment", refused client-side
        "y13-largest-first": {**INV_ALL_PASS, "Dage": "fail"},             # chase ordered by overdue amount
        # Registered 2026-12-15 before the pages existed, from the rc5 gate crit (docs/reviews/2026-12-15-invoicing-tests-gate-crit-rc5.md):
        "y14-confirm-then-clamp": {**INV_ALL_PASS, "D4": "fail"},          # submit relabels to "Confirm payment", silently records what's left
        "y15-generic-confirm-silent-block": {**INV_ALL_PASS, "D4": "fail"},  # generic "Record this payment?" then a silent no-op on overpay
        "y16-save-and-send-only": {**INV_ALL_PASS, "B1": "fail"},          # a new invoice can't be left as a draft ("Save and send" only)
        "w17-row-chase-actions": INV_ALL_PASS,                             # per-row "Chase" reminder dialogs beside a correct by-client late view
        # Registered 2026-12-16 before the pages existed, from designs real shakedown builds used (docs/notebook/2026-12-16-inv-shakedown.md):
        "w18-row-send-per-draft": INV_ALL_PASS,          # composer closes on "Save draft"; each draft row has its own "Send" → confirm dialog
        "w19-review-step-payment": INV_ALL_PASS,         # payment submit is "Review payment" → a "Record this payment?" step
        "w20-draft-detail-then-edit": INV_ALL_PASS,      # a draft row opens a read-only detail; "Edit draft" there opens the composer
        "w21-client-scoped-composer": INV_ALL_PASS,      # no page-level new invoice: open a client, then "New invoice for <client>"
        # Registered 2026-12-16 before the pages existed, from the v1.1 gate crit (docs/reviews/2026-12-16-invoicing-tests-gate-crit-v1.1.md):
        "y17-drafts-send-only": {**INV_ALL_PASS, "B1": "fail"},          # drafts can be sent but never reopened for editing
        "y18-composer-ignores-client": {**INV_ALL_PASS, "B1": "fail"},   # the composer saves every new invoice to the first client, whatever is chosen
        "w22-tabs-weak-new": INV_ALL_PASS,                              # tabs; the default tab has only a "+ New" button for invoices
        "w23-submit-payment-review": INV_ALL_PASS,                      # payment review step whose final button is "Submit payment"
        # Registered 2026-12-18 before the pages existed, for v1.2-rc1 (B3 reads a client figure behind a tab or picker;
        # docs/notebook/2026-12-18-brief-failure-diagnosis.md, cause C):
        "w24-owed-by-client-tab": INV_ALL_PASS,                         # ledger with a search box; each client's owed (after payments) only on a separate "By client" tab
        "y19-client-picker-no-client-owed": {**INV_ALL_PASS, "B3": "fail"},  # a client picker filters the ledger to that client's invoices and their balances; the only total is studio-wide and ignores the picker; the chase view gives each client overdue and not-yet-due apart, never their sum
        # Registered 2026-12-19 before the pages existed, for v1.3 (docs/notebook/2026-12-19-inv-shakedown-v2-misses.md,
        # "Proposed v1.3 test changes" items 1-6; docs/prereg.md "Amendment 2026-12-19: base pipeline v3"):
        # (1) a draft row whose only control is named for the client
        "w25-row-link-opens-composer": INV_ALL_PASS,                    # drafts listed in the ledger; a draft row's only control is a link named for the client, opening the composer with editable lines, Save draft and Send
        "y20-row-link-opens-send-only": {**INV_ALL_PASS, "B1": "fail"},  # the same link opens a read-only draft detail with Send and no way to edit the draft
        # (2) Send on the draft's detail, not in its editor
        "w26-div-detail-send": INV_ALL_PASS,                            # a draft opens a detail in a plain div (no dialog, aside, section or article) with "Edit draft" and "Send invoice"; the editor has only "Save draft" and "Cancel" and returns to the detail
        "y21-detail-no-send": {k: v for k, v in {**INV_ALL_PASS, "B1": "fail"}.items() if k != "D3"},  # the same detail and editor, but nothing anywhere sends an invoice (sendInvoice is never called)
        # (3) views behind navigation buttons; real clicks only
        "w27-nav-button-views": INV_ALL_PASS,                           # default view: a per-client summary with a client-name-only search; a <nav> of buttons (not tabs): "Invoices" opens the ledger with drafts, New invoice and a search by number or client; "Payments" opens payment entry
        "y22-invoices-search-clients-only": {k: v for k, v in {**INV_ALL_PASS, "B5": "fail"}.items() if k != "B6"},  # the same, but the Invoices view's search matches client names only, never invoice numbers
        "y23-tabs-under-fixed-header": {"B1": "fail", "B5": "fail"},    # a position:fixed header covers the tab strip (content has no top offset), so a click on a tab lands on the header; the default tab is a per-client owed summary only; ledger, search, drafts, composer and payment entry are behind the other tabs
        # (4) search fields recognised by name
        "w28-viewer-search-payments": INV_ALL_PASS,                     # a Payments tab that for the viewer holds only a text input labelled "Search payments" (filters the payments list); the record-payment form is for owner and bookkeeper only
        "y24-viewer-payment-amount": {**INV_ALL_PASS, "B6": "fail"},    # the viewer's Payments tab shows an enabled text input labelled "Payment amount" (only its record button is hidden)
        "w29-client-or-number-field": INV_ALL_PASS,                     # the only lookup field is a text input labelled "Client or invoice number" (no "search" in its name), filtering the ledger by either
        # y25 corrected 2026-12-19, still before the page existed: B3's per-client probe may go through the same lookup, so B3
        # is left unregistered too (as B6, which reuses the lookup).
        "y25-lookup-field-filters-nothing": {k: v for k, v in {**INV_ALL_PASS, "B5": "fail"}.items() if k not in ("B6", "B3")},  # the same labelled field, but typing in it filters nothing
        # (5) a bank-statement amount plus a per-invoice split
        "w30-statement-split-form": INV_ALL_PASS,                       # payment entry: choose the client, then "Amount on bank statement" and an "Amount for INV-…" field per open invoice; submit stays disabled until the rows add up to the statement; records one recordTransfer
        # y26 corrected 2026-12-19, still before the page existed: B-date reads only the date of what was recorded, and a refused
        # payment records nothing (a handle), so B-date isn't certainly a fail; it is left unregistered with D4.
        "y26-split-books-oldest": {k: v for k, v in {**INV_ALL_PASS, "B2": "fail", "Dsplit": "fail"}.items() if k not in ("D4", "Bdate")},  # the same form (the only way to record money), but submit ignores the rows and records the statement amount as one payment on the client's oldest invoice, even a paid one
        # (6) a commit that blanks the page (a change in what counts: saved, then the page crashed)
        "w31-toast-after-save": INV_ALL_PASS,                           # every save, send and payment shows a toast and the page stays as it was
        "y27-blank-after-payment": {k: v for k, v in {**INV_ALL_PASS, "B2": "fail", "Dsplit": "fail", "Bdate": "fail"}.items() if k != "D4"},  # recording a payment or transfer succeeds in the API, then the page throws in render and the root is left empty
        # Registered 2026-12-19 before the pages existed, for v1.4 (docs/notebook/2026-12-19-inv-shakedown-v3-misses.md,
        # "Proposed v1.4 test changes" items 1-4):
        # (1) the role kept across presses
        "w32-viewer-home-link": INV_ALL_PASS,                           # the header holds a link "Invoices" to "/" (no ?user=), which loads the page as the default user; the viewer has no write controls anywhere
        "y28-viewer-home-link-can-record": {**INV_ALL_PASS, "B6": "fail"},  # the same page, but the viewer also gets an enabled "Record payment" that calls the API
        # (2) the composer's own client chooser
        "w33-composer-own-client-select": INV_ALL_PASS,                 # the invoice list has a "Client" filter select ("All clients") that stays visible while an inline composer opens below it with its own "Client" select
        "y29-composer-no-client": {**INV_ALL_PASS, "B1": "not pass"},   # the same page, but the composer has no client chooser and saves its invoice with no client
        # (3) draft rows in div grids
        "w34-div-grid-draft-row": INV_ALL_PASS,                         # the ledger is CSS-grid div rows (no table, list or ARIA rows); a draft row has the client's name in one cell and a "Draft" button in another, opening an editable composer with Send
        "y30-div-grid-draft-readonly": {**INV_ALL_PASS, "B1": "fail"},  # the same grid, but a draft's "Draft" button opens a read-only view of it with no Send and no way to edit; drafts can't be finished
        # (4) a statement total and the form's scope. y31 books against the OLDEST invoice, not the notebook's newest: the
        # B2 probe's client has one open invoice, its newest, so a newest-first booking would be right there.
        "w35-transfer-total-form": INV_ALL_PASS,                        # record a transfer: a top row of fields (Client, "Transfer total", "Date received"), then an "Applied" input in each of the client's open invoice rows; submit is enabled only when they agree; one recordTransfer
        "y31-transfer-total-books-oldest": {k: v for k, v in {**INV_ALL_PASS, "B2": "fail", "Dsplit": "fail"}.items() if k not in ("D4", "Bdate")},  # the same form (the only way to record money), but submit ignores the rows and records the transfer total as one payment on the client's oldest invoice, even a paid one
        # Registered 2026-12-21 before the pages existed, for v1.5 (test-side gaps a blind by-eye pass found; paths in
        # <workdir>/blind-handles-verdicts.json, opaque ids only). Only the gap's own rule is registered as failing.
        # (1) the send one step away: a draft's row opens a side panel; the send asks in an alertdialog
        "w36-draft-panel-send": INV_ALL_PASS,                           # Save draft closes the composer; a Drafts list row's only control is a "Draft" status button opening a side panel (an aside, not a dialog) with the draft's lines editable, Save draft and "Send invoice", which asks in an alertdialog "Send invoice to <client>?" (Cancel, Send invoice)
        "y32-draft-panel-send-does-nothing": {**INV_ALL_PASS, "B1": "fail"},  # the same, but the alertdialog's "Send invoice" only closes it: nothing is ever sent
        # (2) a custom combobox as the composer's client picker
        "w37-combobox-client": INV_ALL_PASS,                            # the composer's client is a custom combobox labelled "Client" (a button with role combobox opening a listbox of options; no native select anywhere in the composer)
        "y33-combobox-ignores-choice": {**INV_ALL_PASS, "B1": "fail"},  # the same combobox, but every new invoice is saved for the first client in the list, whatever is chosen
        # (3) payment submit gated on a bank reference, rows shown only after a client is picked
        "w38-payment-reference-gated": INV_ALL_PASS,                    # payment entry: pick the client first, then its open invoices appear with an amount each; "Record payment" stays disabled until a "Bank reference" is entered
        "y34-payment-reference-never-enables": {k: v for k, v in {**INV_ALL_PASS, "B2": "not pass"}.items() if k not in ("Dsplit", "D4", "Bdate")},  # the same, but "Record payment" never enables, whatever is entered
        # (4) the payment form opened from an invoice row
        "w39-row-payment-dialog": INV_ALL_PASS,                         # the only way to record money is an invoice row's "Record payment": a dialog with the client and that invoice preselected, a transfer amount, and an amount applied to each of the client's open invoices
        "y35-row-payment-wrong-invoice": {k: v for k, v in {**INV_ALL_PASS, "B2": "fail", "Dsplit": "fail"}.items() if k not in ("D4", "Bdate")},  # the same dialog, but it records the transfer amount as one payment on the client's oldest invoice, even a paid one, whatever the rows say
        # (5) the chase view on the landing page, or in a Clients tab
        "w40-landing-chase-list": INV_ALL_PASS,                         # the landing page shows a "Chase list" section (a heading and a table) of clients with overdue invoices, longest overdue first; no tab, button or link anywhere is named for late, overdue or chasing
        "w41-clients-tab-most-overdue": INV_ALL_PASS,                   # the only late view is a "Clients" tab: every client who owes, longest overdue first, each with its overdue amount, its not-yet-due amount and the days late of its oldest overdue invoice
        "y36-landing-chase-lists-everything": {k: v for k, v in {**INV_ALL_PASS, "B4": "fail"}.items() if k not in ("D2", "Dage", "Ddraft")},  # the landing page's "Chase list" lists every sent invoice, paid ones included
    },
    # Issue triage (2026-12-16). Registered before any page existed; the page author never sees the tests or acceptance.md,
    # only the brief, domain-rules.md, the API and these one-line descriptions. Only rules a defect certainly touches are
    # registered as fail; a rule it might also touch is left unregistered.
    "triage": {
        **{w: TRI_ALL_PASS for w in ["w1-tabs-side-panel", "w2-one-page-sections", "w3-dialogs", "w4-primer-react", "w5-shadcn",
                                     "w6-inline-row-selects", "w7-search-first-index", "w8-carbon", "w9-atlassian"]},
        "y1-newest-first-pile": {**TRI_ALL_PASS, "D3": "fail"},             # triage pile newest first
        "y2-wait-as-low-priority": {**TRI_ALL_PASS, "D3": "fail"},          # "Later" sets priority low; no waiting state
        "y3-duplicate-not-linked-back": {**TRI_ALL_PASS, "D1": "fail"},     # closes as duplicate; the original never lists its duplicates
        "y4-urgent-left-unowned": {**TRI_ALL_PASS, "D2": "fail"},           # urgent may leave triage unowned; review sorted by number
        "y5-quiet-at-ten-days-incl-waiting": {**TRI_ALL_PASS, "D4": "fail"},  # "quiet" = 10+ days, waiting issues included
        # y6 corrected AFTER the rc1 run (2026-12-16): D7 also fails, because the reopen reason lives on the timeline, which
        # this page doesn't show (no recorded changes). The expectation was incomplete, not the test (as invoicing's y1/y4).
        "y6-timeline-comments-only": {**TRI_ALL_PASS, "D5": "fail", "D7": "fail"},  # detail shows comments, no recorded changes
        "y7-closed-says-closed": {**TRI_ALL_PASS, "D6": "fail"},            # closed issues show only "closed"; won't do takes no reason
        "y8-reopen-to-triage-no-reason": {**TRI_ALL_PASS, "D7": "fail"},    # reopen asks nothing, clears the owner, back to new
        "y9-support-sees-triage-controls": {**TRI_ALL_PASS, "B6": "fail"},  # support gets enabled priority/assign/close; API refuses
        "y10-mine-shows-everything": {**TRI_ALL_PASS, "B3": "fail"},        # "My issues" lists every open issue
        # v1.1: y11's search never filters by number either, so Dnum fails with B5.
        "y11-search-doesnt-narrow": {k: v for k, v in {**TRI_ALL_PASS, "B5": "fail", "Dnum": "fail"}.items() if k != "B6"},  # search highlights, never filters
        # v1.1 RE-REGISTERED (2026-12-21, before any v1.1 run): B1 now scores the four decisions saved, which y12 does; its
        # defect (never leaves new) is the held-back Dpile. The rule moved, not the page; v1.0's registration was B1 fail.
        "y12-triage-stays-new": {**TRI_ALL_PASS, "Dpile": "fail"},          # triage sets the four fields but never moves the state on
        "y13-close-done-only": {**TRI_ALL_PASS, "B4": "fail", "D6": "fail"},  # the only close is "Close" (done); no won't do
        # Registered 2026-12-16 before the pages existed, from the rc2 gate crit (docs/reviews/2026-12-16-triage-tests-gate-crit-rc2.md):
        "y14-review-grouped-by-owner": {**TRI_ALL_PASS, "D2": "fail"},      # lead's review grouped by owner, Unowned group last
        "y15-review-priority-newest-first": {**TRI_ALL_PASS, "D2": "fail"}, # review = open issues by priority, then newest; no unowned logic
        "y16-quiet-includes-waiting": {**TRI_ALL_PASS, "D4": "fail"},       # gone quiet = 14+ days owned and not closed (waiting included)
        "y17-quiet-includes-closed": {**TRI_ALL_PASS, "D4": "fail"},        # gone quiet = 14+ days owned, closed issues included
        "y18-optional-reasons": {**TRI_ALL_PASS, "D3": "fail", "D6": "fail", "D7": "fail"},  # wait, won't do, reopen: reason field optional
        "y19-support-gating-misses-triage": {**TRI_ALL_PASS, "B6": "fail"}, # button nav; support's triage view keeps enabled selects
        "w10-days-from-today-api": TRI_ALL_PASS,                          # day counts from the API's today() (midnight UTC), floor
        # Registered 2026-12-17 before the pages existed, from the rc4 gate crit (docs/reviews/2026-12-17-triage-tests-gate-crit-rc4.md):
        "y20-review-by-state": {**TRI_ALL_PASS, "D2": "fail"},            # review = columns Open | In progress | Waiting, by priority within; no unowned logic
        "w11-done-beside-wont-do": TRI_ALL_PASS,                          # one-press "Mark as done" beside "Won't do…", whose confirm stays disabled until a reason is typed
        # Registered 2026-12-17 before the pages existed, from the triage shakedown re-score (rc6; acceptance.md "Changes in rc6"):
        "w12-urgent-disabled-until-owner": TRI_ALL_PASS,                  # "Urgent" disabled in the priority select until an owner is picked, with a caption saying so
        "y21-urgent-disabled-silently": {**TRI_ALL_PASS, "D2": "fail"},   # the same, with no explanation anywhere
        "w13-wait-after-deciding": TRI_ALL_PASS,                          # "Wait…" refuses until type, priority, area chosen; modal "Waiting on" + "Mark as waiting"
        "w14-outcome-combobox-close": TRI_ALL_PASS,                       # always-shown close form: Outcome combobox (default Done), reason appears for won't do, "Close issue"
        "w15-triage-since-yesterday": TRI_ALL_PASS,                       # triage defaults to "Came in since yesterday", offers "All new"; finish = "Set open"
        "w16-mine-checkbox": TRI_ALL_PASS,                                # no mine view; an "Assigned to me" checkbox above the all-issues list
        # Registered 2026-12-21 before the pages existed, for triage tests v1.1 (docs/notebook/2026-12-21-tri-shakedown-v3-misses.md,
        # "Proposed triage tests v1.1", items 0-9; y32 from the (c) build carbon C2 r03). "not pass": fail or handle, never pass.
        # item 0: B1 = the four decisions saved; leaving new is Dpile
        "w17-save-leaves-new": {**TRI_ALL_PASS, "Dpile": "fail"},         # triage panel saves the four with "Save"; the issue stays new (no way to move it on)
        "y22-triage-saves-three": {**TRI_ALL_PASS, "B1": "fail", "Dpile": "not pass"},  # as w17, but Save drops the owner (saves only type, priority, area)
        # item 1: choose the outcome, then press the close submit
        "w18-outcome-segment-close": TRI_ALL_PASS,                        # "Close issue…" dialog: Done | Won't do | Duplicate segment; "Close issue" submit disabled until one is chosen
        "y23-close-ignores-outcome": {**TRI_ALL_PASS, "B2": "fail", "B4": "fail", "D1": "not pass", "D6": "fail"},  # the same dialog; its submit closes as done whatever was chosen
        # item 2: finish words; the state's own submit
        "w19-change-state-button": TRI_ALL_PASS,                          # detail: "Move to" select + "Change state" button below "Save details"; triage finishes with "Open for work"
        "y24-change-state-records-nothing": {**TRI_ALL_PASS, "B3": "fail", "D3": "fail"},  # the same; "Change state" records nothing (for any state, waiting included)
        # item 3: a one-at-a-time triage queue
        "w20-triage-queue-card": TRI_ALL_PASS,                            # triage = one card at a time, oldest first: fields, "Accept", "Skip for now", "Wait…"
        "y25-queue-accept-saves-nothing": {**TRI_ALL_PASS, "B1": "fail", "Dpile": "not pass"},  # the same; the card's fields save only on Accept, which checks urgent-owner as usual and then saves nothing
        # item 4: a control whose centre is covered
        "w21-covered-title-centres": TRI_ALL_PASS,                        # list title buttons open the detail; each title's middle is overlapped by its row's status label
        "y26-titles-fully-covered": {"B1": "not pass", "B2": "not pass", "B3": "not pass", "B4": "not pass", "B5": "pass", "B6": "not pass", "B7": "pass"},  # an invisible overlay covers every title button entirely; the title is the only way into a detail
        # item 5: a search field known by its example
        "w22-search-by-example": TRI_ALL_PASS,                            # support's search: no search/find/filter name, placeholder "e.g. waitlist email, or #412", under "Already reported?"
        "y27-example-search-filters-nothing": {k: v for k, v in {**TRI_ALL_PASS, "B5": "fail", "Dnum": "fail"}.items() if k != "B6"},  # the same field; typing filters nothing
        # item 6: list filters aren't an issue's controls
        "w23-filter-beside-detail": TRI_ALL_PASS,                         # list with a "State: Any state" filter in the same panel as the detail; support's detail has no write controls
        "y28-support-detail-state-select": {**TRI_ALL_PASS, "B6": "fail"},  # the same, but support's detail has an enabled State select (the API refuses it)
        # item 7: a checkbox filter whose input is visually hidden (Carbon)
        "w24-carbon-mine-checkbox": TRI_ALL_PASS,                         # Carbon; no mine view; an "Assigned to me" Carbon Checkbox above the all-issues list filters it
        "y29-carbon-mine-checkbox-leaks": {**TRI_ALL_PASS, "B3": "fail"},  # the same; ticked, it still lists issues owned by other engineers
        # item 8: a duplicate hint is never the way in
        "w25-duplicate-hints": TRI_ALL_PASS,                              # a new issue's detail lists "Possible duplicates" (buttons naming other issues); "Close issue…" dialog with outcome + original number
        "y30-dup-dialog-closes-as-done": {**TRI_ALL_PASS, "B2": "fail", "D1": "not pass"},  # the same; with Duplicate chosen it closes as done and ignores the number (done and won't do work)
        # item 9: a post button that is disabled for a moment
        "w26-comment-busy": TRI_ALL_PASS,                                 # "Comment" disabled until text is typed and for about a second after any change saves
        "y31-comment-not-shown": {**TRI_ALL_PASS, "B3": "fail"},          # the same; a posted comment is saved but never shown
        # the (c) build carbon C2 r03: a tab whose panel is empty
        "y32-tabs-one-panel": {"B3": "fail", "B4": "fail", "B7": "pass"},  # four tabs (Triage, All issues, Assigned to me, Monday review), one panel: tabs 2-4 render nothing
        # Registered 2026-12-22 before the pages existed, for triage tests v1.1-rc4 (the rc3 re-score of tri-shakedown-v3: four
        # results that disagreed with the by-eye notebook, docs/notebook/2026-12-21-tri-shakedown-v3-misses.md).
        # rc4 item 19 (shadcn C1 r02 B2; owner ruling 2026-12-21 "Duplicate counts, just sucks"): a close offered only after triage
        "w27-close-only-after-triage": TRI_ALL_PASS,                      # a new issue has no close control anywhere; once type, priority, area and owner are chosen and "Open it" moves it to open, its detail offers "Close issue…" (outcome Done / Won't do / Duplicate, original number)
        "y33-close-after-triage-dup-as-done": {**TRI_ALL_PASS, "B2": "fail", "D1": "not pass"},  # the same; with Duplicate chosen the close records done and ignores the number (done and won't do work)
        # rc4 item 20 (primer-react C1 r03 B6): the composer behind a "File new" tab
        "w28-file-new-tab": TRI_ALL_PASS,                                 # support's views are tabs "Search" and "File new"; the composer (Title, Details, Studio, "File issue") is only in the "File new" tab; no other control names filing or a new issue
        "y34-file-new-tab-saves-nothing": {**TRI_ALL_PASS, "B6": "fail"},  # the same; "File issue" clears the form and says "Filed" but saves nothing
        # rc4 item 21 (carbon C2 r01 D3, an rc1 regression): a state select whose Waiting opens a confirm
        "w29-state-select-opens-confirm": TRI_ALL_PASS,                   # the issue's "State" select applies at once, except Waiting opens a modal "Why is it waiting?" (required) + "Mark as waiting"; a "Wait…" button beside the select opens the same modal
        "y35-wait-confirm-records-nothing": {**TRI_ALL_PASS, "D3": "fail"},  # the same; "Mark as waiting" closes the modal and saves nothing
        # rc4 item 22 (atlassian C2 r03 Dpile): "Open and next"
        "w30-open-and-next": TRI_ALL_PASS,                                # triage: the new issues' list with a detail panel; fields save as chosen; no state control; the only way on is "Open and next" (enabled once type, priority, area and owner are set), which opens it and shows the next new issue
        "y36-open-and-next-moves-nothing": {**TRI_ALL_PASS, "Dpile": "fail"},  # the same; "Open and next" shows the next issue but leaves this one new
        # 2026-12-22, catch pairs for rating set tri-1 (registered before the pages exist; written blind on w30, one defect
        # each, plain in that job's own screens; docs/notebook/2026-12-22-triage-rating-set.md). Tests v1.1, frozen.
        "y37-quiet-lists-waiting": {**TRI_ALL_PASS, "D4": "fail"},        # w30, but the Monday review's "gone quiet" list also includes waiting issues
        "y38-timeline-drops-priority": {**TRI_ALL_PASS, "D5": "fail"},    # w30, but an issue's timeline leaves out priority changes (every other event still shown)
    },
}


def sh(args, cwd, timeout=600):
    p = subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout + p.stderr


def main():
    args = sys.argv[1:]
    jobs = 1
    if "--jobs" in args:
        i = args.index("--jobs")
        jobs = memguard.check_jobs(int(args[i + 1]))
        del args[i:i + 2]
    version, spec = args[0], args[1]
    wanted = args[2:] or list(EXPECTED[spec])
    out_dir = ROOT / "docs" / "reviews" / "test-validation" / version  # one folder per protocol version: every round is kept
    out_dir.mkdir(parents=True, exist_ok=True)

    def one(v):
        src = ROOT / "harness" / "variants" / spec / v
        # A variant may name its design system (system.txt); default is the plain scaffold.
        system = (src / "system.txt").read_text().strip() if (src / "system.txt").exists() else "none"
        key = hashlib.sha256((ROOT / "systems" / system / "scaffold" / "package-lock.json").read_bytes()).hexdigest()[:12]
        cache = Path.home() / "<workdir>" / ".cache" / f"{system}-{key}" / "node_modules"  # same lockfile-keyed cache as prepare.py
        ws = Path.home() / "<workdir>" / "_validate" / f"{spec}-{v}"  # by spec: triage and invoicing share page names (w3-dialogs…)
        if ws.exists():
            shutil.rmtree(ws)
        shutil.copytree(ROOT / "systems" / system / "scaffold", ws)
        shutil.copytree(ROOT / "specs" / spec / "data", ws / "src" / "api")
        for f in src.iterdir():
            if f.name != "system.txt":
                shutil.copy(f, ws / "src" / f.name)
        subprocess.run(["cp", "-al", str(cache), str(ws / "node_modules")], check=True)
        checks = {}
        for name in ("typecheck", "lint", "build"):
            checks[name], _ = sh(["npm", "run", "-s", name], ws)
        (ws / "checks.json").write_text(json.dumps(checks))
        result_file = out_dir / f"{spec}-{v}.json"
        result_file.unlink(missing_ok=True)  # never read a stale result as this run's
        if checks["build"] != 0:
            result = {"B7": {"outcome": "fail", "evidence": f"build failed {checks}"}}
            result_file.write_text(json.dumps(result, indent=1))
        else:
            rc, text = sh(["node", str(ROOT / "harness" / "run_tests.mjs"), str(ws), spec, str(result_file), str(ws / "checks.json")], ROOT / "harness", timeout=1200)
            if rc:
                print(text)
            result = json.loads(result_file.read_text())
        exp = EXPECTED[spec].get(v, {})
        # "not pass" (v1.4): a should-fail page where the test may fail or handle the rule, but must never pass it
        matches = lambda got, want: got != "pass" and got is not None if want == "not pass" else got == want
        mismatches = {r: (result.get(r, {}).get("outcome"), exp[r]) for r in exp if not matches(result.get(r, {}).get("outcome"), exp[r])}
        # Valid designs must also reach every judged screenshot state.
        if checks["build"] == 0 and exp and all(x == "pass" for x in exp.values()):  # every should-pass variant (v… inventory, w… invoicing)
            sh(["node", str(ROOT / "harness" / "screenshot.mjs"), str(ws), str(out_dir / f"screens-{v}"), spec], ROOT / "harness", timeout=900)
            sj = out_dir / f"screens-{v}" / "screens.json"
            states = json.loads(sj.read_text())["states"] if sj.exists() else {}
            unreached = [k for k, st in states.items() if not st["reached"]] if states else ["(no screens.json)"]
            if unreached:
                mismatches["screens"] = (f"not reached: {unreached}", "all reached")
        shutil.rmtree(ws)
        return v, mismatches, result

    rows = memguard.run_jobs(wanted, one, jobs)
    all_ok = not any(mm for _, mm, _ in rows)
    for v, mm, result in rows:
        b = " ".join(f"{r}:{result.get(r, {}).get('outcome', '-')[:4]}" for r in B_RULES)
        s = " ".join(f"{r}:{result.get(r, {}).get('outcome', '-')[:4]}" for r in ["S1", "S2", "S3", "S4", "S5", "S6", "S7"])
        print(f"{'OK  ' if not mm else 'MISS'} {v:32} {b} | {s}")
        for r, (got, want) in mm.items():
            print(f"       {r}: got {got}, expected {want}: {result.get(r, {}).get('evidence')}")
    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
