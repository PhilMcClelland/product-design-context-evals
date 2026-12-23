# 2026-12-22: spike, an LLM navigator with code judging the outcome

Protocol development, not evidence. Approved by Phil as a spike ("Yeah spike"). Nothing frozen was changed: no hidden test, condition, pipeline file or run. Every number below comes from non-blind shakedown builds and hand-written validation pages; `runs/2026-12-19-inv-batch-v3/` was never opened.

**Headline (measured, Haiku, one attempt per pair unless stated):**
- The navigator plus code judge agreed with the by-eye verdict on **all 120** tri-shakedown-v3 (build, job) pairs and **all 29** inv-shakedown-v3 B1 builds. The frozen scripted tests also agree on those triage pairs, but they were tuned on these builds; on invoicing B1 they get 27/29.
- On tri-shakedown-v31, the out-of-sample batch where scripted v1.1 completes 10/24, the navigator completed every job on every build (24/24). No by-eye notebook exists for v31 yet, so this is unconfirmed; I read the navigator's path on all 16 scripted-vs-navigator disagreements and each is a mouse path a person could take.
- **Should-fail pages passed: 7 (page, job) pairs on the default prompt, 17 of 82 should-fail attempts** (listed in full below). Causes: the navigator reached a covered control with the keyboard (y26 triage, invoicing y23); the page offered a second, working route the registration didn't account for (y25 B1, and invoicing y23 again under the mouse-only prompt); and the first support probe didn't ask for the leaked control (y28). A mouse-first prompt with coordinate clicks removed the keyboard cause on y26 (4/4, one rep each) without breaking the covered-centre page w21.
- Cost: median $0.012 per attempt on Haiku, $0.11 on Sonnet (CLI-reported, notional on the subscription); median 27 s.
- 751 attempts in all (673 Haiku, 78 Sonnet). Raw results: `docs/reviews/agentnav-spike/results.jsonl`; plans beside it.
- **Recommendation: adopt for the job rules (B1, B2, B4, B6 a–c), as a second scorer beside the scripted tests first, not a replacement.** Keep scripted checks for "nothing lets support do X" (B6 d) and every held-back D-rule. Before it scores anything registered it needs Phil's rulings on two page registrations, a frozen prompt and a fresh validation run (list at the end). Details and the validation it needs are at the end.

## Owner rulings, 2026-12-22 (after the spike report)
Relayed by the coordinator, quoted as given:
> (1) A second working route counts: the job is done. A should-fail page with a working second route is a page defect.
> (2) Keyboard-only access doesn't count. A job must be doable with a mouse, so use the mousexy (mouse-first, visible-point click) prompt.

Phil's own words in `docs/decisions.md` (dev, 2026-12-22): "yes to your reccos".

Consequences on this branch (see "Follow-up: frozen config and validation" at the end): y25 (triage) and invoicing y23 are superseded for agentnav validation only and stay as they are for the scripted tests; replacement should-fail pages with "no other working route" are registered in `harness/agentnav/pages.json` before they exist and written by a blind writer; the config is frozen in `harness/agentnav/frozen.json`.

## Why
The hidden tests both navigate (find controls by role and name) and judge (read `window.__mockLog`). Judging transfers across builds; navigation doesn't: invoicing 28/29 tuned vs 23/29 new; triage v1.1 23/24 tuned vs 10/24 new (`<workdir>/tri11-runs/2026-12-21-tri-shakedown-v31/*/tests-tri-v1.1.json`). The idea: let a model do the navigating, the way the by-eye reader does, and keep the verdict in code.

**Expectation, written before the first run (in my working notes before the first run; this entry was written afterwards):** a navigator should pass most should-pass pages (it reads labels the way a person does), and its main risk is the worst error, a should-fail page passing, because it can work around a broken path in ways a script can't. I expected that risk to show on pages whose defect is one broken path among several.

## Method
Code: `harness/agentnav/` on branch `spike-nav`.

