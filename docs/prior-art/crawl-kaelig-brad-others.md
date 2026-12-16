# Kaelig Deloumeau-Prigent, Brad Frost and related writing on agent-built UI: a crawl

Notes taken 2026-12-15. The companion to `yesenia-substack.md`, in the same format: a catalogue, then implications, then the misattributions, then what we could test, then their system examples.

"Skill" means `skills/product-design-context` (SKILL.md, `references/verification.md`, `references/inspection.md`, `references/ai-tells.md`, `scripts/ai_tells.py`). "The experiment" means this repo (README, notebook, prior-art notes, score sheet, judge rubric).

## How the crawl was done

**Kaelig.** Every page on kaelig.fr was fetched. The site returns 403 to the default user agent and 200 to a browser one. It has no sitemap, RSS or archive, so pages were found from the homepage, the menu and search. Also read:
- *State of AI in Design Systems*: index, insights, methodology, techniques, all 15 question pages and six system records, in their `.md` form.
- His résumé PDF and the auto-transcript of Wake Up Excited ep. 32.
- His GitHub READMEs (`gh`), his public LinkedIn post pages (structured data), and Bluesky through its public API.

**Brad.** Every bradfrost.com URL in `sitemap.xml` from 2024 on was fetched (436 blog, link, note and newsletter pages) and searched by keyword. The tag pages `/tags/ai/` and `/tags/ai-and-design-systems/` were cross-checked. `bradfrost/skills` was cloned at `6bf0293` (2026-11-13). Also checked: the public course catalogue (`learn.bradfrost.com/lessons.json`) and bigmedium.com.

**Others.** The primary pages were fetched in full. brandstructure.design renders client-side, so it was read in headless Chromium. GitHub was read through `gh api`, and arXiv through the export API and HTML full texts.

**Spot-checked by hand after the crawl** (curl, string match on the page):
- Kaelig, SeattleJS: "Off-brand code looks fine in review — and ships", "More than one source of truth means zero.", "Tokens are a contract, not a file format."
- Kaelig, study: "Hand-written agent docs rot. These can’t.", "Instruction hopes the model complies. Structure checks.", "None of them trust generation."
- Brad, vibe-killer `THE-TELLS.md`: "decoder, not a hit list", "Count them". No "monospace" or "stripe" appears in the file.
- Sam: the "about as many runs… (36 to 35)" wording and the 240 formula.
- Sagray: the thesis sentence. Neither "isn't a tool problem" nor "read literally" appears in the article.
- Derek: "Its rule is one I’d apply everywhere: “absence is not zero.”"

**Unfetchable or paywalled:**
- **YouTube auto-captions** came back empty, so every Kaelig and Brad video talk or podcast is described from its description only. The exception is Wake Up Excited, which publishes a transcript.
- **Brad's course videos** are paywalled. Only the catalogue's machine-style summaries are public, and none of those is a Brad quote.
- **X/Twitter** needs a login and wasn't fetched.
- **The private sources cited in Brad's specs** (Notion, Descript, Slack) can't be read.
- **The InVision interview with Brad (2017)** now redirects to miro.com.

**On authorship of `bradfrost/skills`.** 54 of its 75 commits carry `Co-Authored-By: Claude`. Its CLAUDE.md says "Every word in this repo is published under Brad Frost's name". `docs/specs/*` refers to him in the third person ("Brad requested…"). Cite it as "Brad Frost's skills repo says…", not "Brad wrote…".

---

## Part 1. Catalogue

### Kaelig Deloumeau-Prigent

**Employers:**
- Current: Mercury. His homepage says "At Mercury, I work on design systems and prototyping tooling". No start date is published.
- Before that: Intuit, Principal Designer, Mar 2025–Apr 2026 (résumé). Also Netlify, Shopify (Polaris, 2017–2021), Salesforce (SLDS, 2015–2017), the FT, BBC and The Guardian.
- He founded and co-chairs the W3C Design Tokens CG (résumé: "June 2019 - Present").

Writing about Polaris and SLDS is former-employer material, and he doesn't flag that in his study. Writing about IDS and Mercury is first-party.

**K1. "Building design system components with agent teams"** (2026-04-22). https://www.kaelig.fr/design-system-components-with-ai-agent-teams/ (the menu title says "…with AI agent teams"). First-party: the Intuit Design System Menu component, built with IDS's MCP tools.
- **What it describes:** an 8-agent Figma-to-React pipeline in three phases (Understand, Build, Verify). Agents hand off through markdown files with required fields.
- **His sort of 34 findings from his own retrospective:** 18 "Agent needs a rule", 9 "Tooling needs improvement", 6 "Human judgment required".
- **Mechanisms:**
  - a deterministic quality score with a hard stop below 80%;
  - a [BLOCKING]/[CONCERN]/[SUGGESTION] push-back protocol;
  - iteration budgets;
  - a Visual Reviewer that grades 9 dimensions as PASS/MINOR/MODERATE/CRITICAL, which he calls "the most GAN-like part of the system";
  - six permanent human gates.
- **Numbers:**
  - "Design token hallucinations: 27/27 in v0.2. Zero from v0.3 onward. Three rules."
  - Automated tools catch "approximately 30–50% of WCAG violations". axe missed two Level A violations that VoiceOver caught.
- **Quotes:**
  - "because “correct” and “excellent” are different things. The pipeline could follow rules but it couldn’t question."
  - "Agents don’t talk to each other. They read and write documents."
  - "Share less context than you think you need."
  - "Here’s the counterintuitive part: adding human gates made the pipeline faster, not slower."
  - "The most honest thing an agent system can do is tell you where it stops."
  - "Agent systems can be confidently, systematically wrong in ways that pass their own validation."
  - "Tests passed because tests check behavior, not visual appearance."

**K2. SeattleJS talk page, "Design tokens — the contract between design and engineering"** (April 2026). https://www.kaelig.fr/2026-seattlejs/ (slide text, no speaker notes).
- **Content:** token layers, DTCG v1 ("v1 stable shipped October 2025."), Style Dictionary and Tailwind `@theme`. Then agents: without context they invent values, and MCP lets the agent "ask, not guess".
- **His proposed MCP tools:** `get_tokens(category)`, `get_component(name)`, `list_themes()`, `validate_against_tokens(code)`.
- **Quotes:**
  - "More than one source of truth means zero."
  - "Off-brand code looks fine in review — and ships"
  - "Plausible. Off-brand. Already in production."
  - "Tokens are a contract, not a file format."

**K3. "The OpenID Foundation gets a UI Factory"** (Frontier Creatives vol. 04, October 2026). https://www.kaelig.fr/2026-frontier-creatives/ (slides plus full speaker notes). Volunteer work, not an employer.
- **What he did:** redesigned the OpenID Conformance Suite with agents under his own rule, "I don't write the code".
  - Checks were done by "a tiny program or an adversarial agent", with 46 agents running at once.
  - He "caught every one of these [bugs] by eye".
- **A maintainer's failure:** the maintainer's agent built a feature off-system because the rules lived on Kaelig's laptop. The fix was a shared AGENTS.md with reasons in it.
- **Quotes:**
  - "Agents copy the kitchen they walk into."
  - "Don't write a better prompt. Write a better error."
  - "Agents pushed these pixels. They didn't see what was wrong. I saw it in a second, with eyes I trained doing the work by hand, for years."
  - "'The root cause is information placement, not skill.'"
  - "Search for 'because'. No 'because'? Probably no why."
  - "Better for users? No data yet. … A person has to go ask."

**K4. *State of AI in Design Systems*, July 2026** (data 2026-07-26/28, pages regenerated 2026-12-08, CC BY 4.0). https://state-of-ai-in-design-systems.netlify.app/
- **Method:** "Research agents (Claude Opus 5) gathered the data… coordinated by a lead model (Claude Fable 5)."
- **Scope:** 21 systems and 165 techniques, "Grouped into 11 categories".
  - Techniques by category: validation loop 31, prohibition 28, curated context 23, tool-gating 22, token enforcement 15, exemplars 11, instruction files 11, registry metadata 9, scaffolding 7, design–code mapping 4, other 4.
  - What systems ship: official MCP 18/21, official skills 18/21, llms.txt 15/21; 8/21 mention evals.
  - Maturity: 15 rated ai-native, 5 invested, 1 emerging.
- **Earlier counts were lower.** His 2026-08-07 Bluesky post and the repo description say "150+ techniques" and "20 design systems".
- **Quotes from `insights.md`:**
  - "Hand-written agent docs rot. These can’t."
  - "None of them trust generation. They check it mechanically and make the agent fix what fails."
  - "Instruction hopes the model complies. Structure checks."
  - "Give the machine interface the care you already give the component API. That is the part of this worth copying."
  - "The baseline has won 50 of 91 nights. Agent-facing artifacts are becoming measured, versioned software."
- **His caveats:**
  - `questions/evals.md`: "It is the main reason this report rates surface area rather than quality: there is not enough public measurement to rank anyone."
  - `questions/ai-maturity.md`: "Nobody in this study published head-to-head quality numbers that would support a ranking".
- **`reading.md`** is his own annotated list. It covers Sagray, Sam Rose, Vercel's design.md post and Murphy Trueman. Of Vercel's comparison he writes: "39 known failures with the file against 91 without… six pages are too few to claim quality."

**K5. Résumé PDF** (created 2026-07-07). https://www.kaelig.fr/Kaelig-Deloumeau-Prigent-Resume.pdf
- "turning a Figma component into up to 90% production-ready code"
- "Trained 1,000+ designers, engineers, and non-developers to set up and run AI agents"
- "March 2025 - April 2026"
- Mercury isn't listed.

**K6. Wake Up Excited! ep. 32, with Brad Frost** (recorded 2026-08-14, published 2026-10-23). Auto-transcript: https://wakeupexcited.show/episodes/32-kaelig-deloumeau-prigent/transcript/
- He demos the study's audit tools on Brad's Eddie system, and is between jobs ("I had just quit my last job").
- Quotes:
  - "'AI just built a whole website compliant with my brand, and all I needed was a design.md file.' … I'm like, 'I wanna believe you,' but the whole, like, I one-shotted this, story is nice for LinkedIn, but in reality, what actually happened?"
  - "[Astryx] from Meta is the best at doing that. They have nightly evals… It's a costly but effective way to do it."
  - "fix your foundation because it's garbage in, garbage out".

