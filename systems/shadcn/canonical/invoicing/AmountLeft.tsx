import { Badge } from '@/components/ui/badge'

export type AmountState = 'draft' | 'part-paid' | 'overdue' | 'paid' | null

const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' })

const variant = { overdue: 'destructive', 'part-paid': 'secondary', draft: 'outline', paid: 'outline' } as const

/** Amount left to pay, right-aligned, with a state word only when it isn't simply open. It shows the state it's given; it never works one out. */
export function AmountLeft({ cents, state = null }: { cents: number; state?: AmountState }) {
  return (
    // Fixed-width slots for the number and the word keep every number in one column, whatever the cell's alignment.
    <span className="inline-grid grid-cols-[12ch_7.5rem] items-center gap-2 tabular-nums">
      <span className="justify-self-end">{money.format(cents / 100)}</span>
      <span className="justify-self-start">{state && <Badge variant={variant[state]}>{state}</Badge>}</span>
    </span>
  )
}

/**
 * The column header for AmountLeft: the same two slots, with the label over the numbers. Use it as the header of the
 * column that holds AmountLeft cells, so the label lines up with the amounts (the word slot stays empty).
 */
export function AmountLeftHeader({ children = 'Left to pay' }: { children?: string }) {
  return (
    <span className="inline-grid grid-cols-[12ch_7.5rem] items-center gap-2">
      <span className="justify-self-end">{children}</span>
      <span aria-hidden="true" />
    </span>
  )
}
