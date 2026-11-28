# ConceptLens — Independent Audit Report

**Date:** 2026-11-28
**Auditor:** Claude Code, acting independently of the Gemini / Google AI Studio implementation.
**Scope:** the full Google AI Studio export in this folder, checked against the ConceptLens specification of 2026-11-28.
**Companion documents:** [BUG_REGISTER.md](BUG_REGISTER.md) (59 issues after the Codex reconciliation), [FIX_PLAN.md](FIX_PLAN.md), [TEST_RESULTS.md](TEST_RESULTS.md), [AUDIT_RECONCILIATION.md](AUDIT_RECONCILIATION.md).

> **Update after reconciliation with the Codex audit.**
> - Seven issues were added: CL-53 to CL-59. The most important is CL-53: CSV import strips leading zeros from student IDs.
> - CL-30 and CL-41 were raised to P1. CX-016 (disk-write errors swallowed) was merged into CL-05.
> - Codex's claim that professor views and the export exclude drafts is incorrect (its test checks only the student view), so CL-07 stands.
> - Codex CX-011 (a formal exam solver) was rejected as contrary to the specification.
> - Codex didn't test authorisation or deployment. All five P0s here are unaffected.
> - Full mapping: AUDIT_RECONCILIATION.md.

**Evidence labels:**
- **LIVE**: reproduced against the app running locally (scratch copy, synthetic demo data).
- **CODE**: verified by reading the source.
- **BLOCKED**: needs external configuration (Gemini key, deployment).

No production systems were contacted. No project source file was modified.

---

## 1. Executive summary

ConceptLens is a real application, not a mock-up:
- Most professor and student actions reach working Express endpoints.
- The deterministic outcome engine produces correct numbers: my independent recalculation matched every exam-based CLO figure exactly.
- The live quiz pushes updates in real time to independent clients.
- No credentials or secrets are exposed in the export, apart from synthetic demo passwords.

However, **the application isn't safe to expose publicly in its current state**. Four critical issues were reproduced live:

1. **Anyone can become a professor and change published grades.** One unauthenticated call issues a professor token, and that token edited a published Test 1 mark (CL-02).
2. **Every student shares one password, and the API publishes it.** Any student's results can be opened with only their student ID (CL-01).
3. **Any professor can overwrite another course's assessment.** An anonymous "teacher" used their own course to wipe the exercises from the demo course's published Test 2. Students saw the change at once, and the official export's CLO2 attainment fell from 47.8% to 36.4% (CL-03).
4. **In dev mode the server publishes its entire grade database.** `GET /.conceptlens_academic_state.json` returns every student's name, email and grades with no authentication. Server source code is exposed the same way (CL-04).

On top of these, academic data lives in a single local JSON file that isn't safe on Cloud Run (CL-05), and every restart logs out every user (CL-06).

**Academic correctness is mixed.**
- The core attainment arithmetic is right, including the specification's 40% → 80% / cumulative 60% example.
- But the professor dashboard and official export show **CLO4 and CLO8 as "100% — target met" using only a draft, unpublished group rubric covering 4 of 23 students** (CL-07).
- Group scores are counted as independent individual evidence (CL-08), and rubric marks are invented as level midpoints (CL-09).

**AI features are untested**, because no Gemini key was available. Code review shows that two of them would fail even with a key: distractor generation (CL-19) and report commentary (CL-20). The default model ID also looks invalid (CL-18).

Gemini's IMPLEMENTATION_STATUS.md marks every area "Completed". That overstates the state of the project (CL-45).

---

## 2. Overall project assessment

