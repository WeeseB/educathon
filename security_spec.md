# ConceptLens — Cybersecurity, Encryption & Multi-Tenant Privacy Specification

ConceptLens processes academic performance records and personally identifiable information (PII) for **both university students and K-12 minor pupils**. Every storage, network, authentication, spreadsheet, and AI boundary is hardened around defence-in-depth principles aligned with **FERPA**, **GDPR (Articles 5, 17, 20, 25, 32)**, and **COPPA / GDPR-K**.

---

## 1. Encryption at Rest & Cryptographic Vault (`server/cryptoVault.ts`, `server/sqliteDb.ts`)

1. **AES-256-GCM Authenticated Field Encryption**:
   - Sensitive student, guardian, and evaluation PII (`email`, `guardianName`, `guardianEmail`, per-student `overallComment`, per-item `comment`, rubric notes) is encrypted in `server/cryptoVault.ts` before writing to SQLite (`enc:v1:<12B-IV>:<16B-GCM-Tag>:<Ciphertext>`).
   - Encryption keys are derived via **HKDF-SHA256** from `DATA_ENCRYPTION_KEY` (or a `0o600` local vault file in development).
   - Raw SQLite database and WAL files (`conceptlens.sqlite`, `-wal`, `-shm`) store zero plaintext student/guardian email addresses or confidential accommodation notes (verified continuously in `verification/security-multitenant.test.mjs`).
2. **Salted `scrypt` Credential Hashing**:
   - Staff passwords, student passwords, parent/guardian passcodes, and live-classroom rejoin secrets are hashed with unique 16-byte cryptographic salts using `crypto.scryptSync` and verified via constant-time `crypto.timingSafeEqual`.

---

## 2. Session Security, `HttpOnly` Cookies, CSRF & Brute-Force Defense (`server/securityMiddleware.ts`)

1. **Zero Browser-Storage Tokens**:
   - Browser sessions authenticate via `HttpOnly; SameSite=Lax; Path=/` cookies (`cl_staff_session`, `cl_student_session`, `cl_parent_session`, with `Secure` enforced in production), preventing XSS token exfiltration while surviving browser refreshes (`F5`).
2. **Double-Submit CSRF & Origin Verification**:
   - State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) authenticated via cookies must present a matching `X-CSRF-Token` header equal (`timingSafeEqual`) to `cl_csrf` and pass `Origin === Host` checks.
3. **NAT-Safe Per-Account Brute-Force Lockout**:
   - Repeated failed sign-in attempts (`8` failures in `10` minutes) lock **only** the targeted `(institutionId, studentId)`, `email`, or `accessCodeId` for `10` minutes (`HTTP 429`) and emit a `'security_lockout'` audit record — protecting individual student accounts without locking out 500 legitimate classmates sharing a school or university NAT IP.
4. **Strict HTTP Security Headers**:
   - Every response sets `Content-Security-Policy` (`frame-ancestors 'none'; object-src 'none'; base-uri 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Strict-Transport-Security` (in production), and `Cache-Control: no-store` on API responses.

---

## 3. Multi-Tenant Isolation & Role-Based Access Control (`server/rbacStore.ts`, `server/academicStore.ts`)

1. **Immutable Tenant Ownership**:
   - `institutionId` and `ownerId` are immutable on educator course updates; cross-tenant student lookups, enrolments, question-bank writes, and live-session mutations are blocked (`403`/`404`).
2. **Protected Multi-Course Student Credentials**:
   - Course educators can only assign an initial password to a newly created, passwordless student within their own institution; resetting an existing student's institution-wide password requires `institution_admin` or `platform_admin` authority in `/admin`.
3. **Tenant-Scoped Student & Parent Authentication**:
   - Multi-tenant colliding Student IDs (e.g., `002026001` at two schools) never fall through to another tenant (`409 INSTITUTION_REQUIRED` when ambiguous).
   - Suspending an institution (`status: 'suspended'`) or account immediately invalidates staff tokens, student tokens, parent tokens, and live classroom sessions via `tokenVersion` and live tenant checks.
4. **Least-Privilege Roles**:
   - `platform_admin`: Multi-tenant provisioning & platform governance (no hardcoded external Gmail backdoors; first-run `/api/admin/bootstrap` requires loopback dev access or `BOOTSTRAP_TOKEN`).
   - `institution_admin`: Single-institution IT account provisioning, course continuity, parent access issuance, and GDPR lifecycle operations.
   - `academic_dean`: Read-only cross-course outcome & compliance oversight within their own institution (zero account deletion or password reset authority).
   - `professor` (and `co_teacher` / `ta_grader` collaborators): Scoped strictly to owned/assigned courses.
   - `student` & `parent`: Strictly read-only access to the authenticated student's (or linked child's) **published** results; draft assessments, unscheduled pop quizzes, private exam documents, and peer records are never exposed.
5. **Client Firestore Lockdown (`firestore.rules`)**:
   - Direct browser-to-Firestore reads and writes are denied (`allow read, write: if false;`); all data access traverses the Express RBAC and SQLite encryption layer.

---

## 4. Upload, Spreadsheet, Live-Quiz & AI Boundaries

1. **ZIP Bomb & Formula Injection Protection**:
   - Uploaded `.xlsx` and `.docx` archives are inspected via `validateZipArchiveSafety` (central directory bounds, max 250 entries, max 25 MB uncompressed, ZipSlip path check, compression ratio check) before parser execution.
   - Exported `.xlsx` and `.csv` cells are sanitized via `sanitizeSpreadsheetCell` (`=`, `+`, `-`, `@`, `\t`, `\r` neutralized) to block spreadsheet DDE/formula injection.
2. **Live Classroom Anti-Hijacking & Minor Privacy**:
   - Participant rejoin requires a cryptographic `rejoinToken` (never raw `existingParticipantId`), K-12 `minorPrivacyMode` / `requireAuthenticatedJoin` restricts live classroom joins to authenticated students, and aggregate misconception counts remain hidden from public presentation endpoints until results are released.
3. **Human-in-the-Loop AI & Prompt-Injection Containment**:
   - Untrusted syllabus, exam, rubric, and bank text is escaped against delimiter breakout (`UNTRUSTED_DOCUMENT_END` / `</UNTRUSTED_CONTENT>`), validated with Zod schemas, and never computes grades or receives student PII in report commentary.
4. **GDPR Art. 17 & Art. 20 Compliance**:
   - Administrators can export a student's complete JSON portability archive (`GET /api/admin/students/:userId/export-gdpr`, peer group PII stripped) or execute permanent anonymization (`DELETE /api/admin/students/:userId/gdpr-erase`), revoking credentials/parent links and scrubbing PII across SQLite tables and live classrooms.
