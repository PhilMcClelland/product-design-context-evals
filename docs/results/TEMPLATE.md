# Results: H3 (C2 vs C1, invoicing and triage pooled) and H3b (C2 vs C2-flat)

<!-- Skeleton frozen with the analysis code (tag analysis-frozen-h3, then analysis-frozen-h3-v2 when amendment 2026-12-24
made H3b confirmatory again), before any pick was unblinded. Fill the blanks
from the scripts' output; don't add, drop or reword a heading after the tally is seen. Every number comes from a
script run, named beside the table. -->

**Status:** ____ · **Unblinded:** ____ (UTC) · **Analysis code:** tag `analysis-frozen-h3-v2` · **Forced partial run:** yes / no (____ H3 items without an overall pick) · **H3b:** reported / withheld / forced partial (____ H3b items without an overall pick)

Evidence labels (docs/prereg.md, framing): **confirmed** means a registered test passed; **supported** means an exploratory result with a clear interval; **suggested** means untested. Only H3 and H3b can be confirmed this round (amendments 2026-12-23c and 2026-12-24), each at α 0.05 with no correction across them. Every other section is exploratory and is labelled supported at most.

## H3: does the product's domain model and example code beat the system's own guidance?

Registered test: exact binomial, one-sided, α 0.05, on C2 wins among the author's untied overall picks, both specs pooled; the threshold is recomputed for the untied n (planned: 61 of 103). Source: `python3 -I analysis/tally_h3.py ... --unblind`.

| | Untied n | C2 wins | C1 wins | Ties | C2 share | p (one-sided) | Wilson 95% | Needed |
|---|---|---|---|---|---|---|---|---|
| Pooled | | | | | | | | |