| Question | Answer (evidence) |
|---|---|
| Does ConceptLens genuinely work? | **Partly, yes.** The core professor flow works end-to-end through the API: demo course, roster, gradebook, publishing, analytics and xlsx export (LIVE). The live quiz works on a single server (LIVE). Manual assessment creation is limited to one 10-mark exercise unless AI is used (CL-13). Persistence, identity and the AI paths aren't production-grade. |
| Are the academic calculations trustworthy? | **The engine arithmetic is.** Exact matches for CLO1/2/3/5, and the spec examples hand-traced correctly. **The figures as presented are not**: draft evidence is counted as official (CL-07), group fan-out (CL-08), fabricated rubric midpoints (CL-09), checkmark-to-weight (CL-12) and no historical snapshots (CL-41). |
| Is confidential student information protected? | **No.** CL-01, CL-02, CL-03 and CL-04 were all reproduced live. Student-to-student isolation inside the student API is correct (LIVE 5.18), but the controls around it can be bypassed. |
| Does it match the current requirements? | **Largely in shape, but not in substance**, in several areas: no mapping provenance (CL-22), AI-only coverage-gap analysis (CL-23), quizzes not course-linked or tied to identity (CL-25), no course grades (CL-43), Career still live on the server (CL-38). PLO handling is correct: no averaged PLO "attainment" claims. |
| Is the live demonstration ready? | **Not yet.** See §11. The critical and essential fixes come to roughly 7–9 hours of work, which is more than the 6-hour window, so prioritise FIX_PLAN steps 1–7. |
| Real academic use, or demonstration prototype? | **Demonstration prototype.** It is not appropriate for real student data until FIX_PLAN §1 and post-hackathon items 1–2 are done. |

---

## 3. Architecture review (verified)

| Layer | Actual implementation |
|---|---|
| Frontend | React 19, React Router 7, Vite 8, Tailwind 4, Recharts 3, KaTeX, motion, qrcode.react. A single SPA with a 2.27 MB JS chunk. |
| Backend | One Express 4 process (`server.ts`, 930 lines) plus `server/academicRoutes.ts`, `academicStore.ts` (1,617 lines), `classroomStore.ts`, `gemini.ts` and `academicGemini.ts`. |
| Academic persistence | **A local JSON file** (`.conceptlens_academic_state.json`), rewritten in full on every change. Credentials are held in memory. **Not Firestore.** |
| Live quiz persistence | **In-process memory** (Maps), with SSE push and polling fallback. Firestore mirroring exists only for Google-signed-in teachers and is never read back. |
| Auth | A custom HMAC token (one key, 12 h TTL) for demo professors, students and quiz participants. Firebase ID tokens are verified manually (RS256 against Google certificates, plus aud/iss/exp checks — correctly implemented). **No Firebase Admin SDK.** |
| Firestore | The rules are well written: deny-by-default, owner binding, key allow-lists. But the course, grade and enrolment rules **protect nothing**, because academic data never goes to Firestore (CL-42). |
| Storage | Not used. There is no `storage.rules`. |
| AI | `@google/genai`, server-side only. The key is never sent to the client (CODE). |
| Tests | 4 unit-test files (15 tests, all passing). No route, integration or authorisation tests. No `test` script. |
| Deployment | **No deployment config**: no Dockerfile, firebase.json or Cloud Run settings. `start` runs `node server.ts` directly. |

**Is the database course-centric?** The data model is genuinely course-centric. Courses own enrolments, assessments, grades, rubrics, evaluations and interventions. But quiz sessions aren't children of courses: there is only a loose list of session IDs on the course (CL-25).

**Maintainability:**
- The code is readable and well typed (`tsc` passes with 0 errors). Domain types in `src/types/academic.ts` are thoughtful.
- The outcome engine and the misconception engine are separate, well-scoped modules.
- Problems: there are two teacher UIs (the professor portal and the legacy TeacherDashboardPage), `TeacherSessionsView.tsx` is dead code (737 lines), the career module is still bundled, and the store functions have no schema layer.

---

## 4. Feature verification matrix

Status categories follow the specification. "Implemented but unverified" means the code exists and looks coherent, but wasn't run.

