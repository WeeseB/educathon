# ConceptLens — Production Architecture Specification

**Tagline:** *Beyond grades. Understand learning — for Universities and Schools.*

## 1. Stakeholder Architecture

ConceptLens serves **four institutional roles** across **two tenant profiles** (`institutionType: 'university' | 'school'`):

1. **Educators (`professor`, plus `co_teacher` & `ta_grader` collaborators)** — Course & class workspaces (`/professor`) adapting terminology and timelines automatically between **15-week university semesters** (`Course`, `Syllabus`, `CLO × PLO`) and **36-week K-12 school years** (`Class & Grade Level`, `Curriculum Plan`, `Learning Objective × Competency Standard`), integrated with real-time formative diagnostic quizzes (`/live-studio`, `/present/:sessionId`).
2. **Students (`student`)** — Tenant-scoped Student Portal (`/student`, `/s/:shortCode`) supporting Student ID + password and Google Workspace SSO, published assessment/rubric breakdowns, Latest vs. Cumulative outcome progression, constructive study guidance, and 1-click live quiz entry (`/join`, `/classroom/:sessionId`).
3. **Parents & Guardians (`parent`)** — Read-only Guardian Portal (`/parent`) linked to specific student records for reviewing published results, educator comments, learning goals, and scheduled assessments.
4. **Institutional IT & Academic Leadership (`platform_admin`, `institution_admin`, `academic_dean`)** — Multi-tenant Administration & Oversight Console (`/admin`) with bulk CSV staff/student provisioning, cross-course syllabus/alignment/attainment analytics for Deans and Principals, co-teaching management, audit log export, and GDPR Art. 17 / Art. 20 student lifecycle tools.

## 2. Core Engineering Principles

1. **Deterministic Outcome Engine (`src/lib/outcomeEngine.ts`)**:
   - Exact floating-point internal math; display rounding only at presentation boundaries.
   - Multi-CLO exercises require explicit `allocated_estimate` approval (`sum(allocated) <= maxMarks`) and never fabricate direct attainment from undifferentiated scores.
   - Out-of-range marks are rejected (never clamped), duplicate records resolve permutation-invariantly, historical grades pin to `AssessmentVersionSnapshot`, rubric totals feed student & cohort summaries while keeping shared group scores separate from individual mastery thresholds, and `reassessmentPolicy` + opt-in formative quiz policies execute deterministically.
2. **Defense-in-Depth Student Data Security (`server/cryptoVault.ts`, `server/sqliteDb.ts`, `server/securityMiddleware.ts`)**:
   - Normalized **SQLite WAL** persistence with ACID transactions and **AES-256-GCM** field encryption at rest for student/guardian PII and private comments.
   - `HttpOnly; SameSite=Lax` session cookies + Double-Submit CSRF + NAT-safe per-account brute-force lockouts + ZIP-bomb and spreadsheet formula-injection guards.
3. **Human-in-the-Loop Gemini AI (`server/academicGemini.ts`, `server/gemini.ts`)**:
   - Defaults to `gemini-2.5-flash` with escaped untrusted-document delimiters and Zod schema validation; every AI workflow (syllabus import, exam alignment, rubric import, exercise-bank selection, report commentary) has a complete manual counterpart when AI is disabled.
