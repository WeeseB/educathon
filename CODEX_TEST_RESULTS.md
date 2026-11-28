# ConceptLens verification test results

## Commands and observed outputs

Executed from the project root on Windows PowerShell with Node v24.19.0. The sandbox supplied no Git metadata. Dependencies appeared in the shared workspace during verification. Store tests generate XLSX and CSV in memory and start the store from a private temporary working directory, which is removed after the process completes.

| Command | Status | Observed output |
| --- | --- | --- |
| `git status --short --branch` | Blocked | Exit 1, `fatal: not a git repository (or any of the parent directories): .git`. |
| `npm.cmd run lint` | Passed on retry | First run could not find `tsc`. Latest run executed `tsc --noEmit` and exited 0 in 2.74 s. |
| `npm.cmd run build` | Blocked on initial run | Exit 1, `'vite' is not recognized as an internal or external command`. |
| `npm.cmd run build -- --outDir verification/.build` | Failed | Vite 8.4.0 transformed 2,325 modules, then exited 1. `Rolldown failed to resolve import "react-is"` from Recharts `es6/util/ReactUtils.js`. Build reported 1.81 s. |
| `npm.cmd ls react-is --depth=0` | Missing dependency confirmed | `(empty)`. |
| `npm.cmd run lint:rules` | Passed | `eslint firestore.rules` completed without diagnostics. This is static lint. |
| `npm.cmd install --prefix .codex-verification-deps --no-save --no-package-lock --ignore-scripts --fetch-retries=0 --fetch-timeout=10000 xlsx@0.18.5` | Blocked | `EACCES` fetching the npm registry. Offline retry with `--offline` replacing fetch options returned `ENOTCACHED`. Existing shared `xlsx` subsequently enabled integration tests. |
| `node_modules/.bin/tsx.cmd --test 'src/lib/*.test.ts'` | Blocked | `uv_os_get_passwd returned ENOMEM`. The same launcher error occurred for `node_modules/.bin/tsx.cmd --test verification/academic.test.mjs`. |
| `node --import ./verification/register.mjs --test 'src/lib/*.test.ts'` | Passed on final run | 15 tests passed, 0 failed or skipped, 344.44 ms. An earlier adapter revision hit a JSON import attribute error on the Career suite, corrected in the verification-only loader. |
| `node --import ./verification/register.mjs --test 'verification/*.test.mjs'` | Failed with reproducible defects | Final run 20 tests, 10 passes, 10 failures, 0 skipped, 3,197.29 ms. |
| `pdftotext -layout (Get-ChildItem public/assets/aistudio/*.pdf).FullName -` | Passed | Produced searchable text of the provided MGT 440 PDF with grouped PLOs, CLO matrix, schedule, grading and key dates. |

## Independent assertions

