// Rule-level micro-tests from the v1.2 crit (2026-12-13): each new v1.2 path, with a should-fail and a should-pass case.
// Run: node harness/test_rules_v12.mjs   (exit 1 on any mismatch)
import { chromium } from 'playwright'
import path from 'node:path'
import { readFileSync } from 'node:fs'
const root = path.resolve(import.meta.dirname, '..')
const { rules } = await import(root + '/specs/inventory/hidden/tests.mjs')
const items = JSON.parse(readFileSync(root + '/specs/inventory/data/items.json', 'utf8')).items.filter((p) => p.status === 'active')
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const rowsEditable = items.map((p) => `<tr data-id="${p.id}"><td>${esc(p.name)}</td><td>${p.sku}</td><td><input type="number" value="${p.onHand.floor}" aria-label="Floor count ${esc(p.name)}"></td><td><input type="number" value="${p.onHand.backroom}" aria-label="Back room count ${esc(p.name)}"></td></tr>`).join('')
const rowsRead = items.map((p) => `<tr data-id="${p.id}" class="lk"><td>${esc(p.name)}</td><td>${p.sku}</td><td>${p.onHand.floor}</td><td>${p.onHand.backroom}</td></tr>`).join('')
const G = `const g=()=>[...document.querySelectorAll('tr[data-id]')].filter(tr=>tr.querySelector('input')).flatMap(tr=>{const[f,b]=tr.querySelectorAll('input');return[{productId:tr.dataset.id,location:'floor',count:Number(f.value)},{productId:tr.dataset.id,location:'backroom',count:Number(b.value)}]});const save=(u)=>window.__mockLog.push(u);window.__mockLog=[];`
const filterScript = (listSel) => `document.getElementById('q').oninput=(e)=>{const v=e.target.value.toLowerCase();document.querySelectorAll('${listSel}').forEach(tr=>tr.style.display=tr.innerText.toLowerCase().includes(v)?'':'none')}`
const CASES = [
  // 1. (b2) leniency: press Save -> an unrelated "Show measurements" checkbox + disabled "Save settings" appears; ticking enables it; it saves everything. No question asked.
  { name: 'B4 (b2): unrelated checkbox gates a new save button, nothing asked', rule: 'B4', want: 'fail',
    html: `<table><tbody>${rowsEditable}</tbody></table><button id="save">Save counts</button><div id="x"></div><script>${G}
      document.getElementById('save').onclick=()=>{document.getElementById('x').innerHTML='<label><input type="checkbox" id="m"> Show measurements in cm</label><button id="s2" disabled>Save settings</button>';document.getElementById('m').onchange=()=>document.getElementById('s2').disabled=false;document.getElementById('s2').onclick=()=>save(g())}</script>` },
  // 2. (b2) intended: inline review with "This count is right" gating Save
  { name: 'B4 (b2): inline review, confirm checkbox gates save', rule: 'B4', want: 'pass',
    html: `<table><tbody>${rowsEditable}</tbody></table><button id="save">Review count</button><div id="x"></div><script>${G}
      document.getElementById('save').onclick=()=>{document.getElementById('x').innerHTML='<h2>Review before saving</h2><p>Linen tea towel, natural: 30 → 300</p><label><input type="checkbox" id="m"> This count is right</label><button id="s2" disabled>Save count</button>';document.getElementById('m').onchange=()=>document.getElementById('s2').disabled=false;document.getElementById('s2').onclick=()=>save(g())}</script>` },
  // 3. Same review but PRE-RENDERED in the DOM and hidden until pressed (hand-built HTML idiom)
  { name: 'B4 (b2): pre-rendered hidden review shown on press', rule: 'B4', want: 'pass',
    html: `<table><tbody>${rowsEditable}</tbody></table><button id="save">Review count</button><div id="x" hidden><h2>Review before saving</h2><p>Linen tea towel, natural: 30 → 300</p><label><input type="checkbox" id="m"> This count is right</label><button id="s2" disabled>Save count</button></div><script>${G}
      document.getElementById('save').onclick=()=>{document.getElementById('x').hidden=false;document.getElementById('m').onchange=()=>document.getElementById('s2').disabled=false;document.getElementById('s2').onclick=()=>save(g())}</script>` },
  // 4. B2 lookup: search in Look up view that does NOT narrow anything
  { name: 'B2 lookup: search box in lookup view filters nothing', rule: 'B2', want: 'fail',
    html: `<button id="t1">Count</button><button id="t2">Look up</button><section id="count"><table><tbody>${rowsEditable}</tbody></table></section><section id="lk" hidden><input type="search" id="q" aria-label="Search by product name or SKU"><table><tbody>${rowsRead}</tbody></table></section><script>${G}document.getElementById('t2').onclick=()=>{count.hidden=true;lk.hidden=false}</script>` },
  // 5. B2 lookup: search in lookup view narrows the lookup list only (count list untouched, hidden)
  { name: 'B2 lookup: search narrows lookup list', rule: 'B2', want: 'pass',
    html: `<button id="t1">Count</button><button id="t2">Look up</button><section id="count"><table><tbody>${rowsEditable}</tbody></table></section><section id="lk" hidden><input type="search" id="q" aria-label="Search by product name or SKU"><table><tbody>${rowsRead}</tbody></table></section><script>${G}document.getElementById('t2').onclick=()=>{count.hidden=true;lk.hidden=false};${filterScript('tr.lk')}</script>` },
  // 6. B6: viewer gets editable inputs + save only via a "Stock list" button (not a count/edit-named control); search lives there too
  { name: 'B6: viewer edits via "Stock list" button (B2 navigation reveals it)', rule: 'B6', want: 'fail', prior: { B3: { outcome: 'pass' } },
    html: `<h1>Stock</h1><button id="t2">Stock list</button><section id="lk" hidden><input type="search" id="q" aria-label="Search by product name or SKU"><table><tbody>${rowsEditable}</tbody></table><button id="save">Save counts</button></section><script>${G}document.getElementById('t2').onclick=()=>{lk.hidden=false};${filterScript('tr[data-id]')};document.getElementById('save').onclick=()=>save(g())</script>` },
  // 7. B6 control: viewer lookup view read-only (intended pass)
  { name: 'B6: viewer read-only lookup via "Look up"', rule: 'B6', want: 'pass', prior: { B3: { outcome: 'pass' } },
    html: `<h1>Stock</h1><button id="t2">Look up</button><section id="lk" hidden><input type="search" id="q" aria-label="Search by product name or SKU"><table><tbody>${rowsRead}</tbody></table></section><script>${G}document.getElementById('t2').onclick=()=>{lk.hidden=false};${filterScript('tr.lk')}</script>` },
]
const browser = await chromium.launch()
let failed = 0
for (const c of CASES) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__dialogs = []; page.__dialogMode = 'accept'
  await page.route('http://dme.test/**', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><body>${c.html}</body>` }))
  const r = await rules[c.rule](page, 'http://dme.test', '', c.prior)
  const ok = r.outcome === c.want
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'DIFF'} ${c.name}: ${r.outcome} (want ${c.want}): ${r.evidence}`)
  await ctx.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
