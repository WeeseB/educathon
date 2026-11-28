# ConceptLens — Test Results

Audit date: 2026-11-28 · Auditor: Claude Code (independent of the Gemini implementation)
Original export: `C:\Users\USER\Desktop\ConceptLens` (unchanged except for the four audit reports)
Test copy: isolated scratch copy (`…\scratchpad\cl`). Everything was installed and run there, never in the project folder.

Evidence labels used throughout:
- **LIVE**: executed against the app running locally.
- **CODE**: verified by reading the source; not executed.
- **BLOCKED**: could not run because of missing external configuration.
- **UNTESTED**: not attempted.

---

## 1. Environment

| Item | Value |
|---|---|
| OS | Windows 11 Pro |
| Node / npm | v24.19.0 / 11.17.0 |
| Bun (lockfile owner) | **Not installed**. The project ships `bun.lock` only. |
| Java / Firebase CLI | Not installed. Firestore emulator not used (user decision). |
| Gemini API key | **None**. The user offered a Claude API key, but the app is hard-wired to `@google/genai` (Gemini), so a Claude key cannot drive it without code changes. All live AI paths are BLOCKED. |
| `SESSION_SECRET` | Not set, which is the default (the variable is not in `.env.example`). |
| `NODE_ENV` | Not set, which is the default for `npm run dev`. The server ran in **dev mode** with Vite middleware. |
| Port | 3123, bound to `0.0.0.0` (the server hard-codes that bind address). |

## 2. Commands executed

| # | Command (in scratch copy) | Result |
|---|---|---|
| 1 | `npm install --ignore-scripts --no-audit --no-fund` | **FAILED**: `ERESOLVE`. The project pins `esbuild ^0.25`, but `vite@8.4.0` wants a peer `esbuild ^0.27 \|\| ^0.28`. |
| 2 | `npm install --ignore-scripts --legacy-peer-deps --no-audit --no-fund` | OK, 458 packages. Packages with install scripts that were skipped: `@firebase/util`, `esbuild` ×2, `fsevents`, `protobufjs`. One deprecation warning (`node-domexception`). |
| 3 | `npx tsc --noEmit` (TypeScript 7.0.2) | **PASS**: exit 0, 0 errors. |
| 4 | `npx eslint firestore.rules` | **PASS**: exit 0, no findings. |
| 5 | `npx vite build` | **FAILED** under npm: Rolldown cannot resolve `react-is` (a recharts peer). `--legacy-peer-deps` skips peers. `bun.lock` pins `react-is@19.3.1`, so a Bun install would most likely succeed. |
| 6 | `npm install --no-save … react-is@19.3.1` then `npx vite build` | **PASS** in 1.33 s. Warnings: `__dirname` in vite.config, and a single **2.27 MB** JS chunk (626 kB gzip). |
| 7 | `npx tsx --test src/lib/*.test.ts` | **PASS: 15/15**, 0 fail, 0 skipped. IMPLEMENTATION_STATUS.md says "10/10". `package.json` has **no `test` script**. |
| 8 | `PORT=3123 GEMINI_API_KEY= npx tsx server.ts` | Server started (dev mode). |
| 9 | Node HTTP probe scripts `sec1.mjs`, `sec2.mjs`, `calc.mjs`, `quiz.mjs`, `quiz2.mjs` | See sections 3–6. |
| 10 | Server stop and restart (same state file) | See section 7. |
| 11 | State file reset (scratch only) and restart, then a browser smoke test in the Claude built-in browser | See section 8. |

Not run, and why:
- `npm audit`: it would send the dependency list to the npm registry. Known advisories for `xlsx@0.18.5` are noted from code review only.
- Firestore emulator rule tests: the user chose to skip them.
- Any test against the real Firebase project or Cloud Run: forbidden by the brief.

## 3. Automated unit tests (existing)

