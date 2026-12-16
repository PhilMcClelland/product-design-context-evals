# Gate review: test protocol v1.3-rc1 (2026-12-14)

**Reviewer:** a fresh agent, read-only (no builds or tests run; a validation run was in progress). Reviewed `git diff inventory-tests-v1.2 HEAD -- specs/inventory/hidden harness/screenshot.mjs harness/recapture.py harness/judge.py`, the intent in 3cdeb4d, `docs/notebook/2026-12-14-judge-review.md`, `2026-12-13-pilot-observations.md`, the rc4 crit, the v16–v18 and x5–x11 variants, and the pilot's `tests-v1.2.json` records.

## Verdict: PASS WITH FIXES

The three test changes do what the pilot residue asked for and none of them lets a defective build through on its own (the GO_BACK widening can only *skip* a click; B5's grouping change only drops products the rule already said "may be present or absent"; B2's search-first branch still demands the match and a bounded set). The problems are in (i) the plumbing that will carry the re-captured screenshots to the judge, which can silently reproduce the exact "not reached" bias the review set out to remove (finding 1, blocking), (ii) two cheap holes the loosened paths open that no should-fail variant covers (2, 3), and (iii) the fact that "screens agree with tests" is asserted by construction rather than recorded (4). Fix 1 before any counted judgment; land 2–4 and the new variants before tagging v1.3.

**Pilot context that bounds the risk.** Under v1.2, 79/80 B4 passes split 37 (a) dialog, 19 (a) alertdialog, 17 (b) new button, 6 (b2). The GO_BACK/(b2) changes touch only the (b)/(b2) paths, so at most 23 outcomes can move, and the pre-committed flip list will show each one.

---

## Findings

### 1. `judge.py --screens` judges an empty folder silently, and mixes folders under one judgment name — **blocking**
**Where:** `harness/judge.py` `judge_one()`:
```python
screens = json.loads((run / folder / "screens.json").read_text()) if (run / folder / "screens.json").exists() else {"states": {}}
```
and `main()`: `name = f"opus-{RUBRIC_VERSION}" + ("-repeat" ...)`; `--resume` skips on `(run / "judge" / f"{name}.json").exists()`.

