# Yesenia Perez-Cruz quote check (beyond the Substack)

Checked 2026-12-15. Follows up `yesenia-substack.md` §"Quotes not found", which established that none of these five quoted lines is in her six Substack posts. This pass searched her other public material, fetched every candidate page, and quotes only from fetched text (not search snippets).

Skill = `skills/product-design-context` in the public skills repo (`SKILL.md`, `references/philosophy.md`, `references/grammar-and-phase.md`). Nothing in that repo was edited; the corrections below are proposals.

## Where I looked

| Source | Result |
|---|---|
| Substack RSS (`/feed`, full text of all six posts), re-grepped | Confirms the earlier pass: none of the five phrases |
| Into Design Systems talk page, https://www.intodesignsystems.com/agenda/product-primitives-design-system (talk 2026-03-19, 10:40 UTC, 30 min + Q&A) | Fetched. Abstract contains quote 1. The recording is behind a paid login (videos.intodesignsystems.com): **unfetchable**, so the talk's spoken content is unchecked |
| Her LinkedIn profile activity, https://www.linkedin.com/in/yeseniaperezcruz/ | Fetched the public activity list; read the full text of four of her posts (ld+json `articleBody` / commentary) |
| LinkedIn post, 2026-07-31 (promo for "The plateau of sad gray icons") | Source of the closest wording for quote 3 |
| LinkedIn post, 2026-09-24 ("Often, when we think about product drift…") | Source of the closest wording for quote 2 |
| LinkedIn post, 2026-08-07 ("Putting content inside components isn't the same as shaping it…") | Nothing relevant |
| LinkedIn post, 2026-07-17 (podcast with Anthony Colangelo and Ryan Irelan: "We Should Talk About This On the Internet, Ep 1", Pine Works, https://www.youtube.com/watch?v=8V_nOtRe-AE, 50 min) | Post text read. **Video transcript unfetchable**: YouTube's caption endpoint returned empty without a token, and installing a downloader was not permitted in this session |
| Shane P Williams' talk recaps: LinkedIn post 2026-06-03; Design Systems Collective Substack issues 2026-06-01 and 2026-07-20 | Fetched. Paraphrase her talk; no quote 2–5 wording |
| Shane P Williams, "Stop teaching AI to pick components" (designsystemscollective.com / Medium) | **Unfetchable** (HTTP 403 on both URLs; not in his Medium RSS). Secondary source in any case |
| *The Question* ep. 067 with Ben Callahan (full transcript and recap transcript, share.transistor.fm/s/60c6a0f2, /b3d9d80a) | Grepped full transcripts. Pre-AI-workflow topic (expressive systems); nothing relevant |
| A List Apart, "Making Room for Variation" (her only ALA article) | Fetched; nothing relevant |
| Speaker Deck: Building Flexible Design Systems, Expressive Design Systems, Designing Deliberately (slide text) | Fetched; nothing relevant (2017–2019 talks, pre-agents) |
| Web search for each exact phrase (general and LinkedIn-restricted) | No hits attributable to her. Two search-engine summaries claimed "Visual inconsistency gets all the attention. But spatial incoherence is often worse." appears in the floor-plan Substack post; the post's full text says otherwise, so that claim is a search hallucination (likely seeded by copies of the skill's wording) |
| Not checked | Config/Clarity: no 2025–2026 talk by her found; her book *Expressive Design Systems* (2019, predates the AI material); Polaris/Shopify blog (she has left Shopify; nothing surfaced in search) |

## Verdicts

### 1. "document components, not the product objects those components serve": FOUND
Into Design Systems talk abstract, written in her first person, talk date 2026-03-19:
https://www.intodesignsystems.com/agenda/product-primitives-design-system

> "But most design systems aren't ready for this shift. They document components, not the product objects those components serve."

Exact match. The skill's quote is fine; it just doesn't say where it's from, and `philosophy.md` places it in a Substack-sourced thesis list.

**Proposed fix, SKILL.md conviction 1:**
> Systems "document components, not the product objects those components serve" (Yesenia, Into Design Systems 2026 talk abstract).