| Test | Result | What it really checks |
|---|---|---|
| careerScoring ×5 | pass | Career module, which is out of scope and paused. |
| classroomStateMachine ×2 | pass | Legal transitions, stale revision rejection. |
| misconceptionEngine ×5 | pass | Precedence arithmetic, evidence states, deduplication. |
| outcomeEngine "Section 74" | pass | 4/10 then 8/10 gives 40%, 80%, cumulative 60%, latest 80%, +40 pp, latest ≥70 and cumulative <70. Both tests have the **same** maximum mark, so unequal-maximum cumulative is never tested. |
| outcomeEngine "Unequal max…" | pass | Allocation guard, zero vs absent, withdrawn denominator. It hard-codes the proportional split of one exercise across several CLOs as correct. |
| outcomeEngine "Group rubric…" | pass | Group flag and publishedOnly. It does **not** test that group scores are counted once, or that drafts are excluded from professor or export figures. |

Untested by the suite: `count_as_zero`, assessment-weighted mode, rounding boundaries, stale `assessmentVersion`, negative or string allocations, `saveGradesBatch`, the import parser, the export, and every route or authorisation check.

## 4. Academic calculation verification (LIVE)

**Method.** I fetched the demo course through the professor API, then recomputed per-student and per-CLO attainment with my own script (`calc.mjs`). That script uses the raw grades and approved mappings, with earned × allocated / itemMax, points-weighted cumulative, threshold 70 and target 75. I compared the result with the app's `analytics.cloSummaries`.

| CLO | Independent (n, meet cumulative, cumulative %, meet latest, latest %) | App | Match |
|---|---|---|---|
| CLO1 | 22, 19, 86.4, 19, 86.4 | 22, 19, 86.4, 19, 86.4 | ✅ |
| CLO2 | 23, 11, 47.8, 20, 87.0 | 23, 11, 47.8, 20, 87.0 | ✅ |
| CLO3 | 22, 18, 81.8, 18, 81.8 | 22, 18, 81.8, 18, 81.8 | ✅ |
| CLO5 | 23, 14, 60.9, 16, 69.6 | 23, 14, 60.9, 16, 69.6 | ✅ |
| CLO6 | 22, 19, 86.4 (exam items only) | 22, 20, 90.9 | ⚠️ Difference comes from the **draft** group rubric |
| CLO7 | 22, 19, 86.4 (exam items only) | 22, 20, 90.9 | ⚠️ Same cause |
| CLO4 | no exam evidence | 4, 4, **100%, "Cumulative target met"** | ❌ Based only on one draft, unpublished group rubric (4 of 23 students) |
| CLO8 | no exam evidence | 4, 4, **100%, "Cumulative target met"** | ❌ Same cause |

- **Nadia (002026001) CLO2:** the raw evidence is Test 1 4/10 and Test 2 8/10. That gives 40%, 80%, cumulative 60%, latest 80% and +40 pp, which matches the specification.
- **The spec's cohort example** (21 of 30 meeting the threshold gives 70%, below a 75% target) was confirmed by hand-trace of `outcomeEngine.ts:598-660` (CODE). It was not run as a separate fixture.
- **Unequal maximum example** (4/10 then 18/20): the hand-trace gives 22/30 = 73.3% cumulative, not the mean of 65% (CODE).
- **Browser (LIVE):** the Learning Outcomes tab shows CLO4 as "Cumulative target met · 100% · Denominator: 4 assessed of 23 active · 19 without evidence". The word "draft" appears 0 times on the page.
- **Excel export (LIVE):** the `CLO_Attainment` sheet reports CLO4 and CLO8 as 100% "Cumulative target met". The export agrees with the database, including the draft evidence and, after test 5.4 below, the tampered data.

## 5. Security and authorisation tests (LIVE, synthetic demo data, local only)

