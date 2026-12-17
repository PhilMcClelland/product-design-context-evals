# 2026-12-16 (evening): building the issue-triage spec

Phil logged off with "proceed, especially long pole". The long pole is issue triage: invoicing's ratings wait until its content (brief, semantics, data, hidden tests) is frozen (prereg, "Issue-triage batch").

## Done
- **Semantics** (`specs/triage/semantics/`), written to the b074161 template like invoicing: product model (Issue, Triage pile, Gone quiet, Monday review, Person and access), surfaces (queue, index, detail, overview, composer, confirmation), and one canonical, **IssueStatus** (state word; a closed issue shows its outcome, never bare "closed"), implemented for Primer React, Carbon, shadcn and Atlassian. Controls: C2-struct generated from `hidden/reasons.json`; C2-flat (60 requirements) with `hidden/flat-parity.md`. Leak check caught "judge" and "the answer" in the first draft; reworded.
- **Atlassian system** (`systems/atlassian/`): 56 `@atlaskit/*` packages, all Apache-2.0 (checked transitively); React 19 forced by npm overrides; C1 = package types + tokens; guidance read offline from `@atlaskit/ads-mcp` 3.0.0's bundled data, cited by hash, kept outside the repo (decisions row).
- **Acceptance** (v1.0-rc1): B1–B7, D1–D7, ABSENT; 13 readings recorded from the test author.
- **Validation pages**, registered before they existed: 9 should-pass (plain, Primer, shadcn, Carbon, Atlassian), 13 should-fail (one defect each, derived from one correct base); both writers never saw the tests.
- **Round 1 (rc1): 1/22.** Every should-fail page failed its rule; the misses were shared test bugs (close entries, reason fields taking the comment box, alias calls missed by ABSENT). **rc2**: 12 fixes, each named with its page; ABSENT counts any reference for triage only (`ABSENT_MATCH`), so invoicing's frozen scoring is untouched. y6's expectation corrected after rc1 (D7 also fails: the reopen reason lives on the timeline it doesn't show).
- **Semantics crit** (`docs/reviews/2026-12-16-triage-semantics-crit.md`, FIX FIRST), fixed: the brief now names all of support's limits (C1 was being judged on limits only C2 was told); "choosing urgent without an owner asks for one" stated (D2(b) checked something no arm said); Open may be unowned (the seed had unowned open issues); the won't-do reason sits beside the status; closed isn't coloured as success. R2 and R4 registered for triage (pooled with invoicing).
- **Tests gate crit** (`docs/reviews/2026-12-16-triage-tests-gate-crit-rc2.md`, FREEZE WITH FIXES): 7 blocking (D2 judged within groups; D2 and D4 data can't discriminate; D4 rejects only named issues; optional reasons pass; B6 scans too little; D4 fails correct builds counting from `today()`). 7 new pages registered first (y14–y19, w10). rc3 in progress, with the seed changes.
- **Rater tooling:** `analysis/vet_raters.py` with worked examples in CI; prereg amended (early catch pairs; early leavers vetted on what they reached; how catch pairs and repeats are scored). The rating site's overall pick (the H3 measure) drafted in `design/rating-site/f.html#overall`.

## Validation, rounds 3–5 (2026-12-17, overnight)
- **rc3** (gate crit fixes + seed: #478 urgent owned, #448 waiting 20 days quiet, #451 unowned quiet, a comment on #474): 27/29; every should-fail page failed exactly its rule. Misses: w7's separate "Won't do…" entry; w1's duplicate screen.
- **rc4**: 29/29. A final gate crit (`docs/reviews/2026-12-17-triage-tests-gate-crit-rc4.md`) still found two blocking holes: a review grouped by state put the urgent unowned issue first by accident (fixed in the data: the owned urgent issues are now open too, with state a checked tie-break), and the empty-reason probe could press a neighbouring "Mark as done" on a correct page. Two pages registered first (y20, w11).
- **rc5: 31/31** (`docs/reviews/test-validation/tri-v1.0-rc5/`). **Ready to freeze once Phil approves the IssueStatus canonical**; then tag `triage-tests-v1.0`.

## Readings I decided (Phil can overrule before freeze)
- B1 may finish through a state control, but only the issue's own, in the triage view.
- A triage view must hold the new issues and no others ("no pile" builds don't pass through the starting view).
- D2(b): a build that auto-assigns or silently blocks an urgent unowned issue fails (the semantics now say it asks).
- D2(b) checks the triage path only: a detail-view "Move to open" that lets a new urgent unowned issue skip triage (w15's base) isn't counted against a page (2026-12-17). The semantics say triage doesn't leave it unowned; chasing every route would be stricter than they are.
- D1(a) (reading 17): an original whose detail names the duplicate *before* it was closed (a "might be the same" list) fails D1. Kept strict: the semantics put possible originals in the triage pile, not in an original's detail; no validation page does it.

## For Phil
1. **Approve the IssueStatus canonical** (`specs/triage/semantics/canonical.md`, `systems/*/canonical/triage/IssueStatus.tsx`) in your own words; the freeze needs it.
2. **The overall pick** in the rating site (screens at `design/rating-site/shots/`, `show-*-4-overall.png`). Open question: showing the rater's per-job picks beside the overall question reminds them of what they saw, but may pull the overall pick toward a tally of job picks. Alternative: list the jobs without the picks.
3. **Pooling caveat** (semantics crit): issue triage is GitHub's and Jira's home domain, and two of the four systems are theirs, so C1 may get D1, D5 and D6 for free there. Report per system as well as pooled (H8 already asks this).
4. **Atlassian:** three Apache-2.0 packages ship `constellation/*.mdx` (atlassian.design page source) inside node_modules; left in place, never pointed at.

## 2026-12-17: canonical made system-native, approved
Phil asked whether the systems format these columns; checking found Primer ships GitHub's `StateLabel` and Carbon a status `IconIndicator` (Carbon reserves tags for categories), so two of the four IssueStatus versions were using a generic part where the system has a domain one. Rewritten; Phil: "native's the way. approved". Priority now leads every row and is the default sort (Phil), except the triage pile (oldest first) and gone quiet (longest first).
**Skill candidate (after H3; the skill is pinned):** when writing a canonical per design system, look first for the system's own component for that domain concept (issue state, status) before composing a generic one. Evidence: this one case, found by review, not by data.
