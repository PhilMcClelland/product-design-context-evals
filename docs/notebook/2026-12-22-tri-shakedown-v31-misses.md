# 2026-12-22: tri-shakedown-v31, the brief-level misses read by eye

Protocol development, not evidence. The batch is not blind: run names show system and condition. It is 24 issue-triage builds (Primer React, Atlassian, Carbon, shadcn × C1, C2 × 3) on base pipeline v3.1, scored on triage tests v1.1 (frozen 2026-12-22, tag `triage-tests-v1.1`). This is v1.1's out-of-sample check: none of these builds was seen while v1.1 was written.

As scored, **10 of 24** complete B1–B6. The expectations entry said 21–24.

## Method
- Scores are each run's `tests-tri-v1.1.json` in the read-only copy `<workdir>/tri11-runs/2026-12-21-tri-shakedown-v31/`.
- All 24 kept workspaces (`<workdir>/w/<workspace_id>/repo`) matched their run's `diff_sha256`, computed with a throwaway git index so the workspace's own index wasn't touched. Each was built with its own vite into `/tmp` (`vite build --outDir`), served with `vite preview --outDir`, and the digest re-checked unchanged afterwards. Nothing under `runs/` or the workspaces was written.
- Each app was driven by hand in one headless Chromium (one at a time) with real clicks, the clock at 22:00Z on `facts.today` (2026-12-18), and `?user=` for the role. A step "works" when a person can do it with the mouse and the API's own log (`window.__mockLog`) holds the right write.
- Where the cause of a miss wasn't visible from the evidence, the single rule was re-run read-only from the frozen `specs/triage/hidden/tests.mjs` against the same build (carbon C1 r01 B6, primer-react C2 r02 B4, primer-react C2 r03 B3, shadcn C1 r02 B6). For shadcn C1 r02 B6 an input/click recorder showed what the test typed where.
- Every brief line a B-rule leans on was already audited in the v3 notebook; v1.1 moved the two assertions without a brief line out to Dpile and Dnum. No new brief question came up here.

## Gates (v3.1)
- Typecheck, lint and build: **24/24**. The new typecheck-and-lint gate passed every build on its first run.
- The render gate's new empty-tab-panel check fired once: atlassian C1 r01, "tab without panel" on all four tabs. The builder was resumed once and the gate passed after. No other gate failed or resumed.

## Per miss
19 rule-misses on 14 builds.

