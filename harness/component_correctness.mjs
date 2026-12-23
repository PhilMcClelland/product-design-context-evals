// Component correctness: a static, schema-based check of how a build uses its design system's components.
// Exploratory measure registered in docs/prereg.md, "Amendment 2026-12-22", item 1 (adapted from Gusto's
// prop-validity / enum-validity / import-match scorers, docs/prior-art/README.md). No model judges anything.
//
// The schema for every component comes from the package's own TypeScript types, read with the TypeScript 5.9
// compiler API (harness/node_modules/typescript; the workspaces ship TypeScript 7, which has no JS API) over the
// build's source and the workspace's installed node_modules. Method and scope: docs/notebook/2026-12-22-component-correctness.md.
//
//   node component_correctness.mjs analyze <repo> [--system primer|carbon|shadcn|atlassian] [--files a.tsx,b.tsx]
//       prints one build's result as JSON.
//   node component_correctness.mjs batch <runs/batch-dir> <out-dir> [--work <dir with <workspace_id>/repo>] [--jobs N] [--named]
//       reads only each run's manifest.json (workspace_id), writes <out-dir>/<blind_id>.json (run_batch.py's blind_id),
//       or <run>.json with --named (non-blind shakedowns only), and prints distributions across builds, nothing per build.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- which imports belong to the design system
const SYSTEM_PREFIX = { primer: "@primer/", carbon: "@carbon/", atlassian: "@atlaskit/" };
const SHADCN_SPEC = /(^|[/@])components\/ui(\/|$)/;

export function detectSystem(repo) {
  const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8"));
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  if (deps.includes("@primer/react")) return "primer";
  if (deps.includes("@carbon/react")) return "carbon";
  if (deps.some((d) => d.startsWith("@atlaskit/"))) return "atlassian";
  if (deps.includes("shadcn") || fs.existsSync(path.join(repo, "components.json")) || fs.existsSync(path.join(repo, "src/components/ui")))
    return "shadcn";
  return null;
}

function uiDir(repo) {
  return path.join(repo, "src", "components", "ui") + path.sep;
}

// Is this import declaration from the system? shadcn's "package" is the workspace's own src/components/ui/.
function isSystemImport(system, spec, resolvedFile, repo) {
  if (system === "shadcn") return SHADCN_SPEC.test(spec) || (!!resolvedFile && path.resolve(resolvedFile).startsWith(uiDir(repo)));
  return spec.startsWith(SYSTEM_PREFIX[system]);
}

function packageName(spec) {
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

// ---------------------------------------------------------------- program
function compilerOptions(repo) {
  for (const name of ["tsconfig.app.json", "tsconfig.json"]) {
    const file = path.join(repo, name);
    if (!fs.existsSync(file)) continue;
    const cfg = ts.readConfigFile(file, ts.sys.readFile);
    if (cfg.error) continue;
    const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, repo, undefined, file);
    if (name === "tsconfig.json" && !parsed.options.jsx) continue; // a references-only root config
    return { ...parsed.options, noEmit: true, skipLibCheck: true, types: [], incremental: false, composite: false };
  }
  return {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX, strict: true, skipLibCheck: true, noEmit: true, allowImportingTsExtensions: true,
    resolveJsonModule: true, baseUrl: repo, paths: { "@/*": ["./src/*"] },
  };
}

function sourceFiles(repo, system) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules") walk(p); }
      else if (/\.(tsx|ts|jsx)$/.test(e.name) && !e.name.endsWith(".d.ts")) out.push(p);
    }
  };
  const src = path.join(repo, "src");
  if (fs.existsSync(src)) walk(src);
  // shadcn's components/ui files are the system itself, not usage of it.
  return system === "shadcn" ? out.filter((f) => !f.startsWith(uiDir(repo))) : out;
}

const isUnknownSymbol = (s) => !s || (s.escapedName === "unknown" && !s.declarations);

// ---------------------------------------------------------------- schema reading
// A props type is checked constituent by constituent: a prop is valid if any union member declares it (discriminated
// prop unions allow a prop on one branch), and its legal string literals are the union of what each member allows.
function constituents(checker, type) {
  const out = [];
  const visit = (t) => {
    if (t.isUnion()) t.types.forEach(visit);
    else out.push(checker.getApparentType(t));
  };
  (Array.isArray(type) ? type : [type]).forEach(visit);
  return out;
}

