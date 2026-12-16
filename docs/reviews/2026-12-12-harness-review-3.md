# Gate review 3: harness and tests, protocol v0.10 (2026-12-12)

**Reviewer:** a fresh agent on a different model, read-only. It ran a Playwright micro-test of the discovery helpers against 7 synthetic page shapes, and synthetic checks of `failure_class`, the audit regex and the verdict parser. **Verdict: PASS.** It verified the review-2 fixes as landed and working, apart from one: `failure_class` landed wrong.

## SHOULD FIX: all fixed before freezing
1. `sku` in the search-name pattern tagged count inputs labelled "Floor count … (SKU …)" as search, leaving zero count inputs. *An input named like a count is never search.*
2. A search box inside a table header row or a list toolbar wasn't found. *Rejected only when inside a row that names a product.*
3. B6 passed vacuously when count inputs were undiscoverable. *B6 is a handle when B3 was a handle.*
4. `failure_class` marked a completed run with a transient "overloaded" retry line as "infra", which would make it re-runnable. *A completed run is never a failure.* Also: the audit accepted `/workspace-other` as `/work`; now `/work/` only.
5. The loop's "same findings repeated" check keyed on lines containing "BLOCKING", so `**Severity:** BLOCKING` made different findings look identical. *It now keys on the whole review minus its verdict line.*
6. An unlabelled search box inside an `<article>` wrapping the table counted as a count input. *An input whose nearest row or card names several products isn't a count input.*

The reviewer's shapes are now a permanent micro-test, `harness/test_helpers.mjs` (5 cases, all pass).

## MINOR: docs aligned with code
- Row discovery is by DOM structure; Tab presses are capped at 6 (an off-by-one fixed); candidates are tried in on-screen order; "editable" is defined; screenshots are full-page from a 1280×800 viewport; attempt (e) comes first when a native dialog appeared.
- The manifest stores a workspace id, not the host path (publishing rule).
- The validator uses the lockfile-keyed cache.
- Noted, not changed: a reviewer could still `Read /proc/self/environ` inside its container. The token scan redacts and excludes on any hit in artefacts, but the C3/C4 reviewer reads `change.diff` before that scan runs. The builder can't put the token in its diff without reading environ first, and the audit flags that read.