**K7. GitHub `kaelig/react-craft`** (last push 2026-03-12). The public form of the Intuit pipeline, as a Claude Code plugin.
- `/react-craft:eval` runs 4 fixtures through "9 deterministic graders" and "4 LLM-as-judge graders" (Code Quality, API Design, Faithfulness, Brief Completeness). Each judge scores 1–5 against a rubric with calibration examples.
- A fixture that drops more than 0.10 fails the regression gate.
- **None of the LLM judges scores visual design.**

**K8. GitHub `kaelig/mercury-admin-map`** (created 2026-10-03). First-party: his current employer.
- Maps demo.mercury.com: 915 screens, 66 journeys, 236 design-system issues.
- WCAG 2.2 AA audit: "835 verified failures…, 433 scanner findings withdrawn by verifiers". "Sonnet agents try to disprove every finding on the live demo."

**K9. LinkedIn** (public post pages):
- **2026-11-11, re-share of Sagray.** His whole text: "Aaron is on point. Read this for clear steps and context on getting your design system AI-friendly right now."
- **2026-11-18:** "invest in your frontend foundations. … The amount of gardening that goes into it is what makes Builder Mode possible…"
- **2026-12-07:** "love this up-to-date, high-level guide from Sam Rose…"

**K10. Bluesky** (@kaelig.fr):
- 2026-08-07: "AI-ready design systems have stopped asking models nicely 🫣 Polaris: “You cannot trust your trained knowledge” 🫡 Primer: “CRITICAL: CALL THIS FIRST”…"
- 2026-04-22: "Output is design-system-team-grade. In a few spots I think the pipeline made better calls than I would have!"

**Description only (no transcript could be fetched):**
- **The Loop with Pegah & Cris, "Can AI See the Whole System?"** (2026-11-18, https://www.youtube.com/watch?v=DvGqknVOVEQ). The most relevant unread item. Its chapters include "Evals, mechanical correctness, and design judgment", "Multi-agent design critiques and hill climbing" and "Human designers versus AI judges". **Transcribing it is the top follow-up.**
- **CascadiaJS 2026**, "Design Tokens: Getting Agents to Follow Brand Guidelines". It has a chapter "Fighting UI Slop".
- **Dive Radio**, 2026-11-06 (the study) and 2026-11-20 (Mercury Builder Mode).
- Also: Wireframe Live "Special Agents", The Question ep. 074, Knapsack "Tokens, Tokens, Tokens", and the CSUN 2026 and Denver Product Summit panels.

**Skipped as not relevant:**
- Pre-agent token and DesignOps material: "Introducing Design Systems Ops" (2016; 403), "Questions I Ask…" (2022), the Sass book, 2014–2023 talks and podcasts, and the 2023 Figma piece.
- His job-search `skills` repo.

### Brad Frost

**Employer:** independent (Brad Frost Web LLC, and Big Medium earlier). His agent work is commercial: the `bradfrost/skills` README calls the skills "practical accompaniments to detailed video lessons covered in AI & Design Systems", his paid course with **TJ Pitre (Southleft)**. Station 01 of ds-inspection promotes Southleft's MCP. His demo system, Eddie, is his own.

**B1. "AI and Design Systems"** (2024-02-27). https://bradfrost.com/blog/post/ai-and-design-systems/ (also on Big Medium, bylined Brad Frost, Kevin Coyle and Ian Frost)
- Lists use cases: component boilerplate, translating between frameworks, tests, accessibility review, docs. AI is a junior developer whose work humans review.
- Quotes:
  - "When you train a LLM on a design system's codebase, conventions, syntax and documentation, you get a component boilerplate generator on steroids."
  - "We're skeptical of general-purpose AI code generators and err on the side of solutions that are closely tailored to the organization's hard-won conventions and architecture."

**B2. "The future is built on solid foundations"** (2024-06-15). https://bradfrost.com/blog/post/the-future-is-built-on-solid-foundations/
- "It turns out that high-quality input yields high-quality output, so the sturdier the design system foundations are the better AI-powered results are going to be."

**B3. "The already-here future of prototyping"** (2024-09-19). https://bradfrost.com/blog/post/the-already-here-future-of-prototyping/
- "coupling this generative creative approach with the sturdy foundations of a design system yields some truly impressive results."
- "Sure, the window dressing might not be perfect"

**B4. "Design Systems Q&A"** (2024-11-15). https://bradfrost.com/blog/post/design-systems-qa/
- "If you adopt Material Design, for example, your products will look like Google's products." The text first appeared in "A Global Design System" (2024-01-09), as an argument for a theme-less global system. It isn't about AI.
- "A design system provides welcome constraints and predictability"

**B5. "Introducing our new course: AI and Design Systems"** (2025-11-24). https://bradfrost.com/blog/post/introducing-our-new-course-ai-and-design-systems/ A sale post.
- "design systems deliver quality UI infrastructure and crucial organizational context that can help keep AI on the rails."
- "We feel it's really important to treat AI with simultaneous curiosity and skepticism."

**B6. "Agentic Design Systems in 2026"** (2025-12-16; Storybook webinar, video only). https://bradfrost.com/blog/post/agentic-design-systems-in-2026/
- "This is what distinguishes DS+AI from vibe coding; the AI is deliberately constrained to using the high-quality design system materials to ensure what's being generated adheres to the organization's established standards."

**B7. "Real-Time UI"** (2026-03-02). https://bradfrost.com/blog/post/real-time-ui/
- "Create prototypes that are built using your organization's best practices rather than whatever AI decides to randomly generate."

**B8. "Storybook MCP with Dominic Nguyen"** (2026-04-06). https://bradfrost.com/blog/post/storybook-mcp-with-dominic-nguyen/
- The AI builds a search feature from existing components, then runs "it through Storybook's testing gauntlet, and catch a real accessibility issue".

**B9. "Mouth Coding"** (2026-04-20). https://bradfrost.com/blog/post/mouth-coding/
- "if we're trying to make something real we need to be able to answer 'Is it good?' with a resounding 'yes!'"
- "Additional context — Existing artifacts, agreed-on values, goals, context, constraints"
- "Human taste, judgement, critical thinking, and skills — And here is the sauce: humanity!"
- "we have a rule not to let AI author copy"

**B10. Newsletter, "Chapter 4 is done"** (2026-08-26). https://bradfrost.com/newsletter/archive/chapter-4-is-done-and-we-re-now-in-the-home-stretch/
- "'The Steel Curtain' to describe the line of defense of CI testing, gates, and evals put in place to prevent AI slop and human errors from making their way into production."
- "AI & Design Systems help ship quality work that adheres to your hard-earned organizational standards."

**B11. Newsletter, "Chapter 3 is done"** (2026-07-14). Eddie's inspection went "70/100 → 83/100, 61 issues closed, 17 PRs merged, 1 MCP published".

**B12. "Skills to pay the bills…"** (2026-11-18). https://bradfrost.com/blog/post/skills-to-pay-the-bills/ Launches the repo and credits "Opus 5.5".
- "you don't hook AI rocket boosters up to a design system that's rickety, out of sync, and poorly documented."
- "Most people (including me!) received a terrible first score"

**B13. "Putting AI & Design Systems to work"** (2026-11-20). https://bradfrost.com/blog/post/making-better-products-with-design-systems/ Introduces vibe-killer and ds-ai-rails.
- "I committed to figuring out how to get AI to consistently, reliably, and faithfully use my design system."

**B14. `bradfrost/skills`, `ds-inspection`** (MIT, "Copyright (c) 2026 Brad Frost Web LLC"; added 2026-08-26 in `e10b458`; read at `6bf0293`).
- **Shape:** ten stations, each scored, totalled "/100" and framed as "a conversation starter, not a grade". Voice: "automotive-garage warmth, zero shame".
- Station 05, testing and evals:
  - "deterministic checks scripted where possible, LLM-as-judge for the subjective parts, with the judge grounded in real context (conventions docs, design.md)"
  - "Keep humans at the end of the loop."
  - "Green checkboxes aren't the goal; *trust* is."
- Station 09, the generation test: "give an agent the system's docs/context and ask it to build a small composition — a settings form, a card grid. Watch where it trips". Also "No generation test, no confirmed green." and "Agents get the *what*, miss the *how* and *when*."
- Station 10: "**Weak, generic output is this station's warning light** — even with everything technically wired."

**B15. `bradfrost/skills`, `vibe-killer`** (added 2026-09-10 in `be273c2`, edited 2026-09-13). `skills/product-design/vibe-killer/`.
- **What it is:** it converts a vibe-coded page onto a design system.
- **`reference/THE-TELLS.md` lists 30 tells:**
  - Visual: violet gradient hero, gradient text, glassmorphism, emoji icon tile, three-up feature grid, stat strip, "testimonials from nobody", the pill badge above the headline (including "✨ Now in beta"), the dark-light-dark sandwich, hover lift.
  - Also CSS, markup, copy (including "Sparkles as punctuation") and accessibility tells.
  - A section of things that look like tells but aren't.
- **Quotes:**
  - "**This file is a decoder, not a hit list.** … A gradient band is not a design requirement, it's a model reaching for the only way it knows to say 'this is the top of the page.' The top of the page is the thing you map."
  - "What identifies a vibe-coded page is the *stack*: six or eight of these at once, all at their default values".
  - "**Count them.** … 'This page had 14 of the 30 tells' lands harder than 'this page was AI-generated.'"
  - "If your evidence is one item from this section, you don't have evidence."
- **Mapping:** phase 2 gives six dispositions: Swap, Compose, Template, Delete, Gap, Keep. The target is the *design system's* component or token ("Your system's rules win").

**B16. `bradfrost/skills`, `ds-ai-rails` and `docs/specs/ds-ai-rails*.md`** (2026-11-03, `fa4c5ff`, a draft PR; research snapshot dated "October 22, 2026"). Agent-written in style.
- On quality vs compliance:
  - "**Purpose and design quality:** … receives human review for usability, craft, and appropriate expression. System compliance alone cannot establish these qualities."
  - "Keep three judgments visible: mechanically tested behavior, adherence to the organization's system and guidance, and human evaluation of the experience. … Do not collapse them into a single model-generated quality score"
  - "Agent review supplements those checks and human judgment; an agent declaring its own work correct is not independent proof."
  - "Code can establish which properties are implemented without fully explaining when a component should be used."
  - "If generated UI copies a bad example, fix and verify that example"
- On the Atlassian post: "motivates comparing outcomes rather than assuming a context format improves reuse. Neither implementation nor any reported performance figure becomes a universal requirement."

**Course catalogue summaries** (not verbatim Brad):
- "Generating A Footer With And Without System Guardrails": "Some visual polish is still needed, but the point stands".
- "The Steel Curtain": "LLM evals and agent reviews that ask whether the code actually solves what the ticket asked for".

**Skipped:**
- Ethics and mood pieces: "AI and harm" (2024-05-02), "A Designer's Thoughts About This Moment in AI" (2026-03-09), "Grief in the AI Age".
- Voice-coding and creativity posts: "I redesigned my website without touching my keyboard", "The Creative Infinite".
- Sale and course-update posts, unless quoted above.
- "Vibe code is legacy code" (a link post).
- Every non-AI post from 2024 on: Frostapalooza, ADHD, governance and so on.
- Atomic Design and its repo, which have no AI content.

### Sam Rose

**Who he is:** a design engineer, Senior Software Engineer on Shopify Polaris 2021–2026. He "left in August 2026", and his homepage says "I'm looking for my next role in design engineering or design systems." His toy system and harness are his own; Polaris isn't evaluated.

**S1. "Teaching agents your design system"** (2026-12-07). https://samrose.me/blog/ds-harness/
- **Harness:** generated docs, AGENTS.md, a `ds` CLI, generate → check → fix, and evals on `@acme/ds` (6 components, 8 tasks), run with `claude -p`.
- **Scoring:** deterministic only: "It is fully deterministic, fast, and repeatable (i.e. no LLMs in the check)."
- **Results, out of 40, without → with the harness:** Haiku 5.5 26→36, Sonnet 5.5 35→40, Opus 5.5 32→40.
- **Haiku ablation (passes):** none 26, docs 35, docs-cli 34, docs-cli-agents 38, full 36.
- **Quotes:**
  - "5 runs x 8 tasks x 2 variations x 3 models = 240 total"
  - "Haiku with the harness passed about as many runs as Sonnet without it (36 to 35), at about a sixteenth of the cost per run, and more than Opus without it."
  - "The docs accounted for most of the improvement."
  - "The edit hook made no difference here."
  - "the eval revealed that the system's skill wording was too weak to consistently be picked up."
  - "This post follows the harness model presented in Robin Di Capua's A design system harness as a concrete companion example."

**S2. `sam-b-rose/design-system-harness` README** (MIT; created 2026-11-23).
- "Read differences of one run out of five as noise."
- On `review-ui`: "Anything that looks wrong without a rule to cite goes in a separate list, which shows where the design system needs a new rule."
- Under "What this example leaves out":
  - "**An LLM grader.** Intent checks are deterministic matches on JSX. They can't judge copy or visual hierarchy."
  - "**Composition and journey rules.** The rules cover single components."

**S3. "Ship fast, avoid slop"** (2026-12-13). https://samrose.me/blog/avoid-slop/ A short opinion piece.
- "Design taste and product alignment still take time to bake"
- "When design principles are codified, tokens contain proper semantics, and the component patterns can be composed and explained, expressiveness emerges! Unique, opinionated, and specific to the product and brand."

### Aaron Sagray

**Who he is:** VP of Design at Mural (2025–), previously at Roblox, YouTube and Google. His team is building a design-system MCP. He publishes no data of his own.

**A1. "A Design Stack That Produces Repeatable Results"** (2026-11-10). https://sagray.com/articles/a-design-stack-that-produces-repeatable-results
- **Argument:** the design system is "design's woodworking jig". He surveys agent-ready systems (Astryx, Primer, ADS, Carbon, Storybook, Figma, SmartHR, v0) and defines six parts of an agent-ready system: tokens, metadata, usage, examples, delivery, and enforcement/feedback.
- **Reprints Atlassian's benchmark** without its "context available" column, and closes with checklists.
- **Quotes:**
  - "Inconsistent output is a harness problem. For a design org, you already own the most important jig in the shop. It’s your design system. The question is whether an agent can read it."
  - "An agent reads every word, has no social context, and fills gaps by improvising. … the work is repackaging it for a literal reader."
  - "Standard formats don't come with standard content."
  - "It's benchmarked. The same tasks run with and without the system, scored on accuracy, tokens, and turns, re-run on every major release and model change."
  - "Second-designer test passed. Someone who didn't build it gets acceptable output on the first attempt, with no verbal coaching."
  - "Reference set stored. Three sample inputs, their known-good outputs, and the eval owner's rubric sit beside the skill…"
  - "Hold those constant and the distribution narrows to something a team can rely on."

**A2. Sagray's own LinkedIn post sharing A1** (~2026-11-10; it's the content Kaelig re-shared):
- "But inconsistent output isn’t a tool problem. It’s a harness problem. … Agents read literally, and they fill every gap with a guess."