**Proposed fix, philosophy.md thesis 3:**
> Most design systems "document components, not the product objects those components serve" (her Into Design Systems talk abstract, Mar 2026).

### 2. "Visual inconsistency gets all the attention. But spatial incoherence is often worse.": NEAR
Not found anywhere as worded. Two real versions, same idea:

- LinkedIn, 2026-09-24, https://www.linkedin.com/posts/yeseniaperezcruz_often-when-we-think-about-product-drift-activity-7508972348507701250--y2l
  > "When users can't make sense of where they are, how far they've moved, or how to get back, that's spatial incoherence. And it can be even more disruptive than visual inconsistency."
- Substack, "The plateau of sad gray icons" (2026-07-31):
  > "We always hear about how visual inconsistency degrades a user experience, but structural incoherence can be even worse."

Note the two posts use the term differently. "Spatial incoherence" (LinkedIn) is about navigation and location: where am I, how far did I move, how do I get back. "Structural incoherence" (Substack) is about an Edit button that might edit inline, open a modal or go full page. The skill's gloss ("inline edit versus modal versus full page") matches the Substack sentence, so quote that one.

**Proposed fix, philosophy.md thesis 7:**
> 7. **Coherence covers structure and space too.** "We always hear about how visual inconsistency degrades a user experience, but structural incoherence can be even worse" (plateau post). Agents invent structure too: inline edit versus modal versus full page. Its navigational cousin, from a LinkedIn post (Sep 2026): when users can't tell "where they are, how far they've moved, or how to get back, that's spatial incoherence. And it can be even more disruptive than visual inconsistency."

### 3. "how the product works, not only how it looks": NEAR
LinkedIn, 2026-07-31 (her post introducing the payroll/plateau essay), https://www.linkedin.com/posts/yeseniaperezcruz_theres-a-lot-of-conversation-right-now-about-activity-7488971096613085186-nbXJ

> "That might help an agent learn how your product looks, but it doesn't necessarily teach it how your product works."

Same post: "What matters just as much is passing on the logic and judgment that shaped the product in the first place." The skill attaches the line to the Aug 2026 design-language post, whose only use of the phrase is "Delight… should feel native to how the product works."

**Proposed fix, philosophy.md "Design language as a product model":**
> … → how the product speaks (colour, type, motion as communication). Teaching an agent the visual system "might help an agent learn how your product looks, but it doesn't necessarily teach it how your product works" (LinkedIn, Jul 2026). "Composability creates room to shape. A design language teaches teams what to shape toward."

### 4. "examples beat prose": NOT FOUND (our paraphrase)
Not in any fetched source. Her wording (Substack, plateau post, 2026-07-31): "The most surprising result was that real product examples had a bigger impact than any design principle or UI rule I wrote." It is scoped: "Tokens and prompt rules worked fine for basic screens… But in areas where I had refined the experience into a domain-specific shape… the agent needed real references."

Where it appears: `philosophy.md` thesis 5 as a bold heading (not in quotation marks, so acceptable as our label); SKILL.md conviction 4 says "examples beat principles" unquoted (fine); `design-memory-evals/README.md` H3 has it in quotation marks as hers (wrong).

**Proposed fix, philosophy.md thesis 5** (heading can stay; add her words and the scope; also fixes the paycheck inversion below):
> 5. **Examples beat prose, for domain-specific shapes.** "Real product examples had a bigger impact than any design principle or UI rule I wrote." Without them, "the agent reverted to generic forms and basic tables the moment things got complex." Tokens and prompt rules were enough where a general SaaS pattern fit; her refined shapes, like "treating a paycheck as an editable set of ledgers instead of a standard form", needed real references.

**Proposed fix, this repo's README H3** (not edited here): `Yesenia ("real product examples had a bigger impact than any design principle or UI rule I wrote")`, or drop the quotation marks: `Yesenia (examples over prose rules, on domain-specific shapes)`.

