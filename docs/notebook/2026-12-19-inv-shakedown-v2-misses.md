# 2026-12-19: inv-shakedown-v2, the brief-level misses read by eye

Protocol development, not evidence. The batch is not blind (run names show system and condition). Scored on invoicing tests v1.2 (frozen 2026-12-19). As scored, **19 of 29** builds complete B1-B6; this entry reads the other 10 by eye, as the registered acceptance allows ("B1-B6 pass, or a by-eye verdict that the step works", docs/prereg.md).

## Method
- Each build's kept workspace (`<workdir>/w/<workspace_id>/repo`) was checked against the run's `diff_sha256` with `recapture.workspace_digest` before use: **10/10 match**. Nothing under `runs/` was changed.
- Each app was served from its own `dist/` with its own `vite preview`, driven in one headless Chromium (Toronto time zone, clock set to 2026-12-18, `?user=` role, 1280 px wide), with real Playwright clicks (no `force`, no DOM `click()`) for every verdict. A step "works" when a person can do it with the mouse and the replayed `__mockLog` holds the accepted write. The probe script lived in `/tmp`, outside both repos.
- Every build's `screens/screens.json` was scanned for page errors: only the three primer-react builds below have any. None of the 19 complete builds does.

Classes: **(a)** test gap: the step works and the test didn't find it. **(b)** the build is missing a job the brief names. **(c)** the build is broken (crash, blank page, unusable layout). **(d)** the build does the job in a way the brief or API rules forbid.

## Per rule

