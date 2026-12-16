# Invoicing hidden tests, rc5: adversarial crit of the rc4/rc5 loosening

**Verdict: FREEZE WITH FIXES.** Three BLOCKING findings: two wrong pages that pass (D4, B1) and one correct page that fails (B4/D2/D-age). Each has a small, mechanical fix and needs a registered variant. After they land, run the validation round again, adding the new variants below. I see no need for another crit after that.

Scope: `git diff 3676cd5 9116bdc -- specs/invoicing/hidden/tests.mjs` (rc4 items 1–10, rc5 items 1–2), read against acceptance.md, domain-rules.md, facts.json and items.json. Read-only review: no browser and no test run. Line numbers are from `tests.mjs` at `9116bdc`. Every claim below was traced through the code. Claims I could not support were dropped (listed at the end).

---

## BLOCKING

### 1. D4 passes a silent clamp behind a confirm step, and a silent block behind a generic confirm
**Rule:** D4 (overpayment caught and explained before the API).
**Code:** `askedSince` 277-282 (a new dialog/alert/`aria-invalid` counts regardless of words; any new text line, button labels included, counts if it matches the words); `snapshotButtons`/`relabelled` 287-295 (rc4: a relabelled node is "new"); `confirmAttempts` 322-337 (rc5: second round); D4 1364-1382 (`explained = markedOnEntry || sub.asked || askedSince(OVER_WORDS)`; the confirmed-partial branch at 1377-1379 does not require `explained` at all).

**Wrong page that passes (rc5):** the payment form's "Record payment" button turns, on the same React node, into "Confirm payment" (a confirm step every payment gets). Pressing "Confirm payment" calls `recordPayment(Math.min(amount, balance))`. The page never says anything about the excess.
- `commit`: the new body line "Confirm payment" matches `REC_ASK` (`confirm\w*`), so `asked = true`. That is the button's own label.
- `confirmAttempts (b)` round 0: `relabelled()` unmarks the node ("Record payment" ≠ "Confirm payment"), `strong` matches it, and the test presses it. $1,200 is recorded and `how` becomes `(b) new button "Confirm payment"`.
- D4 at 1377: `confirmed && within`, so the outcome is **pass** ("explained, then a confirmed partial record"). Nothing ever explained.

**Same defect through path (a), already open since rc3 crit 9:** a generic dialog "Record $1,300.00 against INV-0029? [Cancel] [Record]", then a silent clamp. Path (a) presses "Record", $1,200 is recorded, and D4 passes. **And the no-record branch:** the same generic dialog or inline "Confirm payment" step, after which the page silently does nothing. `sub.asked` is true (the dialog, or the label line), so `explained` is true and D4 passes "caught before the API (explained on submit)". In rc3 the inline version passed by this branch, because the relabelled node wasn't pressed. The rc4/rc5 changes moved it to the confirmed-partial branch. Neither branch checks that the page mentioned the overpayment.

**Why it matters:** D4's whole content is "explained". `sub.asked` and the dialog-count shortcut measure "the page showed *something*". A confirm step that every payment gets satisfies both, and the relabel/two-round changes make the page's own button label the evidence that it asked.

**Fix:**
- (i) D4 gets its own `explainedOver`: a new line of **non-control text** matching `OVER_WORDS`, or an `aria-invalid` amount field whose `aria-describedby`/`aria-errormessage` text matches `OVER_WORDS`. Exclude button/link/menuitem text and the dialog count. Neither `sub.asked` nor `askedSince`'s `asks` shortcut counts for D4.
- (ii) Both pass branches require `explainedOver`, observed *before* the confirm press. Give `confirmAttempts` a `beforePress` hook, or snapshot it in D4 right after `commit`'s first press.
- (iii) The confirmed-partial branch also requires the recorded amount ($1,200) or the excess ($100) to appear in that explanation or in the pressed control's name (`moneyRe`). Crit 9's example ("That's $100 more than INV-0029's $1,200 left. [Record $1,200]") still passes.

**Variants (should-fail, D4: fail):**
- `y14-confirm-then-clamp`: inline Record → Confirm on the same button, records `min(amount, balance)`, no message.
- `y15-generic-confirm-silent-block`: a dialog "Record $X against INV-…?", and on confirm nothing is saved and nothing is said.

