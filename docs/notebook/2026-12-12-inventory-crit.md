# 2026-12-12: Independent critique of the inventory spec

Phil asked for a fresh-model critique before going further. The full condensed critique is in `docs/reviews/2026-12-12-inventory-spec-crit.md`. **Of its 14 findings, 12 are fixed.** The two open ones are Phil's calls (item 6: semantics as a wireframe; item 10: brief voice).

**What I take from it.** Three of the five blocking issues were cases where the *test* carried the treatment into headline correctness: B5 encoded a semantics-only rule, the Enter key behaved differently by arm, and the canonical comment talked about an "answer". I'd guarded the *workspace* against leaks and missed leaks running the other way, from the semantics into the scorer. **Lesson for the remaining two specs: check every B-rule against the brief alone, line by line, before writing its test.**

Item 6 is the thesis-level risk. If C2 wins only because it is a more detailed specification, the result is "a good spec beats no spec": true, but not what we claim.

## Phil's calls on the two open items
- **Item 6 → add a flat-requirements arm, C2-flat**, with new hypothesis **H3b**: C2 beats C2-flat on design quality, with content held constant. The semantics stay as design-memory actually writes them. That is the treatment under test, so trimming them would test a skill Phil doesn't use. `semantics-flat/requirements.md` is 35 numbered statements. I checked them one by one against the three semantics docs: every rule and prescription is there, every reason and all product-model/surface structure are gone, and the canonical code is kept. That parity check found five statements I'd missed on the first pass, and one ("do not show unit cost") that was stronger than its source ("staff don't need it"). **Parity must be re-checked whenever `semantics/` changes.** The pilot is now 90 builds.
- **Item 10 → reworded.** "Dana works out what to reorder"; "The part-timers can look things up, but they can't change any counts. In the system they're viewers." The B5 handle ("reorder") is still in the brief.

## Gate review 2: FAIL, all findings fixed
Full record: `docs/reviews/2026-12-12-inventory-spec-crit-2.md`. The pattern again: **the treatment reached the scoring.** B3's single save existed only in the semantics, and the judge's diff showed the arm. My "parity check" of C2-flat had been done from memory, not mechanically, and it missed seven statements and added one. Now there's a written source → requirement map (`hidden/flat-parity.md`). Lesson: **parity claims need a table, not a re-read.** Phil asked to keep iterating until a review passes; a third review is next.

## Gate review 3: FAIL, narrower; all fixed except one decision for Phil
Record: `docs/reviews/2026-12-12-inventory-spec-crit-3.md`. **Same pattern for the third time: the treatment reached the scoring**, this time through an *interaction* the semantics prescribe (a counting mode) that the tests didn't anticipate. Each review finds the next layer. Review 3 also caught **a false "fixed" claim of mine** (backspace characters from a regex edit), which is why `scripts/check_specs.py` now exists. Phil's rule, applied: a mechanical mistake gets a check, not a note.

Open: raising H3 to 100 pairs (Phil). Next: a fourth gate review.

## Gate review 4: FAIL, test handles only; all fixed
Record: `docs/reviews/2026-12-12-inventory-spec-crit-4.md`. The useful signal is in *where* the findings now are. Reviews 1–2 found content and validity problems. Reviews 3–4 find only **test-protocol handle cases**: the many ways a legitimate build can expose a control. Prose review is a poor tool for those, because each pass imagines a few more variants. **The better gate for the test protocol is empirical:** hand-make a set of variant builds (always-on vs mode-gated inputs, modal vs inline review, one-location-at-a-time, filter-toggle reorder view, paged table, plus deliberately wrong ones: inline-warning-only, per-row save) and run the hidden tests against them. Each must pass or fail as intended. That is a test of the tests, and it belongs with the harness. Proposed to Phil: freeze the content (brief, data, semantics, flat) now, and keep the test protocol unfrozen until it passes against those variant builds.

## Phil's calls after review 4
- **Freeze the content, test the tests.** The brief, data, semantics and flat list are **frozen at v1.0** (git tag `inventory-content-v1.0`). The test protocol stays open until the variant-build validation passes.
- **H3 gets 100 pairs** (threshold 59/100, P ≈ 0.044, checked). Its minimum reliably detectable effect is about 65/35. H3b keeps 50. About 180 pairs in total, including the pilot.
- **"Stock level" canonical approved by name** ("Approve Stock level"). Next: StockLevel.tsx for the three pilot systems, with an equivalence check.

## Canonical StockLevel: three implementations, rendered
`harness/render_canonical.mjs` builds each pilot scaffold from its lockfile (`npm ci`), adds the mock API and the canonical, runs typecheck, lint and build, and screenshots a table of real rows. Output: `docs/reviews/canonical-check/`.

- **First render found a flaw in the approved design as implemented:** the wider "discontinued" pill pushed its number left, so the totals didn't sit in one column. The canonical exists to make that column scannable. *Fixed:* the state word gets a fixed-width slot (7.5rem) after a right-aligned number, so every number lines up. The side effect is that the slot sits under a right-aligned header, so header alignment becomes the builder's call. Shown to Phil, since the canonical is his approved pattern.
- **Equivalence across systems:** the same structure and behaviour (a word only for exceptions, tabular numbers). Primer React and Primer tokens + HTML are visually near-identical, as the matched pair needs. shadcn's "low" is neutral grey (its `secondary` badge), because shadcn has no warning variant by default. That's the system's own status style, accepted.
- Also found while building: helpers exported beside the component would fail `oxlint --deny-warnings` (only-export-components) and so fail B7 for every semantics arm. Made private.
- The scaffolds needed two upstream workarounds (see `systems/README.md`): `@github/mini-throttle@2.2.0` was published without `dist/`, and TypeScript 7 removed `baseUrl`.

