// Validation for component_correctness.mjs on real builds: plant known errors in a copy of each build's source and
// check that the scorer flags exactly those, and that the TypeScript compiler (an independent oracle) reports an error
// on every line the scorer flags. The real builds all pass the harness typecheck, so unplanted they show no violations.
//
//   node cc_mutation_check.mjs <repo> [<repo> ...]
//
// Per build, in a scratch copy (src/ and configs copied, node_modules symlinked; the workspace is never touched):
//   1. invented prop: ` zzInventedProp="x"` added to the first design-system element in the largest source file;
//   2. illegal enum: the first string-literal value of a known enum prop (variant, kind, size, appearance, ...) on a
//      design-system element, replaced with "zz-not-a-value";
//   3. invented import: `import { ZzNotAnExport } from '<the package the file already imports>'`.
// Expected: (1) a prop violation, or unchecked if that component's props type is open; (2) an enum violation; (3) an
// import violation; nothing else.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { analyze, detectSystem } from "./component_correctness.mjs";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const ENUM_PROPS = ["variant", "kind", "size", "appearance", "spacing", "type", "gap", "direction", "align", "weight", "as"];
const SYS_SPEC = { primer: /^@primer\//, carbon: /^@carbon\//, atlassian: /^@atlaskit\//, shadcn: /components\/ui\// };

function scratchCopy(repo) {
  const dst = fs.mkdtempSync(path.join(os.tmpdir(), "ccmut-"));
  for (const f of fs.readdirSync(repo)) {
    if (f === "node_modules") fs.symlinkSync(path.join(repo, f), path.join(dst, f));
    else if (f === "src") fs.cpSync(path.join(repo, f), path.join(dst, f), { recursive: true });
    else if (/^(package\.json|tsconfig.*\.json|components\.json)$/.test(f)) fs.copyFileSync(path.join(repo, f), path.join(dst, f));
  }
  return dst;
}

function mutate(file, system) {
  const text = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const locals = new Set();
  let spec = null;
  for (const d of sf.statements.filter(ts.isImportDeclaration)) {
    if (!SYS_SPEC[system].test(d.moduleSpecifier.text) || !d.importClause) continue;
    spec ??= d.moduleSpecifier.text;
    if (d.importClause.name) locals.add(d.importClause.name.text);
    const nb = d.importClause.namedBindings;
    if (nb && ts.isNamedImports(nb)) nb.elements.forEach((e) => locals.add(e.name.text));
    if (nb && ts.isNamespaceImport(nb)) locals.add(nb.name.text);
  }
  const els = [];
  const visit = (n) => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n))) {
      let t = n.tagName;
      while (ts.isPropertyAccessExpression(t)) t = t.expression;
      if (ts.isIdentifier(t) && locals.has(t.text)) els.push(n);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!els.length || !spec) return null;
  const edits = [];
  const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 2; // +1 for 1-based, +1 for the import added on top
  const first = els[0];
  edits.push({ pos: first.tagName.getEnd(), del: 0, ins: ' zzInventedProp="x"', what: "prop", line: lineOf(first.tagName.getEnd()), component: first.tagName.getText(sf) });
  outer: for (const el of els)
    for (const a of el.attributes.properties)
      if (ts.isJsxAttribute(a) && ENUM_PROPS.includes(a.name.getText(sf)) && a.initializer && ts.isStringLiteral(a.initializer) && el !== first) {
        edits.push({ pos: a.initializer.getStart(sf), del: a.initializer.getWidth(sf), ins: '"zz-not-a-value"', what: "enum", line: lineOf(a.getStart(sf)),
          component: el.tagName.getText(sf), prop: a.name.getText(sf), was: a.initializer.text });
        break outer;
      }
  let out = text;
  for (const e of [...edits].sort((x, y) => y.pos - x.pos)) out = out.slice(0, e.pos) + e.ins + out.slice(e.pos + e.del);
  out = `import { ZzNotAnExport } from ${JSON.stringify(spec)}; void ZzNotAnExport;\n` + out;
  edits.push({ what: "import", line: 1, module: spec });
  fs.writeFileSync(file, out);
  return edits;
}

function compilerErrorLines(repo, file) {
  const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile(path.join(repo, "tsconfig.app.json"), ts.sys.readFile).config, ts.sys, repo);
  const program = ts.createProgram([file], { ...cfg.options, noEmit: true, types: [], noUnusedLocals: false, noUnusedParameters: false });
  const sf = program.getSourceFile(file);
  return new Set(ts.getPreEmitDiagnostics(program, sf).filter((d) => d.file === sf).map((d) => sf.getLineAndCharacterOfPosition(d.start).line + 1));
}

const report = [];
for (const repo of process.argv.slice(2)) {
  const system = detectSystem(repo);
  const before = analyze(repo);
  const dst = scratchCopy(repo);
  try {
    const files = fs.readdirSync(path.join(dst, "src"), { recursive: true }).map((f) => path.join(dst, "src", f))
      .filter((f) => /\.tsx$/.test(f) && !f.includes(`${path.sep}components${path.sep}ui${path.sep}`)).sort((a, b) => fs.statSync(b).size - fs.statSync(a).size);
    let planted = null;
    const target = files.find((f) => (planted = mutate(f, system)) !== null);
    if (!target) { report.push({ repo, system, skipped: "no design-system element found" }); continue; }
    const after = analyze(dst, { system });
    const tsLines = compilerErrorLines(dst, target);
    const rel = path.relative(dst, target);
    const flagged = after.violations.map((v) => ({ ...v, line: +v.at.split(":").at(-1), file: v.at.slice(0, v.at.lastIndexOf(":")) }));
    report.push({
      repo, system, file: rel, before_violations: before.violations.length,
      planted: planted.map(({ pos, del, ins, ...p }) => p),
      after: { prop_validity: after.prop_validity, enum_validity: after.enum_validity, import_match: after.import_match },
      flagged: flagged.map((v) => ({ kind: v.kind, at: `${v.file}:${v.line}`, component: v.component, prop: v.prop, value: v.value, name: v.name,
        compiler_error_on_line: v.file === rel ? tsLines.has(v.line) : null, allowed: v.allowed })),
      open_props_components: after.open_props_components,
    });
  } finally {
    fs.rmSync(dst, { recursive: true, force: true });
  }
}
console.log(JSON.stringify(report, null, 1));
