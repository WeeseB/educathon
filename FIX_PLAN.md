# ConceptLens — Fix Plan

Nothing in this plan has been implemented. Every fix below waits for explicit approval.
Issue IDs refer to BUG_REGISTER.md. Estimates are rough engineering time for one developer who knows the codebase.

Guiding rule: make the smallest reliable correction first, and don't refactor the architecture during the hackathon.

---

## 1. Critical fixes (do before anything is publicly reachable) — about 3–4 h total

| Order | Fix | Issues | Est. | Depends on |
|---|---|---|---|---|
| 1 | **Close the dev-mode data leak.** Move the state file out of the project root (e.g. `STATE_FILE_PATH` env var, default `./data/` outside Vite's root, or `os.tmpdir()`). Add `server.fs.deny` entries for it and for `server/**`. Bind dev to `127.0.0.1`. Deploy only with `NODE_ENV=production` and a built `dist`. | CL-04 | 30 min | — |
| 2 | **Stop publishing the student password.** Remove `demoStudentDefaultPasswordHint` from `/api/auth/providers`. Keep the shared password only for `isSyntheticDemo` students and never apply it to real enrolments. A real enrolment should get a random one-time code shown to the professor once. | CL-01 | 30–60 min | — |
| 3 | **Bind every write to its course.** In `createOrUpdateAssessment`, `saveRubric` and `saveRubricEvaluation`, reject when the existing record's `courseId` (or the linked assessment's) differs from the route's course. Generate IDs on the server and strip `releaseStatus`, `publishedAt` and `version` from the upsert. | CL-03, CL-14, CL-31 | 45 min | — |
| 4 | **Protect the shared demo course.** Make the MGT 440 demo course read-only for anonymous `demo-teacher-*` and one-click tokens, **or** give each one-click visitor a deep copy of the demo course with its own owner uid. Add `POST /api/demo/reset` (operator only). Delete the unconditional read at `academicStore.ts:323`. | CL-02 | 1–1.5 h | 3 |
| 5 | **Make persistence crash-safe.** Write to a temp file, then `renameSync`. On a parse error, keep the bad file as `.corrupt-<ts>` and refuse to reseed. Set `SESSION_SECRET` (fail fast if missing when `NODE_ENV=production`). Deploy Cloud Run with `max-instances=1` and session affinity. | CL-05, CL-06 | 45 min | — |

After step 5, rerun the live probes from TEST_RESULTS §5 and §7. Each should now return 401/403/404, and data and tokens should survive a restart.

## 2. Essential hackathon fixes (demo reliability and academic honesty) — about 4–5 h

| Order | Fix | Issues | Est. | Depends on |
|---|---|---|---|---|
| 6 | **Keep drafts out of official figures.** Professor status and the xlsx export use published evidence only. Add a visible "provisional (includes draft)" toggle/badge. | CL-07 | 45 min | — |
| 7 | **Make the live-quiz demo runnable.** Seed DEMO26 with `DEMO_PROFESSOR_UID` as owner. Add an MGT 440 preset (e.g. business-model or regulation questions with diagnostic distractors) and launch that from the course instead of the math preset. | CL-24, CL-25 (partial) | 1 h | 4 |
| 8 | **Fix the AI contract mismatches** so AI works when a key is present: the distractor client reads `options`; the commentary client interface matches the server schema; set a documented Gemini model ID; save AI rubrics as `draft` with an Approve button. | CL-18, CL-19, CL-20, CL-21 | 1 h | Gemini key to verify |
| 9 | **Grade-entry integrity.** Validate a batch in full before applying it. Use a zod schema for grade status, allocations (> 0, finite) and payloads. | CL-10, CL-11 | 45 min | — |
| 10 | **Minimal manual exercise editor** (label, max marks, chapter, CLO allocation input). Block replacing items when grades exist. Remove the checkmark → 100% / default-10 behaviour. | CL-12, CL-13 | 1.5 h | 9 |
| 11 | **Build and deploy hygiene.** Document Bun (or commit a `package-lock.json`). Add `react-is` as a direct dependency, bump or remove `esbuild ^0.25`, and add a `test` script. Move `public/assets/aistudio/*` out of `public/`. Add a Dockerfile with `NODE_ENV=production`. | CL-39, CL-40 | 45 min | 1, 5 |
| 12 | **Scope cleanup.** Return 404 from career routes when the flag is off, and remove the join-page career link. | CL-38 | 15 min | — |
| 13 | **Import integrity (from the Codex reconciliation).** Read CSV/XLSX with `raw:true` so IDs keep leading zeros. Re-check stored grades at commit (no stale-preview overwrite). Reject duplicate or ambiguous exercise columns. | CL-53, CL-54, CL-30 | 45 min | 9 |
| 14 | **Label combined-score CLO evidence.** When an item maps to more than one CLO and has no sub-items, mark the evidence `estimated` and keep it out of threshold and cohort status. | CL-55 | 30 min | 6 |

