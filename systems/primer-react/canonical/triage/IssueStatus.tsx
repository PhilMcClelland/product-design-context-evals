import { Label, StateLabel } from '@primer/react'
import type { IssueState, Outcome } from '../api/issues'

/** The words, in one place, so every list says the same thing. A closed issue shows its outcome instead of "closed". */
function statusWord(state: IssueState, outcome: Outcome | null = null, duplicateOf: number | null = null): string {
  if (state === 'closed') {
    if (outcome === 'duplicate') return duplicateOf ? `duplicate of #${duplicateOf}` : 'duplicate'
    if (outcome === 'wont_do') return "won't do"
    if (outcome === 'done') return 'done'
    return 'closed'
  }
  return state === 'in_progress' ? 'in progress' : state
}

// Primer's issue states where GitHub has them (StateLabel: open; closed as completed; closed as not planned, which is
// also how GitHub closes duplicates); a Label for the states GitHub doesn't model (new, in progress, waiting).
const label = { new: 'accent', in_progress: 'attention', waiting: 'secondary' } as const

/** Where an issue stands, as a word (never colour alone). It shows the state it's given; it never works one out. Priority is a separate column. */
export function IssueStatus({ state, outcome = null, duplicateOf = null }: { state: IssueState; outcome?: Outcome | null; duplicateOf?: number | null }) {
  const word = statusWord(state, outcome, duplicateOf)
  if (state === 'open') return <StateLabel status="issueOpened" size="small">{word}</StateLabel>
  if (state === 'closed') return <StateLabel status={outcome === 'done' ? 'issueClosed' : 'issueClosedNotPlanned'} size="small">{word}</StateLabel>
  return <Label variant={label[state]}>{word}</Label>
}
