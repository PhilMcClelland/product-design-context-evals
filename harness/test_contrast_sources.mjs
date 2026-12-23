// Worked examples for harness/contrast_sources.mjs (run: node test_contrast_sources.mjs). A literal page whose cascade is
// known by reading it: which declaration wins (a later rule, an unlayered rule over a layered one, !important over inline),
// where an inherited var() is declared, which element paints the background, and an opacity on an ancestor.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { winningDecl, varRefs } from './contrast_sources.mjs'

const bad = []
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`) }

// ---- winningDecl on literal CDP-shaped input ----
const rule = (sel, props, extra = {}) => ({ rule: { selectorList: { selectors: [{ text: sel }], text: sel }, origin: 'regular', style: { cssProperties: props }, ...extra }, matchingSelectors: [0] })
const p = (name, value, important = false) => ({ name, value, important, range: {} })
// later rule wins; inline beats rules; an !important rule beats inline
eq('later rule wins', winningDecl({ matchedCSSRules: [rule('.a', [p('color', 'red')]), rule('.b', [p('color', 'blue')])] }, 'color').selector, '.b')
eq('inline beats rule', winningDecl({ matchedCSSRules: [rule('.a', [p('color', 'red')])], inlineStyle: { cssProperties: [p('color', 'green')] } }, 'color').kind, 'inline')
eq('important rule beats inline', winningDecl({ matchedCSSRules: [rule('.a', [p('color', 'red', true)])], inlineStyle: { cssProperties: [p('color', 'green')] } }, 'color').selector, '.a')
eq('earlier important beats later normal', winningDecl({ matchedCSSRules: [rule('.a', [p('color', 'red', true)]), rule('.b', [p('color', 'blue')])] }, 'color').value, 'red')
eq('background shorthand counts for background-color', winningDecl({ matchedCSSRules: [rule('.a', [p('background-color', '#fff')]), rule('.b', [p('background', 'var(--x)')])] }, ['background-color', 'background']).value, 'var(--x)')
eq('disabled declaration skipped', winningDecl({ matchedCSSRules: [rule('.a', [p('color', 'red')]), rule('.b', [{ ...p('color', 'blue'), disabled: true }])] }, 'color').value, 'red')
eq('no declaration', winningDecl({ matchedCSSRules: [rule('.a', [p('margin', '0')])] }, 'color'), null)
eq('varRefs outermost first', varRefs('var(--a, var(--b, #fff))'), ['--a', '--b'])

// ---- the collector on a literal page (needs chromium) ----
const PAGE = `<!doctype html><html lang="en"><head><title>t</title><style>
@layer base { .t1 { color: #333 } }
.t1 { color: #888 }
.card { background: #eee }
.wrap { --muted: #999 }
.t2 { color: var(--muted, #000) }
.t3 { color: #777 !important }
.fade { opacity: .5 }
</style></head><body><main>
<div class="card"><p class="t1">one</p></div>
<div class="wrap"><p class="t2">two</p></div>
<p class="t3" style="color:#000">three</p>
<p style="color:#aaa">four</p>
<div class="fade"><p>five</p></div>
</main></body></html>`
const dir = mkdtempSync(path.join(tmpdir(), 'dme-cs-test-'))
try {
  writeFileSync(path.join(dir, 'p.html'), PAGE)
  execFileSync('node', [path.join(import.meta.dirname, 'contrast_sources.mjs'), '-', path.join(dir, 'out.json'), 'none', '--page', path.join(dir, 'p.html')], { stdio: 'pipe' })
  const nodes = JSON.parse(readFileSync(path.join(dir, 'out.json'), 'utf8')).states.page.nodes
  const by = Object.fromEntries(nodes.map((n) => [n.target, n]))
  eq('five failing nodes', nodes.map((n) => n.target).sort(), ['.fade > p', '.t1', '.t2', '.t3', 'p:nth-child(4)'].sort())
  const t1 = by['.t1']
  // the unlayered .t1 beats the layered one (#333); #888 on #eee: luminances 0.246 and 0.855, (0.905 / 0.296) = 3.05:1.
  // Chrome reports values from a <style> sheet as rgb()
  eq('t1 winner', [t1.fg[0].selector, t1.fg[0].value, t1.fg[0].verified.ok], ['.t1', 'rgb(136, 136, 136)', true])
  eq('t1 painter is the card', [t1.bg[0].el.cls, t1.bg[0].links[0].selector, t1.bg[0].links[0].value], ['card', '.card', 'rgb(238, 238, 238)'])
  eq('t1 ratio', t1.ratio, 3.05)
  // --muted is declared on .wrap, one step up from the paragraph
  const t2 = by['.t2']
  eq('t2 chain', t2.fg.map((l) => [l.prop, l.selector, l.at]), [['color', '.t2', 0], ['--muted', '.wrap', 1]])
  eq('t2 no painter but the page', t2.bg.length, 0)
  eq('t3 important rule over inline', [by['.t3'].fg[0].kind, by['.t3'].fg[0].value], ['rule', 'rgb(119, 119, 119)'])
  eq('four is inline', [by['p:nth-child(4)'].fg[0].kind, by['p:nth-child(4)'].fg[0].value], ['inline', 'rgb(170, 170, 170)'])
  // black text faded by its parent's opacity: the opacity comes from .fade, one step up
  const five = by['.fade > p']
  eq('five colour has no declaration', five.fg[0].kind, 'none')
  eq('five opacity from .fade', five.opacity.map((o) => [o.idx, o.links[0].selector, o.links[0].value]), [[1, '.fade', '0.5']])
} finally {
  rmSync(dir, { recursive: true, force: true })
}

if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
console.log('contrast_sources.mjs: all worked examples pass')
