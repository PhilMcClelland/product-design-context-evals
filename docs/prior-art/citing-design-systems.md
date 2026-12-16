# How practitioners cite other teams' design systems

Notes taken 2026-12-15. The question: in public writing, how do Kaelig Deloumeau-Prigent, Yesenia Perez-Cruz and Brad Frost cite or use material from the systems we left out (Polaris, Atlassian, Cloudscape, Fluent, Material/MUI, GOV.UK, Salesforce Lightning), plus Carbon, which we use? See `design-systems-survey.md` for why those systems were excluded.

Every item below was fetched on 2026-12-15 unless it is marked *unverified*. Quotes are short excerpts. "First-party" means the author worked on that system.

## Kaelig Deloumeau-Prigent

**Employers** (from kaelig.fr): Mercury (current), Intuit, Netlify, **Shopify**, **Salesforce**, the Financial Times, BBC News and The Guardian. That makes his Polaris and Lightning material first-party or former-employer material. The study records below don't mention that history.

1. **State of AI in Design Systems** (July 2026 snapshot, page generated 2026-12-08). https://state-of-ai-in-design-systems.netlify.app/
   - **What it covers.** A field study of 21 systems that includes Polaris, Atlassian, Cloudscape, Fluent UI, MUI, Carbon and SLDS. It covers USWDS, not GOV.UK.
   - **How it was gathered** (methodology page). Research agents "cataloged affordances and coercion techniques against a fixed schema, quoting files verbatim and linking every claim to its source."
   - **How he labels and licenses it.** Each page carries "Every claim below links to the source URL it was taken from. Check the source before citing." The study is licensed **CC BY 4.0**, with a suggested citation line. The pages don't say how that licence applies to the quoted third-party text.
   - **Systems are named plainly and rated:** "Maturity ratings are my judgment against one rubric, not vendor self-reports."
   - Methodology page: https://state-of-ai-in-design-systems.netlify.app/methodology

2. **Polaris record** (same study). https://state-of-ai-in-design-systems.netlify.app/systems/shopify-polaris.md
   - **Long verbatim quote.** It reproduces a block from Shopify's `shopify-polaris-app-home` SKILL.md ("## Required Tool Calls (do not skip)…") in a fenced code block, with a "Code:" link to the GitHub path.
   - **Critical commentary.** The record calls Polaris "the most instructive split-personality case in this study". It notes that the Polaris React docs site "actively *blocks* AI" via robots.txt. It describes the skill's telemetry, which sends "the user's most recent prompt verbatim", as "Uniquely aggressive."
   - **Licence fields.** The record lists the licence as "NOASSERTION (custom/MIT-ish on Shopify/polaris); MIT on Shopify/shopify-ai-toolkit".
   - **Context:** analysis and critique of a former employer's system, with no disclosure.

3. **Atlassian record** (same study). https://state-of-ai-in-design-systems.netlify.app/systems/atlassian-design-system.md
   - **Quotes Atlassian's own text verbatim.** It reproduces the opening of `atlassian.design/DESIGN.md` ("A portable, token-first manifest for producing anything that should look like it belongs at Atlassian…") with "Source: https://atlassian.design/DESIGN.md".
   - **It also quotes the file's scope line:** "This file is for generating UI in the style of Atlassian's system, not for use generating production screens inside Atlassian apps".
   - **Licence.** The record says "License not established." The Cloudscape and SLDS records follow the same pattern: verbatim excerpts from AGENTS.md files, llms.txt and skills, each with its source URL.

4. **`Shopify/polaris-tokens` README** (2017–2018; repo archived). https://unpkg.com/@shopify/polaris-tokens@1.3.1/README.md
   - **Context:** written while he worked at Shopify. Every README commit is by `kaelig`, including the 2018-03-30 commit "Credit Salesforce as the originators of design tokens".
   - **It quotes Salesforce's Lightning documentation word for word:** "Design tokens originated at Salesforce, and the best way to describe them is to simply quote their documentation". This is followed by a block quote of the SLDS definition, attributed "– [Salesforce UX](https://www.lightningdesignsystem.com/design-tokens/)".
   - **Read as:** guidance text from a competitor and former employer, quoted in full and credited by name and link.

5. **"Building design system components with AI agent teams"** (2026-04-22). https://www.kaelig.fr/design-system-components-with-ai-agent-teams/
   - **Context:** his own case study, about the **Intuit Design System**, where he worked.
   - **What it shows:** a Storybook screenshot of a generated Menu, real IDS token CSS (`var(--color-background-container-overlay)`) next to invented `--ids-*` tokens, and IDS MCP tool names.
   - **None of the excluded systems appear.** On his own employer's system he shows code and screenshots freely.

*Unverified:* "Introducing Design Systems Ops" (Medium, 2016) returned 403. His Dive Radio appearance about the study (YouTube) wasn't reviewed.

## Yesenia Perez-Cruz

**Employers:** Vox Media, then Shopify, where she led Polaris. Her own words: "When I led Polaris…". Every excluded system she cites is **Polaris, first-party**. Her Substack (*Beyond Consistency*) names none of the other excluded systems, and none of the listed systems apart from Polaris. Its archive has six posts, 2023–2026.

