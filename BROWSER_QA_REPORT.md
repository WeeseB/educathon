# ConceptLens — Independent Browser Quality Assurance Report

**QA Engineer Role:** Independent Browser-Based QA Engineer  
**Application Under Test:** ConceptLens (`http://localhost:3000`, local isolated development environment using synthetic MGT 440 academic records)  
**Test Date:** 2026-11-28  
**Codebase State Tested:** Initial baseline + post-Claude fix pass (`server.ts`, `server/academicStore.ts`, `server/academicRoutes.ts`, `server/classroomStore.ts`, `server/gemini.ts`, `src/types/academic.ts`, `src/components/teacher/AssessmentCreatorPanel.tsx`)  
**Source Code Modified by QA:** None (strict read-only QA; runtime `node_modules` only installed locally to run the dev server)

---

## 1. Executive Summary & Live Hackathon Demonstration Readiness

ConceptLens's core course-centric workflow—Professor & Student authentication, verbatim MGT 440 syllabus & CLO–PLO matrix management, exercise-level gradebook entry, deterministic CLO2 reassessment math (`4/10` → `8/10`, `60%` cumulative, `80%` latest, `+40 pp`), student draft/peer privacy isolation, Excel template/report export, and real-time SSE live classroom diagnostic quizzes—is **genuinely implemented and functional** in the running browser application.

However, **multiple high-impact defects directly threaten a live hackathon demonstration** and must be triaged before going on stage:

| Priority | Defect ID | Hackathon Demo Impact | Summary |
|---|---|---|---|
| **P0 — Showstopper** | `QA-01` | **App renders blank white screen on fresh `npm` setup** | `npm install` fails (`ERESOLVE`: `esbuild@^0.25.0` vs `vite@8.4.0`). Installing with `--legacy-peer-deps` omits `recharts`'s required peer `react-is`, causing Vite to return `404` on `/node_modules/.vite/deps/recharts.js` and leaving `<div id="root"></div>` completely empty across all routes. |
| **P0 — Showstopper** | `QA-02` | **Live demo audience / judge sees false `100% Target Met` for unassessed CLOs** | Draft `Final Entrepreneurship Project` (`W14 • Draft`) rubric scores for 4 Team Cedar students leak into Professor Cohort CLO Attainment and Reports, causing **CLO4** and **CLO8** to falsely display `100% (4/4 ≥ 70%) · Cumulative target met` while 19 of 23 students have zero evidence and the assessment is unpublished. |
| **P0 — Requirement Gap** | `QA-03` | **Requested Workflows 6 & 7 (Formal Question Bank & Constrained Exam Builder) do not exist** | Neither `/professor` nor `/live-studio` contains a professor-authored formal exam question bank (with CLO tags, duration, marks, usage history) or a constraint-verifying Examination Builder (≤ 90 min, 100 marks, easy, CLO2/4/5/7, no previously used exercises). *(Note: `PROJECT.md` §2 and `AUDIT_RECONCILIATION.md` explicitly exclude formal exam generation from scope—confirm alignment with stakeholders/judges before demo.)* |
| **P1 — High** | `QA-04` | **1-Click Demo Professor login now logs into read-only `Demo Visitor` that silently fails writes** | Post-Claude changes made 1-Click Demo login sign in as `Demo Visitor (read-only)`. Clicking **New Paper Assessment** → Create fires `POST /api/academic/courses/.../assessments` → `HTTP 400 ("Course not found or access denied.")` with **no visible UI error banner**, appearing broken during a live demo unless the presenter uses the credential login (`prof.entrepreneurship@uls.demo`). |
| **P1 — High** | `QA-05` | **CSV/Excel grade import silently accepts mismatched headers as "Valid"** | Importing a CSV whose exercise column names (`Ex1..Ex4`) differ slightly from template labels parses 0 marks (`Calc Total: —`), silently suppresses out-of-range mark errors (`99/10`), suppresses total mismatch warnings (`44` vs `45`), suppresses overwrite warnings, and marks all rows `Validation: Valid` with `Commit Validated Grades` enabled. |
| **P1 — High** | `QA-06` | **All AI workflows return HTTP 500 without `GEMINI_API_KEY` + Demo Quiz uses STEM Math instead of MGT 440** | Without `GEMINI_API_KEY` configured, Syllabus Extraction, Paper Exam Alignment, AI Report Commentary, AI Insights, and AI Interventions all return HTTP `500` (with clear error banners). Separately, `/live-studio` only provides STEM presets (Math, Physics, Chemistry)—no MGT 440 live quiz preset exists for a cohesive entrepreneurship demo. |
| **P1 — High** | `QA-07` | **Server restart invalidates all Professor & Student sessions** | Restarting the Node/Express server regenerates the HMAC signing secret in memory, forcing immediate `401 Unauthorized` on both `/professor` and `/student` (leaving a stale professor shell on reload until manual sign-out/re-login). |
| **P2 — Medium** | `QA-08` | **No manual Exercise Add/Edit UI on Paper Assessments** | Professors cannot manually add or edit exercise rows/max marks in `AI Alignment & Matrix` when `GEMINI_API_KEY` is absent or when an exam isn't uploaded via PDF/DOCX; only `Upload Paper Exam` and toggling existing cells exist. |
| **P2 — Medium** | `QA-09` | **Recharts threshold labels clipped (`"Th"`, `"Tar"`) & missing chart legend** | On Student Overview (`1280×800` and `390×844`) and Professor Reports (`1280×800`), Recharts dashed target line labels clip at the right margin (`"Th"` / `"Tar"`), and the Student Overview bar chart lacks a color legend distinguishing Latest (indigo) vs Cumulative (teal). |
| **P2 — Medium** | `QA-10` | **Mobile `/professor` stacks ~458px sidebar above content + Publishing resets selected assessment** | At `390×844`, `/professor` does not collapse its left sidebar into a mobile drawer (forcing vertical scrolling past ~458px of nav before reaching course content). Also, clicking Publish on a draft assessment resets the selected assessment view back to Test 1. |
| **P3 — Low** | `QA-11` | **Unhandled promise rejection on failed professor login + minor SSE `ERR_ABORTED` on tab switch** | Invalid professor login cleanly renders the 401 banner but logs `Uncaught (in promise) Error: Invalid demonstration professor credentials.` at `src/context/AppContext.tsx:153`. Also, `GET /api/sessions/:id/stream` logs `net::ERR_ABORTED` during classroom navigation/tab switches. |

### Post-Claude Changes Verified Live in Browser
Between our first and second QA runs, Claude applied backend/frontend updates. Live browser re-testing confirmed:
- **Verified Improved/Fixed:**
  - **CSV Leading-Zero Preservation (CL-53):** Uploading `synthetic_grades.csv` preserved `002026001`–`002026004` cleanly without stripping leading zeros.
  - **Horizontal `Learning Outcomes` Course Tab:** Now switches properly inside MGT 440 (failed to switch in the initial run).
  - **1-Click Demo Isolation (CL-02):** 1-Click Demo login now isolates into `Demo Visitor (read-only)` instead of letting anonymous visitors mutate Dr. Samira Khoury's seeded course—*however*, this introduced `QA-04` (silent HTTP 400 failure with no UI error when attempting writes).
