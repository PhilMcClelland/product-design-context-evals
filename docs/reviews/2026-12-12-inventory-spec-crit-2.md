# Independent gate review 2: inventory spec (2026-12-12)

**Reviewer:** a fresh agent on a different model from the author's, read-only. It didn't read the notebook. It read the first critique only after forming its own view, and checked whether those fixes had landed. **Verdict: FAIL.**

## Findings and what was done
**BLOCKING**
1. **B3's "called once" was a semantics rule scored as headline correctness.** The brief never asked for one save. *Fixed:* the brief now says "when they've done both they save the whole count in one go".
2. **The design judge saw the diff, which reveals the arm** (canonical import, doc-paraphrasing comments, reviewer traces). *Fixed:* the judge sees screenshots only. Six fixed screenshot states per spec, the same for every arm.
3. **C2-flat wasn't parity.** "No container in a container" was *added*; the device-order rule, the anatomy order, "nothing else" in the review, "content" as a role, and the count states were *missing*. *Fixed:* rewritten as 44 statements, with a source → requirement map in `hidden/flat-parity.md` that lists what was dropped on purpose.

**SHOULD FIX**
4. The semantics contradicted themselves on where state goes. *Fixed:* the state word goes after the total (canonical wins); surfaces' grammar row updated.
5. "Approved: pending Phil" was in a builder-facing file. *Fixed:* removed. Approval is tracked outside the workspace.
6. B6 "enabled" missed `readOnly`. *Fixed:* uses `toBeEditable`, and the search field is excluded.
7. The B3 Tab protocol assumed two tab stops per row. *Fixed:* Tab until focus arrives (at most 6), select all, rows with counts ≥ 2.
8. S7 could pass on a prefilled input. *Fixed:* needs a text node outside any input, in rows where the value is unique.
9. The C4 uptake baseline was C1. *Fixed:* C4 − C3.
10. H3 had no decision rule. *Fixed:* pre-registered in score-sheet §E: 50 + 50 confirmatory pairs, one-sided exact binomial, 32/50 (p ≈ 0.0325; 31/50 ≈ 0.0595, checked). The pilot is exploratory. Rater recognition added to Known weaknesses.
11. There was no target file, and intent rules were undefined. *Fixed:* the brief names `src/App.tsx`; B-rules *are* the intent rules.
12. The B5 region was undefined. *Fixed:* scope rules (dialog, tabpanel or region, then section or landmark, then heading range).

**MINOR:** S6 regex → `\b(low|out)\b` *(fixed)*. H3's canonical claim belongs to a side experiment *(added to Known weaknesses)*. C2-flat's shorter length is part of the treatment *(stated)*. "In the system they're viewers" is kept on purpose: it maps the brief to the API's role name. The three StockLevel implementations need an equivalence review before freeze *(open; the code isn't written)*.