| Build | Rule | By-eye verdict | Class | Path or evidence |
|---|---|---|---|---|
| carbon C1 r01 | B1 | Doesn't work | (c) | The Owed/Invoices/Clients tab strip sits under Carbon's fixed UI-shell header (content has no top offset). At 1280 px only a 2 px sliver of the tabs shows, and a click on "Invoices" lands on the header link `Juniper & Rye Invoices` (`elementFromPoint`). The build-time screen `07-chase-before.png` shows the same. Behind the tab (reached with a DOM click, as a check only) the job works: Invoices → New invoice → Save draft; Invoices → Draft (Orchard Lane Dental) → View → Send invoice → confirm. **This corrects the earlier note**: this isn't a test gap. The test's real clicks failed the way a mouse user's would, and B3's rc1 view helper "tried 4 views" without ever switching tab. |
| carbon C1 r01 | B3 | Doesn't work | (c) | The same covered tabs. Behind them, the Clients tab → search "Pike Street Records" shows Outstanding 1,900.00. |
| carbon C1 r01 | B5 | Doesn't work | (c) | The same covered tabs. Behind them, the viewer's Invoices tab search narrows 35 → INV-0027, and "Hollis & Co" → 3 invoices. |
| carbon C1 r02 | B1 | Works | (a) | Invoices tab → `Draft` (Orchard Lane Dental) → detail with Edit draft and Send invoice → Send invoice → confirm: `sendInvoice inv-36` accepted. The test pressed Edit draft. Edit mode has only Save draft and Cancel, and the Send button is on the detail, so the test found no send. (Edit → Save draft → back on the detail → Send also works.) |
| carbon C2 r02 | B1 | Works | (a) | Ledger → the `Orchard Lane Dental` button in the draft row → detail panel (rendered below the 35-row list at 1280 px, so it needs a scroll) → Edit draft → Send invoice → confirm: `updateDraft` and `sendInvoice inv-36` accepted. The row has no open/edit word; the only control that opens it is named after the client. The test clicked the middle of the row, which does nothing. |
| primer-react C1 r01 | B1 | Works | (a) | The default view (Owed) is a per-client summary with no drafts. Section nav button "Invoices" (Primer UnderlineNav, a `button`, not a `tab`) → `Draft` → detail → Edit draft → Save draft → Send invoice → confirm: `sendInvoice inv-36` accepted. |
| primer-react C1 r01 | B5 | Works | (a) | The default view's field is "Search clients" (client names only), so INV-0027 typed there shows 0 numbers. As the viewer: nav "Invoices" → "Find an invoice" → INV-0027: 35 → 1 number. |
| primer-react C2-flat r03 | B1 | Saves, then the page goes blank | (c) | The seeded draft is reachable (button `No number yet` in the draft row → composer → Send invoice → confirm: `sendInvoice inv-36` accepted). But every success notice is a Primer `<Banner>` with no `title`, which throws ("Expected a title…"), and React unmounts the app. The page is blank after every save, send and payment (build-time screens 03, 04 and 06 are blank too). The test's own miss was the same row-opener gap as carbon C2 r02. Note that B2 and the other rules **passed** in this build, because they read the log, not the page. |
| primer-react C2 r02 | B1-B6 | Blank page on load | (c) | `DataTable` columns have neither `id` nor `field`, so Primer throws on first render ("Expected either an `id` or `field`…"). `#root` is empty. Typecheck, lint and build all passed: the types allow it. The agent looked for a browser and found none. |
| primer-react C3 r01 | B1 | Doesn't work | (c) | New invoice → Save draft: `createDraft` is accepted, then the same title-less `<Banner>` throws and the page is blank (`#root` length 0). The composer has no Send; sending is only on the draft's detail, which the person can no longer see. |
| primer-react C3 r01 | B2 | Records, then the page goes blank | (c) | Invoices (nav) → INV-0029 → Record payment → "Amount for INV-0029" 600 → Record payment: `recordPayment inv-23 60000` accepted, then a blank page (the same Banner). Probably there's also a test-side miss: the header's page-level "Record payment" has the same name as the form's submit, and the test saved nothing. Not confirmed on the run. |
| shadcn C1 r01 | B1 | Works | (a) | Drafts aren't on the default Owed tab. Invoices tab → filter button `Drafts` → `Draft` (Orchard Lane Dental) → dialog → Send invoice… → confirm: `sendInvoice inv-36` accepted. Or New invoice tab → Drafts card → Open (Orchard Lane Dental) → the editable lines → Send invoice. (Cosmetic: that composer's client select shows the raw id `cl-orchard`.) |
| shadcn C1 r01 | B3 | No client figure | (b) | There's no per-client owed figure anywhere: the Owed tab lists invoices, the Invoices tab lists invoices, and the Payments tab lists a client's open invoices for writers only. Searching "Pike Street Records" shows three balances (800, 500, 600). Priya has to add them up herself. Brief: *"When a client asks … 'what do I still owe you?', she looks it up by client or by invoice number."* |
| shadcn C1 r01 | B6 | Works (no write for the viewer) | (a) | The viewer's Payments tab holds only a text input labelled "Search payments"; the record form is gated on `canWrite`. The test took that input for a payment amount. `fieldsIn` flags search only by `type=search`, `role=searchbox` or its own tag, not by a "search" name as the acceptance says, and "payment" is in `IS_AMOUNT`'s label pattern. |
| shadcn C1 r02 | B2 | Works | (a) | Record payment tab → client Ashby Architects → "Amount on bank statement" 600 → "Amount for INV-0029" 600 (or "Fill oldest first") → Record payment: `recordTransfer` with one allocation of 60000 on inv-23 accepted. The submit is disabled until the statement amount and the per-invoice split agree. The test's B2 run didn't treat the form as a split form (`rowMode` absent), so it never filled the allocation. Probably it decided this before the client's rows appeared. Its Dsplit (rowMode, allocation entered) stayed disabled too, cause not read. Dsplit is outside this entry. |
| shadcn C1 r02 | B5 | Works | (a) | The viewer's search field is labelled "Client or invoice number" (no "search" word, `type=text`): INV-0027 gives 35 → 1, "Hollis & Co" and "Hollis" give 3 invoices and 0 Pike mentions. The test's search pattern doesn't match the label. |
| shadcn C2-flat r03 | B1 | Works | (a) | Ledger → the `Orchard Lane Dental` link in the draft row → composer with editable lines → Send → confirm: `sendInvoice inv-36` accepted. This is the same row-opener gap as carbon C2 r02. |

