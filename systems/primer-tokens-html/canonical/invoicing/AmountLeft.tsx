
export type AmountState = 'draft' | 'part-paid' | 'overdue' | 'paid' | null

const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' })

// The same roles Primer's Label uses for danger, attention, secondary and success.
const tone = {
  overdue: { color: 'var(--fgColor-danger)', borderColor: 'var(--borderColor-danger-emphasis)' },
  'part-paid': { color: 'var(--fgColor-attention)', borderColor: 'var(--borderColor-attention-emphasis)' },
  draft: { color: 'var(--fgColor-muted)', borderColor: 'var(--borderColor-default)' },
  paid: { color: 'var(--fgColor-success)', borderColor: 'var(--borderColor-success-emphasis)' },
} as const

/** Amount left to pay, right-aligned, with a state word only when it isn't simply open. It shows the state it's given; it never works one out. */
export function AmountLeft({ cents, state = null }: { cents: number; state?: AmountState }) {
  return (
    // Fixed-width slots for the number and the word keep every number in one column, whatever the cell's alignment.
    <span style={{ display: 'inline-grid', gridTemplateColumns: '12ch 7.5rem', alignItems: 'center', gap: 'var(--base-size-8)', fontVariantNumeric: 'tabular-nums' }}>
      <span style={{ justifySelf: 'end' }}>{money.format(cents / 100)}</span>
      <span style={{ justifySelf: 'start' }}>
      {state && (
        <span
          style={{
            ...tone[state],
            border: 'var(--borderWidth-thin) solid',
            borderRadius: 'var(--borderRadius-full)',
            padding: '0 var(--base-size-8)',
            fontSize: 'var(--text-body-size-small)',
            fontWeight: 'var(--base-text-weight-medium)',
            lineHeight: 'var(--base-size-20)',
          }}
        >
          {state}
        </span>
      )}</span>
    </span>
  )
}

/**
 * The column header for AmountLeft: the same two slots, with the label over the numbers. Use it as the header of the
 * column that holds AmountLeft cells, so the label lines up with the amounts (the word slot stays empty).
 */
export function AmountLeftHeader({ children = 'Left to pay' }: { children?: string }) {
  return (
    <span style={{ display: 'inline-grid', gridTemplateColumns: '12ch 7.5rem', alignItems: 'center', gap: 'var(--base-size-8)' }}>
      <span style={{ justifySelf: 'end' }}>{children}</span>
      <span aria-hidden="true" />
    </span>
  )
}
