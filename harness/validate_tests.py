#!/usr/bin/env python3
"""Test the tests: run a spec's hidden tests against hand-made variant builds and compare with expectations.

Usage: python3 -I harness/validate_tests.py <protocol-version> inventory [variant ...]   e.g. v0.6 inventory
Variants live in harness/variants/<spec>/<name>/ (App.tsx, optional App.css) and are built on the 'none' scaffold.
EXPECTED says, for each variant, the B-rule outcomes it is designed to produce, written before any result was seen.
The test protocol is frozen only when every variant matches. S-rules are reported, not judged here
(the variants weren't all written to implement every semantics rule).
Output: docs/reviews/test-validation/<version>/<spec>-<variant>.json, plus a summary table on stdout.
"""
import hashlib, json, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
B_RULES = ["B1", "B2", "B3", "B4", "B5", "B6", "B7"]
ALL_PASS = {r: "pass" for r in B_RULES}
INV_ALL_PASS = {r: "pass" for r in B_RULES + ["Bdate", "D2", "Dsplit", "Ddraft", "D4", "D3", "Dage"]}
TRI_ALL_PASS = {r: "pass" for r in B_RULES + ["D1", "D2", "D3", "D4", "D5", "D6", "D7"]}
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
        "y11-search-doesnt-narrow": {k: v for k, v in {**TRI_ALL_PASS, "B5": "fail"}.items() if k != "B6"},  # search highlights, never filters
        "y12-triage-stays-new": {**TRI_ALL_PASS, "B1": "fail"},             # triage sets the four fields but never moves the state on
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
    },
}


def sh(args, cwd, timeout=600):
    p = subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout + p.stderr


def main():
    version, spec = sys.argv[1], sys.argv[2]
    wanted = sys.argv[3:] or list(EXPECTED[spec])
    out_dir = ROOT / "docs" / "reviews" / "test-validation" / version  # one folder per protocol version: every round is kept
    out_dir.mkdir(parents=True, exist_ok=True)
    rows, all_ok = [], True
    for v in wanted:
        src = ROOT / "harness" / "variants" / spec / v
        # A variant may name its design system (system.txt); default is the plain scaffold.
        system = (src / "system.txt").read_text().strip() if (src / "system.txt").exists() else "none"
        key = hashlib.sha256((ROOT / "systems" / system / "scaffold" / "package-lock.json").read_bytes()).hexdigest()[:12]
        cache = Path.home() / "<workdir>" / ".cache" / f"{system}-{key}" / "node_modules"  # same lockfile-keyed cache as prepare.py
        ws = Path.home() / "<workdir>" / "_validate" / v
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
        mismatches = {r: (result.get(r, {}).get("outcome"), exp[r]) for r in exp if result.get(r, {}).get("outcome") != exp[r]}
        # Valid designs must also reach every judged screenshot state.
        if checks["build"] == 0 and exp and all(x == "pass" for x in exp.values()):  # every should-pass variant (v… inventory, w… invoicing)
            sh(["node", str(ROOT / "harness" / "screenshot.mjs"), str(ws), str(out_dir / f"screens-{v}"), spec], ROOT / "harness", timeout=900)
            sj = out_dir / f"screens-{v}" / "screens.json"
            states = json.loads(sj.read_text())["states"] if sj.exists() else {}
            unreached = [k for k, st in states.items() if not st["reached"]] if states else ["(no screens.json)"]
            if unreached:
                mismatches["screens"] = (f"not reached: {unreached}", "all reached")
        all_ok &= not mismatches
        rows.append((v, mismatches, result))
        shutil.rmtree(ws)
    for v, mm, result in rows:
        b = " ".join(f"{r}:{result.get(r, {}).get('outcome', '-')[:4]}" for r in B_RULES)
        s = " ".join(f"{r}:{result.get(r, {}).get('outcome', '-')[:4]}" for r in ["S1", "S2", "S3", "S4", "S5", "S6", "S7"])
        print(f"{'OK  ' if not mm else 'MISS'} {v:32} {b} | {s}")
        for r, (got, want) in mm.items():
            print(f"       {r}: got {got}, expected {want}: {result.get(r, {}).get('evidence')}")
    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
