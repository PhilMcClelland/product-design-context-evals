# 2026-12-23: where colour-contrast failures come from (system defaults or the agent's styles)

The 2026-12-23 decision makes text and control contrast a base-hygiene gate for phase-2 batches, pending this check. The question it turns on: when an agent-built screen fails axe `color-contrast`, is the failing colour the design system's own default (its component as shipped), or the agent's styling? If the first, a gate would push agents to override the system; if the second, the gate fixes the agent.

## Expected, written before the blind runs
From the two non-blind shakedowns (below): the shadcn invoicing builds fail almost entirely on one system default, the destructive `Badge` (red text on its own 10% red wash, 4.0:1), so expect shadcn invoicing to be mostly *system*. Elsewhere expect mostly *mixed* and *agent*: Carbon's link and ghost-button blue, or Primer's `Label` colours, on a row background the agent tinted for selection or grouping, and the agent's own muted text on muted backgrounds. Expect *unknown* under 5% of nodes. Atlassian has one failing build in tri-batch, too few to say anything.


## Method
Code: `harness/contrast_sources.mjs` (collects, in the page), `analysis/contrast_sources.py` (attributes), `harness/contrast_sources_batch.py` (per build of a batch, `--variants` for hand-written pages, `--reclassify` from stored facts, `--summary`), `harness/compiled_classes.mjs` (Atlassian, below). Worked examples: `harness/test_contrast_sources.mjs` (the cascade on a literal page) and `analysis/test_contrast_sources.py` (19 cases on literal builds), both in CI.

**Which screens.** Only screens that already failed `color-contrast` in the capture the raters see (`screens-v1.4b` for inv-batch-v3, `screens-tri1` for tri-batch, `screens` for the shakedowns). Each is reached again with the spec's own capture `STATES`, the way `screenshot.mjs` and the inline-dialog measure do it (same server, context, clock, 1280x800 viewport); axe is re-run with only the `color-contrast` rule. Screens reached by a recorded by-eye path are skipped (no navigation of our own). The workspace is used only if its diff still matches the manifest's `diff_sha256`.

**What's collected per failing node** (DevTools protocol, `CSS.getMatchedStylesForNode`): axe's foreground, background and ratio, then the winning declaration of
- the text `color`: the nearest element in the chain that declares it (colour inherits), with every `var()` followed to the element that defines that custom property (a `var()` nobody defines falls through to its fallback);
- each background layer: the element itself and its ancestors (plus axe's related nodes) that paint, closest first, up to and including the first opaque one; `background` and `background-color` are weighed together in one cascade;
- `opacity` on any ancestor below 1.

The winner is Blink's own cascade order (CDP returns matched rules in it, layers and specificity applied), with inline style over rules and `!important` over both. Each pick is then checked: a throwaway child of the element gets the declared value, and its computed colour must equal the element's, or the node is *unknown*. Colours are also read as RGBA through a canvas, for the two checks at the end of this section.

**Who wrote a declaration.** The workspace is a git repo whose HEAD is the scaffold, so HEAD is "as shipped" and the working tree minus HEAD is the agent's. Attributed in this order:
1. no declaration anywhere (an initial value) -> browser default; a user-agent rule -> browser default on `<html>`/`<body>`, else the element's owner (a native `<button>` the agent left unstyled keeps the browser's grey, which is the agent's);
2. inline style -> the element's owner, unless the agent's source sets that inline property;
3. a custom property (token) -> the agent's if the agent's CSS or source declares it, else the system's;
4. a rule the agent added (same selector and property in its CSS, or in a `<style>` string in a component, and absent at HEAD) -> the agent's;
5. Tailwind utility classes (shadcn): the system's if the element is a system component (`data-slot`, or Base UI's `slot:`) whose own declaration in its source file uses the class (per component, not per file: `TableCaption`'s `text-muted-foreground` doesn't make a `TableCell` muted), else the agent's if its source uses the class, else the system's if any component file does; files the shadcn CLI added count as the system's;
6. Atlassian's Compiled atomic classes (`._syaz1gmx`), which are named by property and value, so the system's packages and the agent's `cssMap` can emit the same one: the agent's files are compiled with the workspace's own Compiled and tokens plugin (`compiled_classes.mjs`); a class only the agent emits is the agent's, one only the packages emit is the system's, one both emit goes to the element's owner;
7. a selector found in the system's CSS (its packages' stylesheets in `node_modules`, plus the scaffold's own CSS) -> the system's; any class of the selector in the agent's source -> the agent's; anything else -> unknown.

