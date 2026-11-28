# ConceptLens — Bug Register

Severity: **P0** critical · **P1** high · **P2** medium · **P3** low.

Verification labels:
- **LIVE**: reproduced against the locally running app (see TEST_RESULTS.md).
- **CODE**: confirmed by reading the source.
- **CODE\***: reported by an independent read-only review pass and spot-checked, but not executed.

Complexity: S (under 1 h), M (1–4 h), L (more than 4 h).
"Demo" means the defect blocks or endangers the live hackathon demonstration.

---

## Summary

| ID | Sev | Title | Verified | Demo |
|---|---|---|---|---|
| CL-01 | P0 | Shared student password, publicly disclosed by API | LIVE | Yes |
| CL-02 | P0 | Anonymous users get professor tokens that can edit and publish grades | LIVE | Yes |
| CL-03 | P0 | Cross-course assessment overwrite (IDOR) | LIVE | Yes |
| CL-04 | P0 | Dev server serves the entire grade database and source code without auth | LIVE | Yes |
| CL-05 | P0 | Academic data in a non-durable, non-atomic local JSON file | CODE + LIVE (local) | Yes |
| CL-06 | P1 | Token signing secret regenerated per boot/instance | LIVE | Yes |
| CL-07 | P1 | Draft (unpublished) rubric evidence drives dashboard and official export | LIVE | Yes |
| CL-08 | P1 | One group score counted as N individual attainments | CODE | No |
| CL-09 | P1 | Rubric marks fabricated as level midpoints; no server validation | CODE | No |
| CL-10 | P1 | Grade batch partially commits and still returns an error | LIVE | No |
| CL-11 | P1 | Grade, assessment and course payloads not schema-validated | LIVE (status) + CODE | No |
| CL-12 | P1 | Alignment checkmark converted to full-mark numeric weight | CODE | No |
| CL-13 | P1 | Exam re-analysis orphans grades; no manual exercise editor | CODE | Partly |
| CL-14 | P1 | Rubric and rubric-evaluation cross-course hijack; evaluation ID collisions | CODE\* | No |
| CL-15 | P1 | Enrolment reuses and leaks student identities across professors | CODE\* | No |
| CL-16 | P1 | Any Google account is a professor (no role check) | CODE | No |
| CL-17 | P1 | Global question bank can be overwritten; foreign answer keys reusable | CODE\* | No |
| CL-18 | P1 | Default Gemini model ID `gemini-4-hydrogen` probably invalid | CODE (unverifiable offline) | Yes (AI) |
| CL-19 | P1 | AI distractor generation always fails (response shape mismatch) | CODE | Yes (AI) |
| CL-20 | P1 | AI report commentary crashes the Reports tab (schema mismatch) | CODE | Yes (AI) |
| CL-21 | P1 | AI-extracted rubric auto-approved by the client; missing marks invented | CODE | No |
| CL-22 | P1 | No provenance for source-explicit vs AI-suggested mappings; approval not enforced server-side | CODE | No |
| CL-23 | P1 | Exam coverage-gap analysis is unconstrained AI text | CODE | No |
| CL-24 | P1 | Advertised DEMO26 quiz can't be started by anyone | LIVE | Yes |
| CL-25 | P1 | Course "live quiz" is an unrelated math preset, not course-linked; no verified student identities | CODE + LIVE | Yes |
| CL-26 | P2 | Verification questions can falsely "target" a misconception | CODE\* | No |
| CL-27 | P2 | Unauthenticated presentation endpoint leaks live misconception counts | LIVE | No |
| CL-28 | P2 | Absent policy inconsistent; partial totals look like full percentages | CODE | No |
| CL-29 | P2 | Assessment-weighted mode and some policy fields have no effect | CODE | No |
| CL-30 | **P1** (raised from P2 after Codex CX-006) | Grade import maps columns by prefix; duplicate columns make preview and commit disagree; reads formatted values | CODE\* + Codex reproduced | No |
| CL-31 | P2 | Publishing bypassable through assessment upsert (no publish audit) | LIVE (via CL-03) + CODE | No |
| CL-32 | P2 | Report charts plot "no evidence" as 0% | CODE\* | No |
| CL-33 | P2 | AI output not validated at runtime; blind retries; escapable prompt delimiter | CODE | No |
| CL-34 | P2 | Extraction and course creation invent defaults for missing information | CODE | No |
| CL-35 | P2 | Demo data silently resolves flagged syllabus conflicts; provenance overstated | CODE vs PDF | No |
| CL-36 | P2 | Uploads parsed before auth; vulnerable SheetJS version; weak file filter | LIVE (ordering) + CODE | No |
| CL-37 | P2 | Course PATCH mass assignment | CODE | No |
| CL-38 | P2 | Career Orientation still live on server and linked from the join page | LIVE | No |
| CL-39 | P2 | Install/build not reproducible with npm; deployment config missing | LIVE | Yes (deploy) |
| CL-40 | P2 | Gemini prompts and syllabus shipped in public/ and dist/ | LIVE | No |
| CL-41 | **P1** (raised from P2 after Codex CX-002) | No historical snapshots; mapping/max changes rewrite published attainment | CODE + Codex reproduced | No |
| CL-42 | P2 | Two sources of truth (Firestore vs JSON); Firestore academic rules unused | CODE | No |
| CL-43 | P2 | No course-grade calculation; grading weights display-only | CODE | No |
| CL-44 | P2 | Withdrawn student loses access to released results; login not persistent | CODE | No |
| CL-45 | P3 | Documentation claims inaccurate | CODE + LIVE | No |
| CL-46 | P3 | Raw error leakage, no security headers, unpruned rate-limit map | CODE | No |
| CL-47 | P3 | Locale switcher is a placeholder | CODE\* | No |
| CL-48 | P3 | Dead/duplicated code; 2.27 MB single bundle | LIVE (bundle) + CODE | No |
| CL-49 | P3 | Rounding displays 70% for values that fail the 70% threshold | CODE | No |
| CL-50 | P3 | Accessibility gaps (unlabelled code input, matrix aria state) | CODE\* | No |
| CL-51 | P3 | Draft assessment names/IDs exposed in student schedule | LIVE | No |
| CL-52 | P3 | Teacher SSE handler parses wrong message shape (extra fetches) | CODE\* | No |
| CL-53 | P1 | CSV import corrupts student IDs with leading zeros (grades and roster) | RE-VERIFIED (library run) + CODE; found by Codex CX-005 | Yes, if CSV import is demonstrated |
| CL-54 | P1 | Stale import preview silently overwrites newer grades | CODE; Codex reproduced (CX-003) | No |
| CL-55 | P1 | A single exercise score is split across CLOs and labelled "direct" | CODE; Codex reproduced (CX-001) | No |
| CL-56 | P2 | Rubric-only assessments have no total; criterion weights ignored | CODE; Codex reproduced (CX-009) | No |
| CL-57 | P3 | Engine clamps out-of-range stored marks; duplicate grade rows are order-dependent | Codex reproduced at engine level (CX-007/008) | No |
| CL-58 | P2 | Import accepts cached formulas and mismatched printed maxima; reads only the first sheet | Codex reproduced (CX-014) | No |
| CL-59 | P3 | Excel student matrix exports latest values only (no cumulative) | Codex source-confirmed (CX-017) | No |

