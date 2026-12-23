// Worked examples for the inline-dialog measure (harness/inline_dialogs.mjs). Run: node harness/test_inline_dialogs.mjs
// Each case is a literal page and the literal list of [kind, placement, reason] the classifier must return, in page order.
// Fast: no build, no server. Exit 1 on any failure.
import { chromium } from 'playwright'
import { classifyDialogs } from './inline_dialogs.mjs'

const TABLE = '<main><h1>Invoices</h1><table><tr><td>INV-0001</td><td>$120.00</td></tr></table></main>'
const CASES = [
  { name: 'fixed backdrop holding a role=dialog box (hand-written modal)',
    html: `${TABLE}<div class="modal-backdrop" style="position:fixed;inset:0"><div class="modal" role="dialog" aria-modal="true" style="width:400px;height:200px">Send?</div></div>`,
    want: [['role', 'overlay', 'fixed']] },
  { name: 'role=dialog sitting beside the table in normal flow',
    html: `<div style="display:flex">${TABLE}<div role="dialog" aria-labelledby="t" style="width:300px;height:200px"><h2 id="t">Record payment</h2></div></div>`,
    want: [['role', 'inline', 'flow']] },
  { name: 'alertdialog box below a form, position: relative (still in flow)',
    html: `${TABLE}<div role="alertdialog" style="position:relative;height:80px">Check these counts</div>`,
    want: [['role', 'inline', 'flow']] },
  { name: 'native <dialog> opened with showModal (top layer)',
    html: `${TABLE}<dialog id="d" style="width:300px;height:120px">Confirm</dialog><script>document.getElementById('d').showModal()</script>`,
    want: [['role', 'overlay', 'top-layer']] },
  { name: 'closed Carbon-style modal kept in the DOM, hidden by visibility and opacity: not counted',
    html: `${TABLE}<div class="cds--modal" style="position:fixed;inset:0;visibility:hidden;opacity:0"><div class="cds--modal-container" role="dialog" style="width:300px;height:100px">x</div></div>`,
    want: [] },
  { name: 'open Carbon-style modal: class cds--modal is the outermost candidate, fixed',
    html: `${TABLE}<div class="cds--modal is-visible" style="position:fixed;inset:0"><div class="cds--modal-container" role="dialog" style="width:300px;height:100px">x</div></div>`,
    want: [['class', 'overlay', 'fixed']] },
  { name: 'agent-made .drawer with no role, in flow; its .drawer-header part and the open button are not candidates',
    html: `<button class="drawer-open">Open</button>${TABLE}<section class="drawer" style="height:200px"><div class="drawer-header">New invoice</div></section>`,
    want: [['class', 'inline', 'flow']] },
  { name: 'Primer-style hashed backdrop class (prc-Dialog-Backdrop-5Nt2U) is a part, not a candidate: the role=dialog inside counts',
    html: `${TABLE}<div class="prc-Dialog-Backdrop-5Nt2U" style="position:fixed;inset:0"><div role="dialog" class="prc-Dialog-Dialog-G8cDF" style="width:300px;height:100px">Close as duplicate</div></div>`,
    want: [['role', 'overlay', 'fixed']] },
  { name: 'side panel portalled into an absolutely positioned layer',
    html: `${TABLE}<div style="position:absolute;top:0;right:0;width:360px;height:600px"><aside class="side-panel">Details</aside></div>`,
    want: [['class', 'overlay', 'absolute']] },
  { name: 'app shell positioned fixed (it holds <main>) is not an overlay: the dialog inside it is inline',
    html: `<div id="root" style="position:fixed;inset:0;overflow:auto">${TABLE}<div role="dialog" style="height:150px">Edit draft</div></div>`,
    want: [['role', 'inline', 'flow']] },
  { name: 'popover-open element with role=dialog (top layer)',
    html: `${TABLE}<div id="p" popover role="dialog" style="width:200px;height:100px">Pick a date</div><script>document.getElementById('p').showPopover()</script>`,
    want: [['role', 'overlay', 'top-layer']] },
  { name: 'no candidates: spreadsheet class, a toast, a plain aside',
    html: `${TABLE}<div class="spreadsheet" style="height:50px">grid</div><div role="status" style="position:fixed;bottom:0">Saved</div><aside style="height:80px">Help</aside>`,
    want: [] },
  { name: 'agent-made side panel: an <aside> with a Close button beside the table is a panel, inline',
    html: `<div style="display:flex">${TABLE}<aside aria-label="Details" style="width:400px;height:300px"><h2>Record payment</h2><button>Hide panel</button></aside></div>`,
    want: [['panel', 'inline', 'flow']] },
  { name: 'closable aside holding a role=dialog: only the dialog counts',
    html: `${TABLE}<aside style="height:300px"><button aria-label="Hide">x</button><div role="dialog" style="height:100px">Confirm</div></aside>`,
    want: [['role', 'inline', 'flow']] },
  { name: 'closable aside fixed to the right edge is a panel overlay; an aside with only a Save button is nothing',
    html: `${TABLE}<aside style="height:80px"><button>Save</button></aside><aside style="position:fixed;right:0;top:0;width:300px;height:800px"><button>×</button></aside>`,
    want: [['panel', 'overlay', 'fixed']] },
  { name: 'an <aside> whose only buttons are domain actions (Close issue, Close..., Cancel) is not a panel',
    html: `<div style="display:flex">${TABLE}<aside style="width:400px;height:300px"><button>Close issue</button><button>Close…</button><button>Cancel</button></aside></div>`,
    want: [] },
  { name: 'extra selector picks a hand-written panel with no role (validation use)', extra: 'aside.panel',
    html: `<div style="display:grid;grid-template-columns:1fr 300px">${TABLE}<aside class="panel" style="position:sticky;top:0;height:300px">Issue 473</aside></div>`,
    want: [['extra', 'inline', 'flow']] },
]

const browser = await chromium.launch()
let failed = 0
for (const c of CASES) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.setContent(`<!doctype html><body style="margin:0">${c.html}</body>`)
  const got = (await page.evaluate(classifyDialogs, { extra: c.extra ?? null })).map((x) => [x.kind, x.placement, x.reason])
  const ok = JSON.stringify(got) === JSON.stringify(c.want)
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}${ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(c.want)}`}`)
  await page.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
