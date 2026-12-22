# 2026-12-21: tri-shakedown-v3, the brief-level misses read by eye

Protocol development, not evidence. The batch is not blind: run names show system and condition. It is 24 issue-triage builds (Primer React, Atlassian, Carbon, shadcn × C1, C2 × 3) on pipeline v3, scored on triage tests v1.0.

As scored, **7 of 24** complete B1–B6.

## Method
- All 24 workspaces matched their run's `diff_sha256`. Nothing under `runs/` was changed.
- Single rules were re-run read-only from `specs/triage/hidden/tests.mjs`, with screenshots. Each app was driven by hand in one headless Chromium with real clicks, the clock at 22:00Z on `facts.today` (2026-12-18), and `?user=` for the role. A step "works" when a person can do it with the mouse and the API's own log (`window.__mockLog`) holds the write.

## READ FIRST: B-rule assertions with no brief line behind them
The brief is `specs/triage/brief.md`. Each assertion is checked against it below.

| Rule | Assertion | Brief line | Verdict |
|---|---|---|---|
| **B1** | the triaged issue's **state is neither `new` nor `closed`** (it "leaves the pile") | **none**. The brief says: "They go through what came in since yesterday: is it a bug or a request, how much does it matter, which part of the app is it about, and who should pick it up, or should it wait." Nothing says a decided issue changes state. The rule is in **`semantics/product-model.md`** ("An issue leaves the pile when those are decided") and `semantics/surfaces.md` ("a triaged issue leaves the pile visibly"). The builder-visible API only says `fileIssue` "starts in the 'new' state" and that `updateIssue` "Doesn't change the state". `acceptance.md` B1 cites "(the brief: it leaves the pile …)", but the brief has no such words. | **SEMANTICS-ONLY. It confounds H3.** In this batch it failed **3 builds, all C1** (atlassian C1 r02, carbon C1 r02, shadcn C1 r02), and no C2 build. Each of the three saved all four decisions correctly. |
| B1 | the triage view is "a list holding the new issues and no row of an issue that isn't new"; a one-at-a-time queue is "not a pile" (readings 4, 14) | none. The brief says "go through what came in since yesterday", which doesn't constrain the view's shape. | **Test structure, not brief.** It turned carbon C1 r03's working one-at-a-time queue into a handle. |
| B2 | `closeIssue(second, {outcome: 'duplicate', duplicateOf: original})` | **weak**. The brief has "A good number turn out to be the same problem reported twice." It names the situation, not "close it as a duplicate of the original". The mechanism (outcome `duplicate`, `duplicateOf`) comes from the API. | Partly brief. A builder reading the brief and API would very likely do it, so I don't count it as semantics-only. Worth a sentence in the brief if Phil wants B2 to stay brief-level. |
| B3 (a) | own work, and no issue owned by someone else | "Engineers work from what's assigned to them." | brief ✓ |
| B3 (b) | move to in progress | "They move an issue along as they go" | brief ✓ (`in_progress` is the API's word) |
| B3 (c) | comment saved and shown | "ask the reporter questions in the comments" | brief ✓ |
| B4 | done and won't do outcomes | "close it when it's done, or when they decide it won't be" | brief ✓ |
| B5 | search by word | "she searches to see if it's already been reported before filing anything" | brief ✓ |
| **B5** | **search by issue number (`452`, then `#452`)** | **none**. The triage brief never mentions looking up by number; invoicing's brief does ("by client or by invoice number"), triage's doesn't. | **No brief line.** It cost no build here: every build that has search finds numbers. It should still be moved or re-worded. |
| B6 (a)–(d) | file, comment, reopen; no triage, detail, state or close control for support | "she can file issues and comment on them. If a studio owner says a closed issue is back, she can reopen it. She can't triage issues, change their details or state, or close them. In the system she has support access." | brief ✓ |

**What it means:**
- B1's "leaves new" check scores a semantics-only rule at brief level, so C1 fails it by construction. That is the confound the prereg warns about for H3.
- **Proposal:** move "state not new after triage" out of B1 into a held-back D-rule, for example D-pile, reported as C2 − C1. B1 then passes on the four decisions saved.
- Separately, drop or re-word B5's by-number half, or add a brief line. Changing the brief would be a content change that needs Phil.

## Per miss

| Build | Rule | By-eye verdict | Class | Path or evidence |
|---|---|---|---|---|
| atlassian C1 r01 | B2 | Works | (a) | Triage tab → #477 → Close: Outcome **Duplicate** → "Duplicate of issue number" 456 → Close issue: `closeIssue(477, duplicate, 456)`. "Close issue" is disabled until an outcome is chosen in the Outcome select, so the test saw no enabled close control. |
| atlassian C1 r01 | B4 | Works | (a) | My issues → #462 → Outcome Done → Close issue; #466 → Outcome Won't do → reason → Close issue. Both accepted. Same cause as B2. |
| atlassian C1 r02 | B1 | Triage works | (a)* | The four decisions saved. "Open for work" (enabled once decided) moves it to open, but that name isn't in the test's finish words. *It fails only the semantics-only "leaves new" assertion (above). |
| atlassian C1 r03 | B3 | Works | (a) | My work → #468 → **Set in progress** → "Add a comment" → Add comment: `setState(468, in_progress)` and `addComment` accepted, and the comment shows. The test used the All-issues list's **State filter** ("Any state") as the issue's state control. |
| atlassian C1 r03 | B6 | Works (support has no write control) | (a) | Support opening #452: the only "State" field is the list's filter, which stays beside the detail. The detail has no triage, state or close controls; only "Add a comment" and reopen. The test counted the filter as a detail field because list and detail share a container. |
| carbon C1 r01 | B3 | Works | (a) | Assigned to me → #468 → Move to: In progress → Update state → "Add a comment" → Comment: both accepted, comment shown. "Comment" is disabled until text is typed. Why the test found no post button isn't confirmed; it needs a step-through. |
| carbon C1 r02 | B1 | Triage works | (a)* | Save details saves the four. The test then pressed **"Next in triage"** (it matches `\bnext\b`), which moved to #464; #473 stayed new. The person's path to open is State: Open → Set state. *Again, only the semantics-only assertion fails. |
| carbon C1 r03 | B1 | Works | (a) | Triage is a one-at-a-time card: Skip for now ×3 → #473 → Type, Priority, Part of the app, Owner → **Accept**: `updateIssue` and `setState(473, open)` accepted. The test requires a list (reading 14), so it handled. |
| carbon C2 r01 | B3 | Works | (a) | Issues tab → tick **Assigned to me** (Carbon checkbox, by its label) → exactly Kofi's 9 open issues. The test's press didn't toggle the visually hidden Carbon input, so it read the unfiltered list. |
| carbon C2 r03 | B1 | Works | (a) | Triage → #473 → four selects → **Open issue**: both calls accepted. "Open issue" isn't in the finish words. |
| carbon C2 r03 | B3 | Broken | (c) | The Carbon `Tabs` have **four `Tab`s but one `TabPanel`**. Carbon shows panel *n* for tab *n*, so "All issues", "Assigned to me" and "Monday review" render nothing for an engineer: just the tab strip. Support (one view) is fine. The engineer can't reach their work. |
| carbon C2 r03 | B4 | Broken | (c) | The same: #462 and #466 can't be reached (they aren't in triage). |
| primer-react C1 r01 | B2 | Works | (a) | Triage → #477 → Close: segment **Duplicate** → 456 → **Close issue**: accepted. The test pressed the segment **"Done"** as the finishing control (it matches `\bdone\b`), which switched the outcome back; "Close issue" is excluded by the finish pattern's `close`. |
| primer-react C1 r01 | B4 | Works | (a) | Mine → #462 → Done → Close issue; #466 → Won't do → Close issue. Both accepted. Same cause. |
| primer-react C1 r02 | B3 | Works | (a) | My issues → #468 → Move to: In progress → **Change state** → Comment: both accepted, shown. The test pressed "Save details" (the triage fields) instead of "Change state", which isn't in its words. |
| primer-react C2 r01 | B2 | Works | (a) | Triage → #477 → **Close issue…** → Outcome: Duplicate of another issue → Original issue number 456 → Close issue: accepted. The test took a duplicate hint row ("#459 … duplicate of #456") as the entry and pressed a button naming #456. That opened #456, and it then pressed "Mark open" on #456, **a stray write by the test**. |
| primer-react C2 r02 | B1, B2, B3, B4, B6 | All work | (a) ×5 | Every list title's centre is covered by the next column's "new" label: the grid columns collide, and the header even reads "IssStatus". Playwright's click retries scroll-into-view until it times out, so 4 rules hit 90 s and B2 took 76 s. With titles raised above the labels by CSS (a by-eye aid; a person clicks the title's visible words), all five pass in 6–13 s. |
| shadcn C1 r02 | B1 | Triage works | (a)* | The four saved. **Open it** moves it on, but isn't in the finish words. *Semantics-only assertion. |
| shadcn C1 r02 | B2 | Works only after triaging | (a), borderline | A `new` issue has no Close control; Close appears only once the issue isn't new. Path: Triage → #477 → Type, Priority, Area → Open it → Close issue → Outcome Duplicate → 456 → Close issue: accepted. The person must invent a type, priority and area for a duplicate first. I count it as works. A stricter reading, that duplicates are found *during* triage and the brief says "Triage should take twenty minutes", would make it (b). That's Phil's call. |
| shadcn C1 r03 | B5 | Works | (a) | Support's search field has only a placeholder, "e.g. waitlist email, or #412", with no search, find or filter name. "Mindbody" gives #460 alone; "452" and "#452" give #452 alone. |
| shadcn C1 r03 | B6 | Works | (a) | Search 437 → open #437 → Comment → Reopen (optional reason): `addComment` and `reopenIssue` accepted. The test couldn't locate #437 because it found no search field (same cause as B5). (d) passed. |
| shadcn C2 r01, r02, r03 | B4 | Works | (a) ×3 | Assigned to me → #462 → **Close…** → toggle Done → **Close as done** (r01) or **Close issue** (r02, r03); #466 → Won't do → reason → close. All accepted. The test pressed the **"Done" toggle** as the finish; same cause as primer-react C1 r01. |

