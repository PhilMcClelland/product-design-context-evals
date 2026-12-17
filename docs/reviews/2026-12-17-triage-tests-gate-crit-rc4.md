# Triage hidden tests v1.0-rc4: gate crit (adversarial, leniency first)

**Verdict: FREEZE WITH FIXES.** Two BLOCKING findings.

1. **D2(a) still passes a state-grouped review (leniency, data).** This is the second half of rc2 crit #1. rc3's fix only covers a group that comes last. "Open" comes first in any state order, and #474 is the only urgent issue that is open.
2. **The empty-reason probe can press another outcome's button (strictness, new in rc3/rc4).** It can close a won't-do issue as done on a correct build.

Both fixes are small. Six of the seven rc2 blockers are fixed in code. The data and generator are clean. Everything else below is SHOULD FIX or doc.

Scope:
- `specs/triage/hidden/tests.mjs` at `397104a` (rc4), against the rc2 review base `87d8786`: `git diff 87d8786..HEAD` over `specs/triage/hidden`, `harness/run_tests.mjs`, `harness/screenshot.mjs` and `harness/validate_tests.py`.
- Read alongside the brief, `domain-rules.md`, `acceptance.md`, `facts.json`, `items.json` and the rc4 round (`tri-v1.0-rc4/`).
- Read-only: no browser and no test run. The data claims were checked with scripts against `items.json`.

Line numbers are in `tests.mjs` unless named.

---

## The seven rc2 blockers

| # | Fixed in code? | Where | Note |
|---|---|---|---|
| 1 D2(a) read in the smallest group | **Partly** | 1414–1422: the judge only decides which view; 1704–1707: `first` is read over `scopeRefs(rv.sel)` (the panel, heading section or page) | Owner groups with Unowned last now fail (y14 fails). **State groups still pass**: see BLOCKING A. "3 other" is now right: `listAround(…, 4)`. |
| 2 D2 tie-break data | Yes | generator: #478 added, #474 comment at 12-17 17:05Z, assert loop; load check 64–70 | Checked: number, createdAt, updatedAt and title, each way, all put #471 or #478 first. Label and studio do too. **State doesn't** (A). |
| 3 Waiting issue gone quiet | Yes | #448: waiting, Lena, last activity 11-28 (20 days); `quietButWaiting`; load check 78–83 | y16 fails D4 on it. |
| 4 D4 named only two wrong issues | Yes | 1817: `wrong` = every issue named in the quiet scope that isn't in `goneQuiet`; 80: the gone-quiet set is pinned to the seed | y17 fails. #451 (unowned, 15 days) also covers "forgot owned". |
| 5 Optional reasons | Yes, with a new strictness hole | `fillReason` probe 1019–1028; `emptyProbe` 1047–1056; `inlineFlow` probe; `optional` checked in D3 1773, D6 1869, D7 1897 | y18 fails D3, D6 and D7. The probe's own press can be wrong: see BLOCKING B. |
| 6 B6(d) coverage | Yes | 1574–1583: views reached from nav controls of any role; 1584–1598: triage view rows and panel; 1599–1607: action menu and "Edit" form; `scanEdits` reads popups (1937) | y19 fails. Small gaps in SHOULD FIX 5. |
| 7 D4 days from `today()` | Yes | 1790 `dayRe` takes `d` or `d−1`; the table-cell branch takes both | w10 passes. |

The 13 SHOULD FIX items from rc2 (8–20) are all in code as described: B1 values and never closed (1457–1460, `left` at 884, `FINISH_NOT`), `tagPre`+`snapshotButtons` right before each entry press (1220, 1270, 1302), D5 leaf rows ≤250 characters and "you", D2(b) only once urgent was chosen plus imperatives, `valueText`, D3(c) priority changes, D7 attempts from the log, D1 before/after, B5 search button, `prompt()` answers (`run_tests.mjs:32`, `screenshot.mjs:74`), ABSENT stripping comments (`run_tests.mjs:59`), B6(a) studio, B6(d) bare value names. Fragility is fixed: the slowest rule in the rc4 round is 26 s (w6 D1).

