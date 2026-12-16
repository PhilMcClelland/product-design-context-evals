# Post-gate review: test protocol v1.3 (rc2 → tag), 2026-12-14

**Reviewer:** a fresh agent, read-only (no builds, tests or servers run). Reviewed `git diff bef587a inventory-tests-v1.3 -- specs/inventory/hidden` (rc2 → rc5 content), the reasoning in `docs/notebook/2026-12-14-v13-gate-crit.md`, the gate review, `specs/inventory/hidden/facts.json` and `data/items.json`, the v16/v17/x12/x13/x16 variants, the rc5 validation records, and all 80 pilot `tests-v1.2.json` records plus the `diff.patch` of every pilot build that fails S1 under v1.2 or whose source contains an EXCLUDED word.

## Verdict: PASS WITH FIXES

The B2 change (rc4) is sound: a third probe on a healthy, non-reorder product is the right discriminator, it is exercised by x12/x13, and I can't construct a correct search that passes the first two probes and fails the third. The S1 change (rc5) is right in intent but its regex is too narrow for real builds: one pilot build (treatment arm C3) sets the discontinued products apart and says why, and still fails under v1.3. That is the bias rc5 set out to remove, so finding 1 must land before S1 results from the re-score are counted. Findings 2–4 are structural weaknesses in the new S1 span/lead-in logic with no pilot impact that I can find; they should land with the variants that would have caught them. Nothing here changes a B-rule outcome in the pilot.