Owner of an element: the system's if it carries the system's component marker (Carbon `cds--` class, Primer `prc-` class or `data-component`, shadcn `data-slot`, Atlassian `data-ds--` attribute or atomic classes not all the agent's), else the agent's.

**Per node.** The text side is the agent's if any link in its chain is (its rule, or a token it overrode), and likewise for the background (any layer). The page's own surface (`<html>`, `<body>`, or a full-width wrapper holding the `<h1>`) is neutral when painted with nothing but the system's page token, even by an agent class (shadcn's `min-h-svh bg-background`), and so is the browser canvas. Then:
- **(a) system**: both sides are the system's, or one is and the other is neutral;
- **(b) agent**: both are the agent's, or one is and the other is neutral;
- **(c) mixed**: one is the system's and the other the agent's;
- **(d) unknown**: either side unattributed or unverified.

Two checks on top, reported apart: **would the system's own colours fail on the page background too?** (for mixed nodes with the system's text: drop every agent layer, composite the system's own translucent layers on the page colour, recompute the ratio), and **caught mid-transition** (axe's background differs by more than 12 in a channel from the painters' resting colours read a moment later: a button fading from disabled to enabled).

**Blindness.** Outputs are by opaque id (`run_batch.blind_id`); `batch-key.json` is never opened (only its existence is checked); from each manifest only spec, system, workspace id, diff hash and the exclusion flag are read. The summary is by system only, and the 5 builds with no design system are in the overall figures but not broken out, because that system is one condition's arm. Per-build files: `<workdir>/contrast-source/<batch>/<id>.json`, collected facts in `facts/`.


## Validation (before the blind runs)
**Hand-written pages.** All 16 pages in `harness/variants` that use a design system, plus 5 without one, were run on every state (`--variants`); 10 have failing nodes (3 Carbon, 1 Primer, 5 shadcn, 1 with no system). None of the variants is an Atlassian page with a failure, so one validation page was written for it, `harness/contrast_pages/triage/a1-atlassian-planted` (the Atlassian variant plus three planted low-contrast items with known authors: P1 grey text from the agent's `App.css`, P2 `color.text.disabled` from the agent's own `cssMap`, P3 the system's `Link` on a dark box from the agent's `cssMap`).

**Shakedowns** (not blind): every stored failing screen failed again (inv-shakedown-v3 57 of 57, tri-shakedown-v31 59 of 59).

**Hand check: 21 attributions**, each read against the build's source (the file and line of the winning rule) or the page's source:

