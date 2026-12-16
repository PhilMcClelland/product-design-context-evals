# Amendments after the second public crit (2026-12-16, before the invoicing batch)

A fresh adversarial reviewer read the public mirror. Its findings, checked against the files:

- **Confirmed, blocking:** H3's registered test is 100 C2-vs-C1 pairs (score sheet §E); invoicing at 5 builds per cell gave at most 15. R1 didn't match H3 (per-job vs overall pick; 2/3 vs 59%; undefined unit); R2–R5 had undefined terms and an escape hatch ("a result on one system only"); R5 had no contrast; `draw_pairs.py` had no invoicing plan.
- **Confirmed, should-fix:** C2 now includes component roles (since skill b074161), so C2 − C1 is the skill's context as shipped, not product semantics alone; tests v1.1 were fixed seeing which arm each shakedown build came from, and A1/R4 were added after seeing two incomplete semantics builds; the judge gate was self-agreement, which the pilot showed says nothing about validity (κ 0.60 with itself, 0.08 with Phil); the findings page overstated the P13 misalignment's effect and the judge's position-bias result.
- **Wrong:** "broken links to specs/ and harness/variants/" (the files are in the public repo).

**Changes (Phil: enlarge C1 and C2; gate the judge on agreement with humans):**
1. Batch `inv-batch`: C1 and C2 at 17 per system, other arms at 5: 172 builds. Pair plan `invoicing` in `draw_pairs.py`: 51 C2 vs C1, 15 each C2 vs C2-flat, C4 vs C3, C4 vs C2 (96 pairs). Independence amended to "at most once within a contrast" (the pilot's at-most-once-overall would have needed 27 C2 builds per system).
2. R1–R5 rewritten in `docs/prereg.md` with numbers, the unit (overall pick), raters (Phil's picks confirmatory; others reported; contested if they disagree), ties dropped, early-firing rules on invoicing alone, all systems pooled, no one-system escape. H3 is decided only after issue triage supplies its other ~49 pairs; invoicing alone gives an estimate and can fire R1 early.
3. Judge: reported only where it agrees with the human raters at κ ≥ 0.4; dropped from the score sheet's headline list (amended in place with a dated note); rubric file renamed from "-draft".
4. Disclosures on the front page and in the pre-registration; P13 and position-bias wording narrowed.
