# 2026-12-22: the issue-triage rating set (tri-1), prepared blind, not uploaded

Prepared the blind rating set for the issue-triage batch `runs/2026-12-22-tri-batch` (104 builds, tests v1.1 as scored at build time), following the invoicing set inv-3 (decisions 2026-12-21). Everything below is counts or opaque ids (`b-` + 8 hex, `run_batch.blind_id`); `batch-key.json` was never read. **Written to `<workdir>/tri-1-set` (set `tri-1`) after the owner chose new catch pages (below); not uploaded.**

## Where the work ran
The batch lives in the main checkout, which this work doesn't edit. It was copied (`cp -a`, key file included, unread) to `<workdir>/tri-rating/2026-12-22-tri-batch`, and the draw, recapture and resolutions were made in the copy. The coordinator then copied `pairs.json` (identical, checked) and every `screens-tri1/` into the real batch, adding files only; the final export reads the real batch.

## 1. Pairs
`harness/draw_pairs.py --plan triage`, as registered (docs/prereg.md, "Issue-triage batch"): C2 vs C1, 13 per system on Primer React, Atlassian, Carbon and shadcn. Drawn once, seed 440774827: **52 pairs, 104 distinct builds, no shortfall** (every cell had 13 non-excluded builds). The script now prints a shortfall as a count only, since its detail names a system.