- **Verified Still Present After Claude's Pass:**
  - Draft Final Project rubric scores still leak into CLO4/CLO8 official cohort percentages (`QA-02`).
  - `react-is` missing from `package.json` & `esbuild`/`vite` peer conflict (`QA-01`).
  - Server restart still invalidates active tokens (`QA-07`).
  - Unmatched CSV exercise headers silently pass validation (`QA-05`).

---

## 2. Controlled Verification Checks

### 2.1 Examination Builder Constraint Verification (Workflows 6 & 7)

| Requirement | Expected | Actual Behaviour in Browser | Status |
|---|---|---|---|
| Duration: maximum 90 minutes | Constraint input & validator enforcing `<= 90 min` | No duration field or constraint validator exists in `/professor` or `/live-studio`. | **FAIL (Absent)** |
| Total marks: exactly 100 | Constraint enforcing `sum(marks) === 100` | No marks/points field on questions in `/live-studio` Question Bank; no exam total-marks assembly builder in `/professor`. | **FAIL (Absent)** |
| Difficulty: `easy` | Exam-level difficulty filter/constraint (`easy`) | `/live-studio` uses per-question `Introductory`/`Intermediate`/`Challenging`; no exam-level difficulty assembly rule. | **FAIL (Absent)** |
| Required outcomes: `CLO2, CLO4, CLO5, CLO7` | Constraint guaranteeing coverage of all 4 CLOs | `/live-studio` uses free-text `Learning Objective` (no CLO IDs); `/professor` has CLO mapping only on uploaded paper exams, no question bank or builder. | **FAIL (Absent)** |
| Previously used exercises: prohibited | Usage history tracking & exclusion guard | No usage history tracking or previously-used prohibition exists anywhere. | **FAIL (Absent)** |
| Every selected exercise from approved professor-authored bank | Bank provenance + approval enforcement | `/live-studio` has a `Teacher Authored` filter and session-level `Approved` toggle, but no formal examination builder or bank-only assembly validator. | **FAIL (Absent)** |

> **Scope Note:** `PROJECT.md` (§2) and `AUDIT_RECONCILIATION.md` (CX-011) explicitly classify automated formal examination generation/assembly as **out of scope**. However, because Workflows 6 & 7 were explicitly specified in this QA mandate, they are recorded as **FAIL (Not Implemented)** so stakeholders can either clarify demo scope with judges or implement a strictly professor-bank-only deterministic selector.

---

### 2.2 Academic Calculations Controlled Example (Workflows 12 & 13)

Controlled subject: **`002026001` Nadia Haddad** — **MGT 440 (`CLO2`: Business startup regulations)**

| Metric | Expected Value | Observed on Student Portal (`/student`) | Observed on Professor Portal (`/professor`) | Status |
|---|---|---|---|---|
| Leading-zero Student ID | `002026001` | `Student ID: 002026001` | `002026001` (Students tab & Student × CLO Matrix) | **PASS** |
| Test 1 CLO2 Result | `4/10` (`40%`) | `4 / 10 (40%)` (My Results & expanded CLO2 evidence) | `4` / `10` (Test 1 Gradebook) | **PASS** |
| Test 2 CLO2 Result | `8/10` (`80%`) | `8 / 10 (80%)` (My Results & expanded CLO2 evidence) | `8` / `10` (Test 2 Gradebook) | **PASS** |
| Cumulative Achievement | `60%` | `Cumulative 60%` (Overview narrative + My Learning Outcomes) | `Cumulative: 60% Gap` (Student × CLO Matrix) | **PASS** |
| Latest Achievement | `80%` | `Latest 80%` (Overview narrative + My Learning Outcomes) | `Latest: 80% Met` (Student × CLO Matrix) | **PASS** |
| Improvement Delta | `+40 percentage points` | `+40 pp` badge & `"Improved from 40% to 80% (+40 percentage points)"` | `Change (pp): +40 pp` (Student × CLO Matrix) | **PASS** |

---

## 3. Genuine Functionality vs. Mocked / Hardcoded / Synthetic Functionality

