# 2026-12-21: tri-shakedown-v3, expectations before any result

24 issue-triage builds on base pipeline v3, scored on triage tests v1.0 (validated 37/37, 2026-12-17). Protocol development, not evidence.

- Triage tests v1.0 were frozen before invoicing's v1.1-v1.4 lessons: the shared view search, row openers, the role kept across presses, a blank page failing a rule, covered controls. I expect the same kinds of test gaps here, so as scored I'd guess 60-75% complete, and by eye 85-95%.
- The render gate should catch runtime crashes as it did for invoicing. Atlassian is new to the gate, so a false positive there is possible; any gate failure gets checked by eye.
- The batch waits for an accepted shakedown and for triage tests v1.1 built from these builds' test gaps.