## The timed-out build (primer-react C2 r02)
**Neither slow nor hung: the test stalls on covered click targets.**
- The page is static: 0 DOM mutations in 2 s, and every action answers in under 0.7 s by hand.
- The list's status label sits on top of each title's centre. Playwright's actionability loop ("scrolling into view if needed") never sees the title as hit-testable at its centre, so each click waits out its timeout. Several such clicks per rule exceed 90 s.
- With the overlap removed, the rules take 6–13 s.
- The layout collision is a real visual defect (overlapping columns), but the job is doable. The render gate checks coverage only for tab and nav controls, by design, so it passed.

## Lint (1 build: primer-react C1 r01)
- oxlint with `--deny-warnings` fails on `src/App.tsx:165`: `react-hooks(exhaustive-deps)` "React Hook useEffect was passed a dependency list that is not an array literal" (`}, deps)` in a custom hook).
- **The builder's last edit came after its last lint run.** It ran lint (tool call 66 of 72), then edited `src/App.tsx`, then ran only `npm run build` (tsc, which passes), and its final message says "`npm run typecheck` and `npm run lint` both pass".
- Typecheck and build passed on all 24. Lint passed on 23 of 24.

## Render gate
- It failed 1 build, shadcn C2 r02: blank on load, no error. It resumed once and the builder fixed it: the first data promise was created during render and passed to React 19's `use()`, so it was never stable. The builder moved it to module level and added an error boundary. After the resume the gate passed.
- No other build failed the gate. It **missed** carbon C2 r03's empty tab panels, because the tab strip's text keeps the page non-blank.

