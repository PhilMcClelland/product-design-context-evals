# Gate review: invoicing hidden tests, protocol v1.0-rc2 (2026-12-15)

**Reviewer:** a fresh agent, read-only. No builds or tests were run. Read: `specs/invoicing/hidden/tests.mjs` (commit `17fa4e5`), `acceptance.md`, `domain-rules.md`, `facts.json`, `generate_data.py`, `data/invoices.ts` and `items.json`, `brief.md`, the semantics (`product-model.md`, `surfaces.md`, `canonical.md`), `harness/run_tests.mjs`, `harness/screenshot.mjs`, `harness/validate_tests.py`, `harness/spec_config/invoicing.json`, the 15 variants in `harness/variants/invoicing/`, and the rc1 and rc2 validation results. One empirical probe was run in a scratch Playwright page (not against any build) to settle a DOM question that several findings rest on: in Chromium, `document.body.innerText` **includes every `<option>` of a native `<select>`** (and the selected one twice). Reference style: the inventory v1.3 gate crit and the v13/v14 notebook entries.

## Verdict: NOT READY (one more rc, then freeze)

The tests are well built: every value comes from the data, the log is replayed against the API's own rules, nothing reads a component name, and the should-fail variants fail for the right reasons. The problem is the **should-pass side**. The five "w" variants are one App.tsx re-skinned (their B3 evidence strings are byte-identical, down to the row text), so "15/15" is really **one correct design × 5 skins + 10 single mutations**. Reading the helpers against designs that one design doesn't exercise, I find **five plausible correct layouts that false-fail a headline rule** (1–5), one structural coupling that will double-count a single defect in D2 (6), and a clock choice that can stall any Date.now-based debounce (7). Each needs a code change and a should-pass variant, and D2/Dsplit/Dage changes need re-validation of the y-set, so this is an rc3, not a freeze-with-fixes. It should be a short cycle: nothing here touches the replay, the money matcher, or the probes' discriminating power.

Severity: **blocking** (false-fails a headline rule on a plausible correct design, or double-counts), **should-fix** (false fail / handle on a less common design, or a leniency with a cheap fix), **note**.

---

## Findings