**A3. "The Mental-Model Reset"** (2026-07-03).
- "Run the same prompt in your favorite UI generation tool twenty times and pin the outputs side by side."
- Sort them into "three piles — great, acceptable, not okay … Fight about the piles … Write down every disagreement as a draft rubric line"
- "twenty runs of one input beats five runs of four inputs."

**A4.** "Org Design for an AI-Native Design Org" (2026-06-19) introduces an eval-owner role. "Same Profession, Different Job" (2026-12-01): "The goal is a system that can check a prototype against our standards before a human ever looks at it."

### Robin Di Capua

**Who he is:** a systems designer on GetYourGuide's design-system team. Brand Structure is his own consultancy site (© 2026 Brand Structure, no reuse licence).

**R1. "A design system harness"** (2026-11-07). https://brandstructure.design/articles/a-design-system-harness/
- **Argument:** the design system tells "the official story". The harness delivers, constrains and verifies, through progressive disclosure and guardrails. Its parts: AGENTS.md "the map", skills "recipes", structured data "ingredients", tools and hooks "equipment".
- **Quotes:**
  - "The design system provides the what: tokens, component contracts, usage rules and guidance. The harness provides the how…"
  - "But readiness is not judgment. The system defines what good decisions look like; the harness makes sure the agent applies them, helping it choose components, structure layouts in context, and recognize when a rule applies."
  - "how do we encode intent and judgment so that this non-deterministic tool follows our guardrails and makes choices aligned with our product?"
  - "Evals scored against team baselines measure consistency, design intent, and agent judgment over time…"
  - "To be successful a design system needs a point of view and needs to be opinionated otherwise it's just a component library used to build whatever."
- **His Brad quote:** "…the official story of how an organization designs and builds digital products."

**R2. "Specs Stop at the Component. Governance Doesn't."** (2026-08-30).
- "Deciding whether you're at the end of a checkout is a judgment about meaning, and no schema makes that judgment for you."
- "The system team owns what's true everywhere. Product teams own what's true in their flow."

**R3.** "Encoding intent" (2026-07-08): "product teams often make design decisions that have nothing to do with UX best practices." "Agentic design systems codebase navigation" (2026-04-28) has six phases ending in "Verify".

### Matt Rose

**Not found.** Searches turned up no designer named Matt Rose writing about agent-built UI or evals in 2025–2026. The name is probably a slip for Sam Rose.

### Atlassian (first-party: authors Kylor Hall, Principal Prompt Engineer, and Andrew Campbell, Senior Design Technologist)

**AT1. "Atlassian's DESIGN.md is here: what we learned testing portable design context in practice"** (2026-06-15). The canonical URL is under `/blog/how-we-build/…`; the `/ai-at-work/` URL in our docs also resolves.
- **The comparison:** no context vs MCP vs skill vs DESIGN.md, on a login-screen task.
- **What was measured:** tokens, time, turns and an estimated "context available" %. **There is no correctness or quality measure.**
- **What wasn't stated:** no n and no model. The table is captioned "A example suite of results from our internal test playground."
- **Quotes:**
  - "required ~92% more tokens, took longer to produce results, and had ~2.7x the variance in token consumption between runs."
  - "DESIGN.md was more likely to re-create components rather than use the existing system"
  - "These results should not be seen as conclusive; this blog is not a research paper."
  - "not a replacement for richer design system tooling."

**AT2. `atlassian.design/DESIGN.md`** (81 KB, revision 0.0.7). "This file is for generating UI in the style of Atlassian's system, not for use generating production screens inside Atlassian apps".

**AT3. "Teaching AI to speak our design language"** (2026-06-02). Claims "4.9% more accurate code, generated 11% fewer errors, completed tasks 34% faster…" for MCP with structured content. "Accuracy" isn't defined.

**AT4. The CLI post** (2026-09-16). It uses "a bank of real front-end tasks, each graded automatically".
- "a benchmark tells you whether the agent succeeded, whereas the transcript tells you whether it succeeded the way you intended"

### Sanity: PJ Onori (Principal Product Designer, writing about his own Sanity UI; formerly on Pinterest's Gestalt; author of the Design System Doc Spec)

**SA1. "How well do agents use your design system?"** (2026-08-26). https://sanity.io/engineering/design-system-evals
- **Tool:** open source, `sanity-labs/design-system-agent-tester`. It reports tries to a clean build, accessibility issues, inline styles, % responsive, visual diffs, tokens and agent feedback.
- **Successful builds, current → new Sanity UI, n=30 each:** Haiku 4.5 3% → 47%, Sonnet 4.6 20% → 90%, Opus 4.8 40% → 100%.
- **Example markers for Sonnet 4.6** (a11y violations / inline styles / responsive): 5.1 / 22.0 / 0% → 0.6 / 6.23 / 93%.
- **Quotes:**
  - "running side-by-side tests where the new system gets docs, chunks and lint rules isn't really a side-by-side test."
  - "they hide when agents struggle with documentation."
  - "I don't think it's possible to measure quality. But you can measure elements of it."
  - "And then there's the eyeball test. This is the least objective measure, but also maybe the most important. None of the builds are winning any design awards."
  - "3-5 iterations are enough… bump it up to 10."