**Totals after reconciliation with Codex (see AUDIT_RECONCILIATION.md):** 59 issues: 5 P0, 25 P1, 19 P2, 10 P3. Codex CX-011 (formal exam solver) was rejected as out of scope.

---

## Details

### CL-01 · P0 · Shared student password, publicly disclosed
- **Affected:** Student authentication; confidentiality of every student's grades.
- **Where:**
  - `server/academicRoutes.ts:151` returns `demoStudentDefaultPasswordHint`.
  - `server/academicStore.ts:94-97, 125-127, 148-150, 561`: `ensureStudentCredential(..., DEMO_STUDENT_PASSWORD)` is applied to every seeded, loaded **and newly enrolled** student.
  - `src/data/mgt440Demo.ts:15` defines the constant.
  - `StudentPortalPage.tsx:160` pre-fills it.
- **Reproduce:**
  1. `GET /api/auth/providers` and read the hint.
  2. `POST /api/auth/student/login {studentId:"002026007", password:<hint>}`. You get a token (LIVE 5.1–5.2).
- **Expected:** A unique per-student credential or SSO, and no secret in public responses.
- **Actual:** One global password, published by an unauthenticated endpoint. It is also given to real students a professor enrols. Hashes live only in memory, and there is no change or reset route.
- **Fix:** Remove the hint from the response. Give a random password (or invite code) only to synthetic demo students, and never default it for real enrolments. Persist the hashes.
- **Complexity:** S for the hint; M for per-student codes.
- **Demo:** Yes. A judge could open any student's results.

### CL-02 · P0 · Anonymous professor tokens with write access
- **Affected:** Grade integrity, the demo course, all demo-professor courses.
- **Where:**
  - `academicRoutes.ts:159-161` issues `oneClickDemo` professor tokens with no credentials.
  - `server.ts:242-252` lets `/api/demo/bootstrap` mint `demo_teacher` tokens.
  - `academicStore.ts:318-334`: `canProfessorMutateCourse` allows `DEMO_PROFESSOR_UID` and any `demo-teacher-*`.
  - `academicStore.ts:323` grants any authenticated professor read access to the demo course, whoever the caller is.
- **Reproduce:**
  1. `POST /api/demo/bootstrap {}` to get a token.
  2. `POST /api/academic/courses/course-uls-mgt440-fall2026/assessments/mgt440-test1/grades` with a changed mark. It returns 200 and the published grade changes (LIVE 5.8).
- **Expected:** Demo visitors get either read-only access or an isolated copy of the course.
- **Actual:** Every visitor can rewrite and publish the shared course's grades, and changes persist for everyone.
- **Fix:** Gate one-click and bootstrap professor tokens behind `DEMO_MODE`. Make the demo course read-only for anonymous tokens, or clone it per visitor. Add a `POST /demo/reset`. Delete line 323.
- **Complexity:** M.
- **Demo:** Yes. Judges acting at the same time will overwrite each other.