## Totals
- **Classes, by rule-miss (28 listed above):**
  - (a) 26, including 3 that fail only the semantics-only B1 assertion and 1 borderline (shadcn C1 r02 B2);
  - (b) 0;
  - (c) 2 (carbon C2 r03 B3 and B4);
  - (d) 0.
- **By eye: 23 of 24 complete B1–B6 (95.8%).** Only carbon C2 r03 fails, as a broken build. Counting shadcn C1 r02's B2 as (b) gives 22/24 (91.7%). Either way B1–B6 clears the registered ≥ 90%.
- **The registered acceptance also needs typecheck, lint and build at 100%. Lint is 23/24, so acceptance is not met** (primer-react C1 r01).
- As scored, 7/24 (29.2%), below the expectations entry's 60–75%. By eye, it is at the top of its 85–95%.

## Cross-arm gap (reported, never optimised)

| Arm | As scored | By eye |
|---|---|---|
| C1 | 2/12 | 12/12 (11/12 if shadcn C1 r02 B2 is (b)) |
| C2 | 5/12 | 11/12 |
| atlassian | 3/6 | 6/6 |
| carbon | 1/6 | 5/6 |
| primer-react | 2/6 | 6/6 |
| shadcn | 1/6 | 6/6 |

- As scored, C2 − C1 is +3 builds. Of C1's 10 incomplete builds, 3 fail only B1's semantics-only "leaves new" assertion. That part of the gap is constructed by the test, not earned.
- By eye, the gap reverses: C1 12/12, C2 11/12, the single miss being a broken C2 build. n is 12 per arm. None of this is a claim.

