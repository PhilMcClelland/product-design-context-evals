# Yesenia Perez-Cruz, *Beyond Consistency* (Substack): every post, read in full

Notes taken 2026-12-15. Source: https://yeseniaperezcruz.substack.com/

**How the post list was established.** Three independent sources agree on **six posts**, all `audience: everyone` (none paywalled):
- the archive API (`/api/v1/archive?sort=new`) and posts API (`/api/v1/posts`): 6 posts;
- `/sitemap.xml`: the same 6 slugs plus `/archive` and `/about`;
- `/feed` (RSS): the same 6 items, each with full `content:encoded` text. Word counts match the API's `wordcount` field, so the feed carries the whole post.

Each post page was also fetched (HTTP 200) to confirm it's public. Images were read from the feed's captions. Five images in "The plateau of sad gray icons" were downloaded and looked at; the rest are described from their captions and surrounding text and marked so. Nothing was unfetchable. One embed, a tweet in the 2023 post, isn't in the feed text; its text was recovered from the page's `twitter-embed` attributes.

**Every post is relevant**, so there are no skipped titles. All six are about design systems, AI and design systems, product semantics, density, components, Polaris, or systems leadership.

All quotes below are verbatim from the posts and attributed to Yesenia Perez-Cruz unless marked otherwise. "Skill" means `skills/product-design-context` (SKILL.md and `references/philosophy.md`, `references/grammar-and-phase.md`). "The experiment" means this repo (README, notebook, score sheet, judge rubric, `specs/*/semantics`).

---

## Part 1. Catalogue (newest first)

### 1. "Has your product outgrown its floor plan?" (2026-09-24)
https://yeseniaperezcruz.substack.com/p/has-your-product-outgrown-its-floor · ~1,400 words, 6 images

**Argument.** Consistent building blocks solve only half of the drift problem. Products also need a *floor plan*: "how a product's structure, information architecture, and spatial UI elements work together to help users make sense of the product and the scope of their actions." A clear floor plan has two properties: "The interface represents how the product actually works, clearly and consistently" and "The weight of the interface accurately reflects the weight of the interaction." Navigation patterns carry spatial promises: "Tabs suggest lateral movement between peer views. Items grouped in a side navigation look like rooms in the same hallway." When products grow, new concepts get "pushed into modals and overlays because there's nowhere else for them to go."

At Shopify, overlays "can speed up shipping, but they can also misrepresent an action's scope", which is "one reason we eventually deprecated the Polaris Sheet component." Polaris then flipped the spatial layers so "work surfaces could now act like portable windows, with the global frame always underneath." She advises doing it gradually: "It's easier to rearrange furniture than it is to tear down walls."

Examples: Slack ("Rethinking Slack", quoted); Substack's reader/publisher split (bad, with screenshots); YouTube and YouTube Studio (good, with screenshots); the Shopify admin layer flip (diagrams). She also self-corrects: "When I wrote Expressive Design Systems in 2019, I wrote that design systems were a solution to the drift… Now I understand that consistent building blocks only solve half of the problem."

### 2. "A design language is more than a visual theme" (2026-08-06)
https://yeseniaperezcruz.substack.com/p/a-design-language-is-more-than-a · ~2,050 words, 13 images

**Argument.** Highly configurable components impose their own shape on content. In Polaris, "Diverse content all reflected the shape of the component's API" (caption). "Assembling is not shaping": "An assembled interface starts with the structure that's available… A shaped interface starts with the meaning of the information." Composability alone doesn't fix it. After Polaris moved to a composable Card, designers "may play it safe and reconstruct the familiar card manually"; "Composability creates room to shape. A design language teaches teams what to shape toward."