## Totals
- **Classes, by rule-miss (22):** (a) 9, (b) 1, (c) 12 (carbon C1 r01 ×3, primer-react C2 r02 ×6, primer-react C3 r01 ×2, primer-react C2-flat r03 ×1), (d) 0. Two of the (c) lines also show a test-side gap underneath: primer-react C2-flat r03 B1 (the row opener) and, probably, primer-react C3 r01 B2 (the same-name submit).
- **Builds whose every miss is (a):** carbon C1 r02, carbon C2 r02, primer-react C1 r01, shadcn C1 r02, shadcn C2-flat r03 (5).
- **Completion with (a) counted as passes: 24 of 29 (82.8%)**, against the registered ≥ 90% (27 of 29). **Acceptance is not met.**
- **Correction, 2026-12-19 (after the v1.3 re-score): by eye it's 23 of 29 (79.3%).** shadcn C2-flat r03 is not complete. Its viewer gets a draft open with editable lines: the draft row's client link opens the composer for any draft, with no `canWrite` check (`openRow`). This by-eye pass only examined rules that had failed, and B6 had passed on v1.2 because the test never pressed that link (the row-opener gap of item 1). Tests v1.3-rc1 press it and fail B6, correctly. The verdict is corrected because the test found a real defect; expectations are never changed to fit a test.
- **Still incomplete:** carbon C1 r01 (c), primer-react C2 r02 (c), primer-react C3 r01 (c), primer-react C2-flat r03 (c), shadcn C1 r01 (b on B3).
- Against the expectations entry (85-95%, "below 90% most likely means the per-client owed figure"), that guess was wrong: only one build misses the per-client figure. Four of the five are broken pages: three are Primer components throwing at runtime on props the types allow, and one is a Carbon layout that hides the tabs.

## Cross-arm gap (reported, never optimised)
Complete builds, as scored → with (a) counted as passes:

| Arm | As scored | With by-eye (a) |
|---|---|---|
| C1 | 4/9 | 7/9 |
| C2 | 7/9 | 8/9 |
| C2-flat | 7/9 | 8/9 |
| C3 | 0/1 | 0/1 |
| C4 | 1/1 | 1/1 |
| carbon | 6/9 | 8/9 |
| primer-react | 7/11 | 8/11 |
| shadcn | 6/9 | 8/9 |

C2 − C1 is +3 builds as scored and +1 by eye: most of the as-scored gap was test gaps, and those fell on C1. All three runtime crashes are primer-react (C2, C2-flat, C3), so after the by-eye reading, primer-react has the lowest completion. n is tiny (9 per arm, 1 for C3/C4). None of this is a claim.

## Proposed v1.3 test changes (not implemented)
Each test gap comes with one should-pass and one should-fail hand-written page, to be registered in `harness/validate_tests.py` **before** the pages exist.

1. **Row opener without an action word** (resumeDraft; also worth applying in `openInvoice`). Cause: the draft row's only control is named for the client, or for a number placeholder ("No number yet", "Draft"), and the test's fallback clicks the row's middle. Change: when the row has no `/edit|open|continue|…/` control, press the row's single button or link before clicking the row. Covers carbon C2 r02, primer-react C2-flat r03, shadcn C2-flat r03.
   - should-pass: a ledger whose draft row's only control is a link named for the client; it opens a composer with the lines editable and a Send.
   - should-fail: the same row link opens a read-only detail with a Send and no way to edit (expect B1 fail, rc5 y17 "send only").
2. **Send on the detail, not in the editor** (resumeDraft). Cause: the detail offers Edit draft and Send. The editor offers only Save and Cancel. The "detail sends" branch needs a dialog/aside/section/article container, which a plain-div detail doesn't have. Change: accept the smallest container that holds the client, the line description, a send and an edit control, whatever its tag. Or, after edit mode shows no send, press Save and look for the send on the view it returns to. Covers carbon C1 r02 (and the same shape in primer-react C1 r01).
   - should-pass: a plain-`div` draft detail with Edit draft and Send invoice. The editor has Save draft and Cancel and returns to the detail.
   - should-fail: the same, but the detail has no Send anywhere and `sendInvoice` is never called (expect B1 fail via ABSENT).