**Demo script advice:** demonstrate with a Gemini key in a private test project, and pre-create the MGT 440 copy before judging. During the 6-hour window, don't demo the AI rubric import or report commentary until step 8 has been verified live.

**Not in this plan:** Codex CX-011 (automatic formal-exam assembly solver). The specification forbids generated formal examinations. See AUDIT_RECONCILIATION.md.

## 3. Improvements if time remains

| Fix | Issues | Est. |
|---|---|---|
| Count group rubric evidence once per group and make contribution editable; replace midpoint marks with a bounded numeric input plus server validation | CL-08, CL-09 | 2 h |
| Gate the `/presentation` aggregates to released questions | CL-27 | 15 min |
| Grade import: exact header match, `raw:true`, reject duplicate columns/rows | CL-30 | 30 min |
| Report charts show null instead of 0% for no evidence; one decimal near the threshold | CL-32, CL-49 | 30 min |
| Show "partial (x of y items)" totals; apply the absent policy consistently | CL-28 | 1 h |
| Hide policy options that have no effect (assessment-weighted without weights, reassessment policy, formative toggle) or implement them | CL-29 | 30 min |
| Authenticate before multer, add a magic-byte check, allow-list course PATCH fields | CL-36, CL-37 | 45 min |
| Correct IMPLEMENTATION_STATUS.md, REVIEW.md, PROJECT.md and security_spec.md | CL-45 | 30 min |
| One rubric total with an explicit points/weights method; workbook formula and maximum validation; cumulative columns in the export | CL-56, CL-58, CL-59 | 1.5 h |
| Label demo assumptions on Test 1 (week 7), Test 2 (Ch 9 omitted) and the project week; copy chapter topics verbatim from the PDF | CL-35 | 45 min |

## 4. Post-hackathon improvements (product-grade)

1. **Real persistence:** move academic data to Firestore via the Admin SDK (or Postgres), with explicit authorisation checks in every server function, because the Admin SDK bypasses rules. Retire the JSON file and the Firestore mirror split (CL-05, CL-42).
2. **Identity:** a professor allow-list or custom claims (CL-16). Per-student credentials, then institutional OIDC/SAML or authorised Moodle LTI 1.3. Persistent student login (CL-01, CL-44).
3. **Course-linked live quizzes:** `courseId` on sessions, verified-student participation, persisted responses, multi-instance pub/sub (CL-25).
4. **Provenance and approval model:** a source-explicit vs AI-inferred flag on every mapping, per-item professor approval enforced server-side, and a syllabus versioning workflow (CL-22).
5. **Deterministic coverage-gap engine** using approved mappings, the chapter schedule and prior attainment. AI only phrases the text (CL-23).
6. **Historical integrity:** publish-time snapshots, assessment versioning, and recalculation diffs when mappings change (CL-41, CL-13).
7. **Methodology:** a course-grade calculator kept separate from outcome attainment (CL-43). A configurable group-evidence policy, and an assessment-weighted UI.
8. **AI robustness:** zod-validated outputs, transient-only retries, delimiter escaping, and SheetJS parsing for spreadsheets (CL-33, CL-34, CL-26).
9. **Security hardening:** helmet/CSP, generic error messages, a rate-limit store with pruning, a SheetJS upgrade, and `npm audit` in CI (CL-46, CL-36).
10. **Tests:** route-level authorisation tests (the probes in TEST_RESULTS §5 are a good starting suite), import/export tests, and Firestore emulator rule tests once Firestore holds academic data. Adopt the Codex `verification/academic.test.mjs` and `verification/store.test.mjs` cases. They encode the expected behaviour for CL-41, CL-53, CL-54, CL-55 and CL-56 and should pass once those are fixed. Don't adopt `verification/exam-oracle.test.mjs`, which is out of scope.
11. **Versioning and multi-CLO measurement:** immutable assessment versions bound to grades, and measured sub-items for multi-CLO exercises (CL-41, CL-55).
12. **Code health:** delete `TeacherSessionsView.tsx`, merge the legacy teacher dashboard into the professor portal, lazy-load the career pages, and code-split the 2.27 MB bundle (CL-48).

## Dependency graph (critical path)

```
1 (leak) ─┐
2 (pwd)  ─┼─► redeploy ─► rerun probes ─► 6, 7, 8, 9 ─► 10 ─► 11 ─► dress rehearsal on phones
3 (IDOR) ─► 4 (demo isolation)
5 (persist + secret) ─► 11 (Dockerfile / Cloud Run flags)
```