function isOpenType(checker, type) {
  if (!type) return true;
  return constituents(checker, type).some(
    (t) => (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.TypeParameter)) || !!checker.getIndexInfoOfType(t, ts.IndexKind.String),
  );
}

function findProp(checker, type, name) {
  const found = [];
  for (const t of constituents(checker, type)) {
    const p = checker.getPropertyOfType(t, name);
    if (p) found.push(p);
  }
  return found;
}

// String literals a prop accepts, or null if it is not a string-literal enum (accepts any string, or no string at all).
function enumLiterals(checker, propSyms) {
  const lits = new Set();
  let openString = false;
  const visit = (t) => {
    if (t.isUnion()) return t.types.forEach(visit);
    if (t.isStringLiteral()) return void lits.add(t.value);
    if (t.flags & (ts.TypeFlags.String | ts.TypeFlags.TemplateLiteral | ts.TypeFlags.StringMapping | ts.TypeFlags.Any |
      ts.TypeFlags.Unknown | ts.TypeFlags.TypeParameter | ts.TypeFlags.Index | ts.TypeFlags.IndexedAccess | ts.TypeFlags.Conditional))
      openString = true;
  };
  for (const p of propSyms) visit(checker.getTypeOfSymbol(p));
  if (openString || lits.size === 0) return null;
  return [...lits].sort();
}

// ---------------------------------------------------------------- where else a name is exported
// For an import that fails, is the name exported at another entry point of the same package (a wrong path to a real
// component) or nowhere (an invented component)? Entry points: "." plus every non-wildcard key of the package's
// "exports" map, or, for packages without one (Atlassian, Carbon), its top-level folders that hold a package.json
// (Atlassian's `@atlaskit/button/new` style). For shadcn: every file in src/components/ui. Built only on a failure.
function hostWith(options, overrides) {
  const host = ts.createCompilerHost(options);
  const orig = host.getSourceFile.bind(host), origExists = host.fileExists.bind(host), origRead = host.readFile.bind(host);
  host.getSourceFile = (f, lang, ...rest) => (overrides.has(path.resolve(f)) ? ts.createSourceFile(f, overrides.get(path.resolve(f)), lang, true) : orig(f, lang, ...rest));
  host.fileExists = (f) => overrides.has(path.resolve(f)) || origExists(f);
  host.readFile = (f) => overrides.get(path.resolve(f)) ?? origRead(f);
  return host;
}

function entryPoints(repo, system, pkgName) {
  if (system === "shadcn") {
    const dir = uiDir(repo);
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts")).map((f) => path.join(dir, f.replace(/\.tsx?$/, ""))) : [];
  }
  const root = path.join(repo, "node_modules", pkgName);
  if (!fs.existsSync(path.join(root, "package.json"))) return [];
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  if (pkg.exports && typeof pkg.exports === "object" && Object.keys(pkg.exports).some((k) => k.startsWith(".")))
    return Object.keys(pkg.exports).filter((k) => !k.includes("*") && !/\.(json|css|scss)$/.test(k)).map((k) => (k === "." ? pkgName : pkgName + k.slice(1)));
  const subs = fs.readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== "node_modules" && fs.existsSync(path.join(root, e.name, "package.json"))).map((e) => `${pkgName}/${e.name}`);
  return [pkgName, ...subs.sort()];
}