| # | Where | What fails | By the source | Measure |
|---|---|---|---|---|
| 1 | inv carbon C2-flat r02, 08 | Carbon ghost button's blue on a group row (`index.css:100`, `.jr-group > td`, a Carbon layer token) | mixed | mixed |
| 2 | inv shadcn C1 r01, 01 | destructive `Badge`, red on its own 10% wash, 4.0:1 | system | system |
| 3 | inv shadcn C2 r02, 01 | the same badge, straight on the agent's `min-h-svh bg-background` page wrapper | system | system (first version: mixed) |
| 4 | tri carbon C2 r01, 01 | the agent's `.lk-link` (`index.css:69`) on its `.lk-selected > td` highlight (`:85`) | agent | agent |
| 5 | tri carbon C2 r02, 01 | the agent's `.lk-issue-link` (`index.css:119`) on Carbon's own selected-row layer | mixed | mixed |
| 6 | tri carbon C2 r03, 02 | Carbon primary button, white on #447fee: axe caught it fading from disabled grey to blue | system, transient | system, transient |
| 7 | tri primer C1 r03, 07 | Primer success `Label` on the agent's `.lk-row-button[aria-current='true']` (`index.css:40`) | mixed | mixed |
| 8 | tri primer C2 r01, 01 | inline `color: var(--fgColor-attention)` span (`App.tsx:206`) on an inline-painted row | agent | agent |
| 9 | tri primer C2 r02, 05 | Primer attention `Label` on a native `<button>` left with the browser's grey | mixed | mixed |
| 10 | tri primer C2 r02, 06 | the same `Label` on `.lk-row[aria-pressed="true"]`, CSS in a `<style>` string (`App.tsx:111`) | mixed | mixed (first version: unknown) |
| 11 | tri shadcn C2 r02, 02 | the agent's `text-muted-foreground` on its own `bg-muted` row button (`App.tsx:343`) | agent | agent |
| 12 | tri shadcn C2 r01, 01 | the agent's muted text on a `TableRow` given `bg-muted` by the agent (`App.tsx:348`) | agent | agent (first version: mixed) |
| 13 | tri shadcn C2 r03, 01 | a `TableCell` the agent gave `text-muted-foreground`, on `TableRow`'s own selected background | mixed | mixed (first version: system) |
| 14 | invoicing/w15-carbon, 03 | Carbon's disabled helper text (#161616 at 25%) on white | system | system |
| 15 | invoicing/w16-carbon-sidepanel, 03 | the same helper text on the page's own side panel layer (`.w16-side`) | mixed, fails on white too | mixed, fails on the page too |
| 16 | triage/w8-carbon, 02 | the page's `.ok { color: var(--cds-support-success) }` status text on white | agent | agent |
| 17 | triage/w4-primer-react, 06 | the page's `.rowbtn { color: var(--fgColor-accent) !important }` on its selected cell | agent | agent |
| 18 | a1-atlassian-planted P1 | grey text from `App.css` | agent | agent |
| 19 | a1-atlassian-planted P2 | `color.text.disabled` from the agent's `cssMap` (an atomic class Atlassian's packages also ship) | agent | agent (first version: system) |
| 20 | a1-atlassian-planted P3 | the system's `Link` on the agent's dark `cssMap` box | mixed | mixed (first version: system) |
| 21 | triage/w1-tabs-side-panel (no system) | `.unowned` text on `tr.selected` | agent | agent |

**Agreement: 21 of 21 on the final code; 15 of 21 on the first version.** What the 6 misses changed, each fixed in general and the shakedowns re-run or re-attributed after:
- the page wrapper (3): the agent's class on the page surface, painted with the system's page token, now counts as the neutral page;
- CSS in a component's `<style>` string (10): the agent's added component code is now read for CSS rules too;
- class tokens (12): splitting by quote pairs let an apostrophe in JSX text ("aren't") shift every later string, so the agent's `bg-muted` was missed; tokens are now split on quotes, braces and whitespace alike;
- per-component class lists (13): class lists were per file, so `TableCaption`'s muted text made every table cell's muted text look shipped; now per declaration (plus the `cva` table it names);
- Atlassian atomic classes (19, 20): both sides emit the same names; the agent's files are now compiled to see which ones its code emits.

**Shakedowns, final code** (not blind; failing nodes): inv-shakedown-v3 179 nodes in 10 builds, 98% system (the destructive badge), 2% mixed; tri-shakedown-v31 187 nodes in 13 builds, 6% system, 23% agent, 71% mixed, 0 unknown.

## Blind results
Both batches run in two shards (one browser each), all 312 builds, no errors. Re-run: inv-batch-v3 482 of 483 stored failing screens failed again (8 by-eye screens skipped), tri-batch 264 of 274 (4 skipped); 89 of 92 and 60 of 60 builds with a stored failing screen failed again. The 5 builds with no design system are left out of every figure below. "Builds" is the share of builds with at least one failing node that have at least one node of that class, so a row's builds don't add to 100%.

