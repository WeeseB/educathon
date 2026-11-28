# ConceptLens

**Beyond grades. Understand learning.**

ConceptLens is a course-centric academic learning outcome management, formal paper examination alignment, exercise-level gradebook, student performance analysis, configurable project rubric, and visual reporting platform designed for university professors and students working alongside institutional LMS platforms such as Moodle.

---

## Key Capabilities

### Professor Portal (`/professor`)
- **Persistent Course Workspaces** with two creation paths:
  - **Method A (AI Syllabus Import)**: Upload a PDF, DOCX, or TXT syllabus for Gemini-assisted structured extraction followed by a mandatory 8-tab professor review & approval gate.
  - **Method B (Manual Course Creation)**: Build a course directly from scratch.
- **Verbatim Outcomes & Alignment**: Preserves exact verbatim CLO & grouped SO/PLO wording (keeping duplicate display codes like Common `PLO1` and Management `PLO1` distinct via internal IDs) and an editable CLO–PLO alignment matrix.
- **15-Week Teaching Progress**: Visual semester timeline with single & bulk chapter completion tracking.
- **Student Roster Management**: Manual enrolment, active/withdrawn status controls, genuine Excel (`.xlsx`) template download, and validated XLSX/CSV import previews.
- **Formal Paper Examinations & AI Alignment Assistant**: Upload professor-authored exams (PDF/DOCX/TXT) to extract exercises, inspect CLO coverage alerts, and approve Exercise × CLO mark allocations (enforcing `sum(allocated) <= item.maxMarks`).
- **Exercise-Level Gradebook & Excel Workflow**: Spreadsheet editor with explicit `0`, `ABS`, `EX`, and blank (`not_graded`) handling, downloadable `.xlsx` grading templates, validated bulk import with overwrite confirmation, revision history, and explicit **Draft vs Published** student release controls.
- **Configurable Project Rubrics**: Group vs individual contribution separation, numeric & performance-level scoring, plus AI rubric extraction from uploaded files.
- **Learning Outcomes & Student × CLO Matrix**: Deterministic Latest vs Cumulative attainment, configurable Attainment Policy, projector-safe student name masking, and honest SO/PLO course contribution views.
- **Visual Course Assessment Reports**: Recharts visualizations (CLO attainment bar chart, assessment score distribution, reassessment progression line chart), professor intervention logging, grounded AI commentary (anonymized aggregate inputs only), Anonymized/Internal toggle, Print/PDF export, and multi-sheet Excel (`.xlsx`) export.
- **Live Diagnostic Quizzes (`/live-studio`, `/join`, `/present/:sessionId`)**: Preserved real-time classroom formative quiz engine, strictly separated from official summative CLO attainment.
- **ConceptLens Brand Kit**: Accessible in Professor Settings with all 5 vector SVG logo variants (Main, Icon-only, Horizontal, Monochrome, Transparent) ready for 1-click `.svg` download.

### Student Portal (`/student`)
- **Authenticated University-Style Login**: Student ID (string preserving leading zeros) + password via an SSO-ready `IdentityProvider` abstraction (never ID-only, never collecting institutional Moodle credentials).
- **6-Tab Course Workspace**: `Overview`, `My Results` (published assessments only), `My Learning Outcomes` (latest vs cumulative + reassessment improvement), `My Learning Gaps`, `Course Schedule`, and `Join Live Quiz`.
- **Strict Privacy Isolation**: Draft grades, private exams, peer records, and professor analytics are never exposed to students.

---

## Demonstration Credentials (MGT 440 — Entrepreneurship, Fall 2026)

### Professor Access (`/professor`)
- **1-Click Launch**: Click **"Launch MGT 440 Demonstration Course"** on `/professor`.
- **Credential Login**: `prof.entrepreneurship@uls.demo` / `demo-professor-2026`
- **Google Sign-In**: Supported via Firebase Authentication.

### Student Accounts (`/student`)
All synthetic demo student accounts use password: `demo-student-2026`

| Student ID | Name | Demonstration Archetype |
|---|---|---|
| `002026001` | Nadia Haddad | Improving — CLO2 improved from 4/10 (40%) on Test 1 to 8/10 (80%) on Test 2 (+40 pp) |
| `002026002` | Karim Mansour | Persistent learning gaps on CLO2 and CLO5 across assessments |
| `002026003` | Rami Khoury | Insufficient evidence — absent Test 1, partial Test 2 (demonstrates absent vs zero handling) |
| `002026004` | Maya Nassar | Consistently strong attainment across all assessed outcomes |

---

## Local Development & Verification

```bash
# Install dependencies
npm install

# Run full-stack dev server (Express + Vite middleware on port 3000)
npm run dev

# Type-check & build production bundle
npm run lint
npm run build

# Run deterministic unit tests (outcome engine, misconception engine, state machine)
npx tsx --test src/lib/outcomeEngine.test.ts src/lib/misconceptionEngine.test.ts src/lib/classroomStateMachine.test.ts

# Lint Firestore security rules
npx eslint firestore.rules
```

## Documentation Index
- `PROJECT.md` — Authoritative revised architectural specification.
- `IMPLEMENTATION_STATUS.md` — Honest feature-by-feature completion matrix, tests run, and known limitations.
- `REVIEW.md` — Independent audit checklist for Claude Code / OpenAI Codex reviewers.
- `security_spec.md` — Firestore security invariants and RBAC guarantees.