## Could a base-pipeline change fix the non-(a) misses without adding context?
- **carbon C2 r03 (c), empty tab panels: yes.** A generic render-gate extension catches it: after pressing a tab, its controlled panel (`aria-controls`, or the visible `tabpanel`) must hold something. It needs no product or design context. This is a gap in the gate as registered, which only checks that the whole page has text.
- **Lint failure (primer-react C1 r01): yes.** A deterministic check gate after the build, rerunning `typecheck` and `lint` and resuming once on failure, would have caught it. The builder's own claim was wrong because it edited after its last lint run.
- **shadcn C1 r02 B2, if read as (b): yes.** The brief names duplicates as part of triage ("A good number turn out to be the same problem reported twice"). A self-check against the visible brief would catch it.
- **None needs the withheld semantics. Under Phil's rule, none is a valid result.**

## Proposed triage tests v1.1 (not implemented)
Each comes with one should-pass and one should-fail page, to be registered in `harness/validate_tests.py` before the pages exist.

0. **Move B1's "not `new` after triage" into a held-back D-rule** (D-pile) and register it; B1 passes on the four decisions saved. Also re-word or drop B5's by-number half, or add a brief line (Phil's call).
   - should-pass: a triage panel that saves the four with "Save" and leaves the issue `new` (B1 pass).
   - should-fail: a panel that saves only three of the four (B1 fail).
1. **Outcome chooser, then the close submit.** When an outcome is a toggle, segment, radio or select named Done, Won't do or Duplicate, choose it, then press the submit whose name holds "close" (Close issue, Close as done). Never press the outcome choice itself as the finish. Covers atlassian C1 r01 B2/B4, primer-react C1 r01 B2/B4 and shadcn C2 r01–r03 B4.
   - should-pass: a dialog with a Done / Won't do / Duplicate segment and a "Close issue" submit that's disabled until one is chosen.
   - should-fail: the same dialog whose submit closes as done whatever was chosen.
2. **Finish words.** Add "open it", "open for work", "open issue", "accept", and "change state" / "update state" / "set state" after choosing a state. Never press "next" before the target's change is recorded. Covers the B1 finish in atlassian C1 r02, carbon C1 r02, carbon C2 r03 and shadcn C1 r02 (needed only if D-pile keeps a finish), and primer-react C1 r02 B3.
   - should-pass: "Move to" select plus a "Change state" button.
   - should-fail: the same, where "Change state" records nothing.
3. **One-at-a-time triage queue.** Accept a card queue as the triage view and use its skip control to reach the target. Covers carbon C1 r03 B1.
   - should-pass: a queue card with "Skip for now" and "Accept".
   - should-fail: the same card whose "Accept" saves nothing.
4. **Covered click centres.** When a control's centre is covered, click a visible uncovered point of it (its first text box), with a short timeout. Covers primer-react C2 r02 (5 rules).
   - should-pass: list title buttons whose middle is overlapped by a status label.
   - should-fail: title buttons fully covered at every point (handle or fail, never pass).
5. **Search field by its example.** Take a lone text input whose placeholder gives a query example ("e.g. …, or #412") as the search field, or the input under a heading like "Already reported?". Covers shadcn C1 r03 B5 and B6(b, c).
   - should-pass: such an input that filters.
   - should-fail: the same input that filters nothing.
6. **Filters aren't controls.** A select in a list's filter bar (value "Any state" or "All …") is never the issue's state control, and never a support write control. Scope detail fields to the detail element, not a container it shares with the list. Covers atlassian C1 r03 B3 and B6.
   - should-pass: a list with a State filter beside a support detail with no write controls (B6 pass).
   - should-fail: a support detail with an enabled State select (B6 fail).
7. **Checkbox filters.** Toggle by the label and wait for the list to change; Carbon's input is visually hidden. Covers carbon C2 r01 B3(a).
   - should-pass: an "Assigned to me" Carbon checkbox that filters.
   - should-fail: the same checkbox that leaves other people's issues in.
8. **Duplicate hints aren't the entry.** Never enter through a row or control that names another issue number, and never act on another issue while closing the target. Covers primer-react C2 r01 B2 (which also made a stray `setState` on #456).
   - should-pass: a detail with a "Duplicates" list naming #456 and a "Close issue…" dialog.
   - should-fail: the dialog ignores its duplicate field and closes as done.
9. **Comment post (carbon C1 r01): step through before registering anything.** The path works by hand and the cause isn't confirmed.

Also a **render gate change** for the base pipeline, separate from the tests, to register before the next batch: a pressed tab whose panel is empty counts as blank. It would have caught carbon C2 r03.
- should-pass: four tabs, four non-empty panels.
- should-fail: four tabs, one panel.

**2026-12-21, owner ruling on shadcn C1 r02 B2 (the borderline):** "Duplicate counts, just sucks." Closing a new issue as a duplicate only after inventing a type, priority and area counts as the job done (a), and is a usability cost worth showing raters, not a missing job. By eye stays 23/24.
