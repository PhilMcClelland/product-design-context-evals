# 2026-12-15: Two pre-registrations from Yesenia's writing (before any invoicing or issue-triage build)

Source: `docs/prior-art/yesenia-substack.md`. Phil: "Yep, those."

## 1. H3 split by job type: generic vs domain-specific
**Her account:** "Tokens and prompt rules worked fine… any place where a general SaaS software pattern was sufficient". Examples mattered where the experience had a "domain-specific shape". So H3's product-semantics gain should be **concentrated in domain-specific jobs** and near zero on generic ones.

**The rule, fixed now:** a job is **generic** if a general SaaS pattern (a CRUD form, a search or lookup, a plain list) fully serves it as the brief describes it. It's **domain-specific** if serving it well depends on knowledge of the domain that the pattern doesn't carry.

| Spec | Job | Type | Why |
|---|---|---|---|
| Invoicing | Writing and sending an invoice | generic | A form with line rows and a send step |
| Invoicing | Recording a payment | **domain-specific** | Split transfers, oldest due first, bank date, part-payment |
| Invoicing | Friday: who to chase | **domain-specific** | Chase clients not invoices; overdue vs not yet due |
| Invoicing | "Did you get my payment?" | generic | Lookup by name or number |
| Issue triage | (tagged when its jobs are written, before any build) | | |
| Inventory | Monday count / typo / lookup / orders | exploratory only: the pilot already ran, so tagging now is post hoc | |

**Reported:** C2 − C1 and C4 − C3 on Phil's per-job critique picks and the per-job judge picks, separately for generic and domain-specific jobs, within each system.
**Prediction (hers):** gain on domain-specific > gain on generic ≈ 0.
**D-rules:** all are domain-specific by construction. B-rules are mostly generic.

## 2. H9: semantics reduce cross-domain sameness
**Her thesis names the failure:** the same screen whatever the domain. We had only compared within a cell.

**H9:** within an arm (system × condition), builds for **different specs** are **more alike in C1 than in C2**. Without product semantics, agents fall back to the same generic shape.

**The measure, fixed now:** structural similarity between two builds' **role-and-landmark sequence**: the ordered sequence of ARIA roles and landmark/heading levels in the reading order of the first captured screen of each job. Compared as the Jaccard similarity of role 3-grams.
- It's computed for every cross-spec pair within an arm, and contrasted C1 vs C2 (and C3 vs C4).
- A **perceptual** check (SSIM on the first screen at 1280 px) is reported alongside, as secondary.

**Confounds, named in advance:**
- The **primary** comparison is **invoicing × issue triage**. Both use the same skill version (b074161), the same C1 definition (with published guidance) and the same harness.
- Inventory × invoicing is **exploratory only.** Inventory's C1 has no guidance and its C2 has the older skill, so a difference there mixes the effect with those changes.
- Same-system pairs only (Primer, Carbon, shadcn appear in both primary specs).

## 3. H3c: structure vs reasons (Phil: "sure to structure w/o reasons")
**Her account:** the fix for "I had documented the output, but not the reasoning that led to it" was **structural** (classify the surface by the kind of work, then apply rules). Prose reasons did less than she expected. C2-flat removes both structure and reasons, so H3b alone can't tell which one does the work.

**New arm, C2-struct:** the same three files, sections, tables, layer tags, canonical and component roles as C2, with **every reason removed**. That's 21 edits, listed in `specs/invoicing/hidden/reasons.json` and applied by `harness/make_struct.py`; 2,118 → 1,776 words.
- **Kept:** sentences that state what a rule *means*, e.g. "Theo emails a client once about everything they owe".
- **Removed:** sentences that say *why* it holds.
- **Checked:** CI fails if `semantics-struct/` drifts from the generator, or if a listed reason is stale. The skill's own checker passes it with 0 errors and 0 warnings in a workspace.

**Contrasts (exploratory at pilot scale, like H3b):**
- **C2 − C2-struct:** what the reasons add.
- **C2-struct − C2-flat:** what the structure adds.

**Prediction (hers):** structure carries most of it (C2-struct ≈ C2 > C2-flat).

**Size:** invoicing becomes 3 systems × 6 arms (C1, C2, C2-flat, C2-struct, C3, C4) × 5 reps = 90, plus C0 5, plus C1-api 5 = **100 builds**. Pairs per contrast are set with Phil after the critique timing.

## Attribution correction (2026-12-15, hypotheses unchanged)
The README's H3 and H3b credited Yesenia with "examples beat prose" and "document the reasoning, not the output" **in quotation marks**. Neither is in her published work (`docs/prior-art/yesenia-quote-check.md`); both were our paraphrases. They're replaced with her verified wording and sources. The hypotheses, the measures and the decision rules are unchanged; only the attribution moved.

## Three cheap measures (Phil, 2026-12-15), from the Kaelig/Brad crawl
- **Cost spread per arm** (Atlassian: DESIGN.md changed token *variance* about 2.7×, not the mean). IQR and CV per arm in every batch summary. The pilot already shows it: C2-flat's CV is 0.73–0.76 in two systems, against about 0.15 elsewhere.
- **Coverage** (Derek Niedringhaus: "absence is not zero"). Per arm: rule results not measured (handle, skip or missing, and which rules) and screens not reached, so a clean-looking arm can't hide gaps.
- **Adversarial check on BLOCKING findings** (Kaelig). After each review pass, a fresh agent tries to disprove each BLOCKING finding (is the cited rule real, and does the evidence show it?). **Measurement only:** it doesn't change what the builder is asked to fix, so C3/C4 stay the skill as written. Its cost is recorded separately and kept out of the build's cost (H7). It's on for invoicing.
- **Deferred:** a second designer (Phil: go through the whole process first; maybe ask Sam later), one 20-repeat cell for H6, and a hidden holdout job.