**Decision:** ____ (one of: confirmed by the author's ratings · not confirmed, R1 fires (the data rule out a 2/3 preference) · not confirmed, not ruled out).

**Evidence label:** ____

**Conflict of interest.** The only rater this round is the author, who wrote the semantics and approved the canonical compositions that C2 hands the builder. Pairs were blind (opaque ids, random sides), but the author may recognise his own prescriptions in a build. A null from the author is the stronger evidence and a positive from the author alone the weakest, so a passing test is reported as "confirmed by the author's ratings", never as "confirmed". Additional raters, if recruited, rate the same pairs as a separate replication registered before they start (amendment 2026-12-23e).

**What this tests.** C2 gives the builder the product's domain model and example code for the product: rung 4 as a whole, against rung 1 (amendment 2026-12-23c, item 5). It doesn't say whether the domain model or the product examples carry any difference.

Pairs not rated: ____ with no job showable on both sides; ____ in the queue without an overall pick.

### By spec and system (description only; never used to decide or to excuse the pooled result)

| | Untied n | C2 wins | C1 wins | Ties | C2 share | Wilson 95% |
|---|---|---|---|---|---|---|
| Invoicing | | | | | | |
| Triage | | | | | | |
| Primer React | | | | | | |
| Carbon | | | | | | |
| shadcn | | | | | | |
| Atlassian | | | | | | |

## H3b: does the product description's structure add anything beyond the same statements as a flat list?

Registered test (amendment 2026-12-24, item 1, restoring the original registration): exact binomial, one-sided, α 0.05, on C2 wins among the author's untied overall picks on C2-vs-C2-flat pairs (invoicing only); the threshold is recomputed for the untied n (planned: 32 of 51). C2-flat gets the same statements as C2 as a flat list, with the same example code, and no reasons or structure. Source: `python3 -I analysis/tally_h3.py ... --unblind`, which reports H3b only once every C2-vs-C2-flat item in the author's queue has an overall pick.

| | Untied n | C2 wins | C2-flat wins | Ties | C2 share | p (one-sided) | Wilson 95% | Needed |
|---|---|---|---|---|---|---|---|---|
| Pooled | | | | | | | | |

**Decision:** ____ (one of: confirmed by the author's ratings · not confirmed, R3 fires (the data rule out a 64% preference over the flat list) · not confirmed, not ruled out).

**Evidence label:** ____

**Conflict of interest.** As for H3: the only rater is the author, who wrote the product description in both forms.

**Order of rating.** H3b's pairs came after H3's in the author's queue. Whether the H3 tally was seen before the last H3b pick: ____ (if it was, say so here; the picks are kept either way).

Pairs not rated: ____ with no job showable on both sides; ____ in the queue without an overall pick.

### By system and recap part (description only; never used to decide or to excuse the pooled result)

| | Untied n | C2 wins | C2-flat wins | Ties | C2 share | Wilson 95% |
|---|---|---|---|---|---|---|
| Primer React | | | | | | |
| Carbon | | | | | | |
| shadcn | | | | | | |
| Before the recap | | | | | | |
| After the recap | | | | | | |

## Recap split (sensitivity check)

From 2026-12-23T01:42:26Z (critique PR #180) the overall step showed the rater's own job picks and notes. Each overall pick is stamped before or after that time by the answer that counts, and H3 is reported on each part with its own threshold (amendment 2026-12-23, item 5). Neither part is dropped; the decision above stands on the pooled picks.

| Part | Untied n | C2 wins | C1 wins | Ties | C2 share | p (one-sided) | Wilson 95% | Needed |
|---|---|---|---|---|---|---|---|---|
| Before the recap | | | | | | | | |
| After the recap | | | | | | | | |

Reading: ____

## Reliability (the author)

The author is exempt from vetting, so these are disclosed, not used as a filter (amendment 2026-12-23e). Both are judged on the overall pick; chance is 1/2.

| Check | Right / consistent | Counted | Share | p vs chance (one-sided) | Not counted |
|---|---|---|---|---|---|
| Catch pairs (a tie is wrong) | | | | | ____ not reached |
| Swapped repeats (same build both times) | | | | | ____ with a tie, ____ not reached |

Reading: ____

## Exploratory results

Each is labelled supported at most, whatever it shows. None of them changes the H3 decision.

### Strength of preference (amendment 2026-12-23d)

Source: `python3 -I analysis/ordinal_h3.py <out>/h3-picks.json`. Model used: ____ (plain cumulative logit, or with a pair random effect).

| Model | Picks | P(C2 preferred, ties excluded) | 95% interval | Note |
|---|---|---|---|---|
| Cumulative logit | | | | |
| Bradley-Terry with a position term (untied picks) | | | | P(left wins between equal builds): ____ |

**Evidence label:** ____

### Deferred contrasts: the review loop (amendment 2026-12-23c)

Picks made after the H3 and H3b blocks; reported, never triggering a rule this round.

| Contrast | Untied n | First-named arm wins | Ties | Share | p (one-sided) | Wilson 95% |
|---|---|---|---|---|---|---|
| C4 vs C3 | | | | | | |
| C4 vs C2 | | | | | | |

**Evidence label:** ____

### Completion, three ways

Brief-level completion by arm: test-scored, test-scored with the blind by-eye verdicts applied (amendment 2026-12-21c), and the agent navigator (amendment 2026-12-23b). A1 (incomplete share by arm) is the registered harm check, reported with its interval.

| Arm | Spec | Test-scored | With by-eye verdicts | Navigator (2 of 3 reps) | Incomplete share (A1) [95%] |
|---|---|---|---|---|---|
| C1 | Invoicing | | | | |
| C2 | Invoicing | | | | |
| C1 | Triage | | | | |
| C2 | Triage | | | | |

Difference between the test-scored and by-eye columns: ____ **Evidence label:** ____

### Colour contrast (amendment 2026-12-23, item 3a)

| Arm | Builds | Failing nodes per build (median [IQR]) | Builds with any failure | System default / agent / mixed / unknown |
|---|---|---|---|---|
| C1 | | | | |
| C2 | | | | |

**Evidence label:** ____

### Dialogs placed inline (amendment 2026-12-23, item 3b)

| Arm | Builds | Inline dialogs per build | Builds with any | Inline closable side panels (add-on, item 6) |
|---|---|---|---|---|
| C1 | | | | |
| C2 | | | | |

**Evidence label:** ____

### Component correctness (amendment 2026-12-22, item 1)

| Arm | Builds | Prop validity | Enum validity | Import match |
|---|---|---|---|---|
| C1-api | | | | |
| C1 | | | | |
| C2 | | | | |

**Evidence label:** ____

### Navigator measures (amendment 2026-12-23b)

| Arm | Spec | (Build, job) passes | Reps passed | Extra writes per pass |
|---|---|---|---|---|
| C1 | | | | |
| C2 | | | | |

**Evidence label:** ____

### Trace efficiency (amendment 2026-12-23d)

Source: `python3 -I analysis/trace_efficiency.py runs/<batch>`, medians with 95% bootstrap intervals.

| Arm | Builds | Builder turns | Tool calls | Gate resumes | Wall time (s) | Equivalent cost (USD) |
|---|---|---|---|---|---|---|
| C1 | | | | | | |
| C2 | | | | | | |
| C2 minus C1 | | | | | | |

Equivalent cost is what the API would have charged; the builds ran on a subscription. **Evidence label:** ____

### Specificity (triage only; amendment 2026-12-24, item 4)

The second question on the triage set, "Which is more specific to this product?", on the same five-point scale, direction only, ties dropped. Source: the "EXPLORATORY: which is more specific to this product?" section of `python3 -I analysis/tally_h3.py ... --unblind` (oriented to C2).

| | Untied n | C2 wins | C1 wins | Ties | C2 share | Wilson 95% | Agreement with the overall pick |
|---|---|---|---|---|---|---|---|
| Triage | | | | | | | |

**Evidence label:** ____

### Do the cheap measures track the picks? (amendment 2026-12-24, item 2)

Source: `python3 -I analysis/validate_measures.py <out>/h3-picks.json ...`. Pass rule, fixed before the tally: at least 20 pairs separated by the measure, a Wilson 95% lower bound above 0.5 on the share where the measure's better build is the author's pick, and Cohen's κ (both sides coded by arm) at least 0.2. A measure that passes may screen later rungs; one that doesn't, doesn't.

| Measure | Separated | Agree | Share | Wilson 95% | κ | Verdict |
|---|---|---|---|---|---|---|
| Completion (tests) | | | | | | |
| Completion (by eye) | | | | | | |
| Completion (navigator) | | | | | | |
| D-rules | | | | | | |
| Colour contrast | | | | | | |
| Inline dialogs | | | | | | |
| Inline closable side panels (add-on) | | | | | | |
| Builder turns | | | | | | |
| Tool calls | | | | | | |
| Gate resumes | | | | | | |
| Wall time | | | | | | |
| Equivalent cost | | | | | | |

Reading: ____

## Limits

- **One rater, who is the author.** See the conflict-of-interest statement under H3. ____
- **Recap mid-set.** Picks after 2026-12-23T01:42:26Z were made with the rater's own job picks in view. ____
- **Rung 4 as a whole.** H3 can't separate the domain model from the product's example code. ____
- **Public design systems.** All four are in the builder model's training data, so guidance may matter less here than for a private system (amendment 2026-12-22, item 2). ____
- **One builder model** (Claude Haiku) and two small products. ____
- **Pipelines differ by spec.** Invoicing ran on base pipeline v3, triage on v3.1; every arm is identical within a spec (amendment 2026-12-21b). ____
- **Unrated pairs.** Pairs with no job showable on both sides weren't rated; incomplete builds count in A1, never in preference. ____
- **Exploratory measures.** Many were defined during rating, before any count by arm; none is corrected for multiple comparisons. ____
- Other: ____