### 5. "document the reasoning, not the output": NOT FOUND (our paraphrase)
Not in any fetched source. Her wording (plateau post): "Density was an output of the work. I had documented the output, but not the reasoning that led to it. I needed to show that reasoning to the agent." The skill already quotes this correctly (SKILL.md conviction 4, philosophy.md thesis 4); only `design-memory-evals/README.md` H3b puts the paraphrase in quotation marks.

**Skill:** no change needed. **Proposed fix, README H3b** (not edited here): `Yesenia ("I had documented the output, but not the reasoning that led to it")`. Worth adding that her fix was structural (classify the surface by the kind of work), not why-prose, as `yesenia-substack.md` notes.

### Grammar ("space, then line, then container", "no card in a card", device order): NOT HERS
No source has a device order or a ban on nested cards. Her grammar is a question whose answer depends on the product (Substack, "A design language is more than a…", 2026-08-06): "what do you primarily use to create structure? Shapes, lines, or space? The combination that you use depends on what relationships and information need to be understandable at a glance." Her own system went the other way: "At Shopify, shaped objects, nested surfaces, and semantic color became the primary structural building blocks… inset surfaces and semantic color helped communicate nesting, ownership, and state without relying on a screen full of divider lines." She gives Linear ("relies more heavily on space, alignment, and rhythm… Lines are only used to depict momentum and connections, not structure") and Uber ("A deliberate hierarchy of divider lines") as other valid grammars. The relationship list (sequential, linked, nested, comparison, movement and change) *is* hers. The cheapest-first ladder is the skill's own rule (snowlands-derived, Linear-like).

**Proposed fix, SKILL.md conviction 2:**
> Then draw it with the cheapest device that works: space, then a line, and a box only around something the person acts on as one thing. (Our house order; Yesenia's grammar asks the same question, "Shapes, lines, or space?", but leaves the answer to the product: Shopify chose bounded shapes and nested surfaces.)

**Proposed fix, grammar-and-phase.md intro** (line 3): "Two parts of Yesenia Perez-Cruz's model…" → "Two ideas built on Yesenia Perez-Cruz's model (`philosophy.md`). The relationship types and the grammar/vocabulary split are hers; the cheapest-first device order in Step 2 is this skill's default, not hers."

**Proposed fix, grammar-and-phase.md Step 2 heading:** "Step 2: pick the device, cheapest first (house default)". Add one line: "Yesenia's own Polaris grammar used shaped objects and nested surfaces instead of dividers, because Shopify's resources are physical things with real boundaries. A product can choose that order deliberately; record the choice and its reason in surfaces.md."

### Paycheck example: INVERTED
`philosophy.md` thesis 5: "Without them, the agent fell back to generic forms and ledgers, for example treating a paycheck as editable ledgers." Her text (plateau post): "Without strong, concrete examples, the agent reverted to generic forms and basic tables… in areas where I had refined the experience into a domain-specific shape, like treating a paycheck as an editable set of ledgers instead of a standard form, the agent needed real references." The editable ledgers are her refined design; the fallback was "generic forms and basic tables". Also from the same post: "A standard form can technically collect paycheck information, but it's the wrong shape for showing how earnings, deductions, and taxes relate."

**Proposed fix:** the thesis 5 replacement under verdict 4 above.

## Summary of edits for the skill repo (not applied)
1. SKILL.md conviction 1: add source "(Yesenia, Into Design Systems 2026 talk abstract)".
2. SKILL.md conviction 2: drop "(Yesenia's grammar)"; label the device order as ours and note her product-dependent answer.
3. philosophy.md thesis 3: add the talk-abstract source.
4. philosophy.md thesis 5: replace with her wording, the domain-specific scope and the correct paycheck example.
5. philosophy.md thesis 7: replace the invented quote with her Substack sentence (plus the LinkedIn "spatial incoherence" sentence, cited).
6. philosophy.md design-language section: replace "how the product works, not only how it looks" with the LinkedIn sentence, cited.
7. philosophy.md Sources: add the two LinkedIn posts (2026-07-31, 2026-09-24).
8. grammar-and-phase.md: mark the device ladder as the skill's house default, not hers.

Also in this repo (not edited here): README H3 and H3b quotation marks.
