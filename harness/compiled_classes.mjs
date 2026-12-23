// The atomic class names that given source files emit under Compiled (Atlassian's CSS-in-JS), for the contrast-source
// attribution (analysis/contrast_sources.py): an atomic class like `._syaz1gmx{color:...}` is named by its property and
// value, so the system's packages and the agent's code can emit the very same class; compiling the agent's own files
// tells which classes its code can put on an element.
// Usage: node harness/compiled_classes.mjs <repo> <file> ...   -> JSON {"classes": [...], "errors": {file: message}}
// Uses the workspace's own @compiled/vite-plugin with the scaffold's options (systems/atlassian/scaffold/vite.config.ts).
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [repo, ...files] = process.argv.slice(2)
const req = createRequire(path.join(path.resolve(repo), 'package.json'))
const { compiled } = await import(pathToFileURL(req.resolve('@compiled/vite-plugin')).href)
const plugin = compiled({ importSources: ['@atlaskit/css'], transformerBabelPlugins: [req.resolve('@atlaskit/tokens/babel-plugin')] })
const ctx = { error: (e) => { throw e instanceof Error ? e : new Error(String(e?.message ?? e)) }, warn: () => {}, addWatchFile: () => {}, emitFile: () => '' }
plugin.configResolved?.call(ctx, { command: 'build', root: path.resolve(repo), build: {}, isProduction: true, plugins: [] })
const classes = new Set(), errors = {}
for (const f of files) {
  try {
    const res = await plugin.transform.call(ctx, readFileSync(f, 'utf8'), path.resolve(f), { ssr: false })
    for (const m of (res?.code || '').matchAll(/(?<![\w-])_[a-z0-9]{8}(?![\w-])/g)) classes.add(m[0])
  } catch (e) { errors[f] = String(e.message || e).slice(0, 200) }
}
console.log(JSON.stringify({ classes: [...classes].sort(), errors }))
