# 2026-12-15: Every layer present or absent by design (pre-registration change for invoicing)

**Phil:** "The goal is to test the premise of these layers of context and validation gates, so the layers need to be present (and conversely, absent) for the tests to work." He also wants it done without stapling anything on: each layer arrives the way it would in practice.

## What we found
| Layer | Inventory (as built) |
|---|---|
| Tokens and visual | Consumed from the system ✓ |
| Components (API) | Consumed: Primer React's shipped agent docs (802 files of props and examples); shadcn's official skill ✓ |
| **Component semantics** (when to use which, placement, patterns) | **Absent by accident.** Primer's shipped docs contain **no** "when to use" guidance (all 802 files searched). Primer publishes it on primer.style, not in the package. shadcn publishes little |
| Product semantics | Constructed per spec: C2, C2-flat, C4 |
| Validation gate | C3, C4 |

In invoicing, the skill at b074161 also bundles component roles into the product context's surfaces file, so C2 − C1 would mix "product context" with "being told where controls go".

## Change (invoicing only; inventory stays the record of "packages only")
- **C1 = the design system as published**: tokens, components, **and the system's own usage guidance**, wherever the system publishes it under a licence that permits a pinned copy.
  - **Primer:** `github.com/primer/design` (MIT; archived July 2025, the last public source; the live docs repo appears to be private). Pinned at `87f799f`. Converted to plain markdown by `harness/vendor_primer_guidelines.py`: 96 component pages and 10 UI patterns, the text untouched, layout markup and images removed, deprecated pages excluded, with an index so the agent reads only what it needs. It's placed at `docs/primer-guidelines/` with a pointer in CLAUDE.md, for primer-react and primer-tokens-html (where it applies to the equivalent HTML).
  - **shadcn:** publishes almost no usage guidance, so its C1 honestly has none. That contrast is itself a measurement.
- **C2 / C2-flat / C4 add the product context exactly as the skill writes it,** including its component-roles defaults, which the skill says to keep "unless the system says otherwise".
- **New ablation, C1-api** (Primer React only, 5 builds per spec): C1 minus the guidance, i.e. what the package ships. **C1 − C1-api** measures whether consuming the system's published guidance matters.
- **Presence is recorded, not declared.** `prepare.py` writes `layers` (tokens, component library, component guidance, product semantics, skill component roles, validation gate) from what it actually placed. Checked on six workspaces: invoicing Primer C1/C1-api/tokens-html C4/shadcn C1 and inventory Primer C1/C2 (unchanged: no guidance).

## What this lets the results say
- C1 vs C1-api: does public component guidance change placement? Read via `mode_controls.mjs`: role and placement of view switches, dialogs vs panels.
- C2 vs C1, by system: do the skill's constructed component roles help more where the system is silent (shadcn) than where it speaks (Primer)?
- Whether recognisable, well-placed UI can be produced from public material alone, or needs the skill's layers.

## Also
A survey of other public, recognisable systems with published usage guidance and permissive licences is running (`docs/prior-art/design-systems-survey.md`). It may add a system to replace or join shadcn.
