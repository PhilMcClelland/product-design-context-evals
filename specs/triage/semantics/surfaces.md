# Surfaces: Larkspur issues

A surface is a region classified by the kind of work it supports. Classify the surface first; its rules then decide interaction, density and visuals. Each rule carries its reason, so it isn't misapplied, and a layer tag: `[product]` for meaning, `[component]` for which component expresses a role and where it attaches, `[visual]` for tokens, contrast and accessibility.

| Surface type | The work | Where |
|---|---|---|
| Queue | Triage: deciding the new issues | The triage pile, oldest first (team only) |
| Index | Finding an issue; an engineer's own work | Every issue, searchable; "assigned to me" |
| Detail | Working one issue: comments, state, outcome | Opened from any row |
| Overview | Seeing what's slipping | The Monday review |
| Composer | Filing an issue | From the index (everyone) |
| Confirmation | Closing, waiting, reopening | In place, with the reason |

## Queue (triage pile)
- **Editing**: `[component]` type, priority, part of the app and owner are set on the issue itself, in the row or a panel beside the pile, without leaving the pile. Why: twenty minutes for ten issues leaves no time for page loads.
- **Order**: `[product]` oldest first, with each issue's age.
- **Primary action**: `[component]` decide this issue and go to the next. "Wait" and "close as duplicate" are as close to hand as assigning.
- **Content**: `[product]` possible originals: open or closed issues about the same part of the app with similar titles, so a duplicate is caught here.
- **Never here**: `[product]` an urgent issue left without an owner: choosing urgent without an owner asks for one, and the pile isn't done while one is.

## Index
- **Editing**: `[product]` none in the list; edits happen in the detail.
- **Primary action**: `[component]` search by words in the title or by number (#123 or 123). Results narrow as you type. Closed issues are found too, with their outcome, since that's often what Asha needs to tell a studio.
- **Content**: `[product]` for an engineer, "assigned to me" is one step away and shows only their issues that aren't closed.
- **Density**: `[visual]` medium. Seventy issues fit without paging.

## Detail
- **Content**: `[product]` the body; the outcome or the waiting reason where the state is shown; for a duplicate, a link to its original; for an original, its duplicates and their studios; then the timeline (comments and changes in one list, oldest first, each with who and when).
- **Editing**: `[component]` state, priority, owner, part of the app and type, each changed where it's shown. A comment box at the end of the timeline.
- **Access**: `[product]` for support access, only filing, commenting and reopening are offered.

## Overview (Monday review)
- **Editing**: `[product]` none; Wren opens an issue to act on it.
- **Order**: `[product]` urgent with no owner, then open by priority, then gone quiet (longest first, with days), then waiting with reasons.
- **Never here**: `[visual]` charts. Why: Wren is looking for specific issues to act on, not a trend.

## Composer (filing)
- **Editing**: `[product]` title, body, and the studio when it came through support.
- **Before filing**: `[product]` issues with similar titles are shown as the title is typed, open and closed. Why: Asha searches first; showing matches here catches the ones she misses.
- **Never here**: `[product]` type, priority, part of the app or owner. Those are triage's decisions.

## Confirmation
- **Waiting, won't do, reopening**: `[component]` the reason is asked for in place, in the same step as the action, and the action can't finish without one.
- **Close as duplicate**: `[component]` asks for the original's number and shows its title before closing.
- **Why it exists**: these are the decisions someone will question later.

## Cross-surface rules
- `[product]` An issue has one presentation: the row. The pile, the index, "assigned to me" and the Monday review are lists of the same row.
- `[component]` The same kind of edit opens the same way everywhere.
- `[visual]` State, outcome and priority are never colour alone; each carries a word. Why: accessibility, and Asha reads the word back to a studio owner.
- `[visual]` Colour, containers and icons must carry a role (recognition marker, status, control, structural container, content); otherwise drop them.

## Component roles
Element roles say what a mark *is*. Component roles say which component expresses an interaction and what a control acts on, which it shows by where it sits.
- `[component]` A view or mode switch is navigation: it sits with the views it switches (tabs or a segmented control above them), not in a toolbar beside an input. *Why*: placed beside the search box, it reads as a search filter.
- `[component]` A button acts on what's beside it. *Why*: proximity is how people read scope.
- `[component]` Never place a control where it can be read as acting on an input it doesn't act on.
- `[component]` Every surface you open has a way in and a way out: the detail opens from any row and closes back to the list where you were.
- `[component]` Panels and dialogs: a side panel or inline panel shows or edits one issue, beside the list it came from. A modal only confirms (closing, waiting, reopening, with the reason). *Why*: triage and the Monday review need the list in view.

## Grammar
Device order: space, then line, then a container only when the group is something the person acts on as one thing.

| Relationship | Where it appears | How it is drawn | Why |
|---|---|---|---|
| Comparative | Priority and age down a list | Priority is the first column and the default sort; age a column of its own; both in the same place on every list | Priority is what everyone scans for first |
| Nested | Duplicates under their original | Listed in the original's detail, each with its number and studio | They're reports of one problem |
| Sequential | The timeline | One list, oldest first; a change reads "Kofi changed priority from medium to high" with the time | It's read as a story |

## Phases of work
- **Triage**: deciding the new issues, one after another.
- **Work**: an engineer moving their issues along.
- **Commit**: closing with an outcome; waiting; reopening.
- Lookup (index) and the Monday review (overview) are their own quick tasks.

## Motion
Only feedback: a triaged issue leaves the pile visibly; a change acknowledges itself in place. Nothing animates on load.
