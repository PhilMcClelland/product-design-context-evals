# 2026-12-21: tri-shakedown-v31, expectations before any result

24 issue-triage builds on base pipeline v3.1, scored on triage tests v1.1 once frozen. Protocol development, not evidence.

- The v3 shakedown was 23/24 by eye, with lint failing on 1 build. The lint gate should take lint to 24/24, and the empty-panel check should catch and resume the kind of build that missed by eye.
- Triage tests v1.1 fix the v3 shakedown's test gaps, so as scored I expect close to the by-eye count: 21-24 of 24. A shortfall most likely means new test gaps on new builds, which are checked by eye under the registered rule.
- Every brief-level rule now has a brief line behind it (the "leaves new" assertion moved to a D-rule), so the as-scored gap between C1 and C2 should be small.
