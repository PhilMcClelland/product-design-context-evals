# Product model: Larkspur issues

The objects people work with, and what the interface has to make understandable about them. This file is about meaning, not looks. Visual tokens come from the design system in use.

## Issue
- **What it is**: one problem or request about Larkspur, reported once and worked until it has an outcome.
- **Anatomy, in order of importance**: number and title (**identify it at a glance**), state, priority, owner, the part of the app (label), type, who reported it (the studio, or the team), when it was filed, when anything last happened.
- **States**:
  - *New*: filed, not yet triaged. It has no type, priority, part of the app or owner yet.
  - *Open*: triaged, not started. It should have an owner; an open issue without one is shown as unowned.
  - *In progress*: its owner is working on it.
  - *Waiting*: **a decision not to do it yet, with a reason** ("after the January release", "needs the payments rewrite"). **Waiting is a state, not a priority, and a waiting issue keeps its priority.** Why: priority says how much it matters when it's done; waiting says it's been decided not to do it now. Folding "later" into a low priority loses one or the other.
  - *Closed*: it has an outcome. **The outcome is part of what a closed issue is: done, won't do (with the reason), or duplicate of #n.** Why: studio owners ask "did you fix it?", and "closed" alone doesn't answer.
- **Relationships**:
  - A duplicate **points at its original**, and **the original shows every report that was closed as its duplicate**, with the studios that sent them. Why: the reporters of the duplicate still need an answer, and an original reported by three studios matters more than it looks. **Closing as a duplicate isn't closing as done**: the problem is still open on the original.
  - An issue's comments and changes form one **timeline**, oldest first.
  - An issue belongs to one part of the app (label) and, once triaged, one owner.
- **Rules**:
  - **Urgent means someone owns it.** Triage doesn't leave an urgent issue without an owner (choosing urgent without an owner asks for one), and an urgent issue with no owner is the first thing on the Monday review. Why: unowned urgent work is how an outage sits for days while everyone assumes someone else has it.
  - **Every change is on the timeline: who changed the state, priority, owner, part of the app or type, from what to what, and when**, with the reason when one was given. Why: a reprioritised or reopened issue has to explain itself to the next person who opens it.
  - **Waiting, won't do and reopening each take a reason**, asked for at the moment it's done. Why: they're decisions someone will question later, and the reason is what they'll want to know.
  - **Reopening goes back to the issue's previous owner**, with the reason on the timeline; they decide whether to handle it or send it back to triage. Why: the person who closed it has the context to decide; a fresh triage would start from nothing. Support access can reopen; a studio saying it's back is a reason.
- **Representations**:
  - *Row*: priority first, then number, title, state (with the outcome when closed), owner, part of the app, age. **Lists of triaged work sort by priority by default** (urgent first); the triage pile (oldest first: new issues have no priority yet) and gone quiet (longest quiet first) keep their own order.
  - *Detail*: the body, the outcome or waiting reason, the original or its duplicates, then the timeline. Opens from the row; it isn't a separate site.
- **Context signals**:
  - The engineer on triage goes through what came in since yesterday, each morning, aiming for twenty minutes.
  - Engineers work from what's assigned to them, a few issues at a time.
  - Wren (lead) reviews everything open on Mondays.
  - Asha (support access) searches before filing, usually with a studio owner's words or an issue number in hand.
- **Canonical examples**: "Issue status" in `canonical.md`.

## Triage pile
- **What it is**: the issues in the *new* state: what the engineer on triage works through.
- **Rules**:
  - **Oldest first.** Why: newest-first triage answers the latest report and starves the old ones; the oldest has waited longest for any answer.
  - **Triage decides four things: type, priority, part of the app, and owner, or that it waits.** An issue leaves the pile when those are decided, or when it's closed (usually as a duplicate).
  - **Look for the original before triaging.** A good number are the same problem reported twice; matching by part of the app and words in the title finds most.

## Gone quiet
- **What it is**: an owned issue that nobody has touched for a while.
- **Rules**:
  - **Gone quiet means 14 days or more with no activity** (no change and no comment) **on an issue that has an owner and isn't closed or waiting.** One rule for every issue. Why: "stale" needs a number or it means nothing; a waiting issue was parked on purpose, so its silence isn't news.
  - Show **how long** it's been quiet, in days.
- **Representations**: a section of the Monday review, longest quiet first.

## Monday review
- **What it is**: Wren's weekly look over everything open.
- **Rules**:
  - **First: urgent issues with no owner. Then everything open by priority, with issues nobody owns marked as unowned, then gone quiet.** Why: Wren's job on Monday is to find what's slipping, not to read the whole list.
  - Waiting issues are listed with their reasons, apart from the work in hand.
- **Representations**: the review: sections in that order, each made of issue rows.

## Person and access
- **Lead and engineers** triage, assign, change priority, move state and close.
- **Support access** (Asha) files, comments and reopens. **Controls she can't use aren't offered to her**, rather than offered and refused. Why: a refused click after typing a reason wastes her time and reads as a fault.
- Support access can't own issues.
