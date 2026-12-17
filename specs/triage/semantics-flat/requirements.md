# Requirements

1. An issue has a number, a title, a state, a priority, an owner, a part of the app (label), a type, who reported it (a studio or the team), when it was filed and when anything last happened.
2. Show the number and title first in an issue's row.
3. A new issue has been filed but not triaged. It has no type, priority, part of the app or owner yet.
4. An open issue has been triaged but hasn't been started. It should have an owner; an open issue without one is shown as unowned. An in-progress issue is being worked on by its owner.
5. Waiting is a state, not a priority. A waiting issue has a reason and keeps its priority.
6. A closed issue has an outcome: done, won't do (with the reason), or duplicate of #n. Show the outcome wherever a closed issue's state is shown.
7. A duplicate points at its original. The original shows every issue closed as its duplicate, with the studios that sent them.
8. Closing as a duplicate is not closing as done.
9. An issue's comments and changes form one timeline, oldest first.
10. An issue belongs to one part of the app and, once triaged, one owner.
11. Triage never leaves an urgent issue without an owner: choosing urgent without an owner asks for one, and the pile isn't done while one is.
12. An urgent issue with no owner is the first thing on the Monday review.
13. Record every change on the timeline: who changed the state, priority, owner, part of the app or type, from what to what, and when, with the reason when one was given.
14. Waiting, won't do and reopening each take a reason, asked for at the moment it's done.
15. A reopened issue goes back to its previous owner, with the reason on the timeline. The owner decides whether to handle it or send it back to triage.
16. Support access can reopen an issue.
17. Issue row: priority first, then number, title, state (with the outcome when closed), owner, part of the app, age. Lists of triaged work sort by priority by default (urgent first); the triage pile (oldest first) and gone quiet (longest quiet first) keep their own order.
18. An issue's detail shows the body, the outcome or waiting reason, the original or its duplicates, then the timeline. Open it from the row; it is not a separate site.
19. The engineer on triage goes through new issues each morning, aiming for twenty minutes. Engineers work from what's assigned to them. Wren (lead) reviews everything open on Mondays. Asha (support access) searches before filing.
20. The triage pile is the issues in the new state, oldest first, with each issue's age.
21. Triage sets type, priority, part of the app and owner, or decides the issue waits. An issue leaves the pile when those are decided or when it's closed.
22. Look for the original before triaging an issue.
23. An issue has gone quiet when it has had no change and no comment for 14 days or more, has an owner, and isn't closed or waiting.
24. Show how many days an issue has been quiet.
25. Gone-quiet issues are a section of the Monday review, longest quiet first.
26. The Monday review shows, in order: urgent issues with no owner; everything open by priority, with unowned issues marked as unowned; gone quiet; waiting issues with their reasons.
27. Lead and engineers triage, assign, change priority, move state and close.
28. Support access files, comments and reopens. Don't offer support access controls they can't use.
29. Support access can't own issues.
30. In the triage pile, set type, priority, part of the app and owner on the issue itself, in the row or a panel beside the pile, without leaving the pile.
31. In the triage pile, the main action is deciding an issue and going to the next. "Wait" and "close as duplicate" are as close to hand as assigning.
32. In the triage pile, show possible originals: open or closed issues about the same part of the app with similar titles.
33. Search finds issues by words in the title or by number (#123 or 123). Results narrow as you type. Closed issues are found too, with their outcome.
34. For an engineer, "assigned to me" is one step away and shows only their issues that aren't closed.
35. The issue list fits seventy issues without paging.
36. In the detail, change state, priority, owner, part of the app and type where each is shown. Put a comment box at the end of the timeline.
37. For support access, the detail offers only filing, commenting and reopening.
38. The Monday review has no editing and no charts; Wren opens an issue to act on it.
39. Filing asks for a title, a body, and the studio when it came through support.
40. While a title is typed, show issues with similar titles, open and closed.
41. Filing doesn't ask for type, priority, part of the app or owner.
42. Ask for the reason for waiting, won't do and reopening in place, in the same step as the action. The action can't finish without one.
43. Closing as a duplicate asks for the original's number and shows its title before closing.
44. An issue has one presentation: the row. The pile, the index, "assigned to me" and the Monday review are lists of the same row.
45. The same kind of edit opens the same way everywhere.
46. State, outcome and priority are never shown by colour alone; each carries a word.
47. Colour, containers and icons are used only when they carry a role (recognition marker, status, control, structural container, content).
48. A view or mode switch sits with the views it switches (tabs or a segmented control above them), not in a toolbar beside an input.
49. A button acts on what's beside it.
50. Never place a control where it can be read as acting on an input it doesn't act on.
51. The detail opens from any row and closes back to the list where you were.
52. A side panel or an inline panel shows or edits one issue, beside the list. A modal only confirms (closing, waiting, reopening, with the reason).
53. Use space first, then a line, then a container only when the group is acted on as one thing.
54. Priority is the first column and the default sort; age is a column of its own; both are in the same place on every list.
55. List duplicates in their original's detail, each with its number and studio.
56. Show the timeline as one list, oldest first; a change reads like "Kofi changed priority from medium to high", with the time.
57. When an issue is triaged it leaves the pile visibly; a change acknowledges itself in place. Nothing animates on load.
58. Use the component in `src/canonical/IssueStatus.tsx` wherever an issue's state appears: rows in the pile, the index, "assigned to me" and the Monday review, and the detail's header. Pass it the state and outcome; it does not work one out.
59. A closed issue's status shows its outcome ("done", "won't do", "duplicate of #n"), not just "closed". In the detail, a waiting or won't-do issue shows its reason beside the status. Priority is a separate column, never merged into the status.
60. Do not use `IssueStatus` inside the timeline; there a state change is a sentence.
