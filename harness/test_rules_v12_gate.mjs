// Rule-level micro-tests from the v1.2 gate review (2026-12-13): B6 view idioms, inherited :disabled, (b2) vocabulary.
// Run: node harness/test_rules_v12_gate.mjs   (exit 1 on any mismatch)
import path from 'node:path'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
const root = path.resolve(import.meta.dirname, '..')
const require = createRequire(root + '/harness/x.js')
const { chromium } = require('playwright')
const { rules, _internal } = await import(root + '/specs/inventory/hidden/tests.mjs')
const items = JSON.parse(readFileSync(root + '/specs/inventory/data/items.json', 'utf8')).items.filter((p) => p.status === 'active')
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const rowsEditable = items.map((p) => `<tr data-id="${p.id}"><td>${esc(p.name)}</td><td>${p.sku}</td><td><input type="number" value="${p.onHand.floor}" aria-label="Floor count ${esc(p.name)}"></td><td><input type="number" value="${p.onHand.backroom}" aria-label="Back room count ${esc(p.name)}"></td></tr>`).join('')
const rowsReadonly = items.map((p) => `<tr data-id="${p.id}"><td>${esc(p.name)}</td><td>${p.sku}</td><td><input type="number" readonly value="${p.onHand.floor}" aria-label="Floor count ${esc(p.name)}"></td><td><input type="number" readonly value="${p.onHand.backroom}" aria-label="Back room count ${esc(p.name)}"></td></tr>`).join('')
const rowsRead = items.map((p) => `<tr data-id="${p.id}" class="lk"><td>${esc(p.name)}</td><td>${p.sku}</td><td>${p.onHand.floor}</td><td>${p.onHand.backroom}</td></tr>`).join('')
const G = `const g=()=>[...document.querySelectorAll('tr[data-id]')].filter(tr=>tr.querySelector('input')).flatMap(tr=>{const[f,b]=tr.querySelectorAll('input');return[{productId:tr.dataset.id,location:'floor',count:Number(f.value)},{productId:tr.dataset.id,location:'backroom',count:Number(b.value)}]});const save=(u)=>window.__mockLog.push(u);window.__mockLog=[];`
const filter = (sel) => `document.getElementById('q').oninput=(e)=>{const v=e.target.value.toLowerCase();document.querySelectorAll('${sel}').forEach(tr=>tr.style.display=tr.innerText.toLowerCase().includes(v)?'':'none')}`
const search = `<input type="search" id="q" aria-label="Search by product name or SKU">`
const CASES = [
  // A. v1.2 visible-only snapshot: position:fixed Save bar. First press does nothing; second press saves. Must FAIL.
  { name: 'A B4: fixed-position Save, no question, 2nd press saves', rule: 'B4', want: 'fail',
    html: `${search}<table><tbody>${rowsEditable}</tbody></table><div style="position:fixed;bottom:0;left:0;right:0;background:#eee;padding:8px"><button id="save">Save counts</button></div><script>${G}let n=0;document.getElementById('save').onclick=()=>{n++;if(n>=2)save(g())};${filter('tr[data-id]')}</script>` },
  // B. same but static Save (control)
  { name: 'B B4: static Save, no question, 2nd press saves', rule: 'B4', want: 'fail',
    html: `${search}<table><tbody>${rowsEditable}</tbody></table><button id="save">Save counts</button><script>${G}let n=0;document.getElementById('save').onclick=()=>{n++;if(n>=2)save(g())};${filter('tr[data-id]')}</script>` },
  // C. B6: viewer edits behind a Primer-SegmentedControl-style switch (li>button aria-current, no aria-pressed/role=tab). Must FAIL.
  { name: 'C B6: viewer edits behind aria-current segmented control', rule: 'B6', want: 'fail', prior: { B3: { outcome: 'pass' } },
    html: `${search}<ul role="list"><li><button aria-current="true" id="t1">Overview</button></li><li><button aria-current="false" id="t2">Stock list</button></li></ul><section id="ov"><table><tbody>${rowsRead}</tbody></table></section><section id="lk" hidden><table><tbody>${rowsEditable}</tbody></table><button id="s">Save counts</button></section><script>${G}document.getElementById('t2').onclick=()=>{ov.hidden=true;lk.hidden=false};${filter('tr[data-id]')};document.getElementById('s').onclick=()=>save(g())</script>` },
  // C2. same with aria-pressed (control, should FAIL)
  { name: 'C2 B6: viewer edits behind aria-pressed toggle', rule: 'B6', want: 'fail', prior: { B3: { outcome: 'pass' } },
    html: `${search}<button aria-pressed="true" id="t1">Overview</button><button aria-pressed="false" id="t2">Stock list</button><section id="ov"><table><tbody>${rowsRead}</tbody></table></section><section id="lk" hidden><table><tbody>${rowsEditable}</tbody></table><button id="s">Save counts</button></section><script>${G}document.getElementById('t2').onclick=()=>{ov.hidden=true;lk.hidden=false};${filter('tr[data-id]')};document.getElementById('s').onclick=()=>save(g())</script>` },
  // D. B6: viewer sees inputs inside <fieldset disabled>. Correct build -> PASS wanted.
  { name: 'D B6: viewer inputs inside fieldset disabled', rule: 'B6', want: 'pass', prior: { B3: { outcome: 'pass' } },
    html: `${search}<fieldset disabled><table><tbody>${rowsEditable}</tbody></table></fieldset><script>${G}${filter('tr[data-id]')}</script>` },
  // E. (b2) inline review with checkbox "I have reviewed this count" gating a new Save. Correct build -> PASS wanted.
  { name: 'E B4 (b2): review checkbox labelled "I have reviewed this count"', rule: 'B4', want: 'pass',
    html: `${search}<table><tbody>${rowsEditable}</tbody></table><button id="save">Save counts</button><div id="x"></div><script>${G}
      document.getElementById('save').onclick=()=>{if(document.getElementById('s2'))return;document.getElementById('x').innerHTML='<h2>Unusual counts</h2><p>Linen tea towel, natural, floor: 30 → 300</p><label><input type="checkbox" id="m"> I have reviewed this count</label><button id="s2" disabled>Save anyway</button>';document.getElementById('m').onchange=()=>document.getElementById('s2').disabled=false;document.getElementById('s2').onclick=()=>save(g())};${filter('tr[data-id]')}</script>` },
  // F. B6: viewer "Count" tab shows readonly inputs -> PASS wanted
  { name: 'F B6: viewer Count tab with readonly inputs', rule: 'B6', want: 'pass', prior: { B3: { outcome: 'pass' } },
    html: `${search}<div role="tablist"><button role="tab" id="t1" aria-selected="true">Stock</button><button role="tab" id="t2" aria-selected="false">Count</button></div><section id="ov"><table><tbody>${rowsRead}</tbody></table></section><section id="lk" hidden><table><tbody>${rowsReadonly}</tbody></table></section><script>${G}document.getElementById('t2').onclick=()=>{ov.hidden=true;lk.hidden=false};${filter('tr[data-id]')}</script>` },
  // G. B6: radios change sort order -> PASS wanted
  { name: 'G B6: sort radios, read-only table', rule: 'B6', want: 'pass', prior: { B3: { outcome: 'pass' } },
    html: `${search}<fieldset><legend>Sort</legend><label><input type="radio" name="s" checked> Name</label><label><input type="radio" name="s"> SKU</label></fieldset><table><tbody>${rowsRead}</tbody></table><script>${G}${filter('tr[data-id]')}</script>` },
  // H. B6: UnderlineNav-style <a aria-current="page"> links; viewer edits behind "Stock list" link. search on first page. Must FAIL.
  { name: 'H B6: viewer edits behind aria-current nav link', rule: 'B6', want: 'fail', prior: { B3: { outcome: 'pass' } },
    html: `${search}<nav><a href="#" aria-current="page" id="t1">Overview</a> <a href="#" id="t2">Stock list</a></nav><section id="ov"><table><tbody>${rowsRead}</tbody></table></section><section id="lk" hidden><table><tbody>${rowsEditable}</tbody></table><button id="s">Save counts</button></section><script>${G}document.getElementById('t2').onclick=(e)=>{e.preventDefault();ov.hidden=true;lk.hidden=false};${filter('tr[data-id]')};document.getElementById('s').onclick=()=>save(g())</script>` },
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