function exportIndex(ctx, key) {
  if (ctx.indexCache.has(key)) return ctx.indexCache.get(key);
  const index = new Map(); // export name -> entry (bare specifier, or absolute module path for shadcn)
  const entries = entryPoints(ctx.repo, ctx.system, key);
  const virt = path.join(ctx.repo, "src", "__cc_index__.ts");
  const spec = (e) => (path.isAbsolute(e) ? "./" + path.relative(path.dirname(virt), e) : e);
  const text = entries.map((e, i) => `import * as e${i} from ${JSON.stringify(spec(e))};\nexport { e${i} };`).join("\n");
  const program = ts.createProgram([virt], ctx.options, hostWith(ctx.options, new Map([[virt, text]])));
  const checker = program.getTypeChecker();
  program.getSourceFile(virt).statements.filter(ts.isImportDeclaration).forEach((d, i) => {
    const mod = checker.getSymbolAtLocation(d.moduleSpecifier);
    if (mod) for (const ex of checker.getExportsOfModule(mod)) if (!index.has(ex.name)) index.set(ex.name, entries[i]);
  });
  ctx.indexCache.set(key, index);
  return index;
}

// The import line a wrong-path import is checked as for its elements' props: same names, the entry that exports them.
function repairedImport(decl, sf, fixes, file) {
  const clause = decl.importClause;
  const type = clause.isTypeOnly ? "type " : "";
  const fixed = new Map(fixes.map((f) => [f.local, f.entry]));
  const parts = [];
  const named = clause.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : [];
  const keptNamed = [];
  for (const el of named) {
    const entry = fixed.get(el.name.text);
    const text = `${el.isTypeOnly ? "type " : ""}${el.propertyName ? el.propertyName.text + " as " : ""}${el.name.text}`;
    if (entry) {
      const s = path.isAbsolute(entry) ? "./" + path.relative(path.dirname(file), entry) : entry;
      parts.push(`import ${type}{ ${text} } from ${JSON.stringify(s)};`);
    } else keptNamed.push(text);
  }
  const head = [clause.name?.text, clause.namedBindings && ts.isNamespaceImport(clause.namedBindings) ? `* as ${clause.namedBindings.name.text}` : null,
    keptNamed.length ? `{ ${keptNamed.join(", ")} }` : null].filter(Boolean);
  if (head.length) parts.unshift(`import ${type}${head.join(", ")} from ${JSON.stringify(decl.moduleSpecifier.text)};`);
  const lines = decl.getText(sf).split("\n").length - 1;
  return parts.join(" ") + "\n".repeat(lines); // same line count, so reported line numbers still match the build's file
}

// ---------------------------------------------------------------- analysis
function literalString(init) {
  if (!init) return null;
  if (ts.isStringLiteral(init)) return init.text;
  if (ts.isJsxExpression(init) && init.expression && (ts.isStringLiteral(init.expression) || ts.isNoSubstitutionTemplateLiteral(init.expression)))
    return init.expression.text;
  return null;
}

function attrName(attr) {
  return ts.isJsxNamespacedName(attr.name) ? `${attr.name.namespace.text}:${attr.name.name.text}` : attr.name.text;
}

function rootIdentifier(tag) {
  let t = tag;
  while (ts.isPropertyAccessExpression(t)) t = t.expression;
  return ts.isIdentifier(t) ? t : null;
}

function importDeclOf(sym) {
  for (const d of sym?.declarations ?? []) {
    let n = d;
    while (n && !ts.isImportDeclaration(n)) n = n.parent;
    if (n) return { decl: n, binding: d };
  }
  return null;
}