| Build | Rule | By-eye verdict | Class | Path or evidence |
|---|---|---|---|---|
| atlassian C1 r01 | B6 (b, c) | Works | (a) | All issues tab → **Show: Closed issues** (an Atlaskit select, default "Open issues") → #437 → "Add a comment" → Comment; "Why is it back? (optional)" → Reopen issue: `addComment(437)`, `reopenIssue(437, reason)`, comment shown, state Open. The search only searches inside the chosen scope, so "437" under "Open issues" says "No issues match". The test never changed the scope ("#437 not found"). (a) and (d) already passed. |
| atlassian C1 r02 | B2 | Works | (a) | Triage → #477 → **Closing as** (Atlaskit select) → Duplicate → "Duplicate of issue number" 456 → Close issue: `closeIssue(477, duplicate, 456)`. A new issue has the close form too. The outcome select is labelled "Closing as", not "Outcome", so v1.1 item 1 didn't take it as a close form ("no close control"). The test's triage-first detour (item 19) then pressed **Accept issue** on #477, a write a person closing a duplicate wouldn't make. |
| atlassian C1 r02 | B4 | Works | (a) | My work → #462 → Closing as: Done → Close issue; #466 → Closing as: Won't do → "Why won't it be done? *" (required) → Close issue. Both accepted. Same cause as B2. |
| atlassian C1 r03 | B6 (b) | Works | (a) | Search 437 → #437 link → "Add a comment" → **Comment**: `addComment(437)`, shown. The test pressed "#474 Clients charged…", a button in the detail's **"Possibly the same problem"** list, as the post button. Reopen and (d) passed. |
| atlassian C2 r02 | B1 | Works | (a) | Triage (7) → #473 → Type Bug, Priority Medium, Part of the app Booking, Owner Kofi → **Assign and open** (enabled once all four are set): `updateIssue(473, {bug, medium, booking, kofi})` and `setState(473, open)`. The build saves nothing until that press. "Assign and open" isn't a finish or save name, so the test pressed nothing and found nothing saved. |
| atlassian C2 r02 | B6 (a) | Works | (a) | New issue → Title, Studio, Details → **File issue**: `fileIssue({…, studio: 'Bloom Barre'})`, title shown. The composer opens inline above the issue list. The test pressed the first list row ("No priority #464 …") as the submit. Comment, reopen and (d) passed. |
| atlassian C2 r03 | B2 | Works | (a) | Triage → #477 → **Close as duplicate** → "Original issue number" 456 → the second **Close as duplicate**: `closeIssue(477, duplicate, 456)`. The entry and the submit have the same name, and the entry stays on screen. The test pressed the entry again ("nothing saved"). |
| atlassian C2 r03 | B4 | Works | (a) | Assigned to me → #462 → **Close issue** → Outcome Done → the second **Close issue**; #466 → Close issue → Outcome Won't do → "Why it won't be done" (required; submit disabled until filled) → Close issue. Both accepted. Same cause as B2. |
| carbon C1 r01 | B6 | Works | (a) | Timed out at 90 s. Re-run alone with a 300 s budget: **pass in 90.8 s** (file, comment, reopen, no support write controls). By hand: Find or file → title, details, "Studio that reported it" → File issue; search 437 → #437 → Add comment; Reopen. All accepted. The rule's tour of every view on this Carbon build takes about the whole budget. |
| carbon C2 r01 | B1 | Works | (a) | Triage (7) → #473 → Type **Bug** (Carbon radio, by its label), Priority Medium, Part of the app Booking, Owner Kofi → **Move to open**: `updateIssue` with all four and `setState(473, open)`. As atlassian C2 r02, the four are saved only by the finish, and "Move to open" isn't one of the test's names. |
| primer-react C1 r01 | B2 | Works | (a) | Triage → the #477 card → **Details** (opens a dialog) → Outcome Duplicate → "Duplicate of #" 456 → Close issue: accepted. In the triage view a card's title is a heading, and only "Details" opens it, so the test saw no close control. Its triage-first detour then pressed **Triage and open** on #477 (a stray write) and still found none. |
| primer-react C1 r02 | B3 (c) | Works | (a) | My work → #468 (full-page detail) → Move to In progress → Update state → "Add a comment" → Comment: `setState(468, in_progress)`, `addComment(468)`, shown. The test's (b) passed. For (c) it reported "no comment box (detail already open)", although the box is on the same page. |
| primer-react C2 r01 | B6 (a) | Works | (a) | New issue → side panel (an unnamed `complementary`) → Title, Details, Studio → **File issue**: `fileIssue({…, studio: 'Bloom Barre'})`, title shown. The test pressed a list row ("High #432 …") as the submit, as with atlassian C2 r02. |
| primer-react C2 r02 | B4 | Works | (a) | Assigned to me → #462 → State: **closed…** → dialog "Close #462" → Outcome Done → Close issue; then #466 → State: closed… → Outcome Won't do → "Why won't we do it? *" → Close issue. Both accepted. The test closed #462 this way, then reported "no close control" for #466 on the same page (deterministic, reproduced). It didn't open #466's detail. |
| primer-react C2 r03 | B3 (b, c) | Works | (a) | Issues → "Assigned to me" checked → #468 → **Start work** → Comment box → Comment: `setState(468, in_progress)`, `addComment(468)`, shown. The test pressed Start work, then took **Send back to triage** as the comment post ("send"), which logged **`setState(468, 'new')`**: a stray write by the test that undid (b). rc4 item 23 handled "send back" only inside a dialog. Here it's an inline detail. |
| shadcn C1 r02 | B2 | Works | (a) | Triage → #477 → Close: **Outcome** (Radix select) Duplicate → "Original issue number" 456 → **Close as Duplicate**: accepted. The test pressed **Set as duplicate**, one of the buttons beside each row of the "Might be the same as" hint list (each row names another issue). It saved nothing. |
| shadcn C1 r02 | B4 | Works | (a) | My work → #466 → Outcome: Won't do → Reason (optional) → **Close as Won't do**: accepted. The submit's name follows the chosen outcome. Before choosing it reads "Close as Done", so the test read it as a done-only close ("close controls exist, none for this outcome") and never opened the Outcome select for #466. Done on #462 passed. |
| shadcn C1 r02 | B6 (b) | Works | (a) | Search 437 → #437 dialog → "Add a comment" → **Post comment**: `addComment(437)`, shown. The recorder shows the test typed its comment into **"Reopening? Say why (optional)"**, the first textbox in the dialog, so "Post comment" stayed disabled ("no button posts the comment"). |
| shadcn C1 r03 | B3 (b) | Works | (a) | My issues → #468 → State toggle **In progress** → **Change state**: `setState(468, in_progress)`. The test located #468 by search in All issues and set that view's list **State filter** (Radix select showing "Any state") as the issue's state, then found no finish. (a) and (c) passed. |

## Totals
- **Classes, by rule-miss (19):** (a) 19; (b) 0; (c) 0; (d) 0.
- **By eye: 24 of 24 complete B1–B6 (100%).** No build fails a job a person can do.
- **Typecheck, lint and build: 24/24.**
- **The registered acceptance is met**: ≥ 22/24 complete every brief-level job (24/24), and the deterministic checks are at 100%.
- As scored, 10/24 (41.7%), well below the expectations entry's 21–24. By eye, it is at the top of that range.

