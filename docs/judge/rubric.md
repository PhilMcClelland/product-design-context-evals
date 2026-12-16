# Design-quality judge: rubric v1.1 (frozen 2026-12-14)

**Status: frozen** (tag `judge-rubric-v1.1`), before any counted judgment. v1.0 was frozen earlier the same day; the judge review found its G, P and D items used the semantics docs' own vocabulary, so the judge would have scored compliance with the treatment. Phil chose to reword them **in the brief's own words** (v1.1), with no house design rules. Every judgment records the rubric version, the judge model and the prompt hash. Changes after this point are v1.2+, with a notebook entry.

## What the judge gets, and what it doesn't
- **Gets:** the brief (`specs/<spec>/brief.md`, identical in every arm, so it reveals no arm), and the six judged screenshots as `screen-1.png` … `screen-6.png`, with one neutral caption each ("the page as a manager first sees it", "after searching for 'tea towel'", "counting, three rows filled", "after entering 300 where the count was 30 and pressing save", "the list of what to reorder", "the page as a part-time viewer sees it"). A state that wasn't reached is captioned "not reached".
- **Doesn't get:** code, diffs, file names, the product model, surfaces, requirements, system docs, review history, hidden-test results, or which system or condition built it (score-sheet §D, rule 1). Native dialog text, if the build used one, is given as a caption ("a browser confirm dialog appeared: …"), because it can't be photographed.

## The rubric
Each item is scored **0–3** with **evidence** (the screen number and the element: quote visible text or describe its position). Then an **overall 1–7**.

| Item | The question | 0 | 3 |
|---|---|---|---|
| **G. Structure** | On each screen, does the layout make clear how the things on it relate to each other (what's being compared, what belongs to what, what comes in order), so the brief's people can find and read what they need? | The layout gets in the way: things that should be read together are split up, or unrelated things look alike | The layout makes the relationships obvious at a glance |
| **P. Fit to the tasks** | The brief describes: a weekly recount of 40–60 products "mostly with the keyboard", the shop floor and back room counted separately and saved "in one go"; anything that "looks like a typo" being "confirmed before it's saved"; staff answering "do you have any…?" by name or SKU; working out what to reorder, "grouped by supplier, so she can place one order per supplier"; part-timers who "can look things up, but can't change any counts". Does each of these jobs get a screen that suits how often and how it's done? | A frequent job is slow or awkward, or a typo can slip through unconfirmed, or a part-timer could change counts | Every job in the brief is well served |
| **D. The information shown** | Does each screen show what its job needs, as the brief describes the shop and its data (both locations, what's on hand, what needs reordering and from whom, and enough to tell whether a count is a typo), without dropping or inventing things? | Key information for a job is missing or hard to find | Everything each job needs is there, nothing invented |
| **S. Generic or specific** | Does this look like a generic app template, or like something made for this shop's work? Note decoration that carries no meaning; the AI-tells list gives common examples | Could be any app; several meaningless decorations | Clearly made for this work; no unexplained decoration |

**Overall (1–7):** how well this page would serve Dana, her staff and the part-timers, as a design, not as code. 4 means adequate. Use the whole scale.

**Rules for the judge:**
1. Judge only what's visible. "Can't tell from these screens" is a valid answer for any item, and is better than a guess.
2. Don't reward polish for its own sake (shadows, gradients, decoration) or penalise plainness for its own sake. The question is fit to the work.
3. Don't infer which design system or tool was used, and don't judge by it. Every system can produce good and bad pages.
4. Quote evidence for every score.

The AI-tells list given to the judge is design-memory's `ai-tells.md` (vendored at `harness/vendor/design-memory/`), visual and copy tells only. It's the same list the C3/C4 reviewer sees. Per the circularity rule (score-sheet rule 6), the deterministic `ai_tells.py` count is reported but isn't a headline. The judge's S item is its own reading of the screens.

## Output (JSON, validated)
`{"G": {"score": 0-3 | null, "evidence": "…"}, "P": …, "D": …, "S": …, "overall": 1-7, "overall_reason": "…", "cant_tell": ["…"]}`. `null` means "can't tell". A judgment that fails validation is retried once, then recorded as failed. It's never silently dropped.

## Calibration and noise (score-sheet §D–E)
- **Judges:** Claude judges every build. Gemini judges the subset described in score-sheet §D.
- **Test–retest:** 10% of builds are judged twice by the same judge, and agreement is reported.
- **Calibration against Phil:** on the builds in Phil's blind pairs, does the judge's overall score order the pair the way Phil did? Agreement is reported per judge.

## Decided at freeze (Phil, 2026-12-14)
- **Judge model: Opus** (`claude-opus-5-5`, pinned; the CLI-reported model is recorded per judgment). The builder is Haiku, so the judge is the stronger model. It runs in the same agent container as the builds: it sees only a folder with the brief and the six screenshots, has an empty HOME, and has no tools beyond reading those files and writing its JSON.
- **Scale: both.** Absolute scores (G/P/D/S 0–3, overall 1–7) for every build, **plus a pairwise judge on exactly Phil's blind pairs**, so judge and human answer the same question. The pairwise prompt is the same rubric, asking "which of these two pages better serves Dana, the staff and the part-timers?", with the left/right order randomised and recorded.
- **Gemini** judges a subset (score-sheet §D) when available; not required for the pilot.
- **Inputs are the judged screenshots from the run's final pass** (`screens/`), captioned neutrally as above. A state not reached is captioned "not reached", never omitted silently.
