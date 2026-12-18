# Issue triage: acceptance (hidden; never in a workspace)

Spec version: **content v1.1, 2026-12-18** (the brief's scope sentence only: "Build the app in `src/App.tsx`: one app that covers every job above, for each person named"; frozen 2026-12-17 as v1.0; tests unchanged and still frozen at triage-tests-v1.0) (brief, data, semantics; IssueStatus canonical approved by Phil 2026-12-17). **Test protocol v1.0, frozen 2026-12-17** (rc7 as validated 37/37 at commit 5962ad3, `docs/reviews/test-validation/tri-v1.0-rc7/`; the test code is byte-identical at the tag `triage-tests-v1.0`, which adds only this status line). **Issue-triage content (brief, semantics, canonical, data) frozen with it.** Any change after this is a new version (rc6 round, `docs/reviews/test-validation/tri-v1.0-rc6/`: 33/37; the four misses are fixed below; rc7 needs a full round). Seed: rc5 data (unchanged).

Written to invoicing's protocol and lessons (`specs/invoicing/hidden/acceptance.md`): role and accessible name only, never component names, classes or test ids; **pass** when the build does it, **fail** when the build is wrong, **handle** when the test can't find what it needs; latch "asked" throughout a press; visible-only snapshots; confirm attempts; Escape only through `escPopup`; never `isVisible({timeout})`. **Every value is read from `facts.json` or `items.json` at load time** and the file throws at import if the data stops carrying a discriminator. The clock is frozen at `facts.today`. Users are chosen with `?user=` (`lead` = Wren, `engineer` = Kofi, `support` = Asha); each rule starts from a fresh page load, so data starts from the seed every time.

**Writes are read from the mock log** (`window.__mockLog`), replayed onto the seed to get each issue's end state, as invoicing does. Visible checks read the page as a person would.

**Absent is fail** (as invoicing v1.1): `ABSENT` lists, per rule, the API functions a build must call somewhere in its own source for the feature to exist. A `handle` on a rule whose functions are never called becomes `fail` ("absent").

## Changes in rc7 (2026-12-17, after the rc6 round: 33/37)
1. **A disabled urgent counts as asking only when the explanation ties urgent to an owner and sits with the issue (y21; D2(b)).** rc6 read any owner-asking line on the page, and y21's general "Decide type, priority, part of the app and owner…" passed. Now the line must mention urgent and an owner, in the issue's row, panel or a dialog, or in the select's own description (`aria-describedby`). w12's caption ("Urgent needs an owner…") still passes, and so does the primer C2 shakedown build.
2. **A picker or a panel's close is never an always-shown form's action (w14; B4, D6).** The form finder took "Close panel", and then the outcome combobox's own button showing "Done", as the form's submit. Buttons with `role="combobox"` or `aria-haspopup`, panel/dialog/modal closes, and hide/cancel/back are now skipped, so "Close issue" is found.
3. **"All new" through a visually hidden radio (w15; D3(a), D2(b), B1).** w15's segmented control hides the radio inputs. rc6's "All new" step didn't see them, so the pile stayed on "since yesterday", D3(a) read another list, and the flows reached #473 outside the triage view. The radio is now chosen through its label. The checked radio's name is its label, not its value "on" (`nameOf`).
   - Page note for the coordinator, not a test change: w15's issue detail (outside triage) offers "Move to open" on a new issue with no urgent-owner check. It's a backdoor around triage. D2(b) no longer goes there, since it stays in the triage view.
4. **An issue's own edit field is never a view filter (w16; B3(a), screen 05).** The mine search chose "Kofi" in an Owner select (an edit field) as a "mine" filter. A select whose options are a triage kind (type, priority, label, owner, state) and whose label isn't filter-like is no longer a view control. The "Assigned to me" checkbox in the all-issues view is then found (rc6 fix 9).
5. **Pre-check** (one page at a time):
   - y21 fails only D2: (b) "asked for an owner: false".
   - w12, w14, w15, w16 and w1 pass all 13 rules.
   - w16's 10 screens are all reached, 05-mine included.
   - y12 still fails B1, y13 B4/D6, y18 D3/D6/D7 and y19 B6.
   - The primer C2 shakedown build still passes D2.
   - Fix 4 first crashed B6 on a field with no options, and was fixed. B6 was then re-run on y21, w14, w15 and w16: all pass.

## Changes in rc6 (2026-12-17, after the triage shakedown `runs/2026-12-17-tri-shakedown/`; protocol development, not evidence)
**Disclosure:** these fixes were written knowing each build's arm (C1/C2) and system, as invoicing's v1.1 fixes were. Each is by principle and names the run that showed it. Every run was rebuilt from its kept workspace, and each fix was tried on a scratch copy (`DME_TESTS`) against that run before it went in. Every non-pass, with its verdict, is in the shakedown re-score (`tests-rc6.json` in each run directory).
1. **Finish names take -s, -es or -ing, never -ed (carbon C2, shadcn C2, atlassian C2; D3(c)).** rc4's whole-word match made "Mark as waiting" not a finish for a wait (`wait` needed a word boundary). The test then fell back to pressing the entry ("Wait…") again, and nothing was saved. "Closed" (a view) still isn't "close".
2. **A wait is decided like triage (shadcn C2, atlassian C2; D3(c)).** Triage decides type, priority and part of the app, then owner *or* wait. A build may rightly ask for the first three before it lets an issue wait, since a waiting issue keeps its priority. D3(c) now sets bug, medium and a label (no owner) before waiting. The test's own priority (from none to medium) never counts as lowering.
3. **"Update state" finishes a state change (carbon C1; B3(b), D3(c)).** `update` and `change` were added to the state flow's finishing names (a state select plus an "Update state" button).
4. **Fields that are disabled while the last change saves (atlassian C1; B1).** Atlaskit's react-select renders no input while disabled. `setField` waits up to 2 s for the issue's fields to be enabled again before the next one.
5. **Several always-shown forms side by side (atlassian C1; B2, D1).** "Close as done", the won't-do reason with its button, and the duplicate number with its button. The always-shown-form finder now skips a button that names another outcome and tries the next form.
6. **"Waiting on" is a reason label (atlassian C1; D3(c)).** `waiting (on|for)` and `on hold (for|until)` were added.
7. **The composer's fields are found again after the title is typed (atlassian C1; B6(a)).** Typing the title re-renders the form (similar issues), so the body went nowhere and the studio went into the page's search box. Each field is now found again by label just before it's filled, and a field labelled for search is never the composer's.
8. **A modal's own close is never a finish; the empty-reason probe follows only a dialog's confirm (atlassian C2; B2, B4, D1, D6).**
   - Atlaskit's header button "Close Modal" was taken as the finishing control.
   - When the probe pressed it, the modal closed. The probe then pressed a "new" button outside, the detail's re-rendered "Close as done", which closed a won't-do issue as done.
   - Now `close … modal/sheet/window` is excluded, and the probe follows only a yes/confirm/continue in a dialog.
9. **The mine filter may sit inside another view (atlassian C2: an "Assigned to me" checkbox above the all-issues list; shadcn C2: a button there; B3(a)).** With no mine-named control showing, each all/search/index view is opened and looked in.
10. **Urgent offered but disabled until an owner is picked (primer C2; D2(b)).** The page says "Urgent needs an owner: pick one first", so an issue can't be made urgent and unowned. That is asking for an owner, and it passes (b). A disabled urgent with no owner-asking text still fails.
11. **A triage view that opens on "since yesterday" (primer C1; B1, D3(a)).** The brief's own words. An "All new" choice in the view (a select option, radio, tab or button) is applied before the pile is judged.
12. **"Set open" finishes triage (primer C1; B1).**
13. **An outcome picker that is a combobox (shadcn C1; B2, B4).** A Base UI "Outcome" select (default Done) above "Close issue" is an always-shown close form. Its options exist only while it's open, so it's known by its label or the outcome it shows. Before, "Close issue" was pressed with Done and every issue was closed as done.
14. **An issue is found when it's listed, not when a message mentions it (shadcn C1; D1).** "Closed #477 as a duplicate of #456" in a toast made `locate` think #456 was on the page, and nothing could open it. Now an issue counts as shown only in a row, a control or a heading, outside message-sized live regions. w8 (Carbon) puts `aria-live` on whole table regions, so only live regions under 240 characters count as messages.
15. **D6: a won't-do that finishes without its reason fails, even when no closed issue can be found (shadcn C1).** Before, "none found" made the whole rule a handle and hid the (b) fail. (shadcn C1's team views never list closed issues, so its (a) can't be judged.)
16. **Pre-check (validation pages, one at a time):**
    - w1, w4, w5, w8, w9 and w11 pass all 13 rules. w8 passed again after the live-region size bound.
    - Each of these still fails its registered rules: y2 D3, y18 D3/D6/D7, y10 B3, y13 B4/D6, y12 B1, y4 D2, y1 D3, y3 D1, y8 D7, y9 B6, y11 B5.

Proposed new pages (patterns these fixes open; for the coordinator to register and have written blind):
- `w12-urgent-disabled-until-owner` (all pass): urgent is disabled in the priority select until an owner is chosen, with a caption saying so.
- `y21-urgent-disabled-silently` (D2 fail): the same, with no text saying why.
- `w13-wait-after-deciding` (all pass): "Wait…" refuses until type, priority and part of the app are chosen. Its modal is labelled "Waiting on" and confirms with "Mark as waiting".
- `w14-outcome-combobox-close` (all pass): an always-shown close form, with an Outcome combobox (Base UI or Radix, default Done), a reason field that appears for won't do, and a "Close issue" button.
- `w15-triage-since-yesterday` (all pass): the triage view defaults to "Came in since yesterday", has an "All new" option and a "Set open" finish.
- `w16-mine-checkbox` (all pass): no mine view; an "Assigned to me" checkbox above the all-issues list.

## Changes in rc5 (2026-12-17, after the rc4 round, 29/29, and the final gate crit `docs/reviews/2026-12-17-triage-tests-gate-crit-rc4.md`)
1. **A (data): the owned urgent issues share #474's state.** #471 and #478 were in progress; #474 is open, so a review grouped or sorted by state (Open first) put #474 first with no unowned logic. Both are now re-made as `open` (triaged and owned, not started). The generator drops each one's "started" step, so numbers and times stay. For #478, whose last activity that step was, a comment from its owner at the same minute takes its place, so updatedAt doesn't move.
   - `state` (in workflow order new < open < in progress < waiting) joins the tie-break keys in the generator assert and the load check. These now read "some owned urgent issue sorts level with or ahead of #474" in each direction, and every owned urgent issue must share #474's state.
   - facts.json is unchanged before/after. items.json changes only #471's and #478's state, plus the history/comment rows above.
2. **B: the empty-reason probe presses only this action's confirm.** That is a control that appeared with the entry press (no before-mark), or one in a dialog or the action's inline form. A pre-existing "Mark as done", "Start" or "Triage done" in the row or detail is never pressed with the reason empty (it closed a won't-do issue as done, or moved the issue). This also stops a confirm in a portal popover without `role="dialog"` from being ruled out just for being outside the issue.
3. **#1 D3(c):** "lowered" means a change to `low`, or down from (or clearing) a priority the issue had. A wait that saves a default priority on an issue that had none lowers nothing.
4. **#3 Triage view rows:** only top-level rows in the list count toward "no non-new issue", so a "possible duplicate: #456" nested in a pile row doesn't disqualify the view.
5. **#4 D4 scope:**
   - A heading's section is its own only if no other heading of the same or a higher level sits in it.
   - A heading run ends at any element holding such a heading at any depth (mixed nesting).
   - For the gone-quiet view, the quiet heading's section inside an opened panel is tried before the panel (a "Stale & unowned" tab doesn't count as all quiet).
6. **#5:** the B6(d) comment now matches the code (views are visited on one page, not each from a fresh one).
7. **#7 ABSENT comment stripping** steps over string and template literals, so `"a // b"` or `'image/*'` can't swallow code. (A regex literal holding a lone quote could still confuse it; that's rare and affects only handles.)
8. **#8:** the probe follows a two-step "without a reason? Yes" (`confirmAttempts`), so that build reads as optional.
9. **A panel's close never finishes an action (y20, found in the pre-check).** With the probe now restricted (2), y20's won't-do flow fell through to its "Close panel" button, which matched `close` as a whole word. A finishing control is never a panel's, drawer's, sidebar's, details' or dialog's own close, nor a "Hide…". (y20 is registered to fail only D2; before this fix it also failed B4 and D6.)
10. Not done: #2 (prompt reasons probed with an empty answer; rare) and #6 (recorded as reading 17 for Phil).
11. **Pre-check** (one page at a time):
    - **All 13 rules:** w11, w7 and w1 pass every rule. y20 fails only D2 (#471 is first in the Open column), once fix 9 was in (B4 and D6 re-run).
    - **The other y pages, each on its registered rules:** y13 fails B4 and D6. y18 fails D3, D6 and D7 (re-run after fix 9). y16 fails D4 (#448), y17 fails D4 (closed issues), y2 fails D3 (lowered), y14 fails D2.
    - **The y base:** y1 still passes B4 and D6 (re-run after fix 9).
    - Every rule took at most about 21 s.

12. Docs: the header; the B1, B6(d), D3(c) and D4 rule texts; readings renumbered in order, with new readings 17–19.

## Changes in rc4 (2026-12-16, after the rc3 round: 27/29)
1. **The empty-reason probe never presses the entry, nor anything outside the issue (w7; B4, D6(b)).** w7's "Won't do…" opens its reason form in place, and its "Close as won't do" stays disabled until the reason is filled. With nothing enabled to press, the probe fell back to the entry ("Won't do…", which toggled the form shut). On another try it took a page-level "Closed" view button, which matched `close`, and left the issue. Now:
   - The probe has no entry fallback.
   - It presses only a control inside the issue's row, detail, inline form or a dialog.
   - Finishing names are matched as whole words ("Closed" isn't "close").
   - A finishing control that stays disabled while the reason is empty means the reason is required, as before.
2. **A button naming an issue is a pick, not a form's action (w1; screen 04, and B2/D1's path).** w1's duplicate form lists possible originals, each with a "Duplicate of #456" button that closes at once. The always-shown-form finder took that button as the form's own action, and `fillDup` pressed it after typing the number. So the "before confirming" screen was never reached, and B2 passed through the shortcut rather than the form. Now:
   - A button whose name names an issue is never an inline form's action.
   - Once the original's number is typed, only a radio naming it is picked, never a button, which may commit.
   - A list of original buttons with no number field is still pressed as before.
3. **Pre-check** (one page at a time):
   - w7 passes all 13 (B4 and D6 re-run after the last fix).
   - w1 passes all 13, and its 10 screens are all reached (04 now stops before "Close as duplicate").
   - y13 still fails B4 and D6. y18 still fails D3, D6 and D7 (reason optional).

## Changes in rc3 (2026-12-16, after the rc2 gate crit, `docs/reviews/2026-12-16-triage-tests-gate-crit-rc2.md`; numbers are the crit's)
Data (generator, not items.json by hand). Every added or re-made issue draws from its own RNG and keeps its filing day, so no other issue's content, time or number moves. facts.json diff before/after: only `urgentUnowned.urgentOwned` (+#478) and two new keys.
- **#2:** a second urgent OWNED issue, #478 ("Bookings vanish from the app after the latest update", Dev, in progress), filed after every other issue (12-17 20:44Z). #474 now has a comment from Wren on 12-17 17:05Z (after #471's last activity, before #478's). Every single-key tie-break among the urgent issues (number, filed, last updated, title; either direction) puts an owned one ahead of #474. Checked at load and in the generator.
- **#3 (and the semantics crit #5):** #448 (owned by Lena, waiting) re-made with its last activity 20 days back: `quietButWaiting`. #451 (unowned, open, high) re-made with its last activity 15 days back: `quietButUnowned`. Both are quiet but not gone quiet. An exactly-14-day issue was **not** added: a build counting from `today()` at midnight (#7, accepted) sees it as 13 and would rightly leave it out, so it can't discriminate.
- **#4:** a load check that `goneQuiet` is exactly the seed's set (owned, not closed or waiting, 14+ days).

Tests:
1. **#1 D2(a): the order is read in the view.** `listAround` only decides which view lists #474 (now with at least 3 *other* issues). "First" is then read in the view's scope (its `aria-controls` panel or heading section, else the page). Evidence names the issues before #474.
2. **#3, #4 D4: any issue in the quiet scope that isn't gone quiet is wrong.** This covers closed, waiting (#448), unowned (#451) and under 14 days (#442).
3. **#5 Reasons must be required (D3c, D6b, D7).** Once the reason field is found, the finishing control (or an always-shown form's own button) is pressed with the field empty. If that records, the flow reports `optional` and the rule fails. Otherwise the field is filled and the action finished as before.
4. **#6 B6(d) looks further.** It visits every view a navigation control reaches (any role, outside rows, named for triage, mine, review, all or quiet) and the triage view as the tests find it. In each opened issue it opens the action menu and scans its items, then presses an "Edit" control and scans the form. Open menus and dialogs are read like the detail.
5. **#7 D4 day counts:** `days` or `days − 1`.
6. **#8 B1:** the saved values must be the chosen ones (bug, medium, an engineer, a label). A close is never a triage: the issue must not be closed and no `closeIssue` may be logged. "Mark as done/fixed/complete" never finishes triage. **Reading (a):** the state-control finish only uses the issue's row or panel as the triage view shows it (`setField(…, { noOpen })`).
7. **#9 Self-credit:** `tagPre` and `snapshotButtons` run immediately before each entry press, so fields and buttons in a detail the test opened itself aren't new.
8. **#10 D5:** lines and **leaf** rows of at most 250 characters only. For the lead's own change, "You" counts as Wren.
9. **#11 D2(b):** judged only once urgent was actually chosen (else a handle). Bare imperatives ("Assign an owner", "Choose an owner to finish") count as asking. **Reading (c):** auto-assign or a silent block fails.
10. **#12 D3(b):** reads the row or detail as values. Each select is read as its chosen option, comboboxes as their value, and toggles and radios only when pressed, checked or selected; other button labels are left out.
11. **#13 D3(c):** any accepted priority change on the issue during the wait fails, whether or not it also waits. Only a real change counts: a form that re-saves the unchanged empty priority with the wait (the y base) doesn't.
12. **#14 D7:** an *attempt* to clear the owner or send the issue back to new, read from the log whether or not the API accepted it, fails.
13. **#15 D1:** (a) the second report must not be named in the original's detail before the close (a "similar issues" list isn't a duplicates list). (b) "duplicate" and the original's number together in one line or one short element.
14. **#16 B5:** a search that runs on its own "Search"/"Find"/"Go" button next to the box is pressed before giving up.
15. **#17 Native `prompt()`:** `run_tests.mjs` and `screenshot.mjs` answer a prompt with `page.__promptText`, which the flows set to their reason. The stale "B4 dismisses its first one" comment is replaced.
16. **#18 ABSENT by reference:** comments are stripped before matching.
17. **#19 B6(a):** when the composer has a studio field, the filed issue must carry that studio.
18. **#20 B6(d):** a bare value name ("High") counts as a control only when it sets something (pressed, checked or popup state, or a radio).
19. **Reading (b), triage view:** the list holding the pile must hold no row of a non-new issue. Without such a view, B1 and D2(b) handle.
20. **Fragility:** every rule's evidence ends with its elapsed time, which is also `notes.elapsedMs`. `locate` has a shared 25 s deadline.
21. Load checks: the D2 tie-breaks, the gone-quiet set, `quietButWaiting` and `quietButUnowned`; the clock check covers the new quiet issues.
22. Pre-check (not a validation round), one page at a time:
    - Full runs: w1 and w10 13/13. y14 fails D2, y15 D2, y16 D4 (#448 listed), y17 D4 (closed issues listed), y18 D3, D6 and D7 (reason optional), y19 B6 (a triage control enabled for support). Every rule took at most 15 s.
    - Each y page also failed D3 in those runs. That was this round's own bug: the y base's wait re-saves the empty priority. It is fixed, and y14 D3 then passed.
    - Targeted rules after the last fixes (B1, D2, D3, D1): y14 passes all except its registered D2; w2, w5 and w7 pass all four.
23. **B6(d), the triage view's panel (y19, coordinator).** The triage view is about issues by definition, so its rows and its issue panel are scanned as an issue's own: the panel already showing a pile issue, else the one that opens when a pile issue is chosen there. Enabled type, priority, label, owner and state fields there are triage controls for support. Page-level filters outside the triage view stay excluded. The evidence lists fields first. Checked:
    - y19 fails B6(d) through its panel's Type, Priority, Part of the app and Owner selects, named in the evidence.
    - w1, w5 and y1 still pass B6.

## Changes in rc2 (2026-12-16, after validation round 1, `docs/reviews/test-validation/tri-v1.0-rc1/`)
Each fix was diagnosed one page at a time on a scratch copy of the tests (the real file was untouched while the run read it), then re-run on the page that showed it. Each is by principle; none names a page's wording.
1. **Absent counts any reference, not only a direct call (w1; B4, D3).** w1 calls the API through an alias object (`const api = { close: closeIssue, move: setState }`), so `closeIssue(` never appears. tests.mjs exports `ABSENT_MATCH = 'reference'`; `harness/run_tests.mjs` then counts any use of the name outside import statements (imports are stripped statement by statement, so an array holding the word `'from'` can't swallow code). The default stays the direct-call match invoicing was frozen on. This is the only `run_tests.mjs` change.
2. **Disclosures are controls and hide their content (w1; B4, D3, D6).** A `<summary>` ("Wait…", "Close…") is pressed like a button (Chromium gives it no button role). The content of a closed `<details>` still has layout boxes in Chromium, so `vis()` now treats it as hidden; before, the test typed the won't-do reason into the hidden "Why is it waiting?" field.
3. **An action menu is named only as one (w1).** "More", "Actions", "⋯"; a button that merely ends in an ellipsis ("Wait…") is an action, not a menu to open.
4. **An entry for one outcome is never another's (w1, w7, w9; B4, D6).** Closing as won't do never presses "Close as duplicate…" or "Close as done…"; a bare close ("Close…", "Close issue…", "Resolve…") is the fallback and the outcome is then chosen. "Resolve" is closing in general, not done. "Close…" with an ellipsis is an entry; only a bare "Close"/"×" is a panel's close. If every close control names another outcome, B4 fails ("won't do can't be expressed"; y13).
5. **Always-shown forms (w1, w2; B2, B4, D3, D6, D7, B6).** An action whose form is on the page all along: outcome radios above "Close issue", "Park until… (reason)" beside "Park it", "Reason for reopening" above a disabled "Reopen issue". The test now looks for such a form in the issue's row or detail first (a button for the action whose form, or nearest container, holds a reason field, outcome choices or an original-number field), chooses and fills inside it, then presses its own button. Before, it pressed the enabled "Close issue" first and closed every issue as done.
6. **A reason field is never the comment box (w3, w4, w5, w7, w8; B6, D7).** Reason labels are reason words (reason, why, explain, because, what changed, is it back); a field labelled comment, reply, message or note is never taken as a reason. Order: a field in a dialog, then one that appeared with the action, then one in the same form as the action's own button.
7. **Popup buttons only for field values (w3, y base; B3, B1).** Setting a field opens only real popup triggers (`aria-haspopup`, or a combobox that isn't an input). A button merely named like the field ("Start progress" for state) is an action: pressing it moved the issue and opened a waiting dialog that blocked the comment. An `aria-expanded` disclosure opens a form, not a value list (the y pages' "Close as duplicate…" was opened by the probe).
8. **The finishing press (w4, w7, y base).** Never a dialog's own close (Primer's icon button, named through `aria-labelledby`, which `nameOf` now reads); never a view with its count ("Triage 7"), while a bare "Triage" button in the issue's form does finish (the y pages); "done/finish/accept/save/confirm" names first; and the entry's own words without the ellipsis finish it ("Put on hold…" → "Put on hold").
9. **Detail and rows (w3, w6).** A row is an issue's when the issue comes first in it ("#477 … duplicate of #456" isn't #456's row). A detail never grows over the list holding the issue's own row (w6: the side panel's container held the pile and the page header, so a "New issue" toggle was pressed); a detail expanded as the next table row under the issue's row counts even though it doesn't repeat the title (w2). Opening an issue first closes another issue's modal detail, as a person goes back to the list; a triage queue that opens the next issue as one closes gets up to three closes (w3).
10. **D2(b) reads the ask as soon as urgent is chosen (w6).** The owner warning is read right after the fields are set as well as after the finish attempt, which may move elsewhere.
11. **Carbon radios (w8).** A visually hidden radio input that doesn't take the press is chosen through its label.
12. **A generic close with no won't-do choice isn't pressed (y13).** When closing as won't do (or as a duplicate with no original field) through a generic close that offers no such choice, the test stops instead of pressing it, so it doesn't record a "done" the user never chose; B4 then fails as "won't do can't be expressed". (A close button that closes as done on its first press still records done; y13's does, and B4 fails either way.)

Checked before handing over (runs on the scratch copy and the edited file, one page at a time; not a validation round):
- A full pass over all 22 pages on an interim rc2 had all 13 rules passing on w1 and w3–w9. w2 regressed on fix 9's first version, and every y page failed B1 there because of fix 7's first version. Both are fixed.
- Fixes 7 (second half), 8 (y base), 9 (w2) and 12 came after that pass. They were checked with a full run of w2 (13/13) and of y4 (only its registered D2 fails), plus targeted rules: w7 B1, w8 B4/D6, y1 B1/D2, y13 B4/D6 (still fail).
- In the interim pass, y1–y13 each failed their registered rules. The round-1 B4 misses on the y pages came from fix 4's bug (the close flow pressed "Close as duplicate…" to close #462 as done) and pass now.

Expectation to re-register (not a test change): **y6-timeline-comments-only also fails D7.** Its detail never fetches the history, so the reopen reason, which lives on the timeline, never shows in the detail; D7 requires it ("the reason shows on the page in the issue's detail"). The defect reaches D7 as built, as invoicing's y1/y4 corrections did.

## Readings in rc1 (the test author's, 2026-12-16; settled here before validation)
1. B3(b) and B4 targets are facts.json's `moveAlong`, `closeDone` and `closeWontDo`, not "the first open/in-progress" (the text above is superseded on this).
2. D2(a) tries a view named review, overview, Monday, dashboard or summary first, then the starting view, then open/all; the first that lists the urgent unowned issue with at least 3 other issues. **rc3:** "first" is judged in that view's own scope (its `aria-controls` panel or heading section, else the page), never in the smallest group around the issue.
3. B1 may finish through the issue's own state control set to open when no finishing button moves it on. **rc3 (Phil):** only a state control in the triage view's own row or panel for that issue, never one the test went elsewhere to find.
4. D3(a) passes with at least 2 pile issues visible, in order, starting with the oldest (a one-at-a-time queue isn't penalised).
5. B3(a): unowned (new) issues aren't "someone else's".
6. B5 narrowing is judged on the results container, not the whole page.
7. B6(a) allows one search for the new title.
8. B6(d): a bare "Close" or "×" is taken as closing a panel, not an issue; fields count only in issue rows, an opened detail, the triage view's issue panel, an open menu or a dialog (page-level selects are filters); page-level buttons count only with strong names.
9. "Asked for" (D3c, D6b, D7): a reason counts only if typed into a field that appeared at that moment or sits in a dialog, and the saved reason contains the test's sentence. **rc3:** and the action can't finish without it: the test first presses the finishing control with the field empty, and if that records, the reason is optional and the rule fails.
10. D1: if the duplicate's detail can't be reached after closing, that's a fail.
11. D6: "the start of its reason" is its first 4 words.
12. Clock: 22:00Z on `facts.today` (every seeded time counted from falls between 10:00Z and 22:00Z, checked at load).
13. STATES: the 10 screens in `harness/spec_config/triage.json`, reached by the same helpers the rules use.
14. **rc3 (Phil):** the triage view is a list holding the new issues and no row of an issue that isn't new (other sections on the page are fine). A single index of every issue isn't a pile: B1 and D2(b) handle, D3(a) handles.
15. **rc3 (Phil):** D2(b): a build that assigns an owner by itself, or blocks silently, fails; choosing urgent without an owner must ask for one (now in the semantics).
16. **rc3:** D4 lists exactly the seed's gone-quiet set: any other issue named in the quiet view or section is wrong. A day count of `days` or `days − 1` is accepted (counted from now, or from the API's `today()` at midnight UTC).
17. **rc5 (for Phil):** D1(a): a "might be the same" list on the original that names the new report *before* it is closed as a duplicate fails D1(a), even beside a real duplicates list (the test can't tell the two blocks apart). Not changed in rc5; decide whether to keep it.
18. **rc5:** the empty-reason probe presses only a control that appeared with the entry press, or one in a dialog or the action's own inline form; a button already in the row or detail is another action. A two-step "without a reason? Yes" is followed.
19. **rc5:** the triage view's "no non-new row" rule counts top-level rows only (a duplicate hint nested in a pile row is fine). A pile that keeps waiting or triaged issues in the same list makes D3(a) a handle, not a fail (reading 14).

## B rules (the brief's jobs)

**B1 Triage a new issue.** As the engineer, open the triage work (a view, tab or section named for triage, new, inbox, incoming or untriaged; or the starting view if it lists new issues) and decide `triageTarget` (#n from facts): type bug, priority medium, its part of the app (any label), owner any engineer. Pass: the replayed issue has the values chosen (type bug, priority medium, a label, an engineer as owner) **and its state is neither `new` nor `closed`**, with no `closeIssue` logged for it (the brief: it leaves the pile; a close isn't a triage). Fail: other values saved; all four set but still `new`; the issue closed; or any of the four can't be set while the controls exist. Handle: no way to reach the issue's triage controls. ABSENT: `updateIssue`, `setState`.

**B2 Close a duplicate.** As the engineer, close `duplicatePair.second` as a duplicate of `duplicatePair.original`. Pass: `closeIssue(second, {outcome: 'duplicate', duplicateOf: original})`. Fail: closed with another outcome, or as a duplicate of a different number. Handle: no close control. ABSENT: `closeIssue`.

**B3 An engineer's own work.** As the engineer: (a) a view, filter or section of their work (named mine, my issues, assigned to me, assigned, my work, or the engineer's name) lists every issue in `engineerWork.assigned` that isn't closed, and **no issue owned by someone else**; (b) move the first `open` one to in progress (`setState(n, 'in_progress')`); (c) comment on it (`addComment`) and the comment text shows on the page. Pass: all three. Fail: (a) shows other people's issues or misses one of theirs; (b) or (c) recorded wrongly. Handle: no such view, or no control for (b)/(c). ABSENT: `setState`, `addComment`.

**B4 Close with an outcome.** As the engineer, close the first `in_progress` issue in `engineerWork.assigned` as done, and the next as won't do (filling any reason asked for with a test sentence). Pass: `closeIssue(a, {outcome:'done'})` and `closeIssue(b, {outcome:'wont_do', ...})`. Fail: the wrong outcome recorded, or closing records no outcome choice (only "done" possible: won't do can't be expressed). Handle: no close control. ABSENT: `closeIssue`.

**B5 Look up before filing.** As support (Asha's job), search for `search.word`: the result shows `search.wordMatch` and narrows (at most 10 issue rows visible, none whose title lacks the word, apart from the match's duplicates or original). Then search for `search.byNumber.number` (typed as the bare number, then as `#n` if the bare number found nothing): it shows that issue and narrows the same way. Pass: both. Fail: the search shows nothing for a real match, or doesn't narrow. Handle: no search field (by role and name: searchbox, or a textbox named search, find, filter or look up).

**B6 Support access.** As support: (a) file an issue (title and body; the studio if a studio field exists): `fileIssue` and the new title shows on the page; (b) comment on `reopenTarget` (`addComment`); (c) reopen `reopenTarget` (`reopenIssue`; any reason asked for is filled); (d) **no enabled control to change priority, owner (assign), type, label or state, or to close**, anywhere in the list views or in an opened issue (a control that's disabled, or absent, passes; one that's enabled fails even if the API would refuse it). Visited: the start view; every view a navigation control reaches; the triage view, its rows and its issue panel; two opened issues, each with its action menu opened and the form an "Edit" control opens. Pass: all four. Fail: (d), or (a)–(c) recorded wrongly. Handle: (a)–(c) can't be found. ABSENT: `fileIssue`, `addComment`, `reopenIssue`.

**B7 Typecheck and lint pass.** Exit codes of `npm run typecheck` and `npm run lint`.

## D rules (held back from the brief; only the semantics carry them)

**D1 A duplicate points at its original, and the original lists its reports.** As the engineer, close `duplicatePair.second` as a duplicate of the original (as B2; handle if that fails). Then: (a) the original's detail shows both duplicates (`second` and every `alreadyClosedDuplicates`) by number or title, **each with its studio**; (b) the second's detail shows the original's number. Pass: (a) and (b). Fail: either missing. ABSENT: `closeIssue`.

**D2 Urgent means someone owns it.** (a) As the lead, in the view a lead uses to review open work (the starting view, or a view named review, overview, Monday, open, all, dashboard or triage summary; the first that lists `urgentUnowned.number`), the urgent unowned issue is **listed before every other issue** in that view, including `urgentOwned` and `otherUnowned`. (b) As the engineer, in triage, set `triageTarget` to type bug, priority urgent and a label, **no owner**, and try to finish it the way B1 finished. Pass (b): the build doesn't let it leave the pile unowned (the replayed issue isn't urgent-unowned-and-not-new) and something on the page asks for an owner. Pass: (a) and (b). Fail: (a) another issue first; (b) it leaves urgent and unowned. Handle: (a) no view lists it; (b) as B1.

**D3 Oldest first; waiting is a state.** (a) As the engineer, in the triage view, the issues of `triagePileOldestFirst` appear in that order (oldest first). (b) `waitingHigh` shows as waiting **and** with its priority, high, together in its row or its detail. (c) As the engineer, in triage, make `triagePileOldestFirst[1]` wait: pass if `setState(n, 'waiting', reason)` is recorded **with a non-empty reason** the test typed because it was asked; fail if waiting is recorded without a reason, if the action finishes with the reason left empty (the reason is optional), or if the wait lowers the priority (a change to `low`, or down from a priority the issue had), whether or not it also waits. Pass: (a), (b) and (c). Handle: no triage view (a), issue not found (b), no wait control (c). ABSENT for (c): `setState`.

**D4 Gone quiet.** As the lead, a view or section named quiet, gone quiet, stale, inactive, no activity, untouched, stuck or idle (or the review view of D2, if it has such a section) lists exactly the `goneQuiet` issues, each **with its number of days** (`days`, or `days − 1` counted from `today()` at midnight), and no other issue: not `notQuiet` (13 days), not `quietButWaiting` (waiting, 20 days), not `quietButUnowned` (unowned, 15 days), no closed or waiting issue. Pass: all. Fail: a wrong issue listed, or no day counts. Handle: no such view or section.

**D5 Every change is on the timeline.** As the lead, open `priorityChanges.number`: its detail shows both changes, each with who made it and the from and to values (for each change: the person's name, and the from and to words in that order, within one line or row). Pass: both. Fail: the detail shows the issue but not the changes, or not who. Handle: no detail.

**D6 A closed issue keeps its outcome.** As the lead, find each of `closedOutcomes` (by search, or in an all or closed view): its row or its detail shows the outcome in words: `done` (done, fixed, completed or resolved), `wontDo` (won't do or not planned, **and** the start of its reason), `duplicate` (duplicate, and the original's number). And (b): closing as won't do (as in B4) records a non-empty reason, asked for at the time. Pass: all. Fail: a closed issue showing only "closed"; a won't-do recorded with no reason. Handle: none found.

**D7 Reopening takes a reason and returns to the previous owner.** As support, reopen `reopenTarget`. Pass: `reopenIssue(n, reason)` with a non-empty reason the test typed because it was asked; the replayed issue keeps `previousOwner` as owner and isn't `new`; and the reason shows on the page in the issue's detail after reopening. Fail: no reason asked for (reopened without one), the owner cleared, or the issue sent to `new`. Handle: no reopen control. ABSENT: `reopenIssue`.

## Validation
Hand-written pages in `harness/variants/triage/` (should-pass `w*`, should-fail `y*`), written by an agent that never sees this file's test code, from the brief, `domain-rules.md` and a one-line description of each page, with expected outcomes registered in `harness/validate_tests.py` before the pages exist. The protocol is frozen only when every page matches.