### CL-03 · P0 · Cross-course assessment overwrite (IDOR)
- **Affected:** Assessments, published grades, CLO attainment, audit trail.
- **Where:** `academicStore.ts:764-778`. `existing = academicState.assessments[params.assessment.id]` is merged with no check that `existing.courseId === params.courseId`. The audit entry is written to the caller's course (`:805`).
- **Reproduce:**
  1. A second anonymous token creates its own course.
  2. It POSTs `{id:"mgt440-test2", name:"HIJACKED", items:[], releaseStatus:"published"}` to `/api/academic/courses/<own>/assessments`.
  3. Result: 201. The victim's Test 2 is renamed and its exercises wiped. Students see it at once, and the exported CLO2 cohort attainment changes from 47.8% to 36.4% (LIVE 5.12).
- **Expected:** 404 or 403 for an assessment outside the caller's course.
- **Actual:** Any professor (and anyone, via CL-02/CL-16) can rewrite any course's assessment. Assessment IDs leak to students (CL-51) and are predictable (`ass-${Date.now()}-${idx}`).
- **Fix:** `if (existing && existing.courseId !== course.id) return {ok:false}`. Generate IDs on the server. Use an allow-list for editable fields.
- **Complexity:** S.
- **Demo:** Yes.

### CL-04 · P0 · Dev server exposes the grade database and source
- **Affected:** Confidentiality of all academic records.
- **Where:**
  - `server.ts:58` sets `IS_PROD = NODE_ENV==='production'`.
  - `server.ts:901-907` mounts Vite middleware over the **project root** in dev.
  - `package.json` `dev` runs `tsx server.ts` without setting `NODE_ENV`.
  - `server.ts:922` binds `0.0.0.0`.
- **Reproduce:** `GET /.conceptlens_academic_state.json` returns 200 with the whole database (108 kB: names, emails, grades). `GET /server/academicStore.ts` also returns 200 (LIVE 5.13–5.14).
- **Expected:** Only built client assets are served, never data or server files.
- **Actual:** In dev mode, the default way to run the app (and probably how AI Studio previews it), everything in the project root is downloadable. Because the server binds to `0.0.0.0`, anyone on the same Wi-Fi network can reach it too.
- **Fix:**
  - Move the state file outside the served root, for example `/data/…` or `os.tmpdir()`, or set it through an env var.
  - Add `server.fs.deny` patterns for the state file and server sources.
  - Bind to `127.0.0.1` in dev.
  - Always deploy with `NODE_ENV=production` and a built `dist`.
- **Complexity:** S.
- **Demo:** Yes, if a dev-mode server is used anywhere judges can reach.

### CL-05 · P0 · Non-durable, non-atomic persistence
- **Affected:** All academic data.
- **Where:** `academicStore.ts:75` holds the path. `:144-163` falls back to the seed and **overwrites the file** on any parse error or a missing demo course. `:165-171` writes the whole state with `writeFileSync` and no temp-file-plus-rename. The audit log write adds a second full write per mutation (`:184`).
- **Reproduce:**
  - Locally the data survives a restart (LIVE section 7).
  - Truncate the file mid-write (simulate a crash) and restart: the seed replaces everything (CODE).
  - On Cloud Run the disk is ephemeral and per instance (CODE).
- **Expected:** Durable, shared, atomic storage.
- **Actual:** One crash or corrupt write erases every real course. Cloud Run restarts lose data. Multiple instances diverge. A failed disk write is also swallowed (`academicStore.ts:165-171`, `console.warn` only), so the caller still reports success and the change disappears on restart. Codex CX-016 found this, and I confirmed it in code.
- **Fix for the hackathon:**
  - Write to a temp file, then rename it.
  - On a parse error, back up the bad file and refuse to reseed.
  - Pin Cloud Run to `max-instances=1`.
  - Optionally store the file on a mounted volume.
- **Fix afterwards:** Move to Firestore (Admin SDK) or a relational database.
- **Complexity:** S for the hackathon fix; L for the database.
- **Demo:** Yes. A container restart during judging resets or loses data.

### CL-06 · P1 · Token signing secret regenerated per boot/instance
- **Where:** `server/classroomStore.ts:33`. `SESSION_SECRET` is missing from `.env.example`.
- **Reproduce:** Get a token, restart the server, call the API again: 401 (LIVE section 7).
- **Expected:** Tokens survive restarts and are valid across instances.
- **Actual:** Every restart logs out every professor and student and kills quiz memberships. With more than one instance, requests fail at random.
- **Fix:** Require `SESSION_SECRET` (fail fast if missing in production) and document it.
- **Complexity:** S.
- **Demo:** Yes.

### CL-07 · P1 · Draft evidence in professor analytics and official export
- **Where:**
  - `academicStore.ts:1350` calls `getCourseAnalytics(courseId, false)` for the export.
  - The professor dashboard also uses `publishedOnly=false`.
  - The draft rubric evaluation is in `mgt440Demo.ts:847, 1008-1035`.
- **Reproduce:** Open Learning Outcomes. CLO4 and CLO8 show "Cumulative target met, 100%" from 4 of 23 students, all from the **draft** Final Project. The xlsx export repeats this. The page never mentions "draft" (LIVE section 4).
- **Expected:** Draft evidence is either excluded from attainment status or clearly labelled as provisional.
- **Actual:** Unpublished evidence produces an official-looking "target met". CLO6 and CLO7 are also inflated (86.4% → 90.9%).
- **Fix:** Default the export and status to published-only. Add an "include draft (provisional)" toggle with a visible badge.
- **Complexity:** S–M.
- **Demo:** Yes. Shown on the main outcomes screen.