She proposes a four-part design language modelled on written language:
1. **Product model**: primitives, attributes, states, relationships, and "what are people trying to understand or accomplish". She credits Dan Brown's concept modelling and Sophia Prater's OOUX.
2. **Vocabulary and semantics**: nouns, verbs, attributes and states, and semantic roles.
3. **Grammar**: "what do you primarily use to create structure? Shapes, lines, or space? The combination that you use depends on what relationships and information need to be understandable at a glance". The relationships are sequential, linked, nested, comparisons, and movement and change.
4. **How the product speaks**: tokens explained by what they communicate. In the Shopify layout guidance, "The space tokens came last."

The grammar is **product-specific**. Shopify chose "shaped objects, nested surfaces, and semantic color" because it represents "real physical objects with real boundaries". Linear "relies more heavily on space, alignment, and rhythm… Lines are only used to depict momentum and connections, not structure". Uber uses "symbols, lines, and shapes to communicate movement".

### 3. "The plateau of sad gray icons" (2026-07-31)
https://yeseniaperezcruz.substack.com/p/the-plateau-of-sad-gray-icons · ~1,900 words, 5 images (all viewed)

**Argument.** She built a Claude Code payroll prototype on "a barebones design system". The agent repeated one pattern ("Large Lucide icon in a gray container next to a heading and subheading") everywhere: "Calling this inventing is generous." Her diagnosis: "this happens when an agent doesn't understand what it's building", not taste.

**Iteration 1.** One claude.md principle ("A color or container has to carry meaning; otherwise it is just decoration") used as a check made the agent act "like an overzealous compliance officer". "The agents couldn't exercise judgment. They just pattern-matched."

**Iteration 2.** A role × density decision tree (borrowed from Polaris density guidance). The roles are recognition marker, status indicator, control and structural container; the density levels are high, medium and low surfaces; each pair gets specific treatments. It "worked well when the rule was specific and easy to verify" but failed on Home's mixed densities: "Density was an output of the work. I had documented the output, but not the reasoning that led to it."

**Iteration 3.** Surfaces classified by the kind of work: Overview, Index, Bulk edit and Resource detail. "A surface describes the kind of work happening in a region of the product. It's not a route or a component." This gave behavioural rules: "Bulk edit was the only surface where editing happened inline. On a Resource detail surface, editing happened in a sheet." Also "a resource has one canonical presentation". She notes: "We always hear about how visual inconsistency degrades a user experience, but structural incoherence can be even worse."

**Her layer test.** Three layers (tokens and primitive components; canonical product solutions; claude.md), "tested different combinations". Result: "real product examples had a bigger impact than any design principle or UI rule I wrote." The scope matters. "Tokens and prompt rules worked fine for basic screens. Basically any place where a general SaaS software pattern was sufficient. But in areas where I had refined the experience into a domain-specific shape, like treating a paycheck as an editable set of ledgers instead of a standard form, the agent needed real references." She closes with the loop back from product to system: "This is the trusted solution. This is the problem it solves. This is when to use it." No numbers or n are given; the evidence is her own observation on one prototype.

### 4. "When the Output Becomes the Material" (2025-11-19)
https://yeseniaperezcruz.substack.com/p/when-the-output-becomes-the-material · ~2,600 words, 7 images