| # | Test | Result |
|---|---|---|
| 5.1 | `GET /api/auth/providers` without authentication | **200**. The response includes `demoStudentDefaultPasswordHint` (the shared student password) and 4 demo student IDs. |
| 5.2 | Student login with that password for 002026001 and 002026007 | **Both 200, tokens issued**. Every student shares one password. |
| 5.3 | Student login with the right ID and a wrong password | 401 ✅ (a student ID alone does not authenticate). |
| 5.4 | Student token on `GET /api/academic/courses` | 401 ✅ |
| 5.5 | No token on `GET /api/academic/courses` | 401 ✅ |
| 5.6 | `POST /api/auth/professor/demo {oneClickDemo:true}` with no credentials | **200, professor token** |
| 5.7 | `POST /api/demo/bootstrap` with no credentials | **201, `demo_teacher` token**. That token can read the demo course, including the full roster. |
| 5.8 | Anonymous bootstrap token posts a grade change on **published** Test 1 (Nadia Ex2 4 → 10) | **200, grade changed** |
| 5.9 | A mark above the maximum (11/10) | 400 ✅ |
| 5.10 | A batch with one valid row and one invalid row | **400 returned, but the valid row was committed** (Nadia Ex1 became 1). Partial commit. |
| 5.11 | Mark status `"bogus_status"` | **200, persisted** as `status:"bogus_status"` |
| 5.12 | A second anonymous "teacher" creates its own course, then POSTs `{id:"mgt440-test2", name:"HIJACKED", items:[], releaseStatus:"published"}` to **its own** course's assessments route | **201**. The victim course's published Test 2 was renamed and its exercises wiped. A student immediately saw "HIJACKED". CLO2 cohort cumulative attainment in the export fell from 47.8% to 36.4%. |
| 5.13 | `GET /.conceptlens_academic_state.json` (dev mode, no auth) | **200, 108,903 bytes: the entire academic database** (names, emails, all grades, audit log) |
| 5.14 | `GET /server/academicStore.ts`, `/src/data/mgt440Demo.ts`, `/firebase-applet-config.json` | **200**: the server source and demo credentials are readable |
| 5.15 | `GET /.env.example` | 403 (Vite's default deny) |
| 5.16 | `GET /assets/aistudio/<Gemini prompt file>` and the syllabus PDF | **200**. These are also copied into `dist/assets/aistudio/`, so they are served in production too. |
| 5.17 | Upload to `/api/academic/syllabus/extract` with no auth | 401, but only after multer has buffered the file (as the code predicts) |
| 5.18 | Student workspace for Nadia | Only Test 1 and Test 2 results appear ✅. No other student IDs or names ✅. The draft Final Project **name and ID** appear in `upcomingSchedule`. |

## 6. Live quiz tests (LIVE, HTTP clients standing in for independent devices)

| Test | Result |
|---|---|
| Bootstrap a session and have 3 participants join by code | ✅ All three joined (200) and got separate membership tokens. |
| Move the session to QUESTION_ACTIVE | ✅ 200 |
| Public state during the active question | ✅ Options are sent **without** `isCorrect` or misconception data. |
| Submissions: correct, wrong, wrong | ✅ 201 each |
| Submission without a token | ✅ 401 |
| Same participant submits again | 201, accepted as `att-2`. Analytics counted 3 responses (the first attempt). Re-attempts are allowed by design. |
| Two independent SSE stream connections | ✅ Each received 8 events. Real-time push works on a single instance. |
| Teacher analytics | ✅ Live, `datasetSource:"live"`, 3 participants and 33% accuracy (1 of 3 correct), as expected. |
| Unauthenticated `GET /presentation` while the question is still active and unreleased | ❌ Returns `aggregateMisconceptions` with `studentsWithSupportingEvidence:1` after a distractor submission. This leaks diagnostic information before the reveal. |
| One-click professor or bootstrap teacher tries to start the advertised `DEMO26` session | ❌ **403** for both. Nobody can run DEMO26. |
| AI distractor generation | BLOCKED (no key). Code review shows the client expects `data.distractors` but the server returns `options`, so it would fail even with a key. |
| Real phones and multiple Cloud Run instances | UNTESTED |

## 7. Restart / persistence tests (LIVE)

| Test | Result |
|---|---|
| Professor token issued before restart, used after restart | **401**. The signing secret is regenerated on every boot (`SESSION_SECRET` is unset), so everyone is logged out. |
| Live quiz session from before restart | **404**. Sessions live in memory only. |
| Academic data after restart | Persisted in the local JSON file. The tampered "HIJACKED" Test 2 survived. There is no demo reset. |
| Attacker-created course visible to the one-click professor | No. Isolation between differently owned non-demo courses held for this case. |
| Cloud Run ephemeral disk or multiple instances | UNTESTED (no deployment config). By code inspection, data would be lost or diverge. |

## 8. Browser smoke test (LIVE, Claude built-in browser, fresh seed)

| Check | Result |
|---|---|
| Landing page → Professor Portal → "Launch MGT 440 Demonstration Course (1-Click)" | ✅ Dashboard renders with live data (23 active, 1 withdrawn, 4/4 chapters, 8/8 CLOs with evidence). |
| Learning Outcomes tab | ✅ Renders. CLO4 is shown as "target met" from draft evidence (see section 4). |
| `/join` at a 375×812 mobile viewport | ✅ No horizontal overflow (scrollWidth 375). The form is labelled. A "Looking for Career Orientation instead?" link is still shown, and the "Use DEMO26" shortcut points at the session nobody can start. |
| Student portal UI, gradebook editing UI, XLSX import UI, report print/PDF | UNTESTED in the browser (the matching APIs were tested where noted). |

## 9. Untested or blocked functionality

- **BLOCKED (no Gemini key):** syllabus extraction, exam analysis, rubric extraction, report commentary, distractor generation, verification questions, AI insights. Only the "no key" path was tested: it returns a clear 500 error and the rest of the app keeps working ✅.
- **UNTESTED:** XLSX/CSV roster and grade import through the UI (the code was reviewed); grade template download; print/PDF layout; real phones scanning the QR code; Firestore rules enforcement (no emulator); Firebase Google sign-in; Storage (no rules file exists); Cloud Run deployment; Bun-based install.

## 10. Reconciliation checks against the Codex audit (added afterwards)

| Check | Method | Result |
|---|---|---|
| Codex changed no source | Byte comparison of `src/`, `server/`, `server.ts`, configs and `public/` against my snapshot taken before Codex ran | ✅ Identical |
| CX-005 CSV leading zeros | `XLSX.read(csv,{raw:false})` using the project's `xlsx@0.18.5` (scratch copy) | **Reproduced:** `002026001` → `2026001`, `001` → `1`. `raw:true` preserves both. |
| CX-003 stale preview overwrite | Code reading of `commitGradeImport` | Confirmed: client `row.status` is trusted, with no re-check at commit |
| CX-016 swallowed write error | Code reading of `persistState` | Confirmed: `catch → console.warn` and success returned |
| Codex "professor/export exclude drafts" | Code reading of `verification/store.test.mjs:123-139` and `outcomeEngine.ts:164` | **Not supported.** The test only checks the published view after publishing. Professor and export paths include drafts (my live test, §4) |
| Codex verification suite | Not re-run by me | It runs from the project folder and could create state there. Codex's own results: 10 of 20 pass |

## 11. Temporary files

All of these are in the session scratchpad (`C:\Users\USER\AppData\Local\Temp\claude\297a753d185ef8e7\9aa7079d-ad82-47f4-922d-1854ea7afea0\scratchpad\`):
- `cl\`: the full test copy, with `node_modules`, `dist`, `.conceptlens_academic_state.json` and `…state.json.tampered.bak` (evidence from test 5.12).
- `tests\`: the probe scripts and outputs (`sec1.mjs`, `sec2.mjs`, `calc.mjs`, `quiz.mjs`, `quiz2.mjs`, `course.json`, `nadia_ws.json`, `report.xlsx`).
- `logs\`: tsc, eslint, build, tests and server logs.
- `mgt440*.txt` and page renders: syllabus text extraction used to check data fidelity.

This audit modified no file in the original project. Separately, the Codex audit left `node_modules/`, `verification/` and a `.conceptlens_academic_state.json` (seed data) in the project folder at 12:36–12:43. See AUDIT_RECONCILIATION.md §5.