### Derek Niedringhaus (author of OODS Foundry and Stage1, his own tools, which he promotes)

**D1. "Context isn't compliance"** (2026-09-29). https://derekniedringhaus.substack.com/p/context-isnt-compliance
- **Argument:** design-system MCPs stop at access. Checks report what failed, not what they didn't cover. Product business rules sit outside the design system.
- **His proposals:** axe/EARL-style outcomes (passed, failed, can't tell, untested) with a content hash. Objects, traits and contexts as the unit of reuse.
- **Quotes:**
  - "looking something up isn't the same as following it."
  - "If a report lists no failures, you can't tell whether the screen passed forty checks or four."
  - "The rules most likely to go unchecked are the ones the design system doesn't contain."
  - "A semantic color token tells an agent how to use a color. The product's own rules decide what a screen should say."
  - "Its rule is one I’d apply everywhere: “absence is not zero.”" ("Its" is Stage1, his own tool.)

**D2. "A design score is only as good as its parts"** (2026-10-07).
- "The measurements can be common. The weights should belong to the team."
- "I found no published comparison with human judgments in the documentation I reviewed for the design scores above."

**D3. "Let the Design System Design"** (2026-09-22). A repair-scheduling example built from product objects.
- "Whether coordinators understand why a job can't be booked remains a question for human testing."

### Other 2025–2026 work that measures agent-built UI (primary sources)

- **Vercel, John Phamous, "How our agents build on-brand pages with design.md"** (2026-08-31). First-party (Geist).
  - Method: a blind A/B review app over "well over 200 runs"; "Alongside the human reviewers, a model judge wrote critiques for each round".
  - Final test: 3 scenarios × with/without, first attempts only. Known failures: "39… 91, which works out to 57% fewer".
  - "people judge the subjective parts that can't be automated, like hierarchy, composition, and whether the page actually gives the reader what they came for."
  - "Use multiple blind reviewers." / "Keep a small holdout hidden while editing."
- **Salesforce, Tiff Zaporteza, on coding agents and product design** (2026-10-01). First-party (SLDS).
  - Each skill is run with and without its guidance on unseen examples. A `validating-designs` skill scores rendered craft.
  - "the evidence an agent designs from should include real research, not only design-system rules."
  - "That's the difference between an agent that produces plausible design and one that produces defensible design."
- **Murphy Trueman, "Design systems need evals"** (2026-07-16).
  - An LLM judge "tracks human judgement well on narrow checks and gets shakier once the calls become subjective".
  - "A token-perfect button can sit inside a broken flow. No eval suite closes that gap".
- **Meta Astryx vibe tests** (already in `README.md` here).
  - Its `universal-eval.ts` has "5 dimensions… No LLM calls — deterministic".
  - Per Kaelig's record, the nightly **design** dimension is scored "by a vision model against designer-reviewed reference images". "No LLM in the enforcement path" describes Astryx's merge and review gate, not the benchmark.
- **arXiv, on judge vs human agreement for UI:**
  - **DesignPref** (2511.20513): designers agree with *each other* at "Krippendorff's alpha = 0.25 for binary preferences"; GPT-5 zero-shot reaches 57.70% against individual designers.
  - **MLLM as a UI Judge** (2510.08783): exact match is ~35–38%; per-factor correlation is near zero for ease of use, comfort and clarity. Models "perform less effectively… when there is a small degree of difference in pairwise tasks".
  - **Wu et al.** (2509.16779): researchers and designers agreed "49.2%, close to random chance" on ranking-style pairs.
  - **ArtifactsBench** (2507.04952): "up to 90.95% pairwise agreement with human experts", but across models of very different capability and with checklist-guided judging.
  - **UI-Bench** (2508.20410) treats automated scores as "ancillary diagnostics" and uses blinded expert pairwise votes as the primary measure.
  - **Design Theater** (2607.22928): tools claim rationales they don't implement.
  - **AMUSER** (2609.22971): LLM–human κ 0.40–0.48 on UX recommendations.
  - **Design Anything** (2610.24771): judges reach κ≥0.60 only for factual constraints.

**Skipped:**
- A Zurb summary of Trueman.
- 1Password, Headway and Codrops posts.
- A Classmethod roundup. It is secondary, and its claim about Astryx conflicts with the source.
- MindStudio and InfoQ on Astryx.
- PerceptUI and UICrit (background only).
- Mercury / Lauren LoPrete: nothing new found. A Tessl "mercury-ui-skills" listing is a third party's.

---

## Part 2. How each source bears on our work

### Kaelig

**K1 (agent-teams pipeline)**
- **H4/H5.** His Visual Reviewer is an LLM evaluator inside the loop, and his own retrospective is the evidence against trusting it.
  - When it reported "all tokens valid", the component "rendered completely unstyled".
  - "Agent systems can be confidently, systematically wrong in ways that pass their own validation."
  - This is the mechanism behind H4's "without the product model it rewards polish": a reviewer can only check what it knows to look for.
  - Our C3/C4 reviewer should therefore be scored against Phil, not against itself. That is already planned for the judge; extend it to the reviewer's BLOCKING calls.
- **The judge finding.** His "correct" vs "excellent" split is the closest published statement of our H1 reframe (systems give adherence) against H3 (design quality).
  - His tier 3 is "Human judgment required", and the gates "made the pipeline faster".
  - His LLM judges in react-craft grade *faithfulness* and *brief completeness*, not design. Our pilot judge behaves like a completeness grader (29/30 for the treatment, κ 0.08 against Phil), which is what his judges are explicitly built to be.
- **Skill.** Conviction 6 and the push-back protocol are faithfully taken. His failure taxonomy is "information loss between agents", not "knew but didn't reach the step" (Part 3).

**K2 (SeattleJS)**
- **H1.** "Off-brand code looks fine in review — and ships" is about token adherence, which is exactly what `analysis/adherence.py` measures (hard values per 100 lines). His slide supports the reframe: the system's job is to remove invented values.
- **Skill.** The skill's opening line uses this as "invents values that 'look fine in review'". The sense is right but the wording isn't (Part 3).

**K3 (OpenID UI Factory)**
- **H3b (reasons).** "Search for 'because'. No 'because'? Probably no why." He fixed a real off-system build by moving *reasons* into a shared AGENTS.md: "The root cause is information placement, not skill." That's independent practitioner support for C2's why-lines over C2-flat, with the same caveat as Yesenia's: it's one case, with no control.
- **H3 (examples).** "Agents copy the kitchen they walk into" is the canonical-examples mechanism. It also predicts the pilot's StockLevel defect spreading to every semantics build.
- **Blind critique.** "I caught every one of these by eye." "Better for users? No data yet. … A person has to go ask." He treats the designer's eye as the measure and admits he has no user data. Our task-based critique is the step between those two.

**K4 (*State of AI*)**
- **The experiment's framing.** He rates "surface area rather than quality" because "there is not enough public measurement to rank anyone", and "Nobody in this study published head-to-head quality numbers". That is the gap this project claims; cite these two lines, not the unverified "post evidence…" quote (Part 3).
- **H1 and system choice.** Validation loops are the most common technique (31). "Tool-gating beats prohibition" is his editorial heading. The counts (28 vs 22) measure how common a technique is, not how effective it is, so the skill shouldn't present it as a finding.
- **H8.** Polaris's "walled garden" stance (it blocks AI crawlers) is a second reason, besides its licence, that the commerce home cell is missing.
- **Skill.** `verification.md` collapses two findings into one (Code Connect vs design–code mapping), turns Cloudscape's llms.txt into llms-full.txt, and gives Astryx's "no LLM in the enforcement path" to the nightly benchmark, which actually uses a vision-model judge (Part 3).

**K6 (Wake Up Excited)**
- **H3/H1 on design.md.** He is sceptical of one-shot design.md claims ("in reality, what actually happened?"). That's the best verified source for "he wants evidence", in place of the unverified "post evidence…" line.
- **The judge.** He calls Astryx's nightly evals "the best at doing that… costly but effective", and their design dimension is a vision-model judge. **He endorses model judging of design; our pilot argues against using it as a quality measure.** This is a real disagreement to state in the essay, not a gap.

**K7/K8 (react-craft, mercury-admin-map)**
- **Accessibility under H1.** His Mercury audit found 835 verified WCAG failures on a mature design system's demo, and K1 says automated tools catch "approximately 30–50%". **A design system doesn't make UI accessible on its own.** H1 says "systems improve adherence and accessibility", and our only accessibility measure is axe. Report axe results as "automated accessibility, a floor", and keep screen-reader experience a human gate, as the skill already says.
- **Method we should copy.** mercury-admin-map has "Sonnet agents try to disprove every finding", and 433 scanner findings were withdrawn. That's an adversarial verifier for findings, applicable to our reviewer's BLOCKING list.

**The Loop, "Human designers versus AI judges" (unread)**
- This is the source most likely to bear on the κ 0.08 finding. Transcribe it before the essay.

### Brad

**B1–B7, B10, B12–B13 (posts)**
- **Thesis, contradicted on framing.** Brad consistently says a design system brings *quality*, not just adherence:
  - "high-quality input yields high-quality output"
  - "deliver quality UI infrastructure and crucial organizational context"
  - ds-inspection station 10: "Weak, generic output is this station's warning light."
- He locates genericness in missing or unreachable *design-system* context, never in missing product semantics.
- That is the strongest practitioner position against "only product semantics make it specific". The invoicing C1 arm, with Primer's published usage guidance, is the test of his position. If C1 with guidance closes most of the C2 − C1 gap, Brad is right and we're wrong.
- **H8.** "If you adopt Material Design… your products will look like Google's products" is a home-turf claim in miniature: a system carries its origin product's look. H8 extends it from look to semantics.

**B9 (Mouth Coding)**
- **H3.** "Additional context — Existing artifacts, agreed-on values, goals, context, constraints" is the nearest Brad gets to a product-semantics layer, and it's a list item, not a method.
- **The critique method.** "'Is it good?'" answered by "Human taste, judgement" supports human picks as the measure.

**B14 (ds-inspection)**
- **The skill's inspection.md** credits it accurately: every borrowed element (N/I, scoped claims, cold re-runs, the generation test, ten stations, the automotive voice, course links, /100) is in the source.
- **H4/the judge.** Station 05 recommends "LLM-as-judge for the subjective parts, with the judge grounded in real context (conventions docs, design.md)".
  - Our pilot judge was deliberately *not* grounded in the design context, and still preferred the semantics-following builds. A judge grounded in the context, as Brad recommends, would score compliance even more directly. That is exactly the circularity our score-sheet rule 6 forbids.
  - **This is the most direct contradiction between his recommended practice and our result.**
- **Generation test vs the stumble test.** His station-09 test ("Watch where it trips… Every stumble marks a context gap") is the skill's stumble test. He treats a stumble as a *docs* gap. The pilot's mode-switch failure is a stumble that *no* docs layer prevented (component semantics), which is a case his framing doesn't cover.

**B15 (vibe-killer)**
- **H9 and the S item.** His tells are a visual list for *marketing pages* (hero, feature grid, testimonials), and conversion goes onto the system's components. Our sameness question is about *app* structure across domains. His list contributes little to H9; Yesenia's account fits it better.
- **Skill.** The decoder idea and the stack idea are his. The skill's "map it to the product's way of saying that" moves his mapping target from the system to the product. That's a fair extension, but it's ours, and two of the skill's headline tells aren't on his list (Part 3).

**B16 (ds-ai-rails)**
- **H1 reframe, strong support.** "Keep three judgments visible: mechanically tested behavior, adherence to the organization's system and guidance, and human evaluation of the experience. … Do not collapse them into a single model-generated quality score". That is our score sheet's structure: B/D rules, adherence and axe, then Phil's picks.
  - It also says "System compliance alone cannot establish these qualities".
  - Cite this (as the repo, with its authorship caveat) in the essay's method section.
- **Component semantics as a layer.** "Code can establish which properties are implemented without fully explaining when a component should be used" is the same observation as the layer-matrix finding (Primer's package has no "when to use").
  - But the spec also says "Do not require separate packages for each layer. A pattern can live in a product repository". That supports the skill carrying component roles when the system doesn't.
- **Canonical examples.** "If generated UI copies a bad example, fix and verify that example" is the StockLevel lesson, and backs the skill's "render a canonical in a real layout before approval".

### Sam Rose

**S1/S2**
- **H1 (replication).** Already reproduced (none 26/40, full 37/40).
- **H7.** The README rests H7 on "Haiku with the harness beat Sonnet without it". He says "about as many (36 to 35)". H7's prior should be "matches", not "beats".
- **Spread.** His "Read differences of one run out of five as noise" supports reporting only differences larger than one run in five at n=5.
- **H4.** His `review-ui` keeps "Anything that looks wrong without a rule to cite" in a separate list. That's a third reviewer outcome our reviewer lacks: not BLOCKING, not ignored, but evidence of a missing rule. It feeds the skill's Harvest step directly.
- **The design-quality axis.** "What this example leaves out: An LLM grader… can't judge copy or visual hierarchy" and "Composition and journey rules" are both what our critique adds. The journey point fits the task-based walkthrough.

**S3**
- **Thesis, partial contradiction.** He says expressiveness "emerges" from codified principles, semantic tokens and composable patterns. That puts specificity inside a well-made design system, the same position as Brad and Robin. It's the alternative H3 has to beat.

### Aaron Sagray

**A1/A3**
- **H6.**
  - "Hold those constant and the distribution narrows" is the real source of H6. Our decisions.md wording "not a better average" is ours.
  - His "twenty runs of one input beats five runs of four inputs" is a design choice we made the other way (n=5 across specs). Consider one 20-run cell per system on one job, purely for spread.
- **The critique method.** His pile-sorting ("great, acceptable, not okay … Write down every disagreement as a draft rubric line") is a way to *derive* a judge rubric from human disagreement. It's the opposite of our order (rubric frozen, then human picks), and could feed rubric v1.3 after the full grid.
- **The second-designer test** ("Someone who didn't build it gets acceptable output on the first attempt") matches the "experimenter wrote the semantics" weakness. A second person writing C2 for one spec would test whether the effect is the semantics or Phil's semantics.
- **H3.** His six-part stack lists *usage* and *examples* as design-system parts. Like Brad, he'd place our C2's component roles and canonicals in the system, not in the product.

### Robin Di Capua

**R1/R2**
- **Thesis, a nuance.** "readiness is not judgment" is the line we use, but R2 adds "The system team owns what's true everywhere. Product teams own what's true in their flow." That matches our layer split (component semantics belongs to the system; product semantics belongs to the product).
  - The prior-art note says he "puts judgment in the harness". That's only half his position. Rewrite the contrast: he agrees product teams own flow rules, and his harness *delivers* them. We claim the product rules are what's missing from most systems, and we measure their effect.
- **H4.** "Evals scored against team baselines measure consistency, design intent, and agent judgment over time" assumes evals *can* measure design intent. Our judge result says a model judge measures whether the intent was followed, which isn't the same as whether it was good.

### Atlassian (AT1–AT4)

- **H6 and cost.** "~2.7x the variance in token consumption between runs" for DESIGN.md. Spread in *cost*, not only in output, is a measure we record (tokens per build) but don't report as spread. Add it.
- **C2 delivery format.** "DESIGN.md was more likely to re-create components rather than use the existing system". `adherence.py` counts hand-built raw controls. If C2's single-file product context has the same effect, C2 builds should show more hand-built controls than C1. The pilot hints at this (primer-react inline styles 15 → 28 under semantics).
- **The README's prior-work row** is accurate ("tokens, time and turns only"), but needs the canonical URL and date (2026-06-15).

### Sanity (SA1)

- **C4 vs C1 and arm design.** "running side-by-side tests where the new system gets docs, chunks and lint rules isn't really a side-by-side test", and aids "hide when agents struggle with documentation".
  - That's a confound in C4 (semantics plus a verification loop): the loop can hide whether the semantics were understood.
  - Report C2's S/D-rule uptake (before any check) separately from C4's.
- **The judge.** "I don't think it's possible to measure quality. But you can measure elements of it." and "the eyeball test… maybe the most important." That is our split between deterministic elements and Phil's picks.
- **n.** He uses n=30 per model per condition. Our n=5 per cell is low by comparison.

### Derek Niedringhaus (D1–D3)

- **Thesis, the strongest outside support.**
  - "The rules most likely to go unchecked are the ones the design system doesn't contain."
  - "The product's own rules decide what a screen should say."
  - "objects, traits and contexts" as the unit of reuse is a product model by another name.
  - Commercial interest: he sells the tooling.
- **Verification reports.** "If a report lists no failures, you can't tell whether the screen passed forty checks or four." Our reviewer already answers pass/fail/can't tell/not checked. Our *deterministic* reports (B/D rules, axe) should also list what each run didn't reach, e.g. "state not reached" captures. The hidden tests probably already record this; make it a column.
- **The judge.** "I found no published comparison with human judgments" for design scores. Our κ is one of very few. With DesignPref's designer–designer α=0.25, a single-designer κ has a low ceiling. **A second human rater on a subset is the missing number:** without it, κ 0.08 can't be read as "the judge fails" rather than "taste is noisy".

### Others

- **Vercel.** The closest published method to ours: a blind A/B review app, multiple reviewers, a model judge "alongside" humans, and a hidden holdout. Their result is in known failures, not quality.
  - **Copy the hidden holdout.** One spec job whose semantics nobody tunes during the pilot-to-grid changes.
- **Salesforce.** "plausible" vs "defensible" design is the same distinction as our "correct" vs "specific". "real research, not only design-system rules" makes research findings a semantics layer.
- **Trueman.** An LLM judge "gets shakier once the calls become subjective" fits our result, and "A token-perfect button can sit inside a broken flow" is our thesis.
- **The arXiv agreement papers.** They predict low judge–designer agreement on close pairs: "less effectively… when there is a small degree of difference". Our C2-vs-C1 pairs are close by construction (correctness at ceiling). So κ 0.08 is expected, and doesn't by itself prove the judge rewards semantics. The left/right-swap evidence and the reasons citing semantics prescriptions are what prove it. The essay should say that.

---

## Part 3. Misattributions: every quote or idea attributed to these people, checked

Verdicts: **FOUND** (as attributed), **NEAR** (real but worded or scoped differently), **NOT FOUND**, or **MISATTRIBUTED** (real, but someone else's). Each fix is the exact replacement text.

### Kaelig

| # | Where | As we have it | Verdict | Source and exact wording | Replace with |
|---|---|---|---|---|---|
| 1 | SKILL.md l.8 | Give it no library and it invents values that "look fine in review" (Kaelig) | NEAR | kaelig.fr/2026-seattlejs/: "Off-brand code looks fine in review — and ships" | `Give it no library and it invents values: "Off-brand code looks fine in review — and ships" (Kaelig Deloumeau-Prigent).` |
| 2 | SKILL.md l.19; verification.md | "more than one source of truth means zero" | FOUND | SeattleJS: "More than one source of truth means zero." | (capitalise: "More than one source of truth means zero") |
| 3 | verification.md | Tokens are "a contract, not a file format." | FOUND | SeattleJS: "Tokens are a contract, not a file format." | none |
| 4 | SKILL.md l.22; verification.md | "hand-written agent docs rot" / "Hand-written agent docs rot. These can't." | FOUND | *State of AI* insights.md, finding 5. "These" means the compiled Mantine, Cloudscape, HeroUI and Astryx files | none |
| 5 | SKILL.md l.24; verification.md | "Instruction hopes the model complies. Structure checks" | FOUND | insights.md, verbatim | none |
| 6 | verification.md | "Give the machine interface the care you already give the component API." | FOUND | insights.md | none |
| 7 | verification.md | "None of them trust generation." | FOUND | insights.md finding 8, continuing ". They check it mechanically and make the agent fix what fails." | none |
| 8 | verification.md claim 4 | "Only 4 techniques map design to code (Figma Code Connect: Carbon, Primer, Coinbase CDS)" | NEAR (two findings merged) | `techniques/design-code-mapping.md`: the 4 design–code mapping techniques are Ant Design, Coinbase CDS, React Spectrum S2 and shadcn/ui. Code Connect is a separate *affordance* shipped by CDS, Carbon and Primer (insights, "Divergence") | `Only 4 techniques map design to code (Ant Design, Coinbase CDS, React Spectrum S2, shadcn/ui); Figma Code Connect ships in 3 systems (Carbon, Primer, Coinbase CDS).` |
| 9 | verification.md claim 4 | technique counts 31/28/23/22 | FOUND | techniques.md; 165 techniques, "Grouped into 11 categories", 21 systems | none |
| 10 | verification.md claim 3 | Polaris skill "you cannot trust your trained knowledge"; Primer "CRITICAL: CALL THIS FIRST." | FOUND | insights.md quotes both; Shopify's own line is "You cannot trust your trained knowledge — always search before writing code." | none |
| 11 | verification.md claim 3 | "Tool-gating beats prohibition." | NEAR (his heading, not a measured result) | insights heading "4. Tool-gating beats prohibition"; question page: "tool-gating works better: 28 prohibition techniques vs 22…" (counts of use, not of effect) | `Tool-gating beats prohibition, in his reading (the study counts how often each is used, not how well it works).` |
| 12 | verification.md claim 2 | MCP tools get_tokens, get_component, list_themes, validate_against_tokens | FOUND, but they're his proposal | SeattleJS slide "A design-token MCP — the tools that pay rent" | add "(his proposed tool set, SeattleJS 2026)" |
| 13 | verification.md claim 5 | "Mantine regenerates its llms-full.txt each release; Cloudscape regenerates daily." | NEAR | insights finding 5: Mantine regenerates "llms.txt, a 4.2MB llms-full.txt and mcp/index.json … on every release. Cloudscape… regenerates llms.txt daily." Cloudscape's `/llms-full.txt` returns 404 | `Mantine regenerates llms.txt and llms-full.txt each release; Cloudscape regenerates its llms.txt daily.` |
| 14 | verification.md claim 6 | "Astryx runs a nightly benchmark and keeps 'no LLM in the enforcement path.'" | NEAR (Astryx's words, and about a different mechanism) | Astryx's repo: "Detection is path-based and deterministic (no LLM in the enforcement path)". This is its merge/review gate. Its nightly benchmark scores design with a vision-model judge | `Astryx runs a nightly benchmark (its design dimension uses a vision-model judge) and keeps its merge gate deterministic: "no LLM in the enforcement path" (Astryx, quoted in Kaelig's study).` |
| 15 | verification.md claim 6 | "Atlassian publishes head-to-head evals" | FOUND, with a caveat | study: "published head-to-head evals… with token, time and turn counts"; his record: "no eval code, prompts, or judge rubric is public" | add "(token, time and turn counts in blog posts; no harness or rubric published)" |
| 16 | verification.md claim 6 | "Agent-facing artifacts are measured, versioned software" | NEAR | insights: "Agent-facing artifacts are becoming measured, versioned software." | add "becoming" |
| 17 | verification.md pipeline | "Agents don't talk to each other. They read and write documents." | FOUND | K1, verbatim | none |
| 18 | SKILL.md l.42; verification.md | separate creation from evaluation; fresh-context reviewers; "Share less context than you think you need." | FOUND | K1: "1. Separate creation from evaluation"; "Give validators fresh context."; the share-less line is verbatim. He says "validators", not "reviewers" | none |
| 19 | verification.md | Visual review up to 5 passes, stop under 2%, revert regressions. Stop when the same error repeats | FOUND, but the last rule belongs elsewhere | K1. "Same error twice = bail" belongs to the Quality Gate and the Accessibility Auditor, not the Visual Reviewer | move "Stop when the same error repeats" to its own line: `The quality gate and accessibility auditor stop when the same error signature repeats ("Same error twice = bail").` |
| 20 | verification.md | "In v1, 27 of 27 tokens were fabricated; three rules got that to zero." | NEAR | K1: "Design token hallucinations: 27/27 in v0.2. Zero from v0.3 onward. Three rules." | `In v0.2, 27 of 27 tokens were fabricated; three rules got that to zero from v0.3 on.` |
| 21 | verification.md | BLOCKING / CONCERN / SUGGESTION | FOUND | K1: "[BLOCKING]", "[CONCERN]", "[SUGGESTION]", "the single most transferable idea in this piece" | none |
| 22 | SKILL.md l.45 (Harden); verification.md | Failure types: knowledge gaps → rules, coordination failures → redesign, judgment gaps → human gates; 18/9/6 | NEAR (numbers FOUND) | K1 principle 6: "Still seeing knowledge gaps? Write rules. Seeing information loss between agents? Redesign coordination. Seeing correct-but-not-excellent output? Add structured space for human judgment." Tiers: 18 "Agent needs a rule", 9 "Tooling needs improvement", 6 "Human judgment required" | verification.md: `Knowledge gaps need rules, information loss between agents needs a coordination redesign, and correct-but-not-excellent output needs human gates.` SKILL.md's three-way Harden list is a fair adaptation; mark it "adapted from Kaelig" |
| 23 | notebook 2026-12-12-inventory-spec-draft; SKILL.md Harden | "knew but the information didn't reach the step", called Kaelig's | NOT FOUND (our phrase) | His closest: "Agents know the rules individually but lose information in handoffs. Research happens but knowledge doesn’t flow." | notebook: `…which is our version of Kaelig's "information loss between agents".` (keep the phrase, unquoted, as ours) |
| 24 | SKILL.md l.27; verification.md | Human gates are permanent, not temporary; the six gates; gates made it faster | FOUND | K1: "I started expecting Tier 3 to be a temporary list… After 16 versions, I believe the opposite."; "adding human gates made the pipeline faster, not slower." | none |
| 25 | verification.md | "'Correct' and 'excellent' are different things." | NEAR | K1: "because “correct” and “excellent” are different things." (mid-sentence); also "But “correct” and “excellent” are different." | `"“correct” and “excellent” are different things."` |
| 26 | verification.md | "Make the system honest about its limits." | NOT FOUND | Closest: "The most honest thing an agent system can do is tell you where it stops." | `"The most honest thing an agent system can do is tell you where it stops."` |
| 27 | verification.md | Intuit agent team "up to 90% production-ready code"; trained 1,000+ | FOUND (résumé only, not the article) | résumé PDF, verbatim | add "(résumé)" |
| 28 | prior-art README | "At Mercury since Sep 2026" | NOT FOUND (inferred) | No date is published. Consistent with it: "I had just quit my last job" (2026-08-14); mercury-admin-map commits from 2026-09-29 | `At Mercury by autumn 2026 (no start date published).` |
| 29 | verification.md | Founder and co-chair of the W3C DTCG; v1 Oct 2025 | FOUND | homepage; SeattleJS "v1 stable shipped October 2025." | none |
| 30 | README prior-work table; prior-art README | He asked people to "post evidence comparing ui quality results with design.md and without" | **NOT FOUND** | Searched his LinkedIn posts (Nov–Dec 2026), Bluesky from 2025-06, kaelig.fr, the study and an exact-phrase web search. X wasn't fetchable | Replace the quote with two verified lines: `His study rates "surface area rather than quality: there is not enough public measurement to rank anyone", and of one-shot design.md claims he asks "in reality, what actually happened?" (Wake Up Excited ep. 32).` If Phil has the original post URL, add it and restore the quote |
| 31 | README prior-work table; prior-art README | Mercury "council of models" grades 800+ screenshots | **NOT FOUND** | The only lead is The Loop chapter titles ("Multi-agent design critiques and hill climbing", "Human designers versus AI judges"), not transcribed | `Mercury's prototyping work, discussed on The Loop (2026-11-18; chapters on multi-agent design critiques and "human designers versus AI judges"; not transcribed).` Drop "800" |
| 32 | prior-art README (Sagray section); kickoff | Thesis "as Kaelig amplified it: 'inconsistent output isn't a tool problem. It's a harness problem… Agents read literally.'" | **MISATTRIBUTED** (Sagray's words) | Sagray's own LinkedIn post: "But inconsistent output isn’t a tool problem. It’s a harness problem. … Agents read literally, and they fill every gap with a guess." Kaelig's re-share text in full: "Aaron is on point. Read this for clear steps and context on getting your design system AI-friendly right now." | `Its thesis, in Sagray's LinkedIn post sharing it: "inconsistent output isn’t a tool problem. It’s a harness problem. … Agents read literally". Kaelig re-shared it ("Aaron is on point").` |
| 33 | README H4 source "Kaelig, Sagray" | the reviewer-with-product-model claim | NEAR (an extension) | Kaelig supplies fresh-context validators and human gates; neither he nor Sagray says the reviewer needs a *product model* | Source column: `Kaelig (separate creation from evaluation), Sagray (enforcement/feedback); the product-model condition is design-memory's` |

### Brad Frost

| # | Where | As we have it | Verdict | Source and exact wording | Replace with |
|---|---|---|---|---|---|
| 34 | SKILL.md l.18 | AI tells (monospace caps eyebrows, coloured edge stripes, gradients, glass, ✨) are marks without a job; each is reaching for something, so map it to the product's way of saying that, or cut it (Brad Frost's vibe-killer) | NEAR (the decoder idea is his; the list and the target are partly ours) | `vibe-killer/reference/THE-TELLS.md` @6bf0293: "This file is a decoder, not a hit list. … it's a model reaching for the only way it knows to say 'this is the top of the page.' The top of the page is the thing you map." Mapping goes to the *design system* ("Your system's rules win"); Delete is one of six dispositions. Monospace caps eyebrows and coloured edge stripes aren't on his list (no "monospace" or "stripe" in the file) | `…each is a model reaching for something (Brad Frost's vibe-killer calls its tell list "a decoder, not a hit list"), so map it to the product's way of saying that, or cut it.` Keep the eyebrow and stripe examples, as the skill's own |
| 35 | ai-tells.md l.5 | several kinds stacked in one file, at default values, is the signature of unreviewed generated UI… (an idea from Brad Frost's vibe-killer) | NEAR | THE-TELLS.md: "What identifies a vibe-coded page is the *stack*: six or eight of these at once, all at their default values"; "If your evidence is one item from this section, you don't have evidence." His unit is a *page* and a count of tells, not kinds per file | `One tell proves little; "the stack: six or eight of these at once, all at their default values" identifies a vibe-coded page (Brad Frost's vibe-killer). ai_tells.py adapts this per file, counting kinds.` |
| 36 | scripts/ai_tells.py l.140 (also the two vendored copies) | `# … (Brad Frost's "count them")` | NEAR | "Count them." exists, but it's about counting tells for a persuasive before/after ("'This page had 14 of the 30 tells'"); the stack is the separate line above | `# unreviewed generated UI (adapted from the "stack" in Brad Frost's vibe-killer). Report the stacks.` |
| 37 | inspection.md l.5 | ds-inspection: "not inspected" instead of guessing; scoped claims; cold re-runs; generation test; ten stations; automotive voice; course links; /100; MIT | FOUND (all) | SKILL.md: "N/I (not inspected) — never guessed"; "Scope claims to what you inspected"; "do not peek at prior scores while gathering evidence"; station 09 "Run the proof…"; voice "automotive-garage warmth"; COURSE-LESSONS.md; "/100"; LICENSE MIT (Brad Frost Web LLC, added 2026-08-30) | Add: `(about two-thirds of the repo's commits are co-authored by Claude)` |
| 38 | SKILL.md l.63 | inspection "adapted from Brad Frost's `ds-inspection`" | FOUND | as above | none |
| 39 | prior-art README (Robin section) | Robin quotes Brad: "the official story of how an organization designs and builds" | NEAR | Robin's quote ends "…designs and builds digital products." Brad's own: "tell the official story of how it designs and builds user interfaces" (design-system-ecosystem, 2023-09-21); "the official story of how an organization builds user interfaces" (a-global-design-system, 2024-01-09) | `Brad Frost ("the official story of how an organization designs and builds digital products", as Robin quotes him; Brad's own 2024 wording is "…how an organization builds user interfaces")` |
| 40 | citing-design-systems.md #16 | Material quote, Design Systems Q&A 2024-11-15 | FOUND, but not original there | first published in "A Global Design System" (2024-01-09) | add "(first in 'A Global Design System', 2024-01-09)" |
| 41 | citing-design-systems.md #17–18 | station 01 benchmark list; "200+ curated entries"; ds-ai-rails-research Atlassian line | FOUND | as quoted; Southleft's README now says "395 Curated Entries"; the research spec is a draft PR, agent-written | add "(Southleft is his course partner TJ Pitre's company)" |

### Sam Rose

| # | Where | As we have it | Verdict | Source and exact wording | Replace with |
|---|---|---|---|---|---|
| 42 | prior-art README | "Haiku with the harness beat Sonnet without it at 'about a sixteenth of the cost per run'" | NEAR | "Haiku with the harness passed about as many runs as Sonnet without it (36 to 35), at about a sixteenth of the cost per run, and more than Opus without it." | `Haiku with the harness passed "about as many runs as Sonnet without it (36 to 35), at about a sixteenth of the cost per run".` README H7 should then read "matches", which it already says |
| 43 | prior-art README | "3 models…, 5 runs per task, 240 runs in total" | NEAR (missing the ×2) | "5 runs x 8 tasks x 2 variations x 3 models = 240 total" | `5 runs × 8 tasks × 2 variations (with/without) × 3 models = 240 runs.` |
| 44 | prior-art README; notebook 2026-12-12-licenses | README lists "An LLM grader" under its limits | NEAR | the heading is "What this example leaves out", which also lists "Composition and journey rules" | `…lists "An LLM grader" under "What this example leaves out"` |
| 45 | prior-art README | ablation table; "The docs accounted for most of the improvement."; CLI only helped with AGENTS.md; hook no difference; import-results | FOUND | as quoted; the failure was "writing plain text inside a card instead of an Alert" | none |
| 46 | prior-art README | credits Robin and Kaelig | FOUND | "This post follows the harness model presented in Robin Di Capua's A design system harness as a concrete companion example." | none |
| 47 | notebook 2026-12-12-sam-license-granted | MIT licence, "Add MIT license", commit d79baf2 | NEAR | `6ced107` (2026-12-12T20:46Z) is "Add MIT license"; `d79baf2` (20:51Z) is the merge of PR #7 | `MIT, added in 6ced107 and merged in d79baf2 (2026-12-12)`. Pinning calibration to d79baf2 is still right |
| 48 | prior-art README | /about "sharing openly what is learned"; homepage job search | FOUND | as quoted | none |
| 49 | prior-art README (Robin section) | "Sam Rose's harness is its 'concrete companion example'" | **MISATTRIBUTED** (Sam's phrase, about his own post) | Sam: "…as a concrete companion example". Robin's article predates Sam's and doesn't mention him | `Sam Rose's post calls itself "a concrete companion example" to it.` |

### Aaron Sagray

| # | Where | As we have it | Verdict | Source and exact wording | Replace with |
|---|---|---|---|---|---|
| 50 | prior-art README, kickoff | thesis "…isn't a tool problem… Agents read literally" | MISATTRIBUTED to Kaelig (row 32) | from Sagray's LinkedIn post, not the article; the article says "Inconsistent output is a harness problem." | see row 32 |
| 51 | README H6 "Sagray ('repeatable results')"; decisions.md "the goal is repeatable results, not a better average" | NEAR | title and "do it repeatably, which is the whole point"; "Hold those constant and the distribution narrows to something a team can rely on." "Better average" is ours | decisions.md: `Sagray: hold the harness constant "and the distribution narrows to something a team can rely on"` |
| 52 | prior-art README | Atlassian benchmark table | FOUND | numbers match Atlassian; Sagray drops its "context available" column (~5%, ~80%, ~80%, ~30%) | add the column, sourced to Atlassian |
| 53 | prior-art README | DESIGN.md led agents to "re-create existing components instead of importing them"; "aren't conclusive" | FOUND (Sagray's paraphrases) | Atlassian's own wording: "more likely to re-create components rather than use the existing system"; "These results should not be seen as conclusive; this blog is not a research paper." | Quote Atlassian directly |
| 54 | prior-art README | Primer MCP `lint_css`, plus a review tool flagging unknown components, invalid props and hardcoded values | NEAR | the review tool is Primer's *Brand* server: "Primer's Brand server checks generated JSX and CSS for unknown components, invalid props, and hardcoded values." | `Primer MCP (lint_css); Primer Brand's server reviews JSX/CSS for unknown components, invalid props and hardcoded values.` |
| 55 | prior-art README | v0 rule; Storybook loop; Astryx gap-report, vibe tests, doctor | FOUND | as quoted | none |
| 56 | prior-art README | "A stored reference set (three sample inputs with known-good outputs)" | NEAR | "Three sample inputs, their known-good outputs, and the eval owner's rubric sit beside the skill" | add "and the eval owner's rubric" |

### Robin Di Capua

| # | Where | As we have it | Verdict | Source and exact wording | Replace with |
|---|---|---|---|---|---|
| 57 | prior-art README | date 2026-11-07; GetYourGuide; © Brand Structure | FOUND | page | none |
| 58 | prior-art README | "The design system provides the what… The harness provides the how" | FOUND (elided) | full: "The design system provides the what: tokens, component contracts, usage rules and guidance. The harness provides the how…" | none |
| 59 | prior-art README; notebook | "readiness is not judgment. The system defines what good decisions look like; the harness makes sure the agent applies them" | FOUND | verbatim (continues "helping it choose components, structure layouts in context, and recognize when a rule applies") | none |
| 60 | prior-art README | "To be successful a design system needs a point of view… otherwise it's just a component library used to build whatever." | FOUND (elided) | "…needs a point of view and needs to be opinionated otherwise…" | none |
| 61 | prior-art README; notebook | "He puts judgment in the harness. Our thesis puts it in product semantics." | NEAR (half his position) | R2: "The system team owns what's true everywhere. Product teams own what's true in their flow."; "no schema makes that judgment for you" | `He has the harness deliver judgment that system and product teams define ("Product teams own what's true in their flow"). We test whether that product layer, which most systems lack, is what changes the output.` |

### Derek Niedringhaus, Atlassian, "Matt Rose"

| # | Where | As we have it | Verdict | Source and exact wording | Replace with |
|---|---|---|---|---|---|
| 62 | verification.md Sources | response: "absence is not zero"; checks should report what they didn't cover | FOUND, but quoted from his tool | "Its rule is one I’d apply everywhere: “absence is not zero.”" (Its = Stage1, his product); "Can't tell and untested are the honest answers." | `(2026-09-29; quoting his tool Stage1's rule "absence is not zero"; checks should report what they didn't cover)` |
| 63 | prior-art README | Atlassian DESIGN.md post URL (`/ai-at-work/`) | FOUND (it resolves) | canonical URL is `/blog/how-we-build/…`, 2026-06-15, by Kylor Hall and Andrew Campbell | use the canonical URL and add the date |
| — | the brief | "Matt Rose" | NOT FOUND | no such author found | none (probably Sam Rose) |

---

## Part 4. Things they propose that we could test and don't, and where they contradict us

### Testable, and not yet in the design

1. **A second human rater** (DesignPref, Vercel's "multiple blind reviewers", Trueman).
   - Designers agree with each other at α≈0.25 on binary picks. Without a designer–designer number, κ 0.08 between judge and Phil can't be read against a ceiling.
   - A second designer rating 20–30 critique pairs gives the ceiling, and a test of whether H3 is Phil-specific (Sagray's second-designer test).
   - This is the cheapest addition with the biggest interpretive payoff.
2. **A judge grounded in the design context** (Brad, ds-inspection station 05).
   - His recommended practice is the circular one. Run it once as a side condition (the judge given surfaces.md) on the pilot pairs. A grounded judge should agree with the treatment even more often, and with Phil no more.
   - That turns a design decision into a published result: "grounding the judge in the conventions makes it a compliance checker".
3. **A third reviewer outcome: "looks wrong, no rule to cite"** (Sam's `review-ui`). Add it to the C3/C4 reviewer prompt and count those findings per arm. It should be higher in C3 (no product context) if H4 is right, since the reviewer sees problems it can't name.
4. **Adversarial disproof of reviewer findings** (Kaelig, mercury-admin-map). A second fresh agent tries to disprove each BLOCKING finding. Report the withdrawal rate per arm. This tests whether C4's BLOCKING calls are "the context enforcing itself" (the skill's own pilot note) or real job failures.
5. **Spread from one input** (Sagray: "twenty runs of one input beats five runs of four inputs"). One 20-run cell (e.g. invoicing, Primer, C1 vs C2) for H6. Spread at n=5 is too noisy to separate arms.
6. **Spread in cost** (Atlassian: "~2.7x the variance in token consumption"). Report token and turn variance per arm beside output spread.
7. **C2 uptake before the loop vs C4 after it** (Sanity: aids "hide when agents struggle with documentation"). Report C4's S/D-rule results from the first build pass, before review, as well as after.
8. **A hidden holdout job** (Vercel). One spec job whose semantics stay frozen through all post-pilot edits, so tuning doesn't leak.
9. **Coverage columns** (Derek: "you can't tell whether the screen passed forty checks or four"). For each build: hidden tests run vs skipped, and captures reached vs not reached, as a column beside the scores.
10. **A pile-sort rubric** (Sagray's three piles). After the full grid, derive rubric v1.3 lines from Phil's per-job disagreements with the judge, then re-test it on held-out pairs.
11. **C1 with guidance vs C2 as Brad's test** (already designed). State it in the essay as testing the Brad, Sam and Sagray position, that a well-made system with usage guidance and examples supplies specificity. If C1 ≈ C2 on Primer but not on shadcn, they're right for systems that publish guidance.

### Where they contradict our results or framing

- **"Design systems deliver quality" (Brad B2, B5; Sam S3; Sagray's six-part stack; Robin's "point of view").** The practitioners we cite as sources mostly put specificity *inside* a good design system: usage guidance, examples, a point of view. Our thesis line "Design systems make agent UI correct. Only product semantics make it specific" is stronger than any of them would sign up to. It's also an empirical claim our C1-with-guidance arm can falsify. Brad's own ds-ai-rails spec, though, separates "adherence" from "human evaluation of the experience", which is our split.
- **LLM judges of design (Kaelig on Astryx: "costly but effective"; Brad: "LLM-as-judge for the subjective parts"; Astryx's vision-model design score).** Both lead practitioners endorse model judging of design. Our pilot says a model judge tracks semantics-following, not the designer (29/30 for the treatment, κ 0.08). The published agreement literature sits on our side for *close* pairs (MLLM-as-judge, DesignPref, Wu et al.) and on theirs for pairs of *very different* quality (ArtifactsBench, 90.95%). The essay should frame it this way: judges separate good from broken, not good from slightly better, and our pairs are the second kind.
- **Accessibility (Kaelig K1, K8).** His evidence says systems don't make UI accessible on their own: automated tools catch 30–50%, and there were 835 failures on Mercury's demo. H1's "adherence and accessibility" should say *automated* accessibility.
- **Generic output as a context failure (Brad, station 10).** He diagnoses genericness as missing system context. The pilot's mode-switch failure (4/59 tabs, regardless of system) is a stumble no system context prevented. That's evidence for our three-layer split against his two-layer one, but only for component semantics, not product semantics.
- **"Tool-gating beats prohibition" (Kaelig).** This isn't a measured result, so it's not a contradiction, but the skill shouldn't present it as one.

---

## Part 5. Their examples of design systems (extends `citing-design-systems.md`)

| Source | System | How it's used | Relationship |
|---|---|---|---|
| Kaelig K1, K7 | Intuit Design System (IDS) | Worked example: MCP tool names (`mcp__ids__get_tokens`), token CSS, Storybook screenshots | First-party (Mar 2025–Apr 2026) |
| Kaelig K8, K9, Dive Radio | Mercury (Builder Mode; demo.mercury.com) | Product map, 236 design-system issues, a WCAG audit with 835 verified failures | First-party (current employer). The audit of his own employer's demo is public on GitHub |
| Kaelig K3 | OpenID Conformance Suite (Bootstrap plus new tokens, e.g. `--oidf-orange-pure`) | Case study with screenshots and AGENTS.md quotes | Volunteer |
| Kaelig K4, K10 | Shopify Polaris | Quotes "You cannot trust your trained knowledge"; the walled-garden critique (blocks AI crawlers) | Former employer (2017–2021), not disclosed in the study |
| Kaelig K4 | Salesforce SLDS | Validate skill, slds-linter | Former employer (2015–2017), not disclosed |
| Kaelig K4 | Primer | "CRITICAL: CALL THIS FIRST"; Code Connect (52 files) | Third-party |
| Kaelig K4 | shadcn/ui | "NEVER fetch raw files…"; evals.json; Incorrect/Correct exemplars; Astryx's baseline | Third-party |
| Kaelig K4, K6 | Meta Astryx | Nightly benchmark ("50 of 91 nights"), "the best at" measuring | Third-party |
| Kaelig K4 | Atlassian ADS | DESIGN.md quoted; head-to-head evals noted, with no published harness | Third-party |
| Kaelig K4 | Mantine, Cloudscape, HeroUI | Compiled or regenerated agent context | Third-party |
| Kaelig K4 | Carbon, Coinbase CDS | Code Connect (~86 and 124 files) | Third-party |
| Kaelig K4 | Ant Design, React Spectrum S2 | The design–code mapping techniques | Third-party |
| Kaelig K4 | Fluent, Nord, Nuxt UI, USWDS, Chakra, daisyUI, MUI, PatternFly | Rated and excerpted; daisyUI as "replacing model taste with a retrieval-backed exemplar set" | Third-party |
| Kaelig K6 | Brad Frost's Eddie | Live audit demo | Third-party (the host's own system) |
| Brad B11–B14 | Eddie | Main demo: inspection 70 → 83/100, a footer with and without guardrails, "20+ websites" | First-party |
| Brad B14 (station 01) | Material, Fluent, Carbon, Polaris, Spectrum, Primer, Lightning, Atlassian | Coverage benchmark list, via Southleft's MCP | Third-party; Southleft is his course partner's company |
| Brad B15, B14 | Forma 36 (Contentful) | Dry-run test bed ("Verified on Forma 36 … 2026-09-10") | Third-party |
| Brad B16 | Atlassian DESIGN.md; Mantine custom-component skill | Prior art in the research spec | Third-party |
| Brad (ds-ascii) | Material Web | A profile file and demo target | Third-party |
| Brad (course, summary only) | City of Helsinki | Example of design-system "ingredients" | Third-party |
| Brad B8 | Storybook / Chromatic | Tooling partner in a webinar | Third-party, a partner |
| Sam S1 | `@acme/ds` (6 components); MUI and Chakra named as training-data defaults | The eval subject; the defaults agents fall back to | His own toy. He's ex-Polaris but doesn't evaluate it |
| Sagray A1 | Astryx, Primer and Primer Brand, ADS, Carbon, Storybook, Figma, SmartHR, v0, 1Password, Serendie | Survey of agent-ready practice | Third-party; his own Mural MCP is mentioned without data |
| Robin R1 | GetYourGuide (context only); Stripe (via Katie Dill); Design System Doc Spec; Spectacular | Conceptual references | Employer named, no internals shown |
| Atlassian AT1–AT4 | ADS; Tailwind/shadcn as a DESIGN.md target | Benchmarked | First-party |
| Sanity SA1 | Sanity UI; Polaris, Carbon, Gestalt as comparisons (no numbers) | Benchmarked | First-party (Gestalt is his former employer's) |
| Derek D1–D3 | Carbon, Spectrum; SLDS and Fluent via Kaelig; OODS Foundry, Stage1 | Examples; his own tools promoted | OODS and Stage1 are his own |
| Vercel | Geist / design.md | Eval subject | First-party |
| Salesforce (Zaporteza) | SLDS | Eval subject | First-party |

**What this adds to the pattern in `citing-design-systems.md`:**
- **Every published eval of agent-built UI with a design system is first-party:** Atlassian, Sanity, Vercel, Salesforce, Astryx, and Kaelig's IDS pipeline. Sam's is on a toy.
- **The cross-system work** (Kaelig's study, Brad's station 01, Sagray's survey) **rates affordances, not output quality.** Kaelig says so: "there is not enough public measurement to rank anyone."
- As far as this crawl found, no published work compares agent output quality *across* third-party systems with a human rater. That's the claim the README can make, with this file as the evidence.
- **Disclosure varies.** Kaelig doesn't flag his former-employer systems in the study. Brad's skills route to his paid course and his partner's MCP. Derek promotes his own tools. Sam is job-hunting and ex-Polaris.

---

## Summary of what we have wrong or overstated

1. **Two Kaelig quotes the README leans on aren't verifiable:** "post evidence comparing ui quality results with design.md and without", and the Mercury "council of models" grading 800+ screenshots. Replace them with his study's "not enough public measurement to rank anyone" and his Wake Up Excited scepticism, unless Phil has the original URLs.
2. **The Sagray thesis quote is credited to Kaelig.** It's Sagray's own LinkedIn wording; Kaelig's re-share says only "Aaron is on point."
3. **`verification.md` has six factual slips about Kaelig's work:**
   - Code Connect merged with design–code mapping;
   - Cloudscape's llms-full.txt (it has none);
   - "no LLM in the enforcement path" placed on Astryx's benchmark (it's the merge gate; the benchmark uses a vision judge);
   - v1 for v0.2;
   - "Make the system honest about its limits" (not found);
   - "knew but the information didn't reach the step" (ours).
4. **vibe-killer is credited for more than it says.** The decoder and stack ideas are Brad's repo's. "Map it to the product's way of saying that", the monospace eyebrow and the edge stripe are ours, and his stack is per page, not "kinds in one file".
5. **Sam's numbers are slightly overstated:** "about as many" (36 vs 35), not "beat"; and 240 needs the ×2.
6. **"Concrete companion example"** is Sam's phrase, credited to Robin.
7. **The framing risk.** Brad, Sam, Sagray and Robin all put specificity inside a good design system. Brad and Kaelig both endorse LLM judges of design. Our thesis and our judge finding contradict both, so the essay should name the disagreement and point to the arms (C1 with guidance; a second rater; a grounded-judge side run) that settle it.