| Feature | Requirement | Status | Source files | Verification | Result | Defects | Sev | Action |
|---|---|---|---|---|---|---|---|---|
| Professor login | Secure professor auth | **Broken (security)** | academicRoutes.ts:157; server.ts:93-130 | LIVE | Works, but anyone gets a professor token | CL-02, CL-16 | P0 | FIX 4 |
| Student login | ID + password, ID alone insufficient | **Broken (security)** | academicStore.ts:91-245 | LIVE | ID alone is rejected ✅; shared, published password ❌ | CL-01, CL-44 | P0 | FIX 2 |
| Course creation (manual) | Persistent course | Partially implemented | CourseCreatorModal.tsx; academicStore.ts:434 | CODE + LIVE (API) | Created; defaults invent values | CL-34, CL-37 | P2 | — |
| Syllabus AI extraction | Real document processing, no fabrication | Implemented but unverified | academicGemini.ts; CourseCreatorModal.tsx | CODE; **BLOCKED** | Genuinely sends the PDF/DOCX; no mock fallback ✅; no provenance; probable bad model ID | CL-18, CL-22, CL-33, CL-34 | P1 | FIX 8 |
| MGT 440 reference data | Verbatim CLOs/PLOs/matrix | Partially implemented | mgt440Demo.ts | CODE vs PDF | 8 CLOs, 9 PLOs and the full matrix match the PDF exactly ✅; topics and objectives paraphrased or invented; flagged conflicts silently resolved | CL-35 | P2 | Label |
| Common vs Management PLO IDs | Kept distinct | **Verified working** | types/academic.ts; mgt440Demo.ts | CODE + unit test | `COMMON_PLOx` / `MANAGEMENT_PLOx` | — | — | — |
| Syllabus inconsistencies | Flagged, not resolved | Partially implemented | mgt440Demo.ts:168-196 | CODE vs PDF | The 3 spec issues are flagged ✅; the demo assessments resolve them silently; 3 further source issues unflagged | CL-35 | P2 | Label |
| Teaching progression | Planned vs completed, non-invasive | Implemented but unverified (UI) | TeachingProgressTab.tsx | CODE + LIVE (dashboard) | Wired; "completion not recorded" wording ✅ | — | — | — |
| Student roster / enrolment | Manual, XLSX/CSV, duplicates | Implemented but unverified | StudentsTab.tsx; academicStore.ts:534-600 | CODE | Duplicate enrolment blocked ✅; identity reuse leaks across professors | CL-15 | P1 | Post |
| Exam upload + AI mapping | Extract, suggest, professor approves | Implemented but unverified | AssessmentsTab.tsx; academicGemini.ts | CODE; **BLOCKED** | Only approved mappings count ✅; re-upload orphans grades; gap analysis is free AI text | CL-13, CL-23 | P1 | FIX 10 |
| Manual exercise definition | Professor defines exercises | **Missing** | AssessmentsTab.tsx:310-319 | CODE | Always one 10-mark exercise | CL-13 | P1 | FIX 10 |
| Exercise-level gradebook | Manual entry, statuses, totals | Partially implemented | AssessmentsTab.tsx; academicStore.ts:816-905 | LIVE (API) | Over-max rejected ✅; zero vs missing distinct ✅; partial commit ❌; invalid status accepted ❌ | CL-10, CL-11 | P1 | FIX 9 |
| XLSX/CSV grade import + template | Validated import | **Partially implemented** | academicStore.ts:643, 1040-1270 | CODE + library re-run + Codex store tests | XLSX text IDs, decimals and zero vs blank handled ✅ (Codex); **CSV strips leading zeros** ❌; stale preview overwrites ❌; duplicate columns ❌ | CL-30, CL-53, CL-54, CL-58 | P1 | FIX 13 |
| Draft vs published grades | Students see only released | **Verified working** for students; **broken** for official figures | academicStore.ts:1453-1547; 1350 | LIVE | Student sees only published ✅; professor and export count drafts as official ❌ | CL-07, CL-31 | P1 | FIX 6 |
| Grade revisions | Audit trail | Verified working (partial) | academicStore.ts:876-893 | LIVE | Revisions logged ✅; cross-course writes log to the attacker's course | CL-03 | P0 | FIX 3 |
| Outcome mapping methodology | No double counting, no fabricated splits | Partially implemented | outcomeEngine.ts:236-325; AssessmentsTab.tsx:405 | CODE | Sum ≤ max guard ✅ (bypassable with negatives); checkmark → 100% weight; proportional split not labelled as an estimate | CL-11, CL-12 | P1 | FIX 9, 10 |
| Outcome calculation engine | Deterministic latest/cumulative | **Verified working** | outcomeEngine.ts | LIVE (independent recompute) + unit tests | Exact match for CLO1/2/3/5; 40/80/60/80/+40 ✅ | CL-28, CL-49 | P2 | — |
| Cohort attainment | Threshold/target, transparent denominators | **Verified working** (arithmetic) | outcomeEngine.ts:520-680; LearningOutcomesTab.tsx | LIVE + CODE | Denominator shown ✅; missing ≠ failure ✅; group fan-out and draft inclusion distort it | CL-07, CL-08 | P1 | FIX 6 |
| SO/PLO treatment | No averaged PLO attainment | **Verified working** | outcomeEngine.ts:706-768 | CODE + LIVE (export) | Alignment and evidence only, with a "methodology not configured" banner ✅ | — | — | — |
| Formative vs summative separation | Quizzes don't change grades | **Verified working** | outcomeEngine.ts; classroomStore.ts | CODE | No data path from quizzes to grades ✅ (the toggle is decorative) | CL-29 | P3 | — |
| Live quiz: create/publish/collect | Real-time, multi-device | **Verified working** (single instance) | classroomStore.ts; server.ts:499-589 | LIVE (3 participants, 2 SSE clients) | Real responses, real push, answer key hidden ✅ | CL-06, CL-27 | P1 | FIX 5 |
| Live quiz: QR / code / link | Three join paths | Implemented; code join verified | StudentJoinPage.tsx; LiveClassroomPanel.tsx | LIVE (code), CODE (QR, link) | `/join/:code` pre-fills but doesn't auto-join | CL-50 | P3 | — |
| DEMO26 quick-join | Usable demo | **Broken** | classroomStore.ts:405-424 | LIVE | 403 for every professor token | CL-24 | P1 | FIX 7 |
| Course-linked quiz / verified student identity | Child of course, identity-linked | **Mocked or simulated** | ProfessorPortalPage.tsx:260-275 | CODE + LIVE | Launches the math preset; guests only | CL-25 | P1 | FIX 7 / Post |
| AI distractors + misconceptions | Professor reviews AI distractors | **Broken** | AssessmentCreatorPanel.tsx:228; gemini.ts:269 | CODE; BLOCKED | Response shape mismatch | CL-19 | P1 | FIX 8 |
| Misconception engine | Preliminary vs repeated evidence | **Verified working** | misconceptionEngine.ts | Unit tests + LIVE analytics | Non-diagnostic distractors allowed; correct answers count as counterevidence ✅ | CL-26 | P2 | — |
| Paper marks ≠ misconceptions | No inference from low marks | **Verified working** | academicStore.ts:1549-1572 | CODE | Labelled "performance gap" ✅ | — | — | — |
| Project rubrics | Criteria, levels, CLO mapping, individual/group, comments | Partially implemented | AssessmentsTab.tsx:1180-1260; academicStore.ts:1278-1331 | CODE + LIVE (data) | Group only; midpoint marks; no comments; AI rubric auto-approved; illustrative label ✅ | CL-08, CL-09, CL-14, CL-21 | P1 | §3 |
| Academic reports: on-screen | Visual report | Implemented but unverified (UI) | ReportsTab.tsx | CODE | 0% plotted for missing evidence | CL-32 | P2 | — |
| Academic reports: Excel export | Agrees with DB | **Verified working** (agrees with DB) | academicStore.ts:1350-1410 | LIVE | Matches the DB, including drafts and tampered data | CL-07 | P1 | FIX 6 |
| Academic reports: AI commentary | Grounded, aggregate only | **Broken** | ReportsTab.tsx:48, 694 | CODE; BLOCKED | Crashes the tab when rendered | CL-20 | P1 | FIX 8 |
| Academic reports: PDF | Export | Implemented but unverified | `window.print()` | CODE | Browser print only | — | — | — |
| Student dashboard | Released results, CLO latest/cumulative, gaps | **Verified working** (API) | StudentPortalPage.tsx; academicStore.ts:1488-1617 | LIVE (API) | Own data only, published only ✅; partial totals misleading | CL-28, CL-44 | P2 | — |
| Course grades | Kept separate from outcomes | **Missing** | SyllabusTab.tsx:333 | CODE | Weights are display-only | CL-43 | P2 | Post |
| Persistence | Durable, survives refresh/restart | Partially implemented | academicStore.ts:75-171 | LIVE (local restart) | Survives a local restart; not durable on Cloud Run; non-atomic | CL-05 | P0 | FIX 5 |
| Career Orientation | Disabled | Partially implemented (UI only) | features.ts; server.ts:727-899; StudentJoinPage.tsx:201 | LIVE | API still live; link visible | CL-38 | P2 | FIX 12 |
| Deferred features | Not implemented | **Intentionally deferred** ✅ | — | CODE | No tutoring, exam generation, auto-grading or admin portals | — | — | — |
| Deployment | Publicly deployable | **Blocked by external configuration** | — | — | No deploy config; npm install fails | CL-39 | P2 | FIX 11 |
| Mobile join flow | Usable on phones | **Verified working** (375 px) | StudentJoinPage.tsx | LIVE | No overflow, labelled inputs ✅; 2.27 MB bundle | CL-48 | P3 | — |

