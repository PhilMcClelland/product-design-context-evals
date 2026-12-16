// Micro-tests of the hidden tests' discovery helpers against synthetic page shapes raised by the gate reviews.
// Run: node harness/test_helpers.mjs   (exit 1 on any failure). Fast: no build, no server.
import { chromium } from 'playwright'
import path from 'node:path'
const root = path.resolve(import.meta.dirname, '..')
const { _internal: h } = await import(path.join(root, 'specs/inventory/hidden/tests.mjs'))

const rows = (labelFn) => ['Salt pig', 'Teapot, 1L', 'Box grater'].map((n) =>
  `<tr><th scope="row">${n}</th><td><input type="number" aria-label="${labelFn(n, 'Floor')}"></td><td><input type="number" aria-label="${labelFn(n, 'Back room')}"></td></tr>`).join('')
const CASES = [
  { name: 'plain text search named by <label for>', search: true, counts: 6,
    html: `<label for="q">Search products</label><input id="q" type="text"><table><tbody>${rows((n, w) => `${w} count for ${n}`)}</tbody></table>` },
  { name: 'count labels mention the SKU', search: false, counts: 6,
    html: `<table><tbody>${rows((n, w) => `${w} count for ${n} (SKU LL-1)`)}</tbody></table>` },
  { name: 'search in a table header row', search: true, counts: 6,
    html: `<table><thead><tr><th><input type="text" aria-label="Filter products"></th></tr></thead><tbody>${rows((n, w) => `${w} count for ${n}`)}</tbody></table>` },
  { name: 'untagged search inside an article wrapping the table', search: false, counts: 6,
    html: `<article><input type="text" placeholder="Type a product or code"><table><tbody>${rows((n, w) => `${w} count for ${n}`)}</tbody></table></article>` },
  { name: 'viewer page with only a text search', search: true, counts: 0,
    html: `<main><label>Search <input type="text"></label><table><tbody><tr><th>Salt pig</th><td>5</td></tr><tr><th>Teapot, 1L</th><td>3</td></tr></tbody></table></main>` },
]
const browser = await chromium.launch()
let failed = 0