---

## BLOCKING

### A. D2(a): a review grouped or sorted by state passes with no unowned logic
- **Data:** the unclosed urgent issues are #471 (Lena, in progress), #474 (unowned, **open**) and #478 (Dev, in progress). #474 is the only one that is open.
- **Wrong builds that pass:**
  - A lead's board or grouped list "Open | In progress | Waiting", sorted by priority inside each group. The Open group comes first in the DOM, so #474 is the first issue named in the view.
  - A table sorted by "priority, then state". Checked: this sort puts 474, 471, 478, 427 first.
- **Why it matters:** the rc2 crit named "a board with a column per state" as the second wrong build under #1. acceptance's rc3 note says "a view grouped by owner or state with the unowned group last doesn't pass". But a state group is never last: Open leads every natural state order. Status columns are about as common an overview as owner groups.
- **Fix (generator, then facts and load checks):**
  - Put an urgent owned issue in #474's state on both sides of it. Re-make #478 and #471 as `open`: triaged and owned, not started. Keep their numbers, times and owners: #471's last activity must stay before #474's 17:05Z, so "updated ascending" still puts it first.
  - Every tie-break inside the Open group is then the eight that are already checked.
  - Add `state` to the tie-break keys in the generator assert and the load check (64–70), in workflow order (new < open < in_progress < waiting), each way.
  - Optional: also check "first urgent issue in #474's state group" for each key.
  - Nothing else uses #471's or #478's state: `engineerWork` is Kofi's, and both were updated within 4 days, so D4 is unaffected.
- **Variant (should fail D2):** `y20-review-by-state`: the lead's review is columns Open / In progress / Waiting, priority order inside each, no unowned logic. Triage requires an owner for urgent, so only (a) fails. Register it before the page exists.

### B. The empty-reason probe can press another action's button, such as "Mark as done", and close a won't-do issue as done
- **Code:**
  - `emptyProbe` (1047–1056) asks `finishControl` for a control while the reason is empty.
  - When the real confirm is **disabled until the reason is filled** (the right design), `finishControl` finds nothing in the dialog and nothing fresh. It then falls to its scope loop (1111): any enabled, **pre-existing** button in the issue's row or detail that matches the finish regex, isn't the entry, and has no ellipsis.
  - rc4's guard (1051) only requires the control to be inside the row, detail or a dialog, which that button is. So the probe presses it.
- **Correct build that fails:**
  - The detail has one-press "Mark as done" (or "Done", "Resolve", "Mark fixed") next to "Won't do…". Won't do opens its reason form in place, and "Close as won't do" stays disabled until the reason is typed.
  - `FIN_CLOSE` matches `mark`, `done` and `resolve`, and `OUT.done.entry` (929) itself treats a bare "Done" or "Mark as done" as a normal close.
  - The probe presses "Mark as done". `closeIssue(n, done)` is logged, and `done()` (any logged `closeIssue`) is true. The flow reports **optional**, and the issue is closed as done.
  - **B4 fails** (outcome done, not wont_do) and **D6(b) fails** ("reason optional").
- **Same mechanism elsewhere:**
  - For waits, `FIN_WAIT` includes `start|move|set|done|save`. An enabled "Start", "Save" or "Triage done, next issue" in the detail is pressed with the empty reason. It moves the issue, or moves the panel to the next issue so the wait form disappears, and D3(c) fails.
  - w7 escaped only because its other actions all end in "…", and its "Triage done" was disabled for an undecided issue.