---

## 5. Functional testing results (summary)

See TEST_RESULTS.md for exact commands and outputs.

- **Static checks:**
  - Typecheck passes (0 errors). Rules lint passes. 15 of 15 unit tests pass.
  - The build passes only when `react-is` is present. A plain `npm install` fails with ERESOLVE, so the project is reproducible only with Bun, which isn't documented.
- **API workflows exercised live:**
  - Professor and student login, course listing and detail.
  - Grade edits, validation and publishing state.
  - Student workspace, xlsx export, restart behaviour.
  - Quiz join, activation, answers, SSE and analytics.
- **Browser:** the professor portal, Learning Outcomes tab and mobile join page render with live data.
- **Not exercised:** UI-driven XLSX import, the gradebook UI, print/PDF output, real phones, Google sign-in, and anything that needs Gemini.

## 6. Academic calculation verification

**Independent recalculation (LIVE, TEST_RESULTS §4):**
- CLO1, CLO2, CLO3 and CLO5 matched exactly on all 5 figures each: n, meeting cumulative, cumulative %, meeting latest, latest %.

**Specification examples:**
- **Single student (Nadia, CLO2: 4/10 then 8/10):** 40% then 80%; cumulative 60%; latest 80%; +40 pp; latest meets 70%, cumulative doesn't ✅ (LIVE data + unit test).
- **Cohort (21 of 30 meeting the threshold):** 70%, "Below target" against a 75% target ✅ (hand-trace of the code).
- **Unequal maximum marks (4/10 then 18/20):** cumulative is 73.3% (points-weighted), not the 65% a simple mean of 40% and 90% would give ✅ (hand-trace).
- **Missing evidence vs zero:** missing is excluded rather than counted as a failure; zero is included as 0 ✅.
- **Withdrawn students:** excluded from the denominator and counted separately ✅.