## Support path spot-check (complete builds)
Six complete builds, one or two per system: atlassian C2 r01, carbon C1 r02, carbon C2 r03, primer-react C1 r03, shadcn C2 r01, shadcn C2 r02. As support (`?user=support`): the start view, every tab and nav view, then #474 (open, urgent, unowned) and #437 (closed) opened, and any menu, "more" or edit button pressed. Every visible enabled button, select, combobox, radio, checkbox and menu item was listed.
- Enabled controls found: New issue / File an issue / File issue, comment post (disabled until typed), Reopen / Reopen…, Back / Close panel / dialog Close and Cancel, search, and list filters (carbon C1 r02's State select offers "All / Not closed / New …": a filter, not a field).
- No control to change priority, owner, type, label or state, or to close. Nothing was written (`__mockLog` empty after each tour).
- The mock API also refuses support writes (`teamMember()`, used by the team-only calls), but B6(d) judges the screen, and the screens are clean. **No write access the tests might have missed.**

## Cross-arm gap (reported, never optimised)

| Arm | As scored | By eye |
|---|---|---|
| C1 | 4/12 | 12/12 |
| C2 | 6/12 | 12/12 |
| atlassian | 1/6 | 6/6 |
| carbon | 4/6 | 6/6 |
| primer-react | 1/6 | 6/6 |
| shadcn | 4/6 | 6/6 |

- As scored, C2 − C1 is +2 builds (11 rule-misses on C1 builds, 8 on C2). By eye the gap is 0. All of the as-scored gap is test-made. n is 12 per arm. None of this is a claim.
- Unlike v3, no miss here comes from a held-back assertion: these are all reach and recognition gaps, and they fall on both arms.

## Could a base-pipeline change fix the non-(a) misses without adding context?
- **There are none.** Every miss is a test gap, so no base-pipeline change is called for.
- v3.1's two changes did what they were registered to do. The lint gate left no lint failure (v3 had 1). The empty-tab-panel check caught and resumed one build (atlassian C1 r01), the kind that failed by eye on v3 (carbon C2 r03).

## Recurring test-gap patterns (described only; v1.1 is frozen)
v1.1 was registered to fix the v3 shapes. On 24 new builds, the same families came back in shapes the v1.1 pages didn't have.

1. **The four decisions saved only by a finish the test doesn't know** (2: atlassian C2 r02, carbon C2 r01, both B1). Neither build has a separate save: "Assign and open" and "Move to open" write all four and open the issue. B1 v1.1 presses "save or finish" names only, so it presses nothing.
2. **Close forms in shapes item 1 didn't cover** (7 misses on 5 builds):
   - an outcome select labelled "Closing as", not "Outcome" (atlassian C1 r02 B2/B4);
   - an entry and a submit with the same name, the entry staying on screen (atlassian C2 r03 B2/B4: "Close issue", "Close as duplicate");
   - a submit whose name follows the chosen outcome ("Close as Done" → "Close as Won't do"), read as a done-only close before the outcome was chosen (shadcn C1 r02 B4);
   - a triage card opened only by "Details" (primer-react C1 r01 B2);
   - a second close through a State select's "closed…" option, without opening the second issue (primer-react C2 r02 B4).
3. **A neighbouring button taken as the submit** (5):
   - an issue-row button in a list beside an inline or side-panel composer (atlassian C2 r02 B6, primer-react C2 r01 B6);
   - an issue named in a "Possibly the same problem" list (atlassian C1 r03 B6);
   - a hint row's "Set as duplicate" (shadcn C1 r02 B2);
   - "Send back to triage" outside a dialog (primer-react C2 r03 B3).

   The last one wrote `setState(468, 'new')` and caused its own fail.
4. **The wrong field** (3):
   - the comment typed into a reopen-reason box, the first textbox in the dialog (shadcn C1 r02 B6);
   - a list's Radix State filter showing "Any state" set as the issue's state, item 6 recurring on a shadcn select (shadcn C1 r03 B3);
   - a full-page detail's comment box not found (primer-react C1 r02 B3).
5. **Reach and budget** (2):
   - a closed issue hidden behind a default "Open issues" scope that search doesn't cross (atlassian C1 r01 B6);
   - B6's tour finishing in 90.8 s against a 90 s budget (carbon C1 r01).
6. **Writes by the test itself**: B2's triage-first detour (item 19) ran on two builds that do have a close control on new issues, unrecognised (atlassian C1 r02 "Accept issue", primer-react C1 r01 "Triage and open"); and the primer-react C2 r03 "send back" press above.

**What it means:** v1.1 matched the v3 notebook 23/24, but on unseen builds it scores 10/24 where a person completes 24/24. It was fitted to the shapes it was shown. Every miss is a recognition or reach gap, not a wrong verdict on a working build, and none is a false pass. The support spot-check found no write access the tests missed. For the batch, the as-scored numbers understate completion by about 14 builds in 24 at this rate, roughly evenly across arms. The by-eye column carries the acceptance.
