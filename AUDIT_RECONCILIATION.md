# ConceptLens — Reconciliation of the Claude and Codex audits

**Date:** 2026-11-28.

**Inputs:**
- Claude audit: [AUDIT_REPORT.md](AUDIT_REPORT.md), [BUG_REGISTER.md](BUG_REGISTER.md) (CL-xx), [TEST_RESULTS.md](TEST_RESULTS.md).
- Codex audit: [CODEX_VERIFICATION_REPORT.md](CODEX_VERIFICATION_REPORT.md), [CODEX_BUG_REGISTER.md](CODEX_BUG_REGISTER.md) (CX-xxx), [CODEX_TEST_RESULTS.md](CODEX_TEST_RESULTS.md), and the test files in `verification/`.

I read all three Codex documents and the relevant Codex test code in full. Every new Codex claim was checked against the source. Where practical I also re-ran it independently (marked **RE-VERIFIED**).

---

## 1. Headline

- **The two audits largely agree on academic correctness.** Both found the core arithmetic correct: 40% then 80%, cumulative 60%, +40 points; cohort denominators; PLO handling. Both found that group evidence, multi-CLO splitting, versioning and import integrity make the *presented* figures unsafe.
- **Codex found five real defects that I missed or under-rated.** The most demo-relevant is that CSV import corrupts student IDs with leading zeros (CL-53).
- **Codex didn't test authorisation, identity, persistence, the live quiz over HTTP, AI contract shapes or deployment exposure.** Its reports contain **none** of the five P0 security and persistence issues (CL-01 to CL-05). These remain the overriding blockers.
- **One Codex conclusion is wrong.** It says professor views and the Excel export were verified to exclude drafts. Its test only exercises the published (student) view (`verification/store.test.mjs:123-139`). The code includes drafts in professor analytics and in the export (`outcomeEngine.ts:164`, `academicStore.ts:1350`). My live test confirms CLO4 and CLO8 show "100% target met" from a draft rubric (CL-07 stands).
- **One Codex P0 is out of scope.** CX-011 treats the absence of an automatic formal-exam assembly solver as a P0. The ConceptLens specification explicitly says **not** to implement AI-generated formal examinations. Professors author paper exams. **Reject CX-011 and do not build a solver.** The Codex brief appears to have included a requirement that the current specification has dropped.

---

## 2. Finding-by-finding mapping

| Codex | Codex severity | Matching Claude issue | Verdict | Final severity |
|---|---|---|---|---|
| CX-001 One exercise score split across CLOs, labelled direct | P0 | Not in my register (a reviewer pass flagged it; I left it out) → **new CL-55** | **Agree.** Confirmed in code (`outcomeEngine.ts:266-268`) | **P1** |
| CX-002 Editing an assessment rewrites the meaning of released grades | P0 | CL-41 (P2) | **Agree.** I under-rated it | **CL-41 upgraded to P1** |
| CX-003 Stale import preview overwrites a newer grade | P0 | Partly in CL-11 ("commit trusts client rows") → **new CL-54** | **Agree. RE-VERIFIED in code:** `commitGradeImport` (`academicStore.ts:1233-1236`) trusts client-sent `status` and never re-checks the stored grade | **P1** |
| CX-004 A rejected batch leaves earlier rows changed | P0 | CL-10 (P1) | **Agree.** I reproduced it live too | P1 (unchanged) |
| CX-005 CSV converts `001` to `1` | P1 | **New CL-53** | **Agree, and worse than reported. RE-VERIFIED:** SheetJS with `raw:false` turns `002026001` into the number `2026001`. Every MGT 440 student ID has leading zeros, so CSV grade import matches **no** demo student. Roster CSV import uses the same call (`academicStore.ts:643`) and would enrol wrong IDs. | **P1, demo-relevant** |
| CX-006 Duplicate exercise columns: preview total 11, parsed 8 | P0 | CL-30 (P2) | **Agree.** Preview and committed data disagree | **CL-30 upgraded to P1** |
| CX-007 Engine clamps out-of-range stored marks to 0% or 100% | P1 | **New CL-57** | Partly agree. The normal write path rejects these values (I confirmed live that 11/10 gets a 400), so this only affects corrupted or legacy data | **P3** |
| CX-008 Duplicate grade rows are order-dependent | P1 | **New CL-57** (merged) | Partly agree. Only reachable by feeding the engine directly, because the store keys grades `assessment::student` | **P3** |
| CX-009 Rubric-only assessment has a null total; criterion weights ignored | P1 | Not registered (a reviewer pass flagged it) → **new CL-56** | **Agree** | **P2** |
| CX-010 Group mark makes each member "meet threshold" | P0 | CL-08 (P1) | **Agree on substance.** The rating differs: the arithmetic follows a methodology nobody approved, and the fix is a policy decision. In the live demo the visible symptom is CL-07 | P1 (unchanged) |
| CX-011 No formal exam builder or solver | P0 | — | **Reject. Out of scope by specification** | Not a defect |
| CX-012 Report chart plots missing evidence as 0% | P1 | CL-32 (P2) | Agree | P2 (unchanged) |
| CX-013 Reassessment policy selector has no effect | P1 | CL-29 (P2) | Agree | P2 (unchanged) |
| CX-014 Cached formula and wrong printed maximum accepted; first sheet only | P1 | **New CL-58** | Accepted on Codex's reproduction. Not independently re-run | **P2** |
| CX-015 Production build fails on `react-is` | P0 | CL-39 (P2) | **Agree on the fact, disagree on the severity.** `bun.lock` pins `react-is@19.3.1`, and the failure comes from installing with npm instead of Bun. I built successfully once the locked version was present. It's a packaging problem, not a product defect | P2 (unchanged) |
| CX-016 Disk write failure is swallowed; the caller reports success | P1 | Part of CL-05 | **Agree. RE-VERIFIED in code** (`academicStore.ts:165-171`). Added to CL-05 | P0 (in CL-05) |
| CX-017 Excel matrix shows latest only; commentary numbers not validated | P2 | CL-20 / CL-33 (commentary) → **new CL-59** (export) | Agree | **P3** |
| CX-018 Partial weights silently drop evidence; formative toggle has no effect | P2 | CL-29 | Agree | P2 (unchanged) |

