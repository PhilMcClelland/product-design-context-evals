import Lozenge from '@atlaskit/lozenge'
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

// Lozenge appearances per state; the word carries the meaning, the colour reinforces it.
const appearance = { new: 'new', open: 'default', in_progress: 'inprogress', waiting: 'moved', closed: 'default' } as const

/** Where an issue stands, as a word (never colour alone). It shows the state it's given; it never works one out. Priority is a separate column. */
export function IssueStatus({ state, outcome = null, duplicateOf = null }: { state: IssueState; outcome?: Outcome | null; duplicateOf?: number | null }) {
  return <Lozenge appearance={appearance[state]}>{statusWord(state, outcome, duplicateOf)}</Lozenge>
}
