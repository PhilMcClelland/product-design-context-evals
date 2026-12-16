# Independent gate review 4: inventory spec (2026-12-12)

**Reviewer:** a fresh agent on a different model from the author's, read-only, no notebook. It reproduced the seeded data byte for byte, re-derived every power figure, and mutation-tested `check_specs.py`. **Verdict: FAIL.** All findings were about test handles; none were about brief or data content.

## Findings and what was done
**BLOCKING**
1. **B4 couldn't reach an inline review**, the confirmation surface the semantics prescribe, and "save again" became ambiguous once the review had its own save button. *Fixed:* the save control is defined as the one present before the first press. New attempt (b) is any matching button that *appeared* after the first press, anywhere on the page.
2. **`/count|edit|recount/i` over-matched** a "Stock count" tab or a "Floor count" column header, and B6 then failed viewers whose lookup tab exists. *Fixed:* candidate roles are only button, link, switch and menuitem, excluding column headers and tabs, tried in DOM order with a reload between. B6 now checks that no candidate *produces* an editable input.

**SHOULD FIX**
3. The B3 save was reached by Tab, which is impossible within the press limit, and the one-location fallback broke the walk order. *Fixed:* save is clicked; the one-location walk is spelled out (floor ×10, switch, refocus, back room ×10).
4. §E pairs drawn from completed builds were survivor-biased. *Fixed:* pairs come from all builds, and a non-rendering build is shown as a "did not render" frame.
5. **`check_specs.py` false negatives** (the reviewer mutation-tested it). *Fixed:* more lab words (hidden, tests, judge, rubric, treatment, playwright, scorer, …); every product name the facts single out is a needle; a data drift check that regenerates into a temp dir and compares bytes; and every flat requirement number must appear in the parity map. The stronger check **immediately found a real leak**: the product model's example product was B4's typo target. Now replaced.
6. Headline correctness double-counted the B-rules. *Fixed:* one number, the B-rule pass rate, plus per-rule results.

**MINOR, all fixed:** README "requirement lines"; flat #1 softened to the source's wording; B3 identifies locations by accessible name or header before DOM order; B5 scope covers a filter toggle; **a flaw in the treatment's content** (the typo rule nagged on restocks from 0) is fixed in both semantics and flat; S6 excludes header text and "reorder point".

All of review 3's claimed fixes were verified as landed.
