// Worked examples for component_correctness.mjs, one file per case in cc_fixture/cases/<system>/, run against the real
// packages pinned in cc_fixture/package.json (the versions the 2026-12 workspaces installed). Each expected score is
// worked out by hand from the case file, never recomputed the way the scorer does it:
//   prop validity  = (valid props + known elements) / (checked props + elements)
//   enum validity  = legal string-literal values / string-literal values given to string-literal-union props
//   import match   = imports naming a real export at a real entry point / imports from the system
// Run: (cd harness/cc_fixture && npm ci) && node harness/test_component_correctness.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyze, blindId, summarize } from "./component_correctness.mjs";

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), "cc_fixture");
let failed = 0;
const eq = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${JSON.stringify(got)}${ok ? "" : ` (want ${JSON.stringify(want)})`}`);
};

// [case, prop_validity, enum_validity, import_match, violation kinds, extra count checks]
const COMMON = [
  // <Button variant/kind/appearance="<legal>" size="<legal>" onClick> : 3 valid props (2 enums legal) + 1 element -> 4/4
  ["valid", 1, 1, 1, []],
  // one legal enum prop + colour="red" (no such prop) + 1 element -> (1+1)/(2+1)
  ["invented-prop", 0.6667, 1, 1, ["prop"]],
  // the prop exists (1 valid + 1 element = 2/2) but its value is not in the union -> enum 0/1
  ["bad-enum", 1, 0, 1, ["enum"]],
  // <Button> imported fine, <FancyCard tone> imported from the package that exports no FancyCard anywhere:
  // elements 2, one unknown, its prop unchecked -> (0+1)/(0+2); imports 1 of 2
  ["unknown-component", 0.5, null, 0.5, ["import", "unknown-component"], { elements_unknown: 1, props_unchecked: 1 }],
  // {...rest} variant={v} data-row="1": spread and undeclared hyphenated attribute unchecked, the enum's value is not a
  // literal -> 1 valid prop + 1 element = 2/2, no enum checked
  ["unchecked", 1, null, 1, [], { spreads: 1, props_unchecked: 2, enum_unchecked: 1 }],
];
const CASES = {
  primer: [
    ...COMMON,
    // DataTable lives at @primer/react/experimental: import 0/1, but the component is real, so its two props are
    // checked against it (2 valid + 1 element = 3/3); data/columns are not string enums
    ["wrong-import", 1, null, 0, ["import"]],
    // <ActionList> <ActionList.Item variant="danger"> <ActionList.Bogus/>: 3 elements, 1 unknown, 1 valid prop -> (1+2)/(1+3)
    ["members", 0.75, 1, 1, ["unknown-component"]],
    // as="a" makes href a real prop: as + href valid, as="a" is a legal element type -> 3/3
    ["polymorphic-as", 1, 1, 1, []],
    // Stack's props type is open (polymorphic over an `any` base): direction="horizontal" and gap="roomy" are declared
    // (2 valid + 1 element = 3/3), "roomy" is not a GapScale (enum 1/2), fooBar is undeclared on an open type: unchecked
    ["open-type", 1, 0.5, 1, ["enum"], { props_unchecked: 1 }],
    // <Heading as="h7" variant="large">: h7 is no HTML element, so `as` exists (1 valid + 1 element = 2/2) with an
    // illegal value (enum 0/1), and variant, beside a broken polymorphic type, is left unchecked
    ["bad-as", 1, 0, 1, ["enum"], { props_unchecked: 1 }],
  ],
  // @carbon/react/buttons does not exist; Button is exported from @carbon/react, so kind="primary" is checked: 2/2, enum 1/1
  carbon: [...COMMON, ["wrong-import", 1, 1, 0, ["import"]]],
  // LinkButton is exported from @atlaskit/button/new, not @atlaskit/button: href + appearance="subtle" valid -> 3/3, enum 1/1
  // (the bad-enum case is <Lozenge appearance="primary">; "danger" would be legal: Lozenge accepts SemanticColor)
  atlassian: [...COMMON, ["wrong-import", 1, 1, 0, ["import"]]],
  // @/components/ui/buttons does not exist; button.tsx exports Button, so variant="outline" is checked: 2/2, enum 1/1
  shadcn: [...COMMON, ["wrong-import", 1, 1, 0, ["import"]]],
};

for (const [system, cases] of Object.entries(CASES)) {
  for (const [name, pv, ev, im, kinds, extra = {}] of cases) {
    const r = analyze(FIX, { system, files: [`cases/${system}/${name}.tsx`] });
    eq(`${system}/${name} scores`, [r.prop_validity, r.enum_validity, r.import_match], [pv, ev, im]);
    eq(`${system}/${name} violations`, r.violations.map((v) => v.kind), kinds);
    for (const [k, n] of Object.entries(extra)) eq(`${system}/${name} ${k}`, r.counts[k], n);
  }
}

// blind ids match harness/run_batch.py's blind_id (sha256 of the run id, first 8 hex digits)
eq("blindId", blindId("invoicing__carbon__C1__haiku__r01"), "b-367ab90a");

// distributions: three builds, one without enum props
const s = summarize([
  { prop_validity: 1, enum_validity: 1, import_match: 1, counts: { props_invalid: 0 }, violations: [] },
  { prop_validity: 0.9, enum_validity: null, import_match: 1, counts: { props_invalid: 2 }, violations: [{ kind: "prop" }, { kind: "prop" }] },
  { prop_validity: 0.5, enum_validity: 0.5, import_match: 0.75, counts: { props_invalid: 1 }, violations: [{ kind: "prop" }, { kind: "import" }] },
]);
eq("summary prop_validity", [s.prop_validity.n, s.prop_validity.median, s.prop_validity.mean, s.prop_validity.bins], [3, 0.9, 0.8, { "1.0": 1, "0.95-<1": 0, "0.90-<0.95": 1, "0.80-<0.90": 0, "<0.80": 1 }]);
eq("summary enum_validity n/na", [s.enum_validity.n, s.enum_validity.not_applicable, s.enum_validity.median], [2, 1, 0.75]);
eq("summary totals", s.totals, { props_invalid: 3 });
eq("summary builds with each violation kind", s.builds_with_violation_kind, { prop: 2, import: 1 });

console.log(failed ? `${failed} FAILED` : "all component-correctness examples pass");
process.exit(failed ? 1 : 0);