## Testing the tests: validation round 1 (protocol v0.5)
Eight variants written by a separate agent that never saw the tests (`harness/variants/inventory/`): four valid designs (inputs always on with an inline review, a count mode with a modal, one location at a time with "save again", a paged table with a filter and a modal) and four single-defect builds. Expectations were committed before the run (`harness/validate_tests.py`).

**B-rules: 7 of 8 variants matched.** Every defect build failed exactly its designed rule, for the right reason (checked from the evidence): x5 "saved 300 on the first press", x6 lost the other rows' values, x7 viewers got inputs, x8 dropped Salt pig (and S1 caught the discontinued products). The valid designs all passed, including the one-location fallback (v3, two programmatic steps) and the paged table (v4).

**Flaws in the tests that validation found** (prose reviews hadn't):
1. **B2 judged visibility page-wide.** v2 shows the reorder list beside the table, so Salt pig stayed visible and B2 failed a valid design (cascading into B6). Narrowing is now "visible copies of a non-match drop".
2. **`textContent` runs table cells together**, so `\blow\b` never matched "4low", and the S3/S4 numbers merged. That made S3, S4 and S6 fail every variant. Now `innerText`, cell by cell.
3. **S6 treated rows on other pages as missing.** Now only displayed rows are judged.
4. **The reach-counting step would press "Save count"**, because it matches `/count/`. It now excludes save, submit, cancel, confirm and discard.

Protocol is now v0.6; `acceptance.md` is updated to match the code. Round 2 next.

## Validation round 2 (v0.6) and the fix to the fix
The `innerText` fix worked: S3 and S6 now pass on the variants that implement them. **But my B2 fix introduced a new false fail** on v4, the paged table: Salt pig isn't on page 1, so "visible copies of a non-match drop" can't drop below zero. B2's definition is now "the set of visible product names shrinks while the match stays in it", which holds for side-by-side lists and for paged tables. S4 failed every variant because they write "(21-day lead time)" and the pattern accepted only "21 days" or "21d". The point of re-running every variant after every fix is that a fix can break a case that passed before. → v0.7, round 3.

## Validation round 3 (v0.7): all 8 variants match
Every B-rule outcome matches the expectations committed before round 1: 4 valid designs pass B1–B7, and each defect build fails exactly its designed rule. S-rules: v4's S6 is an honest "handle" (2 low rows on page 1 of a paged table); x6's S5 fails as a side effect of its per-row save. Three rounds found 6 test flaws, none of which the 4 prose reviews had caught. **Next: an adversarial review of the harness and tests together**, a major turn, before freezing the protocol. Validation proves the tests against 8 designs; a reviewer may find what no variant hits.

## Harness review: FAIL, fixed; validation round 4 running
Full record: `docs/reviews/2026-12-12-harness-review.md`. The biggest change: **agents now run in containers.** I had treated isolation as a question of which *files* go into the workspace. The reviewer saw two channels I'd missed: the **path** itself (the cwd named the arm, and the agent sees its cwd) and **reach** (unscoped tools could read anything on the machine). Permission rules can't express "only this directory" well. A container that mounts only `/work` can. Docker became available today, which made this the cheap fix, not a big one. Also: the screenshots the design judge depends on most were never being taken.

## Validation round 4 (v0.8): 10/11, all six screenshot states reached everywhere
The harness-review fixes held: native confirm (v5 passed B4 via attempt (e)), cards with sr-only labels, combobox, debounce and `<mark>` (v6 passed everything), and sections directly in `<main>` (v7). One miss, a scope bug: v5's reorder view replaces the page, and each supplier group is its own `region`, so "the last visible region" picked one supplier (3 of 10 products). S3 on v7 also searched the whole document and read the colander's *stock* row. → v0.9: the scope is the container holding the most reorder-list products (else the clean page), and S3 reads only the reorder scope's text segment.

## Validation round 5 (v0.9): 11/11
All 11 variants match their pre-registered B-rule expectations, and every valid design reaches all six judged screenshot states. S-rules are sensible throughout (v4's S6 is an honest handle; x6's S5 and x8's S1 fail from their defects). Five rounds found 9 test flaws, and each fix was re-checked against every variant, because fixes have broken earlier passes twice. Next: a follow-up gate review of the harness-review fixes, then freeze the protocol at v1.0.

## Validation round 6 (v0.10): 13/13, including real Primer React and shadcn builds
After the follow-up gate review found the search-box bias (Primer's `FormControl` + `TextInput`), two variants were built with each system's real components on its own scaffold. Both pass everything, and so do all the other variants, with all six screenshot states reached on every valid design. **Lesson for the essay and the skill:** validation variants written on a neutral scaffold carry that scaffold's markup habits. The test bias that mattered most lived in what *system* components emit, so the variants have to include them.

## Protocol frozen at v1.0
Validation round 7 on the release candidate: **13/13**. The test protocol is frozen at v1.0 (tag `inventory-tests-v1.0`). From here, any change is v1.1+ with a notebook entry, and every score records its protocol version.

**Tally for the essay.** Prose reviews of the spec: 4 rounds, 0 test bugs found (they found content and fairness problems instead). Validation against hand-made builds: 7 rounds, about 12 test bugs. Adversarial reviews of the harness: 3 rounds, about 20 findings, including 3 isolation leaks (the cwd naming the arm, unscoped reads, a printable token). Twice, my fix to one bug broke a variant that had passed before. Every mechanical mistake now has a check: `check_specs.py`, the leak gate in `prepare.py`, `test_helpers.mjs`, the transcript audit, the integrity re-hash and the token scan.