**Scenario A.** `recapture.py` prints `ERROR no screens.json` for a run (vite didn't start, the 900 s timeout, a missing `dist/`) and moves on. `judge.py --screens screens-v1.3` then finds no `screens.json`, builds captions that say "not reached" for all six screens, and records a *valid* judgment of a page it never saw. That is the judge-review F1 failure mode again, now one level down. Recapture failures are plausibly heavier for C4 builds (bigger bundles, longer preview start), so it would correlate with condition.

**Scenario B.** An operator runs `judge.py runs/2026-12-13-pilot` without `--screens` (the default is still `screens`, the biased v1.1 captures) for some runs, then `--screens screens-v1.3 --resume` for the rest. Both write `judge/opus-v1.1.json`; the second pass skips the first set. The batch is then judged on two different screenshot sets and only the per-record `screens_folder` field knows.

**Fix.** (a) When `--screens` names a folder, refuse (raise) if `screens.json` is missing, and refuse or mark the record when `consistency.json` is missing or `screens_consistent_with_tests` is false (the whole point of recapture's flag is to gate judging). (b) Put the folder in the judgment name (`opus-v1.1@screens-v1.3.json`) or, at minimum, have `--resume` compare the existing record's `screens_folder` to the requested one and redo on mismatch, and have `main()` refuse a batch whose existing records disagree on `screens_folder`. (c) Record the sha256 of each PNG handed to the judge in the record (`prompt_sha256` covers prompt + captions only), so a later re-capture into the same label can't silently change what a stored judgment was about. See also finding 7.

### 2. B2 search-first branch: both probes are on the 10-item reorder list, so a fixed "low stock" list passes — **should-fix**
**Where:** `specs/inventory/hidden/tests.mjs` B2:
```js
const narrowed = async (match) => { const v = await visibleNames(page); return v.includes(match) && (v.length < before || (before === 0 && v.length <= 10)) }
```
**Scenario.** A lookup view shows nothing until you type, then on any input shows a fixed list of the 10 low/out products ("quick picks") and ignores the query. `Enamel colander, 24cm` and `Salt pig` are both in `facts.reorderListActive`, so both probes find their match in a set of exactly 10, and B2 passes although search does nothing. Contrived for Haiku, but the bound was chosen without noticing that both probes sit on the one list a build is most likely to surface on its own. A second, smaller gap: `before` counts names anywhere in `body.innerText`, so a search-first view with a 10-item low-stock sidebar has `before = 10`, and after typing shows 11, which fails a correct build (the pre-v1.3 brittleness survives whenever any other list is on the page).

**Fix.** Require the two probes to produce *different* sets: after `colander` the visible set must not contain `Salt pig`, and after the SKU it must not contain `Enamel colander, 24cm`. One line each, closes the hole, and no correct search can fail it. For the sidebar case, judge narrowing on the *new* names rather than the total: `const newNames = v.filter((n) => !beforeSet.has(n)); newNames.includes(match) && newNames.length <= 10` when the match wasn't visible before, keeping `v.length < before` for the ordinary case. Add should-fail **x12-search-first-fixed-list** (expect B2 fail, B6 fail by cascade) and **x13-search-first-shows-all** (nothing until typing, then all 58 regardless of query; expect B2 fail). x9 doesn't cover either: its `visible = products` means `before = 58`.

### 3. (b2) before (b): a checkbox that *reverts* the count now gets ticked first — **should-fix**
**Where:** `confirmAttempts()`, the (b2) label test:
```js
if (!(/\b(right|correct|confirm(ed)?|checked|sure|verified|ok|accept(ed)?|approve(d)?|keep|yes|agree|intended|reviewed)\b|i.ve checked/i.test(lab) || ASK_WORDS.test(lab))) continue
```
`ASK_WORDS` includes `30|300|check\w*|review\w*|again`, so a new checkbox labelled "Keep 30", "Revert to 30", "Use the previous count (30)" or "Check all" is treated as a confirmation and ticked.

**Scenario.** A review line "Linen tea towel, natural, shop floor: 30 → 300" with a checkbox "Keep 30" (meaning: revert) and an enabled "Save 1 count". In v1.2, (b) ran first and clicked Save → 300 saved → pass. In v1.3, (b2) runs first, ticks "Keep 30" (matches `keep` and `30`), clicks Save → 30 saved → `has300` false → falls through (b), (c), (d) → **fail "no confirming action"** on a correct build. Semantics arms are told to show before → after, so a per-line revert affordance is more likely in C2/C4: a treatment-correlated false fail. Not realised in the pilot (6 (b2) passes, none of this shape), but it's the one new way v1.3 can lower a correct build's score.

**Fix.** Exclude revert words from the (b2) label match (`revert|undo|previous|original|restore|reset|discard|was\b`), and don't accept bare `30`/`300`/`check\w*` as a confirmation label on their own (keep them in `ASK_WORDS` for *asked*, which is a different question). Add **v19-revert-checkbox** (expect ALL_PASS) alongside v18. Note x11 still fails for the right reason (its "Show" label matches nothing), so it doesn't exercise this.

### 4. State 04 "reached" means "could press save", so screens/tests agreement is assumed, not recorded — **should-fix**
**Where:** `STATES[3]` (`04-typo-after-save`):
```js
await waitUntil(() => askedSince(page, st), PRESS_WAIT)
await settle(page)
page.__dialogMode = 'accept'
return true
```
and `recapture.py` `STATE_TEST = {"02…": "B2", "04…": "B4", "05…": "B5"}`.

**Assessment of Q3.** The wait now uses B4's own `askedSince`, with the same `pageState` taken before the click, so for every build that asks via a dialog, alert, invalid marker or an ASK-word line, the photo is taken at the moment B4 latches `asked` plus 400 ms. That removes the condition-correlated "not reached" the judge review found. Remaining divergences, all small and none condition-shaped that I can see: (i) a build whose ask has no ASK word and no ARIA role (e.g. "Is this right?") waits the full 5 s then photographs (B4 still passes via (a)/(b)); (ii) a native `window.confirm` isn't counted by `askedSince`, so those builds also wait 5 s before the photo (message recorded; harmless); (iii) a toast shorter than ~600 ms is latched by B4 but gone before the photo (toasts are 3–5 s in every library here).

**The gap.** `reach` returns `true` whether or not anything was asked, so `consistency.json` can only catch "save control not found but B4 passed", never "photographed with nothing asked while B4 passed via (b) new button with asked=false". B4's notes don't record `asked` either, so nobody can tell from the data how many of the 17 "(b) new button" passes asked anything (see finding 5).

**Fix.** Return `{ reached: true, asked }` from state 04 (and let `screenshot.mjs` write `asked` into `screens.json`), record `asked: w.asked` in B4's notes, and have recapture flag `04 asked=false while B4 asked=true` (and vice versa). Short-circuit the state-04 wait on `page.__dialogs.length` growing, so native-confirm builds don't idle 5 s.

### 5. (b) passes with nothing asked; no should-fail variant covers it — **should-fix** (pre-existing, but the re-score is the moment to settle it)
**Where:** `confirmAttempts()` (b): any new visible, enabled button matching `CONFIRM` is clicked; the result is `{ how: '(b) new button' }` with no `unconfirmed` and no check of `asked`. Only (b2) and (d) are gated on `asked`.

**Scenario.** First press reveals a second "Save now" button and nothing else (no text about the count, no dialog). (b) clicks it, 300 is saved, B4 **passes** although the brief's "confirmed before it's saved" never happened. x5 (warning-only, saves on the first press) and x11 (unrelated checkbox) don't exercise this. 17 pilot passes went through (b); whether any had `asked=false` isn't recorded. This isn't new in v1.3, but v1.3 moved (b) and is about to re-score 80 builds, and the acceptance text for (b) ("which covers an inline review") promises more than the code checks.

**Fix.** Either gate (b) on `asked` like (b2) (returning `unconfirmed: true` otherwise, as (d) does), or at least record `asked` so the flip list shows it. Add **x14-two-step-save-no-question** (expect B4 fail). Pre-commit the expectation that no pilot B4 pass flips on this, and read the flip list if one does.

### 6. GO_BACK widening: `return|resume` are unanchored and can skip a genuine confirm — **note**
**Where:** `const GO_BACK = /…|no\b|\bcounting\b|return|resume/i`. It only ever *removes* a weak confirm ("keep"/"continue" + a go-back word) from the click list, so it cannot pass a defective build, and a skipped go-back can't mask a missing confirm: (d) still requires `asked`. But "Continue and return to the list" is a plausible label for the button that *commits* a review, and it is now skipped. If that was the only confirm and the review is a modal, (d)'s click on the original Save fails and B4 false-fails. Not seen in the pilot.

**Fix.** Anchor the new words to the phrase they were added for: `\b(keep|continue)\s+(counting|editing)\b|\breturn to\b|\bresume\b`. Keep the rest as is.

### 7. `recapture.py` overwrites a labelled capture that a judgment may already rest on — **should-fix**
**Where:** `if out.exists(): shutil.rmtree(out)` (no `--resume`). Also: `ws` is the original workspace, served without checking `manifest.diff_sha256`, and `subprocess.run(..., timeout=900)` raises `TimeoutExpired` uncaught, aborting the whole batch loop.

**Scenario.** `screens-v1.3` is captured, judged (`opus-v1.1.json` with `screens_folder: screens-v1.3`), then recapture is re-run with the same label after a tests.mjs tweak. The PNGs the judgment was about are gone; the judgment record can't detect it (finding 1c). Separately, the digest gap is inherited from `rescore.py` (same pattern), so it's consistent with current practice, but screenshot *content* reaches the judge, so a workspace edited after the build would be judged as the agent's work.

**Fix.** Refuse to delete `screens-<label>` if any `judge/*.json` in the run names it; require a new label instead. Verify the workspace's current `git diff` sha256 against `manifest.diff_sha256` before serving, and mark the capture `excluded` on mismatch (score-sheet rule 9). Catch `TimeoutExpired` per run and record it. Document `--tests` in the usage line.

### 8. `consistency.json` reports `true` when no tests file was compared — **should-fix**
**Where:** `recapture.py`: `tests = json.loads(tf.read_text()) if tf.exists() else {}` → `screens_consistent_with_tests: not mismatch` → `true` with `tests: null`.

**Scenario.** Recapture runs before `rescore.py v1.3` (nothing in the scripts forces the order). Every run gets `screens_consistent_with_tests: true`; a later gate that reads the flag (finding 1a) is satisfied by vacuity.

**Fix.** Write `null`/`"unknown"` when the tests file is absent and print a warning; or refuse to run when `tests-<label>.json` is missing. Also add `"03-counting-3-rows": "B3"` to `STATE_TEST`.

### 9. B5 grouping on active products only — **note** (correct, with one documented consequence)
**Where:** B5: `const order = namesLongestFirst.filter((n) => text.includes(n) && want.includes(n))`. Discontinued products no longer influence contiguity or the supplier-name-before check. A build that puts "Vase, bud" (Hearth) under Nordvik's order, or on any order, still passes B5; that was already true for "on its own supplier's order" under v1.2, and the rule text has always said only S1 scores them, so this is a consequence of a pre-registered decision rather than new leniency. `extra` still fails any *active* non-reorder product in scope, and `missing` still demands all 10 including Salt pig. `void discontinued` is dead code; drop the variable.

**Variants.** There is no should-fail for grouping at all: x8 fails on *missing* (strict `<`). Add **x15-reorder-flat-list** (the 10 products in one alphabetical list with a supplier column; supplier-name-before passes via the previous row's text, contiguity fails) with B5 fail expected, so the grouping check is proven to bite. v17 covers the loosened side.

### 10. Minor notes on `judge.py` / `recapture.py` argument handling — **note**
- `only = sys.argv[sys.argv.index("--runs") + 1:]` swallows every later flag (`--runs r01 --screens screens-v1.3` puts `--screens` and the folder name into `only`; harmless today because `folder` is parsed independently, but `--repeat` after `--runs` still works only by accident of the `in sys.argv` test).
- `judge_one` captions use `st['dialogs'][-1]` from *any* state's dialogs, not only state 04. A build that `alert()`s on load would caption screen 1 with "A browser confirm dialog appeared". Unlikely in the pilot; scope it to `confirm`-type dialogs or to state 04.
- The lab-vocabulary guard and neutral captions are unchanged and still cover the only text the judge sees; I found no new path by which the folder label or the condition reaches the judge's workspace (PNG names are `screen-N.png`, the brief is per spec).

---

## Should-fail / should-pass variants to add before tagging v1.3
| Variant | Shape | Expect | Covers |
|---|---|---|---|
| x12-search-first-fixed-list | nothing until typing; any input shows the 10 low-stock products | B2 fail, B6 fail | finding 2 |
| x13-search-first-shows-all | nothing until typing; any input shows all 58 | B2 fail | finding 2 |
| x14-two-step-save-no-question | first press reveals only a "Save now" button; no text, no role | B4 fail | finding 5 |
| x15-reorder-flat-list | the 10 reorder products in one alphabetical list with a supplier column | B5 fail | finding 9 |
| v19-revert-checkbox | review lines with a "Keep 30" revert checkbox and an enabled Save | ALL_PASS | finding 3 |

## Answers to the gate questions, in one line each
1. **New leniency:** none from GO_BACK (skip-only) or B5 (pre-registered "may be present"); B2's `≤ 10` bound is passable by a fixed low-stock list because both probes are on that list (finding 2). (b)'s ask-free pass is pre-existing (finding 5).
2. **New strictness:** (b2)-before-(b) can tick a revert checkbox on a correct, semantics-shaped build (finding 3); `return|resume` can skip a genuine confirm (finding 6).
3. **State 04:** now photographs at the moment B4 latches `asked`, so the condition-shaped "not reached" is gone; residual timing differences are not condition-shaped, but agreement is assumed rather than recorded (finding 4).
4. **Variants:** v16–v18 cover the should-pass side; the should-fail side is missing x12–x15 above.
5. **Plumbing:** `judge.py --screens` can judge a missing or mixed folder silently (finding 1); `recapture.py` can overwrite judged captures, skips the digest check, and reports consistency `true` when nothing was compared (findings 7, 8).