**Discrepancies:**
1. **CL-07, P1, LIVE: draft evidence is treated as official.** CLO4 and CLO8 show 100% "target met" from a draft group rubric (4 of 23 students). CLO6 and CLO7 are each raised by one student, from 86.4% to 90.9%.
2. **CL-08: one group mark becomes independent evidence for every member.** A single group mark gives every member full individual evidence.
3. **CL-09: rubric levels store invented marks.** Each level saves its midpoint rather than a mark the professor entered.
4. **CL-12: ticking a mapping gives it all the marks.** One checkmark allocates the item's full marks, with a default of 10 when the item has no maximum.
5. **CL-28: absent items shrink the maximum without warning.** Absent items drop out of the total's maximum. Example: 18/25 shown as 72% on a 50-mark test.
6. **CL-41: there are no historical snapshots.** Changing a mapping or maximum retroactively changes published attainment.
7. **CL-29: one methodology is labelled but not actually applied.** "Assessment-weighted" mode is labelled in the report but silently falls back to points-weighted.

**Gemini never computes grades or attainment ✅.** All official numbers come from `outcomeEngine.ts`.

## 7. Security review

**Confirmed critical (LIVE):** CL-01, CL-02, CL-03, CL-04. Full reproduction steps are in BUG_REGISTER.md.

**High (CODE):**
- Cross-course rubric and evaluation hijack (CL-14).
- Identity reuse across professors (CL-15).
- Any Google account is treated as a professor (CL-16).
- Question-bank overwrite (CL-17).
- AI cost abuse through freely issued tokens (BUG_REGISTER CL-02 and CL-36).

**Controls verified as correct:**
- HMAC tokens are compared timing-safely, and expiry is checked.
- Role separation between professor, student-account and quiz tokens holds: a student token is rejected on professor routes (LIVE).
- Firebase ID tokens are fully signature-verified.
- Passwords are hashed with scrypt and a salt.
- Student routes take identity from the token only. They show no peer data and no drafts (LIVE).
- The quiz answer key is withheld until release (LIVE). Duplicate submissions are idempotent.
- KaTeX runs with `trust:false`. There is no XSS sink besides it.
- The JSON body limit is 1 MB and the upload limit is 10 MB.
- The Firestore rules are well formed (though unused for academic data).

