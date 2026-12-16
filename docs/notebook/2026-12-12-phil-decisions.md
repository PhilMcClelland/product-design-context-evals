# 2026-12-12: Phil's answers on specs, judge, budget and ratings

- **Specs: invoicing, booking calendar, inventory with bulk edit.**
  - Invoicing: comparison, and a commit step (sending an invoice).
  - Booking: time order, and drafting.
  - Inventory: bulk edit, which is Yesenia's batch surface.
  - Still to settle when drafting: which one has no canonical example.
- **Judge: Claude plus a model from another family.** Phil has a baseline Gemini license "we can use lightly". So Gemini judges a **subset**: the ~100 pairs Phil rates, plus a stratified sample per cell. It doesn't judge every run. We report Claude–Gemini agreement, and how well each agrees with Phil.
- **Budget: Phil's Claude subscription, not metered API.** Cost is still recorded for every run (the CLI's `total_cost_usd` and token counts), but **as data**, an equivalent API price for the write-up's cost axis, not as spend. Consequences:
  - The real limits are the subscription's **rate windows** and **wall time**, plus the VM's memory (at most 2 parallel builds locally).
  - So batches are paced, logged with start and end times, and rate-limit pauses are recorded in `batch.md`, because they affect wall-time numbers.
  - Large batches in CI would need a subscription OAuth token (`claude setup-token`) as an Actions secret. Phil decides before any CI batch.
  - "Dollars" in all results are labelled **equivalent API cost**.
- **Ratings: Phil rates ~100 blind screenshot pairs.**
