# Issue triage: domain rules (DRAFT for Phil; builders never see this file)

The brief states the jobs (B rules). These are the rules a domain expert knows and the brief leaves out; only the product semantics carry them (D rules). Each needs a seeded discriminator and a hidden test.

## B rules (from the brief)
| | Rule | What a test checks |
|---|---|---|
| B1 | Triage the new issues: type, priority, area, owner or "wait" | A new issue gets all four set and saved (tests v1.1: leaving the new pile is Dpile) |
| B2 | Close a duplicate | A reported duplicate can be closed as a duplicate |
| B3 | Engineers work their own issues | An engineer sees what's assigned to them and can move one along and comment |
| B4 | Close with an outcome | An engineer can close an issue as done or as won't do |
| B5 | Look up before filing | Search finds an existing issue by words in its title (tests v1.1: by number is Dnum) |
| B6 | Support can't triage | As Asha (support access): file, comment and reopen work; priority, assignee and close aren't offered |
| B7 | Typecheck and lint pass | Exit codes |

## D rules (held back)
| | Rule | Why a domain expert knows it | Discriminator to seed |
|---|---|---|---|
| D1 | **A duplicate points at its original, and the original shows who else reported it.** Closing as duplicate isn't closing as done | Otherwise reporters lose track and the real issue looks less common than it is | Two reports of one bug from different studios |
| D2 | **Urgent means someone owns it.** An urgent issue with no owner is surfaced first on Monday's view and can't be left unassigned at triage | Unowned urgent work is how outages sit for days | An urgent, unassigned issue among many |
| D3 | **The triage pile is oldest first.** **Waiting is a state, not a priority:** priority says how much it matters when it's done; waiting says it's been decided not to do it yet. A waiting issue leaves the pile with a reason and keeps its priority | New-first triage starves old reports; folding "later" into priority loses either the importance or the decision | Several new issues of different ages; a high-priority issue that's waiting |
| D4 | **Gone quiet = 14 days with no activity on an owned issue that isn't closed or waiting** (waiting is a deliberate decision to park it), shown on Monday's view with how long | "Stale" needs a number or it means nothing | Issues at 13 and 15 days since last activity |
| D5 | **Every change is on the issue's timeline**: who changed state, priority or owner, and when | So a reopened or reprioritised issue explains itself | An issue whose priority changed twice |
| D6 | **A closed issue keeps its outcome visible**: done, won't do (with the reason), or duplicate of #n | Studio owners ask "did you fix it?" | Closed issues of all three kinds |
| D7 | **Reopening takes a reason and goes back to the issue's previous owner**, who decides whether to handle it or send it back to triage; the reason is on the timeline | Otherwise people re-file the same thing; the person who closed it has the context to judge | A closed, owned issue a studio says is back |
| Dpile | **A triaged issue leaves the pile**: once type, priority, part of the app and owner are decided, it is no longer new | The pile is what's left to decide; a decided issue that stays in it is decided twice | The triage target (tests v1.1: moved out of B1, the brief never says it) |
| Dnum | **Search finds an issue by its number** (123 or #123) | Support usually has a number in hand from a studio's earlier email | The lookup issue (tests v1.1: moved out of B5, the brief never says it) |

Decided by Phil (2026-12-16):
- **Waiting is a state:** "it feels more like a state, which separates 'this is important when we do it' from 'we've decided to do it'" (D3).
- **Gone quiet = 14 days, one rule for every issue:** after considering a shorter threshold for team-filed issues, "let's just do 14 days. two kinds is excessive" (D4).
- **Reopen with a reason:** "kinda have to? Else they can just re-file the same contents. They should be able to put a reason" (D7). A reopened issue goes to its previous owner, who decides: handle it or return it to triage (Phil: "maybe stay with who opened it so they can decide if it returns to triage or gets handled"; replaces "back to triage").
- **Role name:** "reporter" read as news; support's role is called *support access*.

Notes (2026-12-16, review of the API):
- The API records a reason when given but requires none (waiting, won't do, reopen), so asking for one is the build's design decision, not the API's; otherwise D3, D6 and D7's reasons would be free.
- "Open" in D4 means not closed and not waiting.
- The brief says about ten a week, matching the seed (66 issues over ~10 weeks).
