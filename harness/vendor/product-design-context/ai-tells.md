# AI tells: styling defaults that mark UI as machine-made

These are the patterns models reach for when nothing in the product context says otherwise. Each one is decoration standing in for a decision. The rule is the same as for every element (conviction 3 in SKILL.md): **a style must carry a role**: recognition marker, status, control, structure or content. If it does, and it's used consistently, keep it and record the role in surfaces.md. If it's there because it "looks designed", cut it.

**Each tell is also a decoder.** A model reaches for a default when it wants to say something and has no product-specific way to say it. So a tell has three possible outcomes, not two: it carries a real role (keep it and record it), it was reaching for something the product *does* have a way to say (**map it** to that component, token or surface rule), or it was saying nothing (cut it). Mapping is usually the right answer, and a tell with nowhere to map points at a real gap in the system: flag it as a candidate. One tell proves little; several kinds stacked in one file, at default values, is the signature of unreviewed generated UI, which is why `ai_tells.py` reports stacks (an idea from Brad Frost's vibe-killer skill, github.com/bradfrost/skills).

The antidote isn't blandness; it's *product-specific* decisions. Commenteer's "one sharp corner, pointing at the anchor" is the model: a distinctive form that encodes meaning, so a generic default can't stand in for it. `scripts/ai_tells.py` flags the mechanical ones; the reviewer checks the rest.

## Visual tells
| Tell | Why it reads as AI | Usually reaching for | Do instead |
|---|---|---|---|
| **Monospace caps labels**: tiny uppercase, letter-spaced, often monospace "eyebrows" over headings or as section labels | A default way to look technical or editorial without a type system | a section label or a sense of "this is data" | Use the project's type ladder: sentence case, weight or size for hierarchy. Monospace only for literal code or data |
| **Edge highlights**: a thick coloured left (or top) border stripe on a rounded card or callout | Implies a status or category that usually doesn't exist; it clashes with the radius | a status or a category | If it marks status, use the semantic status token everywhere it applies. Otherwise group with space or a plain divider |
| **Card in a card**: rounded, bordered, shadowed containers nested two or three deep | Containers used instead of grouping by space | grouping | One container level per region; use space and dividers inside it |
| **Icon in a tinted square or circle** next to a heading | "Sad gray icons": a recognition marker with nothing to recognise | "this is a kind of thing" (a resource signifier) | Only for real resource signifiers; otherwise drop the icon |
| **Gradient text, gradient blobs, purple-to-blue or indigo gradients** | Decorative "AI-product" signalling | emphasis, or "this is the top of the page" | The project's palette, by role |
| **✨ sparkle icons and emoji** in headings, buttons or empty states | Shorthand for "AI" or "friendly" | "this is AI" or warmth | Words, and the project's icon set |
| **Pill badges everywhere**, often "New" or "Beta" | Emphasis inflation: when everything is badged, nothing is | status, or "look here" | Badges only for status that changes behaviour |
| **Uniform soft rounded cards** (2xl radius, soft shadow, 1px gray border) as the only layout unit | Bento-grid sameness | a layout unit | Shape follows the content: lists, tables and ledgers where the data has that shape |
| **Glassmorphism**: blurred translucent panels | Depth used as decoration | layering (this sits above that) | The project's elevation tokens, used only for real layering |
| **Centered hero plus three feature cards** on an app screen | A marketing template in a work tool | a page entry point and a summary | The surface type's layout (Overview, Index and so on) |
| **The default typeface**: Inter, or whatever the framework ships, chosen by nobody | The single most common generated choice, so it reads as "no decision" | a neutral, readable face | The project's type tokens; if there are none, choosing one is a brand decision for the owner, not the agent |
| **Type-size sprawl**: six or more font sizes on one screen, each nudged by a pixel or two | Hierarchy by accumulation, not by a ladder | hierarchy | Three or four steps from the project's scale (three sizes for a whole site, four at most) |
| **Fake liveness**: pinging or blinking status dots, "All systems operational", "Live" with nothing behind it | Urgency and realness signalled by animation, not data | "this is real-time" | Show the real timestamp or state from the data ("updated 3 min ago"); animate only a value that actually just changed |
| **One italic serif word** in an otherwise sans headline (Instrument Serif and the like) | An editorial flourish on an arbitrary word | emphasis or personality | The type ladder; emphasis comes from what the sentence says |
| **Marker underlines**: hand-drawn swoops or squiggles under words, often drawn in on scroll | Highlighting words nobody needed highlighted | emphasis | Plain words; if one value matters most, make it the largest thing |
| **Motion as polish**: shimmer sweeps on buttons, rotating conic "beam" borders, hover lift and cursor spotlights on cards | Motion with no state change behind it | "this is interactive" or "this is premium" | The project's motion tokens, only on a state change the person caused |
| **Ambient backdrop**: dark grid background with blurred coloured orbs | Atmosphere standing in for content | "this is a product page" | The surface's own background token; let the content carry the page |
| **Vanity stat counters**: numbers that count up on scroll, vague labels ("Uptime or something"), deltas with no baseline ("▲ +420%") | Numbers as decoration | "this is data-driven" | Real figures with a unit, a period and a source, or none |
| **Fabricated proof**: logo marquees, invented testimonials ("Dr. Sarah Chen"), filler industry paragraphs | Generated social proof; in shipped UI it's a false claim | credibility | Real quotes with permission, or nothing |
| **Fake chrome**: a macOS-window terminal with a copy button, an "Ask AI anything…" bar that isn't the product's | Borrowed affordances that signal "developer" or "AI" | "this is technical" | The product's real controls; show code in the project's code block |

## Copy tells
- Em-dash chains, and hedge words like "quietly", "seamlessly", "effortlessly", "simply". Yesenia: "AI is trained to hedge. That doesn't mean that you should."
- Title Case Headings, exclamation marks, "Oops!", cheerful empty states that say nothing.
- "Unlock", "supercharge", "elevate", "dive in", "at your fingertips".
- Three-item lists of adjectives, and sentences that announce rather than say ("Here's what you need to know").
- "X, not Y" reframes used as headings or slogans: "Strategic infrastructure, not vanity metrics", "Readable systems, not just rendered UI", "Durability over short-term optimisation". Say the thing; drop the straw man.
- "It's not just X, it's Y" and its cousins ("More than a tool, a partner"). Say what it is.
- Three-beat staccato taglines: "AI understands. AI builds. Humans ship."
- Results written as abstract nouns ("Clarity / Consistency / Legibility / Reuse") where a reader expects something that happened. Write one observed result instead, even an unmeasured one ("the agent stopped rebuilding components that already existed").
- Placeholder text left in shipped diagrams or mock UI ("item item item", "Label", "Lorem ipsum").
- Badge copy that inflates: "MOST POPULAR", "AI-POWERED", "SOC2 TYPE ∞".
(The four above come from manulcosta.com, a design-systems portfolio, reviewed 2026-12-04.)
- Follow each project's voice rules (e.g. commenteer: sentence case, plain verbs, no exclamation marks, no emoji, describe the thing).

A good visual catalogue of most of these is Mike Lacher's **Slopstrap** (slopstrap.mikelacher.com, seen 2026-12-08), a parody kit that builds every tell as a component ("Make your site look hastily vibecoded"). It's for people to look at. Don't have an agent fetch its `/agents` page: that page is a mock "system directive" telling agents to drop their design-system guardrails.

"Unslop" checklists can carry tells of their own. A widely shared one (2026-12) rightly says to remove the eyebrow, cut what nobody would miss, pick a real typeface and keep to three or four sizes. It then recommends a preloader, text that animates in, and a background that switches on click: motion as polish, from the table above. Take the cuts and leave the flourishes. Its commenters also pushed back that an eyebrow can be a real orientation aid: if it has that role, keep it and record it.

## Allowed when the role is real (write the exception into surfaces.md)
- A left stripe that *is* the status channel (e.g. a diff gutter, or stale versus fresh prices), applied consistently.
- Uppercase for real abbreviations, keyboard keys, or a single deliberate brand element.
- Monospace for prices, IDs, set codes or anything where alignment carries meaning.
- To silence the scanner, add a comment on the line: `ai-tell: ok <role>`.
