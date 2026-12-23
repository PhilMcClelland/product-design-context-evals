// Dialogs placed inline (docs/prereg.md, Amendment 2026-12-23, item 3b): find the dialog-like elements on a page and say
// whether each overlays the page or sits in its normal flow. Exploratory measure, never a rule.
// classifyDialogs runs inside the page (page.evaluate(classifyDialogs, opts)), so it must stay self-contained.
//
// Candidates (visible only; the outermost of nested candidates is the one counted):
//   role   - role="dialog" | role="alertdialog" | aria-modal="true" | an open <dialog>
//   class  - a class naming a dialog-like part: a dash/underscore segment that is modal, dialog, drawer, sheet, flyout,
//            sidepanel/side-panel, slideover/slide-over or offcanvas (covers Carbon's cds--modal, cds--side-panel and
//            agent-made .modal/.drawer boxes), unless the segment after it names a part of one (backdrop, overlay, header,
//            title, footer, close, trigger, button...: prc-Dialog-Backdrop-5Nt2U, modal-close-btn) or the element is a control (button, a, input...).
//   extra  - opts.extra: selectors a caller adds (the validation uses it for hand-written inline panels with no role).
//   panel  - OUTSIDE the registered definition, reported apart from it: an <aside> or role=complementary holding a button
//            named exactly Close, Hide or Dismiss (optionally "... panel/details/sidebar/drawer"), or a lone x. Not
//            "Close issue" or "Close...": closing is a domain action in the triage spec. Not Cancel (forms have one). An agent-made side panel that is shown and dismissed like a
//            dialog but has no dialog semantics (seen in the shakedown hand check). Dropped when it contains, or sits in,
//            one of the candidates above, so it never hides or doubles a dialog.
// Placement, walking from the candidate up to <html>:
//   overlay "top-layer"  - the element or an ancestor is :modal (showModal) or :popover-open
//   overlay "fixed"      - ... has position: fixed
//   overlay "absolute"   - ... has position: absolute
//   A positioned ancestor that holds the page itself (a <main>, role=main, <h1> or <table> outside the candidate) is an
//   app shell, not an overlay, and is skipped. Everything else (static, relative, sticky) is "inline".
export function classifyDialogs(opts = {}) {
  const WORDS = new Set(['modal', 'dialog', 'drawer', 'sheet', 'flyout', 'sidepanel', 'slideover', 'offcanvas'])
  const PARTS = new Set(['backdrop', 'overlay', 'scrim', 'mask', 'header', 'head', 'heading', 'title', 'footer', 'foot', 'actions',
    'close', 'trigger', 'button', 'btn', 'toggle', 'open', 'opener', 'icon', 'label', 'description', 'desc', 'text', 'link'])
  const CONTROLS = new Set(['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'LABEL', 'OPTION', 'SVG', 'PATH', 'IMG'])
  const classHit = (el) => {
    for (const tok of el.classList) {
      const segs = tok.toLowerCase().replace(/side[-_]panel/g, 'sidepanel').replace(/slide[-_]over/g, 'slideover')
        .replace(/off[-_]canvas/g, 'offcanvas').split(/[-_:]+/).filter(Boolean)
      if (segs.some((s, i) => WORDS.has(s) && !PARTS.has(segs[i + 1]))) return true
    }
    return false
  }
  const closable = (el) => [...el.querySelectorAll('button, [role="button"], a')].some((b) =>
    /^((close|hide|dismiss)( (panel|details|sidebar|drawer))?|[×✕✖x])$/i.test((b.getAttribute('aria-label') || b.innerText || '').trim()))
  const kindOf = (el) => {
    const role = el.getAttribute('role')
    if (role === 'dialog' || role === 'alertdialog' || el.getAttribute('aria-modal') === 'true' || (el.tagName === 'DIALOG' && el.open)) return 'role'
    if (!CONTROLS.has(el.tagName.toUpperCase()) && el.classList.length && classHit(el)) return 'class'
    if ((el.tagName === 'ASIDE' || role === 'complementary') && closable(el)) return 'panel'
    if (opts.extra && el.matches(opts.extra)) return 'extra'
    return null
  }
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 8 || r.height < 8) return false
    return el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : getComputedStyle(el).visibility !== 'hidden'
  }
  const holdsPage = (anc, cand) => [...anc.querySelectorAll('main, [role="main"], h1, table')].some((x) => !cand.contains(x) && !x.contains(cand))
  const placement = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.matches(':modal')) return { placement: 'overlay', reason: 'top-layer' }
      try { if (n.matches(':popover-open')) return { placement: 'overlay', reason: 'top-layer' } } catch { /* older engines */ }
      const pos = getComputedStyle(n).position
      if ((pos === 'fixed' || pos === 'absolute') && (n === el || !holdsPage(n, el))) return { placement: 'overlay', reason: pos }
    }
    return { placement: 'inline', reason: 'flow' }
  }
  const found = []
  for (const el of document.body.querySelectorAll('*')) {
    const kind = kindOf(el)
    if (kind && visible(el)) found.push({ el, kind })
  }
  const dlg = found.filter((f) => f.kind !== 'panel'), pan = found.filter((f) => f.kind === 'panel')
  const outer = [...dlg.filter((f) => !dlg.some((g) => g !== f && g.el.contains(f.el))),
    ...pan.filter((f) => !pan.some((g) => g !== f && g.el.contains(f.el)) && !dlg.some((g) => g.el.contains(f.el) || f.el.contains(g.el)))]
  outer.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
  return outer.map(({ el, kind }) => {
    const r = el.getBoundingClientRect()
    const label = (el.getAttribute('aria-label') || document.getElementById(el.getAttribute('aria-labelledby') || '')?.innerText || el.innerText || '')
      .trim().replace(/\s+/g, ' ').slice(0, 60)
    return { kind, tag: el.tagName.toLowerCase(), role: el.getAttribute('role'), cls: String(el.className?.baseVal ?? el.className ?? '').slice(0, 80),
      label, rect: [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)], ...placement(el) }
  })
}
