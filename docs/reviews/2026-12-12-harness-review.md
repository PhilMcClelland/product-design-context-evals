# Adversarial review: harness and hidden tests (2026-12-12)

**Reviewer:** a fresh agent on a different model from the author's, read-only, no agents launched. **Verdict: FAIL.** Its three blocking findings would each have let a sceptic dismiss the pilot.

## BLOCKING, and what was done
1. **The workspace path named the condition.** Claude Code puts the cwd in the system prompt, and the cwd was `…/inventory__shadcn__C4__haiku__r01/repo`. That's lab vocabulary that differs by arm, and the leak gate only scanned file contents. *Fixed:* every agent runs in a container (`harness/agent-image/`) whose cwd is `/work`. Host paths are opaque as well (`<workdir>/w/<random>`), and the probe now asks for the cwd and fails on lab words or a non-`/work` answer.
2. **Permissions reached outside the workspace.** Unscoped Read, Glob, `cat` and `ls` could read sibling runs, the hidden tests, this repo, and Phil's files. *Fixed:* the container mounts only the workspace and an empty HOME, so nothing else exists to read. A post-run **transcript audit** flags any tool call that touched a path outside `/work` (in the manifest).
3. **Only 2 of the 6 pre-registered screenshots were captured.** The confirm step and the reorder view, where the expected separation was pre-registered, were never photographed, so the C3/C4 reviewer never saw them. *Fixed:* `STATES` in `tests.mjs` reaches all six with the tests' own helpers. The validator now also requires every valid variant to reach all six.

## SHOULD FIX, all done
4. The verdict regex missed `**BLOCKING: 3**` and `## BLOCKING: 3`, which would have silently ended loops. *Loosened and tested on 5 forms.*
5. Native `window.confirm` was auto-dismissed, so a correct build failed B4 (and this correlates with system). *B4 attempt (e) added; dialogs are recorded; a native confirm on a small change counts as a nag in S5.*
6. Row discovery missed sr-only labels and cards. *Nearest `tr`/`row`/`li`/`article`/`listitem` first.*
7. Exact-leaf name matching broke on `<mark>` and "name · SKU" cells. *Substring matching on `innerText`; checked that no product name is a substring of another.*
8. A fixed 400 ms wait would fail debounced searches. *Polled for up to 3 s.*
9. B5's scope swallowed `<main>`. *`<main>` is never a scope; a heading-range fallback is tried before failing.*
10. The "measures, never patches" rule wasn't enforced. *Diff re-hashed after testing; a mismatch marks the run excluded.*
11. Cost on `--resume` is unverified. *Open: check on the first C3 smoke run.*
12. No axe. *Axe now runs on every judged state.*

## MINOR
- Done: docs aligned (PNG, `pass-<k>/`, `tests.json`), design-memory SHA and agent image in the manifest, "handle counts as not passing" stated, token checked first, `node_modules` cache files read-only.
- Noted in the READMEs: shadcn's skill runs `npx shadcn info` at load; CLI-added shadcn components aren't linted; the C3 reviewer prompt cites rules C3 has no docs for.
- **Three more variants were added** for patterns the first 8 didn't exercise: cards with sr-only labels and native confirm, a combobox search with debounce and `<mark>`, and single-page sections. Their expectations were registered before they ran.
- Open: an infra-vs-agent failure class in the manifest (score-sheet rule 8), and per-turn seconds for reviewer turns.