### CL-08 · P1 · Group score fanned out as individual evidence
- **Where:**
  - `src/lib/outcomeEngine.ts:191-196, 298-299` give every member the full group mark.
  - `:319-321` keeps the contribution only as a note.
  - `AssessmentsTab.tsx:492-494` hard-codes contribution to 100.
- **Expected:** Group evidence counted once per group, or adjusted by an explicit contribution factor, and reported separately.
- **Actual:** One judgement becomes N independent student attainments in the cohort numerator and denominator.
- **Fix:** Add a "group evidence" category kept out of individual cohort percentages by default, and make contribution editable.
- **Complexity:** M.
- **Demo:** No.

### CL-09 · P1 · Rubric marks fabricated as midpoints; no server validation
- **Where:** `AssessmentsTab.tsx:1243-1248` (`Math.round((min+max)/2)`) and `academicStore.ts:1307-1331` (no range, level, enrolment or version checks).
- **Expected:** The professor enters the criterion mark, and the server validates it against criterion and level bounds.
- **Actual:** "Developing 15–20" always stores 18. The server accepts any number.
- **Fix:** Add a numeric input constrained to the level range, plus server validation.
- **Complexity:** M.
- **Demo:** No.

### CL-10 · P1 · Partial commit on a failed grade batch
- **Where:** `academicStore.ts:845-898`. Grades are mutated in the loop, and the function returns `{ok:false}` at the first invalid cell.
- **Reproduce:** Send a batch with student A valid and student B at 99/10. You get 400, yet A's mark changed (LIVE 5.10). The half-applied change is persisted by the next write.
- **Expected:** All or nothing.
- **Fix:** Validate every update first, then apply in a second pass.
- **Complexity:** S.
- **Demo:** No.

### CL-11 · P1 · Missing schema validation on academic writes
- **Where:**
  - Grade status is not checked against the enum (`academicStore.ts:851-873`). LIVE: `bogus_status` was persisted.
  - Negative or string `allocatedMaxMarks` pass `validateItemMappingAllocation` (`outcomeEngine.ts:36`). For example, allocations of 10, 10 and −10 on a 10-mark item pass, and the engine then credits two CLOs in full (CODE).
  - Assessment, rubric and course bodies are passed through raw (`academicRoutes.ts:270-311, 483-488`).
- **Fix:** Use zod `.strict()` schemas for every academic write. Allocations must be finite and greater than 0. Status must be in the enum.
- **Complexity:** M.
- **Demo:** No.

### CL-12 · P1 · Checkmark converted to a full-mark weight
- **Where:** `AssessmentsTab.tsx:405-423`. A manual tick allocates `(item.maxMarks ?? 10) - currentAllocated` and marks it `direct`.
- **Expected:** An explicit marks allocation that the professor approves.
- **Actual:** The first tick takes 100% of the marks, so a second CLO can never be added. A missing maximum becomes 10.
- **Fix:** Show an allocation input on approval. Refuse to map when the maximum is null.
- **Complexity:** S–M.
- **Demo:** No.

### CL-13 · P1 · Exam re-analysis orphans grades; no item editor
- **Where:**
  - `AssessmentsTab.tsx:357-372` replaces `items` with new IDs.
  - `:310-319` makes a manual assessment always one "Exercise 1 / 10 marks".
  - There is no delete-assessment route.
- **Expected:** Re-upload is blocked or migrated when grades exist. The professor can define exercises manually.
- **Actual:** Published marks silently disappear from analytics. Manual exam setup can't be completed without AI.
- **Fix:** Block item replacement when grades exist. Add a simple item editor (label, max marks, chapters) on the existing endpoint.
- **Complexity:** M.
- **Demo:** Partly. Manual assessment creation is unusable without a Gemini key.

### CL-14 · P1 · Rubric / evaluation cross-course hijack and ID collisions
- **Where:**
  - `academicStore.ts:1286-1295` lets `saveRubric` repoint any assessment's `rubricId`.
  - `:1315-1321` keys evaluations by a client ID.
  - `AssessmentsTab.tsx:483` builds IDs as `rub-eval-${groupName}`, so "Team Cedar" in two courses collide.
- **Fix:** Generate IDs on the server, and check `courseId` for the existing rubric, evaluation and assessment.
- **Complexity:** S.
- **Demo:** No.

### CL-15 · P1 · Student identity reused and leaked across professors
- **Where:** `academicStore.ts:552-568, 588`. Matching is on `institutionId` plus `studentId`, and `institutionId` defaults to the MGT 440 institution for every course (`academicRoutes.ts:252`). The response returns the existing profile.
- **Effect:** A professor can enrol guessed IDs and receive another professor's student names and emails. The student then sees that course.
- **Fix:** Don't return an existing profile. Require name/email confirmation. Scope identities to verified institutions.
- **Complexity:** M.
- **Demo:** No.

### CL-16 · P1 · Any Google account is a professor
- **Where:** `server.ts:103-110`. Any valid Firebase ID token gets professor rights. There is no role table or allow-list, and `email_verified` is not required.
- **Fix:** Add a server-side professor allow-list or custom claim, and require `email_verified`.
- **Complexity:** S–M.
- **Demo:** No.

