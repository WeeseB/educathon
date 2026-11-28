# ConceptLens — Independent Audit & Code Review Guide

This guide is prepared for independent technical & academic auditors (including **Claude Code** and **OpenAI Codex**) reviewing the revised ConceptLens platform.

---

## 1. Critical Invariants to Verify

### A. Deterministic Outcome Mathematics (`/src/lib/outcomeEngine.ts`)
- Confirm no LLM is ever involved in calculating student or cohort CLO scores, attainment percentages, or deltas.
- Verify `validateItemMappingAllocation` prevents double-counting (`sum(allocatedMaxMarks) <= item.maxMarks`).
- Verify strict distinction between:
  - `status: 'zero'` (0 earned marks, included in denominator)
  - `status: 'not_graded'` (missing/ungraded, excluded from earned/max)
  - `status: 'absent'` (controlled by `policy.absentHandling`: default excludes from mastery denominator & reports absent count explicitly)
  - `status: 'exempt'` (excluded cleanly)
  - `enrolment.status === 'withdrawn'` (excluded from active mastery denominators & reported separately)
- Re-run controlled unit tests:
  ```bash
  npx tsx --test src/lib/outcomeEngine.test.ts src/lib/misconceptionEngine.test.ts src/lib/classroomStateMachine.test.ts
  ```

### B. Strict Privacy & Role Isolation (`/server/academicRoutes.ts`, `/server/academicStore.ts`, `/firestore.rules`)
- Verify students CANNOT:
  - Authenticate with a Student ID alone (password verified with `scryptSync` + `timingSafeEqual`).
  - Access any `/api/academic/*` professor route with a student token (must return `401`).
  - See draft assessments or draft grades (`getStudentCourseWorkspace` calls `computeCourseAnalytics(..., { publishedOnly: true })` and strips all non-published assessments).
  - See peer student names, IDs, or class distributions in `/api/student/courses/:courseId`.
- Verify professors exporting reports with `anonymized=true` (default) produce zero student PII in both Excel (`.xlsx`) and on-screen/printable PDF views, and that Grounded AI Commentary (`/server/academicGemini.ts`) receives ONLY anonymized aggregate statistics.
- Verify Firestore security rules pass linting:
  ```bash
  npx eslint firestore.rules
  ```

### C. Verbatim MGT 440 Reference Integrity (`/src/data/mgt440Demo.ts`)
- Cross-check all 8 CLOs, 6 Common Bachelor PLOs (`COMMON_PLO1`–`6`), 3 Management Concentration PLOs (`MANAGEMENT_PLO1`–`3`), and the p. 4 CLO–PLO alignment matrix against `/public/assets/aistudio/MGT_440_SYLLABUS_fall_-2026_0d80d563.pdf`.
- Confirm duplicate display codes (`PLO1`–`PLO3` appearing in both Common and Management groups) never collide internally.
- Confirm the 3 source syllabus inconsistencies (Week 12 vs Week 13 Test 2 conflict, unsplit "2 Tests = 50%" weights, missing explicit rubric breakdown) are flagged rather than silently fabricated.

### D. AI Guardrails & Prompt Injection Defense (`/server/academicGemini.ts`)
- Confirm untrusted uploaded documents (syllabi, exams, rubrics) are delimited with explicit `UNTRUSTED_DOCUMENT_START` / `UNTRUSTED_DOCUMENT_END` markers and validated with Zod schemas.
- Confirm AI is NEVER permitted to generate formal paper exams, auto-grade paper exams, overwrite verbatim CLOs without professor review, or act as a student tutor.

### E. Scope Restraint & Backward Compatibility
- Confirm Career Orientation is disabled via `FEATURES.careerOrientation = false` (`/src/config/features.ts`) with files intact and zero active links.
- Confirm preserved Live Diagnostic Quiz routes (`/live-studio`, `/join`, `/classroom/:sessionId`, `/present/:sessionId`, `/api/demo/bootstrap`, `/api/sessions/*`) remain fully functional.

---

## 2. Suggested Review Commands

```bash
# 1. Static TypeScript verification & production build
npm run lint
npm run build

# 2. All unit tests
npx tsx --test src/lib/outcomeEngine.test.ts src/lib/misconceptionEngine.test.ts src/lib/classroomStateMachine.test.ts

# 3. Firestore rules static lint
npx eslint firestore.rules

# 4. Inspect security-sensitive files directly
# - server/academicStore.ts (auth, RBAC, publishedOnly filter, XLSX parsing)
# - server/academicRoutes.ts (route guards, multer limits, rate limits)
# - server/academicGemini.ts (prompt-injection boundaries, schema parsing)
# - firestore.rules (8-pillar Firestore enforcement)
```
