import { Label } from '@primer/react'
import type { Product } from '../api/inventory'

type State = 'low' | 'out' | 'discontinued' | null

function stockState(product: Product): State {
  const total = product.onHand.floor + product.onHand.backroom
  if (product.status === 'discontinued') return 'discontinued'
  if (total === 0) return 'out'
  if (total <= product.reorderPoint) return 'low'
  return null
}

const variant = { low: 'attention', out: 'danger', discontinued: 'secondary' } as const

/** Total on hand, right-aligned, with a state word only when it's an exception. */
export function StockLevel({ product }: { product: Product }) {
  const total = product.onHand.floor + product.onHand.backroom
  const state = stockState(product)
  return (
    // Fixed-width slots for the number and the word keep every number in one column, whatever the cell's alignment.
    <span style={{ display: 'inline-grid', gridTemplateColumns: '8ch 7.5rem', alignItems: 'center', gap: 'var(--base-size-8)', fontVariantNumeric: 'tabular-nums' }}>
      <span style={{ justifySelf: 'end' }}>{total}</span>
      <span style={{ justifySelf: 'start' }}>
      {state && <Label variant={variant[state]}>{state}</Label>}</span>
    </span>
  )
}

/**
 * The column header for StockLevel: the same two slots, with the label over the numbers. Use it as the header of the
 * column that holds StockLevel cells, so "Total" lines up with the totals (the word slot stays empty).
 */
export function StockLevelHeader({ children = 'Total' }: { children?: string }) {
  return (
    <span style={{ display: 'inline-grid', gridTemplateColumns: '8ch 7.5rem', alignItems: 'center', gap: 'var(--base-size-8)' }}>
      <span style={{ justifySelf: 'end' }}>{children}</span>
      <span aria-hidden="true" />
    </span>
  )
}
