# Design-quality judge: rubric v1.2 (adopted 2026-12-16)

**Status:** ADOPTED by Phil 2026-12-16 (all six changes; pairwise per job primary; gate: κ ≥ 0.4 agreement with human raters, amended the same day). Originally a proposal, 2026-12-14. It applies to future batches only. The pilot stays judged on v1.1, which is frozen and unchanged. Phil decides before freeze, the same way he chose v1.1's wording.

**Why:** the judge-results review (`docs/reviews/2026-12-14-judge-results-review.md`) found the absolute judge at ceiling on the pilot. 72 of 80 builds scored overall 6 and 8 scored 5. No 1–4 or 7 was used, and no item scored 0 or 1. The P item was scored 3 in 62 of 64 cases, even while the judge noted it couldn't see the keyboard flow. A score that every build gets carries no information. v1.2 keeps the four questions and v1.1's brief-based wording. It changes how scores are earned.

## Changes from v1.1
1. **Anchored overall scale.** Each point gets a description, and the middle is defined by the pilot's ceiling. A page that does every job in the brief correctly, in a competent but generic way, is a **4**, not a 6. In the pilot, correctness was universal (all 80 builds passed every hidden test), so "it works" can't earn the top of the scale.

   | Overall | Means |
   |---|---|
   | 1–2 | A job in the brief is missing, broken or misleading on these screens |
   | 3 | Every job is there, but at least one is awkward for how often or how it's done |
   | **4** | **Every job is done correctly and competently, but the page could be any stock app** |
   | 5 | Clearly better than competent on at least one job, with no weak job |
   | 6 | Better than competent on most jobs; you'd show it as a good example |
   | 7 | Hard to improve for these people; specific to this shop's work throughout |

2. **A 3 on any item needs a named weakness that was looked for and not found**, or the item scores 2. That raises the bar for "excellent".
3. **Rule 1 enforced for flow.** P (fit to the tasks) is judged on what the screens show. Credit for anything the stills can't show, such as keyboard flow, tab order or speed, must be `null` for that part, with a `cant_tell` entry, and can't raise P above 2. A static capture can't evidence a 3 for "done mostly with the keyboard".
4. **Spread instruction.** The judge is told that the pages it sees vary, and that a 4 is a normal score for a correct page.
5. **Scrolling panels.** When the capture records a clipped scroll area (`screens.json`: `clipped`, added 2026-12-14), the caption says so ("this panel scrolls; part of it isn't visible"), so the judge doesn't mark missing what's merely hidden.

6. **Credit only for jobs the brief names.** A feature earns credit only for a job the brief describes, and the evidence must name that job ("the 'was 30' hint helps confirm a typo, which the brief requires"). A feature with no job in the brief earns nothing, however good practice it is. Why: on the pilot, the pairwise judge picked the semantics arm in nearly every pair, consistently across left/right order. Its reasons cited the semantics' own prescriptions, not the brief, while Phil's blind picks didn't follow (κ 0.08). Without this rule, the judge scores compliance with the treatment (score-sheet rule 6, circularity).

## Decided (Phil, 2026-12-16)
- **Primary judge: pairwise, per job**, mirroring Phil's task-based critique, so judge-vs-Phil agreement is measured job by job (H3 by job type). The absolute judge (this anchored scale) stays as a cheap secondary.
- **Gate (amended later the same day, after a crit):** the judge is reported only where it agrees with the human raters at **κ ≥ 0.4** on the same pairs. Self-agreement (κ on the 8 test-retest builds) is still reported but gates nothing: the pilot judge reached 0.60 with itself while agreeing with Phil at 0.08.

## Originally open, for Phil
- **Make the pairwise judge primary, and the absolute judge secondary or dropped?** Pairwise answers the same question as Phil's pairs. On the pilot, the absolute judge called 22 of 30 pairs a tie by construction. The cost is that pairwise judging grows with the number of pairs, not the number of builds.
- **Score the judge against itself before freezing:** re-judge the 8 test-retest builds under v1.2 and require a κ that clears an agreed bar.