### CL-17 · P1 · Global question bank overwrite
- **Where:** `classroomStore.ts:958-969` keys the bank by a client ID. `:338-342` resolves any `questionIds` with no owner check.
- **Effect:** A visitor can replace built-in demo questions (and their answer keys) for everyone, or reuse other teachers' questions.
- **Fix:** Generate IDs on the server and check ownership.
- **Complexity:** S.
- **Demo:** No.

### CL-18 · P1 · Default Gemini model ID probably invalid
- **Where:** `server/academicGemini.ts:20`, `server/gemini.ts:17`, `.env.example:8` (`gemini-4-hydrogen`).
- **Status:** Couldn't be verified offline or without a key. It doesn't match any Gemini model name known to the auditor.
- **Fix:** Use a documented model ID and surface model errors in `/api/health`.
- **Complexity:** S.
- **Demo:** Yes, if AI is demonstrated.

### CL-19 · P1 · AI distractor generation always fails
- **Where:** The server returns `{options, explanation, …}` (`server/gemini.ts:269-271`). The client maps `data.distractors` (`AssessmentCreatorPanel.tsx:228`).
- **Actual:** TypeError on every success. The core "AI-generated distractors" feature can't work.
- **Fix:** `data.options.filter(o => !o.isCorrect)`.
- **Complexity:** S.
- **Demo:** Yes (AI).

### CL-20 · P1 · AI report commentary crashes the Reports tab
- **Where:** The server schema (`academicGemini.ts:943-950, 1014-1028`) has no `keyStrengths`. The client uses `commentary.keyStrengths.map` (`ReportsTab.tsx:48, 694`).
- **Fix:** Align the client interface with the server schema.
- **Complexity:** S.
- **Demo:** Yes (AI).

### CL-21 · P1 · AI rubric auto-approved
- **Where:** The server returns `approvalStatus:'draft'` (`academicGemini.ts:934`). The client saves `approvalStatus:'approved'` (`AssessmentsTab.tsx:530`). A missing criterion maximum becomes 10 (`academicGemini.ts:911`).
- **Fix:** Save as a draft, add an explicit Approve action, and use null for missing maxima.
- **Complexity:** S.
- **Demo:** No.

### CL-22 · P1 · No mapping provenance; approval not enforced server-side
- **Where:**
  - `academicGemini.ts:231-242, 512-516`: every alignment becomes `ai_suggested`, with no source-explicit flag.
  - `CourseCreatorModal.tsx:180, 218`: a single checkbox bulk-approves everything.
  - `academicRoutes.ts:278-293`: the server stamps the syllabus `approved` unconditionally.
- **Expected:** Mappings printed in the syllabus are distinguished from AI inferences, and the professor approves each.
- **Fix:** Add `evidence: 'source_explicit'|'ai_inferred'` plus a source reference, render it, and require a server-side confirmation flag.
- **Complexity:** M.
- **Demo:** No.

### CL-23 · P1 · Coverage-gap analysis is AI free text
- **Where:** `academicGemini.ts:654-656, 741, 797-805`. `academicRoutes.ts:515-518` defaults the intended CLOs to all of them.
- **Expected:** Deterministic categories: intended-but-uncovered, insufficient prior evidence, previously below target, reassessment candidate, not relevant. These should respect the syllabus weeks and approved mappings.
- **Actual:** Whatever Gemini says, with no AI badge.
- **Fix:** Compute the categories from data and let the AI only phrase the rationale.
- **Complexity:** M.
- **Demo:** No.

### CL-24 · P1 · DEMO26 can't be started
- **Where:** `classroomStore.ts:405-424` sets the owner to `demo-educator-default`, which no token can carry. `StudentJoinPage.tsx:143-148` advertises "Use DEMO26".
- **Reproduce:** Starting DEMO26 with the one-click professor or a bootstrap teacher returns 403 (LIVE section 6).
- **Fix:** Seed it with `DEMO_PROFESSOR_UID` as the owner.
- **Complexity:** S.
- **Demo:** Yes. Judges pressing "Use DEMO26" wait in a lobby that never starts.

### CL-25 · P1 · Course live quiz is not course-linked
- **Where:** `ProfessorPortalPage.tsx:260-275` launches `DEMO_PRESETS[0]` (the math "Order of Operations" quiz) from an MGT 440 course. Sessions have no `courseId` (`classroomStore.ts:318-380`). Participants are anonymous guests, and Google professors get a different owner ID (`AppContext.tsx:259-289`).
- **Expected:** The quiz is a child of the course, and registered students take part under their verified identity.
- **Fix:** Add `courseId` to session creation using the professor's own token, and offer an optional "join as signed-in student" path.
- **Complexity:** M–L.
- **Demo:** Yes. An entrepreneurship course launching a math quiz is noticeable.

### CL-26 · P2 · Verification question may not test the targeted misconception
- **Where:** `server/gemini.ts:454-457` force-adds the target, and `misconceptionEngine.ts:234, 455-458` then infers "improvement observed".
- **Fix:** Reject the question if no option carries the target misconception.
- **Complexity:** S.

### CL-27 · P2 · Presentation endpoint leaks misconception counts before the reveal
- **Where:** `server.ts:531`, `classroomStore.ts:994-1011`.
- **Reproduce:** Submit a distractor, then `GET /presentation` with no auth. `studentsWithSupportingEvidence` goes up while the question is still active (LIVE).
- **Fix:** Exclude active or unreleased questions, or require the teacher token.
- **Complexity:** S.