**Argument.** Systems answer "Which components should I use to build this?" but not "Which experience is right for this user in this moment?" "Context only matters if it's built into the code." "Appearance is meaning"; what changes is emphasis, with UI primitives becoming "supporting characters" and the stars becoming "the actual objects people create and manipulate". "Adapt, don't adorn": shape the essential element to the goal (Spotify's speed control) so you don't need extra "labels and colors". "Component first = 'I need a slider…' Goal first = 'Users need to adjust playback speed…'"

**Adaptive layers.** There are mandatory context ("Can the user edit?") and preferential context ("Does the user edit frequently?"), with rules for each. For example, without permission: "Display a scan-optimized view with clear read-only badges", not "a hard-to-read disabled control". This "lets designers create the best solutions for the extremes."

**Definitions.** UI primitives, product primitives, directive UI and intent-driven UI. On UI-primitive context: "I honestly don't see how a Button's meaning can vary that much across products."

**Product primitives** need anatomy, relationships, and rules and states. They also need a design language: signifier, consistency, appearance across surfaces, states, and appearance "when nested inside another primitive". The system team "defines the grammar"; "Domain teams supply the vocabulary". The system can require "a list view, a micro view, a summary representation". Surfaces, not layouts: Canvas, Summary and Confirmation states.

**Phase as a primitive.** Brainstorming, drafting, refining and publishing are mainly about how *AI assistance* should behave (Sudowrite). "Rapid deletions and additions suggest exploration. Methodical edits suggest refinement."

### 5. "Beyond the Plateau of Sameness" (2025-11-06)
https://yeseniaperezcruz.substack.com/p/beyond-the-plateau-of-sameness · ~2,450 words, 5 images

**Argument.** "Sameness isn't a creativity problem. It's an architectural one." "Components turn into one-size-fits-all solutions that work everywhere but excel nowhere… everything works, but nothing is memorable." She gives three tiers of conceptual integrity:
- **Data fidelity**: "The UI is a faithful mirror of the data's essential characteristics."
- **Aesthetic integrity**: "Form serves function". Notably, "configuring settings should be predictably boring and easy".
- **Selective excellence**: "Create memorable peaks rather than uniform plateaus", "contrast between calm baselines and expressive highlights". Craft is praised for using "system defaults where differentiation wasn't needed".

The component taxonomy:
- **Accelerators**: unopinionated, low-level, few props.
- **Differentiators**: opinionated, domain-specific compositions such as ProductList and InventoryTable.
- **Diluters**: "opinionated but unfocused".

Diluters are identified by prop count, override count, usage and qualitative complaints. A component qualifies "when it meets three or more criteria… and shows a high prop count or consistent reports of implementation difficulty."

The Polaris Combobox is her example Diluter: "A better approach *would have been* to rebuild the component as a pure Accelerator" (emphasis ours). The shadcn Combobox is her model, and her own demo shows CustomerPicker, CollectionPicker and TagPicker as Differentiators. On intent-based naming: "name it after its role in the composition, such as PopoverTrigger… The name guides the user (human or machine)." Outcomes: Vox Media's migration of 250+ sites ("losing their id") and Polaris's "89% adoption" with a redesign "in just 10 weeks".

### 6. "The next wave of design systems will be AI-driven" (2023-03-18)
https://yeseniaperezcruz.substack.com/p/the-next-wave-of-design-systems-will · ~700 words, 3 images

**Argument.** Three recurring failures:
- "Sameness over cohesion… Things look similar that conceptually aren't similar or the reverse, things that are conceptually similar look different."
- "Assembly over purpose."
- "Decisions are divorced from where work happens."

Her earlier fixes were these:
- **Scenario-driven systems.** Specific "Game", "Venue" and "Product" cards instead of a generic "Scorecard". But "Once someone has a scenario that's slightly different, they end up having to fork that component."
- **"Levers and dials"** (Starbucks; Airtable's marketing site vs product).

Both were hard "to operationalize… because it requires a lot of explanation, instruction, and documentation", which AI could absorb. Her vision is to "start with a scenario and get a recommended pattern built with the design system", with "Rationale and recommended patterns… baked directly into a designer's workflow". The embedded tweet (2022-01-31) reads: "What would design tooling be like if it was more focused on understanding intent and nudging towards good decisions and less on 'make the picture faster?'"

### Skipped posts
None. All six are in scope.

---

## Part 2. How each post bears on our work

Layers: tokens → components → component semantics → product semantics → validation gate. Hypotheses as in README and `docs/notebook/2026-12-15-h8-home-turf.md`.

### Floor plan (2026-09-24)
- **Layers.** It names a layer we don't have: the **floor plan** (IA, spatial scope, overlay weight). It sits between component semantics and product semantics. Our specs are single pages, so it's barely exercised.
- **It is a direct source for our component-semantics finding.** "Tabs suggest lateral movement between peer views" is the principle behind the pilot's mode-switch failure (`2026-12-15-critique-format.md`: 55/59 builds used a "Start count" button, 4/59 used tabs). It also backs invoicing's `[component]` rule ("A view or mode switch is navigation: it sits with the views it switches").
- **H3/H8.** "The weight of the interface accurately reflects the weight of the interaction" is a product-independent rule, so component-layer, not product-semantic. That supports the notebook's call that this belongs in system guidance (C1) or a thin roles section.
- **Skill.** `philosophy.md`'s summary is accurate. One tension isn't surfaced: the skill (via her payroll post) says "Resource detail edits in a sheet", while this post says Polaris *deprecated* Sheet because "features that were added to sheets actually belonged on the page below". These are compatible: her payroll rule says a sheet edits *while the resource stays as the main context*. But the skill should carry the reason (the sheet's weight must match the action's scope), not the component, or agents will over-use sheets.

### Design language (2026-08-06)
- **H2 (components worse on grammar than tokens-only).** Her Polaris Card story predicts *against* a simple tokens-beat-components result: "composability only removes the predetermined outline. It doesn't teach designers what to create in its place… If you remove the opinions from container components while the design language still teaches people to place text and controls inside boxes, you will simply end up with more text and controls inside boxes." On her account, tokens-only (or a composable library) ≈ component library on grammar *unless* a design language is supplied. H2's falsifier ("component arms match or beat tokens-only") is something she'd expect. Worth stating in the analysis that she predicts a null on H2.
- **H8 (home turf).** This post supplies H8's mechanism: a product's grammar "should grow from" its product model (Shopify's commerce graph → bounded shapes; Linear's work-moving-through-states → space and rhythm). A system shaped by GitHub should carry an issues-moving-through-states grammar. But she also says "Many design languages are really style guides", which predicts the *published* artefacts carry little of the home model, so H8's effect may be small. That's consistent with the inventory finding that Primer's shipped docs had no "when to use" text at all.
- **Skill, misrepresented: the grammar ladder.** The skill presents a universal cost order as hers. SKILL.md conviction 2: "draw it with the cheapest device that works: space, then a line, and a box only around something the person acts on as one thing (Yesenia's grammar)". `grammar-and-phase.md`: "Step 2: pick the device, cheapest first… Two containers nested is almost always a sign that space or a line would have done." Her actual claim is product-dependent: "The combination that you use depends on what relationships and information need to be understandable at a glance." Her own system chose the opposite of the ladder: "At Shopify, shaped objects, nested surfaces, and semantic color became the primary structural building blocks… inset surfaces and semantic color helped communicate nesting, ownership, and state without relying on a screen full of divider lines." The Polaris density doc she screenshots says "Use divider lines and surface colors to create clear delineation between sections in a high density component." The cheapest-first ladder and "no card inside a card" are **the skill's own rule (snowlands-derived)**, a Linear-style grammar. They should be labelled as such, not as hers. The same rule is in `specs/invoicing/semantics/surfaces.md` ("Device order: space, then line, then a container…") and in `docs/score-sheet.md` §D ("Space before line before container. No card inside a card."). The frozen judge rubric v1.1 dropped house rules, so §D is stale there.
- **Skill, partly captured: the product model → vocabulary → grammar → voice stack.** `philosophy.md` summarises it well. But "Design systems should teach the agent 'how the product works, not only how it looks'" is in quotation marks and isn't in the post. Her phrase is "Delight… should feel native to how the product works."
- **The experiment's layer split.** She'd resist separating "visual" from "product": the visual language is the product model made legible ("appearance is meaning", post 4). Our S6 result, where the largest uptake was the `[visual]` rule, fits her view that visual rules carry product meaning when explained.

### Plateau of sad gray icons (2026-07-31)
- **H3 (semantics → quality, canonicals carry most of it).** This is the source of H3, and her result is **scoped**: examples mattered "in areas where I had refined the experience into a domain-specific shape", while "Tokens and prompt rules worked fine… any place where a general SaaS software pattern was sufficient." H3 as written predicts an across-the-board effect. Her evidence predicts an effect concentrated on jobs whose right shape departs from generic SaaS. If our specs' jobs are mostly generic SaaS shapes (a searchable table, a form, a filter), her account predicts a small H3 effect. That wouldn't refute her.
- **H3b (reasons vs flat requirements).** H3b cites her ("document the reasoning, not the output"). Her fix for missing reasoning was *structural*: classify the surface by the kind of work, then apply rules. It wasn't "why" prose. She also says prose underperformed her expectations: "I'll be honest: I expected the written guidance to be more effective." C2-flat strips both the reasons *and* the product-model and surface structure, so H3b can't tell which carried any gain. Her account says the structure (the decision sequence) does, not the why-lines.
- **H4 (the reviewer with the product model).** Her iteration 1 is a pre-registered-quality warning for C3/C4: an open-ended principle used *as a check* produced an "overzealous compliance officer". The skill's conviction 3 ("Every mark earns its place by a role… No role, cut it") and invoicing's `[visual]` rule ("Colour, containers and icons must carry a role… otherwise drop them") are close to the exact rule she found failed as a check. Her fix was role × surface → specific, verifiable treatments. This also echoes the skill's own pilot note that defining BLOCKING by surface rules "made the reviewer enforce the context instead".
- **The skill's decision sequence matches hers** (surface → role → rules → canonical) and credits it. Two errors in `philosophy.md`:
  - "Without them, the agent fell back to generic forms and ledgers, for example treating a paycheck as editable ledgers." **This inverts her example.** The editable ledgers *are* her refined domain-specific shape; the generic fallback was "generic forms and basic tables".
  - "Visual inconsistency gets all the attention. But spatial incoherence is often worse." This is in quotation marks but isn't in any post. Her words: "visual inconsistency degrades a user experience, but structural incoherence can be even worse." It may come from the talk or LinkedIn; unverified here.
- **Roles.** She has four (recognition marker, status indicator, control, structural container). The skill adds a fifth, "content", which is a reasonable extension but should be marked as the skill's.
- **Missing from the skill: her range-of-expression axis.** Her image of Claude's UI is labelled "Range of Expression: Expressive / Informative / Utilitarian" (illustration on an empty state, a small icon in a list item, a plain menu). With her density levels, this is how she ties treatment to surface. The skill keeps density only implicitly.

### Output becomes the material (2025-11-19)
- **Component semantics vs product semantics.** "Adding context about UI primitives (What does this Button mean?) has some value, but I honestly don't see how a Button's meaning can vary that much across products." This supports the notebook's correction that component semantics is cross-product and belongs to the system or a thin roles layer, not to product semantics. It also predicts the mode-switch failure *should be fixable once per system*, which is testable.
- **Context signals.** Her read-only rule ("a scan-optimized view with clear read-only badges", not "a hard-to-read disabled control") maps onto inventory's part-timer viewer. The judge only asks whether a part-timer "could change counts" (rubric P). It doesn't ask whether the read-only view is *scan-optimised* rather than a disabled form.
- **Phase.** The skill's Explore/Draft/Refine/Commit table extends her phases (brainstorming, drafting, refining, publishing), which she framed for *AI assistance* in writing tools, to all surfaces. "Commit" is the skill's word, not hers. It's a fair extension, but `grammar-and-phase.md` presents it as "Two parts of Yesenia Perez-Cruz's model" without marking which parts are the skill's.
- **"Adapt, don't adorn" in the skill.** SKILL.md uses it for cutting decoration. Hers is about reshaping the essential element so decoration becomes unnecessary (the Spotify slider vs "apps that use generic sliders need to adorn their UI with additional labels and colors"). Cutting the mark without adapting the element is only half of it.
- **Required metadata per primitive** ("a list view, a micro view, a summary representation") and consistent signifiers "anytime this primitive appears" are only partly in the skill ("A resource has one canonical presentation"). The skill doesn't ask for a per-object signifier.

### Beyond the plateau (2025-11-06)
- **H2 and the thesis line "A component library may make generic worse".** Her claim is narrower. *Diluters* make generic worse; Accelerators (her model is shadcn's composable Combobox) don't, and "Design systems should ideally only have Accelerators and Differentiators". That gives a system-level moderator we could record: Diluter-heaviness per system.
- **H8.** Her Differentiators (ProductList, OrderList, InventoryTable) are exactly where a system's home semantics live. Primer's domain components (state labels, timelines, branch names) would be its home-turf Differentiators. That predicts the H8 mechanism runs through Differentiator use (see Part 3).
- **Selective excellence vs our sameness axis.** She *endorses* calm, default-looking screens where differentiation isn't needed: "configuring settings should be predictably boring and easy"; Craft uses "system defaults where differentiation wasn't needed". Our judge's S item ("Does this look like a generic app template, or like something made for this shop's work?") scores every screen the same way. Her model would score where the peak falls, not whether every screen is distinctive.
- **Skill errors.**
  - `philosophy.md` says "Polaris example: Combobox rebuilt as a composable Accelerator, with CustomerPicker and CollectionPicker as Differentiators." She says it "*would have been*" better. The rebuild is her proposal and demo, not a shipped Polaris change.
  - The skill's audit step ("by prop count, overrides and call sites") omits her qualitative complaint signal and her "three or more criteria" threshold.
- **Naming.** Her role-naming ("PopoverTrigger", not "TextField") applies to Accelerators. The skill's object-naming (`<OfferPrice offer>`) matches her *Differentiators* (CustomerPicker). The skill merges the two; fine, but they're two different rules.

### Next wave (2023-03-18)
- **Sameness is two-sided.** "Things look similar that conceptually aren't similar or the reverse, things that are conceptually similar look different." The experiment's thesis and judge treat sameness one way only (generic look).
- **Specific components get forked.** That's her own warning against the skill's "components named for objects" when scenarios vary. Her later answer (post 5) is Differentiators built as thin wrappers over Accelerators.
- **Rationale where work happens** matches the skill's conviction 4 ("a one-line why beside the token, prop or component… where the agent reads it at the moment of use"). This is the earliest source for it, and the skill doesn't cite it.

### Quotes attributed to her that aren't in the Substack
Checked by text search across all six posts. These may come from her Into Design Systems talk or LinkedIn, which weren't checked in this pass:
- SKILL.md conviction 1: Systems "document components, not the product objects those components serve". Not found.
- `philosophy.md`: "Visual inconsistency gets all the attention. But spatial incoherence is often worse." Not found; the post says "structural incoherence".
- `philosophy.md`: "how the product works, not only how it looks". Not found.
- README H3 "examples beat prose" and H3b "document the reasoning, not the output" are in quotation marks as if hers. They're paraphrases. Her words: "real product examples had a bigger impact than any design principle or UI rule I wrote"; "I had documented the output, but not the reasoning that led to it."
- `philosophy.md` "Design for the extremes" is a fair paraphrase of "lets designers create the best solutions for the extremes".
- README thesis: "Yesenia Perez-Cruz calls it 'the plateau of sad gray icons'." That's her title for the *agent* version. Her general term (2025) is "plateau of sameness", and her definition of it is "everything works, but nothing is memorable", not "everything is a card".

---

## Part 3. Things she proposes that we could test and currently don't

1. **Domain-specificity as the moderator of H3.** Her claim: examples matter only where the right shape departs from "a general SaaS software pattern". Before building, tag each spec job as *generic-SaaS-shape suffices* vs *domain-specific shape* (e.g. invoicing's "chase clients, not invoices" vs a searchable invoice table). Predict a C2 − C1 gain concentrated on the second kind. This is cheap: it's a per-job tag on existing critique picks and judge evidence.
2. **Cross-domain sameness.** Her and the README's core failure is "the same screen comes out whatever the domain". We only measure screenshot similarity *within* a cell (H6). Add *between-spec* similarity per arm: are C1 builds of inventory and invoicing more alike than C2 builds of the same two? This is the most direct test of "generic". Her two-sided version also suggests checking whether one object looks the same across its screens (signifier consistency).
3. **Decision sequence vs reasons (splitting H3b).** C2-flat removes both the surface/role classification and the why-lines. Her evidence credits the classification. A "C2-structure, no reasons" variant (surfaces and roles kept, why-lines cut) would separate them.
4. **An open-ended principle vs role × surface treatments, as a check (H4 side experiment).** Replicate her iteration 1. Give the C3 reviewer "colour/containers must carry a role, otherwise drop them" vs her specific high-density treatment list, and count false positives against Phil's blind calls. This directly tests whether the skill's conviction 3 reproduces her "overzealous compliance officer".
5. **Overlay weight vs action scope (floor plan).** "The weight of the interface accurately reflects the weight of the interaction." `mode_controls.mjs` already records dialogs; add a per-action scope label (small edit / one-record edit / bulk commit) and score whether the container's weight (inline, popover, panel, modal, page) matches.
6. **Read-only as a scan-optimised view.** For inventory's part-timer view, record whether the read-only state is disabled inputs or a scan view with read-only badges. This is deterministic from the DOM.
7. **Selective excellence.** Ask the judge (or Phil) per build: which screen is the peak, does it match the brief's defining job, and are secondary screens calm? This replaces "is every screen distinctive".
8. **Home Differentiators (the H8 mechanism).** Count use of each system's domain components (e.g. Primer's issue-state label and timeline) in home vs away builds. Her taxonomy predicts the H8 effect runs through these.
9. **Diluter-heaviness per system (an H2 moderator).** Record median props per component used, and override count (inline styles and `sx` against system components; `analysis/adherence.py` already counts inline styles), per system. She predicts more sameness where Diluters dominate.
10. **Her own three-layer ablation.** She "tested different combinations" of tokens+components / canonicals / claude.md. Our planned canonical-vs-prose side experiment is that test. Her result predicts canonicals > claude.md rules *only on domain-specific jobs* (combine with 1).

---

## Part 4. Her examples of systems (extends `citing-design-systems.md` §Yesenia)

| Post | System or product | How it's shown | Relationship |
|---|---|---|---|
| Floor plan | Polaris Sheet (deprecated); Shopify admin layer flip | Text and diagrams (before/after layering) | First-party |
| Floor plan | Slack | A long block quote from "Rethinking Slack", linked (buildingslack.com) | Third-party, quoted and linked |
| Floor plan | Substack (reader vs dashboard), YouTube and YouTube Studio | Screenshots, critiqued; no link | Third-party product UI |
| Design language | Polaris Card and Modal; order previews, shipping profiles, CSV importers | Screenshots, captioned "Diverse content all reflected the shape of the component's API"; composable Card images | First-party |
| Design language | Her bank, Uniswap, Uber (from-to fields) | Screenshots, then the same with text removed | Third-party product UI |
| Design language | Shopify, Linear, Uber product models and grammars | A diagram ("A simplified comparison of the shape of Shopify's and Uber's product models") and screenshots of each grammar | Shopify first-party; Linear and Uber third-party |
| Design language | Shopify layout guidance (problems first, space tokens last); Shopify before/after screens | Screenshots | First-party |
| Design language | Dan Brown (concept models, EightShapes Medium) and Sophia Prater (OOUX, A List Apart), linked; Stephanie Poce, "Think Like a Chef", quoted without a link | Credits | Method sources |
| Plateau | Her payroll prototype (stacked "sad gray icon" rows, viewed) | Screenshot | Her own |
| Plateau | Claude's interface: "Range of Expression: Expressive / Informative / Utilitarian" (viewed) | Her diagram using Claude UI fragments | Third-party product UI |
| Plateau | Polaris density documentation, "High density" with a "Do" note (viewed) | Screenshot, caption only, no link | First-party |
| Plateau | Her "Semantic Surfaces" wireframes (Overview, Bulk edit, Index, Resource detail) and the system↔product loop diagram (Tokens → Components → Repeatable product solutions; Comparing / Waiting / Editing inline) (viewed) | Her own diagrams | Her own |
| Output | macOS Control Center vs System Settings | Screenshots, plus a mock of the "generic cards" middle ground | Third-party |
| Output | Spotify playback speed vs generic sliders | Screenshot comparison | Third-party |
| Output | Polaris button material | Image credited "Credit: José Torre" | First-party, credited to the designer |
| Output | Craft (product primitives across surfaces) and Sudowrite (phase-aware AI) | Screenshots, linked | Third-party |
| Output | Notion AI, SavvyCal, Apple Liquid Glass | Named, no visuals | Third-party |
| Output | Shopify discount code and properties-panel adaptation | Concept mockups (from the captions and text) | Her concept |
| Output | TJ Pitre (Southleft), "Context-Based Design Systems"; her own 2020 Shopify UX post "Why design systems need experience foundations" | Links in "Further reading" | Credits |
| Beyond | Polaris Combobox (TextField → Popover → Listbox) | Screenshot, "Because the Combobox required a specific composition, visual range was limited" | First-party, critiqued |
| Beyond | shadcn/ui Combobox (Popover, PopoverTrigger, Command) | Linked to its docs; her own demo of CustomerPicker, CollectionPicker and TagPicker built on it | Third-party, praised as the model Accelerator |
| Beyond | Craft vs "other productivity and writing apps" (unnamed) | Screenshots, "Craft's peaks and valleys" | Third-party |
| Beyond | Vox Media (250+ sites); Polaris (89% adoption, 10-week redesign) | Text figures | First-party |
| Next wave | Game, Venue and Product cards vs "Scorecard" (from her talk); her Speaker Deck "Building flexible design systems" | Images from her earlier talk, linked | Her own |
| Next wave | Starbucks Creative Expression (linked); Airtable marketing site vs product ("levers") | A captioned image and a link | Third-party |
| Next wave | Tailwind | Named as the exception (a "UI library for broad, general usage") | Third-party |

**Pattern, updating the earlier note.** Besides Polaris (first-party, down to component names and deprecations), she uses third-party *product* UIs freely as screenshots: Substack, YouTube, macOS, Spotify, Craft, Sudowrite, Uber, Uniswap, Linear and Claude. The only third-party *design system* she cites is shadcn/ui, linked and praised, with no screenshots of its docs. Third-party product screenshots carry captions; some are linked, none mention a licence.

---

## Summary of what we have wrong or overstated about her

1. **The grammar ladder isn't hers.** "Space, then line, then container" and "no card inside a card" are attributed to "Yesenia's grammar" in SKILL.md, carried into `grammar-and-phase.md`, invoicing's `surfaces.md` and `score-sheet.md` §D. She says the device depends on the product's relationships, and Polaris deliberately chose "shaped objects, nested surfaces". This is the most consequential error. It's a house aesthetic (Linear-like) taught to C2 and once written into the scoring.
2. **The paycheck example is inverted** in `philosophy.md`.
3. **Combobox**: Polaris didn't rebuild it; she says it "would have been" better.
4. **Four quotes attributed to her aren't in her Substack** ("document components, not the product objects…", "spatial incoherence…", "how the product works, not only how it looks", plus the README's quoted paraphrases for H3 and H3b).
5. **Her canonical-examples finding is scoped to domain-specific shapes.** H3 states it unconditionally.
6. **She predicts H2's null**: composability without a design language rebuilds the card.
7. **The skill's "No role, cut it" is close to the open-ended principle she found failed as a check.**
