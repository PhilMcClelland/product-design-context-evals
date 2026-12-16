import { Tag } from '@carbon/react'

export type AmountState = 'draft' | 'part-paid' | 'overdue' | 'paid' | null

const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' })

// Carbon's status tag types for each state; the word carries the meaning, the colour reinforces it.
const tagType = { overdue: 'red', 'part-paid': 'warm-gray', draft: 'gray', paid: 'green' } as const

/** Amount left to pay, right-aligned, with a state word only when it isn't simply open. It shows the state it's given; it never works one out. */
export function AmountLeft({ cents, state = null }: { cents: number; state?: AmountState }) {
  return (
    // Fixed-width slots for the number and the word keep every number in one column, whatever the cell's alignment.
    <span style={{ display: 'inline-grid', gridTemplateColumns: '12ch 7.5rem', alignItems: 'center', gap: 'var(--cds-spacing-03, 0.5rem)', fontVariantNumeric: 'tabular-nums' }}>
      <span style={{ justifySelf: 'end' }}>{money.format(cents / 100)}</span>
      <span style={{ justifySelf: 'start' }}>{state && <Tag type={tagType[state]} size="sm">{state}</Tag>}</span>
    </span>
  )
}

/**
 * The column header for AmountLeft: the same two slots, with the label over the numbers. Use it as the header of the
 * column that holds AmountLeft cells, so the label lines up with the amounts (the word slot stays empty).
 */
export function AmountLeftHeader({ children = 'Left to pay' }: { children?: string }) {
  return (
    <span style={{ display: 'inline-grid', gridTemplateColumns: '12ch 7.5rem', alignItems: 'center', gap: 'var(--cds-spacing-03, 0.5rem)' }}>
      <span style={{ justifySelf: 'end' }}>{children}</span>
      <span aria-hidden="true" />
    </span>
  )
}