### CL-28 · P2 · Absent handling and partial totals
- **Where:** `outcomeEngine.ts:95-98` (totals always exclude absent items), `:256-260`, `:526-543`, and `StudentPortalPage.tsx:722`.
- **Effect:** A student absent for most of a test sees, for example, "18/25 (72%)" on a 50-mark test. `partial` is never shown. Students absent on a later test are counted as assessed using older evidence.
- **Fix:** Apply the absent policy to totals, show "partial (x of y items)", and count absences per assessment.
- **Complexity:** M.

### CL-29 · P2 · Policy settings with no effect
- **Where:** `outcomeEngine.ts:353-366` (assessment-weighted mode silently falls back when no weights are set; there is no weights UI) and `LearningOutcomesTab.tsx:328`. `reassessmentPolicy` and `includeFormativeQuizzesInSummative` are never read.
- **Fix:** Implement them or hide them. The report must state the method actually used.
- **Complexity:** S–M.

### CL-30 · P1 (raised from P2) · Grade import column matching
- **Codex CX-006 reproduced:** two `Q1 [q1]` columns holding 3 and 8 give a preview total of 11, but only 8 is stored. Preview and committed data disagree.
- **Where:** `academicStore.ts:1079` matches by `startsWith`, so "Exercise 12" maps to "Exercise 1". `:1048` uses `raw:false`, so formatted values are rounded. Duplicate rows are silently ignored.
- **Fix:** Exact header or ID match, reject duplicates, use `raw:true`.
- **Complexity:** S.

### CL-31 · P2 · Publish bypass through upsert
- **Where:** `academicStore.ts:772` spreads the client body, including `releaseStatus`.
- **Effect:** A stale client copy can un-publish results, and publishing skips the audit log.
- **Fix:** Strip `releaseStatus`, `publishedAt` and `version` from the upsert.
- **Complexity:** S.

### CL-32 · P2 · "No evidence" plotted as 0%
- **Where:** `ReportsTab.tsx:88-93`.
- **Fix:** Use null or a gap and give missing evidence a distinct style.
- **Complexity:** S.

### CL-33 · P2 · AI output and prompt hardening
- **Where:**
  - Output is only `JSON.parse(raw) as T` (`academicGemini.ts:121`, `gemini.ts:65`).
  - Retries also fire on 4xx errors.
  - The document and filename are interpolated without escaping inside `<UNTRUSTED_UPLOADED_DOCUMENT>` (`academicGemini.ts:78, 89`).
  - XLSX uploads are decoded as UTF-8 text (`:83-84`).
- **Fix:**
  - Validate output with zod `safeParse`.
  - Retry only 429 and 5xx errors.
  - Escape the delimiter.
  - Parse XLSX with SheetJS, or reject it.
- **Complexity:** M.

### CL-34 · P2 · Invented defaults
- **Where:** `academicGemini.ts:523-524, 567-575, 593-594` (15 weeks, "Lecture", "English", weeks = index + 1). `CourseCreatorModal.tsx:124-125, 140` ("Fall 2026", "2026–2027", type `test`). `academicRoutes.ts:252` (MGT 440 institution).
- **Fix:** Use null plus a "missing — confirm" inconsistency.
- **Complexity:** S–M.

### CL-35 · P2 · Demo resolves the conflicts it flags; provenance overstated
- **Where:**
  - `mgt440Demo.ts:579` puts Test 1 in week 7.
  - `:702-707`: Test 2 omits Chapter 9.
  - `:839` puts the project in week 14.
  - `:156, 198` claim `ai_syllabus_import`, and the UI says the schedule is "verbatim" (`ProfessorPortalPage.tsx:760-762`).
- **Checked against the PDF:** The chapter topics and teaching methods for weeks 10–13 are paraphrased or invented. Three course "objectives" are invented. The 8 CLOs, 9 PLOs and the full CLO–PLO matrix **match the PDF exactly**.
- **Unflagged source issues:** project presentation in week 14 vs weeks 14–15; the final-exam chapter list omits Chapter 6; "CLO2 – CLO5 / CLO6 – CLO7" is ambiguous.
- **Fix:** Label assumptions on the affected assessments, copy the topics verbatim, remove the invented objectives, and set `sourceMethod: manual_reference_transcription`.
- **Complexity:** S–M.

### CL-36 · P2 · Upload handling
- **Where:** `academicRoutes.ts:224, 437, 606, 676` run multer before auth, with a 10 MB in-memory limit. The file filter accepts `application/octet-stream`. `xlsx@0.18.5` has public prototype-pollution and ReDoS advisories (not checked with `npm audit`).
- **Fix:** Authenticate before multer, check magic bytes, and upgrade SheetJS from the vendor's distribution.
- **Complexity:** S–M.

### CL-37 · P2 · Course PATCH mass assignment
- **Where:** `academicRoutes.ts:333` and `academicStore.ts:511-519` (`{...existing, ...patch}`). A professor can set `isDemonstrationCourse`, `institutionId` or `linkedLiveSessionIds`.
- **Fix:** Allow-list the editable fields.
- **Complexity:** S.

