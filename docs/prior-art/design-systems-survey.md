# Design systems survey: candidates for the layered-context experiment

Surveyed 2026-12-15. The question: which public design systems give us all four system-side layers as **separable, pinnable artefacts**? Those layers are (1) tokens, (2) a React component library, (3) component semantics (usage guidance plus UI patterns) and (4) a licence that lets us copy a snapshot into this repo. We also want builds that a designer recognises as the system.

Our stack is React 19.3, Vite 8 and TypeScript 7, so the React peer range matters.

**How this was checked.** Package versions and peer ranges come from `npm view`. Repo state and licences come from `gh api` (GitLab API for Pajamas). `llms.txt` was probed with `curl`. Guidance depth was sampled by reading or sizing the tabs, dialog-vs-side-panel and table pages.

**Not done:** none of the libraries was test-built under Vite 8 / TS 7. The "builds?" column rests on peer ranges and documented setup. Run a smoke build in CI before adopting one. "Last release" is npm `time.modified`. Anything marked *(unverified)* I could not confirm from a primary source.

## Comparison

| System | React library (latest; React 19 peer?) | Tokens | Component semantics: depth (tabs / dialog vs side panel / table) and patterns | Where the guidance lives | Guidance licence | Agent-facing material | Recognisable? | Verdict |
|---|---|---|---|---|---|---|---|---|
| **Primer** (today's arm, for reference) | `@primer/react` 38.49.0, Dec 2026; 18 or 19 | `@primer/primitives` CSS vars | Rich | `primer/design` (archived Jul 2025) | MIT | **`@primer/mcp` 1.1.2** (official MCP) | High | in use |
| **IBM Carbon** | `@carbon/react` 1.122.1, 15 Dec 2026; ^19 ok; Apache-2.0; prebuilt `@carbon/styles/css/styles.css`, so no Sass needed | `@carbon/styles` `--cds-*` CSS vars, themes | **Rich.** `usage.mdx`: tabs 24 KB, content-switcher 15 KB, modal 22 KB, data-table 23 KB. 13 patterns: forms, empty states, dialog, notification, loading, read-only, disabled, filtering, search, global header, common actions, overflow, status indicators. No side panel in core | `carbon-design-system/carbon-website` `src/pages/{components,patterns}/**` (archived 2026-09-30: site moved to PayloadCMS). Live site serves `.md` per page | **Apache-2.0** (repo LICENSE). Live CMS site: no licence stated *(unverified)* | `llms.txt` (70 KB, links `.md` pages); hosted Carbon MCP (`mcp.carbondesignsystem.com`, needs IBMid; hosted ToS); Carbon Builder skill (Apache-2.0); repo `AGENTS.md` (for contributors) | **Very high** (IBM Cloud) | **Recommend** |
| **Adobe Spectrum 2** | `@react-spectrum/s2` 1.9.0, Dec 2026; ^19; Apache-2.0. Vite needs `unplugin-parcel-macros` for the `style()` macro (documented) | Spectrum tokens in `adobe/spectrum-design-data` (`packages/tokens`); S2 styling goes through the macro, not free CSS | **Rich.** Hub pages: tabs 7.8 KB, segmented-control 6.5 KB, standard / alert / takeover dialog 4.9 / 10.2 / 3.4 KB, table 8.2 KB; 61 components. Each has options, behaviours, usage do/don't and WCAG tables. Patterns are thinner: foundations (app frame, containers, states, motion) and content (voice, errors, onboarding). No drawer / side panel component | `adobe/spectrum-design-data` `docs/s2-docs/{web/rsp/components,foundations,content}/*.md`, a Markdown **mirror of spectrum.adobe.com**, auto-synced (last 2026-11-25). The site itself has no licence | **Apache-2.0.** `COPYRIGHT`: "Adobe holds the copyright for all the files found in this repository. See the LICENSE file" | `react-spectrum.adobe.com/llms.txt`; `@react-spectrum/mcp` 1.2.1; `@adobe/s2-docs-mcp` (in repo); `AGENTS.md`/`CLAUDE.md` | High (Adobe Express / Acrobat web) | **Recommend** |
| **Red Hat PatternFly** | `@patternfly/react-core` 6.7.0, Dec 2026; ^19; MIT | `@patternfly/react-tokens`, `--pf-t--*` CSS vars | **Good.** tabs 4.2 KB, modal 13 KB (confirmation / edit / error / passive / input variants), drawer 5.8 KB, table 15 KB; 89 component docs. Patterns: primary-detail (side panel), empty state, filters, bulk selection, card view, dashboard, actions, status and severity | `patternfly/patternfly-org` `packages/documentation-site/patternfly-docs/content/{components,patterns,content-design,AI}` | **MIT** (repo LICENSE) | **`@patternfly/patternfly-mcp` 2.8.0** (local, MIT); `content/AI/development-guidelines/` (consumer-facing agent guidance) | Medium (OpenShift / RHEL consoles) | **Recommend (#3)** |
| **AWS Cloudscape** | `@cloudscape-design/components` 3.0.1440, Dec 2026; >=16.8; Apache-2.0 | `@cloudscape-design/design-tokens` (JS/SCSS); CSS vars are hashed names | **Richest patterns seen.** tabs 19 KB, segmented 9 KB, modal 13 KB, split-panel 17 KB, drawer 15 KB, table 75 KB. Patterns: create / edit / delete / details, table view, split view, empty states, unsaved changes, secondary panels, validation, loading, timestamps (~80 pages) | Website only. Each page at `…/index.html.md`; API at `…/index.html.json`. `cloudscape-design/demos` (full pages) is **MIT-0** | **Not granted.** Footer: "© Amazon Web Services… All rights reserved", plus links to the code's Apache 2.0 LICENSE and to AWS Site Terms | `llms.txt` (60 KB) and per-page MD/JSON "intended for LLMs consumption"; `AGENTS.md` (contributors) | High (AWS console) | Licence blocker; ask, or fetch at runtime without pinning |
| **GOV.UK Design System** | No official React library. `govuk-react` 0.10.7 (community, styled-components reimplementation; 1.0 in alpha). Official output is `govuk-frontend` 6.6.0 (Nunjucks/HTML/CSS) | `govuk-frontend` Sass settings and CSS | **Best-in-class prose.** tabs 6 KB: when to use, when not, "decide between tabs, accordion and details". **No modal, on purpose.** table 4 KB. ~35 patterns (question pages, check answers, validation, task list, confirmation…). MoJ Frontend (MIT) adds modal-dialog, sortable table, filter, side nav and confirm-an-action | `alphagov/govuk-design-system` `src/{components,patterns,styles}/*/index.md` | Repo **MIT**; site footer "**Open Government Licence v3.0**, except where otherwise stated" | none found | Very high | Strong alternate; React port is the weak link |
| **USWDS** | `@trussworks/react-uswds` 13.0.1 (community; ^19 ok) | `@uswds/uswds` tokens (Sass) | Granular: `when-to-use.md`, `when-to-consider-something-else.md`, `usability.md` per component. **No tabs**; modal 1.7 KB when-to-use; table 3.5 KB. Few patterns (complex form, create profile, select language) | `uswds/uswds-site` `_components/*/guidance/*.md`, `pages/patterns` | **CC0 / US public domain** | `designsystem.digital.gov/llms.txt` | Medium | Possible; thin patterns, community React |
| **Ant Design** | `antd` 6.7.4, Dec 2026; >=18; MIT | CSS-in-JS theme tokens with a CSS-variable mode | **Thin per component** (tabs "When To Use" is 3 bullets). **Rich design spec**: navigation, data entry, data list, detail page, feedback, empty / exception / result research | `ant-design/ant-design` `components/*/index.en-US.md`, `docs/spec/*.en-US.md` | **MIT** | `ant.design/llms.txt` (35 KB); `@ant-design/cli` (queries antd knowledge); `AGENTS.md` | High | Viable; weak component layer |
| **Microsoft Fluent 2** | `@fluentui/react-components` 9.75.3, Dec 2026; <20; MIT | Tokens as CSS vars via `FluentProvider` | **In repo: thin.** `*BestPractices.md` Do/Don't: tabs ~10 lines; dialog; drawer (Overlay vs Inline, useful); table. The rich guidance is on the website | Repo: `microsoft/fluentui` `packages/react-components/*/stories/src/**/*BestPractices.md` (MIT). Site: fluent2.microsoft.design | Repo MIT; **site "© Microsoft", Terms of use** | `react.fluentui.dev/llms.txt`; `AGENTS.md`/`CLAUDE.md` (contributors) | High (M365) | Partial: only the thin MIT layer is pinnable |
| **Workday Canvas** | `@workday/canvas-kit-react` 16.2.29, Dec 2026; >=17; Apache-2.0 | `@workday/canvas-tokens-web`, **CC-BY-ND-4.0** | In repo: API docs. Usage guidance is on canvas.workday.com (403 to fetch, *unverified*) | Website | *Unverified* | **`@workday/canvas-kit-mcp`** + 12 `skills/sana-canvas-kit-*` (Apache-2.0) | Low to medium | Not enough verifiable guidance |
| **Atlassian (ADS)** | `@atlaskit/*` (e.g. tabs 21.3.2); ^19; Apache-2.0 on npm | `@atlaskit/tokens` `--ds-*` | Web: solid usage pages. npm `@atlaskit/ads-mcp` ships generic `usageGuidelines` bullets per component, plus foundations | atlassian.design; `@atlaskit/ads-mcp` (`dist/*/generated/structured-content/*.js`) | **ADS License Agreement: use only for apps that "interoperate or are integrated with Atlassian's software"; no derivative works or redistribution** (atlassian.design/license) | `llms.txt`; **`@atlaskit/ads-mcp`** (local and hosted) | Very high (Jira) | **Disqualified** (licence) |
| **Shopify Polaris** | `@shopify/polaris` 13.9.5, **archived**, React ^18 only; Polaris web components are for Shopify apps | `@shopify/polaris-tokens` | Was rich (polaris.shopify.com) | `Shopify/polaris` (archived 2026-09) | MIT **plus a restriction**: use only for apps that integrate with Shopify; standalone apps must be "**visually distinct from Shopify products**" | `@shopify/dev-mcp` (Shopify platform) | Very high | **Disqualified** (licence forbids recognisability; archived) |
| **GitLab Pajamas** | `@gitlab/ui` 146.1.0, **Vue 2** (peer `vue ^2.7.16`) | in `@gitlab/ui` | **Rich.** ~60 components, incl. segmented control, drawer, modal and table. 31 patterns: forms, saving-and-feedback, empty states, destructive actions, filtering, settings, navigation sidebar | gitlab.com `gitlab-org/gitlab-services/design.gitlab.com` `contents/{components,patterns}/*.md` | **MIT** | `AGENTS.md` | Medium | **Disqualified** (not React); good reference text |
| **Twilio Paste** | `@twilio-paste/core` 21.5.0, **last release Aug 2025**; repo says "**no longer actively maintained**" (2026-08 commit) | `@twilio-paste/design-tokens` | **Rich.** tabs 8.7 KB, modal 12 KB, side-modal 6 KB (side panel vs side modal), table 36 KB, data-grid 13 KB. 14 patterns + 4 page templates (objects list, object details, settings, wizard) | `twilio-labs/paste` `packages/paste-website/src/pages/{components,patterns,page-templates}` | **MIT** | none | Low | Unmaintained; low recognisability |
| **Elastic EUI** | `@elastic/eui` 124.1.0; **React ^17 or ^18 only** | Emotion theme (`eui-theme-borealis`) | Good: modal `_guidelines` 11 KB + `_patterns` 9 KB; flyout; tables layout guidelines; patterns (save buttons, error messages, help) | `elastic/eui` `packages/website/docs/**` | **SSPL-1.0 / Elastic License 2.0** dual (repo default) | `AGENTS.md`/`CLAUDE.md` (contributors) | Medium (Kibana) | **Disqualified for now** (no React 19; non-OSI licence) |
| **Material (MUI + M3)** | `@mui/material` 9.6.0; ^19; MIT. MUI implements **Material 2** (docs link `m2.material.io`); M3's `@material/web` is Lit and "in maintenance mode" | MUI theme / CSS vars | MUI docs are API demos. The M3 guidelines (m3.material.io) are JS-rendered | m3.material.io (no repo found) | **Unstated** (no licence on the page; *unverified*) | `@mui/mcp`, `mui.com/material-ui/llms.txt`, `skills/` | High | **Disqualified** (guidance doesn't match the library; licence unstated) |
| **Salesforce SLDS** | `@salesforce/design-system-react` 0.10.66 (SLDS 1, BSD-3) | `@salesforce-ux/design-system` | Repo `docs.mdx` is markup and ARIA implementation, not usage. Usage guidance is on the website (now zeroheight) | `salesforce-ux/design-system` (archived 2026-06) | Code BSD-3; icons / images **CC-BY-ND-4.0**; site *unverified* | `AGENTS.md` in the React repo | High | Poor fit |

## Notes per system

### IBM Carbon (recommend)
- **Guidance mirrors our Primer set-up exactly:** an archived, permissively licensed docs repo. The last commit is 2026-09-30, and the README says "The Carbon website has moved to PayloadCMS. This version of the website is now archived."
  - Every component has `usage.mdx`, `style.mdx`, `code.mdx` and `accessibility.mdx`.
  - `src/pages/patterns/` adds forms, empty states, dialog, notifications, loading, read-only and filtering. That covers the forms / saving / empty-state / table layer directly.
- **Licence:** the snapshot is Apache-2.0 (https://github.com/carbon-design-system/carbon-website/blob/main/LICENSE). The current CMS site serves `.md` pages, e.g. `https://www.carbondesignsystem.com/components/tabs/usage.md` (22 KB), but states no licence for that content. Pin the archive.
- **Agent material:** `llms.txt`; a hosted Carbon MCP (https://github.com/carbon-design-system/carbon-mcp: "runs on IBM Cloud… sign in with your IBMid"); a Carbon Builder skill (Apache-2.0); `AGENTS.md` in the monorepo (for contributors).
- **Caveat:** core Carbon has no side panel (IBM Products adds one). Snapshot drift against `@carbon/react` 1.122 is possible, as with Primer.

### Adobe Spectrum 2 (recommend)
- **Guidance is a maintained, Apache-licensed mirror.** `adobe/spectrum-design-data/docs/s2-docs/README.md`: "Markdown mirror of the public Spectrum Hub (spectrum.adobe.com) content". It is kept current by `hub-component-sync.yml` and `hub-guideline-sync.yml`.
  - Sample, tabs: use up to five items; overflow becomes a quiet picker; "Don't use tabs for varying levels of importance… use pagination"; then a WCAG 2.2 table.
  - Licence: Apache-2.0, plus `COPYRIGHT` ("Adobe holds the copyright for all the files found in this repository").
- **Library:** `@react-spectrum/s2` 1.9.0 (React ^19). Vite needs `unplugin-parcel-macros` (`packages/dev/s2-docs/pages/s2/getting-started.mdx`).
  - S2 restricts styling to the `style()` macro. That is a natural adherence gate, and it changes what "hard-coded values" means in `analysis/adherence.py`.
- **Agent material:** `react-spectrum.adobe.com/llms.txt`, `@react-spectrum/mcp`, `@adobe/s2-docs-mcp`, and `AGENTS.md`/`CLAUDE.md`.
- **Gaps:** no drawer / side panel, and the UI-pattern layer is thinner than Carbon's. The app frame, containers and states foundations partly cover it.

### Red Hat PatternFly (recommend, #3)
- Guidance lives in the MIT `patternfly/patternfly-org` repo under `packages/documentation-site/patternfly-docs/content/`: components (89), patterns, content-design and AI.
- The modal page alone covers confirmation, edit, error, passive and input modals, plus placement. Patterns include primary-detail (the side panel answer), empty state, filters and bulk selection.
- **First-party, all open:** React library (React 19 ok), CSS-var tokens, and a local MCP (`@patternfly/patternfly-mcp`, MIT; "PatternFly rules and documentation").
- `content/AI/development-guidelines/` is guidance written for agents.
- **Recognisability:** medium. Designers in enterprise or open source know it; others may read it as "generic enterprise".

### AWS Cloudscape (best patterns, licence blocker)
- **Best pattern layer for a CRUD back-office:** resource create / edit / delete / details, table view, split view, unsaved changes, secondary panels.
- **Built for agents:** every page is published as Markdown and JSON "for LLMs consumption" (https://cloudscape.design/get-started/for-developers/ai-tools-support/index.html.md).
- **But the guidance text has no open licence.** The footer reads "© …Amazon Web Services, Inc. or its affiliates. All rights reserved", with links to "Apache 2.0 License" (the components repo) and "Site terms" (aws.amazon.com/terms).
- Two ways forward: ask the Cloudscape team, or give the agent the URLs at run time and don't pin a copy. `cloudscape-design/demos` (MIT-0) could serve as pinned vetted page examples.

### GOV.UK Design System (strong alternate)
- **Best "when to use / when not to use" prose of any system surveyed.** Sample: tabs → "Decide between using tabs, accordion and details".
- **Licences:** repo MIT (Crown Copyright); site footer "Open Government Licence v3.0, except where otherwise stated".
- **Against it:**
  - No first-party React. `govuk-react` is a community styled-components reimplementation with a 1.0 alpha in progress.
  - No modal, by design.
  - It is built for transactional citizen services. MoJ Frontend (`ministryofjustice/moj-frontend`, MIT, `docs/components`, `docs/patterns`) adds caseworker components: modal-dialog, sortable-table, filter, side-navigation, confirm-an-action.
  - Brand restriction: "If your service is on the service.gov.uk subdomain you must use the GDS Transport font". Off-domain builds fall back to Arial, which costs some recognisability.
- **Possible use:** a `tokens-html` style arm, with `govuk-frontend` classes in React.

### USWDS
- **Licence:** CC0 ("As a work of the United States government, this project is in the public domain").
- **Guidance:** neatly split per component (`_components/modal/guidance/when-to-use.md`).
- **Against it:** no tabs component, very few patterns, and the React library is community-run (Truss).

### Ant Design
- **Licence:** MIT throughout.
- **Guidance:** per-component "When To Use" is a few bullets, but `docs/spec/` is a real pattern library (navigation, data entry, data list, detail page, feedback).
- **Agent material:** `llms.txt` and `@ant-design/cli` ("querying antd knowledge").
- **Recognisability:** high. A reasonable fifth choice if the component layer can be thin.

### Fluent 2
- The MIT best-practice files are useful but short. Example from `react-drawer/.../DrawerBestPractices.md`: OverlayDrawer "only when the full user attention is required", InlineDrawer otherwise.
- The real guidance is on fluent2.microsoft.design ("© Microsoft", "Terms of use").
- A Fluent arm would have only a thin semantics layer.

### Workday Canvas
- **Strong agent tooling:** `@workday/canvas-kit-mcp` (Apache-2.0) and 12 `sana-canvas-kit-*` skills, including design-principles and component-selection.
- **Licences:** tokens are CC-BY-ND-4.0; the guidance site blocks fetching (403), so its licence and depth are unverified.

### Atlassian (disqualified for the website's docs; re-admitted 2026-12-16 using only its Apache-2.0 packages, see decisions.md)
- The npm code is Apache-2.0. The official `@atlaskit/ads-mcp` ships generated per-component `usageGuidelines`, e.g. Tabs: "Use to organize related content on the same page without navigating away".
- **The disqualifier:** https://atlassian.design/license limits the whole ADS, including documentation, to building apps that "interoperate or are integrated with Atlassian's software and cloud products", and bars derivative works and redistribution. Pinning docs in a public research repo is outside that grant.

### Shopify Polaris (disqualified)
- `LICENSE.md` grants rights only "to develop and distribute applications that integrate or interoperate with Shopify". Standalone apps must be "dissimilar and visually distinct from Shopify products".
- That forbids exactly the recognisability we want.
- Polaris React is archived, with a React ^18 peer only.

### GitLab Pajamas (disqualified for React)
- Excellent MIT guidance: `contents/patterns/saving-and-feedback.md`, `empty-states.md`, `forms.md`, `destructive-actions.md`.
- But `@gitlab/ui` is Vue 2. Worth reading as prior art for the product-semantics layer.

### Twilio Paste
- MIT, with rich guidance and page templates.
- The repo states "Paste is no longer actively maintained" (commit 2026-08-20), and core has not shipped since 2025-08.
- Low recognisability. It could only serve as a "great docs, unknown look" control.

### Elastic EUI
- Good guidance, but the React peer is `^17.0 || ^18.0` (we're on 19).
- **Licence:** repo default is "a dual license under the Server Side Public License, v 1 and the Elastic License 2.0". ELv2 allows copying, but it is not OSI-approved.

### Material / MUI
- MUI's docs point to `m2.material.io`: the library implements Material 2.
- M3 guidance is on a JS-rendered site with no stated licence, and M3's own web library (`@material/web`) is "in maintenance mode pending new maintainers".
- Guidance and library don't line up.

### Salesforce SLDS
- The archived repo's `ui/components/*/docs.mdx` is implementation and ARIA documentation, not usage guidance.
- The React wrapper targets SLDS 1 (0.10.x).

## Recommendations
1. **Carbon.** It is the Primer pattern with more patterns: an archived Apache-2.0 snapshot holding per-component usage and 13 UI patterns, a current React 19 library, CSS-var tokens and very high recognisability.
2. **Spectrum 2.** Apache-2.0 guidance that is *maintained*, so there is no snapshot-drift problem. It has an official MCP and `llms.txt`, and is recognisably Adobe. Its macro-only styling is itself an interesting adherence condition.
3. **PatternFly.** Everything is open and first-party, including a local MIT MCP, and its patterns layer suits an invoicing back-office. The trade-off is lower recognisability. Swap in **GOV.UK** if recognisability matters more than React-nativeness, or **Cloudscape** if AWS clears the guidance licence.

Primer also ships an official MCP now (`@primer/mcp` 1.1.2), which matters if the experiment ever adds an "agent material" arm.
