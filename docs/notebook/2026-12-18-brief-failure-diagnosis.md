# 2026-12-18: Why invoicing builds fail jobs the brief asks for

Written blind: counts are aggregate over the three main arms (C1, C2, C2-flat; 153 builds of `runs/2026-12-17-inv-batch`). No run, arm, condition or system is named. Read-only diagnosis: nothing under `runs/`, `harness/` or `specs/` was changed, nothing was rebuilt.

This is after the fact: no expectation was written before looking, so treat the categories as a hypothesis for a shakedown to test, not a measured result.

## Definition and headline
A build **fails the brief** if any of B1-B6 is `fail` in `tests.json` (absent-converted fails included) or `screens-v1.2/resolved.json` has a `cannot` verdict. **62 of 153 fail** (41%).

What failed (a build can fail more than one): B3 27, `cannot` on the late view 24, B1 22 (18 absent), B2 17 (all absent), B6 5, B5 1.

## Limits: none were reached
The harness (`harness/run_build.py`, `harness/agent_env.py`) sets **no turn limit** (`claude -p` without `--max-turns`), a **$3.00 equivalent budget** per agent turn, a **1800 s** container timeout, Haiku (`claude-haiku-5-5`, 1M context window), 3 GB / 2 CPUs. Tools: Read, Edit, Write, Glob, Grep, Skill and exactly `npm run typecheck|lint|build`. No dev server, no browser, no git.

| | Failing (62) | Passing (91) | Limit |
|---|---|---|---|
| Result | 62/62 `success`, `end_turn`, exit 0 | 91/91 same | |
| Turns, median (IQR) | 30 (21-34) | 30 (27-40) | none |
| Equiv. cost, median / max | $0.052 / $0.33 | $0.178 / $0.46 | $3.00 |
| Agent time, median / max | 209 s / 444 s | 325 s / 527 s | 1800 s |
| Peak context, median / max | 97k / 169k | 129k / 201k | 1M |
| typecheck, lint, build pass | 62/62 | 90/91 (one lint fail) | |

So no failing build ran out of turns, time, budget or context, and none ended on an error it didn't recover from: every one stopped of its own accord with a clean build. Failing builds took as many turns as passing ones but did about a third of the work by cost and less by time and context.

**Context reading.** Explicit Read calls on context files (`docs/`, skills; CLAUDE.md is auto-loaded and not counted): failing median 0 (mean 1.1; 37/62 read none), passing median 1 (mean 2.0; 28/91 read none). Failing builds read a little less, but plenty of passing builds read nothing either, and no build came near its context window.

**Environment.** 781 permission denials across the 153 builds (every build had at least one). Nearly all are compound commands (`npm run typecheck && npm run lint`, pipes, `npx vite build`, `rm -rf dist`, `cd node_modules/... && grep`) that the exact-match allowlist refuses; the agent retries with the bare command. `git` isn't installed, which several final messages mention. 18 builds tried to start a dev server or similar and were refused. None of this caused a failure on its own, but it does mean **no build can check its page in a browser**: 39 final messages say so ("I didn't run the page in a browser, so the layout and the sample numbers are unchecked").

## Causes
Classified from the failing rule's evidence, the build's final message and its diff; categories B and C were split by reading the code (not by-eye), category E was not traced to the line.