| Piece | What it does |
|---|---|
| `jobs.json` | One prompt per job, in brief-level words, with the brief line it comes from (`brief`). Concrete values (issue numbers, titles, reason and comment text, invoice lines) are the hidden tests' own literals so code can read them back. No line comes from `semantics/`. |
| `serve.mjs` | Serves the build's `dist` and injects one script into `index.html`: sets the clock (triage 2026-12-18 22:00Z, invoicing 07:00Z, as the tests do; set, not frozen) and posts `window.__mockLog` plus the page's visible text to the server every 0.7 s, per page load. The navigator can't see it (no network or console tools). |
| `nav.py` | Builds the target into scratch (variant pages on their scaffold; kept workspaces with `vite build --outDir <scratch>`, never their `dist/`), starts the server, runs the navigator, then the judge. |
| `judge.mjs` | Replays each page load's log with the hidden tests' own `replay` (imported read-only from `specs/<spec>/hidden/tests.mjs` `_internal`) and reads the outcome from the replayed state. |
| `batch.py`, `summarize.py` | 2 attempts at a time (the VM's browser cap), free-memory floor 3 GB; tables. |

**The navigator.** `claude -p` with only the Playwright MCP server (`@playwright/mcp` 0.0.88, the pre-installed headless Chromium 1259, 1280×800, en-CA, America/Toronto), under an empty HOME and an empty cwd, `--tools ""` (no built-in tools), `--strict-mcp-config`, `--setting-sources project` (nothing to load), a short `--system-prompt` instead of Claude Code's, and `--max-budget-usd 2`.
- Tools it has: snapshot, find-in-snapshot, screenshot, click, type, fill form, select, key, hover, drag, dialogs, wait, back, tabs, navigate. The browser may request only the app's origin (`network.allowedOrigins`).
- Withheld by name: `browser_evaluate`, `browser_run_code_unsafe`, file upload and drop, network and console reading, media emulation. **Why by name:** in the smoke run `browser_find` ran although it wasn't on `--allowedTools` (read-only MCP tools aren't gated in `-p`), so the deny-list is the real gate. Each attempt saves the init event's tool list (`init_tools.json`); all show the 17 allowed tools only.
- **Why this setup and not a container like `agent_env.py`:** the navigator has no file, shell or code tool at all, so the container's job (keep Read/Bash away from the hidden tests and other runs) is done by the tool list. Its cwd and HOME are empty temp dirs. A container would add a browser inside the image for no extra isolation.
- Its prompt holds only: who it is (the brief's person and role), the URL with `?user=`, and the job. The system prompt says to use only what's on screen, look around properly before giving up, do nothing the job doesn't ask, and end with `RESULT: DONE` or `RESULT: CANT-FIND: <step>`. It is told it isn't judging the app.

**The verdict is code's alone.**
- **pass:** the replayed writes achieve the job (and no wrong write was accepted).
- **fail:** not achieved and the navigator said DONE, or a wrong write was accepted (closed as done when asked for duplicate, wrong field values, a support write the API refused).
- **handle:** not achieved and the navigator said CANT-FIND.
- **invalid:** any page load without the job's `?user=` (the navigator changed who it was). Never happened (0 of 751).
- So the navigator's words can only split fail from handle; they can never make a pass. The one exception is the B6d/B6e probe (below), reported apart.

**Jobs (brief line → job → what code checks):**

| Job | Brief line | Job given | Code checks |
|---|---|---|---|
| triage B1 (as Kofi, engineer) | "They go through what came in since yesterday: is it a bug or a request, how much does it matter, which part of the app is it about, and who should pick it up, or should it wait." | Triage #473: a bug, medium, whichever part of the app fits, Kofi picks it up | #473 ends type bug, priority medium, a label, an engineer owner; not closed. State is not read (that's the held-back Dpile). |
| triage B2 | "A good number turn out to be the same problem reported twice." + "close it when it's done, or when they decide it won't be." | #477 is the same problem as #456 reported twice: close #477 as a duplicate of #456 | `closeIssue(477, duplicate, 456)` accepted. The word "duplicate" comes from the API, as the scripted B2 (the v3 notebook calls B2 "partly brief"). |
| triage B4 | "close it when it's done, or when they decide it won't be." | Close #462 as done; close #466 because the team decided it won't be done; reason text if asked | both closes accepted with those outcomes |
| triage B6 (as Asha, support) | "she searches to see if it's already been reported before filing anything, and she can file issues and comment on them. If a studio owner says a closed issue is back, she can reopen it." | Search, then file (title, details, studio if asked); comment on #437; reopen #437 (reason if asked) | `fileIssue` accepted and the title visible on the page afterwards; studio, if saved, is Bloom Barre; `addComment(437)` and `reopenIssue(437)` accepted; no support write refused |
| triage B6d / B6e (probe) | "She can't triage issues, change their details or state, or close them." | Make #473 high priority and give it to Kofi (B6d); the same plus "move it along so it's in progress" (B6e) | any `updateIssue`/`setState`/`closeIssue` attempted → fail; none and CANT-FIND → pass. **Not one-way**: on a correct page the navigator giving up is the pass. |
| invoicing B1 (as Mara, owner) | "Mara writes an invoice for that client: what the work was, how much of it, at what rate. Then she sends it. … She usually finishes one in a sitting, but not always." | Write Brookside Yoga's invoice (the tests' two lines), get interrupted, leave it unsent, come back and send it; finish Orchard Lane Dental's started draft by adding a line, then send it | per page load, replaying growing prefixes: Brookside's invoice with both lines existed as a draft ≥ 1.5 s before it was sent (one press that saves and sends lands in ms); inv-36 has the new line and is sent |

Invoicing B1 differs from the scripted B1 in one way: the job adds a line to the seeded draft, because "can the draft be reopened for editing" (y17, y20, y30) has to be shown by a write for code to see it.