### CL-38 · P2 · Career Orientation not fully paused
- **Where:**
  - `server.ts:727-899` keeps `/api/careers/*` live (LIVE 200) and `/api/ai/career-guide` is an unauthenticated Gemini call.
  - `StudentJoinPage.tsx:201-204` still shows a "Looking for Career Orientation instead?" link (LIVE).
  - `/api/health` reports O\*NET data.
- **Fix:** Return 404 from the career routes when the flag is off, and remove the link.
- **Complexity:** S.

### CL-39 · P2 · Build reproducibility and missing deployment config
- **Evidence:**
  - `npm install` fails with ERESOLVE.
  - With `--legacy-peer-deps` the build fails on `react-is`.
  - Only `bun.lock` exists, and Bun isn't documented as required.
  - There is no Dockerfile, `firebase.json`, `.firebaserc`, `storage.rules` or `firestore.indexes.json`.
  - `start` runs `node server.ts` (Node type stripping) with no build step tied to it.
- **Fix:**
  - Document Bun, or add a `package-lock.json`.
  - Bump `esbuild` to `^0.27` or remove it.
  - Add `react-is` as a direct dependency.
  - Add `"test": "tsx --test src/lib/*.test.ts"`.
  - Add a Dockerfile that sets `NODE_ENV=production`.
- **Complexity:** S–M.
- **Demo:** Yes, for deployment.

### CL-40 · P2 · Internal prompts and syllabus publicly served
- **Where:** `public/assets/aistudio/*` is copied to `dist/assets/aistudio/`. LIVE: 200.
- **Fix:** Move these files out of `public/`.
- **Complexity:** S.

### CL-41 · P1 (raised from P2) · No historical snapshots
- **Codex CX-002 reproduced:** an 8/10 grade recomputed after the item maximum changes to 20 reads as 40%. This rewrites the academic meaning of a released grade.
- **Where:** Everything is recomputed live from current mappings, maxima, policy and enrolment. `grade.assessmentVersion` is never compared. Lowering a maximum clamps old marks (`outcomeEngine.ts:253`). A withdrawn student's results disappear from historical trends.
- **Fix:** Snapshot analytics when results are published or a report is generated, and flag grades with a stale version.
- **Complexity:** M–L.

### CL-42 · P2 · Two sources of truth
- **Where:**
  - Live studio data is mirrored to Firestore for Google users (`TeacherDashboardPage.tsx:189-459`).
  - Academic data lives only in JSON.
  - The Firestore course, grade and enrolment rules are never exercised.
  - `security_spec.md` and IMPLEMENTATION_STATUS present those rules as protecting grades.
- **Fix:** Choose one store, and correct the documentation.
- **Complexity:** M.

### CL-43 · P2 · No course-grade calculation
- **Where:** `gradingWeights` is display-only (`SyllabusTab.tsx:333`). Attendance (10%) is not linked to any assessment.
- **Note:** The spec requires course grades to be kept separate from outcome achievement. Course grades are simply absent.
- **Complexity:** M.

### CL-44 · P2 · Student session and withdrawn access
- **Where:** Tokens are kept in `sessionStorage` (lost when the tab closes) with a 12 h TTL (`AppContext.tsx:55-101`). A withdrawn student loses access to results that were already released.
- **Complexity:** S–M.

### CL-45 · P3 · Inaccurate documentation
- **IMPLEMENTATION_STATUS.md:**
  - Claims "10/10 tests"; there are actually 15.
  - Claims "deployed via Firebase RPC", which can't be verified and has no config.
  - Claims "zero active nav/landing links" for Career; the join page still links to it.
  - Marks everything "Completed".
- **REVIEW.md:38** lists syllabus inconsistencies that aren't in the PDF ("Week 12 vs 13", "missing rubric breakdown").
- **PROJECT.md:31** claims zod validation of model output and `UNTRUSTED_DOCUMENT_START` delimiters; neither exists.
- **Complexity:** S.

### CL-46 · P3 · Hardening
- Raw `err.message` is returned to clients (`server.ts:129-130`, `academicRoutes.ts:109, 134`).
- Express prints stack traces in non-production mode.
- There are no security headers (helmet/CSP).
- `/api/health` reveals configuration.
- `rateBuckets` is never pruned.
- `trust proxy 1` makes the client IP spoofable behind an unexpected proxy setup.
- **Complexity:** S.

### CL-47 · P3 · Locale switcher is a placeholder
- **Where:** No translations exist. Arabic only flips the layout to right-to-left (`AppContext.tsx:139`).
- **Complexity:** S to hide.

### CL-48 · P3 · Dead code and bundle size
- `src/components/teacher/TeacherSessionsView.tsx` (737 lines) is imported nowhere.
- `TeacherDashboardPage` overlaps with the professor portal.
- The career pages are bundled statically.
- The single JS chunk is 2.27 MB (LIVE build output), which is slow on judges' phones.
- **Complexity:** S–M.

### CL-49 · P3 · Rounding vs threshold
- **Where:** The decision uses the unrounded value (`outcomeEngine.ts:381`), so 69.96% displays as "70%" while being "below threshold".
- **Fix:** Show one decimal near the threshold, or decide on the displayed value.
- **Complexity:** S.

### CL-50 · P3 · Accessibility
- The live-quiz code input in the student portal has no label (`StudentPortalPage.tsx:1031`).
- Matrix toggle buttons have no `aria-pressed` (`SyllabusTab.tsx:308`).
- Several save failures are silent.
- **Complexity:** S.