| Feature Area | Classification | Evidence Observed in Browser |
|---|---|---|
| **Professor & Student Auth** | **Genuine (Demo Identity Provider)** | Real `POST /api/auth/professor/demo` & `POST /api/auth/student/login` returning HMAC Bearer tokens and rejecting bad passwords with HTTP `401`. Uses clearly labeled synthetic demo credentials rather than live Moodle SSO. |
| **MGT 440 Course & Syllabus** | **Genuine Verbatim Syllabus + Labeled Synthetic Demo Layer** | 8 CLOs, 6 Common + 3 Management PLOs, p. 4 alignment matrix, 15-week schedule, and 3 source inconsistencies come verbatim from the Université La Sagesse PDF. The 24 students, Test 1/2 marks, and Final Project rubric are clearly badged `"Official MGT 440 Syllabus + Synthetic Demo Marks"`. |
| **CLO–PLO Matrix & Inconsistency Edits** | **Genuine Persistence** | Toggling matrix cells and inconsistency confirmations sends `PATCH /api/academic/courses/:id` (`200 OK`) and persists across `Refresh` and browser reloads. |
| **Deterministic CLO Calculations** | **Genuine Server/Engine Math** | Editing Karim Mansour's Test 1 grades (`0, ABS, EX, 8`) immediately recalculated his row (`8/25 · 32%`) and live cohort CLO2 Test 1 attainment (`32%` → `33.3%`, denominator `22` → `21`). Zero LLM involvement. |
| **Excel Template & Report Export (`.xlsx`)** | **Genuine Binary Export** | Downloaded real `.xlsx` files (`ConceptLens_MGT_440_mgt440-test1_Template.xlsx`, 23.8 kB; `ConceptLens_MGT_440_Report_Anonymized.xlsx`, HTTP `200`). |
| **Live Quiz Real-Time SSE & Misconception Analytics** | **Genuine Real-Time + Optional Synthetic Toggle** | Joining `5ZGTEU` in a second tab and submitting Option B (`24`) updated Teacher Live Classroom via SSE without refresh (`1/1 responses received`) and updated Student view in real time on `Release Class Results`. Analytics defaulted to genuine `Live Data` (`1 participant, 0% accuracy, 1 misconception detected`) with an explicit toggle for `Synthetic Demo (16)`. |
| **AI Extraction, Exam Alignment, Commentary, Insights** | **Real API Wiring — Blocked Without `GEMINI_API_KEY`** | Not mocked or faked! All AI endpoints honestly fail with HTTP `500` and `"GEMINI_API_KEY is not configured on the server..."` rather than returning hardcoded fake AI output. |
| **Live Quiz Presets** | **Hardcoded STEM Presets Only** | `/live-studio` only provides 3 hardcoded STEM demo classrooms (Math Order of Operations, Physics Newton's First Law, Chemistry Conservation of Mass); no MGT 440 preset exists. |

---

## 4. Workflow-by-Workflow QA Results (Priority Order 1–20)

### Pre-Flight Environment & Landing Page Check (`http://localhost:3000/`)
- **Status:** **FAIL (Startup Blocker `QA-01`)** → **PASS (after runtime `react-is` install)**
- **Expected Behaviour:** Fresh `npm install && npm run dev` serves the ConceptLens landing page with zero active Career Orientation links and `/careers` redirecting to `/`.
- **Actual Behaviour:**
  1. `npm install` failed with `ERESOLVE` (`esbuild@^0.25.0` vs `vite@8.4.0` peerOptional `esbuild@^0.27.0 || ^0.28.0`).
  2. Installing with `--legacy-peer-deps` omitted `react-is`, causing Vite dev server to return `404` on `/node_modules/.vite/deps/recharts.js` (`Failed to resolve import "react-is"`). Every route rendered a blank white screen (`body.innerText.length === 0`).
  3. After installing `react-is@19.3.1` into `node_modules` only (without editing `package.json`), `/` loaded cleanly with ConceptLens branding, 0 Career Orientation links, and `/careers` redirected to `/`.
- **Reproduction Steps:** Delete `node_modules`, run `npm install` (observes `ERESOLVE`), run `npm install --legacy-peer-deps && npm run dev`, visit `http://localhost:3000/`.
- **Screenshot Evidence:**
  - Blank screen failure: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_4_shot_1.png`
  - Post-workaround landing page: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_14_shot_1.png`
- **Defect Severity:** **P0 — Critical** (`QA-01`)
- **Recommended Correction:** Add `"react-is": "^19.0.0"` to `dependencies` in `package.json`, align/remove conflicting `esbuild` version pinning with `vite@^8.3.0`, and commit a matching lockfile (or document Bun requirement clearly in README).

---

### Workflow 1 — Professor Login
- **Status:** **PARTIAL PASS** (Credential & 1-click auth work; 1-click read-only UX & unhandled console rejection defects)
- **Expected Behaviour:** Invalid credentials rejected with HTTP `401` and clean inline error; valid credentials (`prof.entrepreneurship@uls.demo` / `demo-professor-2026`) and 1-Click Demo login cleanly enter the professor workspace; sign out works.
- **Actual Behaviour:**
  - Invalid password (`wrong-password`) returned `HTTP 401` with red banner `"Invalid demonstration professor credentials."`, **but** also logged an uncaught console error: `Uncaught (in promise) Error: Invalid demonstration professor credentials.` at `src/context/AppContext.tsx:153`.
  - Valid credential login (`prof.entrepreneurship@uls.demo` / `demo-professor-2026`) returned `HTTP 200` and signed in as **Dr. Samira Khoury (Demo Professor)** with full write access.
  - Post-Claude updates changed **1-Click Demo** to sign in as **`Demo Visitor (read-only)`**. Attempting to create an assessment as Demo Visitor returns `HTTP 400 ("Course not found or access denied.")` with **no visible UI error banner** (`QA-04`).
- **Reproduction Steps:**
  1. Navigate to `http://localhost:3000/professor`.
  2. Expand credential form, enter `wrong-password`, submit → observe `401` banner + console unhandled rejection.
  3. Sign in with `prof.entrepreneurship@uls.demo` / `demo-professor-2026` → full access.
  4. Sign out, click `Launch MGT 440 Demonstration Course (1-Click)` → logged in as `Demo Visitor (read-only)` → try creating an assessment → silent HTTP `400` failure.
- **Screenshot Evidence:**
  - Login screen: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_16_shot_1.png`
  - 401 error banner: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_20_shot_1.png`
- **Defect Severity:** **P1 — High** (`QA-04`), **P3 — Low** (`QA-11`)
- **Recommended Correction:** Catch rejected auth promise in `ProfessorPortalPage.tsx` (or handle cleanly inside `AppContext.tsx`). For `Demo Visitor (read-only)`, either disable write buttons with a clear `"Read-Only Demo Visitor — Sign in with Professor credentials to edit"` banner or display the `400/403` error in the UI.

---

### Workflow 2 — Student Login
- **Status:** **PASS**
- **Expected Behaviour:** Empty/wrong password rejected; valid Student ID (`002026001`) + password (`demo-student-2026`) authenticates, preserves leading zeros, hides draft assessments and peer data, and prevents accessing `/professor`.
- **Actual Behaviour:**
  - Empty password blocked client-side (0 network calls).
  - Wrong password (`wrong-pass`) rejected with `POST /api/auth/student/login` → `HTTP 401` and clear UI banner `"Invalid Student ID or password. Student IDs alone cannot authenticate accounts."`.
  - Valid login (`002026001` / `demo-student-2026`) returned `HTTP 200`, displayed `Nadia Haddad` with `Student ID: 002026001` (leading zeros preserved), showed ONLY 2 published assessments (Final Project draft hidden), and exposed zero peer student records.
  - Navigating to `/professor` while logged in as student showed only the Professor login gate (strict role isolation verified).
- **Reproduction Steps:** Open `http://localhost:3000/student` → test empty password → test `wrong-pass` → sign in with `002026001` / `demo-student-2026` → inspect tabs → navigate to `/professor` and back to `/student`.
- **Screenshot Evidence:**
  - Student login: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_7_shot_1.png`
  - Wrong password 401: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_9_shot_2.png`
  - Role isolation (`/professor` gate): `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_26_shot_2.png`
- **Defect Severity:** None (for auth & isolation; see `QA-07` for restart persistence).
- **Recommended Correction:** None required for login flow.

---

### Workflow 3 — MGT 440 Demonstration Course
- **Status:** **PASS**
- **Expected Behaviour:** MGT 440 Fall 2026 displays verbatim 8 CLOs, 6 Common + 3 Management PLOs without duplicate ID collision, 15-week teaching timeline, 23 active + 1 withdrawn students (24 total, leading zeros preserved), 3 flagged syllabus inconsistencies, and clear synthetic demo disclaimer.
- **Actual Behaviour:**
  - All 8 CLOs (`CLO1`–`CLO8`) verified verbatim against the Université La Sagesse syllabus.
  - 9 PLOs cleanly separated into `Common Bachelor Programme PLOs` (`COMMON_PLO1..6`) and `Management Concentration PLOs` (`MANAGEMENT_PLO1..3`) with zero `PLO1–PLO3` collisions.
  - 3 source syllabus inconsistencies clearly flagged with citations and interactive `Mark Confirmed` buttons.
  - Teaching Progress shows 15-week timeline (`W1`–`W15`, current Week 10, `4/7 marked complete`).
  - Students tab lists `All (24)`, `Active (23)`, `Withdrawn (1)` (`002026024 Marc Kfoury — Excluded (Withdrawn)`), with `002026001 Nadia Haddad` preserving leading zeros.
  - Synthetic demo banner prominently shown.
  - *(Note: Initial run saw horizontal `Learning Outcomes` tab unresponsive; post-Claude re-test confirmed it now switches properly. Minor note: Demo Visitor view displayed `6 Syllabus Inconsistencies Flagged` vs 3 on Dr. Samira Khoury's view—verify inconsistency deduplication/seeding for visitor mode.)*
- **Reproduction Steps:** Log into `/professor` as Dr. Samira Khoury → open MGT 440 → inspect `Overview`, `Syllabus`, `Teaching Progress`, and `Students` tabs.
- **Screenshot Evidence:**
  - Overview: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_26_shot_1.png`
  - Syllabus: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_28_shot_1.png`
  - Teaching Progress: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_38_shot_1.png`
  - Students (24 total): `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_43_shot_1.png`
- **Defect Severity:** **P3 — Low** (Demo Visitor inconsistency count discrepancy).
- **Recommended Correction:** Verify Demo Visitor course state does not duplicate syllabus inconsistencies.

---

### Workflow 4 — Syllabus Upload and AI Extraction
- **Status:** **BLOCKED BY ENV / GRACEFUL ERROR PASS** (`GEMINI_API_KEY` not configured)
- **Expected Behaviour:** Uploading `MGT_440_SYLLABUS_fall_-2026_0d80d563.pdf` in Method A (`AI-Assisted Syllabus Import`) extracts structured syllabus data into the 8-tab professor approval review modal (or displays a clear actionable error when no Gemini API key is configured).
- **Actual Behaviour:**
  - File upload triggered `POST /api/academic/syllabus/extract` → returned `HTTP 500` with `{"error":"GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets, or use the manual course/assessment creation workflow."}`.
  - UI cleanly displayed the error banner inside the modal without crashing and kept manual creation available. End-to-end live Gemini PDF extraction could not be verified without a live API key.
- **Reproduction Steps:** In `/professor`, click `+ New` → choose Method A (`AI-Assisted Syllabus Import`) → upload `MGT_440_SYLLABUS_fall_-2026_0d80d563.pdf`.
- **Screenshot Evidence:** `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_72_shot_1.png`
- **Defect Severity:** **P1 — High** (Hackathon demo risk `QA-06` if `GEMINI_API_KEY` is missing or invalid in the live demo environment).
- **Recommended Correction:** Provision and live-test `GEMINI_API_KEY` prior to the hackathon demo; return `HTTP 503 Service Unavailable` instead of `500` when the optional AI key is unconfigured.

---

### Workflow 5 — CLO and PLO Alignment Matrices
- **Status:** **PASS**
- **Expected Behaviour:** 8×9 CLO–PLO matrix accurately mirrors MGT 440 syllabus p. 4 (`CLO7` & `CLO8` aligned to all 9 PLOs, `CLO1` to `COMMON_PLO1,2,4` + `MANAGEMENT_PLO1`, etc.), supports interactive toggling, persists changes via API, and allows confirming/unconfirming syllabus inconsistencies.
- **Actual Behaviour:**
  - All 8×9 alignments matched verbatim.
  - Toggling `CLO1 → COMMON_PLO3` revealed `Save Matrix Changes`, sent `PATCH /api/academic/courses/course-uls-mgt440-fall2026` (`HTTP 200`), persisted across `Refresh` (`GET` `200`), and reverted cleanly.
  - Clicking `Mark Confirmed` on inconsistency #1 sent `PATCH` (`HTTP 200`), updated counter (`3 awaiting` → `2 awaiting`), toggled back cleanly, and recorded an entry in the Course Audit Log.
- **Reproduction Steps:** Open MGT 440 → `Syllabus` tab → inspect 8×9 matrix → toggle `CLO1 → COMMON_PLO3` → click `Save Matrix Changes` → click `Refresh` → revert.
- **Screenshot Evidence:**
  - Matrix: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_30_shot_1.png`
  - Inconsistency toggle: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_36_shot_1.png`
- **Defect Severity:** None.
- **Recommended Correction:** None.

---

### Workflow 6 — Professor-Authored Question Bank
- **Status:** **PARTIAL / FAIL FOR FORMAL EXAM BANK** (`QA-03`)
- **Expected Behaviour:** Professor can author, approve, tag (with CLOs, difficulty, duration, marks), and manage questions in a professor-authored question bank linked to courses/assessments.
- **Actual Behaviour:**
  - **`/professor` (Academic Portal):** Zero question bank UI exists anywhere in the sidebar or MGT 440 tabs.
  - **`/live-studio` (Legacy Formative Quiz Studio):** Contains a `Question Bank` tab with 8 pre-validated built-in STEM diagnostic questions (`sourceType: builtin`). Authoring a manual question (`"QA Check: What is 2 + 3 × 4?"`) via `Create Assessment` → `Manual + AI Distractors` saved cleanly (`9 diagnostic questions` total) and filtered accurately under `Teacher Authored`.
  - **Missing Academic Metadata:** Questions lack `CLO` mappings, `duration`, `marks`/points, course linkage, and `previously-used` tracking.
- **Reproduction Steps:** Check all 8 sidebar items and 8 MGT 440 tabs in `/professor` (absent) → navigate to `/live-studio?tab=bank` → author manual question in `Create Assessment` → filter by `Teacher Authored`.
- **Screenshot Evidence:**
  - Question Bank initial: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_67_shot_1_question_bank.png`
  - Teacher Authored saved question: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_78_shot_1_qb_teacher_authored.png`
- **Defect Severity:** **P0 — Critical** relative to QA mandate (`QA-03`), pending confirmation against `PROJECT.md` scope boundaries.
- **Recommended Correction:** Either align QA/judge expectations with `PROJECT.md` §2 (formal paper exams authored externally) OR add a course-linked professor-authored question bank inside `/professor` with CLO tags, marks, duration, difficulty, approval state, and usage history.

---

### Workflow 7 — Examination Builder and Constraint Verification
- **Status:** **FAIL — NOT IMPLEMENTED** (`QA-03`)
- **Expected Behaviour:** Constraint-based examination builder enforcing Duration ≤ 90 min, Total marks = 100, Difficulty = easy, Required outcomes = CLO2, CLO4, CLO5, CLO7, Previously used exercises prohibited, and selection strictly from approved professor-authored question bank.
- **Actual Behaviour:** No examination builder or constraint verification engine exists anywhere in `/professor` or `/live-studio`. In `/professor`, `New Paper Assessment` only captures Title, Type (`Test`/`Midterm`/`Final Exam`/etc.), and Academic Week. In `/live-studio`, `Create Assessment` only authors individual multiple-choice diagnostic questions or invokes an AI quiz generator without any of the 6 required constraints.
- **Reproduction Steps:** Inspect `/professor` → `Assessments` → `New Paper Assessment`, and `/live-studio?tab=create` (both Manual and AI modes).
- **Screenshot Evidence:**
  - `/professor` Assessments: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_45_shot_1.png`
  - `/live-studio` Create Assessment (Manual): `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_69_shot_1_create_assessment_initial.png`
  - `/live-studio` Create Assessment (AI): `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_74_shot_1_create_ai_mode.png`
- **Defect Severity:** **P0 — Critical** relative to QA mandate (`QA-03`; note explicit out-of-scope conflict with `PROJECT.md` §2).
- **Recommended Correction:** Clarify scope with hackathon judges/stakeholders; if required, build a strictly deterministic (non-LLM) constraint solver selecting only from professor-approved bank items.

---

### Workflow 8 — Paper Examination Upload and Outcome Mapping
- **Status:** **PARTIAL PASS** (Assessment creation & double-counting guard PASS; AI upload blocked by missing `GEMINI_API_KEY`; no manual exercise editor `QA-08`)
- **Expected Behaviour:** Professor creates a paper assessment, uploads a paper exam document for AI exercise extraction & CLO alignment, edits Exercise × CLO mappings, and is prevented from double-counting (`sum(allocatedMaxMarks) <= item.maxMarks`).
- **Actual Behaviour:**
  - Creating `"QA Synthetic Exam"` (Test, Week 11) succeeded (`HTTP 201`).
  - Uploading `synthetic_exam.txt` called `POST /api/academic/courses/.../assessments/analyze-document` → `HTTP 500` with clean UI error banner (`GEMINI_API_KEY is not configured...`).
  - On Demo Test 1 (`AI Alignment & Matrix`), Exercises 1–4 displayed exact allocations (`10m→CLO1`, `10m→CLO2`, `15m→CLO3`, `15m→CLO5`).
  - **Double-counting guard PASS:** Attempting to map Exercise 1 (10/10 already allocated to CLO1) also to CLO2 blocked cleanly client-side with: `"All 10 marks on Exercise 1 are already allocated. Remove or adjust an existing CLO mapping first to avoid double counting."`
  - **Defect (`QA-08`):** No manual "Add Exercise" / "Edit Exercise Max Marks" UI exists for newly created paper assessments, leaving `"QA Synthetic Exam"` unable to gain exercises when AI is unavailable.
- **Reproduction Steps:** MGT 440 → `Assessments` → create `QA Synthetic Exam` → `AI Alignment & Matrix` → upload `synthetic_exam.txt` → switch to Test 1 → click `—` on Exercise 1 × CLO2.
- **Screenshot Evidence:**
  - Test 1 Matrix & guard: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_95_shot_1_test1_matrix.png`
  - Paper exam upload error: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_122_shot_1_paper_exam_upload.png`
- **Defect Severity:** **P1 — High** (AI dependency `QA-06`), **P2 — Medium** (Missing manual exercise editor `QA-08`).
- **Recommended Correction:** Add a minimal manual exercise editor (exercise label, max marks, chapter, CLO allocation input) so paper assessments remain 100% usable without Gemini.

---

### Workflow 9 — Exercise-Level Grade Entry
- **Status:** **PASS**
- **Expected Behaviour:** Spreadsheet gradebook rejects out-of-range marks, distinguishes `0`, `ABS`, `EX`, and blank (`not_graded`), recalculates totals accurately, and saves via API.
- **Actual Behaviour:**
  - Entering `99` on `002026002 Karim Mansour` Exercise 1 (max 10) blocked submission client-side with: `"Invalid mark \"99\" for Student 002026002 on Exercise 1 (max 10)."` (0 network requests).
  - Entering `0` (Ex1), `ABS` (Ex2), `EX` (Ex3), leaving `8` (Ex4) and clicking Save sent `POST /api/academic/courses/.../assessments/mgt440-test1/grades` (`HTTP 200`), recalculated total accurately to `8/25 · 32%` (excluding ABS 10m and EX 15m from denominator while including `0` in 10+15=25 denominator!), and persisted across reload.
  - Nadia Haddad (`002026001`) remained untouched (`8, 4, 11, 11` → `34/50 · 68%`).
- **Reproduction Steps:** MGT 440 → `Assessments` → Test 1 → `Exercise Gradebook` → enter `99` on `002026002` Ex1 → Save (error) → enter `0`, `ABS`, `EX` → Save (`200 OK`).
- **Screenshot Evidence:** Verified in live session + persisted post-reload (`C:\Users\USER\.gemini\antigravity\brain\b7149e14-eb81-42a0-ad82-ad9fcf4f13b3\browser_evidence\1286e179-c136-48e2-b224-2418e9141247\final_step_109.png`).
- **Defect Severity:** None.
- **Recommended Correction:** None.

---

### Workflow 10 — Excel Grade Import
- **Status:** **FAIL (`QA-05` — Silent Unmatched Column Bypass)** *(Template download & leading-zero IDs PASS)*
- **Expected Behaviour:** Excel template downloads cleanly; CSV/XLSX import preserves leading-zero IDs (`002026001`), detects unmatched exercise columns, warns on supplied-vs-calculated total mismatch (`44` vs `45`), rejects out-of-range marks (`99`), and prompts for overwrite confirmation when existing grades exist.
- **Actual Behaviour:**
  - **Template Download (PASS):** `Excel Template` returned `HTTP 200` and downloaded `ConceptLens_MGT_440_mgt440-test1_Template.xlsx` (23.8 kB).
  - **Leading Zeros (PASS — Claude fix verified):** Uploading `synthetic_grades.csv` preserved `002026001`–`002026004` accurately (`Parsed 4 rows • Missing active students: 19`).
  - **Silent Column-Mismatch Validation Defect (`QA-05` — FAIL):** Because the CSV headers (`Ex1, Ex2, Ex3, Ex4`) did not match the template's exact exercise column names, the parser **silently ignored all 4 exercise columns**, displayed `Calc Total: —`, showed **no warning** for Karim Mansour's total mismatch (`44` vs `45`), showed **no error** for Maya Nassar's invalid `99`, showed **no overwrite warning**, and labelled every row **`Validation: Valid`** with `Commit Validated Grades` active!
- **Reproduction Steps:** MGT 440 → Test 1 → `Exercise Gradebook` → click `Import XLSX / CSV` → upload CSV with headers `Student ID,Full Name,Ex1,Ex2,Ex3,Ex4,Total` and rows `002026001..002026004` (including mark `99` and wrong total `44`).
- **Screenshot Evidence:** `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_117_shot_1_csv_import_preview.png`
- **Defect Severity:** **P1 — High** (`QA-05`)
- **Recommended Correction:** Reject (or visibly block commit on) any imported spreadsheet where zero exercise columns match the assessment's items, list unrecognized/missing headers explicitly in the preview banner, and require explicit header matching before marking rows `Valid`.

---

### Workflow 11 — Grade Publication
- **Status:** **PASS (with minor UI reset quirk `QA-10`)**
- **Expected Behaviour:** Draft assessments can be explicitly published via professor confirmation; published assessments become visible to students while draft assessments stay strictly isolated from students.
- **Actual Behaviour:**
  - Clicking `Private Draft — Click to Publish` on `QA Synthetic Exam` sent `POST /api/academic/courses/.../assessments/:id/release` (`HTTP 200`), updated badge to `QA Synthetic Exam W11 • Published`, and persisted after reload.
  - `Final Entrepreneurship Project` remained `W14 • Draft` and remained completely invisible in Nadia Haddad's Student Portal `My Results` and `My Learning Outcomes`.
  - **Minor UX Quirk:** Publishing an assessment reset the active assessment selection back to `Test 1` instead of keeping `QA Synthetic Exam` selected.
- **Reproduction Steps:** Create draft assessment → click `Private Draft — Click to Publish` → observe selection jumping back to `Test 1` while badge updates to `Published`.
- **Screenshot Evidence:** Verified live + post-reload (`final_step_109.png`).
- **Defect Severity:** **P3 — Low** (UI selection reset).
- **Recommended Correction:** Preserve `selectedAssId` across `onRefresh()` after release toggle.

---

### Workflow 12 — CLO Attainment Calculations
- **Status:** **FAIL (`QA-02` — Draft Rubric Leaking into Cohort Official Attainment)** *(Controlled Student CLO2 Math PASS)*
- **Expected Behaviour:** Controlled math matches `4/10` → `8/10`, `60%` cumulative, `80%` latest, `+40 pp` on both Professor and Student views; cohort calculations use published evidence only (or clearly isolate drafts) and show accurate denominators.
- **Actual Behaviour:**
  - **Controlled Math (PASS):** Both Student Portal and Professor `Student × CLO Matrix` displayed Nadia Haddad (`002026001`) CLO2 as Latest `80%`, Cumulative `60%`, Change `+40 pp`. Cohort CLO2 jump displayed `Test 1 Avg 58.8% · 33.3% met → Test 2 Avg 79.3% · 87% met` (reflecting our Workflow 9 `ABS` edit live!). `Mask Names for Projection` cleanly masked `Nadia Haddad / 002026001` → `Student #1 / ID Masked`.
  - **Critical Defect (`QA-02` — FAIL):** Despite `Final Entrepreneurship Project` being **`W14 • Draft`**, its 4 Team Cedar group rubric evaluations are included in official Professor Cohort CLO Attainment and Reports. **CLO4** (`Avg 75%`) and **CLO8** (`Avg 76%`) falsely report **`Latest Attainment: 100% (4/4 ≥ 70%)`**, **`Cumulative: 100%`**, and green badge **`Cumulative target met`** even though 19 of 23 students have zero evidence and the assessment is unpublished!
- **Reproduction Steps:** Log in as Dr. Samira Khoury → MGT 440 → `Learning Outcomes` → inspect CLO4 and CLO8 cards (showing `100% target met` from 4 draft rubric records) vs `Assessments` showing `Final Entrepreneurship Project` is `W14 • Draft`.
- **Screenshot Evidence:**
  - Cohort CLO Dashboard showing CLO4/CLO8 false `100%`: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_97_shot_1_learning_outcomes_cohort.png`
  - Student × CLO Matrix (Name Masking ON): `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_99_shot_1_student_clo_matrix_masked.png`
- **Defect Severity:** **P0 — Critical** (`QA-02` — undermines academic credibility during live hackathon demo).
- **Recommended Correction:** Exclude `releaseStatus === 'draft'` assessments from official cohort CLO attainment and exported reports by default (matching `publishedOnly: true`), with an optional clearly badged `"Include Draft / Provisional"` toggle for instructor previews.

---

### Workflow 13 — Student Learning Gaps and Historical Progression
- **Status:** **PASS (with minor chart visual defect `QA-09`)**
- **Expected Behaviour:** Student sees personal CLO progression (`40% → 80%`, `+40 pp`, cumulative `60%`), separates true gaps below threshold from unassessed CLOs (`CLO4`, `CLO8`), and never labels missing evidence as `0%` or a failure.
- **Actual Behaviour:**
  - Overview accurately narrates: `"CLO2 — Business startup regulations: Improved from 40% to 80% (+40 percentage points). Cumulative achievement is 60%."`
  - `My Learning Outcomes` expands CLO2 to show exact Test 1 (`4/10`, `40%`) and Test 2 (`8/10`, `80%`) exercise-level evidence.
  - `My Learning Gaps (0)` cleanly separates `CLO4` and `CLO8` under `"Insufficient released evidence"` (`"No released assessment evidence has been recorded for this outcome yet. This does not indicate poor performance."`).
  - **Minor Visual Defect (`QA-09`):** Recharts 70% threshold ReferenceLine label clips at right edge as `"Th"` (both desktop `1280×800` and mobile `390×844`), and the bar chart lacks an explicit color legend for Latest vs Cumulative bars.
- **Reproduction Steps:** Log in to `/student` as `002026001` / `demo-student-2026` → inspect `Overview` chart, `My Learning Outcomes` (expand CLO2), and `My Learning Gaps`.
- **Screenshot Evidence:**
  - Overview chart (clipped `"Th"`): `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_13_shot_1.png`
  - CLO2 expanded evidence: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_20_shot_1.png`
  - My Learning Gaps: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_20_shot_2.png`
- **Defect Severity:** **P2 — Medium** (`QA-09`).
- **Recommended Correction:** Position the Recharts ReferenceLine label inside top-right (`position: "insideTopRight"`) or increase right chart margin, and add a `<Legend />` for Latest vs Cumulative series.

---

### Workflow 14 — Live Quiz Creation and QR Code Joining
- **Status:** **PASS (with Demo Cohesion Gap `QA-06b`)**
- **Expected Behaviour:** Professor creates/launches a live formative diagnostic quiz with a join code and scannable QR code visible in both Live Classroom and Presentation Mode (`/present/:sessionId`).
- **Actual Behaviour:**
  - Launched `"Order of Operations Diagnostic Lab"` (`sess-319e756a44b4`, Join Code **`5ZGTEU`**).
  - Both Live Classroom (`?tab=live`) and Presentation Mode (`/present/sess-319e756a44b4`) rendered the Join Code (`5ZGTEU`) and a crisp SVG QR code cleanly.
  - Publishing Question 1 transitioned smoothly to `Question Live · Collecting Answers`.
  - **Demo Cohesion Gap:** Only 3 STEM demo presets exist (Mathematics, Physics, Chemistry). Launching a live quiz from MGT 440 Entrepreneurship has no Entrepreneurship/MGT 440 preset (`QA-06`).
- **Reproduction Steps:** Open `/live-studio` → launch Demo Classroom → inspect Live Classroom & `/present/:sessionId` → publish Question 1.
- **Screenshot Evidence:**
  - Live Classroom + QR: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_78_shot_2_live_classroom_5ZGTEU.png`
  - Presentation Mode + QR: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_80_shot_1_present_mode_5ZGTEU.png`
- **Defect Severity:** **P2 — Medium** (no MGT 440 live quiz preset for cohesive demo narrative).
- **Recommended Correction:** Add an MGT 440 Entrepreneurship diagnostic quiz preset (e.g., CLO2 startup regulations / CLO7 franchising misconceptions) as the default when launching from MGT 440.

---

### Workflow 15 — Real-Time Participation Using Separate Browser Contexts
- **Status:** **PASS** *(tested via separate tab in shared sandbox context; anonymous participant session verified)*
- **Expected Behaviour:** Student joins via `/join/:code`, submits an answer with confidence rating, teacher dashboard updates in real time via SSE without refresh, and revealing class results updates the student screen in real time.
- **Actual Behaviour:**
  - Opened second tab (`agent-tab-4`) to `http://localhost:3000/join/5ZGTEU` → redirected to `/classroom/sess-319e756a44b4` as `"QA Student Alpha"` (anonymous participant session).
  - Submitted diagnostic distractor Option **B (`24`)** with confidence **`Very sure`**.
  - Switched back to Teacher tab (`agent-tab-2`) **without reloading**: SSE immediately showed `1 joined participant`, `QA Student Alpha`, and `1 / 1 responses received`.
  - Clicking `Close Submissions` → `Release Class Results` immediately updated Student tab via SSE without reload to `Class Discussion · Question 1` showing `A 16 Correct answer 0% (0)`, `B 24 · Your choice 100% (1)`, and the explanation.
  - *(Note: Browser sandbox shares one Playwright `BrowserContext` across tabs, so this tested separate tabs; anonymous join uses its own participant session independent of teacher auth. Minor network notice: `GET /api/sessions/.../stream` logged `net::ERR_ABORTED` on tab switch/navigation.)*
- **Reproduction Steps:** Launch quiz `5ZGTEU` and publish Q1 in Tab 1 → open `/join/5ZGTEU` in Tab 2 → join & submit Option B → observe live update in Tab 1 → release results → observe live update in Tab 2.
- **Screenshot Evidence:**
  - Student submitted Q1: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_84_shot_1_student_submitted_q1.png`
  - Teacher SSE live update: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_84_shot_2_teacher_sse_realtime_update.png`
  - Student SSE revealed results: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_86_shot_2_student_sse_revealed.png`
- **Defect Severity:** **P3 — Low** (SSE `net::ERR_ABORTED` on navigation).
- **Recommended Correction:** Close `EventSource` cleanly in `useEffect` cleanup on unmount to prevent aborted-stream noise.

---

### Workflow 16 — Misconception Analytics
- **Status:** **PASS (Genuine Live Analytics; AI Buttons Blocked by Missing `GEMINI_API_KEY`)**
- **Expected Behaviour:** Diagnostic distractor responses are mapped deterministically to misconception IDs with confidence weighting, distinguishing live classroom data from synthetic demo data.
- **Actual Behaviour:**
  - `Learning Analytics`, `Student Insights`, and `Interventions` all defaulted to **`Live Data`** (with explicit toggle to `Synthetic Demo (16)`).
  - Live Data genuinely reflected `QA Student Alpha`'s distractor submission: `Participants: 1`, `Overall Accuracy: 0%`, `Misconceptions Detected: 1`, `MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT · 1 of 1 assessed students · 1 high-confidence error (Preliminary: 1)`, Evidence Matrix & Student Insights (`Incorrect · High Confidence: 1`), and pre-populated Intervention target.
  - Clicking AI Insights & AI Intervention buttons returned `HTTP 500` with clear missing-key notice (`GEMINI_API_KEY is not configured...`).
- **Reproduction Steps:** After Workflow 15 submission, inspect `Learning Analytics`, `Student Insights`, and `Interventions` tabs in `/live-studio`.
- **Screenshot Evidence:**
  - Learning Analytics: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_88_shot_1_analytics_tab.png`
  - Student Insights: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_88_shot_2_student_insights_tab.png`
  - Interventions: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_88_shot_3_interventions_tab.png`
- **Defect Severity:** **P1 — High** only if AI Insights/Interventions are clicked during demo without `GEMINI_API_KEY` (`QA-06`).
- **Recommended Correction:** Ensure `GEMINI_API_KEY` is configured before demoing AI buttons (or hide/badge them when key is absent).

---

### Workflow 17 — Project Assessment Rubrics
- **Status:** **PASS (UI & Separation); Linked to `QA-02` (Draft Leakage)**
- **Expected Behaviour:** Configurable project rubric cleanly separates Group rubric criteria (mapped to CLOs) from Individual Contribution scores, avoids fabricating official FIBAA/ABET claims, and supports AI rubric import.
- **Actual Behaviour:**
  - `Final Entrepreneurship Project -> Project Rubric` clearly displays `"Illustrative Business Plan Grid (Not an official FIBAA/ABET rubric)"`.
  - Group selector (`Team Cedar`–`Team Summit`), Group Rubric Total (`78 / 100`), 4 criteria (`CLO6: 24/30`, `CLO7: 20/25`, `CLO8: 19/25`, `CLO4: 15/20`) with interactive scoring tiers, and distinct `Individual Contribution Scores — Team Cedar` (`Nadia Haddad 92%`, `Karim Mansour 74%`, `Tarek Fares 85%`, `Lina Chahine 88%`) render cleanly.
  - `Import Institutional Rubric (AI)` button is present.
  - *(See `QA-02`: these draft group scores leak prematurely into cohort CLO4/CLO8 official attainment.)*
- **Reproduction Steps:** MGT 440 → `Assessments` → select `Final Entrepreneurship Project` → `Project Rubric`.
- **Screenshot Evidence:** `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_95_shot_2_project_rubric.png`
- **Defect Severity:** Linked to **P0** `QA-02` (draft cohort leakage).
- **Recommended Correction:** Keep draft rubric scores excluded from official cohort CLO attainment until published.

---

### Workflow 18 — Course Assessment Report Generation
- **Status:** **PARTIAL PASS** (Charts, Anonymized toggle, Excel export, Intervention log & Print button PASS; Draft leakage `QA-02`, clipped chart label `QA-09`, AI commentary requires `GEMINI_API_KEY`)
- **Expected Behaviour:** Visual Course Assessment Report renders Recharts charts, toggles Anonymized/Aggregate-Only mode, exports genuine multi-sheet `.xlsx`, offers Print/PDF view, logs interventions, and generates grounded AI commentary.
- **Actual Behaviour:**
  - Recharts charts (CLO Attainment bar, Grade Distribution, Reassessment Progression line) rendered cleanly, **but** CLO4 & CLO8 plotted as `100%` due to `QA-02` and the right-edge target label clipped as `"Tar"` (`QA-09`).
  - `Anonymized / Aggregate-Only Report` checkbox toggled `ANONYMIZED AGGREGATE REPORT` cleanly.
  - `Export Excel (.xlsx)` returned `HTTP 200` and downloaded `ConceptLens_MGT_440_Report_Anonymized.xlsx`.
  - `AI Grounded Commentary` returned `HTTP 500` with clean missing-`GEMINI_API_KEY` error banner.
  - Intervention Log (`Week 8 · Targets: CLO2`, `+ Log Intervention`) and `Print / Save PDF` button present.
- **Reproduction Steps:** MGT 440 → `Reports` → inspect charts → toggle Anonymized mode → click `Export Excel (.xlsx)` → click `AI Grounded Commentary`.
- **Screenshot Evidence:**
  - Reports header & AI commentary notice: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_99_shot_2_reports_tab.png`
  - CLO Attainment bar chart: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_105_shot_1_reports_charts_1.png`
  - Distribution & Reassessment charts: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_105_shot_2_reports_charts_2.png`
- **Defect Severity:** Linked to **P0** `QA-02`, **P1** `QA-06`, **P2** `QA-09`.
- **Recommended Correction:** Exclude drafts from report metrics/charts, fix ReferenceLine label positioning, and verify Gemini commentary with a live API key.

---

### Workflow 19 — Mobile Responsiveness (`390×844`)
- **Status:** **PARTIAL PASS** (Zero horizontal page overflow; `/professor` sidebar stacking UX & chart clipping defects)
- **Expected Behaviour:** Landing page (`/`), Student Portal (`/student`), and Professor Portal (`/professor`) adapt cleanly to a `390×844` mobile viewport with collapsible navigation, readable charts, and zero horizontal page overflow.
- **Actual Behaviour:**
  - **Landing Page (`/`):** Clean layout, `body` width `374.67px` vs `390px` viewport, 0 clipped buttons, 0 horizontal overflow (`PASS`).
  - **Student Portal (`/student`):** Zero horizontal page overflow (`374.67px` across Overview, My Results, My Learning Outcomes), **but** Overview Recharts chart clips the 70% reference line label (`"Th..."`) and drops odd X-axis labels (`QA-09`).
  - **Professor Portal (`/professor`):** Zero horizontal page overflow (`374.67px`), **but** instead of collapsing into a mobile hamburger drawer, the entire left sidebar (~458px tall) stacks vertically above the main workspace, requiring significant scrolling to reach MGT 440 content (`QA-10`). Course tabs scroll internally horizontally.
- **Reproduction Steps:** Set viewport to `390×844` and visit `/`, `/student` (Overview, Results, Outcomes), and `/professor` (Overview, Assessments).
- **Screenshot Evidence:**
  - Mobile Landing (`/`): `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_122_shot_4_mobile_landing.png`
  - Mobile Professor Overview: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_122_shot_3_mobile_professor_overview.png`
  - Mobile Professor Assessments: `C:\Users\USER\.gemini\antigravity\brain\1286e179-c136-48e2-b224-2418e9141247\browser_sandbox\screenshots\step_122_shot_2_mobile_professor_assessments.png`
  - Mobile Student Overview & Chart: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_54_shot_1_mobile_overview.png`, `step_54_shot_2_mobile_overview_chart.png`
- **Defect Severity:** **P2 — Medium** (`QA-10`, `QA-09`).
- **Recommended Correction:** Collapse the `/professor` sidebar into a toggleable mobile drawer below `lg:` breakpoint (matching `/live-studio`'s existing mobile menu pattern), and adjust mobile chart axis intervals/label placement.

---

### Workflow 20 — Data Persistence After Browser Refresh
- **Status:** **PASS (In-Session Reload)** / **FAIL Across Server Restart (`QA-07`)**
- **Expected Behaviour:** Authenticated professor and student sessions, created assessments, published statuses, and saved exercise grades persist across browser page refreshes (`F5` / `page.reload()`).
- **Actual Behaviour:**
  - **In-Session Browser Refresh (PASS):** Reloading `/professor` preserved Dr. Samira Khoury's session, `QA Synthetic Exam (W11 • Published)`, and Karim Mansour's Test 1 edits (`0, ABS, EX, 8` → `8/25 · 32%`). Reloading `/student` preserved Nadia Haddad's (`002026001`) authenticated session and workspace.
  - **Across Server Restart (FAIL — `QA-07`):** Restarting the Express server invalidated all existing HMAC tokens (`GET /api/academic/courses`, `GET /api/auth/student/me`, `GET /api/student/courses` all returned `HTTP 401`). On `/professor`, reloading left a stale shell with a `401` banner until manually signing in again.
- **Reproduction Steps:** Save grade edit & publish assessment → reload browser (`page.reload()`) → confirm persistence → restart `npm run dev` → reload `/professor` and `/student` → observe `401 Unauthorized`.
- **Screenshot Evidence:**
  - Student logged out after server restart: `C:\Users\USER\.gemini\antigravity\brain\f4ccdf3a-37ab-413a-b9fe-bdb2fe4bf7ec\browser_sandbox\screenshots\step_52_shot_1_reload_after_restart.png`
  - Professor persisted state post-reload: `C:\Users\USER\.gemini\antigravity\brain\b7149e14-eb81-42a0-ad82-ad9fcf4f13b3\browser_evidence\1286e179-c136-48e2-b224-2418e9141247\final_step_109.png`
- **Defect Severity:** **P1 — High** (`QA-07`).
- **Recommended Correction:** Persist a stable `SESSION_SECRET` via environment configuration (or fail fast in production if unset) and auto-clear stale tokens on `401` to redirect cleanly to the login screen.

---

## 5. Browser Console Errors & Failed Network Requests Summary

| Route / Context | Type | Exact Error / Request | Cause & Severity |
|---|---|---|---|
| All routes (pre-`react-is` fix) | Network (`404`) | `GET /node_modules/.vite/deps/recharts.js?v=f8aee66e` (`net::ERR_ABORTED`) | Missing `react-is` peer dependency (`QA-01`, **P0**) |
| `/professor` (invalid login test) | Console Error | `Uncaught (in promise) Error: Invalid demonstration professor credentials.` (`src/context/AppContext.tsx:153`) | Unhandled promise rejection on `401` (`QA-11`, **P3**) |
| `/professor` (1-Click Demo Visitor) | Network (`400`) | `POST /api/academic/courses/course-uls-mgt440-fall2026/assessments` → `400` (`Course not found or access denied.`) | Read-only Demo Visitor write fails silently with no UI banner (`QA-04`, **P1**) |
| `/professor` & `/student` (post-restart) | Network (`401`) | `GET /api/academic/courses`, `GET /api/auth/student/me`, `GET /api/student/courses` → `401` | Ephemeral HMAC signing secret reset on restart (`QA-07`, **P1**) |
| `/professor` & `/live-studio` (AI actions) | Network (`500`) | `POST /api/academic/syllabus/extract`, `.../assessments/analyze-document`, `.../reports/commentary`, `/api/ai/insights`, `/api/ai/intervention` → `500` | `GEMINI_API_KEY` not configured in isolated test env (`QA-06`, **P1**) |
| `/classroom/:sessionId` | Network (`ERR_ABORTED`) | `GET /api/sessions/sess-319e756a44b4/stream` (`net::ERR_ABORTED`) | SSE stream aborted on tab/route transition (`QA-11`, **P3**) |
| Initial dev run (prior to restart) | Console Error | `[vite] failed to connect to websocket` (`Port 24678 is already in use`) | Dev HMR port collision (resolved after server restart) |

---

## 6. Recommended Pre-Hackathon Action Order (Do Not Modify Until Authorised)

1. **Fix `QA-01` (5 min):** Add `react-is` directly to `package.json` and resolve the `esbuild`/`vite` peer conflict so `npm install && npm run dev` works cleanly on any machine.
2. **Fix `QA-02` (30 min):** Exclude `draft` assessments from official Professor Cohort CLO Attainment and Report charts/exports (stop CLO4 & CLO8 from showing false `100% Target Met`).
3. **Fix `QA-04` (15 min):** Surface read-only feedback clearly for `Demo Visitor` (or advise presenters to use `prof.entrepreneurship@uls.demo` / `demo-professor-2026` during the live demo).
4. **Fix `QA-05` (30 min):** Block CSV/Excel grade imports when zero exercise columns match the assessment's items instead of marking rows `Valid`.
5. **Configure & Live-Test `GEMINI_API_KEY` (`QA-06`) + Add an MGT 440 Live Quiz Preset:** Verify AI Syllabus Extraction, Paper Exam Alignment, and Report Commentary end-to-end with a real key before stepping on stage.
6. **Confirm Scope on `QA-03` (Workflows 6 & 7):** Verify with stakeholders whether the formal question bank & constrained examination builder are intentionally excluded per `PROJECT.md` §2 or required for judging.