export function analyze(repo, { system = null, files = null } = {}) {
  repo = path.resolve(repo);
  system = system ?? detectSystem(repo);
  if (!system) return { error: "no design system detected" };
  const options = compilerOptions(repo);
  const roots = files ? files.map((f) => path.resolve(repo, f)) : sourceFiles(repo, system);
  const program = ts.createProgram(roots, options);
  const checker = program.getTypeChecker();
  const ctx = { repo, system, options, indexCache: new Map() };
  const c = {
    elements: 0, elements_unknown: 0, props_valid: 0, props_invalid: 0, props_unchecked: 0, spreads: 0,
    enum_valid: 0, enum_invalid: 0, enum_unchecked: 0, imports_valid: 0, imports_invalid: 0, imports_unchecked: 0,
  };
  const violations = [];
  const unchecked = {};
  const note = (why, n = 1) => n && (unchecked[why] = (unchecked[why] ?? 0) + n);
  const lineOf = (sf, n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const openTypes = {}; // component -> props left unchecked because its props type accepts any key
  const overrides = new Map(); // file -> text with wrong-path imports pointed at the entry that exports the name

  // ---- pass 1: import match, on the build's files as written
  for (const file of roots) {
    const sf = program.getSourceFile(file);
    if (!sf) continue;
    const rel = path.relative(repo, file);
    const edits = [];
    for (const decl of sf.statements.filter(ts.isImportDeclaration)) {
      const spec = decl.moduleSpecifier.text;
      const mod = checker.getSymbolAtLocation(decl.moduleSpecifier);
      if (!isSystemImport(system, spec, mod?.declarations?.[0]?.getSourceFile?.().fileName, repo)) continue;
      const clause = decl.importClause;
      if (!clause) { c.imports_unchecked++; note("side-effect import (CSS or setup)"); continue; }
      const bindings = [];
      if (clause.name) bindings.push({ local: clause.name, imported: "default" });
      if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) bindings.push({ local: clause.namedBindings.name, imported: "*" });
      if (clause.namedBindings && ts.isNamedImports(clause.namedBindings))
        for (const el of clause.namedBindings.elements) bindings.push({ local: el.name, imported: (el.propertyName ?? el.name).text });
      const fixes = [];
      for (const b of bindings) {
        const local = checker.getSymbolAtLocation(b.local);
        const ok = !!mod && (b.imported === "*" || !isUnknownSymbol(local && checker.getAliasedSymbol(local)));
        if (ok) { c.imports_valid++; continue; }
        c.imports_invalid++;
        // A default or namespace import names no export, so there is nothing to look up elsewhere.
        const entry = b.imported === "*" || b.imported === "default" ? null
          : exportIndex(ctx, system === "shadcn" ? "ui" : packageName(spec)).get(b.imported) ?? null;
        const shown = entry && path.isAbsolute(entry) ? path.relative(repo, entry) : entry;
        if (entry) fixes.push({ local: b.local.text, entry });
        violations.push({
          kind: "import", at: `${rel}:${lineOf(sf, b.local)}`, module: spec, name: b.imported,
          detail: (!mod ? "entry point does not resolve" : "not exported here") + (entry ? `; exported from ${shown}` : "; exported nowhere in the package"),
        });
      }
      if (fixes.length) edits.push({ decl, text: repairedImport(decl, sf, fixes, file) });
    }
    if (edits.length) {
      let text = sf.text;
      for (const e of edits.sort((x, y) => y.decl.getStart(sf) - x.decl.getStart(sf)))
        text = text.slice(0, e.decl.getStart(sf)) + e.text + text.slice(e.decl.getEnd());
      overrides.set(path.resolve(file), text);
    }
  }

  // ---- pass 2: elements and props. A wrong-path import of a real component is an import error (pass 1), not a
  // props error, so its elements are checked against the component at the entry that exports it.
  const prog2 = overrides.size ? ts.createProgram(roots, options, hostWith(options, overrides)) : program;
  const chk = prog2.getTypeChecker();
  for (const file of roots) {
    const sf = prog2.getSourceFile(file);
    if (!sf) continue;
    const rel = path.relative(repo, file);
    const where = (n) => `${rel}:${lineOf(sf, n)}`;
    const checkElement = (node) => {
      const root = rootIdentifier(node.tagName);
      if (!root) return;
      const rootSym = chk.getSymbolAtLocation(root);
      if (!rootSym || !(rootSym.flags & ts.SymbolFlags.Alias)) return; // local components and intrinsic tags
      const imp = importDeclOf(rootSym);
      if (!imp) return;
      const mod = chk.getSymbolAtLocation(imp.decl.moduleSpecifier);
      if (!isSystemImport(system, imp.decl.moduleSpecifier.text, mod?.declarations?.[0]?.getSourceFile?.().fileName, repo)) return;
      const tagText = node.tagName.getText(sf);
      c.elements++;
      const tagSym = chk.getSymbolAtLocation(ts.isPropertyAccessExpression(node.tagName) ? node.tagName.name : node.tagName);
      const resolved = tagSym && (tagSym.flags & ts.SymbolFlags.Alias ? chk.getAliasedSymbol(tagSym) : tagSym);
      if (!tagSym || isUnknownSymbol(resolved) || !mod) {
        c.elements_unknown++;
        violations.push({ kind: "unknown-component", at: where(node), component: tagText,
          detail: root === node.tagName ? "exported at no entry point of the package" : "not a member of the imported component" });
        const n = node.attributes.properties.filter((a) => !(ts.isJsxAttribute(a) && attrName(a) === "key")).length;
        c.props_unchecked += n;
        note("prop of an unknown component", n);
        return;
      }
      // The schema: the props type the compiler resolves for this element from the package's declarations (the
      // component's props parameter, instantiated for this usage's `as` or generics, plus React's intrinsic attributes).
      const propsType = chk.getContextualType(node.attributes) ?? null;
      // An `as` that names no HTML element breaks the polymorphic props type, so every other prop would look undeclared.
      // Score it as an illegal enum value and leave the element's other props unchecked.
      const asAttr = node.attributes.properties.find((a) => ts.isJsxAttribute(a) && attrName(a) === "as");
      const asValue = asAttr ? literalString(asAttr.initializer) : null;
      if (asValue !== null && !chk.getJsxIntrinsicTagNamesAt(node).some((t) => t.name === asValue)) {
        c.props_valid++;
        c.enum_invalid++;
        violations.push({ kind: "enum", at: where(asAttr), component: tagText, prop: "as", value: asValue, detail: "not an HTML element name" });
        const rest = node.attributes.properties.filter((a) => a !== asAttr && !(ts.isJsxAttribute(a) && attrName(a) === "key")).length;
        c.props_unchecked += rest;
        note("prop beside an illegal `as`", rest);
        return;
      }
      for (const attr of node.attributes.properties) {
        if (ts.isJsxSpreadAttribute(attr)) { c.spreads++; c.props_unchecked++; note("spread props"); continue; }
        const name = attrName(attr);
        if (name === "key") continue; // React's own attribute, never a component prop
        // A prop the types declare is valid even when the rest of the props type is open (Primer's Stack and Carbon's
        // Column are polymorphic over an `any` base): only an undeclared prop on an open type goes unchecked.
        const props = propsType ? findProp(chk, propsType, name) : [];
        if (!props.length) {
          if (!propsType || isOpenType(chk, propsType)) {
            c.props_unchecked++;
            note("undeclared prop on an open props type (any or index signature)");
            openTypes[tagText] = (openTypes[tagText] ?? 0) + 1;
            continue;
          }
          if (name.includes("-")) { c.props_unchecked++; note("hyphenated attribute not declared (JSX accepts any)"); continue; }
          c.props_invalid++;
          violations.push({ kind: "prop", at: where(attr), component: tagText, prop: name, detail: "not a prop of this component" });
          continue;
        }
        c.props_valid++;
        const lits = enumLiterals(chk, props);
        if (!lits) continue;
        const value = literalString(attr.initializer);
        if (value === null) {
          if (attr.initializer) { c.enum_unchecked++; note("enum prop with a non-literal value"); }
          continue;
        }
        if (lits.includes(value)) c.enum_valid++;
        else {
          c.enum_invalid++;
          violations.push({ kind: "enum", at: where(attr), component: tagText, prop: name, value, allowed: lits.length > 40 ? lits.slice(0, 40).concat("...") : lits });
        }
      }
    };
    const visit = (node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) checkElement(node);
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  const ratio = (a, b) => (b ? +(a / b).toFixed(4) : null);
  return {
    system,
    files: roots.length,
    prop_validity: ratio(c.props_valid + c.elements - c.elements_unknown, c.props_valid + c.props_invalid + c.elements),
    enum_validity: ratio(c.enum_valid, c.enum_valid + c.enum_invalid),
    import_match: ratio(c.imports_valid, c.imports_valid + c.imports_invalid),
    counts: c,
    unchecked,
    open_props_components: openTypes,
    violations,
  };
}

// ---------------------------------------------------------------- batch mode
export function blindId(runId) {
  return "b-" + crypto.createHash("sha256").update(runId).digest("hex").slice(0, 8);
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return +(sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)).toFixed(4);
}

