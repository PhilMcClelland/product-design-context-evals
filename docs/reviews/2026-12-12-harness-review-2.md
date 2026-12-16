# Follow-up gate review: harness and tests (2026-12-12)

**Reviewer:** a fresh agent on a different model, read-only. It ran container one-shots, synthetic regex tests and a Playwright micro-test of two test helpers. **Verdict: FAIL**, on one finding. It verified all 12 earlier fixes as landed except one documentation claim (that PNGs were committed: they weren't).

## BLOCKING
1. **A plain `type="text"` search box counted as a count input, and a search box named by `<label for>` wasn't found.** That is Primer React's natural `FormControl` + `TextInput` pattern, and shadcn's `Input` too, so the bias correlates with system and lands on B2, B3, B4 and B6. All 11 variants used `type="search"` with a placeholder, so validation never exercised it. *Fixed:* the search field is found by accessible name as the browser computes it, tagged, and excluded from count discovery. The ancestor fallback now requires a container naming exactly one product. **Two system-native variants** (Primer React, shadcn) were requested; the validator now builds each variant on its own system's scaffold.

## SHOULD FIX, all done
2. `*.png` was gitignored, so run and validation screenshots weren't kept. *Exceptions added for `runs/` and `docs/reviews/`.*
3. `cat /proc/self/environ` could print the token into a committed transcript. *`cat`/`ls` tools removed (Read and Glob cover them); every artefact is scanned for the token, redacted, and the run excluded on a hit.*
4. The reviewer's screenshots come from hidden-test steps, which is a coupling only verification arms get. *Reviewer sees neutral file names and only typecheck, lint, build and ai_tells output. The remaining coupling is pre-registered in `conditions/README.md`, with handle outcomes reported per arm.*
5. Unanchored `401|403` could mark an agent failure "infra". *Infra now only when no result was produced, or for auth and rate-limit errors with context.*
6. The audit flagged registry URLs and the agent's own HOME, and missed `..` and `$HOME`. *Fixed and tested on synthetic lines.*

## MINOR, done
Test-file header, `acceptance.md` wording on row discovery, a case-insensitive verdict with trailing text ("BLOCKING: 0 (none)"), and "Larder" removed from the probe's leak words (it's the product's own name). Open: B3's location switch accepts button, tab or radio only (a `select` gives a handle); per-turn seconds for reviewer turns.
