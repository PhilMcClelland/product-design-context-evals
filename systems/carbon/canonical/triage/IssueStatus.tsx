import { preview__IconIndicator as IconIndicator } from '@carbon/react'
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

// Carbon's status indicator (its pattern for statuses in tables; tags are for categories): icon plus the word.
function kind(state: IssueState, outcome: Outcome | null) {
  if (state === 'closed') return outcome === 'done' ? 'succeeded' : 'undefined'
  return ({ new: 'not-started', open: 'incomplete', in_progress: 'in-progress', waiting: 'pending' } as const)[state]
}

/** Where an issue stands, as a word (never colour alone). It shows the state it's given; it never works one out. Priority is a separate column. */
export function IssueStatus({ state, outcome = null, duplicateOf = null }: { state: IssueState; outcome?: Outcome | null; duplicateOf?: number | null }) {
  return <IconIndicator kind={kind(state, outcome)} label={statusWord(state, outcome, duplicateOf)} />
}
