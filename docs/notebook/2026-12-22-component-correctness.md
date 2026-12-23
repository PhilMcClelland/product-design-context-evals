# 2026-12-22: component correctness, the exploratory measure from the 2026-12-22 amendment

Built the measure registered in docs/prereg.md, "Amendment 2026-12-22", item 1 (adapted from Gusto's prop-validity, enum-validity and import-match scorers, docs/prior-art/README.md). It's exploratory evidence on the component rungs, never a gate. Code: `harness/component_correctness.mjs`. Worked examples: `harness/test_component_correctness.mjs` over `harness/cc_fixture/`, in CI. Validation on real builds: `harness/cc_mutation_check.mjs`.

## Expected, written before the blind run
Every build in both pipelines passed `tsc -b` (TypeScript 7, the workspace's own) before it was kept: 29/29 inv-shakedown-v3, 24/24 tri-shakedown-v31, and the gate is the same in the batches. TypeScript already rejects an undeclared prop, an illegal literal for a literal-union prop and an import of a name the module doesn't export. So on these builds the three scores can only fall below 1.0 through what TypeScript lets past: a type escape (`@ts-ignore`, `as any`), or a cross-version difference between TypeScript 7 and the 5.9 compiler API used here. **Expected: 1.0 on all three scores for at least 95% of the invoicing batch's builds, and no differences big enough to compare arms.** If that holds, the measure as registered can't separate C1-api from C1 or C1 from C2 on this pipeline, because the base pipeline's typecheck already enforces what it measures. Gusto's setting had no typecheck in the loop; ours does.

## Method
For each build, every JSX element whose tag is a binding imported from the build's design system (or a member of one, `ActionList.Item`) is checked against that system's own TypeScript types. The program is the build's `src/` with the workspace's own `tsconfig.app.json` and `node_modules`, read with the TypeScript 5.9.3 compiler API (`harness/node_modules/typescript`; TypeScript 7 in the workspaces has no JS API). Nothing is judged by a model.

**Which imports count as the system.** Primer: `@primer/*`. Carbon: `@carbon/*`. Atlassian: `@atlaskit/*`. shadcn: the workspace's own `src/components/ui/` (any import whose specifier contains `components/ui/` or resolves into that folder), and files inside that folder are the system, not usage, so they aren't scanned. The system is read from the workspace's `package.json`, not from the run name.

**The schema per element.** The props type the compiler resolves for that element from the package's declarations: the component's props parameter, instantiated for this usage (a polymorphic `as`, generics), plus React's intrinsic attributes (`checker.getContextualType` on the element's attributes). So:
- *Primer React*: the `.d.ts` files under `@primer/react/dist` (exports map: `.`, `./experimental`, `./deprecated`, `./next`). Polymorphic components (Button, Heading, Stack) are resolved for the element's `as`.
- *Carbon*: `@carbon/react/lib/**/*.d.ts`. Props such as `kind` come out as literal unions from `typeof ButtonKinds[number]`; conditional types are resolved at the usage.
- *Atlassian*: each `@atlaskit/<pkg>`'s `dist/types`, through its folder entry points (`@atlaskit/button/new` has its own `package.json`).
- *shadcn*: the workspace's own `src/components/ui/*.tsx` (whatever the build left there). `variant`/`size` come from `class-variance-authority`'s `VariantProps`, primitives from `@base-ui/react`.

**Scores.**
- *Prop validity* = (valid props + known elements) / (checked props + elements). A prop is valid if any member of the props union declares it (a discriminated union allows a prop on one branch). HTML attributes count as valid exactly where the component's types forward them (`ComponentProps<'button'>` and the like). An element whose tag isn't exported anywhere in the package (or isn't a member of the imported component) is an unknown component: it counts as one invalid element, and its props are unchecked.
- *Enum validity* = legal / checked string-literal values, over props whose type is a string-literal union (after dropping `undefined`/`null`; non-string members such as numbers or objects may sit beside the literals, as in Primer's responsive values). A prop whose type also accepts any `string` isn't an enum. An `as` that names no HTML element counts as an illegal enum value (it would otherwise break the polymorphic type and make every other prop look undeclared).
- *Import match* = imports naming a real export at a real entry point / imports from the system. When an import fails, the package's other entry points are searched (`.` and the exports map's keys, or the top-level folders holding a `package.json`, or every shadcn `components/ui` file): a name found elsewhere is an import error only, and its elements are checked against the component at the right entry point; a name found nowhere is also an unknown component. A default or namespace import names nothing to search for.

**Unchecked, never valid or invalid** (counted per build in `unchecked`):
- spread props (`{...rest}`);
- an enum prop given a non-literal value (`variant={v}`);
- a hyphenated attribute the types don't declare (`data-*`, `aria-*`: JSX accepts any, and types can't say whether the component forwards it);
- an undeclared prop on an open props type (any or a string index signature). Primer's Stack and Carbon's Column are typed polymorphic over an `any` base, so anything goes; their *declared* props are still checked, enums included;
- props of an unknown component, and props beside an illegal `as`;
- side-effect imports (CSS, setup).

Not seen at all: elements rendered through a local alias (`const B = Button`), a wrapper (`styled(Button)`), or a variable tag; `children` passed as JSX children (only attributes are props); `key` (React's own); number or boolean literal unions; the content of props (a string that should be one verb); runtime invariants the types allow (Primer DataTable columns without `id`/`field`).

## Validation
**Worked examples** (`harness/test_component_correctness.mjs`, CI step "Component-correctness worked examples"). One file per case under `harness/cc_fixture/cases/<system>/`, against the real packages pinned in `harness/cc_fixture/package.json` to the versions the workspaces installed (`@primer/react` 38.49.0, `@carbon/react` 1.122.1, `@atlaskit/button` 25.8.6 and friends, the shadcn `button`/`badge`/`card` files copied from a workspace). Each system has a valid usage, an invented prop, an illegal enum value, a wrong import path to a real component, an unknown component, and a spread/non-literal/`data-*` case; Primer adds members (`ActionList.Bogus`), a polymorphic `as="a"` with `href`, an open-typed Stack and an illegal `as`. Every expected score is a literal worked by hand in the test's comments. 28 cases plus the blind-id and summary checks pass.

One expectation was wrong while writing them, and the scorer was right: `<Lozenge appearance="danger">` is legal. `@atlaskit/lozenge`'s default export is the new Lozenge, whose `appearance` is `ThemeAppearance | SemanticColor`, and `SemanticColor` includes `danger`. The case now uses `"primary"`.

**Shakedowns, unplanted.** All 53 non-blind shakedown builds (inv-shakedown-v3 29, tri-shakedown-v31 24), and for breadth inv-shakedown-v2, tri-shakedown-v3, tri-shakedown, inv-shakedown-rest, pilot and the 12-12 shakedown (181 builds with a system in all): **0 violations flagged**, every score 1.0. The v3/v31 builds alone checked 5,121 elements, 7,720 props, 1,702 enum values and 1,221 imports; 11 props and 206 enum values there were unchecked (spreads, `data-*`, non-literal values). That agrees with `tsc -b` having passed every one of them. (36 pilot and 12-12 builds were Primer-tokens-HTML or no-system arms with no system to check; they're reported as "analysis failed: no design system detected".)

**False-positive check.** With nothing flagged on real builds, there were no flags to hand-check, so errors were planted instead (`cc_mutation_check.mjs`, in a scratch copy with `node_modules` symlinked; no workspace written). 12 shakedown builds, 3 per system; in each, the largest source file got an invented prop on its first system element, an illegal value on the first literal of a likely enum prop (variant, kind, size, appearance, weight, as, ...), and an import of a name the package doesn't export.
- **35 flags, 35 planted errors, 0 extra flags.** The TypeScript compiler reports an error on the same line for all 35.
- Planted and found: 12/12 invented props, 12/12 bad imports, 11/12 bad enum values. The miss is Carbon `TextInput type="zz-not-a-value"`: `type` is typed `string` (an HTML input type), so it isn't an enum, and TypeScript accepts it too. Correctly not flagged.
- Hand-checked against the package `.d.ts` files, the `allowed` list of every enum flag: Primer Banner `variant` = `'critical' | 'info' | 'success' | 'upsell' | 'warning'` (`dist/Banner/Banner.d.ts`), Primer Button `variant` (`dist/Button/types.d.ts`), Carbon Button `kind` (`ButtonKinds`, 8 values) and Tag `size` (`keyof typeof SIZES` = sm/md/lg), shadcn Alert `variant` (default/destructive, the workspace's own `alert.tsx` cva) and Button `variant` (6 values), Atlassian Heading `size` (7, `keyof typeof headingSizeStyles`), Text `weight` (`FontWeight` = bold/medium/regular/semibold) and `size` (`FontSize`). All match. The 12 invented-prop flags are on components whose props type is closed (the compiler errors too).
- The first run found one false positive, now fixed: a planted `as="zz-not-a-value"` on Primer Heading broke the polymorphic type, so `as` and the valid `variant` were flagged as undeclared props. The illegal-`as` rule above came from this, with a worked example.

**False-positive rate: 0 of 35 flags after the fix (1 of 36 before it), and 0 flags on 181 real builds that typecheck.** With so few real flags the rate on real violations is untested; it would need builds that don't typecheck.

## Blind run
**Invoicing batch v3 only.** The triage batch (runs/2026-12-22-tri-batch) was still building (46 of 104 runs, no "Finished" line), so it wasn't scored. Re-run when it finishes:
`node harness/component_correctness.mjs batch runs/2026-12-22-tri-batch <workdir>/component-correctness/2026-12-22-tri-batch --jobs 3`.

Blinding: the script reads only `workspace_id` from each run's manifest and the workspace's source and `package.json`; it never opens batch-key.json. One JSON per build goes to `<workdir>/component-correctness/2026-12-19-inv-batch-v3/<blind id>.json` (run_batch.py's `blind_id`, outside runs/), with the `system` field dropped; `_summary.json` holds the distributions. (Violation entries would name components, which hint at a system but not an arm; there are none.) Nothing below is by arm, system or run.

| | Builds | 1.0 | Min | Median | Mean |
|---|---|---|---|---|---|
| Prop validity | 203 | 203 | 1.0 | 1.0 | 1.0 |
| Enum validity | 203 | 203 | 1.0 | 1.0 | 1.0 |
| Import match | 203 | 203 | 1.0 | 1.0 | 1.0 |

- 208 runs: 203 scored; 5 have no design-system package (`react` and `react-dom` only, no `components/ui`), so there's nothing to check. No workspace was missing.
- Across the 203: 22,801 system elements, 29,460 props checked (0 invalid), 6,387 enum values checked (0 illegal), 4,847 imports checked (0 wrong), 0 unknown components.
- Unchecked: 164 props (111 undeclared `data-*`/`aria-*`, 42 undeclared on an open props type, 11 spreads), 788 enum props with non-literal values, 208 side-effect imports.

As expected: **every build scores 1.0 on all three.** The measure has no variance on this batch, so the registered by-arm comparison would be 1.0 vs 1.0 everywhere. The reason is mechanical, not a sign that guidance worked: the base pipeline's typecheck-lint-build gate (every arm) rejects exactly the errors these scorers count, and the builder fixes them before the build is kept. Gusto measured raw model output with no compiler in the loop.

## What would make it informative (not done; for Phil)
- Score the builder's *first* draft rather than the kept build: the earliest snapshot before the typecheck fix-ups (if the transcripts or `pass-0` hold one), or count the typecheck errors on system components that the gate made the builder fix. That measures what the component rungs are meant to change, how often the builder gets the API right unaided.
- Or count what the gate doesn't catch: the unchecked `data-*`/`aria-*` attributes, or runtime invariants like DataTable's `id`/`field`.