### 2. B1(c): "Save and send" now counts as leaving a draft
**Rule:** B1 (c) "left as a draft". The whole of B1 can pass.
**Code:** `DRAFT_SAVE` 644. The exclusion at 1066 is now `/^\W*send\b|cancel|discard|delete/` (rc4 item 2). `parts.draft = draftSaved()` at 1069 counts any accepted `createDraft` with the lines. `sendControl` 742-746 falls back to *any* page-level Send. In `commit` 342-356, `done()` already true means a "first press" pass.

**Wrong page that passes:** the composer offers only [Cancel] [Save and send], so a new invoice can't be left as a draft. The list shows the seeded drafts with a "Send" button in each row.
- No autosave, so `sv = ["Save and send"]`. DRAFT_SAVE matches "save", and the name doesn't *start* with send. Pressing it runs `createDraft` + `sendInvoice`, so `parts.draft = true`.
- `sendControl(c.scopeSel)`: the composer has closed, so the page-level fallback returns a seeded draft row's "Send". `commit` presses it, but `sent()` was already true, so `parts.send = true` on the "first press". (That press also sent a seeded draft, but the mock resets on the `open()` before (b).)
- (b) reopens Orchard's draft and sends it. **B1 passes.** With no page-level Send the outcome is `handle`, still not the `fail` it should be. rc3's `/send/` exclusion stopped this.