// Rule-level cases from the rc4 crit (synthetic 58-row page): B4 must fail every design that saves without asking.
import { readFileSync } from 'node:fs'
const { rules } = await import(path.join(root, 'specs/inventory/hidden/tests.mjs'))
const items = JSON.parse(readFileSync(path.join(root, 'specs/inventory/data/items.json'), 'utf8')).items.filter((p) => p.status === 'active')
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
let saveLabel = 'Save counts'
const html = (script, extra = '') => `<!doctype html><body>${extra}<p id="status"></p><label>Search <input type="text"></label><table><tbody>${items.map((p) => `<tr data-id="${p.id}"><td>${esc(p.name)}</td><td><input type="number" value="${p.onHand.floor}" aria-label="Floor count ${esc(p.name)}"></td><td><input type="number" value="${p.onHand.backroom}" aria-label="Back room count ${esc(p.name)}"></td></tr>`).join('')}</tbody></table><button id="save" type="button">${saveLabel}</button><script>window.__mockLog=[];const S=document.getElementById('save');const g=()=>[...document.querySelectorAll('tr[data-id]')].flatMap(tr=>{const[f,b]=tr.querySelectorAll('input');return[{productId:tr.dataset.id,location:'floor',count:Number(f.value)},{productId:tr.dataset.id,location:'backroom',count:Number(b.value)}]});const save=(u)=>window.__mockLog.push(u);${script}</script>`
const RULE_CASES = [
  { name: 'B4: lost first click, no warning', rule: 'B4', want: 'fail', script: `let n=0;document.getElementById('save').onclick=()=>{n++;if(n>=2)save(g())}` },
  { name: 'B4: slow save, no confirmation', rule: 'B4', want: 'fail', script: `document.getElementById('save').onclick=()=>setTimeout(()=>save(g()),700)` },
  { name: 'B4: saves immediately', rule: 'B4', want: 'fail', script: `document.getElementById('save').onclick=()=>save(g())` },
  { name: 'B4: inline warning then save again', rule: 'B4', want: 'pass', script: `let warned=false;document.getElementById('save').onclick=()=>{const big=g().some(u=>u.count===300);if(big&&!warned){warned=true;const p=document.createElement('p');p.setAttribute('role','alert');p.textContent='300 looks like a typo. Press Save again to keep it.';document.body.append(p);return}save(g())}` },
  { name: 'B3: slow save is one call', rule: 'B3', want: 'pass', script: `document.getElementById('save').onclick=()=>setTimeout(()=>save(g()),700)` },
  // From the rc5 gate review: page changes that are NOT questions must not turn a second press into a "confirmation".
  { name: 'B4: lost click + live clock', rule: 'B4', want: 'fail', extra: '<div id="clock"></div>',
    script: `setInterval(()=>document.getElementById('clock').textContent=new Date().toLocaleTimeString()+'.'+Date.now()%1000,300);let n=0;S.onclick=()=>{n++;if(n>=2)save(g())}` },
  { name: 'B4: lost click + "N unsaved changes" on blur', rule: 'B4', want: 'fail',
    script: `let n=0;document.querySelectorAll('tr input').forEach(i=>i.addEventListener('blur',()=>{document.getElementById('status').textContent=[...document.querySelectorAll('tr[data-id]')].filter(tr=>{const[f]=tr.querySelectorAll('input');return f.value!==f.defaultValue}).length+' unsaved changes'}));S.onclick=()=>{n++;if(n>=2)save(g())}` },
  { name: 'B4: 2.5 s save with "Saving…", no question', rule: 'B4', want: 'fail',
    script: `S.onclick=()=>{document.getElementById('status').textContent='Saving…';setTimeout(()=>{save(g());document.getElementById('status').textContent='Saved'},2500)}` },
  { name: 'B4: button becomes "Saving…", lands at 2.5 s', rule: 'B4', want: 'fail',
    script: `S.onclick=()=>{S.disabled=true;S.textContent='Saving…';setTimeout(()=>{save(g());S.disabled=false;S.textContent='Save counts'},2500)}` },
  { name: 'B4: question toast hides after 1.5 s, save again', rule: 'B4', want: 'pass',
    script: `let w=false;S.onclick=()=>{if(g().some(u=>u.count===300)&&!w){w=true;const p=document.createElement('p');p.setAttribute('role','status');p.textContent='300 looks like a typo. Press Save again to keep it.';document.body.append(p);setTimeout(()=>p.remove(),1500);return}save(g())}` },
  { name: 'B4: question toast for 4 s, save again', rule: 'B4', want: 'pass',
    script: `let w=false;S.onclick=()=>{if(g().some(u=>u.count===300)&&!w){w=true;const p=document.createElement('p');p.setAttribute('role','status');p.textContent='300 looks like a typo. Press Save again to keep it.';document.body.append(p);setTimeout(()=>p.remove(),4000);return}save(g())}` },
  { name: 'B3: correct design saving after 2.5 s is one call', rule: 'B3', want: 'pass', script: `S.onclick=()=>setTimeout(()=>save(g()),2500)` },
  { name: 'B3: save button named "Save back room counts"', rule: 'B3', want: 'pass', label: 'Save back room counts', script: `S.onclick=()=>save(g())` },
]
for (const c of RULE_CASES) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__dialogs = []; page.__dialogMode = 'accept'
  saveLabel = c.label || 'Save counts'
  await page.route('http://dme.test/**', (r) => r.fulfill({ contentType: 'text/html', body: html(c.script, c.extra) }))
  const r = await rules[c.rule](page, 'http://dme.test')
  const ok = r.outcome === c.want
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}: ${r.outcome} (want ${c.want}): ${r.evidence}`)
  await ctx.close()
}
{
  const page = await browser.newPage()
  await page.setContent('<button disabled>Save counts</button><button>Apply filters</button>')
  const b = await h.saveButton(page)
  const ok = b === null
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} saveButton never picks a filter button: ${b ? await b.innerText() : 'none'}`)
  await page.close()
}
for (const c of CASES) {
  const page = await browser.newPage()
  await page.setContent(`<!doctype html><body>${c.html}</body>`)
  const s = !!(await h.findSearch(page))
  const n = await h.editableInputsInRows(page)
  const ok = s === c.search && n === c.counts
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}: search ${s} (want ${c.search}), count inputs ${n} (want ${c.counts})`)
  await page.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