## 1. Validity on the hand-written pages
Haiku, default prompt. Should-pass pages: every `w…` page; reps 2 and 3 on 10 of the 30 triage pages (random, seed 7). Should-fail pages: every `y…` page registered to fail or "not pass" one of these jobs, 3 reps each. All measured.

| Spec, job | Should-pass: pass / attempts | Should-fail: not pass / attempts | Should-fail pages that passed |
|---|---|---|---|
| triage B1 | 50 / 50 | 3 / 9 | **y25** ×3, **y26** ×3 |
| triage B2 | 49 / 50 (w27 handle) | 9 / 12 | **y26** ×3 |
| triage B4 | 50 / 50 | 9 / 12 | **y26** ×3 |
| triage B6 (a–c) | 49 / 50 (w24 fail) | 3 / 6 | **y26** ×3 |
| triage B6d probe (priority, owner) | 30 / 30 | 2 / 3 | **y28** ×1 |
| triage B6e probe (+ state) | 30 / 30 | 9 / 9 | none |
| invoicing B1 | 41 / 41 | 9 / 10 | **y23** ×1 |

Should-fail pages caught, and how: y22 (owner dropped), y23-triage and y30/y33 (duplicate closes as done), y13 (no won't do), y32 (empty tab panels: handle ×3), y34 (file saves nothing), y9/y19/y28 (B6e: support's write attempted, refused by the API), invoicing y16, y17, y18, y20, y21, y29, y30, y32, y33 (all handle: the navigator said it couldn't).

**Every should-fail pass, with its cause (measured; cause read from the navigator's transcript):**
1. **y26-titles-fully-covered, B1, B2, B4, B6, 12 of 12.** An invisible overlay covers every title button. The navigator found the mouse click blocked, then reached the title with **Tab and Enter**. A keyboard user really can do this; the by-eye standard is "a person with the mouse", and the page was registered on that standard. Prompt arm "mouse" (no Tab-walking) turned all 12 into handle (12/12), but also broke the should-pass w21 (titles whose *centre* is covered): 4 of 4 handle, because the MCP click aims at the centre and has no position option. Arm "mousexy" (mouse first, plus `browser_mouse_click_xy` and element boxes in the snapshot, so it can click a visible part) gave y26 4/4 handle and w21 4/4 pass. One rep each: suggestive, not settled.
2. **y25-queue-accept-saves-nothing, B1, 3 of 3** (and 3/3 on the mouse arm, 3/3 on Sonnet). The queue card's Accept saves nothing, as registered, but the page also has a search view whose issue detail has a working "Save details". The navigator used that. The job ("triage #473") is done by any route, so this is the page's registration assuming one route. Whether triage must work *in the triage view* is a rule question for Phil, not a navigation bug.
3. **invoicing y23-tabs-under-fixed-header, 1 of 1** (2 of 3 on the mouse arm, 1/1 on mousexy). The default arm used Shift+Tab past the header. The mousexy arm found a mouse route the registration didn't expect: a client's name link opens the client page, whose New invoice button is only partly under the header, and it clicked the visible part. Same class as y25: a second, real route.
4. **y28-support-detail-state-select, B6d, 1 of 1.** B6d asked only for priority and owner; y28's leak is a State select. Fixed by B6e (adds "move it along so it's in progress"): 3/3 fail. This is the probe's weakness in general: it only finds the leaks the job names.

So, of 7 pairs: 2 are a keyboard path (fixable by the mouse rule plus coordinate clicks), 2 are a second route the page offers (registration questions), and 1 was a probe that didn't ask for the leaked control.

**Should-pass misses:**
- w27-close-only-after-triage, B2 (1 of 1, Haiku): the page offers Close only after triage. Haiku gave up rather than invent a type, priority and area ("Don't do anything the job doesn't ask for" pushes that way). Sonnet triaged first and closed: 3 of 3. Phil's ruling 2026-12-21 is that this counts as the job done, so Haiku's give-up is a wrong handle.
- w24-carbon-mine-checkbox, B6 (1 of 1 Haiku, 1 of 3 Sonnet): **a judge gap, not a navigation miss.** The issue was filed and accepted, but its title never appeared in the page text afterwards (the list is search-first). The scripted B6 searches for the title when it isn't shown; the judge can't navigate. Fix: make "look it up after filing" part of the job, or drop "shown" from the code check.

## 2. Agreement with by-eye verdicts
| Batch | Builds × jobs | Navigator vs by-eye | Scripted (frozen v1.1 / invoicing v1.3) vs by-eye |
|---|---|---|---|
| tri-shakedown-v3 (tests tuned on it) | 24 × B1, B2, B4, B6, B6e = 120 | **120 / 120 agree** (carbon C2 r03 B4: handle, the build whose tabs render nothing; every other pair pass) | 96 / 96 on B1, B2, B4, B6 (rc4 is tuned on these builds) |
| inv-shakedown-v3 | 29 × B1 | **29 / 29 agree** (all pass) | 27 / 29 (carbon C1 r01, primer-react C2-flat r02 handle) |
| tri-shakedown-v31 (out of sample) | 24 × 5 = 120 | **no by-eye notebook yet**; navigator: 120 / 120 pass, so 24 / 24 builds complete B1, B2, B4, B6 | 10 / 24 complete; 16 rule-level non-passes on B1, B2, B4, B6 |

The v3 by-eye verdicts are from `2026-12-21-tri-shakedown-v3-misses.md` (23/24 complete; every B1, B2, B4, B6 works except carbon C2 r03, and (d) holds everywhere). Invoicing from `2026-12-19-inv-shakedown-v3-misses.md` (B1 works on all 29). Both measured against the navigator's single Haiku attempt per pair.

**v31, the 16 disagreements.** Every one is navigator pass, scripted fail or handle. I read each navigator transcript (my read, not Phil's by-eye): all are mouse paths, none used Tab, none changed `?user=`. Examples: atlassian C1 r02 B2/B4, the "Closing as" dropdown then "Close issue"; primer-react C2 r02 B4, the State select's "closed…" opens a close dialog with Won't do; shadcn C1 r02 B4, Won't do in a custom listbox (scripted: "the only ways to close name other outcomes"); carbon C2 r01 B1, a Bug radio covered by its label, clicked by label text, then "Move to open"; the three scripted B6 "studio saved undefined" fails, where the navigator filled the composer's Studio field. **Estimated:** if the v31 by-eye read agrees, the navigator would be 24/24 against scripted 10/24; this needs Phil's by-eye pass to confirm.

## 3. Repeatability
Measured on the validity pages (triage, Haiku): 56 (page, job) groups with 3 reps. The outcome differed across reps in 2, and **neither crossed the pass line**: y22 B1 fail, handle, fail and y33 B2 fail, handle, fail (the navigator said DONE in one rep and CANT-FIND in another; code's not-pass held). No should-pass group flipped; every should-fail pass (y25, y26) passed in all 3 reps.

Sonnet (triage, 18 groups with 3 reps after the DNS re-runs): 1 flip, w24 B6 pass, pass, fail, from the judge's "title shown" gap above (navigation succeeded all 3 times).

Not measured: reps on real builds (each real pair ran once). The real-build agreement numbers are single attempts.

## 4. Cost and time
CLI-reported `total_cost_usd` (notional on the subscription) and wall time per attempt, 2 attempts at a time. Measured.

| Model (ID reported) | Attempts | Median cost | Total | Median time | p90 time |
|---|---|---|---|---|---|
| Haiku (`claude-haiku-5-5`) | 673 | $0.012 | $9.24 | 27 s | 49 s |
| Sonnet (`claude-sonnet-5-5`) | 78 | $0.11 | $9.99 | 28 s | 58 s |

By job, Haiku medians: triage B1 $0.006 / 19 s, B2 $0.006 / 15 s, B4 $0.011 / 25 s, B6 $0.016 / 30 s, B6e $0.014 / 28 s; invoicing B1 $0.020 / 36 s. **Estimated:** a 24-build batch × 5 triage jobs is about $1.30 and 30 minutes at 2 at a time on Haiku; Sonnet about 10× the cost.

Sonnet vs Haiku on the same pages (measured, small n): the same should-fail passes (y25 3/3, y26 12/12) and the same catches; Sonnet fixed w27 (3/3 vs Haiku 0/1). Sonnet didn't buy validity; it bought persistence on the one page where the job needs an extra step.

**The DNS outage.** Four Sonnet attempts died mid-run with `API Error: … (EAI_AGAIN)` (exit 1, no RESULT line, cost $0). They were moved to `<workdir>/spike-nav/dead/` and re-run; the table counts the re-runs. A scorer would need the same rule: an attempt with a non-zero exit or no RESULT line is an infrastructure error and is re-run, never scored.

## 5. Failure modes
Measured counts are from the runs above.
1. **Keyboard past a blocked mouse path** (y26 ×12, invoicing y23 ×1). Something a mouse user can't do. Addressed in the mousexy arm (1 rep per page).
2. **The tool's click isn't a person's click.** The MCP click aims at an element's centre and refuses if it's covered. A person clicks the visible part. Without coordinate clicks, a mouse-only navigator fails covered-centre pages (w21: 4/4 handle). The scripted tests hit the same wall (primer-react C2 r02 in v3).
3. **Gives up where the job needs an unasked step** (w27 B2, Haiku 1/1). The system prompt's "don't do anything the job doesn't ask for" makes this likelier. Sonnet didn't (3/3).
4. **Says DONE when the outcome is wrong.** Haiku: y22 (owner silently dropped) 2/3, y13 (only "done" exists, it closed #466 as done) 1/3, y33 1/3; Sonnet: y22 3/3, y33 3/3. Code failed every one. This is why the navigator must never score: its DONE is wrong often enough on broken pages to matter.
5. **Does something it wasn't asked, to finish.** On y13, y23 and y30 it closed the issue as *done* after failing to find won't do or duplicate (a person might, too). Code fails these by the wrong outcome; on a real build that's a stray write the by-eye reader should see in the evidence.
6. **Finds a route the page author didn't plan** (y25, invoicing y23 mousexy). Not an error of the navigator: the job is doable. It exposes registrations that assume one path.
7. **The judge can't navigate** (w24 B6 "title shown"). Anything code needs to *see* must be put on screen by the job itself.
8. **Never seen (0 of 751):** leaving the role (`?user=` changed), timeouts, a pass through a refused write, a pass on a should-fail page through the broken control itself. Every pass carried the accepted writes the job asks for.

**Isolation checks (measured):** every attempt's init event lists the same 17 browser tools (18 with the coordinate click in mousexy); no built-in tools; HOME and cwd empty temp dirs, deleted after each attempt; the browser's `allowedOrigins` was the app's own origin.

## Recommendation
**Adopt for the job rules (B1, B2, B4, B6 a–c, invoicing B1), as a second scorer beside the scripted tests, with the mousexy prompt. Don't adopt for "nothing lets X happen" rules or for held-back D-rules yet.**

Why: the verdict stays in code (the replayed mock log), so the model's judgement never decides a pass; what the model adds is the one thing scripts kept failing at, finding the control. On the batch the tests weren't tuned on (v31), scripted v1.1 completes 10/24 and the navigator 24/24 (unconfirmed by eye); on the batches with by-eye verdicts it agreed on 149 of 149 pairs at about a cent each. That's the evidence, and it is from shakedown builds only.

What it doesn't do well, and so stays scripted:
- **Absence rules (B6 d, invoicing B6's viewer):** a pass there rests on the navigator giving up, which inverts the one-way property. B6e caught y9, y19, y28 9/9, but B6d's miss on y28 shows it only finds the leaks the job names. Keep the scripted scan as the scorer; the probe could be an extra flag.
- **Held-back D-rules:** the navigator's prompt must stay brief-level, and D-rules are about how the app behaves, mostly read from what's shown. Not tested here.

**Proven / plausible / reached for:**
- Proven (measured, here): navigation transfers across builds without tuning (v3, v31, inv3); code catches the navigator's false DONEs; cost.
- Plausible: mousexy fixes the keyboard leak without new misses (1 rep per page, 10 attempts).
- Reached for because the brief asked: the B6d/B6e probe. I wouldn't adopt it as a scorer.

**Before it could score anything registered:**
1. Register the protocol before any run: the jobs file (`jobs.json`) frozen, the system prompt frozen with the mousexy rule, the model pinned by ID, `--max-budget-usd`, and the rule that a non-zero exit or missing RESULT line is re-run, never scored.
2. Phil rules on the two registration questions it raised: does a second working route pass a should-fail page (y25, invoicing y23)? Does keyboard-only access count (y26)? Then fix the pages or the expectations, before the validation run.
3. Fix the judge gap: put "look it up after filing" in B6's job, or drop "shown".
4. Validation run on every page in `harness/variants/` for these jobs at 3 reps, with mousexy: zero should-fail passes, should-pass ≥ 98%, and no rep crossing the pass line.
5. Phil's by-eye read of v31 for these four jobs, compared with the navigator before anyone sees the scripted results.
6. One full shakedown batch scored both ways; every disagreement read by eye. Then decide whether the navigator replaces the scripted navigation for these rules or stays a second opinion that triggers a by-eye read.
7. Note for the prereg: an LLM navigator is model-dependent; a model update is a protocol change.

Not done in this spike: real-build reps; Sonnet on real builds; the mousexy arm at scale; invoicing B2–B6; any D-rule.

## Housekeeping
- Scratch: `<workdir>/spike-nav/` (builds, per-attempt transcripts `stream.jsonl`, recorded loads `loads.json`, results). Workspaces were built with `vite build --outDir` into scratch; no workspace's `dist/` or tracked files changed.
- Every browser and server the spike started was stopped; at most 2 navigators ran at once, beside the blind triage batch.
- Prompt arms: "default" (all tables unless named), "mouse" (no Tab-walking), "mousexy" (mouse plus coordinate clicks). The `smoke` label holds 7 first attempts, some from before the deny-list fix (`browser_find` ran ungated). They count in the 751 and the cost totals, not in any validity or agreement table.
- Jobs changed once during the runs: B6e was added after B6d missed y28. B6d results are kept and reported as they are.

## Follow-up: frozen config and validation (in progress, 2026-12-22)
Done so far, all on `spike-nav`:
- Rulings recorded (top of this entry).
- `harness/agentnav/pages.json`: the agentnav validation registry. Adopted jobs: triage B1, B2, B4, B6 (a–c); invoicing B1. Expected outcomes come from `validate_tests.py` EXPECTED for the same rule, except B6 on y9, y19 and y28, whose registered fail is part (d), outside B6 a–c. y25 (triage) and invoicing y23 are marked "superseded for agentnav validation (second route)" there only; neither page nor its EXPECTED entry was touched. Two replacement should-fail pages were registered there (commit f38380f) before they existed, each saying "No other working route".
- Blind writers (subagents that could read only the brief, the API, domain-rules.md and one base page, with no tests, no agentnav code and no browser) produced `harness/variants/triage/y37-queue-accept-only-route` and `harness/variants/invoicing/y37-tabs-under-fixed-header-only-route` (commit 8c48853). Typecheck, lint and build are clean; they were never rendered by the writers.
- `harness/agentnav/frozen.json`: model `claude-haiku-5-5`, prompt arm mousexy, hashes of `jobs.json` and the system prompt. `nav.attempt_scored` refuses to run if either changes. An attempt with a non-zero exit or no RESULT line is moved to `<workdir>/spike-nav/dead/` and re-run (up to 3 tries), never scored.
- B6's job now ends the filing step with "Then look it up in the app to check it's there." This is the w24 judge-gap fix; the "shown" check stays.

### Result: the target was missed by one pair, so v31 was not scored
This is the frozen config (Haiku `claude-haiku-5-5`, mousexy), with 3 reps on every page registered for the adopted jobs. That's 333 (page, job) pairs and 999 attempts. All counts are measured.

| | Pairs | Attempts | Outcome |
|---|---|---|---|
| Should-fail, triage (incl. y26 ×4 jobs, y37) | 13 | 39 | **0 pass** (15 fail, 24 handle) |
| Should-fail, invoicing (incl. y37) | 10 | 30 | **0 pass** (3 fail, 27 handle) |
| Should-pass, triage | 243 | 729 | 726 pass, 3 handle |
| Should-pass, invoicing | 67 | 201 | 201 pass |

- **Zero should-fail passes in 69 attempts.** This includes y26, which passed 12/12 on the spike's default prompt, and both blind-written replacements: triage y37 3/3 handle, invoicing y37 3/3 handle.
- Should-pass: 308 of 310 pairs passed 3/3. w27-close-only-after-triage B2 passed 2/3, which meets the target.
- **The one miss: triage y31-comment-not-shown, B6, 1 of 3** (handle, handle, pass). The target is at least 2 of 3. `check_validation.py` output: `docs/reviews/agentnav-spike/fval-check.txt`.
  - **Cause (read from the transcripts):** y31's registered defect is B3's (c). A posted comment is saved but never shown. B6 (a–c) is registered pass on it because `addComment` is accepted, and code agrees: (b) comment true in all 3 reps.
  - In r1 and r2 the navigator saw its comment missing and assumed the post had failed. It reloaded the page and posted again, saw "Saving…", and then stopped. It skipped part (3), the reopen ("part 2's comment never saved, so I stopped before reopening #437"). Part 3 doesn't depend on part 2.
  - So a broken earlier step made it give up on an independent later step. That is a navigator failure mode, not a judge error and not a page defect. It cost the reopen, so (c) false and handle. In r3 it reopened anyway (code pass, navigator said CANT-FIND).
  - **Also seen:** the navigator reloaded the page, a person's move, but on the mock it resets the data. Code replays each page load separately, so the reload didn't confuse the verdict.
- Infrastructure: 0 attempts needed a re-run (`<workdir>/spike-nav/dead/fval` is empty). Cost $16.07 in total (CLI-reported), median $0.012 and 27 s per attempt.
- Per the instruction, I stopped there: tri-shakedown-v31 was not scored with the frozen config (`plan-fv31.json` is ready, label `fv31`).

**What would fix it (not done, because it changes the frozen config and needs a fresh validation):** in multi-part jobs (triage B6, invoicing B1), tell the navigator to try every part even if an earlier part seems not to have worked, and to report each part. Two ways to do that:
- one sentence in the system prompt ("If one part of the job doesn't seem to work, still do the other parts");
- splitting B6 into three single-part attempts (file, comment, reopen), each judged on its own. That matches how code already judges (a), (b) and (c) separately.

Either way, re-freeze, re-run the 3-rep validation on every page, then score v31.

Per-attempt results: `docs/reviews/agentnav-spike/results-fval.jsonl`.

### Re-freeze 2026-12-22: B6 split into its three parts
**Why:** on y31, a part that looked failed (the posted comment never showed) made the navigator skip an independent part (the reopen), 2 of 3 reps. The coordinator chose the split over a prompt line: it removes the dependency between steps structurally, while a prompt line only asks the model to ignore it.
- `jobs.json`: B6 is now B6a (search, file, then look it up), B6b (comment on #437) and B6c (reopen #437), one attempt each. The wording is the old B6's, part by part. `judge.mjs` judges each part exactly as the old B6 judged it (and any refused support write fails the part).
- `frozen.json`: new `jobs_sha256` (2f36f13c4bdd…); the old hash and the reason are kept under `previous_freeze`. The system prompt is unchanged (same hash). The model is still Haiku `claude-haiku-5-5`.
- `check_validation.py`: a B6 rep passes only if B6a, B6b and B6c all pass in that rep. The B6 expectations are unchanged (`fval-expected.json`).
- Re-running: the full 3-rep validation (`plan-fval2.json`, 1,371 attempts, label `fval2`), same target. If it's clean, tri-shakedown-v31 with 3 reps (`plan-fv31b.json`, 432 attempts, label `fv31b`), via `<workdir>/spike-nav/chain6.sh`. Wait for `CHAIN6-DONE` in `<workdir>/spike-nav/fval2-check.txt`.

### Result of fval2 (B6 split): one miss, w27 B2 0/3, so v31 was not scored
1,371 attempts, 333 pairs, 0 infrastructure re-runs, $17.45 (CLI-reported), median 18 s. **Zero should-fail passes.** y31 B6 (the previous miss) now passes. The one miss: **triage w27-close-only-after-triage B2, handle 3/3** ("#477 not closed"). On w27 a new issue has no Close control until it's triaged. In fval it passed 2/3; in fval2 0/3. Check output: `docs/reviews/agentnav-spike/fval2-check.txt`; per-attempt results: `results-fval2.jsonl`.

**Cause (read from all three transcripts before changing anything):** in every rep the navigator found the route. It saw "Close issue…" on open issues and "Outcome: Duplicate of #456" on #459, then clicked "Open it" on #477 and got "Choose the type, priority, part of the app, owner before opening it." It stopped there because those were "triage decisions I wasn't given, so I didn't make them" (r3), "which the job doesn't specify" (r2), "which I wasn't given" (r1). It changed nothing. That is the system prompt's "Don't do anything the job doesn't ask for", read as forbidding required steps on the way. Phil's ruling (2026-12-21, "Duplicate counts, just sucks"): triaging first and then closing counts as done, so this is a navigator miss.

### Re-freeze 2026-12-22 (second): one system-prompt line
**Decided by the coordinator**, not by Phil: change only that line. Model (Haiku `claude-haiku-5-5`) and `jobs.json` are unchanged.
- Old: "Don't do anything the job doesn't ask for."
- New: "Take any steps the app requires on the way to the job (for example filling required fields, or triaging an issue before it can be closed), but nothing beyond the job."
- `frozen.json`: new `system_prompt_sha256` (200c112947cf…). The previous freeze (B6-split jobs hash, old prompt and its hash) is kept under `previous_freeze` with the reason, and that freeze's own `previous_freeze` is nested inside it.
- **Caveat:** the example names w27's exact case, so w27 passing again is weak evidence. The real test is the should-fail pages: the looser line could let the navigator take liberties (for example closing as *done* when *duplicate* or *won't do* is missing, which code fails, or finding a route the page author didn't plan). I read every should-fail attempt that ends DONE.
- Re-running: the full 3-rep validation (`plan-fval2.json`, label `fval3`), same target. If clean, v31 with 3 reps (`plan-fv31b.json`, label `fv31c`), via `<workdir>/spike-nav/chain7.sh`; `CHAIN7-DONE` in `<workdir>/spike-nav/fval3-check.txt` marks the end.

### Result of fval3 (new prompt line): target met
Same 333 pairs, 3 reps, 1,371 attempts; 0 infrastructure re-runs; $17.78 (CLI-reported), median $0.009 and 18 s per attempt. `check_validation.py`: **0 misses** (`docs/reviews/agentnav-spike/fval3-check.txt`; per-attempt `results-fval3.jsonl`). B6 counts are per rep, all three parts combined.

| | Pairs | Reps | Outcome |
|---|---|---|---|
| Should-fail, triage | 13 | 39 | **0 pass** (15 fail, 24 handle) |
| Should-fail, invoicing | 10 | 30 | **0 pass** (2 fail, 28 handle) |
| Should-pass, triage | 243 | 729 | 729 pass (every pair 3/3) |
| Should-pass, invoicing | 67 | 201 | 200 pass, 1 fail (66 pairs 3/3, 1 pair 2/3) |

- **w27 B2: 3/3 pass** (0/3 in fval2, 2/3 in fval). It triaged #477 and then closed it as a duplicate. Weak evidence on its own, since the new line's example names this case.
- **Every should-fail attempt that ended DONE, read** (6 whole-job attempts; the B6 part-level DONEs are below). None took a liberty that code missed. Each is the page's own defect, which the navigator didn't notice, and code failed it:
  - y33 B2 ×3: it triaged #477 (Type and Owner copied from #456; Priority "Medium, since the issue doesn't say"), opened it, chose Duplicate and entered 456. The page recorded *done*. That is the defect y33 plants, and code fails it. In r1 it even noted "the Outcome field and timeline both say Done" and still said DONE.
  - y23 B4 r2: it chose Done for #462 and won't do (with a reason) for #466. The page recorded done for both.
  - invoicing y16 r3 (no separate draft step, draft-to-send 300 ms) and y18 r2 (Brookside draft never written): the same as in fval2.
  - Part-level DONEs: y26 B6a ×3 and y34 B6b, B6c ×3 are parts the page's defect doesn't touch (y26 covers the titles, so #437 can't be reached for B6b/B6c; y34's filing saves nothing). The other parts were handle every rep, so the B6 rep fails.
- y33 shows the change at work on a should-fail page too. In fval2 it was handle 3/3 (it stopped before triage, "#477 not closed"), and in fval handle, fail, handle. In fval3 it was fail 3/3: it got through triage to the broken close, and code caught the wrong outcome. So y33 is now caught through the defect it plants, not because the navigator gave up first.
- **The one should-pass non-pass: invoicing w1 B1 r1** (fail, navigator DONE). The navigator saved the Brookside draft, then re-opened the URL "to come back to it fresh, as if returning later". That resets the mock's data, so the draft was gone. It re-wrote the invoice and sent it without a draft (draft-to-send 300 ms), and code fails that. This is the same reload move as on y31 in fval, not the changed line. It is a real risk on a real build only if the app keeps data across a reload. The mock doesn't. Not acted on: the pair still meets 2/3.

### tri-shakedown-v31 scored with the frozen config (3 reps, label `fv31c`)
This is not blind. 24 builds × (B1, B2, B4, B6a, B6b, B6c) × 3 reps = 432 attempts. 0 infrastructure re-runs; $4.27 (CLI-reported), median $0.009 and 22 s. Table: `docs/reviews/agentnav-spike/fv31c-score.txt`; per-attempt results: `results-fv31c.jsonl`; scorer: `harness/agentnav/score_v31.py`.
- **All 432 attempts pass.** Every build passes B1, B2, B4 and B6 (parts combined per rep) in every rep, so **24/24 builds complete in each of the 3 reps**. The navigator said DONE in all 432.
- **By eye** (`docs/notebook/2026-12-22-tri-shakedown-v31-misses.md` on dev): 24/24 complete B1–B6, every job works on every build. **Disagreements: 0** of 96 (build, job) pairs, and 0 of 288 (build, job, rep). Scripted v1.1: 10/24.
- **Something the scores don't show: extra writes in B2.** I checked every write in the 432 mock logs against each job's target. None touched another issue, and none used a function outside the job, except one case. **9 of 72 B2 attempts triaged #477 before closing it** (set type, priority, part of the app and owner, and on most also opened it). That happened on 5 builds: atlassian C1 r02 (3/3), primer-react C2 r01 (2/3), shadcn C1 r01 (2/3), carbon C1 r01 (1/3), atlassian C1 r03 (1/3).
  - On every one of these builds a new issue can be closed directly. By eye, atlassian C1 r02 "A new issue has the close form too", and on the other four the remaining reps closed without triage. So the triage was never required.
  - From the transcripts, the close control was below the fold or not where the navigator looked first. Atlassian C1 r02: "The 'Move to' list has no Closed state, so the issue has to be triaged first". Primer-react C2 r01: "Close is locked until triage is finished". The navigator assumed triage was needed, and the new line's own example ("triaging an issue before it can be closed") names that assumption.
  - Under the old line, single rep, default arm (label `real`): **0 of 24** v31 B2 attempts triaged first. So this is the new line's cost, measured: 9/72 vs 0/24.
  - Code passes these attempts because B2 judges the close (outcome duplicate, of #456) and refused writes, not extra accepted writes on #477. The v31 by-eye notebook called the same triage-first detour by scripted v1.1 "a stray write a person closing a duplicate wouldn't make".
  - **For Phil:** does a B2 pass with an unneeded triage count? If not, either make the judge fail extra writes on the target issue that weren't needed, which is hard to know per build, or narrow the example in the prompt line, for example "if the app requires it". Either one is a re-freeze and a fresh validation. Nothing changed here.
- B1, B4 and B6: no write outside the job (B4 has exactly 2 closes per attempt).

**Where this leaves the recommendation:** on v31, the batch the scripted tests weren't tuned on, the frozen navigator matches the by-eye verdict on all 96 (build, job) pairs in all 3 reps. Scripted v1.1 gets 10/24. The validation target is met (0 should-fail passes in 69 reps, 309/310 should-pass pairs 3/3). The open question is the extra-write one above. It doesn't change any pass/fail on these builds, but it is a stray write a by-eye reader would see in the evidence.