6. **"The plateau of sad gray icons"** (2026-07-31). https://yeseniaperezcruz.substack.com/p/the-plateau-of-sad-gray-icons
   - **Screenshot of Polaris docs.** It includes a screenshot captioned "Example of Shopify Polaris density documentation". The caption is the only attribution. There is no link and no licence note.
   - **What she took from it:** her agent decision tree was "borrowing from guidance we had used in Polaris."
   - **Her own example:** a payroll prototype built with Claude Code on a "barebones design system".

7. **"A design language is more than a visual theme"** (2026-08-06). https://yeseniaperezcruz.substack.com/p/a-design-language-is-more-than-a
   - **Critique of her own past system:** "We saw this problem a few years ago in Shopify Polaris… everything started to look the same."
   - **Names components:** "This was the central problem with our Polaris Card and Modal components."
   - **Images:** a figure captioned "Diverse content all reflected the shape of the component's API". It also has a diagram comparing "Shopify's and Uber's product models".

8. **"Has your product outgrown its floor plan?"** (2026-09-24). https://yeseniaperezcruz.substack.com/p/has-your-product-outgrown-its-floor
   - **A design decision explained from inside:** "This is one reason we eventually deprecated the Polaris Sheet component."

9. **"When the Output Becomes the Material"** (2025-11-19). https://yeseniaperezcruz.substack.com/p/when-the-output-becomes-the-material
   - **Polaris anecdotes:** "I tried adding context to Shopify Polaris several times." / "During our last Shopify Polaris redesign, we spent ages debating and fine-tuning the material of the Buttons."
   - **Other products appear as screenshots:** macOS, Spotify, Craft and Sudowrite. shadcn/ui and Apple Liquid Glass are named without visuals.

10. **"Beyond the Plateau of Sameness"** (2025-11-06). https://yeseniaperezcruz.substack.com/p/beyond-the-plateau-of-sameness
    - **Outcome figures:** "At Shopify, the Polaris design system reached 89% adoption and let us launch a major redesign in just 10 weeks."