export function summarize(results) {
  const out = { builds: results.length };
  for (const k of ["prop_validity", "enum_validity", "import_match"]) {
    const v = results.map((r) => r[k]).filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
    const bins = { "1.0": 0, "0.95-<1": 0, "0.90-<0.95": 0, "0.80-<0.90": 0, "<0.80": 0 };
    for (const x of v) bins[x === 1 ? "1.0" : x >= 0.95 ? "0.95-<1" : x >= 0.9 ? "0.90-<0.95" : x >= 0.8 ? "0.80-<0.90" : "<0.80"]++;
    out[k] = {
      n: v.length, not_applicable: results.length - v.length, min: v[0] ?? null, q1: quantile(v, 0.25), median: quantile(v, 0.5),
      q3: quantile(v, 0.75), max: v.at(-1) ?? null, mean: v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(4) : null, bins,
    };
  }
  const totals = {};
  for (const r of results) for (const [k, n] of Object.entries(r.counts ?? {})) totals[k] = (totals[k] ?? 0) + n;
  out.totals = totals;
  const builds_with = {};
  for (const r of results) for (const kind of new Set((r.violations ?? []).map((v) => v.kind))) builds_with[kind] = (builds_with[kind] ?? 0) + 1;
  out.builds_with_violation_kind = builds_with;
  const uc = {};
  for (const r of results) for (const [k, n] of Object.entries(r.unchecked ?? {})) uc[k] = (uc[k] ?? 0) + n;
  out.unchecked_reasons = uc;
  return out;
}

