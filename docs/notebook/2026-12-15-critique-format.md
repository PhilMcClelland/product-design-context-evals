# 2026-12-15: Task-based critique replaces the overall-only pair rating (pre-registration change)

## Why
After the pilot, Phil said the signal felt weak. The pages all "roughly supported the case", so he leaned on general UI vibes. Some builds put every job on one page, while others used mode toggles, and stills of the two weren't comparable (`2026-12-15-pilot-pairs-results.md`: a count mode in 45/45 semantics builds against about a third of the others). Phil's proposal, adopted with amendments: present each design the way a critique does, with the goal as a narrative and the screens the person would actually use to reach it.

## The format (`harness/critique_pairs.py`, captures from `screenshot.mjs --walkthrough`)
- **Jobs and narratives:** the brief's four jobs, in the brief's order, each opening with its narrative in **the brief's words only**. Semantics vocabulary would make the critique a compliance check, the circularity found in the judge.
- **Paths, both sides:** each build's path for each job, side by side.
  - **Steps come from the harness**, never curated: every control the scripted path pressed, framed just before the press with the control boxed in red, then the result.
  - **Abandoned attempts are dropped,** because steps reset whenever the path reloads.
  - **Every architecture is shown faithfully:** an all-in-one page shows fewer steps, and a mode-based page shows the switch.
- **Answers:** a pick per job (left / can't separate / right) plus a strength (slight / clear / strong) and a note; then an overall pick with its strength and reason.

## Pre-registration change (before any full-grid build exists)
- **H3 and H3b measure:** the **overall pick made after walking the four jobs** replaces the overall-only pick. Ties ("can't separate") are allowed and dropped, as the score-sheet's binomial rule already says.
- **Per-job picks are secondary.** They explain the overall pick and are reported with no decision rule, which avoids four chances at a false positive.
- **Strength** is reported, not used in the decision rule.
- **The pairwise AI judge answers the same five questions** on the same captures (to build; it uses rubric v1.2 draft rule 6, credit only for jobs the brief names).
- **The pair count is set after timing.** A full critique is slower than a single overall pick. 150 pairs at about 2–3 minutes each is 5–8 hours, so rating is split into sittings of about 20 pairs. The H3 threshold is recomputed if the count changes.

## Dry run (test-page variants, not blind-sensitive)
- **Phil: "much clearer this time."** One practice pair was saved (`<workdir>/_demo/critique-demo.jsonl`; the others were lost to a bug, now fixed, where practice answers weren't kept).
  - Per-job verdicts differed: count strong, typo slight, lookup slight, orders tie. That's the resolution the overall-only pick lacked.
  - The orders tie was correct: both variants share the same reorder code ("they're the same, aren't they?").
- **His count note** ("pairing the input with the value it modifies means less cross-checking") reaches semantics rule S7 on usability grounds alone.
- **Biggest UI failure, per Phil: a count/mode button placed beside the search bar,** where it reads as a search action. This is the second time (pilot P04: "lookup and count look like buttons on the search field"). It only arises where a mode exists, and every semantics build has one. The semantics say *that* there's a counting mode, not *where its switch goes*.
- **Correction (Phil): this is component semantics, not product semantics.** There are three layers:
  - *Product semantics* (C2) decide *what* the page needs: counting is distinct from lookup, so there's a mode.
  - *Component semantics* decide *how* that need is expressed: a view switch is tabs or navigation, while a button is an action on what's next to it.
  - *The library* supplies the parts.
  The failure is in the middle layer, and it would happen in any domain. Arguably that layer is the design system's job (usage guidance; C1). So the rule belongs in a component-usage layer, either the system's docs or a thin "component roles" section design-memory supplies when a system lacks one. It does **not** belong in the product semantics.

## Mode-control probe (`harness/mode_controls.mjs` → `results/2026-12-13-pilot/mode-controls.json`)
This covers the 59 pilot builds that gate counting behind a control. "Beside the search" means on the same row and within 120 px: a heuristic, not checked by eye.
- **Almost never a tab: 4 of 59.** The other 55 are buttons, some with `aria-pressed`. The most common label is "Start count", in 33 builds. This holds across every system and condition: no system's docs steered the builder to Tabs for a view switch.
- **Beside the search: 16 of 45 semantics builds (36%) vs 1 of 14 others (7%).**
  - By system, within the semantics arms: primer-react 8/15, primer-tokens-html 6/15, shadcn 2/15. shadcn's semantics builds mostly put the switch apart from the search.
- **Reading:** the product semantics create the need for a mode. The builder expresses it as an *action* ("Start count") rather than a *view*, and often places it in the list's toolbar beside the search. That's Phil's failure. Nothing at the component layer prevents it: not the system docs, and not design-memory.
- **For the full grid:** record the mode control's role and placement for every build (this probe, run automatically). Treat component semantics as a layer to watch in invoicing. Not a new arm yet.
- **Timing isn't measured yet.** The recorded 53 s started when a restored page loaded. A clean timed pair is needed before the pair count is fixed.