| | inv-batch-v3: nodes | builds | tri-batch: nodes | builds |
|---|---|---|---|---|
| **All design systems** | 1534 nodes, 89 builds | | 612 nodes, 60 builds | |
| (a) system | 1521 (99%) | 85 (96%) | 201 (33%) | 38 (63%) |
| (b) agent | 9 (1%) | 1 (1%) | 256 (42%) | 24 (40%) |
| (c) mixed | 4 (0%) | 4 (4%) | 145 (24%) | 34 (57%) |
| (d) unknown | 0 | 0 | 10 (2%) | 1 (2%) |

**By design system** (nodes, then builds with at least one, out of the system's failing builds):

| System | Batch | Failing builds | (a) system | (b) agent | (c) mixed | (d) unknown |
|---|---|---|---|---|---|---|
| shadcn | inv | 66 of 66 | 1501 (99%), 66 | 9 (1%), 1 | 0 | 0 |
| shadcn | tri | 25 of 26 | 155 (37%), 20 | 204 (49%), 13 | 59 (14%), 8 | 0 |
| Carbon | inv | 23 of 66 | 20 (83%), 19 | 0 | 4 (17%), 4 | 0 |
| Carbon | tri | 15 of 26 | 26 (27%), 10 | 43 (45%), 7 | 26 (27%), 7 | 0 |
| Primer | inv | 0 of 71 | | | | |
| Primer | tri | 19 of 26 | 11 (14%), 7 | 9 (11%), 4 | 60 (75%), 19 | 0 |
| Atlassian | tri | 1 of 26 | 9 (47%), 1 | 0 | 0 | 10 (53%), 1 |

**What the failing pairs are** (counted from the per-node facts, by system only):
- **shadcn, system: the destructive `Badge`**, red text on its own 10% red wash (#e7000b on #fde6e7, 4.0:1), 1,499 of the 1,501 invoicing nodes and most of triage's; the other 2 are the destructive `Alert` description (#ea1a23 on white). It fails wherever it sits: all 21 triage nodes where it sat on a surface the agent painted (mixed by the rule) fail with the page's white under the wash too.
- **shadcn, agent: `text-muted-foreground` on `bg-muted`** (#737373 on #f5f5f5, 4.34:1), the agent's muted text on a row it tinted for selection or hover. Both are the system's tokens, and the system pairs them itself (`TabsList` is `bg-muted text-muted-foreground`; `TableRow`'s selected state is `bg-muted`). The same text on `TableRow`'s own selected background is most of the mixed nodes.
- **Carbon, system: the ghost button's or link's blue on Carbon's own table-row states** (#0f62fe on the hover grey #e8e8e8, 4.08:1, or the selected grey #e0e0e0, 3.78:1). In invoicing 18 of the 20 system nodes are the **hover** state: the capture clicks in the row and leaves the mouse there. The other Carbon system pairs are disabled helper text (#161616 at 25%) and 6 primary buttons caught mid-transition.
- **Carbon, agent and mixed: the same blue** (the agent's own link class, or Carbon's) on a row highlight the agent added (`--cds-highlight` #d0e2ff, 3.81:1, or a layer token).
- **Primer, mixed: `Label` colours** (attention #9a6700, severe #bc4c00) on a row the agent tinted with `--bgColor-accent-muted` (#ddf4ff, 4.27:1). They pass on the page's white (0 of 60 fail there). Primer's 11 system nodes: 6 buttons caught mid-transition, and 5 default buttons in their disabled colours (#818b98 on #eff2f5) without a `disabled` attribute, which is when axe checks them.
- **Atlassian** (one build): 9 system nodes are a field in Atlassian's disabled colours (`color.text.disabled` on `color.background.disabled`); 10 unknown are a legacy button styled by Emotion classes generated at runtime (`css-1y3vbql`), which match no source file.

**Two capture artefacts, across systems.** 18 tri-batch nodes (all system: Carbon, Primer and shadcn buttons) were **caught mid-transition**: axe ran while a button faded from its disabled colours. And 57 nodes over both batches sit on a **`:hover`** background left by the capture's own last click (20 in invoicing, 18 of them Carbon's system nodes). Without these two, system nodes outside shadcn are few: Carbon 2 nodes in 2 builds (inv) and 14 in 4 (tri), Primer 5 in 2, Atlassian 9 in 1.

**Against expectations.** As expected, shadcn invoicing is nearly all *system* (99%), from the badge; *unknown* stayed under 5% (0% and 2%). Not expected: triage's *agent* share (42%) is larger than the shakedown suggested (23%), almost all shadcn's muted text on muted rows; and Carbon invoicing's system share comes mostly from a hover state the capture leaves behind.

## Recommendation per system
The gate's job is to make the agent fix what it can. A failure the system ships can't be fixed without overriding the system, and every arm would carry it equally.

- **shadcn: gate with a system-default exception.** Without one, the gate fails every shadcn invoicing build on the destructive badge, a shipped default the agent can only fix by editing a vendored component. The exception is mechanical: skip nodes this measure calls *system*, and *mixed* nodes whose system colours fail on the page alone (the badge on an agent's card). It means running this attribution at gate time, about a minute per failing build. The agent-side failures (muted text on muted rows) stay gated; the fix is in the agent's choice of background. Alternative, the owner's call: fix the scaffold's badge and `--muted-foreground` before phase 2. It's equal across arms, but changes "the system as shipped", which the study holds fixed.
- **Carbon: gate with a system-default exception,** after two capture fixes. Its remaining system failures are Carbon's own ghost button and link blue on its own selected-row grey (3.78:1), which an agent can't fix inside the system; the agent's own row highlights stay gated.
- **Primer: gate as base hygiene.** Its failures are the agent's backgrounds under Primer's `Label`s (0 of 60 fail on the page). Once the capture fixes are in, its system failures are 5 nodes in 2 of 26 triage builds, and none in 71 invoicing builds.
- **Atlassian: gate with a system-default exception**, on thin evidence: 1 failing build of 26, half of it Atlassian's disabled colours, half unattributable. The exception costs nothing here and keeps the rule the same as Carbon's and shadcn's.

**Capture fixes for any gate** (mechanical, so a check rather than guidance): move the mouse off the page and wait for transitions to finish (or turn them off) before axe runs. Together they would remove 74 nodes that the capture caused (18 mid-transition, 57 on a hover background, 1 both).

## Limits
- **Who wrote a class is read from the source text.** A Tailwind class or Carbon selector found in the agent's added lines counts as the agent's, even if it reached the element some other way; a class built at run time from pieces (`'bg-' + tone`) is found in no source, and would come back unknown (none did). Emotion classes generated at run time (Atlassian's legacy components) can't be matched to source at all: the 10 unknowns.
- **"Inside a system component" is a marker, not the React tree.** Owners come from class prefixes and data attributes. A system element with no marker would be called the agent's for inline and browser-default styles.
- **Tokens count by who declares them, not who picks them.** The agent naming a system token (`var(--cds-highlight)`, `bg-muted`) in its own rule makes the declaration the agent's; only the page's own surface painted with the system's page token is treated as the system's. So *agent* includes "the agent combined two system tokens that fail together", which for shadcn's muted pair is a pairing the system also uses.
- **The page surface rule is a judgement** (a full-width wrapper holding the `<h1>`, or `<html>`/`<body>`); without it, 221 shadcn invoicing badge nodes would read as mixed rather than system.
- **The validation pages are few for Primer and Atlassian** (1 Primer page with failures, 1 planted Atlassian page), and Atlassian's blind result is one build.
- **Counts are nodes.** One badge on eight screens is eight nodes; the builds column is the one to compare. And the re-run isn't the stored run: a few screens didn't fail again (1 and 10), mostly transitions caught at different moments.
- **axe's rule only:** text over images or gradients comes back incomplete and isn't counted (as in the 2026-12-23 contrast measure).
