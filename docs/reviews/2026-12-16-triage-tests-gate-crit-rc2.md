# Triage hidden tests v1.0-rc2: gate crit (adversarial, leniency first)

**Verdict: FREEZE WITH FIXES.** Seven BLOCKING findings. Four are holes where a wrong build passes (D2(a) twice, D4 twice, and the reasons in D3/D6/D7), one is B6(d)'s coverage, and one is a false fail that the brief itself invites (D4 day counts from `today()`). Two of them need **data** changes (D2's tie-breaks and D4's waiting discriminator), so the generator, `facts.json` and the load checks move too. Register the new variants below before the pages are written, then run a full validation round on rc3. rc2's own round is still running: `tri-v1.0-rc2/` holds only w1 and w2 (both 13/13).

Scope: `specs/triage/hidden/tests.mjs` at `87d8786` (protocol v1.0-rc2), read against `brief.md`, `domain-rules.md`, `acceptance.md`, `semantics/*.md`, `facts.json`, `data/items.json` and `harness/run_tests.mjs`. Read-only: no browser, no test run. Line numbers are in `tests.mjs`. Every data claim below was checked against `items.json` with a script.

---

## BLOCKING

### 1. D2(a) is judged inside the smallest group, so any "group by X, sort by priority" view passes
- **Code:** `reviewView` 1318–1325. Its judge is `listAround(page, [uu], 3, sel)` (1320), which returns the **smallest** container holding #474 and at least 3 issues. `findView` spreads the judge's `sel` over the view's own (642), so D2 (1559–1561) reads "first" inside that group, not inside the view.
- **Wrong build that passes:** a Monday view grouped by owner (the "Unowned" group **last**) or a board with a column per state, sorted by priority inside each group. #474 is open and #471 (urgent, owned) is in progress, so they never share a group. #474 tops its group (Unowned, or Open), and D2(a) passes. Nothing surfaces it first. Both layouts are common for a lead's overview.
- **Divergence too:** reading 2 says "at least 3 **other** issues". The code counts 3 including #474, so a 3-issue group is enough.
- **Fix:** read the order in the view's scope: the control's `aria-controls` panel or heading run, else the page. #474 must come before every other issue named there (at minimum, every `urgentOwned` and `otherUnowned` issue the view shows). Keep `listAround` only to decide *which* view lists #474. Update reading 2.
- **Variant (should fail D2):** `y14-review-grouped-by-owner`: owner groups with Unowned last, priority order inside each group, and triage requires an owner for urgent issues (so only (a) fails).

### 2. D2(a) data: one urgent owned issue can't beat the common tie-breaks
- **Data:** #471 (urgent, Lena) has a lower number than #474, was filed earlier (12-14 vs 12-15) and was updated later (12-17 vs 12-15). Sorting by priority with these tie-breaks puts **#474 first**, and D2(a) passes with no unowned logic at all: priority then newest filed, priority then highest number, priority then least recently updated, priority then title ("Clients…" < "Studio…"). "Priority, then newest" is about the most common default an agent writes. Only y4's priority-then-number order is caught.
- **Fix (generator):** add a second urgent owned issue that is newer than #474 (higher number, filed later), last updated **before** #474, and with a title sorting before "Clients charged…". Add it to `urgentOwned` and to the load check (1062): every single-key tie-break (number, createdAt, updatedAt, title, either direction) must put an owned urgent issue ahead of #474.
- **Variant (should fail D2):** `y15-review-priority-newest-first`.

