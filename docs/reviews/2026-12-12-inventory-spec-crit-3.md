# Independent gate review 3: inventory spec (2026-12-12)

**Reviewer:** a fresh agent on a different model from the author's, read-only. It didn't read the notebook, and checked the earlier reviews' fixes only after forming its own view. **Verdict: FAIL**, on narrower grounds than reviews 1 and 2. It verified 25 of the 26 earlier claimed fixes as landed.

## Findings and what was done
**BLOCKING**
1. **The tests assumed count inputs are always on the page, while the semantics prescribe a counting *mode*.** Builds that follow their docs (or a C0 build that gates editing) would get handle failures on the headline. *Fixed:* a pre-registered "reach counting" step (activate `/count|edit|recount/i`, all brief words), recorded per run. B6 also checks that the viewer can't enter counting.
2. **B3's Tab walk had no start point and assumed both locations sit in one row.** *Fixed:* focus the first displayed floor input, then Tab through the first 10 displayed rows. Values are +1, or unchanged when below 2. There's a fallback for one-location-at-a-time builds (`/back ?room|floor/i`). Only changed values must reach the save.

**SHOULD FIX**
3. **H3 power wasn't stated.** *Fixed:* stated in §E. At 50 pairs the reliably detectable effect is about 70/30 (power 0.34 at 60/40, 0.62 at 65/35, 0.86 at 70/30; checked by calculation). The independence rule is added. **Raising H3 to 100 pairs is pending Phil** (power 0.91 at 65/35).
4. **S2 failed native validation.** *Fixed:* `validity.valid === false` is accepted.
5. **B5's "reorder" control would match a "Reorder point" header.** *Fixed:* `/reorder point/i` is excluded.
6. **Column order contradicted itself, and flat #1 strengthened "order of importance" into "in this order".** *Fixed:* the list row is "total with its state word, reorder point"; flat #1 no longer has "in this order".
7. **Lower spread in semantics arms is partly shared code.** *Fixed:* added to Known weaknesses. The three StockLevel implementations still need an equivalence review (open).

**MINOR:** C2-flat length now stated as "under half" (*fixed*). Two parity omissions recorded as deliberate (*fixed*). Flat #2's strengthening removed (*fixed*). S6 widened to `low|out|below|reorder` (*fixed*). Scaffolds need `resolveJsonModule` (*noted for scaffolds*).

## A false claim it caught
Review 2's record said the S6 regex fix had landed. It hadn't. My regex substitution turned `\b` into literal backspace characters. **Mechanical check added:** `scripts/check_specs.py` fails on control characters anywhere in specs or docs, on hidden test values appearing in builder-facing files, and on lab vocabulary ("arm", "the answer", "hidden test", …) in builder-facing files. Mutation-tested: a planted backspace, a planted "2 → 8" and a planted "arm" all fail it.
