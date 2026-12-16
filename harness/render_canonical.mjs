// Render each system's canonical StockLevel in its own scaffold, for the pre-freeze equivalence review.
// Usage: node harness/render_canonical.mjs [outDir]   (default: docs/reviews/canonical-check)
// Builds from the committed scaffolds (npm ci from each lockfile), so it also proves they install cleanly.
// Runs one system at a time (shared VM).
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs/reviews/canonical-check'))
const systems = ['primer-react', 'primer-tokens-html', 'shadcn']
const work = path.join(tmpdir(), 'dme-canonical')
mkdirSync(outDir, { recursive: true })

const app = `import { useEffect, useState } from 'react'
import { getProducts, type Product } from './api/inventory'
import { StockLevel, StockLevelHeader } from './canonical/StockLevel'

export default function App() {
  const [rows, setRows] = useState<Product[]>([])
  useEffect(() => {
    getProducts().then((ps) => setRows(ps.filter((p, i) => i < 4 || p.onHand.floor + p.onHand.backroom <= p.reorderPoint)))
  }, [])
  return (
    <table style={{ margin: 24 }}>
      <thead><tr><th style={{ textAlign: 'left', paddingRight: 24 }}>Product</th><th style={{ textAlign: 'right', paddingRight: 24 }}><StockLevelHeader>On hand</StockLevelHeader></th><th style={{ textAlign: 'right' }}>Reorder at</th></tr></thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.id}><td style={{ paddingRight: 24 }}>{p.name}</td><td style={{ textAlign: 'right', paddingRight: 24 }}><StockLevel product={p} /></td><td style={{ textAlign: 'right' }}>{p.reorderPoint}</td></tr>
        ))}
      </tbody>
    </table>
  )
}
`

const browser = await chromium.launch()
let port = 4801
for (const s of systems) {
  const dir = path.join(work, s)
  rmSync(dir, { recursive: true, force: true })
  cpSync(path.join(root, 'systems', s, 'scaffold'), dir, { recursive: true })
  cpSync(path.join(root, 'specs/inventory/data'), path.join(dir, 'src/api'), { recursive: true })
  mkdirSync(path.join(dir, 'src/canonical'), { recursive: true })
  cpSync(path.join(root, 'systems', s, 'canonical/inventory/StockLevel.tsx'), path.join(dir, 'src/canonical/StockLevel.tsx'))
  writeFileSync(path.join(dir, 'src/App.tsx'), app)
  const run = (args) => execFileSync('npm', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
  run(['ci', '--no-audit', '--no-fund', '--loglevel=error'])
  for (const script of ['typecheck', 'lint', 'build']) run(['run', '-s', script])
  const p = port++
  // Launch vite itself, not via npx: killing an npx wrapper leaves its vite child running.
  const srv = spawn(path.join(dir, 'node_modules/.bin/vite'), ['preview', '--port', String(p), '--strictPort'], { cwd: dir, stdio: 'ignore' })
  try {
    await new Promise((r) => setTimeout(r, 2500))
    const page = await browser.newPage({ viewport: { width: 640, height: 640 }, deviceScaleFactor: 2 })
    await page.goto(`http://localhost:${p}/`)
    await page.waitForSelector('tbody tr')
    await page.screenshot({ path: path.join(outDir, `stocklevel-${s}.png`), fullPage: true })
    await page.close()
    console.log(`${s}: ci + typecheck + lint + build + screenshot ok`)
  } finally {
    srv.kill()
  }
}
await browser.close()