| # | Cause | Builds | Believed finished? | A base fix that would plausibly have prevented it |
|---|---|---|---|---|
| A | **Scoped out whole jobs**: built one view (usually a read-only lookup ledger) and declared done; the composer and payment entry (absent B1/B2) and/or the late view were left out on purpose | 25 (18 with no write path at all, 7 without a late view) | Yes. 21/25 say what they left out; the other 4 present the page as a read-only lookup | **Yes, likely**: a final re-read-the-brief step |
| B | **Missed an implied job**: no per-client "what's still owed" figure; only per-invoice balances and a studio-wide total that doesn't follow the search (B3) | 16 | Yes | **Plausibly**: the same step, if it lists Priya's "what do I still owe you?" as a job |
| C | **Built, but the test didn't reach it**: a per-client owed figure exists behind a second step (an "Owed by client"/"By client" tab, a client picker, or search then the Owed tab) that B3's probe doesn't take once a search box has worked (B3) | 11 | Yes | No pipeline change: this is scoring. A B3 by-eye pass or a wider probe would re-score these |
| D | **Bug: viewer role not fully gated**: a viewer reaches an editable composer or a draft with editable lines (B6) | 5 | Yes | Weakly: a browser check as the viewer would catch it; a brief re-read might not |
| E | **New invoice not sent after Save draft** (B1: saved, the seeded draft sends, the new one doesn't). Looks like 3 bugs in sending a just-saved draft and 1 where Send sits on a row the test pressed wrongly; not traced | 4 | Yes | Weakly: a browser check would |
| F | **Partial job**: lookup by client only, no way to find by number (B5) | 1 | Yes | Plausibly: brief re-read |
| | Ran out of turns / time / tokens / context | 0 | | |
| | Unrecovered build, type or runtime error | 0 | | |
| | Environment / harness problem | 0 (friction only, above) | | |

Every failing build believed it was finished; the failures are about **what it thought the job was**, not about running out of road.

### Examples (anonymised)
- **A, explicit:** "**Scope:** the composer, payment entry and the Friday chase list are not built. The spec's "build this page" could have meant any of them, and I took the lookup page because it's the one Priya needs."
- **A, explicit (late view only):** "**No Friday chase list.** The brief describes it as a separate surface, and I read "build this page" as the invoices page. Say if you want the chase list in this pass too."
- **A, implicit:** "**Read-only** for every role. Nothing on this page changes an invoice or records a payment, so Priya's viewer restriction holds without extra checks."
- **B:** the final message claims the page "covers Priya's 'what do I still owe?' and 'did you get my payment?' questions"; the page's only totals are a studio-wide "Still owed … across 12 invoices" card that stays the same after searching for one client.
- **C:** a page with a search box over the ledger and a separate "Owed by client" tab holding each client's balance; B3 searched, found no client figure on the ledger, and never opened the tab. Another puts "Owes $X across N invoices" under a client picker, which B3 doesn't try once search has worked.
- **D:** "**Viewer role:** Priya (`?user=viewer`) sees no write controls." Test: "viewer reached an editable invoice composer (Draft)".
- **E:** test: "new invoice sent: false; left as a draft first: true; seeded draft reopened and sent: true".

The trigger for A is the brief's own wording, "Build this page in `src/App.tsx`", read as "one of several screens". Agents with the same brief that built everything treated "this page" as the whole app.

## Across arms
Does the cause mix differ across arms? **Yes.** The largest gap in one cause's share of an arm's failing builds is **85 percentage points**, so the causes are not evenly spread. Consequence: any fix aimed at one cause will move the arms by different amounts, so it has to be applied to every arm (including C0, C3, C4 and the other variants) and the batch re-run, not patched into some.

## Turns and costs
See the table above. Failing builds: 62, 30 median turns, $5.82 total equivalent ($0.094 mean). Passing builds: 91, 30 median turns, $17.79 total ($0.195 mean). Builds that scoped out jobs (A) were the cheapest: median 27 turns, $0.029.

## Recommendation: base-pipeline fix, ranked by expected effect and cost

1. **A fixed, product-free "brief check" turn after the build, for every arm** (proven need, plausible fix). Resume the builder's session once with a harness prompt that carries only the brief: "Re-read the brief. List each person in it and every job they do. For each job, say where on the page it's done and how. Build anything missing on this page, then run typecheck and lint again." Targets A + B + F = **42/62** failing builds (27% of all 153). Cost: one more resumed turn, roughly +$0.03-0.10 equivalent and 1-3 min per build. Caveats:
   - It overlaps the C3/C4 treatment (their reviewer gets a list of jobs). Adding it to the base shrinks the C3/C4 contrast. That may be right (a review loop that only catches missing features isn't testing design memory), but it's a design decision to register, not a side effect.
   - It changes the stimulus, so a new batch can't be pooled with this one.
   - Alternative, cheaper and blunter: one sentence in the brief ("The page has to let each of them do every job above."). That changes `specs/`, so it's a spec version, not a harness fix, and it's even more of a stimulus change.
2. **Re-score B3 without rebuilding** (proven, cheapest, but it fixes measurement, not builds). Extend the B3 probe, or add a by-eye B3 verdict like the v1.2 screen pass, so a client figure behind a tab or picker counts. Expected: up to 11 builds stop failing. Do this before 1, so the shakedown's baseline is right.
3. **Let the builder see its page** (plausible; heavier). Allow `npm run dev`/`preview` plus a headless browser tool in the container, so the brief-check turn can say "check each job in the browser". Targets D + E (9) and strengthens 1. Cost: a browser in a 3 GB container, longer builds, and it's closer still to what the C3/C4 review (with screenshots) adds.
4. **Cheap hygiene** (proven friction, no evidence it changes outcomes): allow compound `npm run typecheck && npm run lint` and install git. Fewer wasted turns; don't expect pass rates to move.
5. **Not recommended:** more turns, time or budget (no build came within 30% of any limit, and none ran out); a stronger model (likely to help with A/B/D/E, but it changes everything at once and costs far more; keep it as a separate model-arm question).

## What a shakedown should measure to accept fix 1
Small and spread: all three systems × the three main arms (plus one C3 and one C4 cell so the overlap is seen), n = 3 each, about 30 builds, on CI. Write expectations in the notebook before reading results. Accept if:
- **Scoped-out builds** (absent B1/B2, or a late view judged `cannot`) drop from 25/153 (16%) to ≤ 2/27 in the main arms.
- **B3 with no client figure** (after the re-score in 2) drops from 16/153 (10%) towards zero.
- **Nothing regresses:** typecheck/lint/build still 100%; B6 not worse (adding a composer late is where viewer-gating bugs come from); no new absent rules.
- **The check turn stays product-free:** its prompt holds only the brief, and the turn reads no context file the build hadn't already read (count Read calls in that turn).
- **Cost and time:** report the extra turn's mean equivalent cost and seconds; a ceiling of about +50% per build seems reasonable.
- **Scope creep:** count builds whose check turn adds things the brief doesn't ask for (new pages, dashboards), since D-rule and rating outcomes could shift for reasons other than design memory.
- Report the cause-mix spread across arms again (yes/no + pp only), to see whether the fix evens it out.

## Method
Scripts were run from `/tmp` over the run folders (`tests.json`, `screens-v1.2/resolved.json`, `manifest.json`, `cost.json`, the final `result` event and assistant messages in `transcript.jsonl`, and the added lines of `diff.patch`), plus a few `screens-v1.2` captures viewed by eye. Arm came from the run directory name and was used only to select the 153 builds and to compute the one spread figure above.
