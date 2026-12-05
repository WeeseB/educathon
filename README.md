# ConceptLens

**Beyond grades. Understand learning — across Universities and K-12 Schools.**

ConceptLens is a production-hardened, multi-tenant **Academic Learning Outcome, Curriculum Standard, Assessment Alignment, Exercise-Level Gradebook, Rubric, Live Diagnostic Quiz, and Institutional Oversight Platform** built for:
- **Professors & Classroom Teachers (`/professor`, `/live-studio`)** — Manage 15-week university courses or 36-week K-12 school classes, import or author syllabi/curriculum plans, align paper exams and multi-outcome exercises, build rubrics manually or with AI assistance, grade spreadsheets (`0`, `ABS`, `EX`, feedback comments, revision history), assemble tests from an Exercise Bank, run real-time misconception-aware live quizzes, and export print/PDF & Excel reports.
- **Students (`/student`, `/s/:shortCode`, `/join`)** — Sign in via tenant-scoped Student ID + password or institutional Google SSO (`HttpOnly` session cookies), review published exercise & rubric feedback, track Latest vs. Cumulative outcome mastery and reassessment gains, explore constructive study recommendations, and join live classroom quizzes in one click.
- **Parents & Guardians (`/parent`)** — Read-only family portal (designed for K-12 schools and optional university sharing) displaying released assessment scores, educator feedback, plain-language learning strengths/areas to revisit, and upcoming scheduled assessments.
- **Institutions — IT Admins, Deans & Principals (`/admin`)** — Multi-tenant university & school administration console supporting bulk CSV provisioning for staff and students with printable credential slips, Academic Dean / Principal cross-course outcome & compliance analytics, co-teacher/TA assignments, Parent Portal code issuance, and GDPR Art. 17 / Art. 20 student privacy controls.

---

## Cybersecurity & Student Data Protection Highlights

- **AES-256-GCM Encryption at Rest (`server/cryptoVault.ts`, `server/sqliteDb.ts`)**: Student and guardian emails, names, and confidential grading comments are encrypted with AES-256-GCM (HKDF-SHA256 key derivation) inside a normalized **SQLite WAL** relational database; passwords and passcodes use salted `scrypt` + `timingSafeEqual`.
- **`HttpOnly` Session Cookies + Double-Submit CSRF + Security Headers (`server/securityMiddleware.ts`)**: Sessions persist securely across browser reloads (`F5`) without storing tokens in `localStorage`, protected by `X-CSRF-Token` verification, strict CSP/frame-ancestors headers, and NAT-safe per-account brute-force lockouts.
- **Spreadsheet & Archive Hardening**: Pre-parse ZIP bomb/ZipSlip inspection on `.xlsx`/`.docx` uploads and formula-injection sanitization on all `.xlsx`/`.csv` exports.
- **Multilingual & Accessible (`EN` / `FR` / `AR`)**: Native React English, French, and RTL Arabic support, Dark/Light theme switcher with crisp dark-mode-safe `@media print` PDF overrides, and responsive mobile drawers (`375px+`).

---

## Quick Start & First-Run Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (optional in local dev; required in production)
cp .env.example .env

# 3. Start full-stack development server on http://localhost:3000
npm run dev
```

On first launch, open `/admin` (**Institution Console**) from loopback (`localhost`) to claim the initial Platform Administrator account and provision your first **University** or **School (K-12)** tenant. (In production `NODE_ENV=production`, supply the `BOOTSTRAP_TOKEN` configured in `.env`.)

---

## Build, Lint & Verification Commands

```bash
# TypeScript static check & Firestore rules lint
npm run lint
npm run lint:rules

# Run all unit, academic math, store concurrency & multi-tenant cybersecurity suites (48 tests)
npm run test:all

# Build production client + server bundles and start production server
npm run build
npm start
```

## Documentation
- [PROJECT.md](PROJECT.md) — Architectural & multi-stakeholder specification.
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — Verification summary across all 6 production pillars.
- [security_spec.md](security_spec.md) — Encryption, RBAC, multi-tenancy, and FERPA/GDPR/COPPA guarantees.