function runChild(repo) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ["--max-old-space-size=2048", fileURLToPath(import.meta.url), "analyze", repo], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => {
      try { resolve(JSON.parse(out)); } catch { resolve({ error: `exit ${code}: ${err.slice(-500)}` }); }
    });
  });
}

async function batch(batchDir, outDir, { work, jobs, named }) {
  if (jobs > 4) throw new Error("shared VM: at most 4 jobs");
  const runs = fs.readdirSync(batchDir).filter((d) => fs.existsSync(path.join(batchDir, d, "manifest.json"))).sort();
  fs.mkdirSync(outDir, { recursive: true });
  const queue = runs.map((run) => {
    const wid = JSON.parse(fs.readFileSync(path.join(batchDir, run, "manifest.json"), "utf8")).workspace_id; // the only field read
    return { key: named ? run : blindId(run), repo: wid ? path.join(work, wid, "repo") : null };
  });
  const results = [];
  let missing = 0, failed = 0;
  const failures = {};
  const worker = async () => {
    for (let job; (job = queue.shift()); ) {
      if (!job.repo || !fs.existsSync(path.join(job.repo, "src"))) { missing++; continue; }
      const r = await runChild(job.repo);
      if (r.error) { failed++; failures[job.key] = r.error; continue; }
      if (!named) delete r.system; // keep the per-build files free of anything but the opaque id
      fs.writeFileSync(path.join(outDir, `${job.key}.json`), JSON.stringify({ id: job.key, ...r }, null, 1) + "\n");
      results.push(r);
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  const summary = { ...summarize(results), workspaces_missing: missing, analysis_failed: failed,
    failure_reasons: Object.values(failures).reduce((m, e) => ((m[e] = (m[e] ?? 0) + 1), m), {}) };
  if (failed) fs.writeFileSync(path.join(outDir, "_failures.json"), JSON.stringify(failures, null, 1) + "\n");
  fs.writeFileSync(path.join(outDir, "_summary.json"), JSON.stringify(summary, null, 1) + "\n");
  console.log(JSON.stringify(summary, null, 1));
}

const arg = (name, dflt) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : dflt);
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === "analyze") {
    const files = arg("--files", null);
    console.log(JSON.stringify(analyze(a, { system: arg("--system", null), files: files ? files.split(",") : null }), null, 1));
  } else if (cmd === "batch") {
    await batch(a, b, { work: arg("--work", path.join(os.homedir(), "<workdir>", "w")), jobs: +arg("--jobs", "3"), named: process.argv.includes("--named") });
  } else {
    console.error("usage: component_correctness.mjs analyze <repo> | batch <batch-dir> <out-dir>");
    process.exit(2);
  }
}
