# Design system

This project uses the Atlassian Design System (`@atlaskit/*` packages) with its design tokens (`@atlaskit/tokens`). Component APIs are documented in each package's TypeScript types: props, with comments, are in `node_modules/@atlaskit/<package>/dist/types/`. Use Atlassian's design tokens (`token()` from `@atlaskit/tokens`, the `--ds-*` CSS variables) for colour, spacing and type, never raw values.