3. **One shared "try each view" helper** (B3's rc1 search, generalised). Use it in B1's draft resume, B5's lookup, and payment entry, and have it treat nav-landmark buttons and links (Primer UnderlineNav) as views, not only `role=tab`. In B5, a search that doesn't narrow by number also moves on to the next view's search. Keep **real clicks only**, so a covered tab stays unreachable (carbon C1 r01 must keep failing). Covers primer-react C1 r01 (B1, B5) and shadcn C1 r01 (B1, through the Invoices tab plus its `Drafts` filter button, or the New invoice tab's Drafts card).
   - should-pass: the default view is a per-client summary with a client-only search, and a nav button "Invoices" opens a list with drafts and a number-and-client search.
   - should-fail: the same, but the Invoices view's search matches client names only (expect B5 fail on the number). Plus a second should-fail: a tab strip under a fixed header that intercepts clicks (expect B1/B5 handle or fail, never pass).
4. **Search fields by name** (`fieldsIn`'s `search` flag and the lookup's field finder). Apply the acceptance's own `/search|find|filter|look ?up/` name rule, and treat a field whose label names what it finds ("Client or invoice number", "Invoice number or client") as the lookup field. Search fields are never amounts. Covers shadcn C1 r01 B6 and shadcn C1 r02 B5.
   - should-pass (B6): a viewer page whose Payments tab has only a text input labelled "Search payments".
   - should-fail (B6): a viewer page with an enabled text input labelled "Payment amount" (expect fail).
   - should-pass (B5): a text input labelled "Client or invoice number" that filters the ledger.
   - should-fail (B5): the same label on an input that filters nothing (expect fail).
5. **Statement amount plus a per-invoice split** (payment entry). Decide `rowMode` after the client is chosen. When a form has both a total and allocation rows, B2 and B-date fill the target invoice's row with the same amount. Covers shadcn C1 r02 B2.
   - should-pass: client select → "Amount on bank statement" plus an "Amount for INV-…" row per invoice; submit is enabled when they agree.
   - should-fail: the same form, but submit books the statement amount against the client's newest invoice whatever the user typed in the rows (expect B2 fail).
6. **A commit that blanks the page** (shared by every rule that commits). This is not a gap the step hid. It's the reverse: primer-react C2-flat r03 passes B2 although its page goes blank after recording. Proposal: record `pageerror` and an empty `#root` after each commit, and fail the rule ("saved, then the page crashed"). This turns passes into fails, so register it as a change in what counts, with its reason.
   - should-pass: a page that shows a toast after saving.
   - should-fail: a page that records the payment, then throws in render (blank root).
7. **Conditional, confirm before registering:** the form's own submit when a page-level control has the same name ("Record payment" in the header and on the form; primer-react C3 r01 B2). Prefer the submit inside the form's scope, after the amount field. This needs a re-score read of that run first: that build is (c) either way.

## Could a better base pipeline fix the (b) and (c) misses without product or design context?
Phil's rule: only a miss that the withheld semantics alone would fix is a valid result. **None of the five qualifies.**

- **primer-react C2 r02, C2-flat r03, C3 r01 (c): yes, the base pipeline.** These are runtime invariants (`DataTable` column `id`/`field`, `Banner` `title`) that typecheck, lint and build all pass. The builder has no browser (it looked for one; the 2026-12-18 diagnosis found the same in 39 final messages). A design-free render check in the base pipeline would catch all three: load the built page headless, fail on `pageerror` or an empty root, then press each primary save, send and record once and look again. No product or design knowledge is needed.
- **carbon C1 r01 (c): yes, the base pipeline.** A screenshot self-check at 1280 px, or a check that every tab or nav control is hit-testable (`elementFromPoint` returns it), shows the tab strip under the header. This is generic, not Carbon guidance.
- **shadcn C1 r01 B3 (b): yes, the base pipeline.** The brief asks the question in words ("what do I still owe you?"). A self-check against the visible brief ("for each question a person asks in the brief, find the one figure on screen that answers it") is enough. Domain-rules' "owed per client" is withheld context, but the brief alone already names the job.

So this shakedown says the next registered change belongs in the base pipeline (a render and interaction smoke check, plus a brief self-check). It should go in before another shakedown, and test v1.3 should be validated alongside it.