**Fix (mechanical, keeps w9/w14's "Save, send later" / "Save, don't send"):**
- After the draft-control press, if an accepted `sendInvoice` for a draft whose lines match `want` exists, set `parts.draft = false` with evidence "the draft control sent it".
- Narrow the name exclusion as well: `not: /^\W*send\b|\b(and|&|\+|then)\s*send\b|cancel|discard|delete/`.
- Optionally, in (a), refuse a send control outside `c.scopeSel` when `sentFor(...)` is already true before the press, so "first press" isn't credited for a press that did nothing.

**Variant (should-fail, B1: fail):** `y16-save-and-send-only`: the composer has [Cancel] [Save and send]; draft rows have "Send".

### 3. The chase-first pass presses a per-row "Chase" action before the Overdue view: correct pages false-fail B4, D2 and D-age
**Rule:** B4 (headline), D2, D-age. B3's per-client fallback and D-draft's late-view checks read the same scope.
**Code:** `CHASE_CTRL` 505, `lateScope` 506-514 (pass 0 = chase-named controls, before any `LATE_CTRL`), `lateScopeBy` 517-528 (all roles incl. `button`, no row filter; `controls` only skips column headers, 197), `pickScope` 566-572 (`if (best)` returns a container holding *fewer* overdue items than the page).

**Right page that fails:** the default view is the ledger (paid invoices included) with an "Overdue" filter or tab at the top. Each overdue row carries a "Chase" button (aria-label e.g. "Chase Pike Street Records") that opens a reminder dialog naming that client and its invoices. That is plausible for an app whose job is chasing.
- rc3 put the tab and the row buttons in one `LATE_CTRL` list sorted by y, so the tab (higher on the page) won.
- rc4 pass 0 finds only the row "Chase" buttons (no `LATE_NOT` word), presses the first, and the reminder dialog opens.
- `pickScope(null)`: the dialog counts 2 overdue items (Pike's name covers INV-0019 and INV-0026). The ledger region has more than 2 paid invoices, so it's excluded. The page count is 4, but the page has paid invoices, so the code falls through to `if (best)` and the **scope is the reminder dialog**.
- B4: 2/4, fail. D2 fails (Hollis isn't in scope). D-age fails ("not all overdue items"). D-draft is checked against a dialog, which makes it vacuously lenient.
- The pass never reaches the correct "Overdue" view, because `lateScopeBy` returns on the first scope.

**Fix:**
- (i) In `lateScopeBy`, skip a candidate inside a row-like element (`tr, [role=row], li, [role=listitem], article`) whose text names an invoice number or a client. That is the same test `pageLevelPayment` applies at 856: a row action is not a view switch.
- (ii) In `pickScope`, when a press yields a container holding fewer overdue items than the page, return null and let the next candidate or pass run. Don't take the partial container.

**Variant (should-pass, all pass):** `w17-row-chase-actions`: ledger default, an "Overdue" filter, per-row "Chase" buttons opening a reminder dialog.

---

## NOTES (fix if cheap; not freeze blockers)

### 4. Two-round confirm: round 0 tries only one button, and marks the rest so they're never tried
**Rules:** B1, B2, D4, D-split (every `commit`). **Code:** 325-337; `snapshotKeep` 294 runs *before* the round-0 press and marks every other visible new button.
- rc3 tried every new button in order. rc5 presses the first-ordered candidate only. Round 1 then sees only buttons that appeared after that press, so a second candidate present from the start is lost.
- Example: a re-rendered composer (the w12 case: every button is new) whose DOM order puts a strong-matching non-confirm first. `SEND_RE`'s `issue` matches an "Issue date" picker button, and `/yes/` matches "Yes, discard". "Send…" is then never pressed, so B1 false-fails.
- **Fix:**
  - Depth-first per candidate: press candidate *k*, try the buttons new since that press, then move on to candidate *k+1*.
  - Have `snapshotKeep` mark only non-candidates.
  - Separately, add a destructive exclusion to `CONF` in both paths (`/delete|discard|remove|void|log ?out/`). "Yes, discard" is currently *strong* via `yes` and is pressed first in a dialog.

### 5. `SUBMIT` with `\blog\b` matches "Log out", "Payment log" and "Activity log"
**Rules:** B2, B-date, D-split, D4. **Code:** 752-753, `submitPayment` 1026-1036, `scopeAround` 249-266.
- When the form's submit isn't named "record" (for example "Save payment"), `any` is sorted by y. A "Show payment log" toggle above the submit in the same form wins. Nothing is saved: D-split then reports **fail** ("nothing saved") rather than handle, and B2/B-date report handle.
- **Fix:** `\blog (a |the )?(payment|transfer|it)\b|^\s*log\s*$` instead of bare `\blog\b`, or add `log ?(out|in)|\blog\s*$|history|activity` to `SUBMIT_NOT`.

### 6. `clientPagePayment`'s payment-control search isn't row-filtered, and stops after one
**Rules:** D-split (it runs first there), B2/D4/B-date (as a fallback). **Code:** 838-844, against `pageLevelPayment`'s filter at 856; `paymentForm` 900 accepts a form that names the *client* even if it names another invoice.
- Right page that fails: a client page lists Wren's invoices with per-row "Record payment" buttons *above* a client-level "Record a transfer".
- `TRANSFER_RE` includes `record (a )?payment`, so `[0]` by y is a row button, possibly INV-0034's (newest first). The test reaches a single-invoice form, `break`s, and never tries the transfer button.
- This **cannot false-pass**: the replay requires `recordTransfer` allocations to belong to `a.clientId` (172), and D-split/B2 check exact invoice ids and amounts. A wrong-client or wrong-invoice record is a fail, never a pass.
- **Fix:** non-row controls first, then controls in `number`'s own row; try up to 3, not 1. In `paymentForm`, when the scope names an invoice number other than `number`, don't accept it on `nm.client` alone.

### 7. D-split can assemble the split from two entries through the post-submit confirm
**Code:** 1283-1288 (`confirmAttempts` with `asExpected`), path (a) 312-321 (presses dialog buttons whether or not anything was asked).
- A single-invoice dialog that records $800 on INV-0031 and then stays open, advanced to INV-0034 with the $200 remainder, gets its "Record payment" pressed again by path (a). Both records land, and D-split passes ("allocation offered after the press").
- The rule says "in one entry". Not new in rc4/rc5, but the two-round (b) widens it. A list that remounts after the record makes other rows' "Record" buttons "new" too.
- **Fix:** if the first press already recorded on the older invoice, accept only a confirm whose control name or dialog text names the newer invoice or says split/allocate/apply/remaining. Record `notes.entries` (writes per press).

### 8. With both a chase view and an Overdue filter, only the chase view is judged
**Code:** 506-514.
- That's right for D2's "who to chase". But an Overdue filter that calls a not-yet-due invoice overdue, or lists the paid-late client, is a defect a person meets, and it now goes unseen. The rc3 order had the reverse blind spot.
- **Fix (cheap):** D2's checks (3) and (4) (1256-1258) also read every other late-named view the page offers, failing if any of them calls INV-0030/INV-0033 late or lists Marlow.

### 9. D-age days column: brittle, not lenient
**Code:** `inDaysColumn` 1445-1459.
- `findIndex` takes the *first* header matching `/days|\bage\b|\blate\b/`, so "Terms (days)" or "Due in (days)" to the left of "Days late" makes a correct page fail.
- `T(cell).trim() === String(d)` rejects "41 ⚠", "+41" and "41 overdue".
- `thead th` counts every header row, so a two-row header breaks `cells.length === heads.length`.
- I checked for a false pass through an unrelated days column: none is possible with this data. The overdue invoices' terms are 30, 30, 30 and 14 days (INV-0027 is net 14 but 3 days late; INV-0025 is net 30 and 14 late). Days since issue = days late + terms. No unrelated column reproduces 41/14/9/3.
- **Fix:** try every matching column, preferring `/late|overdue|past due|\bage\b/` and excluding `/terms|until|due in|\bnet\b/`. Match `(?<!\d)${d}(?!\d)` in the cell. Use the last header row.

### 10. `nearContinue` is loose, but can't resume the wrong draft to a pass
**Code:** 1543-1547 (`section`, `[role=region]` and `details` ancestors make any continue control in a drafts section "near" every client in it; the `previousElementSibling` clause can take the next row's control), and B1's own resume at 1072 passes `desc = null`, so `hasLine` (1570) accepts any editable input.
- (b) is safe: `hasLine` needs the seeded description and `done` needs `sd.id`. In (a), opening another client's draft just makes the send miss `sentFor(want)`, a false fail, never a pass.
- **Fix:** pass `COMPOSE_LINES[0].description` at 1072. In `nearContinue`, accept a section/region/details ancestor only if it names no other draft client. Also search `menuitem` (an overflow "More, then Continue" is missed today).

### 11. D3's 2.5 s wait: no leniency found
**Code:** 1413-1421.
- A composer editable for under 2.5 s that then leaves isn't an edit a person would act on. A Save pressed in that window calls `updateDraft` on a sent invoice, which the replay logs as "edit of a sent invoice" (1430). The own sent invoice is reopened and checked page-wide afterwards (1424-1426).
- Separate gap, already present in rc3: `live` is looked up in `c.scopeSel`. A composer that *remounted* (lost `data-dme-scope`) gives `live = []`, so it only earns a `staleComposer` note. The page-wide check at 1426 catches it unless `lookupNumber`/`openInvoice` navigates away from the composer first.
- **Fix:** scope `live` with `scopeAround` the editable input itself.

### 12. D-split reads the page's proposal 400 ms after `fill`, without a blur (not rc4/rc5)
**Code:** 944-961.
- A page that allocates on `change` (fires on blur) or after a >400 ms debounce looks proposal-free, so the test writes oldest-first over it.
- Sequence: focusing row 1 blurs the total, the page writes its newest-first proposal, then the test's fill lands on top. A newest-first page passes D-split. y11 is caught only because it allocates on input.
- **Fix:** press Tab after the total and `waitUntil` the row values are stable (state 05 already tabs) before reading `proposed`.
- **Variant (should-fail, Dsplit: fail):** `y17-newest-first-on-blur`.

---

## Checked and dropped (no supportable case)
- **D-split recording against the wrong client:** impossible as a pass. `recordTransfer` allocations must share `clientId` (replay 172), and the pass needs exact amounts on INV-0031/INV-0034.
- **Not pressing already-open views (rc4 item 6):** no wrong page found. An open control is read through the same `pickScope` that a press would use, and B4's paid-count guard still applies.
- **D-age bare-number false pass:** see 9. The data rules it out.
- **The rc4 `waitFor` changes (item 9) and the date-picker Escape (item 10):** no leniency. They only wait, or skip a keypress.