*Not reviewed:* her LinkedIn posts and her Into Design Systems talk "Product Primitives" (https://www.intodesignsystems.com/agenda/product-primitives-design-system). A List Apart work predates design systems for AI.

## Brad Frost

**Employers:** independent consultant (Brad Frost Web, Big Medium), so he isn't first-party for any of these systems. He cites them as a commentator and teacher. His pattern changes over time: book-era screenshots and praise, then name-drops and link lists in blog posts, then the systems used as a *benchmark corpus* in his agent skills.

11. **Atomic Design, ch. 1 "Designing Systems"** (book, 2016). https://atomicdesign.bradfrost.com/chapter-1/
    - **Teaching:** a screenshot (`styleguide-material.png`, alt "Google's material design language.") linked to `google.com/design/spec/material-design/introduction.html`.
    - **Describes Material without quoting it:** "Google developed a design language called material design".

12. **Atomic Design, ch. 3 "Tools of the Trade"** (2016). https://atomicdesign.bradfrost.com/chapter-3/
    - **Screenshot of SLDS code docs:** `salesforce-code-example.png`, alt "Salesforce's Lightning design system showcases the UI components' HTML and SCSS code."
    - **Used as a praise example** of pattern libraries that show code.

13. **Atomic Design, ch. 5 "Maintaining Design Systems"** (2016). https://atomicdesign.bradfrost.com/chapter-5/
    - **Screenshots of Material's docs:** its component page ("thoroughly documents the component's usage with plenty of images and videos") and its changelog.
    - **Paraphrased praise:** "Material design's documentation does a fantastic job at this".
    - **Credits Salesforce's team and tools by name**, including Sass Deprecate, linked to `github.com/salesforce-ux/sass-deprecate`. Kaelig wrote that tool at Salesforce.
    - **Quotes a Salesforce employee**, Jina Bolton, by name.
    - All images are captioned attributions. The book states no licence or permission for them.

14. **"Frontend Design, React, and a Bridge over the Great Divide"** (2019-07-17). https://bradfrost.com/blog/post/frontend-design-react-and-a-bridge-over-the-great-divide/
    - **Link list as examples:** "Check out Salesforce's Lightning Design System for React, The React flavor of IBM's Carbon Design System, Shopify's Polaris". Material UI is named as a "prefab" framework.

15. **"Choosing a name for your design system"** (2023-04-05). https://bradfrost.com/blog/post/choosing-a-name-for-your-design-system/
    - **Names as examples:** "Material Design, Lightning Design System, Carbon Design System, or everyone's favorite Polaris (please don't use Polaris; it's played out now)."

16. **"Design Systems Q&A"** (2024-11-15). https://bradfrost.com/blog/post/design-systems-qa/
    - **Critique of adopting off-the-shelf systems:** "If you adopt Material Design, for example, your products will look like Google's products."

17. **`ds-inspection` skill, station 01 "coverage gaps"** (`bradfrost/skills`, MIT; file added 2026-08-26; read at commit 6bf0293, 2026-11-13). https://github.com/bradfrost/skills/blob/main/skills/design-systems/ds-inspection/stations/station-01-coverage-gaps.md
    - **The systems become benchmark data for an agent:** "diff the inventory against what comparable popular systems ship (Material, Fluent, Carbon, Polaris, Spectrum, Primer, Lightning, Atlassian)".
    - **It points to a third-party MCP** (Southleft `design-systems-mcp`, MIT) that "carries 200+ curated entries across Material, Fluent, Carbon, Polaris, Spectrum, Primer, Lightning, and Atlassian". That makes other teams' guidance "a queryable, citable source".
    - **No guidance text is copied into the skill.** The `vibe-killer` skill names no excluded system, apart from `--spectrum-` as an example token prefix.

18. **`docs/specs/ds-ai-rails-research.md`** (same repo, 2026). https://github.com/bradfrost/skills/blob/main/docs/specs/ds-ai-rails-research.md
    - **Links Atlassian's DESIGN.md evaluation blog post** as something that "motivates comparing outcomes rather than assuming a context format improves reuse".
    - **Doesn't adopt it as a rule:** "Neither implementation nor any reported performance figure becomes a universal requirement."

*Unverified (video):* in his paid Atomic Design course, lesson summaries at https://learn.bradfrost.com/lessons/75838894.html (fetched) describe three uses:
- "IBM's Carbon design system as an example of how team libraries let designers assemble branded product screens";
- "IBM Carbon (and Porsche, Gov UK) components flow from repo to npm package to product apps";
- reference websites "(Gov UK, Carbon, Porsche)".

The videos weren't watched, so whether they show screenshots is unverified. No `bradfrost.com` page with "vibe-killer" in its text was found. It exists as a skill in the repo.

## Others, briefly

- **Dan Mall, "Do we have too many design systems?"** (2018-06-14). https://v5.danmall.com/posts/distinct-design-systems/
  - A component inventory table across Carbon, Lightning, USWDS, Atlassian, QuickBooks, FutureLearn and Polaris.
  - Each name links to the system. It has no screenshots and no quoted guidance. The current danmall.com URL 404s; the v5 archive works.
- **Nathan Curtis, "Systems of Systems", UXLX** (2019-05-24, Speaker Deck). https://speakerdeck.com/nathanacurtis/systems-of-systems-uxlx-2019
  - Slides list "IBM Carbon www.carbondesignsystem.com" and "Shopify Polaris polaris.shopify.com" as examples.
  - Whether the slide images are screenshots is *unverified*: the text extraction doesn't show it.
- **The Component Gallery (Iain Bean).** https://component.gallery/about/
  - Describes itself as "a collection of interface components from real-world design systems". Its screenshots were made with a Puppeteer script and examples were "collected from the web".
  - The about page says nothing about attribution, copyright or permission.
- **Not found** in this pass: Smashing Magazine articles or Josh Clark posts that quote or screenshot these systems' guidance. Smashing has a podcast with Amy Hupe on GOV.UK (2020), which is first-party.

## What this suggests about common practice

Descriptive only, not a legal reading.

- **Naming and linking is universal.** All three authors, and the others above, name these systems freely as examples, and link to them more often than not. Brad's posts and Dan Mall's table do little more than that.
- **Screenshots of docs pages are common and lightly attributed.**
  - Brad's 2016 book and Yesenia's 2026 posts include screenshots of Material, Lightning and Polaris documentation.
  - Attribution is a caption naming the system. Sometimes there's a link (Brad's Material screenshot), sometimes none (Yesenia's Polaris density screenshot).
  - None of the pieces reviewed mention permission or licence for the images.
- **Verbatim quoting of guidance text is rarer and more careful when it happens.** Kaelig's 2018 README quotes one SLDS paragraph as a credited block quote. His 2026 study quotes longer excerpts of agent-facing files (skills, AGENTS.md, DESIGN.md) with a source URL per excerpt and a "check the source" banner. It publishes the whole study under CC BY 4.0, and the pages don't say how that licence relates to the quoted material.
- **Most detail comes from the author's own system.**
  - Yesenia cites only Polaris, which she led, down to component names and deprecation decisions.
  - Kaelig's richest artefacts (code, screenshots, token names) are of Intuit's IDS, his employer.
  - Former-employer relationships (Kaelig with Polaris and SLDS) aren't flagged when he reviews those systems as an outsider.
- **The newer, agent-era move is to use these systems as a reference corpus, not as text to copy.**
  - Brad's `ds-inspection` benchmarks a team's inventory against "Material, Fluent, Carbon, Polaris, Spectrum, Primer, Lightning, Atlassian". It does that through an external MCP or "your own knowledge", not by bundling their guidance.
  - Kaelig's study catalogues and excerpts the systems' agent files, but doesn't redistribute whole docs.
- **None of the material reviewed reproduces a whole guidance corpus from these systems** (a full usage page, or a docs set pinned into a repo). Every use reviewed is an excerpt, a screenshot, a name or a link.
