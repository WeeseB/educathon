# ConceptLens — Project Specification (Revised Course-Centric Architecture)

**Tagline:** *Beyond grades. Understand learning.*

## 1. Product Mission & Scope

**ConceptLens** is an institutional-grade, course-centric **Academic Learning Outcome Management, Examination Alignment, Exercise-Level Gradebook, Student Performance Analysis, Project Rubric, and Visual Reporting Platform** designed to operate alongside university Learning Management Systems such as Moodle.

ConceptLens serves **two equally capable primary user roles**:
1. **Professors / Instructors** — Persistent course workspaces spanning an entire academic semester (syllabus import & approval, verbatim CLOs & grouped SO/PLOs, CLO–PLO alignment matrix, 15-week teaching timeline, student roster import, paper examination upload + AI alignment analysis, exercise-level spreadsheet & Excel gradebook, draft/publish release controls, deterministic attainment analytics, configurable project rubrics, preserved live formative diagnostic quizzes, and visual Course Assessment Reports).
2. **Students** — Authenticated university-style Student Portal (`Student ID` + password via an SSO-ready `IdentityProvider` abstraction) providing enrolled course dashboards, published assessment & exercise-level feedback, personal CLO mastery & reassessment progress over time, actionable learning-gap summaries, course schedule visibility, and direct entry into live classroom diagnostic quizzes.

## 2. Explicit Scope Boundaries & Non-Goals

- **Career Orientation Module**: **PAUSED** (preserved in codebase, disabled via `FEATURES.careerOrientation = false` in `/src/config/features.ts`; zero active links, landing mentions, or active `/careers*` routes).
- **Intentionally Excluded Features**:
  - Accreditation evaluator / auditor portals, department head dashboards, or university administration portals.
  - Payments, billing, parent portals, or student-facing AI tutoring / personalized AI practice exercise generators.
  - AI generation or modification of formal paper examinations, online delivery of formal exams, or automated paper-exam grading.
  - Fabricated official FIBAA/ABET rubrics, fabricated missing assessment weights, or fabricated cross-course accreditation attainment claims.

## 3. Core Architectural Principles

1. **Deterministic Outcome Engine (`/src/lib/outcomeEngine.ts`)**: All CLO scores, cohort attainment percentages, reassessment trends, and denominators are computed strictly deterministically from approved exercise-level marks — never by an LLM.
   - Multi-CLO exercises enforce `sum(allocatedMaxMarks) <= item.maxMarks` to prevent double counting.
   - Zero marks (`status: 'zero'`) are strictly distinguished from missing/not-graded (`not_graded`), `absent`, `exempt`, and `withdrawn`.
   - Reassessments track both **Latest Attainment** and **Cumulative Attainment**, plus percentage-point improvement delta (e.g., 40% → 80% = +40 pp).
   - Formative live quizzes are strictly separated from summative CLO attainment unless explicitly toggled in Attainment Policy.
   - Programme/Student Outcome (SO/PLO) views preserve distinct outcome groups (e.g., `COMMON_PLO1` vs `MANAGEMENT_PLO1`) and present course-level contributions honestly without fabricating cross-course institutional attainment formulas.
2. **Human-in-the-Loop AI Assistance (`/server/academicGemini.ts`)**:
   - Powered by Gemini (`gemini-4-hydrogen`) with strict prompt-injection delimiters (`UNTRUSTED_DOCUMENT_START/END`) and Zod schema validation.
   - Used exclusively for: (a) Syllabus extraction into a professor review/approval draft, (b) Formal paper examination alignment & coverage analysis, (c) Rubric extraction from uploaded rubric files, and (d) Grounded Course Assessment Report commentary using anonymized aggregate statistics only.
3. **Strict Privacy & Role Isolation**:
   - Students authenticate via Student ID (string preserving leading zeros) + salted `scrypt` hashed password (`IdentityProvider` interface ready for institutional OIDC/SAML/Moodle OAuth). Student IDs alone are never accepted.
   - Students NEVER receive draft assessment grades, private examination documents, peer grades, or professor analytics.
   - Reports support one-click **Anonymized / Aggregate-Only** mode (default ON for Excel & PDF sharing) and classroom **Name Masking** on the Student × CLO matrix.

## 4. Official Reference Course (MGT 440 — Entrepreneurship)

Seeded from the official Université La Sagesse **MGT 440 Entrepreneurship (Fall 2026)** syllabus PDF (`/public/assets/aistudio/MGT_440_SYLLABUS_fall_-2026_0d80d563.pdf`):
- Verbatim 8 CLOs (`CLO1`–`CLO8`), 6 Common Bachelor PLOs (`COMMON_PLO1`–`6`), 3 Management Concentration PLOs (`MANAGEMENT_PLO1`–`3`), exact p. 4 CLO–PLO alignment matrix, 15-week schedule, grading table, and 3 transparently flagged syllabus inconsistencies.
- Clearly labeled synthetic demonstration layer: 24 students (23 active + 1 withdrawn), Demo Test 1 & Test 2 (demonstrating CLO2 reassessment improvement from 4/10 to 8/10 for `002026001` Nadia Haddad), Illustrative Final Entrepreneurship Project Rubric (draft, with group vs individual contribution separation), and Week 8 pedagogical intervention log.

## 5. Brand Identity

ConceptLens uses a bespoke geometric vector brand identity (`/src/components/BrandLogo.tsx`, `/public/favicon.svg`, and downloadable Brand Kit in Professor Settings): deep indigo (`#1E1B4B` / `#3730A3`) primary + academic teal (`#0D9488`) accent, framing ascending connected outcome nodes inside a precision optical lens ring across all 5 variants (Main, Icon-only, Horizontal, Monochrome, Transparent).
