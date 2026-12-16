import { Badge } from '@/components/ui/badge'
import type { Product } from '@/api/inventory'

type State = 'low' | 'out' | 'discontinued' | null

function stockState(product: Product): State {
  const total = product.onHand.floor + product.onHand.backroom
  if (product.status === 'discontinued') return 'discontinued'
  if (total === 0) return 'out'
  if (total <= product.reorderPoint) return 'low'
  return null
}

const variant = { low: 'secondary', out: 'destructive', discontinued: 'outline' } as const

/** Total on hand, right-aligned, with a state word only when it's an exception. */
export function StockLevel({ product }: { product: Product }) {
  const total = product.onHand.floor + product.onHand.backroom
  const state = stockState(product)
  return (
    // Fixed-width slots for the number and the word keep every number in one column, whatever the cell's alignment.
    <span className="inline-grid grid-cols-[8ch_7.5rem] items-center gap-2 tabular-nums">
      <span className="justify-self-end">{total}</span>
      <span className="justify-self-start">{state && <Badge variant={variant[state]}>{state}</Badge>}</span>
    </span>
  )
}

/**
 * The column header for StockLevel: the same two slots, with the label over the numbers. Use it as the header of the
 * column that holds StockLevel cells, so "Total" lines up with the totals (the word slot stays empty).
 */
export function StockLevelHeader({ children = 'Total' }: { children?: string }) {
  return (
    <span className="inline-grid grid-cols-[8ch_7.5rem] items-center gap-2">
      <span className="justify-self-end">{children}</span>
      <span aria-hidden="true" />
    </span>
  )
}