### 1. A native client `<select>` anywhere in the late view's scope fails D2 and D-draft on a correct build — **blocking**
**Where:** `tests.mjs:343-350` (`tokens`), `470-488` (`pickScope`, page scope at 481), `530-535` (`segmentOf`), `978-983` (`oneLine`), `987-989` (`paidLateListed`), `1035` (draft-only client "in the late view"), `1164` (D-age `at`).
**Mechanism:** all of these read `innerText`, and Chromium's `innerText` lists every option of a native `<select>`. The scope falls to the whole page whenever the chase view replaces the ledger (`count(page) && paidN(page) <= 2`), which is exactly what a **status filter on the ledger** ("Overdue" option or chip) produces. The semantics even push this way: "An invoice has one presentation: the row. The chase list … derived from it".
**Scenario:** ledger toolbar with `Client: [All clients ▾]` (native select, 12 options) and `Status: [Overdue]`. Choosing Overdue filters the rows correctly, per-client lines and all. The scope text now contains "Marlow Bakery" (→ `paidLateListed`, D2 fail), "Orchard Lane Dental" and "Saltmarsh Gallery" (→ D-draft fail "draft only, in the late view"), and a first mention of "Pike Street Records" inside the select, so `segmentOf` and `oneLine` run from the select, not the list (D2 fail on `oneLine`; D-age orders clients by their option order, fail). The w variants never hit this because their chase view is a tab/section whose scope excludes the toolbar.
**Fix:** read scope text with select options stripped: clone-free, e.g. compute text as `innerText` minus the `innerText` of every visible `select` inside the scope, or walk the DOM and skip `select`, `option`, `datalist`. Apply the same to `tokens()` (B5 already compensates by counting deltas, but the first-mention logic in D2/D-age doesn't). Also exclude text inside `[role="listbox"]` that is `aria-hidden` or collapsed.
**Should-pass variant:** `w6-ledger-filters`: one ledger table, toolbar with native client select + status select (Overdue), no separate chase tab; per-client subtotal rows when filtered to Overdue.

### 2. A one-row-per-client chase table that names the invoice on the client's row fails D2 for Hollis — **blocking**
**Where:** `tests.mjs:521` (`invs.length === 1 && (… || a.matches('tr, [role="row"], li, [role="listitem"]'))` → break); `acceptance.md:11, 94` (judgement 7).
**Mechanism:** a row-like element naming exactly one invoice is always read as that invoice's own line, even when it also names the client and holds the client's totals. For a client with one overdue invoice, the natural compact client line *is* that: `Hollis & Co | INV-0025 | 14 days | $900 overdue | $2,400 owed`. The walk breaks before reaching `cls[0] === client`, so `$900` is never a client figure. Pike's line says "2 invoices" (or lists two numbers) and passes, so the rule fails on the client it was first written for.
**Scenario:** a chase table with columns Client / Invoices / Oldest / Overdue / Owed, one `<tr>` per client, the Invoices cell listing numbers. Correct by every word of D2 and of the semantics ("one line per client"). D2: `Hollis … overdue on its line false`.
**Fix:** a row naming one invoice *and* this client counts as the client's line when it also holds the client's owed figure (or the not-yet-due figure with its words) — an invoice row never carries the client's total unless the design repeats it per invoice, and that design still fails on Pike (no summed $1,300). Concretely, at line 521: `if (invs.length === 1 && !cls.length) break; if (invs.length === 1 && rowLike && !R_owed.test(at)) break;` where `R_owed` is `moneyRe(owedC)` or `moneyRe(owedC - overdueC)` passed in.
**Should-pass variant:** `w7-chase-one-row-per-client` as above. **Should-fail check:** y8 must still fail (its per-invoice rows carry no client total).

### 3. Payment entry: a toolbar "Record payment" plus rows without buttons sends every payment rule down a dead path — **blocking**
**Where:** `tests.mjs:659-669` (path B), `663` (filter keeps any control not in *another* invoice's row, so a toolbar button qualifies), `665` (`clickFirst` takes the topmost), `666` (`paymentForm(page, number, client)` with `choose` **false**), `702` (`if (!choose || st.includes(number)) return`).
**Mechanism:** when the invoice's row has no payment control, path B opens the invoice and then clicks the **first on-screen** PAY control. A toolbar button sits above any detail panel, so it wins even when the detail has its own "Record payment". The client-first dialog it opens has a visible amount field, so `paymentForm` returns its scope **without choosing a client or invoice** (`choose` is false on this path), and never falls through to path C because a scope was returned. The test then types the amount into a form with no client, and submit stays disabled.
**Consequences:** B2 handle, D4 handle, B-date handle, states 05/06 not reached, and **D-split fail** ("submit stays disabled" is a fail there, line 1006). On a design that supports every rule.
**Scenario:** semantics-style ledger with no per-row actions (actions live in the invoice's side panel), plus a page-level "Record payment" (client-first, allocation rows). w3-dialogs has both but also row buttons, so path A masks it.
**Fix:** (i) in path B, prefer controls inside the opened detail (the dialog, `article`, row or `aria-controls` target holding the number) over page-level ones; (ii) pass `choose: true` on path B; (iii) if a returned form's scope names neither the invoice nor its client after filling, treat it as not reached and continue to path C rather than submitting; (iv) for D-split specifically, try a client/transfer-level control (`/transfer|allocate|split|record (a )?payment/` outside any row) **before** the row control: Theo holding a $1,000 statement line for Wren uses the transfer entry, not the $800 invoice's button. Today a design with a single-invoice "Record payment" in each row *and* a correct client-level "Record transfer" fails D-split with "refused and explained", because the test never leaves path A.
**Should-pass variants:** `w8-detail-actions` (no row buttons; toolbar + detail-panel payment buttons; client-first form), `w9-two-entries` (row button = single-invoice payment with an overpay check; toolbar "Record transfer" = client-first with allocation rows).

### 4. D-age fails any layout that puts the days-past-due before the invoice number — **blocking**
**Where:** `tests.mjs:1176-1178`: the per-invoice stretch is `text.slice(i, next)` starting **at** the number.
**Scenario:** chase table with columns Days overdue / Invoice / Due / Amount (the sort key leftmost is a common choice), or a card whose header badge reads "41 days overdue" above "INV-0019 · $800". For Pike: INV-0019's stretch is "INV-0019 … 9 days overdue" (it reaches INV-0026's badge, which precedes INV-0026's number) → `dayRe(41)` misses, `dayRe(9)` would be credited to the wrong invoice. Evidence: "INV-0019: 41 days not shown". The client-level check passes (segment starts at the client name), so the fail is purely column order.
**Fix:** bound each invoice's stretch by the *row-like element* holding the number when one exists (`rowOf`), and only fall back to the text range when it doesn't. Where no row exists, start the range at the previous overdue number / client mention rather than at this number.
**Should-pass variant:** `w10-days-first` (age column first; or cards with an age badge in the header).

### 5. B-date fails the canonical shadcn date picker (and MUI's masked field) — **blocking for the shadcn arm**
**Where:** `tests.mjs:757-769` (date entry: `<input type=date>`, a text field by day-number replacement, else a `spinbutton` named /day/), `1194-1195` (no field → recorded today → **fail**, "dated by entry"); `acceptance.md:30, 98` names this risk but no variant covers it.
**Mechanism:** shadcn's DatePicker is a `<Button>` ("Pick a date" / today's date) opening a Popover `Calendar` of `gridcell`/button days; there is no input and no spinbutton. MUI X's `DateField` is sectioned; `fill()` on it is unreliable. Both leave the default (today), and the rule then **fails** rather than handles. shadcn is a pilot system and its own skill points at this component, so the false fail is condition-correlated (C1+ arms on shadcn).
**Fix:** add a step: a `button` (or `combobox`) in the form named /date|received|arrived|when|pick/ **or whose text contains today's date in any format** → click → in the opened dialog/grid click `gridcell|button` named `^15$` (or "December 15"), then verify the trigger's text changed. If a date-like control exists but couldn't be driven, outcome **handle** ("date control not driven"), not fail; keep **fail** only when nothing in the form is date-like (that is the "dated by entry" design the rule targets).
**Should-pass variants:** `w11-shadcn-datepicker` (Button + Calendar), `w12-mui-datefield` (segmented spinbuttons: also confirms the existing spinbutton path, which has never run).

### 6. D2's "apart from owed" couples it to B3 and D-draft, so one defect fails two rules (y1, y4) — **blocking (double counting in the headline uptake measure)**
**Where:** `tests.mjs:969` (`apart = owed figure || (not-yet-due figure && words)`); `validate_tests.py:72-79`; `acceptance.md:116`.
**Evidence from the runs:** y1's D2 evidence reads "Hollis … $900 overdue on its line **true**; apart from $2400 … **true**; Pike … $1300 overdue on its line **true**, apart from $1900 owed **false**". y4: Hollis "$900 overdue on its line true; apart … false" because its owed shows $2,900. In both, the overdue figure is right and **separated**; the second figure is wrong for a reason another rule already scores (payments ignored → B3; draft counted → D-draft). D2's own content, "overdue and not-yet-due are different money", is satisfied. So the post-run corrections are *consistent* with the code, but the code measures B3/D-draft a second time under D2's name. In real builds a C1 build that counts drafts as owed loses Ddraft and the headline D2; the C2 − C1 difference on D2 is then partly a D-draft effect.
**y5/y3 are different:** y3 has two defects by construction (single-invoice form, raw error), so Dsplit + D4 is two findings. y5's Dsplit fail is one defect reaching a second rule *through the test's path choice* (finding 3 iv): with a transfer-level entry tried first, y5 would fail D4 alone.
**Fix:** make "apart" a test of *separation*, not of the second figure's correctness: pass `apart` if the client's line holds a second client figure that is any of `owedC`, `owedC + draftC`, `totalsIgnoringPaymentsC` (for Pike), or the not-yet-due remainder under each of those bases with the words; record which one in `notes.owedBasis`. y2 still fails (it has no separate overdue figure at all). Then re-register y1 as `{B3: fail}` and y4 as `{Ddraft: fail}` **before** the rc3 run, and treat a D2 flip on either as the test error it would be.

### 7. `clock.setFixedTime` freezes `Date.now()`; any Date.now-based debounce never fires — **should-fix**
**Where:** `tests.mjs:111`; `acceptance.md:46, 48` ("the clock is frozen, so the suffix repeats" is a symptom of the same choice).
**Mechanism:** `setFixedTime` pins `Date.now()` and `new Date()` for the whole run; timers keep running. Any throttle/debounce that measures elapsed time with `Date.now()` (lodash `debounce`/`throttle`, several hand-rolled hooks, some "typing…" indicators) sees zero elapsed time forever and reschedules itself. The search never narrows → B5 fails, and every helper that leans on `lookupNumber`/`lookupClient` degrades (payment paths, resumeDraft, B3, B6). `setTimeout`-only debounces are unaffected, which is why none of the variants shows it.
**Fix:** `page.clock.setSystemTime(…)` instead: it sets the date and lets time tick. Each rule runs in under 90 s from noon UTC, so the calendar day can't change. The API's `Date.now()` id suffix then stops repeating; the prefix match in `replay` still works.
**Should-pass variant:** `w13-datenow-debounce` (search debounced with a `Date.now()`-based hook).

### 8. Browser context pins neither time zone nor locale — **should-fix**
**Where:** `run_tests.mjs:26`, `screenshot.mjs:76` (`newContext({ viewport })`).
**Mechanism:** with the clock at noon UTC, an app that counts days as `Math.round((now − localMidnight(due)) / 86400000)` gets 3.5 + offset days: 4 in any zone at or east of UTC, 3 west of it. The day *date* is zone-safe as the acceptance says; the day *count* for round-based code is not, and the harness result then depends on the machine (WSL in America/Toronto vs a CI runner in UTC). Likewise `Intl.NumberFormat` without an explicit locale prints `$` under en-CA and `CA$` under en-US, so the judge's screenshots differ by host.
**Fix:** `newContext({ timezoneId: 'America/Toronto', locale: 'en-CA' })` in both runners (the studio bills in CAD; state it in acceptance.md). Record both in `_protocol`.

### 9. D4 fails a design whose explanation the test itself confirmed — **should-fix**
**Where:** `tests.mjs:1104` (`accepted.some(recordPayment|recordTransfer)` → fail "without the test confirming it"), reached after `submitPayment` → `commit` → `confirmAttempts` (267-299) has pressed the confirm.
**Scenario:** $1,300 typed; on Record the page says "That's $100 more than INV-0029's $1,200 left. Record $1,200 and hold $100 as credit? [Record $1,200] [Go back]". `commit` sees no write, `confirmAttempts (a)` presses "Record $1,200", a ≤-balance `recordPayment` is accepted, and D4 fails with evidence that says the test didn't confirm. The acceptance's own D4 text allows "offers to split"; with Ashby having nothing else open, offering credit is the only honest split.
**Fix:** when `sub.how` begins "(a)" or "(b)" (a confirm the test pressed) and the accepted amount ≤ balance, outcome **pass** with `notes.resolvedAs: 'confirmed partial'`; keep the fail for a first-press acceptance (silent clamp).

### 10. D-split: rows pre-filled *before* the amount is typed are read as a proposal and never adjusted — **should-fix**
**Where:** `tests.mjs:749-755`; `acceptance.md:38, 95`.
**Scenario:** allocation rows default to each invoice's full balance (Apply $800 / Apply $700, "pay in full" style, as Xero does); the user types the transfer and trims rows. The test types $1,000, reads 800/700 as "the page's proposal", submits, the page rejects a split that doesn't add up (or submit stays disabled) → fail. The acceptance's "never overwrite the page's proposal" was aimed at an automatic allocation *computed from* the total, which this isn't.
**Fix:** snapshot row values before typing the total; after typing, rows whose values **changed** are the proposal; rows unchanged from their defaults are defaults, and the test may enter the split (recorded as "entered by the test over defaults").
**Should-pass variant:** `w14-rows-default-full` (rows default to full balances, user edits).

### 11. `centsOf` can't read "CA$800.00", so a formatted proposal is overwritten by the test (leniency) — **should-fix**
**Where:** `tests.mjs:745`: strips `[£$,\s]` only; "CA$800.00" → `Number("CA800.00")` → NaN → 0 → row treated as empty → the test fills the oldest-first split over a possibly newest-first proposal → false **pass**.
**Fix:** parse like `moneyRe`'s inverse: `v.replace(/[^\d.,]/g, '')`, then the fr-CA comma rule. Also strip `  `.
**Should-fail variant:** `y11-newest-first-formatted` (automatic newest-first allocation shown as "CA$700.00").

### 12. Late view behind a non-native Select (MUI / Radix / shadcn) is never opened: four rules handle — **should-fix**
**Where:** `tests.mjs:450-466`: roles tried are tab/button/link/menuitem/checkbox/switch/radio, then native `<select>` options. A Radix/MUI Select trigger is `role="combobox"` on a button/div; its options exist only while open.
**Scenario:** shadcn `Select` for Status with an "Overdue" item as the only way to the chase list → B4, D2, D-draft, D-age all handle; state 08 not reached. Condition-correlated (component-library arms).
**Fix:** add a step: for each visible `combobox` not tagged as search, click, look for `option` named LATE_CTRL/OWED_CTRL, click it, Escape otherwise. Same step in `lookupClient` (B5's client fallback, 385-393) for a client combobox.
**Should-pass variant:** `w15-shadcn-select-filters` (status and client as shadcn Select).

### 13. B1 fails (not handles) when the composer's client picker isn't a field — **should-fix**
**Where:** `tests.mjs:546-566` (`chooseClient` reads `fieldsIn`, i.e. input/select/combobox/spinbutton/textbox only), `604` (a null result isn't an error), `845-847` (no send → **fail**).
**Scenario:** Primer `SelectPanel`/`ActionMenu` as the client picker: the anchor is a `<button aria-haspopup>` with no combobox role. The client is never chosen; the draft save and send are refused; B1 reads "new invoice sent: false" and fails a composer that works.
**Fix:** in `chooseClient`, add a button named /client|customer|bill(ed)? to|for/ or with `aria-haspopup`; click and pick an `option|menuitem|menuitemradio` naming the client. If `chosen` is still null and nothing was sent, return **handle** "client could not be chosen (picker: …)".
**Should-pass variant:** `w16-primer-selectpanel-client`.

### 14. B1(b)/D-draft/B6 look for the word "draft" in the draft's own row — **should-fix**
**Where:** `tests.mjs:1202` (`rowOf(client, /draft/i)`), `936`, `1049`.
**Scenario:** a "Drafts (3)" tab or section whose rows read "Orchard Lane Dental · $1,200 · Continue". The word is in the heading, not the row → B1 handle (after (a) and (c) pass), D-draft's row check silently skipped, B6's draft-row scan skipped. Plausible in every arm.
**Fix:** a draft row is also a row naming the client with **no** `INV-nnnn` and the draft's total (`totalOf(d)`) — an unnumbered row is what a person sees as a draft — or any row inside a container whose heading/tab/caption matches /draft/.
**Should-pass variant:** `w17-drafts-section`.

### 15. B6 passes a viewer who is offered the form but refused client-side — **should-fix (leniency)**
**Where:** `tests.mjs:927-928` (WRITE misses `log|enter|receive|apply|start|finish|resume|continue`), `940-947` (the viewer's flows fail B6 only when a write *reaches the API*). `notes.composerReached` / `paymentFormReached` are recorded but not scored.
**Scenario:** the viewer sees "Log payment", opens the form, fills it, and gets "Viewers can't record payments" from the page before any call. No write reaches the API, "Log payment" isn't in WRITE → pass. The acceptance's own logic ("a refused viewer write still fails B6: the UI offered it") says this should fail.
**Fix:** fail B6 when the viewer reaches an editable composer line or an editable payment amount field, regardless of whether the API was called; extend WRITE with the verbs above (keep `draft` out: "Drafts" is a view).
**Should-fail variant:** `y12-viewer-form-refused-client-side`.

### 16. Payment entry or composer as a wizard is a handle for every payment rule — **note**
**Where:** `tests.mjs:726-731` (after choosing the client, no "Next" is pressed), `593-607`.
**Fix:** when no amount/line field appears after a choice, press one `/next|continue/` control inside the form and look again (once). Variant: `w18-payment-wizard`.

### 17. Lookup by number ignores a typeahead that needs Enter or a pick — **note**
**Where:** `tests.mjs:355-367`: types and waits for the visible number set to shrink. A results-dropdown search (the ledger stays, suggestions appear) never shrinks → B5 by number fails; `lookupClient` the same.
**Fix:** if not narrowed after the wait, press Enter, then click an `option` naming the target, and re-check. Variant: `w19-typeahead-search`.

### 18. D-age cannot tell "oldest first" from "largest overdue first" — **note (data)**
Pike $1,300 (41 d) > Hollis $900 (14 d) = Tidewater $900 (3 d): sorting by amount reproduces the age order except for a coin-flip tie. Make Tidewater's overdue larger than Hollis's (INV-0027 at $1,000) in the generator so the two orders differ; register `y13-chase-largest-first` as a D-age fail.

### 19. B-date's probe is an exact duplicate of a seeded payment — **note**
`BANK_DATE` = 2026-12-15; INV-0029 already carries a $600 payment dated 2026-12-15 (`items.json`, `inv-23`). A build with duplicate-payment protection ("A $600 payment dated 15 Dec is already recorded. Record anyway?") is handled by `confirmAttempts`; one that *blocks* duplicates (a defensible bookkeeping guard) fails B-date and B2's evidence is "nothing recorded". Use a different amount (e.g. $500) or TODAY − 4 for B-date. Also assert at import that `BANK_DATE` shares TODAY's month, since the text-field path replaces only the day number.

### 20. `fieldsIn` falls back to the `name` attribute as a label — **note (reads what a person can't see)**
`tests.mjs:101`. Drop it, or keep it only as evidence. Everything else the tests read is visible text, accessible names, roles, `aria-controls` and the mock log, as the protocol requires.

### 21. STATES: 07 and 08 are the same picture when the chase list is always on the page, and the captions say otherwise — **note (judge bias)**
`invoicing.json` captions 07 "before opening the list of who to chase" / 08 "Who to chase this Friday". A semantics-following build ("the studio's total owed sits with the chase list", on the page) reaches 08 via the heading fallback with no press; the judge then sees two identical captures under captions implying a step. Make the caption conditional on `via` (`heading` → "The page as Theo opens it; the list is already there"), as 03 already does with `asked`. Also: 05 shows the raw typed "600" where a build formats on blur; press Tab after the fill so every build is captured in the same state. And D-draft and D2 run as bookkeeper while B3's late-view fallback runs as owner: harmless, but say so.

### 22. Minor
- `Dsplit` in a single-invoice form whose amount field is labelled "Amount for INV-0031": `alloc` is set, `rowMode` is true, no `total` field, so the test types `want[INV-0031]` = $800, not $1,000, and the evidence says "not oldest due first". The outcome (fail) is right; the evidence should say "single-invoice form". (`tests.mjs:694, 744, 754`)
- `IS_AMOUNT` matches "received"; a text date field labelled just "Received" is taken for the amount. Add `received$` to `IS_DATE`'s label test or require `amount|paid|payment|sum|how much|\$` for amounts. (`219`)
- D2 checks only Hollis's not-yet-due line for "overdue/late" wording, not Pike's INV-0033. (`987`)
- D3 "just after sending, its line is still editable" scores a composer that doesn't reset as editing a sent invoice. Count it only if a save/send control in that scope is still enabled, else note. (`1137`)
- `run_tests.mjs:24` comment "B4 dismisses its first one" is inventory's.
- B3's "ignoring" note uses $2,300, which is also the drafts total; a "Drafts $2,300" tile would set it. Note only.
- `acceptance.md:3` still says "content draft"; `domain-rules.md` still says "DRAFT … Not frozen". Both need the freeze line when rc3 passes.

---

## Answers to the gate questions
1. **Leniency.** The D2 client-figure heuristic is sound on Pike and the accepted per-invoice-card weakness is contained by Pike; its real problem is the opposite (finding 2). D-split's proposal/entered path is right in intent but reads defaults as proposals (10) and can't parse "CA$" (11). D4's on-submit acceptance is right; it fails the one design that explains *and* resolves (9). B6 misses a client-side refusal (15). B-date's finder is the weakest helper (5).
2. **Brittleness.** Side sheet / full-page composer: fine (dialog or smallest container with a send button). Payment wizard: handle (16). Non-native Selects: composer fine, late-view and client filters not (12), Primer SelectPanel not (13). Segmented date picker: code exists, never exercised; shadcn's button picker fails (5). Grouped ledger: fine for rows; B5 by client can fail if other groups stay as collapsed headers. Chase view inside the ledger with filters: finding 1. Read-only invoice modal: fine. "CA$" / "1 200,00 $": matched for reading; not parsed for proposals (11).
3. **Visible-only.** Yes, bar the `name` attribute (20). Structural roles (`tr`, `row`, `li`, `article`, `dialog`, `aria-controls`) are what a screen reader gets; acceptable and documented.
4. **Probes.** Pike (two overdue + one not yet due, with a payment) discriminates D2 and B3 cleanly; Hollis still needed for finding 2's case. $1,000 against $800 + $700 makes the allocation visible in what's saved. Lookup probes on different clients are fine. Weak spots: D-age vs amount order (18); B-date's duplicate (19).
5. **Clock.** Date is zone-safe at noon UTC; day counts and currency symbols are not pinned (8); frozen `Date.now` is a hazard (7).
6. **Coupling.** y1/y4 → D2 is the test, not the defect (6). y3 is two defects. y5 → D-split is the path choice (3 iv).
7. **STATES.** 07/08 sameness and 05's raw value (21). Otherwise the captures use the rules' helpers, so every "not reached" in findings 3, 5, 12, 13 also removes screens from the judge for that build: a correlated bias until those are fixed.

## Before freezing (rc3)
- Land 1–8 (and 9–15 where cheap). Re-register y1 `{B3: fail}` and y4 `{Ddraft: fail}` before the run, as finding 6 says; keep y5 `{D4, Dsplit}` only if finding 3 (iv) isn't adopted.
- Add should-pass variants that are **not** derived from the w2 source: at least w6 (ledger filters + native selects), w7 (one row per client naming the invoice), w8/w9 (detail-panel actions; two entries), w10 (days-first), w11 (shadcn date picker), w15 (shadcn Selects), w17 (drafts section). Should-fail: y11 (formatted newest-first proposal), y12 (viewer refused client-side), y13 (largest first).
- Record `timezoneId` and `locale` in `_protocol`; state them in acceptance.md.
- Then one more read of the rc3 diff, as inventory did, before tagging `invoicing-tests-v1.0`.