## 2. Exporter: triage's maps and catch pairs
- **State → rule** (coverage gate; also `recapture.py`): 01-03 → B1 (the triage target decided and saved, B1's own helpers), 04 → B2, 05 → B3, 06 → D5 (`openIssue` on the issue whose priority changed twice), 07 → B4, 08 → D2 (`reviewView`), 09 → B5, 10 → D7. D7, not B6, for 10: a build that reopens at the first press has no "before confirming" state, which D7 fails and B6 can still pass (4 such builds would otherwise have been false capture misses).
- **Rule → job**: triage B1, Dpile, B2, D1, D3; work B3, B4, D5; monday D4; support B5, Dnum, B6, D7. D2 (Monday order and triage's urgent-needs-an-owner) and D6 (the lead finding closed outcomes and the won't-do reason) span two jobs, so map to none, as invoicing's Ddraft.
- **Catch pairs.** Captured with `capture_catch_screens.py --spec triage` into `docs/reviews/test-validation/tri-v1.1-catch/`. A catch pair must differ only in a defect visible in that job's screens. Only two triage pages meet that:
  - `w22-search-by-example` / `y27-example-search-filters-nothing` (support: the search lists 67 of 67 issues whatever is typed; plain);
  - `w30-open-and-next` / `y36-open-and-next-moves-nothing` (triage: after "Open and next" the triaged #473 stays in the pile, 7 new issues instead of 6; visible but easy to miss).

  Ruled out: y29 (its defect means 05-mine isn't reached, so the work job can't be shown), y10 (same), defects that happen on a confirm or an input no screen shows (y22-y25, y28, y30, y31, y33-y35), and y26 (the cover is transparent). y1-y21 were written on a base that later became w10 with a different day count, so against w10 every "N days" on every list is one day different (checked on screen: 08-monday-review of w10 vs y16). They would make good catches otherwise: y1 (pile newest first), y16 (quiet includes a waiting issue), y9 (support sees enabled triage controls) all reach every screen.
- Worked examples in `harness/test_export_rating_set.py`: six triage gate cases written out by hand (the D7 reopen case both ways, D5 handle unchecked and checked by eye, a D2-pass miss, a B1-fail gap), triage's jobs and title, and the default catch jobs.

## 3. Coverage gate
| Step | Capture misses | Unresolved handle screens |
|---|---|---|
| Build-time `screens/` (tests.json, v1.1) | 11 (2 builds) | 59 (20 builds) |
| Recapture of the 2 builds (current capture code = the frozen tests' STATES; capture didn't lag the rules) | 1 (1 build; persistent) | 59 |
| Blind by-eye check, 60 screens on 21 builds: 47 can, 13 cannot | | |
| 13 cannot → `screens-tri1/resolved.json`; 47 can → recaptured along their paths (`--paths`) | 0 | 4 (path steps the capture couldn't follow) |
| `pathcap.mjs` fixed (editable fields only; selects scoped to a row) and the 4 retried | **0** | **0** |

`screens-tri1` is the set: the 20 by-eye builds plus the recaptured one captured with the current code, every other build's build-time `screens/` copied in (`recapture.py --from screens`). **38 screens are marked `captured_by: by-eye path`**; the other 9 "can" screens were reached by the capture itself on recapture. `consistency.json` inconsistent: 0 of 104. Spot-checked by eye: three path captures show the stated state.

**The by-eye check** was two agents given only `<workdir>/tri-rating/byeye/BRIEF.md` (the ten states' definitions in the brief's words and the tests' inputs), a worklist of opaque ids, workspace paths and states, and a running app: no source, no context files, one browser each. Each "can" carries a click path and steps the agent replayed from a fresh load. Cannot (13): 9 × 10 (reopens at the first press, no before-confirm step), 2 × 02 (each field saves as it's picked; the fourth moves the issue on, so there's never a moment with all four chosen and unsaved), 1 × 01 and 1 × 03 (the issue detail has no triage controls). Judgement calls to disclose: for 04 and 07, a build that closes at the first press (no confirm) was counted "can", with the screen taken once every choice is made and before the press (the capture code's own `stop` does the same); for 10, no confirm was counted "cannot", since a one-press reopen has nothing entered before it. One 06 is reachable only via another tab (the detail shows there).
Verdicts: `<workdir>/tri-rating/byeye/verdicts-all.json`; paths: `docs/reviews/capture-paths/tri-batch/`.

## 4. Catch pairs: the owner's choice (option 2)
Of the options (w10-based pages with the day-count difference disclosed; new pages; or only the two clean pairs), the owner chose new pages. Base: **w30-open-and-next**, already y36's twin, so three of the four catch pairs share one correct page.
- **Registered first** in `harness/validate_tests.py` EXPECTED (commit 68f478c, before the pages existed): `y37-quiet-lists-waiting` {D4: fail, rest pass}, the Monday review's "gone quiet" list also includes waiting issues; `y38-timeline-drops-priority` {D5: fail, rest pass}, an issue's timeline leaves out priority changes. Chosen for jobs the two clean pairs don't cover (Monday, work) and for defects plain in that job's own screen (08, 06).
- **Written blind** by two agents given the brief, `domain-rules.md`, the API (`data/issues.ts`), the base page to copy and the one-line description, and nothing else. Diff against w30: line 1's comment and one line each (y37 drops `i.state !== 'waiting'` from the quiet filter; y38 filters `field !== 'priority'` out of the timeline). App.css identical.
- **Validated** on the frozen tests v1.1 (`validate_tests.py tri-v1.1-catch triage … --jobs 2`): both match their registrations (y37 only D4 fails, y38 only D5 fails). Captured with `capture_catch_screens.py`: 10/10 states each. By eye: y37's 08 lists waiting #448 under "Gone quiet"; y38's 06 timeline for #444 has no priority line where w30's has three.

## 5. The set
`export_rating_set.py ~/code/design-memory-evals/runs/2026-12-22-tri-batch --out <workdir>/tri-1-set --set tri-1 --tests tests.json --screens screens-tri1`, gate on, blind check passed, not uploaded:
**52 pairs, 10 repeats, 4 catch pairs (one per job: triage y36, work y38, Monday y37, support y27); 1,287 images; 33 screens not reached** (all on builds that can't do that step; the count includes the 10 randomly chosen repeats); 0 pairs dropped. Jobs asked over the 52 pairs: triage 44, work 48, Monday 52, support 40. Pairs by jobs asked: 4 jobs 33, 3 jobs 15, 2 jobs 3, 1 job 1.