| Test and fixture | Expected | Actual | Status |
| --- | --- | --- | --- |
| Total and participation, `academic.test.mjs` | 8+12+17=37/50=74%; 8.5+0+20=28.5/50=57%; 8/10 partial; absent, exempt, missing and withdrawn have null percent | Matched, within floating-point tolerance | Pass |
| Precision and monotonicity, `academic.test.mjs` | 23/30=76.6666667%; missing evidence is null; 41 quarter-point inputs never lower scores and stay ≤100% | Matched | Pass |
| Reassessment and weights, `academic.test.mjs` | 40%, 80%, cumulative 60%, +40 points and latest-only threshold met; 23/40=57.5%; equal explicit weights 65%; 1:3 explicit weights 57.5% | Matched | Pass |
| Combined multi-CLO item, `academic.test.mjs` | 13/20 split 12+8 without submarks yields null, null | 65%, 65% | Fail · CX-001 |
| Measured components, `academic.test.mjs` | 9/12 and 4/8 sum to 13/20 with CLO scores 75%, 50% | Matched with separate scored subitems | Pass |
| Grade version, `academic.test.mjs` | 8/10 remains 80% after a later maximum changes to 20 | Reinterpreted as 40% | Fail · CX-002 |
| Invalid stored marks, `academic.test.mjs` | −1 and 11 out of 10 yield no valid percentage | 0% and 100% | Fail · CX-007 |
| Conflicting grade rows, `academic.test.mjs` | Reversing 4/10 and 8/10 records cannot change the official result | 80% versus 40% | Fail · CX-008 |
| Cohort denominator, `academic.test.mjs` | Given ten scores, 6 meet, 4 below, 60% versus 75% target; all-pass 100%, none-pass 0%, empty null; removing one below gives 6/9 | Matched, including missing, absent, exempt and withdrawn handling | Pass |
| Rubric total, `academic.test.mjs` | 8/10, 15/20, 12/15 yield 80%, 75%, 80% by CLO and 35/45=77.7777778% overall | CLO percentages match. Earned marks and overall percentage both null | Fail · CX-009 |
| Group rubric, `academic.test.mjs` | 8/10 group-only mark for two students gives no independently confirmed passes | Group flag set and both students met threshold | Fail · CX-010 |
| Exam oracle, `exam-oracle.test.mjs` | Exactly EX-012/037/024/051/063, 100 marks, 80 min, CLO2/4/5/7 30/20/20/30, no repeats or prohibited candidates | Unique subset on both runs with five distractors and 1,024 subsets each, 13.27 ms for test | Pass, reference only |
| Infeasible oracle, `exam-oracle.test.mjs` | Zero subsets for non-exact marks, absent outcome, impossible minima, time cap, mandatory chapter conflict, oversized mandatory, all reused and missing dependency | Zero in all eight cases, 4.09 ms | Pass, reference only |
| Valid XLSX and invalid rows, `store.test.mjs` | Preserve `001`, recompute 37 versus supplied 99, distinguish zero, missing and decimal, exclude duplicate/unknown/missing ID and bad text/negative/over-max marks | Matched and two valid rows committed, 178.40 ms | Pass |
| CSV leading zero, `store.test.mjs` | `001` matches known string ID | `1`, unknown student | Fail · CX-005 |
| Duplicate columns, `store.test.mjs` | Reject Q1 columns carrying 3 and 8 | Valid, preview total 11, parsed Q1 8 | Fail · CX-006 |
| XLSX structure observations, `store.test.mjs` | Report unknown column, handle first sheet and header-only file; observe cached formula and altered maximum | Unknown listed, one first-sheet row, zero header-only rows. Cached formula accepted as 8 with inconsistent maximum | Pass for characterization · CX-014 records validation defect |
| Current versus stale import preview, `store.test.mjs` | Existing Q1=2 protects against stale proposed 8 without permission | Fresh preview blocks; stale preview succeeds | Fail · CX-003 |
| Rejected batch, `store.test.mjs` | Atomic rejection of [8/10, 11/10] | Rejected but later preview sees first student has a grade | Fail · CX-004 |
| Report reconciliation, `store.test.mjs` | Draft hidden, released scores agree at 74%, CLO score 80%, Excel 1 valid/1 meeting and 100% cohort, missing CLO N/A | Matched in store and generated Excel, 54.30 ms | Pass |

## Coverage boundaries

- Existing tests cover five Career cases, two classroom state/window cases, five misconception cases and three outcome cases. The diagnostic suite checks arithmetic precedence, preliminary versus repeated and mixed evidence, same-question deduplication and an intervention comparison.
- No formal solver exists, so application feasibility, timeout status, larger-bank runtime, optimum certification, locks and approval snapshot tests are **not implemented**. The oracle provides reference data for later product tests.
- Live Gemini syllabus extraction, formal paper analysis, rubric extraction and commentary were **not tested**. The audit used the attached PDF and avoided remote services. No Firebase/emulator, browser/PDF rendering, concurrent HTTP tests or restart recovery tests were executed.
- Explicit weighted rubric calculation and formal application of selected reassessment policies are **not implemented** in the reviewed paths. No official SO/PLO aggregation methodology was supplied.

## Reproduction

```powershell
node --import ./verification/register.mjs --test 'src/lib/*.test.ts'
node --import ./verification/register.mjs --test 'verification/*.test.mjs'
npm.cmd run lint
npm.cmd run lint:rules
npm.cmd run build -- --outDir verification/.build
```

Use Node 24 and the project's installed dependencies. Only the integration test requires the existing `xlsx` dependency. The loader owns extension and JSON-attribute adaptation for tests. Tests are in [verification/academic.test.mjs](verification/academic.test.mjs), [verification/store.test.mjs](verification/store.test.mjs) and [verification/exam-oracle.test.mjs](verification/exam-oracle.test.mjs).
