# Systems

Each system has `scaffold/` (the project every build starts from) and, apart from `none`, `c1/` (what C1–C4 add: the system's own consumer-facing agent docs, plus a one-line pointer). `node_modules` is installed from each `package-lock.json` by the harness. It is never committed.

## Provenance (built 2026-12-12)
All scaffolds start from `npm create vite@latest -- --template react-ts` (Vite 8.4, React 19.3, TypeScript 7.0, oxlint 1.94). Common changes:
- Vite demo content removed (its styles would shape every design).
- `App.tsx` renders nothing.
- `resolveJsonModule` on, so the mock API's JSON import type-checks.
- Scripts: `typecheck` (`tsc -b`) and `lint` (`oxlint --deny-warnings src`).
- Title "App".

| System | Added | Patches, and why |
|---|---|---|
| `none` (C0) | nothing | none |
| `primer-react` | `@primer/react@38.49.0`, `@primer/primitives@11.10.1`; `BaseStyles` at the root; primitives CSS plus the light theme; `data-color-mode="light"` | **npm override `@github/mini-throttle@2.1.1`**: 2.2.0 was published without `dist/` (4 files against 16), so Vite can't resolve it |
| `primer-tokens-html` | `@primer/primitives@11.10.1`; the same CSS and html attributes | `src/base.css` reproduces exactly what Primer React's `BaseStyles` applies (box-sizing, body margin, fg colour, system font stack, line-height 1.5, table collapse, link colour, focus-visible). This makes the matched pair differ only in components |
| `shadcn` | Tailwind 4.3.5 via `@tailwindcss/vite`; `@/*` alias; `shadcn@4.24.1 init --defaults`; 27 components pre-added (alert, alert-dialog, badge, button, card, checkbox, command, dialog, dropdown-menu, input, label, pagination, popover, scroll-area, select, separator, sheet, skeleton, sonner, switch, table, tabs, textarea, toggle, toggle-group, tooltip) | Removed an unused React import in `scroll-area.tsx` (fails `noUnusedLocals`). `src/components/ui/**` excluded from lint, because it's vendored, not the builder's code. Components are pre-added as Astryx's baseline does, and the agent may add more with the CLI |
| `atlassian` (built 2026-12-16) | 56 `@atlaskit/*` packages at exact versions, all Apache-2.0: every package in the component catalog of `@atlaskit/ads-mcp@3.0.0` that is on npm and supports React 19 (53; so the cited guidance never names a component the build can't import), plus `@atlaskit/tokens@20.15.2`, `@atlaskit/css@1.1.11`, `@atlaskit/css-reset@8.4.11`; `@compiled/react@2.0.0`, `@compiled/vite-plugin@2.1.0` (Apache-2.0). `setGlobalTheme({ colorMode: 'light' })` from `@atlaskit/tokens/set-global-theme` at startup (the tokens guidance's setup for client-rendered apps without `AppProvider`); `@atlaskit/css-reset` imported (ADS's base stylesheet). Left out: `@atlaskit/navigation-system` (peers React 18 only), `@atlaskit/icon-loader` (not on public npm) | **npm overrides `react`, `react-dom` → `^19.3.1`**: every component allows React 19, but transitive helpers (`@atlaskit/analytics-next@12.6.0`, `browser-apis`, `interaction-context`, `portal`, …) still peer React 18 only, so npm nested React DOM 18.3.1 under ~18 packages (two Reacts) and duplicated analytics-next per package. **Compiled in `vite.config.ts`** (`importSources: ['@atlaskit/css']`, `transformerBabelPlugins: ['@atlaskit/tokens/babel-plugin']`): ADS styles custom UI with `cssMap`/`css` from `@atlaskit/css` (its own examples do), which only work compiled; `@atlaskit/css`'s README says to set up Compiled, and the tokens guidance says to add the tokens Babel plugin to Compiled's config (Compiled needs `token()` resolved statically). **oxlint `no-unused-vars` ignores `jsx`**: ADS examples use the classic `/** @jsx jsx */` pragma, which oxlint counts as an unused import, so `--deny-warnings` would fail on ADS's own pattern. Runtime note: `@atlaskit/platform-feature-flags` logs one console warning (feature-gate client not initialised); harmless |

## C1: the system's own agent docs (Astryx invariant 4: test the real delivery mechanism)
Chosen from each system's affordances in Kaelig's State of AI in Design Systems dataset (CC BY 4.0): **official, consumer-facing, and usable offline or through the system's own CLI**. Each arm gets a `CLAUDE.md` of the same form: "This project uses X. Before building UI, read/use Y."

| System | C1 artifact | Source |
|---|---|---|
| `primer-react` | `node_modules/@primer/react/docs/AGENTS.md`, which leads to the bundled `dist/docs/` (props and examples per component) | Ships inside the npm package |
| `primer-tokens-html` | `node_modules/@primer/primitives/DESIGN_TOKENS_GUIDE.md` and `DESIGN_TOKENS_SPEC.md` | Ship inside the npm package |
| `shadcn` | The official `shadcn` skill (`skills/shadcn` in shadcn-ui/ui, MIT), vendored into `.claude/skills/shadcn/` at commit `c1/SKILL_SOURCE_SHA` | The skill tells agents to use `npx shadcn@latest`, so **shadcn arms get network access for the CLI** (harness decision; a real consumer has it) |
| `atlassian` | Each package's TypeScript types (`node_modules/@atlaskit/<package>/dist/types/`: props, with comments), as for Carbon. The packages' READMEs only link to atlassian.design, which isn't used (licence) | Ship inside the npm packages. Atlassian's agent-facing material is `@atlaskit/ads-mcp`, an MCP server; its bundled guidance (component usage/content/accessibility guidelines and foundations) is read from the package offline and placed as the cited usage guidance (`docs/atlassian-guidelines/`), not run as a server |

**Two shadcn asymmetries, noted:** the skill's `SKILL.md` runs `npx shadcn@latest info --json` when it loads (outside the Bash allowlist; the same in every shadcn arm). And components added through the CLI land in `src/components/ui/`, which lint excludes, so a little of a shadcn build is unlinted while Primer builds are linted in full: a small B7 asymmetry.

**Not in C1:** MCP servers (`@primer/mcp`, the shadcn MCP, `@atlaskit/ads-mcp` as a server). They need network or extra processes, and they'd make the arms unequal. They belong to the delivery-format side experiment. Primer's `.github/skills` are for contributors, not consumers, so they're excluded.