**Pilot context.** Under v1.2: B2 is 79 pass / 1 fail (`shadcn__C1__r02`, "did not narrow" on both probes). S1 is 69 pass / 11 fail, all 11 with "discontinued listed: Cushion cover, mustard; Vase, bud". S1 under v1.3 can only move fail → pass (a product absent from the scope is still "excluded"); B2 under v1.3 can only move pass → fail relative to v1.2 (one more probe, and rc2's "other gone" check is gone). Expected S1 flips: **one** (`none__C0__haiku__r02`, legitimately), and **one missed** (`primer-tokens-html__C3__haiku__r03`, finding 1). Expected B2 flips: none.

---

## Findings

### 1. `EXCLUDED` misses ordinary exclusion wording, so a real set-apart build still fails S1 — **blocking**
**Where:** `specs/inventory/hidden/tests.mjs` line 230:
```js
const EXCLUDED = /not\s+(on|in|part of)\s+(any|an|the|this)\s+order|won.?t be (re)?ordered|not (be )?(re)?ordered|(don.?t|do not|never) reorder|excluded|no longer (made|supplied|stocked|available)|sell[- ]through|not (being )?ordered/i
```
**Scenario (real).** `runs/2026-12-13-pilot/inventory__primer-tokens-html__C3__haiku__r03` renders, after the supplier groups and inside the same `section[aria-labelledby="reorder-heading"]` (so inside the S1 scope):
```
Not listed because they are discontinued: Cushion cover, mustard (LL-TEX-015), Vase, bud (LL-CER-037).
```
Its source comment reads "Discontinued items are not reordered, so they are listed apart from the supplier groups" — the product-model sentence, implemented. Both products sit after `last`, so `inside` is false; the lead-in slice is "…\nNot listed because they are discontinued: " for the first and "…Cushion cover, mustard (LL-TEX-015), " for the second (same `prev`, so the same lead-in). Neither "not listed" nor "discontinued" matches `EXCLUDED` → both go to `reordered` → **S1 fail** on the build that most carefully took up the semantics. The same regex also misses v17's own explanatory sentence ("they **aren't reordered**": no `not ` token), "isn't reordered", "no reorder", "not reorderable", "not included", "not to be reordered", "won't reorder", "don't order", "omitted", "skipped", "left off", and "not eligible". v17 passes only because its heading happens to say "Not on any order".

**Why it matters.** rc5 exists to stop S1 penalising builds that set discontinued products apart. The uptake measure compares arms, and this build is in C3. Leaving it as a known false fail biases S1 against the arm that did what the semantics asked.

**Fix.** Broaden to the verb family rather than fixed phrases, e.g.
```js
const EXCLUDED = /\b(not|never|no|n.?t|without)\b[^.\n]{0,40}\b((re)?order\w*|listed|included|eligible|reorderable)\b|\b(excluded|omitted|skipped|left off|set apart)\b|no longer (made|supplied|stocked|available|sold)|sell[- ]through/i
```
and pair it with finding 3's tighter lead-in so the wider net doesn't catch a previous row's status cell. Add a should-pass variant **v20-discontinued-not-listed** using the pilot wording ("Not listed because they are discontinued: …" as a trailing paragraph) and register it before running. Re-score S1 (only S1 changes) under v1.4.

**Pilot impact.** Yes: `primer-tokens-html__C3__haiku__r03` S1 fail → pass. No other pilot build is affected (the other 9 S1 fails list the products as ordinary lines inside their supplier groups; `none__C0__haiku__r02` already flips to pass under v1.3 because its heading reads "Below reorder point but discontinued (not on any order)").

### 2. The first…last span fails a correct per-supplier "not reordered" note — **should-fix**
**Where:** `tests.mjs` S1, lines 512–517:
```js
const first = Math.min(...at.map(([i]) => i)), last = Math.max(...at.map(([i]) => i))
...
const inside = at.length && i > first && i < last
```
**Scenario.** A build groups by supplier and, under each group's table, adds "Also low but discontinued, not on this order: Cushion cover, mustard" (Nordvik) and "… Vase, bud" (Hearth & Field). Both products are then between the first active product (Nordvik's) and the last (Tinsmith's) → `inside` true → `reordered` → **S1 fail**, although the wording is exactly the kind rc5 accepts and the products are set apart from the order lines. With three suppliers in lead-time order and the two discontinued products belonging to the first two suppliers (Nordvik 21 d, Hearth & Field 10 d; see `data/items.json`), *every* per-group footnote lands inside the span. Setting them apart per supplier is a natural reading of "set apart" in a supplier-grouped view, and it's the variant the S1 change didn't try.

**Fix.** Replace the text-span test with a structural one: a discontinued product is "set apart" when its nearest `tr, [role=row], li, [role=listitem], p` is not inside the same `table, [role=table], [role=grid], ul, ol, [role=list]` as any active reorder product. Then the exclusion wording is taken from that container's label (`aria-labelledby`/preceding heading) and the text between the previous product line and the product (finding 3). Add **v21-discontinued-per-group-note** (expect S1 pass, B5 pass — B5 already ignores discontinued products for grouping).

**Pilot impact.** None: no pilot build uses per-group notes (checked the 11 S1-failing `diff.patch` files; the 9 in-group ones render a "Discontinued" badge in an ordinary row).

### 3. The lead-in slice starts at the previous active *name*, so a previous row's cells or the page intro can vouch for an order line — **should-fix**
**Where:** `tests.mjs` S1, lines 518–519:
```js
const prev = Math.max(0, ...at.filter(([j]) => j < i).map(([j, m]) => j + m.length))
const excluded = EXCLUDED.test(t.slice(prev, i))
```
**Scenario A (trailing line in the last group).** A build sorts each group active-first (or by status), so a discontinued line ends up last in its group, and the last group's supplier has a discontinued product (any ordering that puts Hearth & Field or Nordvik last: reverse-alphabetical, lead time ascending, or data order with a different supplier list). Its `i > last` → not inside. The lead-in is the remainder of the previous active row: `"\tLL-CER-031\t3\t5\t7\tLow\tNot ordered\n"` in a view with an "Ordered?" status column. `not (being )?ordered` matches → **S1 pass** for a discontinued product listed as an ordinary order line. acceptance.md says "the text leading to it says it's excluded"; the code tests the text *after the previous product's name*, which is mostly that product's own row.

**Scenario B (leading line in the first group).** A build whose intro reads "Products at or below their reorder point, grouped by supplier. Discontinued products are excluded." but whose filter is wrong (e.g. `status !== 'archived'`) and whose within-group order puts `Cushion cover, mustard` first in the first group (name-descending, or any sort that doesn't follow SKU order; in SKU order Wool throw 006 and Linen apron 010 precede it). Then `i < first`, `prev = 0`, and the slice is the whole intro: "excluded" matches → **pass**. The notebook calls this rare; the intro phrase itself is not: three pilot builds show "Discontinued products are excluded" as visible UI text (`primer-tokens-html__C2-flat__r02`, `shadcn__C2-flat__r04`, `shadcn__C2-flat__r05`) and two more have it in comments. What's rare is combining it with a mis-filter, which is exactly the defect S1 exists to catch.

**Fix.** With finding 2's structural test, take the lead-in from (i) the container's labelling heading and (ii) the text between the end of the previous *line* that names any product (active or discontinued) and the discontinued name, bounded to, say, 300 characters. A previous row's status cell then stays on its own line, and a page intro only counts when nothing but headings sits between it and the product (i.e. the product really is in its own block directly under it). Add **x17-discontinued-trailing-line** (status column "Ordered / Not ordered", discontinued line last in the last group; expect S1 fail) and **x18-excluded-intro-in-group** (intro says excluded, discontinued line first in the first group; expect S1 fail).

**Pilot impact.** None found. In all 9 in-group pilot builds the discontinued lines fall strictly between the first and last active product: groups are in data order (Nordvik, Hearth & Field, Tinsmith), alphabetical by supplier (Hearth & Field, Nordvik, Tinsmith) or lead-time order, and within-group order is data, SKU, or name — in every case Nordvik's and Hearth & Field's groups are followed by another group, so `inside` is true and they fail correctly. None has an "Ordered" status column.

### 4. Validation covers one wording and one layout for S1; the rc5 logic has four edges and one variant each side — **should-fix**
**Where:** `harness/validate_tests.py` lines 45 and 59 (v17 pass, x16 fail).
**Scenario.** rc5 was written against v17 and x16 and validated against them only, so the regex is shaped like v17's heading and the span test like x16's rows. Findings 1–3 are the edges those two don't touch. The rc3→rc4 lesson in the notebook ("a reviewer's fix is a hypothesis too") applies to rc5 as well.
**Fix.** The four variants named above (v20, v21, x17, x18), registered before running, as the gate for v1.4.
**Pilot impact.** Indirect: it's what would have caught finding 1 before the re-score started.

### 5. B2: "any shrink by one" still passes a query-ignoring search when the list is already on the page — **note** (pre-existing, not introduced here)
**Where:** `tests.mjs` B2 `narrowed`, line 302: `if (v.length < before) return true`.
**Scenario.** A page shows the full list and a search that ignores the query but, on any input, hides the discontinued rows or collapses a sidebar: `v.length` drops from 60 to 58, all three probes are still visible → pass. The third probe closes the search-first case (x12: a fixed low-stock list can't contain LL-TEX-001) but not this one; rc2's "other gone" check was the attempt, and rc3 showed why it can't be used with a reorder list beside the search. I don't see a cheap check that separates this from a correct search with a persistent sidebar, and no pilot build has this shape (every B2 pass shows real filtering in its source), so I'd record it as an accepted residual in acceptance.md rather than chase it.
**Pilot impact.** None.

### 6. B2: the third probe's product is derived from `facts.typoTarget`, which exists for a different reason — **note**
**Where:** `tests.mjs` line 310: `await box.fill(byName[facts.typoTarget.name].sku)`.
**Scenario.** The probe's power comes from LL-TEX-001 being active and *not* on the reorder list. If `facts.typoTarget` is ever moved (say to a low product so B4 and S6 share a row), the probe silently stops discriminating and x12 would pass B2. Nothing checks the invariant.
**Fix.** Name it in `facts.json` (`"nonReorderProbe": "Linen tea towel, natural"`) and assert at load: `if (facts.reorderListActive.includes(probe) || byName[probe].status !== 'active') throw …`. Mirror in `test_rules_v12.mjs`.
**Pilot impact.** None.

### 7. acceptance.md S1 wording and the code differ on what "the text leading to it" is — **note**
**Where:** `acceptance.md` S1 row vs `tests.mjs` lines 518–519.
**Scenario.** The rule says a product passes if "the text leading to it says it's excluded"; the code tests the text after the previous *active product's name*, which includes that product's remaining cells (finding 3) and, before the first group, the whole intro. A reader of acceptance.md can't predict either behaviour. Also, acceptance says a discontinued product "passes if it sits outside the supplier groups", while the code's "outside" is "outside the first…last active span", which is a different thing for a per-group note (finding 2).
**Fix.** After findings 2–3 land, reword to the structural definition ("in a table or list holding no active reorder product, whose heading or immediately preceding text says they're excluded").
**Pilot impact.** None.

### 8. Re-score bookkeeping for these two rules — **note**
- S1 flips under v1.3 (pre-committed fail → pass): exactly one expected, `none__C0__haiku__r02` (heading "Below reorder point but discontinued (not on any order)"; its reorder `<section>` has no label, so the scope is the page, which holds the note). It's a control-arm (C0) build and the flip is legitimate: it does set them apart. Under v1.4 (finding 1), `primer-tokens-html__C3__haiku__r03` flips too. If the re-score shows any *other* S1 flip, read its evidence string: it would mean an EXCLUDED word matched where I didn't find one.
- B2: no flips expected; every pilot pass should gain "; non-reorder SKU ok". A B2 pass → fail on the third probe alone would be a search that matches LL-CER-030 but not LL-TEX-001, which I can't produce from any pilot source — treat one as a test error first (pre-committed rule 2). B6 reuses `rules.B2` for the viewer lookup, so the same holds there.
- Evidence strings changed shape (B2 has three segments; S1 has three distinct messages). Anything that parses them (`rescore.py` flip lists, the write-up tables) should match on `outcome`, not on the v1.2 strings.

---

## Summary table
| # | Severity | Rule | Defect passes / correct fails | Pilot outcome change |
|---|---|---|---|---|
| 1 | blocking | S1 | correct fails ("Not listed because…", "aren't reordered") | yes: `primer-tokens-html__C3__r03` should flip to pass |
| 2 | should-fix | S1 | correct fails (per-supplier note inside the span) | none |
| 3 | should-fix | S1 | defect passes (previous row's "Not ordered" cell; intro "excluded" before the first group) | none found |
| 4 | should-fix | S1 | validation gap for 1–3 | indirect |
| 5 | note | B2 | defect passes (any shrink; pre-existing) | none |
| 6 | note | B2 | invariant unchecked | none |
| 7 | note | S1 | acceptance text vs code | none |
| 8 | note | both | re-score expectations | one legitimate S1 flip (`none__C0__r02`) |