**Credentials:**
- No real service-account keys, Gemini keys or private keys were found.
- `firebase-applet-config.json` contains a Firebase **web** API key (`AIza…`). It is public by design, but the project and database IDs it reveals let anyone target that Firebase project. Make sure the Firebase API key restrictions and the Firestore rules (which are good) are what protect it.
- Synthetic demo passwords are hard-coded in `src/data/mgt440Demo.ts:15-17`. That is acceptable for demo-only accounts, but they leak via CL-01 and CL-04.

**Admin SDK:** not used. Server-side authorisation is entirely hand-written in `canProfessorMutateCourse` and related functions. That is where CL-02 and CL-03 live.

## 8. Data integrity review

| Scenario | Behaviour | Evidence |
|---|---|---|
| Duplicate student IDs / enrolments | Duplicate enrolment blocked ✅; the same ID across professors reuses one identity ❌ | CODE (CL-15) |
| Duplicate grades | Impossible: grades are keyed `assessment::student` ✅ | CODE |
| Duplicate live responses | Deterministic ID; re-attempts recorded as `att-2` and analytics deduplicates ✅ | LIVE |
| Missing grades | Distinct from zero ✅ | CODE + LIVE |
| Grade revisions | Logged with previous and new values ✅; partial commit on error ❌ | LIVE (CL-10) |
| Assessment revisions | Version bumped, but not compared with grades; items replaced and grades orphaned ❌ | CODE (CL-13, CL-41) |
| Syllabus revisions | No workflow; CLOs read-only after creation | CODE |
| Deleted assessments | No delete route exists | CODE |
| Changing outcome mappings | Retroactively changes published results; no snapshot | CODE (CL-41) |
| Multiple course sections | Sections are separate course records ✅ | CODE |
| Withdrawn students | Excluded and counted ✅; lose access to released results | CODE (CL-44) |
| Group projects | Group score copied to every member | CODE (CL-08) |
| Refresh / restart | Academic data survives a local restart ✅; all sessions and quizzes lost ❌ | LIVE (CL-05, CL-06) |
| Traceability | Each CLO figure is traceable to items, mappings and grades ✅ (`evidenceItems`); not traceable once a mapping changes | LIVE + CODE |

## 9. AI integration review

| Check | Result |
|---|---|
| Calls are server-side; key protected | ✅ CODE |
| Uploaded documents actually processed | ✅ PDF sent as inline data, DOCX through mammoth; no hard-coded fallback (CODE) |
| Structured output validated | ❌ Only a `JSON.parse` cast (CL-33) |
| Failed or unavailable AI handled | ✅ Without a key: a clear 500, and the rest of the app works (LIVE) |
| Timeouts / retries | 60 s × 2 (academic), 28 s × 3 (classroom); retries even on non-transient errors (CL-33) |
| Untrusted document treatment | Prompt-level delimiter only, and it can be escaped; output IDs are allow-listed ✅ (CL-33) |
| Professor approval required | Exam mappings ✅; rubric auto-approved ❌ (CL-21); syllabus alignments bulk-approved ❌ (CL-22) |
| Numbers deterministic | ✅ |
| No fabrication of missing info | ❌ Several invented defaults (CL-34) |
| Report commentary grounding | Aggregate-only input ✅; the output isn't checked against the inputs; the client crashes on render (CL-20) |
| Default model ID | `gemini-4-hydrogen`, likely invalid (CL-18), unverified |

**On the Claude API key you offered:** the application is hard-wired to Google's `@google/genai` SDK. Using a Claude key would mean adding a provider adapter in `server/gemini.ts` and `server/academicGemini.ts`. That is a code change, which needs your approval and is outside this audit's no-modification rule. All live AI behaviour therefore remains **BLOCKED** and unverified.

## 10. UI/UX review