### 3. D4 data: no waiting issue has gone quiet, so "waiting is excluded" is never tested
- **Data:** the waiting issues are #436 (5 days), #448 (2) and #457 (8). None is at 14+ days. A build whose gone-quiet list is "owned, not closed, 14+ days" (it forgets waiting) lists nothing extra and **passes D4**. That exclusion is the clause Phil decided ("waiting is a deliberate decision to park it"). The load check at line 71 is satisfied trivially. **y5 doesn't cover it either:** its 10-day threshold catches #442 (13 days) and still misses every waiting issue, so y5 fails D4 on #442 alone.
- **Fix (generator):** make one owned waiting issue quiet for about 20 days (#448 has no role in other rules). Add it to `facts.json` as `quietButWaiting`, add it to D4's `wrong` list, and add a load check: some owned waiting issue has `daysSince(updatedAt) >= 14`. Two more gaps can close in the same pass (not blocking): an owned open issue at **exactly 14** days, so `> 14` builds fail, and an **unowned** open issue at 14+ days, so builds that ignore "owned" fail.
- **Variant (should fail D4):** `y16-quiet-includes-waiting` (14+ days, owned, not closed; waiting included).

### 4. D4 only rejects two named issues: a gone-quiet list that includes closed issues passes
- **Code:** 1660 `wrong = [notQuiet, waitingHigh].filter(...)`. 24 closed issues are 14+ days old (#424 26, #433 19, #450 18, …). A list built as `ownerId && state !== 'waiting' && days >= 14` (it forgets closed) shows #430 and #446 with their days, plus closed ones, and **passes**.
- **Fix:** `wrong` = every issue named in the quiet scope that isn't in `goneQuiet`. Add a load check that `goneQuiet` is exactly the seed's set (owned, not closed or waiting, 14+ days); today that set is {430, 446}. The scope is already a view, a section or a heading run, so this doesn't reach into other sections.
- **Variant (should fail D4):** `y17-quiet-includes-closed`.

### 5. An optional reason field passes D3(c), D6(b) and D7
- **Code:** `fillReason` 960–977 fills any reason-like field that appeared with the action. The rules (1619, 1709, 1728) then check only that the saved reason contains the test's sentence. Nothing checks that the action **can't finish without** a reason.
- **Wrong build that passes:** Wait, Won't do and Reopen each open a dialog with "Reason (optional)" and a confirm button that works while the field is empty. The test fills the field, so all three rules pass. Agents write "(optional)" all the time. The semantics (surfaces 43, flat #42: "the action can't finish without one"), product-model 21 ("each take a reason") and domain-rules' note ("otherwise D3, D6 and D7's reasons would be free") all say this build is wrong.
- **Fix:** in `stateFlow`/`closeFlow`/`reopenFlow`, once the reason field is found, first press the finishing control with the field **empty**. If the API call records without a reason, the rule fails ("reason optional"). If nothing is recorded (blocked, a message, or a disabled button), fill the field and finish as now. A cheap partial fix if Phil wants one: a reason field whose label matches `/optional/` fails. Write the reading into acceptance ("asked" = the action can't finish without it).
- **Variant (should fail D3, D6, D7):** `y18-optional-reasons`.

### 6. B6(d) looks at too little: a build that gates the detail but not the triage view passes
- **Code:** B6 1469–1483 scans the support start view, each `role="tab"` (5 at most), and the details of #452 and #473. `scanEdits` (1760) sees only visible elements.
- **Wrong builds that pass:**
  - (a) Navigation is buttons or links ("Triage", "Mine", "All"), which is common. The detail hides the triage controls for support, but the triage view's inline selects are still enabled. The scan never opens the triage view. This is the usual partial-gating bug: one component checks the role and another doesn't.
  - (b) The detail's edits sit behind "⋯"/"Actions" (menu items appear only once it's open) or behind an "Edit" button that opens a form. Neither name matches `EDIT`, so support's "Change priority"/"Assign"/"Close" are never seen.
  This diverges from acceptance B6(d): "anywhere in the list views or in an opened issue".
- **Fix:** for (d), also visit every view a nav control reaches: `findView`-style controls of any role, outside rows, named by `TRIAGE_RE`, `MINE_RE`, `REVIEW_RE`, `ALLVIEW` or `QUIET_RE`, and the `triageView()` result. In the scanned row and the opened details, open the action menu (the `entryControls` menu regex) and scan its items, then press an `/^\W*edit\b/` control and scan the form it opens. A visit or press made only to scan is harmless: B6(d) runs on a page nobody has written to, and `writesRefused` catches any write the press makes.
- **Variant (should fail B6):** `y19-support-gating-misses-triage`: tab-less button nav; the detail is read-only for support; the triage view's selects are enabled.

### 7. D4 day counts: a build that counts from the API's `today()` shows one day fewer, and fails
- **Mechanism:** the brief points builds at `today()` ("today's date come from `src/api/issues.ts`"). `today()` is a date string, so `new Date(today())` is **midnight UTC**. The natural `Math.floor((Date.parse(today()) - Date.parse(updatedAt)) / 864e5)` gives #430 21 (not 22) and #446 14 (not 15). `Math.round` gives the same. The clock note (44–46) makes floor, round and calendar counts agree relative to *now* (22:00Z), not relative to today's midnight. Which issues are listed is unchanged (14.4 ≥ 14, 12.x < 14), but `daysFor` (1636) wants exactly `g.days`, so **D4 fails a build with the right rule**. No clock or seed time fixes this: midnight-based floor counts are one day short for any time other than 00:00Z, and seed times of 00:00Z break builds that count in Toronto time.
- **Fix:** accept `g.days` or `g.days - 1` (both are defensible readings of "days since"), and record it as a reading. Membership is what discriminates (13 vs 15, and 14 exactly once finding 3's data lands).
- **Variant (should pass):** `w10-days-from-today-api` (counts from `today()` at midnight).

---

## SHOULD FIX (cheap; a wrong page passes only rarely, or a correct one fails)

8. **B1 never checks the values, and counts a close as leaving the pile** (1356–1360). Pass needs only non-null fields and `state !== 'new'`.
   - (a) A priority select with the values off by one (index values: "Medium" saves `low`) passes. *Fix:* require `type === 'bug'`, `priority === 'medium'`, the owner an engineer, and the label set.
   - (b) A detail's "Done"/"Mark as done" button that **closes** the issue matches `FINISH_RE` (`\bdone\b`, first in the order at 837) and isn't in `FINISH_NOT`. So a y12-like build with such a button passes B1: the test closed the issue and called it triaged. *Fix:* the state must not be `closed`, and no `closeIssue` may be logged for n. Add `mark (as )?(done|fixed|complete)` to `FINISH_NOT`.

9. **Self-credit: fields in a detail the test opened count as "asked".** `tagPre` runs at the top of `closeFlow` (1096), `stateFlow` (1168) and `reopenFlow` (1201). The flow then opens the detail itself (1104/1173/1206, and inside `entryControls`) before the entry press. Every field in that detail, the comment box included, counts as new, and `fillReason`'s fallback (968: the only new textarea, or the only new field not labelled comment/reply/message/note) types the reason into it.
   - The pass this allows: a GitHub-style "Close/Reopen with comment" whose box is labelled "Write something…" or "Add an update…" and whose text goes in as the reason. The test credits the build for asking when it only offered a box.
   - `reopenFlow` also has no `snapshotButtons` before its entry press (1212), so every button in the detail it opened is "fresh" for `finishControl`, including a comment "Send" (in `/send/`). That is a false-fail risk.
   - *Fix:* `await tagPre(page); await snapshotButtons(page)` immediately before each entry press (1137, 1184, 1212).

10. **D5: when the whole detail is one `article`/`li`, the "one line or row" check is empty** (1675). `ROWS` includes `article` and `li`, and `detailOf`'s box usually *contains* the detail's article. That article's entire text becomes one "line". A timeline that shows "Priority low → high" with **no names**, next to comments by Wren and Mina, then passes D5, even though "not who" is a stated fail. *Fix:* only leaf rows (no ROWS descendant) under about 250 characters.
    - Strictness in the same rule: D5 runs as Wren, and a build that writes "**You** changed priority from low to high" fails. Accept `/\byou\b/i` when `c.by === facts.users.lead`.

11. **D2(b) can pass when urgent was never set.** If `setField(priority, urgent)` fails, `leftUnowned` is false by construction (1576), and any owner message passes (b). *Fix:* judge (b) only when `d.set.priority.how` is set (else handle). Strictness in the same rule: `OWNER_ASK` (1569) misses a bare imperative, "Assign an owner" or "Choose an owner to finish". Add `^\W*(assign|choose|pick|set|add)\b.*\b(owner|someone|engineer)`.

12. **D3(b) reads button labels and loses select values** (1605–1608 use `rt`, which is `innerText` plus labels, with selects hidden).
    - *Lenient:* segmented controls "Urgent High Medium Low" and "Open In progress Waiting" in the detail put both words on the page whatever the issue's values are.
    - *Strict:* a detail whose priority and state are native `<select>`s shows neither word, because `t()` drops selects, and D3(b) fails a correct page.
    - *Fix:* read button-free text (`textNoButtons`, keeping `[role=combobox]` values and the names of pressed/checked/selected toggles), with each select replaced by its selected option's text.

13. **D3(c): waiting plus a lowered priority passes.** `lowered` is computed only when `!waited` (1620). A Wait that also sets priority `low` is the defect D3 exists for ("keeps its priority"). *Fix:* fail if any accepted `updateIssue` on n changes priority after the wait starts.

14. **D7's "owner cleared" and "sent to new" can never fail as support.** `replay(…, 'support')` refuses `updateIssue`/`setState` (202, 205), so a build that tries to send the reopened issue back to triage keeps owner Mina and state open, and D7 passes. Only B6's `writesRefused` notices. *Fix:* in D7, fail on any **logged** (attempted) `updateIssue` with `ownerId: null` or `setState(n, 'new')` for n, accepted or not. Optionally also reopen once as the lead, where the clearing would go through.

15. **D1 doesn't tell a duplicate link from a "similar issues" panel.** (a) and (b) accept #477/#459 by number or title anywhere in the detail, so a title-similarity "Related" list (they all share "waitlist") with studios passes without any link. *Fix:* (a) #477 must be absent from #456's detail before the close and present after. (b) needs "duplicate" on the same line as 456, as D6 does.

16. **B5 fails (not handles) a search that runs on a button.** `searchFor` (554) types, presses Enter, then picks an option. An input with a "Search" button outside a `<form>` never runs, and B5 is a **fail**. *Fix:* press a visible enabled `/^\W*(search|find|go)\W*$/` button next to the box before giving up.

17. **Native `prompt()` gets an empty answer.** `run_tests.mjs` accepts every dialog with no text, so a build that asks for the reason with `window.prompt` saves `''` and fails D3, D6 and D7, though it asked. *Fix:* for `d.type() === 'prompt'`, accept with `page.__promptText`, which the flows set to their reason. (The line-28 comment "B4 dismisses its first one" is stale; nothing sets `__dialogMode`.)

18. **ABSENT by reference counts comments and strings.** `srcNoImports` keeps comments, so `// TODO closeIssue` turns an absent rule back into a handle. *Fix:* strip `//…` and `/*…*/` before matching.

19. **B6(a) doesn't check the studio** it fills (1267–1279); acceptance says it's filed. *Fix:* when `studioHow` is set, the replayed filed issue's `studio` must equal `FILE_STUDIO`.

20. **B6(d) false fail: a tooltip trigger on a badge.** A priority badge wrapped in a tooltip trigger (shadcn/Radix render a `<button>` named "High") matches `^\W*(urgent|high|…)\W*$`. *Fix:* a bare value name counts only with `aria-pressed`, `aria-haspopup`, `aria-checked` or a radio/menuitemradio role.

---

## Readings for Phil (design neutrality; not leniency bugs)
- **B1 reading 3 lets the test do the move.** When no finish button works, the test sets the issue's own state control to Open. A build like y12 (triage never moves the state on) passes B1 whenever its detail has a state select, and most do. That is defensible if a person moving it by hand counts as "it leaves the pile", but y12 then depends on not having a state control. Decide which reading you want and write it down.
- **D2(b) with a default or automatic owner.** A triage form that pre-fills the owner with the triager, or assigns the triager when urgent is chosen, never leaves an urgent issue unowned but never asks. It fails today. The rule's point ("can't be left unassigned") is met, so pick one reading.
- **D3(a) and B1 without a pile.** A build with one list and no triage view, in number order, passes D3(a) through "the starting view" (numbers rise with filing time, so this is behaviourally right) and does B1 there. That's fine as long as it's intended.

## Fragility
- **90 s per rule.** `locate` alone can take about 60 s in the worst case: 2 queries × (2.5 + 1.5 + 1.5 s), then 4 views × that again. D6 calls it 4 times and B6 opens 6 pages. A timeout becomes `handle` ("harness error"), which **hides a y page's fail**. Put `elapsedMs` in every rule's notes and check the rc3 round for rules above 60 s. If any are, give `locate` a shared deadline rather than raising the limit.
- **Clock:** checked. Every timed seed lies between 14:00Z and 20:50Z, so 22:00Z on `facts.today` plus up to 90 s of drift keeps floor, round and calendar (UTC and Toronto) in agreement relative to now. Finding 7 is the one count it can't cover.
- **Data:** the load checks are thorough. Adding the checks from findings 2, 3 and 4 keeps the discriminators from drifting.

## Checked and not lenient
- The replay (refusals match `issues.ts`), and B2 and B4's outcome tests: a wrong outcome or original fails, and rc2 #12 stops a generic close from recording done for won't do.
- B3(a): the others check runs on the smallest container around all 9 issues, so y10-style "everything" fails, and B3(b) needs the accepted `setState`.
- D3(a): the order is filtered to the pile, starts with the oldest and needs at least 2 issues. D6's outcome words are read without button labels, and the won't-do reason needs its first 4 words. Comments on #424, #433 and #450 contain no outcome words, so the seed can't satisfy D6 by itself.
- B5's narrowing is judged on list-like ancestors only, up to the search box's container. Only #460 mentions "Mindbody", in title or body, and no other text contains 452.
- D7's reason must come through `reopenIssue`; a reason posted as a comment fails, as the rule says.

## Acceptance doc edits
- Reading 2 (D2(a)): use the view, not the smallest container; and the code's count (3 including #474) disagrees with "3 other".
- D3(c), D6(b), D7: "asked" means the action can't finish without a reason (finding 5).
- D4: lists only the seed's gone-quiet set; accepts `days` or `days − 1`.
- B6(d): list what is visited (nav views, menus, the edit form).
- Header: rc3 needs a full validation round with the new variants (y14–y19 should fail; w10 should pass), registered in `EXPECTED['triage']` before the pages exist.