### CL-51 · P3 · Draft assessment names and IDs in the student schedule
- **Where:** `academicStore.ts:1539-1547`. LIVE: the draft Final Project's ID appears in `upcomingSchedule`. This is acceptable as a schedule, but it gives attackers the IDs used in CL-03.
- **Complexity:** S.

### CL-52 · P3 · Teacher SSE parse mismatch
- **Where:** `TeacherDashboardPage.tsx:267-268` treats `{type, state}` as the state itself. It recovers by refetching, at the cost of extra requests per response.
- **Complexity:** S.

---

## Issues added after reconciliation with the Codex audit

### CL-53 · P1 · CSV import corrupts leading-zero student IDs
- **Where:** `server/academicStore.ts:1048` (grade import) and `:643` (roster import) both call `XLSX.read(buffer, { raw: false })`.
- **Reproduce:**
  1. Parse a CSV containing `002026001` with SheetJS and these options. Re-verified with the project's `xlsx@0.18.5`.
  2. Result: `{"Student ID": 2026001}`. With `raw:true` the result is `"002026001"`.
- **Expected:** IDs preserved as strings, as the specification requires.
- **Actual:**
  - A CSV grade import reports every MGT 440 student as unknown.
  - A CSV roster import would enrol `2026001` and similar wrong IDs.
  - In the worst case, a mark could be assigned to a different student whose ID genuinely is the stripped value.
  - XLSX files with text-formatted ID cells aren't affected.
- **Fix:** Use `raw: true`, or `cellText` with string coercion for the ID column, then trim. Add a test.
- **Complexity:** S.
- **Demo:** Yes, if a CSV import is demonstrated.
- **Credit:** Codex CX-005.

### CL-54 · P1 · Stale import preview overwrites newer grades
- **Where:** `server/academicStore.ts:1218-1262`. `commitGradeImport` filters on the **client-supplied** `row.status` and never re-checks the stored grade.
- **Reproduce:**
  1. Preview a file while the grade is blank, so the row shows as `valid`.
  2. Save a different grade manually.
  3. Commit the original preview.
  4. The newer grade is silently replaced (Codex reproduced this; I confirmed the code path).
- **Expected:** A conflict error, unless the professor explicitly allows the overwrite.
- **Fix:** Re-run the preview on the server at commit, or keep a server-side preview token holding the grade versions, and reject on mismatch.
- **Complexity:** S–M.
- **Credit:** Codex CX-003.

### CL-55 · P1 · A combined exercise score is split across CLOs as if measured
- **Where:** `src/lib/outcomeEngine.ts:266-268` (`earned × allocated / itemMax`). The UI labels the first mapping `direct` (`AssessmentsTab.tsx:421`). `allocated_estimate` is only an annotation and is still counted toward attainment.
- **Reproduce:** Score 13/20 on an item allocated 12 to CLO-A and 8 to CLO-B, with no sub-marks. Both CLOs show 65%, labelled direct (Codex reproduced).
- **Expected:** Per the specification, do not fabricate outcome-specific scores. Require sub-item marks or an explicitly approved estimation method.
- **Hackathon mitigation:** When an item has more than one CLO and no sub-items, mark the evidence `estimated` and keep it out of threshold and cohort status.
- **Proper fix:** Measured sub-items.
- **Complexity:** S for the mitigation; M for the proper fix.
- **Credit:** Codex CX-001.

### CL-56 · P2 · Rubric-only assessment totals and criterion weights
- **Where:** `outcomeEngine.ts:79` returns `not_graded` for assessments with `items: []`, so rubric scores of 35/45 produce a null total. The criterion `weightPercent` is ignored by both the rubric screen and the engine (`AssessmentsTab.tsx:1203-1209`).
- **Fix:** Compute one rubric total with an explicit methodology choice (points or weights), used by summaries, charts and exports.
- **Complexity:** M.
- **Credit:** Codex CX-009.

### CL-57 · P3 · Engine robustness against inconsistent stored data
- **Where:** `outcomeEngine.ts:112-115, 251-255` clamp persisted marks such as −1 or 11 out of 10 to 0% or 100%. `:172-176` lets the last of two duplicate grade rows win.
- **Impact:** Low. The normal write path rejects out-of-range marks (confirmed live: 400), and the store keys grades uniquely. It matters only for corrupted or legacy data.
- **Fix:** Quarantine invalid stored values and report them as diagnostics.
- **Complexity:** S.
- **Credit:** Codex CX-007 and CX-008.

### CL-58 · P2 · Workbook validation gaps
- **Where:** `academicStore.ts:1048-1145`.
  - Cached formula values are accepted as marks.
  - A header whose printed maximum disagrees with the assessment is accepted.
  - Only the first worksheet is read, with no warning.
- **Fix:** Require numeric literals, or an approved formula policy. Validate the header maximum against the item. Warn about extra sheets.
- **Complexity:** S–M.
- **Credit:** Codex CX-014. Not independently re-run.

### CL-59 · P3 · Export omits cumulative values per student
- **Where:** `academicStore.ts:1421-1438`. The Student × CLO matrix sheet exports the latest value only, so reports can't be fully reconciled from the export.
- **Fix:** Add cumulative and evidence-count columns.
- **Complexity:** S.
- **Credit:** Codex CX-017.