- The UI is polished and consistent. The mobile join flow fits a 375 px screen with no overflow (LIVE).
- The professor dashboard shows denominators and evidence counts, which is good practice.
- Honest wording is used in several places: "Completion not recorded", the "Illustrative Demo" rubric label, and the PLO "methodology not configured" banner.
- Problems:
  - Draft evidence is unlabelled (CL-07).
  - Missing evidence is charted as 0% (CL-32).
  - There is a non-functional locale switcher (CL-47).
  - Several save failures are silent (CL-50).
  - The join page links to the paused Career module (CL-38).
  - The "Use DEMO26" shortcut leads into a session nobody can start (CL-24).
  - The 2.27 MB bundle will load slowly on judges' mobile data (CL-48).

## 11. Deployment readiness

**Not ready.**
- There is no deployment configuration.
- `npm install` fails, and Bun isn't documented as required.
- The Gemini prompt files are shipped publicly (CL-40).
- `SESSION_SECRET` is undocumented.
- The JSON store isn't safe on Cloud Run.
- Whether the AI Studio / Cloud Run deployment sets `NODE_ENV=production` couldn't be verified. If it doesn't, CL-04 exposes the full database on the public URL.

**Minimum before a public demo:** FIX_PLAN §1 (steps 1–5), plus a single-instance Cloud Run deployment with `NODE_ENV=production` and `SESSION_SECRET` set.

## 12. Identified defects

There are 59 issues in total after reconciliation with the Codex audit: **5 P0, 25 P1, 19 P2, 10 P3**. The original Claude audit found 52 (5 / 20 / 19 / 8). The full register, with reproduction steps, is in BUG_REGISTER.md.

## 13. Remaining blockers

- **No Gemini key.** Every AI path is unverified (syllabus, exam, rubric, commentary, distractors).
- **No deployment config or Cloud Run access.** Deployed behaviour is untested.
- **No emulator** (your choice). Firestore rule enforcement is reviewed but not executed. Firestore doesn't protect academic data anyway.
- **No real phones or multi-instance environment.** Real-time behaviour is verified only on a single local process with HTTP clients.
- **The official university methodology for attainment and PLO aggregation is unconfirmed**, as the brief notes. Thresholds remain demonstration values.

## 14. Recommendations

1. Don't expose any build publicly until FIX_PLAN §1 is done. The four P0s need little code (roughly 3–4 hours in total).
2. Present dashboard figures as published-only by default before showing them to judges (CL-07). It is the most visible academic-honesty problem.
3. Fix DEMO26 and replace the math preset with an MGT 440 quiz. The live quiz is the strongest working feature, so it should be the demo's centrepiece.
4. Verify AI with a test Gemini key after fixing CL-18, CL-19 and CL-20. Until then, demo the manual and seeded paths.
5. Treat IMPLEMENTATION_STATUS.md as unreliable and replace it with this audit's feature matrix.
6. After the hackathon, move to a real database with server-side authorisation and real student identity before any real student data is entered.

---

## Final assessment and readiness ratings

These ratings are qualitative. The brief forbids percentages for untested features, so none are given.

| Dimension | Rating | Evidence |
|---|---|---|
| **Hackathon demonstration readiness** | **Low → Medium after FIX_PLAN §1–2** | Core flows render and work (LIVE). But anonymous visitors can corrupt the shared demo (CL-02, CL-03), DEMO26 is dead (CL-24), a restart logs everyone out (CL-06), and the AI features are broken or unverified (CL-18 to CL-20). |
| **Academic correctness** | **Medium** | The engine arithmetic was independently verified (exact match). What gets presented is distorted by draft inclusion (CL-07), group fan-out (CL-08), midpoint marks (CL-09) and checkmark weights (CL-12). PLO handling is correct. |
| **Functional completeness** | **Medium** | Most workflows exist and are wired to real endpoints. Missing pieces: manual exercise editing (CL-13), course grades (CL-43), mapping provenance (CL-22), course-linked identity-verified quizzes (CL-25), deterministic gap analysis (CL-23). |
| **Security** | **Low (critical)** | Four P0s reproduced live: an anonymous route to grade modification, a published shared password, cross-course overwrite, and the database served in dev mode. |
| **Maintainability** | **Medium** | TypeScript is clean, the domain types and engines are well structured, and the unit tests are meaningful. But there is no schema layer, two teacher UIs, dead code, a 1,600-line store, a non-reproducible install and inaccurate docs. |
| **Production readiness** | **Not ready** | Non-durable JSON storage, a regenerated signing secret, no deployment config, no real identity, and no authorisation tests. It remains a demonstration prototype and isn't suitable for real student data. |