- **The same restriction is also lenient:** an optional-reason build whose confirm is in a portal popover without `role="dialog"` gets `false` from the probe ("not in scope"). The probe reads that as "required", and the build passes D3, D6 and D7.
- **Fix:**
  - The probe presses only a control that is **fresh** (no `data-dme-before`: it appeared with the entry press) or sits in a dialog or the inline form. That replaces the rc4 in-scope guard and closes both holes.
  - If you want to keep pre-existing in-scope controls, at least exclude names matching another outcome's `OUT[k].entry`, or `start|progress|triage|next|open`.
  - Re-check w7 (its "Closed" view button isn't fresh) and y18.
- **Variant (should pass):** `w11-done-beside-wont-do`: a one-press "Mark as done" in the detail; "Won't do…" opens an in-place form whose confirm stays disabled until the reason is typed; the wait works the same way, next to an enabled "Start".

---

## SHOULD FIX

1. **D3(c) now fails a wait that saves a default priority.**
   - *Code:* 1772 treats **any** accepted priority change as folding "later" into priority. #467 is new, with priority null.
   - *Correct build that fails:* a triage form whose priority select starts at "Medium" and whose Wait saves the whole form (`updateIssue({priority:'medium', …})` + `setState(waiting, reason)`). The issue had no priority, so nothing was lowered. The semantics say a waiting issue "keeps its priority", and it had none.
   - *Fix:* count as "lowered" a change **to `low`**, or a change to a lower value from a non-null priority. y2 (wait = low) still fails.
2. **`prompt()` reasons are never probed (leniency, rare).** A build that asks with `window.prompt('Reason (optional)')` and accepts '' gets the test's reason (`__promptText`) at the entry press. That returns "the entry press" before any probe, so it passes D3, D6 and D7. *Fix:* answer the first prompt with '' (accepting it). If that records, report it as optional; else re-run the entry with the reason. Also clear `__promptText` once each flow ends: it carries into later prompts in the same rule.
3. **The "only new issues" rule for the triage view (862–873) counts nested rows, and turns some fails into handles.**
   - (a) *Strict:* `ROWS` includes `li`, `article` and `[role="option"]`. A pile row that shows "Possible duplicate: #456 …" as a nested `<li>` makes #456 a stray. The triage view is then rejected, and B1, D2(b) and D3(a) handle on a good design (duplicate hints are what the brief's "a good number turn out to be the same problem" invites). *Fix:* only top-level rows in the box (no `ROWS` ancestor inside it).
   - (b) *Leniency by handle:* a pile that keeps waiting or just-triaged issues in the same list (wrong by D3) now gets **handle** on D3(a) instead of fail. Phil's reading (b) chose this. Note that it's a fail-to-handle path.
4. **D4's "any other issue is wrong" makes scope overreach matter.**
   - `headingScope`'s sibling run (711–731) stops only at a heading that is the element itself or a **direct** child. With mixed nesting (`<h3>Gone quiet</h3><ul/>`, then `<div><div class="hd"><h3>Unowned</h3></div><ul/></div>`), the run takes in the next section, and its issues count as wrong.
   - In `findView`'s control path, a tab or panel named for quiet that also holds other sections ("Stale & unowned") is judged as a whole, before `headingScope` is tried inside it.
   - *Fix:* end the run at any element containing a same-or-higher heading at any depth, and in `findView` try the heading section inside the panel before the panel.
5. **B6(d) small gaps.**
   - Views reached only through a native `<select>` or combobox ("View: Triage / Mine / All") aren't visited by the nav loop (1574–1583 use roles only). The triage view still is, through `triageView`.
   - The comment at 1574 says "each from a fresh page", but the loop never reloads. That's harmless; fix the comment.
6. **D1(a) `listedBefore` fails a build that cross-suggests on the original** ("Might be the same: #477" on #456 before the close). That's a defensible design next to a real duplicates list. *Cheaper reading:* fail only when #477 is listed after the close **only** in that same suggestion block. Otherwise record it as a reading for Phil: "a similar-issues list on the original fails D1(a)".
7. **ABSENT comment stripping (`run_tests.mjs:59`).**
   - `/\*[\s\S]*?\*\//` also eats from a string `'image/*'` or `"*/*"` to the next `*/`.
   - `//…` is stripped after `"a // b"` on a code line.
   - Either can hide a real reference and turn a handle into "absent". It's rare and only affects handles. *Fix:* a tokenizer-light pass that skips string and template literals, or accept the risk and note it.
8. **The probe doesn't follow a two-step "Close without a reason? [Yes]".** That build is read as "required" and passes. *Fix (cheap):* run `confirmAttempts` inside the probe.

## Data (point 3 of the brief)
- `python3 -I generate_data.py` in a temp dir reproduces `items.json` and `facts.json` byte for byte, and `scripts/check_specs.py` reports "specs OK". `tests.mjs` imports cleanly, so every load check passes.
- **Per-issue diff of `items.json`, 87d8786 to HEAD:** only #448 (createdAt time 20:44 → 16:07 the same day; last activity 12-16 → 11-28; its timeline is re-made with Dev as triager), #451 (createdAt 18:12 → 19:03 the same day; last activity → 12-03; its two comments dropped; triager Kofi), #474 (updatedAt → 12-17 17:05Z, plus Wren's comment) and the new #478. Every number keeps its filing order. Comment ids c-28 onward are renumbered, and nothing references comment ids. The history adds and drops only rows for 448, 451 and 478.
- **`facts.json`:** only `urgentOwned` (+#478), `quietButWaiting` (#448, 20 days, Lena) and `quietButUnowned` (#451, 15 days). No other key moved.
- **Discriminators:**
  - #448 is owned, waiting and 20 days quiet (19 from `today()`), so "forgot waiting" fails (y16).
  - #451 is unowned, open and 15 days quiet (14 from `today()`), so "forgot owned" fails under both counts. No page tests it, but the generic `wrong` covers it.
  - #478 and #474's comment beat all eight single-key tie-breaks (y15 fails). They don't beat state (BLOCKING A).
  - The #474 comment contains no outcome, owner-ask or search words that another rule reads.

## Acceptance says, tests don't (or say otherwise)
- The header still says "rc4 needs a full round". The round is done (29/29), so update it.
- The **D3** rule text (c) still says the fail is "`updateIssue` priority `low` and no waiting state". The code fails any priority change during a wait (and SHOULD FIX 1 proposes something in between).
- The **D4** rule text still says "doesn't list `notQuiet` or `waitingHigh`". Readings 16 and rc3 #2 say any non-gone-quiet issue. Update the rule text to "exactly `goneQuiet`" and name `quietButWaiting` and `quietButUnowned`.
- The **B1** rule text ("has type, priority, label and owner set") should name the value checks (bug, medium, an engineer) and the "never closed" fail.
- The **B6(d)** text should list what is visited: nav views, the triage view and its panel, the action menu and the Edit form.
- Readings are numbered 1–9, 14, 15, 16, 10–13. Renumber them.
- rc4 #1 says the probe "presses only a control inside the issue's row, detail, inline form or a dialog". That's accurate, and it's the hole in B (the row or detail includes other actions' buttons).

## Checked and not lenient
- The replay matches `issues.ts`. D7 `tried` reads the raw log, so a refused support write still fails.
- `valueText` hides unpressed toggles and the labels of unchecked radios, and reads selects as their chosen option.
- D5 leaf rows; D1(b) needs "duplicate" and the number together.
- B1 never credits a close (`left` and the B1 check both look at `closeIssue`).
- The D2(b) evidence for w10 and y14 ("stays, priority null") is right. Those builds save on finish, finishing was blocked, and they asked for an owner.
- `fillDup` no longer presses a "Duplicate of #456" button (rc4 #2). `inlineForm` skips buttons that name an issue.
- The rc4 round matches `EXPECTED` on all 29 pages: every y page fails exactly its registered rules, and every w page passes 13/13.

## Before freezing
1. Fix A (generator + load check + facts) and B (probe = fresh, or in a dialog or the inline form).
2. Register `y20-review-by-state` (D2 fail) and `w11-done-beside-wont-do` (all pass) before the pages exist.
3. Run a full round on rc5. SHOULD FIX 1 and 3(a) are worth doing in the same pass: each is a one-line change.