---

## 3. Claude findings absent from the Codex audit

Codex ran no HTTP, authorisation, multi-user or deployment tests, and says so in its coverage boundaries. None of the following appears in its reports. All stand:

- **P0:** CL-01 shared, published student password · CL-02 anonymous professor tokens can edit published grades · CL-03 cross-course assessment overwrite · CL-04 the dev server serves the grade database · CL-05 non-durable JSON persistence.
- **P1:** CL-06 signing secret regenerated on restart · CL-07 draft evidence counted as official (Codex wrongly concluded the opposite) · CL-14 to CL-17 cross-tenant and identity flaws · CL-18 to CL-21 AI contract defects (bad model ID, distractor and commentary shape mismatches, auto-approval) · CL-22 and CL-23 provenance and gap analysis · CL-24 DEMO26 can't be started · CL-25 course quiz is an unrelated math preset.
- **P2/P3:** CL-27 presentation leak · CL-38 Career still live · CL-40 prompts publicly served · and the others in BUG_REGISTER.md.

## 4. Points of agreement worth stating once

Both audits independently confirm:
- **Arithmetic and evidence handling:**
  - Exam totals (37/50 → 74%).
  - The 40% → 80%, cumulative 60%, +40 pp example.
  - Points-weighted unequal maximum marks (Codex: 23/40 = 57.5%).
  - Cohort arithmetic and denominators.
  - Missing ≠ zero; absent, exempt and withdrawn excluded.
  - No programme-level percentage is produced.
  - Quiz data never reaches grades.
- **Syllabus fidelity:**
  - The CLO–PLO matrix matches the PDF.
  - The three syllabus conflicts in the specification are real, and the 50% test weight is never split.
  - The seed attaches CLOs to the week-14 project row, where the PDF has none.
- **Process:** no source files were modified by either audit, and the AI paths are untested by both.

---

## 5. Codex artefacts now in the project folder

Codex didn't change any source, config or `public/` file. I compared them byte-for-byte against my snapshot taken before Codex ran. It did leave these in `C:\Users\USER\Desktop\ConceptLens`, and none of them were created by me:

| Item | Time | Note |
|---|---|---|
| `node_modules/` | 12:39 | Dependencies in the project root. Not harmful, but this is no longer a pristine export. |
| `verification/` (4 test files) | 12:36–12:40 | Useful. Worth keeping as the seed of a real test suite (FIX_PLAN post-hackathon #10). |
| `.conceptlens_academic_state.json` | 12:43 | **Deleted at the user's request after reconciliation.** Seed data (1 course, 48 grades, 5 audit entries). **This is exactly the file CL-04 exposes.** If anyone runs `npm run dev` from this folder, it is downloadable by anyone who can reach the server. Delete it, or keep it out of any upload or deploy, until CL-04 is fixed. |
| `CODEX_*.md` (3) | 12:40–12:41 | The Codex reports. |

---

## 6. Net effect on the plan

The register goes from 52 to **59 issues: 5 P0, 25 P1, 19 P2, 10 P3**.

The top of FIX_PLAN is unchanged: the security and persistence P0s still come first. Three Codex-sourced items join the essential hackathon fixes:
1. **CL-53:** read imports with `raw:true` and treat identifiers as text. A one-line change, and necessary if you demo a CSV import with MGT 440 IDs.
2. **CL-54:** re-check the stored grade at commit time (or bind a server-side preview token). Combine with the existing step 9 (atomic batches).
3. **CL-30 (upgraded):** reject duplicate or ambiguous exercise columns.

CL-41 (versioning) and CL-55 (multi-CLO split) are methodology changes. The safe hackathon mitigation is to label combined-score CLO evidence "estimated" and keep it out of threshold status, then implement measured sub-items afterwards.

**Do not act on CX-011.** It contradicts the specification.
