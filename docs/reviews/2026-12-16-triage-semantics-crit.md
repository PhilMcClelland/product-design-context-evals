# Issue triage: semantics crit before freeze (2026-12-16)

Adversarial read of `specs/triage/` (brief, `hidden/domain-rules.md`, `semantics/`, `semantics-struct/`, `semantics-flat/`, `hidden/flat-parity.md`, `hidden/acceptance.md`, `data/issues.ts`, `data/items.json`, `hidden/facts.json`) and `systems/*/canonical/triage/IssueStatus.tsx`, against `specs/invoicing/` and `docs/prereg.md`. I didn't review the test code. Line numbers are the files' own.

## Verdict: FIX FIRST

Blocking (all small, and the content and data are frozen together, so they can't be fixed later):
1. **Brief B6 doesn't state what B6(d) tests.** Brief l.11: "She can't change priority, assign people or close issues". acceptance B6(d) also fails an enabled control for **type, label or state**. A C1 builder can learn that only from the API's error string (`issues.ts` l.138). C2 gets it from surfaces l.30 ("only filing, commenting and reopening are offered"). So C2 has an edge on a B rule, and B rules are supposed to be the floor every arm shares. Fix: "She can't triage, change an issue's details or state, or close issues" (goal.txt already says "can't triage or close").
2. **D2(b)'s "something on the page asks for an owner" isn't in any arm.** C2 says only "Triage doesn't leave an urgent issue without an owner" (product-model l.19) and "the pile isn't done while one is" (surfaces l.19). A careful builder can meet that by silently disabling Finish, or by auto-assigning someone, and then fails the "asks" half. Fix: add "choosing urgent without an owner asks for one" to product-model l.19 and surfaces l.19, and to flat 11. Struct regenerates.
3. **The seed contradicts C2's definition of Open.** product-model l.10 says "*Open*: triaged and owned", and flat 4 matches. The seed has 4 open issues with no owner (451, 454, 470, and **474, the D2 discriminator itself**), triaged with no owner step in their history. The model contradicts itself as well: the Monday review (l.50) marks "issues nobody owns". A C2 builder who trusts l.10 may treat these as impossible (hide the unowned marker, or assume open implies an owner). Fix the words: "*Open*: triaged, not started. It should have an owner; one without is shown as unowned." Flat 4 and struct change to match.
4. **The IssueStatus canonical is still unapproved.** canonical.md l.12 says "Approved: pending (design owner)" and acceptance.md l.3 says the same. Invoicing's AmountLeft carries an approval line. Phil approves it, or approves it with the D6 tweak below, before the freeze.

Strongly recommended before freeze (data change; can't be added after):
5. **Half of D4's rule isn't discriminated.** The rule and Phil's decision both exclude waiting issues, and the rule requires an owner. But no waiting issue and no unowned non-closed issue has been quiet ≥14 days. waitingHigh #436 was last touched 5 days ago, and tests.mjs l.71 explicitly allows that. The only non-closed issues quiet ≥10 days are 427 (10), 458 (11), 442 (13), 446 (15) and 430 (22), all owned and none waiting. So D4 measures the threshold and the day count, not "waiting isn't quiet". Seed an owned waiting issue untouched for about 20 days and add it to the negatives. Closed issues are also never checked as negatives, and there are plenty of closed issues ≥14 days old to use. Without this, the rule Phil decided ("waiting is a deliberate decision to park it") counts for nothing in the test.

Before the triage batch (a pre-registration change, not content, but it has to be done before any triage build):
6. **R2 and R4 in prereg l.170–171 name only invoicing's D rules and functions** (D2, Dsplit, Ddraft, D3, D4, Dage; `createDraft`/`sendInvoice`/`recordPayment`). H3 pools 103 pairs across both specs, so R2's D-rule mean and R4's "incomplete" test need triage's list too: D1–D7, and an incomplete-build definition such as no call to `updateIssue`/`setState`, `closeIssue` or `fileIssue`. Register them now, while no data exists.

## 1. Coverage: each D rule against acceptance.md

| D | Where C2 says it | Struct | Flat | Matches the test? |
|---|---|---|---|---|
| D1 | pm l.15; surf l.28, l.66 ("each with its number and studio"); canonical "duplicate of #n" | same | 7, 18, 55 | **Yes.** Both of #456's duplicates have studios (459 Lotus Loft, 477 Kindred Pilates) |
| D2(a) | pm l.19, l.50; surf l.34 | same | 12, 26 | Yes |
| D2(b) | pm l.19; surf l.19 | same | 11 (drops "the pile isn't done while one is") | **Only implied: "asks for an owner" isn't stated (blocking 2)** |
| D3(a) | pm l.36; surf l.16 | same | 20 | Yes |
| D3(b) | pm l.12, l.24 | same | 5, 17 | Yes. The API keeps priority on waiting, so the contrast is small |
| D3(c) | pm l.21; surf l.43 ("can't finish without one") | same | 14, 42 | Yes. The fail-by-lowering-priority case is argued only in C2's reason (l.12, "Folding 'later'…"); struct and flat keep the rule "a state, not a priority", which is enough |
| D4 | pm l.43–45; surf l.34 | same | 23–25 | Stated well. **Tested on only part of it (item 5)** |
| D5 | pm l.20; surf l.68 ("Kofi changed priority from medium to high") | same | 13, 56 | Yes. The test demands the from→to order; C2's example and "from what to what" both give it |
| D6(a) | pm l.13, l.24; surf l.28; canonical l.10 | same | 6, 17, 18, 59 | **Mostly.** The test needs the start of the won't-do *reason* in the row or detail. The canonical (l.10) puts a reason "beside it in the detail" for waiting only, and IssueStatus renders a bare "won't do". A builder who follows the canonical closely relies on pm l.13 "won't do (with the reason)" or on the timeline's outcome event. Should-fix: canonical l.10 "a waiting **or won't-do** issue shows the reason beside it in the detail" |
| D6(b) | pm l.21; surf l.43 | same | 14, 42 | Yes |
| D7 | pm l.21–22; surf l.43; the detail holds the timeline (l.28) | same | 14, 15, 18 | Yes. Note: `reopenIssue` already keeps the owner and sets state to open (`issues.ts` l.247, l.256), so "returns to the previous owner" is free from the API. Only the asked-for reason and its display discriminate. domain-rules' API note covers the reasons but not this; add it |

## 2. Parity

**C2 → struct:** clean. `diff` shows only the 18 `Why:` clauses, the Grammar table's Why column, canonical's "Why it works" and surfaces' "Why it exists". Every one is a reason, and `make_struct.py --check` enforces it. One judgement call: surf l.18's "so a duplicate is caught here" was removed as a reason. That's fine.

**C2 → flat** (statements changed or lost; none flips a D rule except the first):
- **Flat 11 drops "the pile isn't done while one is"** (surf l.19). That's D2(b)-relevant; carry it over along with the blocking-2 sentence.
- Flat 5 drops "a decision not to do it yet" and the example reasons ("after the January release", pm l.12). Examples are content, not reasons, and struct keeps them.
- Flat 2 turns "identify it at a glance / anatomy in order of importance" into "show the number and title first in an issue's row", and drops the importance order of the remaining fields.
- Flat 8 drops "the problem is still open on the original"; flat 16 drops "a studio saying it's back is a reason"; flat 21 drops "(usually as a duplicate)"; flat 22 drops "matching by part of the app and words in the title finds most" (flat 32 is close).
- Flat 19 drops "since yesterday", "a few issues at a time", and "with a studio owner's words or an issue number in hand".
- Flat 26 drops "apart from the work in hand" for waiting issues.
- The surface table's "(team only)" for the pile and "(everyone)" for filing are dropped as "structure" (flat-parity l.28), but no rule restates them.
- Flat 58 keeps "it does not work one out", which struct drops along with "Why it works". Invoicing has the same pattern (its flat 49), so it's consistent across specs, not new.

**Does it matter?** The prereg registers triage as **C1 and C2 only** (prereg l.143); H3b and H3c are invoicing-only. As registered, none of this confounds anything. Fix the flat 11 line, and the rest only if triage's flat or struct arms are ever run.

## 3. Leakage and over-specification
- None of the semantics mentions tests, roles, `aria` or test ids (grep is clean).
- The near-literal matches to the tests are things a product team would write: "#123 or 123" (surf l.23, B5), "Kofi changed priority from medium to high" (surf l.68, D5), "duplicate of #n" (canonical). Acceptable, and invoicing does the same.
- **Brief giveaways:** l.9 "what's urgent, what nobody owns, and what has gone quiet" hands C1 the Monday sections and the D4 section name. That helps D4 be found rather than "handled", but it leaves only the ordering and the threshold as D2(a)/D4's contrast. l.5 "how much does it matter … or should it wait" lists waiting apart from priority, a mild hint for D3. Invoicing's l.9 ("chases the clients who are late") leaks at the same level, so this is comparable. Leave it.
- **The API gives away more than the brief does:** `IssueState` includes `waiting`, `Outcome` has three values, `duplicateOf`, `outcomeReason`, `getHistory` with from/to, and `updatedAt` documented as "a change or a comment". So D1, D3(b), D5 and D6's data shapes are in plain view to C1. That's realistic, and domain-rules notes it, but expect C1 to do well on D1, D5 and D6.

## 4. Fairness to C1
- The generic UI advice (never colour alone, colour/containers/icons need a role, device order, a button acts on what's beside it, a way in and out, modals only confirm, motion only as feedback) is the skill's template and appears in invoicing in the same places (inv. surfaces l.47–73). Equal across specs. It doesn't test product semantics, but it's a known, shared part of the treatment.
- **Domain familiarity, a design-level risk, not fixable in content:** issue triage is GitHub's and Jira's domain, and two of the four triage systems are those companies' design systems. Atlassian's `Lozenge` appearances (new/inprogress/moved/success) are Jira's status categories. Primer React ships `StateLabel` (issue open/closed/closed-as-not-planned) to the best of my knowledge; I couldn't confirm it from the vendored C1 docs in this session. Training data and C1 docs may give C1 builders D1, D5 and D6 conventions free. That would shrink the D-rule contrast and the quality contrast on Primer and Atlassian more than on invoicing. Record it in the write-up as a pooling caveat, and report per-system results (already required).
- The brief is otherwise fair: every B rule is derivable from it except B6(d) (blocking 1). It lists "issues, comments, people, labels…" but not the history; the builder is told to read the file, so that's harmless.

## 5. Comparability with invoicing (words, `wc -w`)

| | Triage | Invoicing | Ratio |
|---|---|---|---|
| Brief | 272 | 255 | 1.07 |
| C2 (pm + surf + canonical) | 972 + 1081 + 237 = **2,290** | 830 + 1057 + 231 = **2,118** | 1.08 |
| C2-struct | 764 + 955 + 175 = 1,894 | 709 + 903 + 164 = 1,776 | 1.07 |
| Reasons removed | 396 | 342 | 1.16 |
| C2-flat | 1,185 (60 items) | 960 | 1.23 |
| D rules | 7 | 6 | |

The two specs match on density, structure (the same sections, layer tags, Component roles, Grammar, Motion) and kind of content (states, relationships, rules with reasons, one canonical). Triage's flat list runs about 23% longer than invoicing's, but flat isn't in triage's registered arms. Pooling H3 is reasonable on content. The caveat in §4 is the bigger comparability risk.

## 6. The canonical
- **A fair analogue:** presentational, it shows the state it's given and never works one out, about 20 lines, one DS primitive (Label/Lozenge/Tag/Badge). It's smaller than AmountLeft, which also has a column-alignment slot and a header. Both encode a D-relevant display rule (AmountLeft: one word with overdue first; IssueStatus: the outcome instead of "closed", which is D6), so C2 gets the same kind of help on both specs.
- **The four implementations** are identical in logic (`statusWord`) and differ only in the primitive and variant map, which is right. Points:
  - The `'../api/issues'` import is correct from `src/canonical/`. The shadcn version imports `@/components/ui/badge`; the alias and badge are pre-added (systems/README).
  - The variant names are valid for each system (Lozenge default/new/inprogress/moved/success; Carbon blue/gray/purple/warm-gray/green; Primer accent/default/attention/secondary/done; shadcn default/secondary/outline).
  - Colour semantics: Atlassian `success` and Carbon `green` paint *won't do* and *duplicate* as success; Primer's `done` (purple) is neutral. The word carries the meaning, so this is cosmetic, but a rater may read a green "won't do" as odd. Consider the neutral variant for wont_do/duplicate (Atlassian `default`/`removed`, Carbon `gray`).
  - Atlassian `Lozenge` upper-cases its text by default. Check that the D6/D1 text matching is case-insensitive. Chromium's `innerText` applies `text-transform`, so "WON'T DO" is what gets read.
  - shadcn maps open and waiting both to `outline`, and in progress and closed both to `secondary`. Acceptable, because the word distinguishes them.
  - The set of systems changes between specs: triage drops primer-tokens-html and adds Atlassian (registered in prereg l.143). There's no AmountLeft for Atlassian and no IssueStatus for primer-tokens-html, which is consistent with the registered arms.

## Smaller notes
- Today (2026-12-18) is a Friday while the overview is the "Monday review". Harmless, since it's a view, not a date-gated screen, but a builder could gate it on the weekday. "Monday review" as a name is fine.
- D4 boundary: no issue sits at exactly 14 days, so "≥14" and ">14" both pass. That's fine; the semantics say "14 days or more".
