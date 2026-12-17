# Canonical solutions: Larkspur issues

Trusted, shipped solutions. Follow them closely when the problem matches; if you diverge, say why.

## Issue status
- **Problem**: showing where an issue stands, so that "is anyone on this, and if it's finished, how did it end?" is answered at a glance, without colour alone.
- **When**: anywhere an issue's state appears: rows in the pile, the index, "assigned to me" and the Monday review, and the detail's header.
- **Not when**: inside the timeline. There, a state change is a sentence ("Mina moved it to in progress").
- **Source**: `src/canonical/IssueStatus.tsx` (`IssueStatus`)
- **How it sits**: in a row, in its own column after the title (priority leads the row), the same place on every list. It shows the state word (new, open, in progress, waiting, closed); a closed issue shows its outcome instead of the bare word ("done", "won't do", "duplicate of #n"); a waiting issue shows "waiting", and a won't-do issue "won't do", each with its reason beside it in the detail. Priority is a separate column, never merged into the status.
- **Why it works**: the state is what everyone scans for, and the outcome is what Asha reads back to a studio owner, so a closed issue never says only "closed". Keeping waiting out of priority means "how much it matters" and "not now" both stay visible. It shows the state it's given and never works one out, so every list agrees.
- **Approved**: 2026-12-17 (chat; Phil, design owner: "canonical issuestatus is good"; after the Primer and Carbon versions were made system-native: "native's the way. approved")
