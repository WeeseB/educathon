import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { decryptPii, encryptPii } from './cryptoVault.ts';
import type {
  AssessmentRubric,
  AuditLogEntry,
  CourseAssessment,
  CourseEnrolment,
  CourseRecord,
  GradeImportAudit,
  GradeRevisionRecord,
  RubricEvaluationRecord,
  StudentAssessmentGrade,
  StudentProfile,
} from '../src/types/academic.ts';
import type {
  ClassroomParticipant,
  ClassroomSession,
  DiagnosticQuestion,
  InterventionRecord,
  StudentResponse,
} from '../src/types/domain.ts';
import type {
  AccountStatus,
  AdminAuditEntry,
  InstitutionRecord,
  StaffRole,
} from '../src/types/rbac.ts';

export interface StoredCredentialRow {
  saltHex: string;
  hashHex: string;
}

export interface StaffAccountDbRecord {
  id: string;
  email: string;
  fullName: string;
  title: string;
  department: string;
  role: StaffRole;
  institutionId: string;
  institutionType?: 'university' | 'school';
  status: AccountStatus;
  mustChangePassword: boolean;
  tokenVersion: number;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
}

export interface ParentGuardianInternal {
  id: string;
  institutionId: string;
  accessCodeId: string;
  fullName: string;
  email?: string;
  relationship: string;
  linkedStudentUserIds: string[];
  status: AccountStatus;
  tokenVersion: number;
  saltHex: string;
  hashHex: string;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface BankExerciseDbRecord {
  id: string;
  courseId: string;
  title: string;
  text: string;
  maxMarks: number;
  estimatedMinutes: number;
  minutesAreEstimated: boolean;
  cloAllocations: Record<string, number>;
  chapterIds: string[];
  source: 'manual' | 'imported_from_assessment';
  sourceRef?: string;
  usedInAssessmentIds: string[];
  createdAt: string;
}

export interface AcademicSqliteProjection {
  courses: Record<string, CourseRecord>;
  studentsByUserId: Record<string, StudentProfile>;
  enrolments: CourseEnrolment[];
  assessments: Record<string, CourseAssessment>;
  grades: Record<string, StudentAssessmentGrade>;
  gradeRevisions: GradeRevisionRecord[];
  gradeImports: GradeImportAudit[];
  rubrics: Record<string, AssessmentRubric>;
  rubricEvaluations: Record<string, RubricEvaluationRecord>;
  auditLogs: AuditLogEntry[];
  exerciseBank: Record<string, BankExerciseDbRecord>;
  institutions: Record<string, InstitutionRecord>;
  staffAccounts: Record<string, StaffAccountDbRecord>;
  staffCredentials: Record<string, StoredCredentialRow>;
  studentCredentials: Record<string, StoredCredentialRow>;
  parentGuardians: Record<string, ParentGuardianInternal>;
  adminAuditLogs: AdminAuditEntry[];
}

// Critical test compatibility: verification/store.test.mjs calls process.chdir(isolated) before importing academicStore.ts!
export const DB_FILE_PATH = process.env.ACADEMIC_DB_PATH
  ? path.resolve(process.env.ACADEMIC_DB_PATH)
  : process.env.ACADEMIC_STATE_PATH
    ? `${path.resolve(process.env.ACADEMIC_STATE_PATH)}.sqlite`
    : path.resolve(process.cwd(), 'data', 'conceptlens.sqlite');

fs.mkdirSync(path.dirname(DB_FILE_PATH), { recursive: true });

export const sqliteDb = new DatabaseSync(DB_FILE_PATH);

sqliteDb.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

sqliteDb.exec(`
  CREATE TABLE IF NOT EXISTS institutions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    short_code TEXT NOT NULL,
    domain TEXT NOT NULL,
    country TEXT NOT NULL,
    academic_year TEXT NOT NULL,
    institution_type TEXT NOT NULL DEFAULT 'university',
    term_structure TEXT NOT NULL DEFAULT 'semester_15w',
    minor_privacy_mode INTEGER NOT NULL DEFAULT 0,
    sso_google_enabled INTEGER NOT NULL DEFAULT 1,
    parent_portal_enabled INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_institutions_short_code ON institutions(short_code);
  CREATE INDEX IF NOT EXISTS idx_institutions_status ON institutions(status);

  CREATE TABLE IF NOT EXISTS staff_accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    title TEXT NOT NULL,
    department TEXT NOT NULL,
    role TEXT NOT NULL,
    institution_id TEXT NOT NULL,
    status TEXT NOT NULL,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    token_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_login_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_staff_accounts_inst ON staff_accounts(institution_id);
  CREATE INDEX IF NOT EXISTS idx_staff_accounts_email ON staff_accounts(email);

  CREATE TABLE IF NOT EXISTS staff_credentials (
    staff_id TEXT PRIMARY KEY REFERENCES staff_accounts(id) ON DELETE CASCADE,
    salt_hex TEXT NOT NULL,
    hash_hex TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS students (
    user_id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email_enc TEXT,
    grade_level TEXT,
    homeroom TEXT,
    guardian_name_enc TEXT,
    guardian_email_enc TEXT,
    has_parent_portal_access INTEGER NOT NULL DEFAULT 0,
    account_status TEXT NOT NULL DEFAULT 'active',
    must_change_password INTEGER NOT NULL DEFAULT 0,
    token_version INTEGER NOT NULL DEFAULT 1,
    has_configured_password INTEGER NOT NULL DEFAULT 0,
    anonymized_at TEXT,
    is_synthetic_demo INTEGER NOT NULL DEFAULT 0,
    demo_archetype TEXT,
    UNIQUE(institution_id, student_id)
  );
  CREATE INDEX IF NOT EXISTS idx_students_inst_sid ON students(institution_id, student_id);
  CREATE INDEX IF NOT EXISTS idx_students_sid ON students(student_id);

  CREATE TABLE IF NOT EXISTS student_credentials (
    user_id TEXT PRIMARY KEY REFERENCES students(user_id) ON DELETE CASCADE,
    salt_hex TEXT NOT NULL,
    hash_hex TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS parent_guardians (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    access_code_id TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email_enc TEXT,
    relationship TEXT NOT NULL DEFAULT 'Parent / Guardian',
    linked_student_user_ids_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'active',
    token_version INTEGER NOT NULL DEFAULT 1,
    salt_hex TEXT NOT NULL,
    hash_hex TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_login_at TEXT,
    UNIQUE(institution_id, access_code_id)
  );
  CREATE INDEX IF NOT EXISTS idx_parent_guardians_inst_code ON parent_guardians(institution_id, access_code_id);

  CREATE TABLE IF NOT EXISTS courses (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    institution_id TEXT NOT NULL,
    institution_name TEXT NOT NULL,
    course_code TEXT NOT NULL,
    course_title TEXT NOT NULL,
    academic_term TEXT NOT NULL,
    academic_year TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_courses_inst ON courses(institution_id);
  CREATE INDEX IF NOT EXISTS idx_courses_owner ON courses(owner_id);

  CREATE TABLE IF NOT EXISTS enrolments (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    student_user_id TEXT NOT NULL REFERENCES students(user_id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    status TEXT NOT NULL,
    enrolled_at TEXT NOT NULL,
    withdrawn_at TEXT,
    group_name TEXT,
    UNIQUE(course_id, student_user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_enrolments_course ON enrolments(course_id);
  CREATE INDEX IF NOT EXISTS idx_enrolments_student ON enrolments(student_user_id);

  CREATE TABLE IF NOT EXISTS assessments (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    academic_week INTEGER NOT NULL,
    status TEXT NOT NULL,
    release_status TEXT NOT NULL,
    published_at TEXT,
    max_marks REAL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_assessments_course ON assessments(course_id);

  CREATE TABLE IF NOT EXISTS grades (
    id TEXT PRIMARY KEY,
    grade_key TEXT NOT NULL UNIQUE,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    assessment_version INTEGER NOT NULL,
    student_user_id TEXT NOT NULL REFERENCES students(user_id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    item_marks_json TEXT NOT NULL,
    overall_comment_enc TEXT,
    updated_at TEXT NOT NULL,
    updated_by TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_grades_course ON grades(course_id);
  CREATE INDEX IF NOT EXISTS idx_grades_assessment ON grades(assessment_id);
  CREATE INDEX IF NOT EXISTS idx_grades_student ON grades(student_user_id);

  CREATE TABLE IF NOT EXISTS grade_revisions (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    assessment_id TEXT NOT NULL,
    student_user_id TEXT NOT NULL,
    item_id TEXT NOT NULL,
    previous_status TEXT,
    previous_marks REAL,
    new_status TEXT NOT NULL,
    new_marks REAL,
    reason TEXT,
    changed_by TEXT NOT NULL,
    changed_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_grade_revisions_course_ts ON grade_revisions(course_id, changed_at DESC);
  CREATE INDEX IF NOT EXISTS idx_grade_revisions_student ON grade_revisions(student_user_id);

  CREATE TABLE IF NOT EXISTS grade_imports (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    assessment_id TEXT NOT NULL,
    assessment_version INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    imported_by TEXT NOT NULL,
    imported_at TEXT NOT NULL,
    records_imported INTEGER NOT NULL,
    overwritten_cells INTEGER NOT NULL,
    summary TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_grade_imports_course_ts ON grade_imports(course_id, imported_at DESC);

  CREATE TABLE IF NOT EXISTS rubrics (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    assessment_id TEXT NOT NULL,
    name TEXT NOT NULL,
    version INTEGER NOT NULL,
    approval_status TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_rubrics_course ON rubrics(course_id);
  CREATE INDEX IF NOT EXISTS idx_rubrics_assessment ON rubrics(assessment_id);

  CREATE TABLE IF NOT EXISTS rubric_evaluations (
    id TEXT PRIMARY KEY,
    rubric_id TEXT NOT NULL,
    assessment_id TEXT NOT NULL,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL,
    student_user_id TEXT,
    group_name TEXT,
    payload_json TEXT NOT NULL,
    evaluated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_rubric_evals_course ON rubric_evaluations(course_id);
  CREATE INDEX IF NOT EXISTS idx_rubric_evals_assessment ON rubric_evaluations(assessment_id);
  CREATE INDEX IF NOT EXISTS idx_rubric_evals_student ON rubric_evaluations(student_user_id);

  CREATE TABLE IF NOT EXISTS exercise_bank (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    max_marks REAL NOT NULL,
    estimated_minutes INTEGER NOT NULL,
    minutes_are_estimated INTEGER NOT NULL DEFAULT 0,
    clo_allocations_json TEXT NOT NULL,
    chapter_ids_json TEXT NOT NULL,
    source TEXT NOT NULL,
    source_ref TEXT,
    used_in_assessment_ids_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_exercise_bank_course ON exercise_bank(course_id);

  CREATE TABLE IF NOT EXISTS course_audit_logs (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    category TEXT NOT NULL,
    actor_uid TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    summary TEXT NOT NULL,
    timestamp TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_course_audit_logs_course_ts ON course_audit_logs(course_id, timestamp DESC);

  CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_label TEXT NOT NULL,
    summary TEXT NOT NULL,
    timestamp TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_inst_ts ON admin_audit_logs(institution_id, timestamp DESC);

  CREATE TABLE IF NOT EXISTS live_sessions (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    owner_id TEXT NOT NULL,
    owner_name TEXT,
    institution_id TEXT,
    course_id TEXT,
    require_authenticated_join INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL,
    state_revision INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_live_sessions_owner ON live_sessions(owner_id);
  CREATE INDEX IF NOT EXISTS idx_live_sessions_course ON live_sessions(course_id);

  CREATE TABLE IF NOT EXISTS live_questions (
    id TEXT NOT NULL,
    session_id TEXT NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    owner_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (session_id, id)
  );
  CREATE INDEX IF NOT EXISTS idx_live_questions_session_order ON live_questions(session_id, sort_order ASC);

  CREATE TABLE IF NOT EXISTS live_participants (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    student_user_id TEXT,
    rejoin_secret_hash TEXT,
    joined_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    is_synthetic INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_live_participants_session ON live_participants(session_id);

  CREATE TABLE IF NOT EXISTS live_responses (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
    participant_id TEXT NOT NULL REFERENCES live_participants(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL,
    question_version INTEGER NOT NULL,
    attempt_id TEXT NOT NULL,
    selected_option_id TEXT NOT NULL,
    is_correct INTEGER NOT NULL,
    confidence TEXT,
    submitted_at TEXT NOT NULL,
    duration_ms INTEGER,
    misconception_id TEXT,
    diagnostic_status TEXT NOT NULL,
    is_verification INTEGER NOT NULL DEFAULT 0,
    intervention_id TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_live_responses_session ON live_responses(session_id);
  CREATE INDEX IF NOT EXISTS idx_live_responses_participant ON live_responses(participant_id);

  CREATE TABLE IF NOT EXISTS live_interventions (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
    misconception_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    completed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_live_interventions_session ON live_interventions(session_id);

  CREATE TABLE IF NOT EXISTS question_bank (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    institution_id TEXT,
    source_type TEXT NOT NULL,
    subject TEXT NOT NULL,
    topic TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_question_bank_owner ON question_bank(owner_id);
  CREATE INDEX IF NOT EXISTS idx_question_bank_source ON question_bank(source_type);
`);

// =========================================================================
// TRANSACTION MANAGER (BEGIN IMMEDIATE + NESTED SAVEPOINT SUPPORT)
// =========================================================================
let txDepth = 0;
let onRollbackHook: (() => void) | null = null;

export function withTransaction<T>(fn: () => T): T {
  if (txDepth === 0) {
    sqliteDb.exec('BEGIN IMMEDIATE');
    txDepth = 1;
    try {
      const result = fn();
      sqliteDb.exec('COMMIT');
      txDepth = 0;
      return result;
    } catch (err) {
      try {
        sqliteDb.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure on closed/already-rolled-back transaction
      }
      txDepth = 0;
      onRollbackHook?.();
      throw err;
    }
  }

  const sp = `sp_${txDepth}`;
  sqliteDb.exec(`SAVEPOINT ${sp}`);
  txDepth += 1;
  try {
    const result = fn();
    sqliteDb.exec(`RELEASE SAVEPOINT ${sp}`);
    txDepth -= 1;
    return result;
  } catch (err) {
    try {
      sqliteDb.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
      sqliteDb.exec(`RELEASE SAVEPOINT ${sp}`);
    } catch {
      // Ignore savepoint cleanup error
    }
    txDepth -= 1;
    onRollbackHook?.();
    throw err;
  }
}

// =========================================================================
// PREPARED STATEMENTS FOR ACADEMIC & RBAC DIFF SYNC
// =========================================================================
const stmtUpsertInstitution = sqliteDb.prepare(`
  INSERT INTO institutions (
    id, name, short_code, domain, country, academic_year,
    institution_type, term_structure, minor_privacy_mode,
    sso_google_enabled, parent_portal_enabled, status, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    short_code = excluded.short_code,
    domain = excluded.domain,
    country = excluded.country,
    academic_year = excluded.academic_year,
    institution_type = excluded.institution_type,
    term_structure = excluded.term_structure,
    minor_privacy_mode = excluded.minor_privacy_mode,
    sso_google_enabled = excluded.sso_google_enabled,
    parent_portal_enabled = excluded.parent_portal_enabled,
    status = excluded.status,
    updated_at = excluded.updated_at
`);
const stmtDeleteInstitution = sqliteDb.prepare(`DELETE FROM institutions WHERE id = ?`);

const stmtUpsertStaff = sqliteDb.prepare(`
  INSERT INTO staff_accounts (
    id, email, full_name, title, department, role, institution_id,
    status, must_change_password, token_version, created_at, updated_at, last_login_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    email = excluded.email,
    full_name = excluded.full_name,
    title = excluded.title,
    department = excluded.department,
    role = excluded.role,
    institution_id = excluded.institution_id,
    status = excluded.status,
    must_change_password = excluded.must_change_password,
    token_version = excluded.token_version,
    updated_at = excluded.updated_at,
    last_login_at = excluded.last_login_at
`);
const stmtDeleteStaff = sqliteDb.prepare(`DELETE FROM staff_accounts WHERE id = ?`);

const stmtUpsertStaffCred = sqliteDb.prepare(`
  INSERT INTO staff_credentials (staff_id, salt_hex, hash_hex)
  VALUES (?, ?, ?)
  ON CONFLICT(staff_id) DO UPDATE SET
    salt_hex = excluded.salt_hex,
    hash_hex = excluded.hash_hex
`);
const stmtDeleteStaffCred = sqliteDb.prepare(`DELETE FROM staff_credentials WHERE staff_id = ?`);

const stmtUpsertStudent = sqliteDb.prepare(`
  INSERT INTO students (
    user_id, institution_id, student_id, first_name, last_name,
    email_enc, grade_level, homeroom, guardian_name_enc, guardian_email_enc,
    has_parent_portal_access, account_status, must_change_password,
    token_version, has_configured_password, anonymized_at,
    is_synthetic_demo, demo_archetype
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(user_id) DO UPDATE SET
    institution_id = excluded.institution_id,
    student_id = excluded.student_id,
    first_name = excluded.first_name,
    last_name = excluded.last_name,
    email_enc = excluded.email_enc,
    grade_level = excluded.grade_level,
    homeroom = excluded.homeroom,
    guardian_name_enc = excluded.guardian_name_enc,
    guardian_email_enc = excluded.guardian_email_enc,
    has_parent_portal_access = excluded.has_parent_portal_access,
    account_status = excluded.account_status,
    must_change_password = excluded.must_change_password,
    token_version = excluded.token_version,
    has_configured_password = excluded.has_configured_password,
    anonymized_at = excluded.anonymized_at,
    is_synthetic_demo = excluded.is_synthetic_demo,
    demo_archetype = excluded.demo_archetype
`);
const stmtDeleteStudent = sqliteDb.prepare(`DELETE FROM students WHERE user_id = ?`);

const stmtUpsertStudentCred = sqliteDb.prepare(`
  INSERT INTO student_credentials (user_id, salt_hex, hash_hex)
  VALUES (?, ?, ?)
  ON CONFLICT(user_id) DO UPDATE SET
    salt_hex = excluded.salt_hex,
    hash_hex = excluded.hash_hex
`);
const stmtDeleteStudentCred = sqliteDb.prepare(`DELETE FROM student_credentials WHERE user_id = ?`);

const stmtUpsertParentGuardian = sqliteDb.prepare(`
  INSERT INTO parent_guardians (
    id, institution_id, access_code_id, full_name, email_enc, relationship,
    linked_student_user_ids_json, status, token_version, salt_hex, hash_hex,
    created_at, last_login_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    institution_id = excluded.institution_id,
    access_code_id = excluded.access_code_id,
    full_name = excluded.full_name,
    email_enc = excluded.email_enc,
    relationship = excluded.relationship,
    linked_student_user_ids_json = excluded.linked_student_user_ids_json,
    status = excluded.status,
    token_version = excluded.token_version,
    salt_hex = excluded.salt_hex,
    hash_hex = excluded.hash_hex,
    last_login_at = excluded.last_login_at
`);
const stmtDeleteParentGuardian = sqliteDb.prepare(`DELETE FROM parent_guardians WHERE id = ?`);

const stmtUpsertCourse = sqliteDb.prepare(`
  INSERT INTO courses (
    id, owner_id, owner_name, institution_id, institution_name,
    course_code, course_title, academic_term, academic_year,
    archived, payload_json, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    owner_id = excluded.owner_id,
    owner_name = excluded.owner_name,
    institution_id = excluded.institution_id,
    institution_name = excluded.institution_name,
    course_code = excluded.course_code,
    course_title = excluded.course_title,
    academic_term = excluded.academic_term,
    academic_year = excluded.academic_year,
    archived = excluded.archived,
    payload_json = excluded.payload_json,
    updated_at = excluded.updated_at
`);
const stmtDeleteCourse = sqliteDb.prepare(`DELETE FROM courses WHERE id = ?`);

const stmtUpsertEnrolment = sqliteDb.prepare(`
  INSERT INTO enrolments (
    id, course_id, student_user_id, student_id, status, enrolled_at, withdrawn_at, group_name
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    student_id = excluded.student_id,
    status = excluded.status,
    withdrawn_at = excluded.withdrawn_at,
    group_name = excluded.group_name
`);
const stmtDeleteEnrolment = sqliteDb.prepare(`DELETE FROM enrolments WHERE id = ?`);

const stmtUpsertAssessment = sqliteDb.prepare(`
  INSERT INTO assessments (
    id, course_id, version, name, type, academic_week, status,
    release_status, published_at, max_marks, payload_json, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    version = excluded.version,
    name = excluded.name,
    type = excluded.type,
    academic_week = excluded.academic_week,
    status = excluded.status,
    release_status = excluded.release_status,
    published_at = excluded.published_at,
    max_marks = excluded.max_marks,
    payload_json = excluded.payload_json,
    updated_at = excluded.updated_at
`);
const stmtDeleteAssessment = sqliteDb.prepare(`DELETE FROM assessments WHERE id = ?`);

const stmtUpsertGrade = sqliteDb.prepare(`
  INSERT INTO grades (
    id, grade_key, course_id, assessment_id, assessment_version,
    student_user_id, student_id, item_marks_json, overall_comment_enc,
    updated_at, updated_by
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(grade_key) DO UPDATE SET
    id = excluded.id,
    assessment_version = excluded.assessment_version,
    student_id = excluded.student_id,
    item_marks_json = excluded.item_marks_json,
    overall_comment_enc = excluded.overall_comment_enc,
    updated_at = excluded.updated_at,
    updated_by = excluded.updated_by
`);
const stmtDeleteGrade = sqliteDb.prepare(`DELETE FROM grades WHERE grade_key = ?`);

const stmtUpsertRevision = sqliteDb.prepare(`
  INSERT INTO grade_revisions (
    id, course_id, assessment_id, student_user_id, item_id,
    previous_status, previous_marks, new_status, new_marks,
    reason, changed_by, changed_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    reason = excluded.reason
`);
const stmtDeleteRevision = sqliteDb.prepare(`DELETE FROM grade_revisions WHERE id = ?`);

const stmtInsertGradeImport = sqliteDb.prepare(`
  INSERT OR IGNORE INTO grade_imports (
    id, course_id, assessment_id, assessment_version, file_name,
    imported_by, imported_at, records_imported, overwritten_cells, summary
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const stmtUpsertRubric = sqliteDb.prepare(`
  INSERT INTO rubrics (
    id, course_id, assessment_id, name, version, approval_status,
    payload_json, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    version = excluded.version,
    approval_status = excluded.approval_status,
    payload_json = excluded.payload_json,
    updated_at = excluded.updated_at
`);
const stmtDeleteRubric = sqliteDb.prepare(`DELETE FROM rubrics WHERE id = ?`);

const stmtUpsertRubricEval = sqliteDb.prepare(`
  INSERT INTO rubric_evaluations (
    id, rubric_id, assessment_id, course_id, target_type,
    student_user_id, group_name, payload_json, evaluated_by, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    rubric_id = excluded.rubric_id,
    target_type = excluded.target_type,
    student_user_id = excluded.student_user_id,
    group_name = excluded.group_name,
    payload_json = excluded.payload_json,
    evaluated_by = excluded.evaluated_by,
    updated_at = excluded.updated_at
`);
const stmtDeleteRubricEval = sqliteDb.prepare(`DELETE FROM rubric_evaluations WHERE id = ?`);

const stmtUpsertBankExercise = sqliteDb.prepare(`
  INSERT INTO exercise_bank (
    id, course_id, title, text, max_marks, estimated_minutes,
    minutes_are_estimated, clo_allocations_json, chapter_ids_json,
    source, source_ref, used_in_assessment_ids_json, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    title = excluded.title,
    text = excluded.text,
    max_marks = excluded.max_marks,
    estimated_minutes = excluded.estimated_minutes,
    minutes_are_estimated = excluded.minutes_are_estimated,
    clo_allocations_json = excluded.clo_allocations_json,
    chapter_ids_json = excluded.chapter_ids_json,
    used_in_assessment_ids_json = excluded.used_in_assessment_ids_json
`);
const stmtDeleteBankExercise = sqliteDb.prepare(`DELETE FROM exercise_bank WHERE id = ?`);

const stmtInsertCourseAudit = sqliteDb.prepare(`
  INSERT OR IGNORE INTO course_audit_logs (
    id, course_id, category, actor_uid, actor_name, summary, timestamp
  ) VALUES (?, ?, ?, ?, ?, ?, ?)
`);

const stmtInsertAdminAudit = sqliteDb.prepare(`
  INSERT OR IGNORE INTO admin_audit_logs (
    id, institution_id, actor_id, actor_name, actor_role, action, target_label, summary, timestamp
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

// =========================================================================
// IN-MEMORY DIFF TRACKER (ENSURES O(CHANGED ROWS) ATOMIC PERSISTENCE)
// =========================================================================
interface SyncCache {
  institutions: Map<string, string>;
  staffAccounts: Map<string, string>;
  staffCredentials: Map<string, string>;
  students: Map<string, string>;
  studentCredentials: Map<string, string>;
  parentGuardians: Map<string, string>;
  courses: Map<string, string>;
  enrolments: Map<string, string>;
  assessments: Map<string, string>;
  grades: Map<string, string>;
  revisions: Map<string, string>;
  imports: Set<string>;
  rubrics: Map<string, string>;
  rubricEvaluations: Map<string, string>;
  exerciseBank: Map<string, string>;
  courseAudits: Set<string>;
  adminAudits: Set<string>;
}

const syncCache: SyncCache = {
  institutions: new Map(),
  staffAccounts: new Map(),
  staffCredentials: new Map(),
  students: new Map(),
  studentCredentials: new Map(),
  parentGuardians: new Map(),
  courses: new Map(),
  enrolments: new Map(),
  assessments: new Map(),
  grades: new Map(),
  revisions: new Map(),
  imports: new Set(),
  rubrics: new Map(),
  rubricEvaluations: new Map(),
  exerciseBank: new Map(),
  courseAudits: new Set(),
  adminAudits: new Set(),
};

function clearSyncCache(): void {
  syncCache.institutions.clear();
  syncCache.staffAccounts.clear();
  syncCache.staffCredentials.clear();
  syncCache.students.clear();
  syncCache.studentCredentials.clear();
  syncCache.parentGuardians.clear();
  syncCache.courses.clear();
  syncCache.enrolments.clear();
  syncCache.assessments.clear();
  syncCache.grades.clear();
  syncCache.revisions.clear();
  syncCache.imports.clear();
  syncCache.rubrics.clear();
  syncCache.rubricEvaluations.clear();
  syncCache.exerciseBank.clear();
  syncCache.courseAudits.clear();
  syncCache.adminAudits.clear();
}

onRollbackHook = () => {
  // Force next persist call to re-verify against SQLite if a transaction rolled back
  clearSyncCache();
};

function encryptGradeItemMarksJson(itemMarks: StudentAssessmentGrade['itemMarks']): string {
  const out: Record<string, unknown> = {};
  for (const [k, m] of Object.entries(itemMarks || {})) {
    out[k] = {
      itemId: m.itemId,
      status: m.status,
      earnedMarks: m.earnedMarks ?? null,
      commentEnc: m.comment ? encryptPii(m.comment) : null,
    };
  }
  return JSON.stringify(out);
}

function decryptGradeItemMarksJson(rawJson: string): StudentAssessmentGrade['itemMarks'] {
  const parsed = JSON.parse(rawJson) as Record<
    string,
    { itemId: string; status: StudentAssessmentGrade['itemMarks'][string]['status']; earnedMarks: number | null; comment?: string; commentEnc?: string | null }
  >;
  const out: StudentAssessmentGrade['itemMarks'] = {};
  for (const [k, m] of Object.entries(parsed || {})) {
    const comment = m.commentEnc ? decryptPii(m.commentEnc) : m.comment;
    out[k] = {
      itemId: m.itemId || k,
      status: m.status,
      earnedMarks: m.earnedMarks ?? null,
      ...(comment ? { comment } : {}),
    };
  }
  return out;
}

function encryptRubricEvalPayload(ev: RubricEvaluationRecord): string {
  const criterionScoresEnc: Record<string, unknown> = {};
  for (const [cid, cs] of Object.entries(ev.criterionScores || {})) {
    criterionScoresEnc[cid] = {
      criterionId: cs.criterionId,
      selectedLevelId: cs.selectedLevelId ?? null,
      awardedMarks: cs.awardedMarks ?? null,
      commentEnc: cs.comment ? encryptPii(cs.comment) : null,
    };
  }
  return JSON.stringify({
    ...ev,
    criterionScores: criterionScoresEnc,
    overallComment: undefined,
    overallCommentEnc: ev.overallComment ? encryptPii(ev.overallComment) : null,
    groupScoreSeparateNote: undefined,
    groupScoreSeparateNoteEnc: ev.groupScoreSeparateNote ? encryptPii(ev.groupScoreSeparateNote) : null,
  });
}

function decryptRubricEvalPayload(rawJson: string): RubricEvaluationRecord {
  const parsed = JSON.parse(rawJson) as RubricEvaluationRecord & {
    overallCommentEnc?: string | null;
    groupScoreSeparateNoteEnc?: string | null;
    criterionScores: Record<
      string,
      { criterionId: string; selectedLevelId?: string | null; awardedMarks: number | null; comment?: string; commentEnc?: string | null }
    >;
  };
  const criterionScores: RubricEvaluationRecord['criterionScores'] = {};
  for (const [cid, cs] of Object.entries(parsed.criterionScores || {})) {
    const comment = cs.commentEnc ? decryptPii(cs.commentEnc) : cs.comment;
    criterionScores[cid] = {
      criterionId: cs.criterionId || cid,
      selectedLevelId: cs.selectedLevelId ?? null,
      awardedMarks: cs.awardedMarks ?? null,
      ...(comment ? { comment } : {}),
    };
  }
  const overallComment = parsed.overallCommentEnc
    ? decryptPii(parsed.overallCommentEnc)
    : parsed.overallComment;
  const groupScoreSeparateNote = parsed.groupScoreSeparateNoteEnc
    ? decryptPii(parsed.groupScoreSeparateNoteEnc)
    : parsed.groupScoreSeparateNote;
  const clean: RubricEvaluationRecord = {
    id: parsed.id,
    rubricId: parsed.rubricId,
    assessmentId: parsed.assessmentId,
    courseId: parsed.courseId,
    targetType: parsed.targetType,
    studentUserId: parsed.studentUserId ?? null,
    groupName: parsed.groupName ?? null,
    groupMemberUserIds: parsed.groupMemberUserIds,
    groupScoreSeparateNote,
    individualContributionMarks: parsed.individualContributionMarks,
    criterionScores,
    overallComment,
    evaluatedBy: parsed.evaluatedBy,
    updatedAt: parsed.updatedAt,
  };
  return clean;
}

export function syncAcademicStateToSqlite(state: AcademicSqliteProjection): void {
  withTransaction(() => {
    const institutions = state.institutions || {};
    const staffAccounts = state.staffAccounts || {};
    const staffCredentials = state.staffCredentials || {};
    const students = state.studentsByUserId || {};
    const studentCredentials = state.studentCredentials || {};
    const parentGuardians = state.parentGuardians || {};
    const courses = state.courses || {};
    const enrolmentsById = new Map((state.enrolments || []).map((e) => [e.id, e]));
    const assessments = state.assessments || {};
    const grades = state.grades || {};
    const revisionsById = new Map((state.gradeRevisions || []).map((r) => [r.id, r]));
    const rubrics = state.rubrics || {};
    const rubricEvaluations = state.rubricEvaluations || {};
    const exerciseBank = state.exerciseBank || {};

    // 1. Delete removed child rows first (respecting FK child -> parent order)
    for (const id of Array.from(syncCache.exerciseBank.keys())) {
      if (!exerciseBank[id]) {
        stmtDeleteBankExercise.run(id);
        syncCache.exerciseBank.delete(id);
      }
    }
    for (const id of Array.from(syncCache.rubricEvaluations.keys())) {
      if (!rubricEvaluations[id]) {
        stmtDeleteRubricEval.run(id);
        syncCache.rubricEvaluations.delete(id);
      }
    }
    for (const id of Array.from(syncCache.rubrics.keys())) {
      if (!rubrics[id]) {
        stmtDeleteRubric.run(id);
        syncCache.rubrics.delete(id);
      }
    }
    for (const id of Array.from(syncCache.revisions.keys())) {
      if (!revisionsById.has(id)) {
        stmtDeleteRevision.run(id);
        syncCache.revisions.delete(id);
      }
    }
    for (const key of Array.from(syncCache.grades.keys())) {
      if (!grades[key]) {
        stmtDeleteGrade.run(key);
        syncCache.grades.delete(key);
      }
    }
    for (const id of Array.from(syncCache.assessments.keys())) {
      if (!assessments[id]) {
        stmtDeleteAssessment.run(id);
        syncCache.assessments.delete(id);
      }
    }
    for (const id of Array.from(syncCache.enrolments.keys())) {
      if (!enrolmentsById.has(id)) {
        stmtDeleteEnrolment.run(id);
        syncCache.enrolments.delete(id);
      }
    }
    for (const id of Array.from(syncCache.courses.keys())) {
      if (!courses[id]) {
        stmtDeleteCourse.run(id);
        syncCache.courses.delete(id);
      }
    }
    for (const id of Array.from(syncCache.parentGuardians.keys())) {
      if (!parentGuardians[id]) {
        stmtDeleteParentGuardian.run(id);
        syncCache.parentGuardians.delete(id);
      }
    }
    for (const uid of Array.from(syncCache.studentCredentials.keys())) {
      if (!studentCredentials[uid]) {
        stmtDeleteStudentCred.run(uid);
        syncCache.studentCredentials.delete(uid);
      }
    }
    for (const uid of Array.from(syncCache.students.keys())) {
      if (!students[uid]) {
        stmtDeleteStudent.run(uid);
        syncCache.students.delete(uid);
      }
    }
    for (const sid of Array.from(syncCache.staffCredentials.keys())) {
      if (!staffCredentials[sid]) {
        stmtDeleteStaffCred.run(sid);
        syncCache.staffCredentials.delete(sid);
      }
    }
    for (const sid of Array.from(syncCache.staffAccounts.keys())) {
      if (!staffAccounts[sid]) {
        stmtDeleteStaff.run(sid);
        syncCache.staffAccounts.delete(sid);
      }
    }
    for (const id of Array.from(syncCache.institutions.keys())) {
      if (!institutions[id]) {
        stmtDeleteInstitution.run(id);
        syncCache.institutions.delete(id);
      }
    }

    // 2. Upsert parent rows -> child rows (only when JSON fingerprint changed)
    for (const [id, inst] of Object.entries(institutions)) {
      const fp = JSON.stringify(inst);
      if (syncCache.institutions.get(id) !== fp) {
        stmtUpsertInstitution.run(
          String(inst.id),
          String(inst.name ?? ''),
          String(inst.shortCode ?? ''),
          String(inst.domain ?? ''),
          String(inst.country ?? ''),
          String(inst.academicYear ?? ''),
          inst.institutionType ?? 'university',
          inst.termStructure ?? 'semester_15w',
          inst.minorPrivacyMode ? 1 : 0,
          inst.ssoGoogleEnabled === false ? 0 : 1,
          inst.parentPortalEnabled ? 1 : 0,
          String(inst.status ?? 'active'),
          String(inst.createdAt ?? ''),
          String(inst.updatedAt ?? '')
        );
        syncCache.institutions.set(id, fp);
      }
    }

    for (const [id, staff] of Object.entries(staffAccounts)) {
      const fp = JSON.stringify(staff);
      if (syncCache.staffAccounts.get(id) !== fp) {
        stmtUpsertStaff.run(
          String(staff.id),
          String(staff.email ?? ''),
          String(staff.fullName ?? ''),
          String(staff.title ?? ''),
          String(staff.department ?? ''),
          String(staff.role ?? 'professor'),
          String(staff.institutionId ?? ''),
          String(staff.status ?? 'active'),
          staff.mustChangePassword ? 1 : 0,
          Number(staff.tokenVersion ?? 1),
          String(staff.createdAt ?? ''),
          String(staff.updatedAt ?? ''),
          staff.lastLoginAt ?? null
        );
        syncCache.staffAccounts.set(id, fp);
      }
    }

    for (const [sid, cred] of Object.entries(staffCredentials)) {
      if (!staffAccounts[sid]) continue;
      const fp = `${cred.saltHex}:${cred.hashHex}`;
      if (syncCache.staffCredentials.get(sid) !== fp) {
        stmtUpsertStaffCred.run(String(sid), String(cred.saltHex), String(cred.hashHex));
        syncCache.staffCredentials.set(sid, fp);
      }
    }

    for (const [uid, stu] of Object.entries(students)) {
      const fp = JSON.stringify(stu);
      if (syncCache.students.get(uid) !== fp) {
        stmtUpsertStudent.run(
          String(stu.userId),
          String(stu.institutionId ?? ''),
          String(stu.studentId ?? ''),
          String(stu.firstName ?? ''),
          String(stu.lastName ?? ''),
          encryptPii(stu.email),
          stu.gradeLevel ?? null,
          stu.homeroom ?? null,
          encryptPii(stu.guardianName),
          encryptPii(stu.guardianEmail),
          stu.hasParentPortalAccess ? 1 : 0,
          String(stu.accountStatus ?? 'active'),
          stu.mustChangePassword ? 1 : 0,
          Number(stu.tokenVersion ?? 1),
          stu.hasConfiguredPassword ? 1 : 0,
          stu.anonymizedAt ?? null,
          stu.isSyntheticDemo ? 1 : 0,
          stu.demoArchetype ?? null
        );
        syncCache.students.set(uid, fp);
      }
    }

    for (const [uid, cred] of Object.entries(studentCredentials)) {
      if (!students[uid]) continue;
      const fp = `${cred.saltHex}:${cred.hashHex}`;
      if (syncCache.studentCredentials.get(uid) !== fp) {
        stmtUpsertStudentCred.run(String(uid), String(cred.saltHex), String(cred.hashHex));
        syncCache.studentCredentials.set(uid, fp);
      }
    }

    for (const [id, pg] of Object.entries(parentGuardians)) {
      const fp = JSON.stringify(pg);
      if (syncCache.parentGuardians.get(id) !== fp) {
        stmtUpsertParentGuardian.run(
          String(pg.id),
          String(pg.institutionId ?? ''),
          String(pg.accessCodeId ?? ''),
          String(pg.fullName ?? ''),
          encryptPii(pg.email),
          String(pg.relationship ?? 'Parent / Guardian'),
          JSON.stringify(pg.linkedStudentUserIds || []),
          String(pg.status ?? 'active'),
          Number(pg.tokenVersion ?? 1),
          String(pg.saltHex),
          String(pg.hashHex),
          String(pg.createdAt ?? ''),
          pg.lastLoginAt ?? null
        );
        syncCache.parentGuardians.set(id, fp);
      }
    }

    for (const [id, course] of Object.entries(courses)) {
      const payloadJson = JSON.stringify(course);
      if (syncCache.courses.get(id) !== payloadJson) {
        stmtUpsertCourse.run(
          String(course.id),
          String(course.ownerId ?? ''),
          String(course.ownerName ?? ''),
          String(course.institutionId ?? ''),
          String(course.institutionName ?? ''),
          String(course.courseCode ?? ''),
          String(course.courseTitle ?? ''),
          String(course.academicTerm ?? ''),
          String(course.academicYear ?? ''),
          course.archived ? 1 : 0,
          payloadJson,
          String(course.createdAt ?? ''),
          String(course.updatedAt ?? '')
        );
        syncCache.courses.set(id, payloadJson);
      }
    }

    for (const [id, enrol] of enrolmentsById.entries()) {
      if (!courses[enrol.courseId] || !students[enrol.studentUserId]) continue;
      const fp = JSON.stringify(enrol);
      if (syncCache.enrolments.get(id) !== fp) {
        stmtUpsertEnrolment.run(
          String(enrol.id),
          String(enrol.courseId),
          String(enrol.studentUserId),
          String(enrol.studentId ?? ''),
          String(enrol.status ?? 'active'),
          String(enrol.enrolledAt ?? ''),
          enrol.withdrawnAt ?? null,
          enrol.groupName ?? null
        );
        syncCache.enrolments.set(id, fp);
      }
    }

    for (const [id, ass] of Object.entries(assessments)) {
      if (!courses[ass.courseId]) continue;
      const payloadJson = JSON.stringify(ass);
      if (syncCache.assessments.get(id) !== payloadJson) {
        stmtUpsertAssessment.run(
          String(ass.id),
          String(ass.courseId),
          Number(ass.version ?? 1),
          String(ass.name ?? ''),
          String(ass.type ?? 'test'),
          Number(ass.academicWeek ?? 1),
          String(ass.status ?? 'draft'),
          String(ass.releaseStatus ?? 'draft'),
          ass.publishedAt ?? null,
          ass.maxMarks ?? null,
          payloadJson,
          String(ass.createdAt ?? ''),
          String(ass.updatedAt ?? '')
        );
        syncCache.assessments.set(id, payloadJson);
      }
    }

    for (const [key, g] of Object.entries(grades)) {
      if (!courses[g.courseId] || !assessments[g.assessmentId] || !students[g.studentUserId]) continue;
      const fp = JSON.stringify(g);
      if (syncCache.grades.get(key) !== fp) {
        stmtUpsertGrade.run(
          String(g.id),
          String(key),
          String(g.courseId),
          String(g.assessmentId),
          Number(g.assessmentVersion ?? 1),
          String(g.studentUserId),
          String(g.studentId ?? ''),
          encryptGradeItemMarksJson(g.itemMarks),
          encryptPii(g.overallComment),
          String(g.updatedAt ?? ''),
          String(g.updatedBy ?? '')
        );
        syncCache.grades.set(key, fp);
      }
    }

    for (const [id, rev] of revisionsById.entries()) {
      if (!courses[rev.courseId]) continue;
      const fp = JSON.stringify(rev);
      if (syncCache.revisions.get(id) !== fp) {
        stmtUpsertRevision.run(
          String(rev.id),
          String(rev.courseId),
          String(rev.assessmentId),
          String(rev.studentUserId),
          String(rev.itemId),
          rev.previousStatus ?? null,
          rev.previousMarks ?? null,
          String(rev.newStatus),
          rev.newMarks ?? null,
          rev.reason ?? null,
          String(rev.changedBy ?? ''),
          String(rev.changedAt ?? '')
        );
        syncCache.revisions.set(id, fp);
      }
    }

    for (const imp of state.gradeImports || []) {
      if (!courses[imp.courseId] || syncCache.imports.has(imp.id)) continue;
      stmtInsertGradeImport.run(
        String(imp.id),
        String(imp.courseId),
        String(imp.assessmentId),
        Number(imp.assessmentVersion ?? 1),
        String(imp.fileName ?? ''),
        String(imp.importedBy ?? ''),
        String(imp.importedAt ?? ''),
        Number(imp.recordsImported ?? 0),
        Number(imp.overwrittenCells ?? 0),
        String(imp.summary ?? '')
      );
      syncCache.imports.add(imp.id);
    }

    for (const [id, r] of Object.entries(rubrics)) {
      if (!courses[r.courseId]) continue;
      const payloadJson = JSON.stringify(r);
      if (syncCache.rubrics.get(id) !== payloadJson) {
        stmtUpsertRubric.run(
          String(r.id),
          String(r.courseId),
          String(r.assessmentId),
          String(r.name ?? ''),
          Number(r.version ?? 1),
          String(r.approvalStatus ?? 'draft'),
          payloadJson,
          String(r.createdAt ?? ''),
          String(r.updatedAt ?? '')
        );
        syncCache.rubrics.set(id, payloadJson);
      }
    }

    for (const [id, ev] of Object.entries(rubricEvaluations)) {
      if (!courses[ev.courseId]) continue;
      const fp = JSON.stringify(ev);
      if (syncCache.rubricEvaluations.get(id) !== fp) {
        stmtUpsertRubricEval.run(
          String(ev.id),
          String(ev.rubricId),
          String(ev.assessmentId),
          String(ev.courseId),
          String(ev.targetType ?? 'individual'),
          ev.studentUserId ?? null,
          ev.groupName ?? null,
          encryptRubricEvalPayload(ev),
          String(ev.evaluatedBy ?? ''),
          String(ev.updatedAt ?? '')
        );
        syncCache.rubricEvaluations.set(id, fp);
      }
    }

    for (const [id, ex] of Object.entries(exerciseBank)) {
      if (!courses[ex.courseId]) continue;
      const fp = JSON.stringify(ex);
      if (syncCache.exerciseBank.get(id) !== fp) {
        stmtUpsertBankExercise.run(
          String(ex.id),
          String(ex.courseId),
          String(ex.title ?? ''),
          String(ex.text ?? ''),
          Number(ex.maxMarks ?? 0),
          Number(ex.estimatedMinutes ?? 5),
          ex.minutesAreEstimated ? 1 : 0,
          JSON.stringify(ex.cloAllocations || {}),
          JSON.stringify(ex.chapterIds || []),
          String(ex.source ?? 'manual'),
          ex.sourceRef ?? null,
          JSON.stringify(ex.usedInAssessmentIds || []),
          String(ex.createdAt ?? '')
        );
        syncCache.exerciseBank.set(id, fp);
      }
    }

    for (const log of state.auditLogs || []) {
      if (syncCache.courseAudits.has(log.id)) continue;
      stmtInsertCourseAudit.run(
        String(log.id),
        String(log.courseId ?? ''),
        String(log.category ?? 'syllabus'),
        String(log.actorUid ?? ''),
        String(log.actorName ?? ''),
        String(log.summary ?? ''),
        String(log.timestamp ?? '')
      );
      syncCache.courseAudits.add(log.id);
    }

    for (const log of state.adminAuditLogs || []) {
      if (syncCache.adminAudits.has(log.id)) continue;
      stmtInsertAdminAudit.run(
        String(log.id),
        String(log.institutionId ?? ''),
        String(log.actorId ?? ''),
        String(log.actorName ?? ''),
        String(log.actorRole ?? 'system'),
        String(log.action ?? ''),
        String(log.targetLabel ?? ''),
        String(log.summary ?? ''),
        String(log.timestamp ?? '')
      );
      syncCache.adminAudits.add(log.id);
    }
  });
}

// =========================================================================
// STARTUP LOAD & AUTOMATIC ONE-TIME LEGACY JSON -> SQLITE WAL MIGRATION
// =========================================================================
function isSqliteAcademicEmpty(): boolean {
  const row = sqliteDb
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM institutions) +
         (SELECT COUNT(*) FROM staff_accounts) +
         (SELECT COUNT(*) FROM students) +
         (SELECT COUNT(*) FROM courses) AS total`
    )
    .get() as { total: number } | undefined;
  return (row?.total ?? 0) === 0;
}

function stripSyntheticDemoRecords(raw: Partial<AcademicSqliteProjection>): AcademicSqliteProjection {
  const state: AcademicSqliteProjection = {
    courses: { ...(raw.courses || {}) },
    studentsByUserId: { ...(raw.studentsByUserId || {}) },
    enrolments: [...(raw.enrolments || [])],
    assessments: { ...(raw.assessments || {}) },
    grades: { ...(raw.grades || {}) },
    gradeRevisions: [...(raw.gradeRevisions || [])],
    gradeImports: [...(raw.gradeImports || [])],
    rubrics: { ...(raw.rubrics || {}) },
    rubricEvaluations: { ...(raw.rubricEvaluations || {}) },
    auditLogs: [...(raw.auditLogs || [])],
    exerciseBank: { ...(raw.exerciseBank || {}) },
    institutions: { ...(raw.institutions || {}) },
    staffAccounts: { ...(raw.staffAccounts || {}) },
    staffCredentials: { ...(raw.staffCredentials || {}) },
    studentCredentials: { ...(raw.studentCredentials || {}) },
    parentGuardians: { ...(raw.parentGuardians || {}) },
    adminAuditLogs: [...(raw.adminAuditLogs || [])],
  };

  const demoCourseIds = new Set<string>();
  for (const [id, c] of Object.entries(state.courses)) {
    if (c.isDemonstrationCourse) {
      demoCourseIds.add(id);
      delete state.courses[id];
    }
  }
  const demoStudentUids = new Set<string>();
  for (const [uid, s] of Object.entries(state.studentsByUserId)) {
    if (s.isSyntheticDemo) {
      demoStudentUids.add(uid);
      delete state.studentsByUserId[uid];
    }
  }

  state.enrolments = state.enrolments.filter(
    (e) => !demoCourseIds.has(e.courseId) && !demoStudentUids.has(e.studentUserId)
  );
  for (const [id, a] of Object.entries(state.assessments)) {
    if (demoCourseIds.has(a.courseId)) delete state.assessments[id];
  }
  for (const [k, g] of Object.entries(state.grades)) {
    if (demoCourseIds.has(g.courseId) || demoStudentUids.has(g.studentUserId)) {
      delete state.grades[k];
    }
  }
  for (const [id, r] of Object.entries(state.rubrics)) {
    if (demoCourseIds.has(r.courseId)) delete state.rubrics[id];
  }
  for (const [id, ev] of Object.entries(state.rubricEvaluations)) {
    if (demoCourseIds.has(ev.courseId)) delete state.rubricEvaluations[id];
  }
  for (const [id, ex] of Object.entries(state.exerciseBank)) {
    if (demoCourseIds.has(ex.courseId)) delete state.exerciseBank[id];
  }
  state.gradeRevisions = state.gradeRevisions.filter((r) => !demoCourseIds.has(r.courseId));
  state.gradeImports = state.gradeImports.filter((imp) => !demoCourseIds.has(imp.courseId));
  state.auditLogs = state.auditLogs.filter((l) => !demoCourseIds.has(l.courseId));

  for (const [uid, stu] of Object.entries(state.studentsByUserId)) {
    stu.hasConfiguredPassword = Boolean(state.studentCredentials[uid]);
    if (!stu.accountStatus) stu.accountStatus = 'active';
    if (typeof stu.tokenVersion !== 'number') stu.tokenVersion = 1;
  }

  return state;
}

function runOneTimeLegacyJsonMigrationIfNeeded(): void {
  if (!isSqliteAcademicEmpty()) return;

  const candidatePaths = [
    process.env.ACADEMIC_STATE_PATH
      ? path.resolve(process.env.ACADEMIC_STATE_PATH)
      : path.resolve(process.cwd(), 'data', 'academic-state.json'),
    path.resolve(process.cwd(), '.conceptlens_academic_state.json'),
  ];

  for (const legacyPath of candidatePaths) {
    if (!fs.existsSync(legacyPath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(legacyPath, 'utf8')) as Partial<AcademicSqliteProjection>;
      if (parsed && typeof parsed === 'object') {
        const cleaned = stripSyntheticDemoRecords(parsed);
        syncAcademicStateToSqlite(cleaned);
      }
      const backupPath = `${legacyPath}.migrated-backup`;
      fs.renameSync(legacyPath, backupPath);
    } catch (err) {
      const corruptBackup = `${legacyPath}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(legacyPath, corruptBackup);
      } catch {
        // Ignore rename failure
      }
      console.error(`Legacy academic JSON could not be migrated; preserved at ${corruptBackup}:`, err);
    }
  }
}

export function loadAcademicStateFromSqlite(): AcademicSqliteProjection {
  runOneTimeLegacyJsonMigrationIfNeeded();
  clearSyncCache();

  const state: AcademicSqliteProjection = {
    courses: {},
    studentsByUserId: {},
    enrolments: [],
    assessments: {},
    grades: {},
    gradeRevisions: [],
    gradeImports: [],
    rubrics: {},
    rubricEvaluations: {},
    auditLogs: [],
    exerciseBank: {},
    institutions: {},
    staffAccounts: {},
    staffCredentials: {},
    studentCredentials: {},
    parentGuardians: {},
    adminAuditLogs: [],
  };

  const instRows = sqliteDb.prepare(`SELECT * FROM institutions`).all() as Array<Record<string, unknown>>;
  for (const r of instRows) {
    const inst: InstitutionRecord = {
      id: String(r.id),
      name: String(r.name),
      shortCode: String(r.short_code),
      domain: String(r.domain),
      country: String(r.country),
      academicYear: String(r.academic_year),
      institutionType: r.institution_type === 'school' ? 'school' : 'university',
      termStructure:
        r.term_structure === 'trimester_36w' || r.term_structure === 'quarter_36w'
          ? r.term_structure
          : 'semester_15w',
      minorPrivacyMode: Boolean(r.minor_privacy_mode),
      ssoGoogleEnabled: Number(r.sso_google_enabled ?? 1) !== 0,
      parentPortalEnabled: Boolean(r.parent_portal_enabled),
      status: r.status === 'suspended' ? 'suspended' : 'active',
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
    state.institutions[inst.id] = inst;
    syncCache.institutions.set(inst.id, JSON.stringify(inst));
  }

  const staffRows = sqliteDb.prepare(`SELECT * FROM staff_accounts`).all() as Array<Record<string, unknown>>;
  for (const r of staffRows) {
    const staff: StaffAccountDbRecord = {
      id: String(r.id),
      email: String(r.email),
      fullName: String(r.full_name),
      title: String(r.title),
      department: String(r.department),
      role: r.role as StaffRole,
      institutionId: String(r.institution_id),
      status: r.status === 'suspended' ? 'suspended' : 'active',
      mustChangePassword: Boolean(r.must_change_password),
      tokenVersion: Number(r.token_version ?? 1),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
    };
    state.staffAccounts[staff.id] = staff;
    syncCache.staffAccounts.set(staff.id, JSON.stringify(staff));
  }

  const staffCredRows = sqliteDb.prepare(`SELECT * FROM staff_credentials`).all() as Array<Record<string, unknown>>;
  for (const r of staffCredRows) {
    const sid = String(r.staff_id);
    const cred: StoredCredentialRow = {
      saltHex: String(r.salt_hex),
      hashHex: String(r.hash_hex),
    };
    state.staffCredentials[sid] = cred;
    syncCache.staffCredentials.set(sid, `${cred.saltHex}:${cred.hashHex}`);
  }

  const stuCredRows = sqliteDb.prepare(`SELECT * FROM student_credentials`).all() as Array<Record<string, unknown>>;
  for (const r of stuCredRows) {
    const uid = String(r.user_id);
    const cred: StoredCredentialRow = {
      saltHex: String(r.salt_hex),
      hashHex: String(r.hash_hex),
    };
    state.studentCredentials[uid] = cred;
    syncCache.studentCredentials.set(uid, `${cred.saltHex}:${cred.hashHex}`);
  }

  const stuRows = sqliteDb.prepare(`SELECT * FROM students`).all() as Array<Record<string, unknown>>;
  for (const r of stuRows) {
    const uid = String(r.user_id);
    const email = decryptPii(r.email_enc as string | null | undefined);
    const guardianName = decryptPii(r.guardian_name_enc as string | null | undefined);
    const guardianEmail = decryptPii(r.guardian_email_enc as string | null | undefined);
    const stu: StudentProfile = {
      userId: uid,
      institutionId: String(r.institution_id),
      studentId: String(r.student_id),
      firstName: String(r.first_name),
      lastName: String(r.last_name),
      ...(email ? { email } : {}),
      ...(r.grade_level ? { gradeLevel: String(r.grade_level) } : {}),
      ...(r.homeroom ? { homeroom: String(r.homeroom) } : {}),
      ...(guardianName ? { guardianName } : {}),
      ...(guardianEmail ? { guardianEmail } : {}),
      hasParentPortalAccess: Boolean(r.has_parent_portal_access),
      accountStatus: (r.account_status as StudentProfile['accountStatus']) || 'active',
      mustChangePassword: Boolean(r.must_change_password),
      tokenVersion: Number(r.token_version ?? 1),
      hasConfiguredPassword: Boolean(state.studentCredentials[uid] || r.has_configured_password),
      anonymizedAt: r.anonymized_at ? String(r.anonymized_at) : null,
      isSyntheticDemo: Boolean(r.is_synthetic_demo),
      ...(r.demo_archetype ? { demoArchetype: r.demo_archetype as StudentProfile['demoArchetype'] } : {}),
    };
    state.studentsByUserId[uid] = stu;
    syncCache.students.set(uid, JSON.stringify(stu));
  }

  const pgRows = sqliteDb.prepare(`SELECT * FROM parent_guardians`).all() as Array<Record<string, unknown>>;
  for (const r of pgRows) {
    const email = decryptPii(r.email_enc as string | null | undefined);
    const pg: ParentGuardianInternal = {
      id: String(r.id),
      institutionId: String(r.institution_id),
      accessCodeId: String(r.access_code_id),
      fullName: String(r.full_name),
      ...(email ? { email } : {}),
      relationship: String(r.relationship || 'Parent / Guardian'),
      linkedStudentUserIds: JSON.parse(String(r.linked_student_user_ids_json || '[]')) as string[],
      status: r.status === 'suspended' ? 'suspended' : 'active',
      tokenVersion: Number(r.token_version ?? 1),
      saltHex: String(r.salt_hex),
      hashHex: String(r.hash_hex),
      createdAt: String(r.created_at),
      lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
    };
    state.parentGuardians[pg.id] = pg;
    syncCache.parentGuardians.set(pg.id, JSON.stringify(pg));
  }

  const courseRows = sqliteDb.prepare(`SELECT payload_json FROM courses`).all() as Array<{ payload_json: string }>;
  for (const r of courseRows) {
    const course = JSON.parse(r.payload_json) as CourseRecord;
    state.courses[course.id] = course;
    syncCache.courses.set(course.id, r.payload_json);
  }

  const enrolRows = sqliteDb.prepare(`SELECT * FROM enrolments`).all() as Array<Record<string, unknown>>;
  for (const r of enrolRows) {
    const enrol: CourseEnrolment = {
      id: String(r.id),
      courseId: String(r.course_id),
      studentUserId: String(r.student_user_id),
      studentId: String(r.student_id),
      status: r.status as CourseEnrolment['status'],
      enrolledAt: String(r.enrolled_at),
      withdrawnAt: r.withdrawn_at ? String(r.withdrawn_at) : null,
      ...(r.group_name ? { groupName: String(r.group_name) } : {}),
    };
    state.enrolments.push(enrol);
    syncCache.enrolments.set(enrol.id, JSON.stringify(enrol));
  }

  const assRows = sqliteDb.prepare(`SELECT payload_json FROM assessments`).all() as Array<{ payload_json: string }>;
  for (const r of assRows) {
    const ass = JSON.parse(r.payload_json) as CourseAssessment;
    state.assessments[ass.id] = ass;
    syncCache.assessments.set(ass.id, r.payload_json);
  }

  const gradeRows = sqliteDb.prepare(`SELECT * FROM grades`).all() as Array<Record<string, unknown>>;
  for (const r of gradeRows) {
    const key = String(r.grade_key);
    const overallComment = decryptPii(r.overall_comment_enc as string | null | undefined);
    const g: StudentAssessmentGrade = {
      id: String(r.id),
      courseId: String(r.course_id),
      assessmentId: String(r.assessment_id),
      assessmentVersion: Number(r.assessment_version),
      studentUserId: String(r.student_user_id),
      studentId: String(r.student_id),
      itemMarks: decryptGradeItemMarksJson(String(r.item_marks_json)),
      ...(overallComment ? { overallComment } : {}),
      updatedAt: String(r.updated_at),
      updatedBy: String(r.updated_by),
    };
    state.grades[key] = g;
    syncCache.grades.set(key, JSON.stringify(g));
  }

  const revRows = sqliteDb
    .prepare(`SELECT * FROM grade_revisions ORDER BY changed_at DESC`)
    .all() as Array<Record<string, unknown>>;
  for (const r of revRows) {
    const rev: GradeRevisionRecord = {
      id: String(r.id),
      courseId: String(r.course_id),
      assessmentId: String(r.assessment_id),
      studentUserId: String(r.student_user_id),
      itemId: String(r.item_id),
      previousStatus: r.previous_status ? (String(r.previous_status) as GradeRevisionRecord['previousStatus']) : null,
      previousMarks: typeof r.previous_marks === 'number' ? r.previous_marks : null,
      newStatus: String(r.new_status) as GradeRevisionRecord['newStatus'],
      newMarks: typeof r.new_marks === 'number' ? r.new_marks : null,
      ...(r.reason ? { reason: String(r.reason) } : {}),
      changedBy: String(r.changed_by),
      changedAt: String(r.changed_at),
    };
    state.gradeRevisions.push(rev);
    syncCache.revisions.set(rev.id, JSON.stringify(rev));
  }

  const impRows = sqliteDb
    .prepare(`SELECT * FROM grade_imports ORDER BY imported_at DESC`)
    .all() as Array<Record<string, unknown>>;
  for (const r of impRows) {
    const imp: GradeImportAudit = {
      id: String(r.id),
      courseId: String(r.course_id),
      assessmentId: String(r.assessment_id),
      assessmentVersion: Number(r.assessment_version),
      fileName: String(r.file_name),
      importedBy: String(r.imported_by),
      importedAt: String(r.imported_at),
      recordsImported: Number(r.records_imported),
      overwrittenCells: Number(r.overwritten_cells),
      summary: String(r.summary),
    };
    state.gradeImports.push(imp);
    syncCache.imports.add(imp.id);
  }

  const rubricRows = sqliteDb.prepare(`SELECT payload_json FROM rubrics`).all() as Array<{ payload_json: string }>;
  for (const r of rubricRows) {
    const rubric = JSON.parse(r.payload_json) as AssessmentRubric;
    state.rubrics[rubric.id] = rubric;
    syncCache.rubrics.set(rubric.id, r.payload_json);
  }

  const evalRows = sqliteDb
    .prepare(`SELECT payload_json FROM rubric_evaluations`)
    .all() as Array<{ payload_json: string }>;
  for (const r of evalRows) {
    const ev = decryptRubricEvalPayload(r.payload_json);
    state.rubricEvaluations[ev.id] = ev;
    syncCache.rubricEvaluations.set(ev.id, JSON.stringify(ev));
  }

  const bankRows = sqliteDb.prepare(`SELECT * FROM exercise_bank`).all() as Array<Record<string, unknown>>;
  for (const r of bankRows) {
    const ex: BankExerciseDbRecord = {
      id: String(r.id),
      courseId: String(r.course_id),
      title: String(r.title),
      text: String(r.text),
      maxMarks: Number(r.max_marks),
      estimatedMinutes: Number(r.estimated_minutes),
      minutesAreEstimated: Boolean(r.minutes_are_estimated),
      cloAllocations: JSON.parse(String(r.clo_allocations_json || '{}')) as Record<string, number>,
      chapterIds: JSON.parse(String(r.chapter_ids_json || '[]')) as string[],
      source: r.source === 'imported_from_assessment' ? 'imported_from_assessment' : 'manual',
      ...(r.source_ref ? { sourceRef: String(r.source_ref) } : {}),
      usedInAssessmentIds: JSON.parse(String(r.used_in_assessment_ids_json || '[]')) as string[],
      createdAt: String(r.created_at),
    };
    state.exerciseBank[ex.id] = ex;
    syncCache.exerciseBank.set(ex.id, JSON.stringify(ex));
  }

  const courseAuditRows = sqliteDb
    .prepare(`SELECT * FROM course_audit_logs ORDER BY timestamp DESC`)
    .all() as Array<Record<string, unknown>>;
  for (const r of courseAuditRows) {
    const log: AuditLogEntry = {
      id: String(r.id),
      courseId: String(r.course_id),
      category: String(r.category) as AuditLogEntry['category'],
      actorUid: String(r.actor_uid),
      actorName: String(r.actor_name),
      summary: String(r.summary),
      timestamp: String(r.timestamp),
    };
    state.auditLogs.push(log);
    syncCache.courseAudits.add(log.id);
  }

  const adminAuditRows = sqliteDb
    .prepare(`SELECT * FROM admin_audit_logs ORDER BY timestamp DESC`)
    .all() as Array<Record<string, unknown>>;
  for (const r of adminAuditRows) {
    const log: AdminAuditEntry = {
      id: String(r.id),
      institutionId: String(r.institution_id),
      actorId: String(r.actor_id),
      actorName: String(r.actor_name),
      actorRole: String(r.actor_role) as AdminAuditEntry['actorRole'],
      action: String(r.action) as AdminAuditEntry['action'],
      targetLabel: String(r.target_label),
      summary: String(r.summary),
      timestamp: String(r.timestamp),
    };
    state.adminAuditLogs.push(log);
    syncCache.adminAudits.add(log.id);
  }

  return state;
}

// =========================================================================
// CLASSROOM LIVE SESSIONS & QUESTION BANK SQLITE PERSISTENCE HELPERS
// =========================================================================
const stmtUpsertLiveSession = sqliteDb.prepare(`
  INSERT INTO live_sessions (
    id, code, owner_id, owner_name, institution_id, course_id,
    require_authenticated_join, state, state_revision, payload_json, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    code = excluded.code,
    owner_id = excluded.owner_id,
    owner_name = excluded.owner_name,
    institution_id = excluded.institution_id,
    course_id = excluded.course_id,
    require_authenticated_join = excluded.require_authenticated_join,
    state = excluded.state,
    state_revision = excluded.state_revision,
    payload_json = excluded.payload_json,
    updated_at = excluded.updated_at
`);

const stmtDeleteLiveSession = sqliteDb.prepare(`DELETE FROM live_sessions WHERE id = ?`);

const stmtDeleteSessionQuestions = sqliteDb.prepare(`DELETE FROM live_questions WHERE session_id = ?`);
const stmtUpsertLiveQuestion = sqliteDb.prepare(`
  INSERT INTO live_questions (
    id, session_id, sort_order, owner_id, version, payload_json, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(session_id, id) DO UPDATE SET
    sort_order = excluded.sort_order,
    owner_id = excluded.owner_id,
    version = excluded.version,
    payload_json = excluded.payload_json,
    updated_at = excluded.updated_at
`);

const stmtUpsertLiveParticipant = sqliteDb.prepare(`
  INSERT INTO live_participants (
    id, session_id, display_name, student_user_id, rejoin_secret_hash,
    joined_at, last_seen_at, is_synthetic
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    display_name = excluded.display_name,
    student_user_id = excluded.student_user_id,
    rejoin_secret_hash = excluded.rejoin_secret_hash,
    last_seen_at = excluded.last_seen_at
`);
const stmtScrubStudentParticipantPii = sqliteDb.prepare(
  `UPDATE live_participants SET display_name = 'Redacted Student' WHERE student_user_id = ?`
);

const stmtInsertLiveResponse = sqliteDb.prepare(`
  INSERT OR REPLACE INTO live_responses (
    id, session_id, participant_id, question_id, question_version,
    attempt_id, selected_option_id, is_correct, confidence, submitted_at,
    duration_ms, misconception_id, diagnostic_status, is_verification, intervention_id
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const stmtUpsertLiveIntervention = sqliteDb.prepare(`
  INSERT INTO live_interventions (
    id, session_id, misconception_id, payload_json, created_at, completed_at
  ) VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    payload_json = excluded.payload_json,
    completed_at = excluded.completed_at
`);

const stmtDeleteSessionParticipants = sqliteDb.prepare(`DELETE FROM live_participants WHERE session_id = ?`);
const stmtDeleteSessionResponses = sqliteDb.prepare(`DELETE FROM live_responses WHERE session_id = ?`);
const stmtDeleteSessionInterventions = sqliteDb.prepare(`DELETE FROM live_interventions WHERE session_id = ?`);

const stmtUpsertQuestionBank = sqliteDb.prepare(`
  INSERT INTO question_bank (
    id, owner_id, institution_id, source_type, subject, topic, payload_json, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    owner_id = excluded.owner_id,
    institution_id = excluded.institution_id,
    source_type = excluded.source_type,
    subject = excluded.subject,
    topic = excluded.topic,
    payload_json = excluded.payload_json,
    updated_at = excluded.updated_at
`);
const stmtDeleteQuestionBank = sqliteDb.prepare(`DELETE FROM question_bank WHERE id = ?`);

export function dbSaveLiveSession(session: ClassroomSession): void {
  stmtUpsertLiveSession.run(
    session.id,
    session.code.toUpperCase(),
    session.ownerId,
    session.ownerName ?? null,
    session.institutionId ?? null,
    session.courseId ?? null,
    session.requireAuthenticatedJoin ? 1 : 0,
    session.state,
    session.stateRevision,
    JSON.stringify(session),
    session.createdAt,
    session.updatedAt
  );
}

export function dbReplaceSessionQuestions(sessionId: string, questions: DiagnosticQuestion[]): void {
  withTransaction(() => {
    stmtDeleteSessionQuestions.run(sessionId);
    questions.forEach((q, idx) => {
      stmtUpsertLiveQuestion.run(
        q.id,
        sessionId,
        idx,
        q.ownerId,
        q.version,
        JSON.stringify(q),
        q.createdAt,
        q.updatedAt
      );
    });
  });
}

export function dbSaveLiveParticipant(participant: ClassroomParticipant): void {
  stmtUpsertLiveParticipant.run(
    participant.id,
    participant.sessionId,
    participant.displayName,
    participant.studentUserId ?? null,
    participant.rejoinSecretHash ?? null,
    participant.joinedAt,
    participant.lastSeenAt,
    participant.isSynthetic ? 1 : 0
  );
}

export function dbScrubLiveParticipantByStudentUserId(studentUserId: string): void {
  stmtScrubStudentParticipantPii.run(studentUserId);
}

export function dbSaveLiveResponse(response: StudentResponse): void {
  stmtInsertLiveResponse.run(
    response.id,
    response.sessionId,
    response.participantId,
    response.questionId,
    response.questionVersion,
    response.attemptId,
    response.selectedOptionId,
    response.isCorrect ? 1 : 0,
    response.confidence ?? null,
    response.submittedAt,
    response.durationMs ?? null,
    response.misconceptionId ?? null,
    response.diagnosticStatus,
    response.isVerification ? 1 : 0,
    response.interventionId ?? null
  );
}

export function dbSaveLiveIntervention(intervention: InterventionRecord): void {
  stmtUpsertLiveIntervention.run(
    intervention.id,
    intervention.sessionId,
    intervention.misconceptionId,
    JSON.stringify(intervention),
    intervention.createdAt,
    intervention.completedAt ?? null
  );
}

export function dbResetLiveSessionChildren(session: ClassroomSession): void {
  withTransaction(() => {
    stmtDeleteSessionResponses.run(session.id);
    stmtDeleteSessionParticipants.run(session.id);
    stmtDeleteSessionInterventions.run(session.id);
    dbSaveLiveSession(session);
  });
}

export function dbDeleteLiveSession(sessionId: string): void {
  stmtDeleteLiveSession.run(sessionId);
}

export function dbSaveQuestionBankItem(question: DiagnosticQuestion): void {
  stmtUpsertQuestionBank.run(
    question.id,
    question.ownerId,
    question.institutionId ?? null,
    question.sourceType,
    question.subject,
    question.topic,
    JSON.stringify(question),
    question.createdAt,
    question.updatedAt
  );
}

export function dbDeleteQuestionBankItem(questionId: string): void {
  stmtDeleteQuestionBank.run(questionId);
}

export function loadClassroomStateFromSqlite(): {
  sessions: Array<{
    session: ClassroomSession;
    questions: DiagnosticQuestion[];
    participants: ClassroomParticipant[];
    responses: StudentResponse[];
    interventions: InterventionRecord[];
  }>;
  questionBank: DiagnosticQuestion[];
} {
  const sessionRows = sqliteDb.prepare(`SELECT payload_json FROM live_sessions`).all() as Array<{
    payload_json: string;
  }>;
  const qStmt = sqliteDb.prepare(
    `SELECT payload_json FROM live_questions WHERE session_id = ? ORDER BY sort_order ASC`
  );
  const pStmt = sqliteDb.prepare(`SELECT * FROM live_participants WHERE session_id = ?`);
  const rStmt = sqliteDb.prepare(`SELECT * FROM live_responses WHERE session_id = ?`);
  const iStmt = sqliteDb.prepare(
    `SELECT payload_json FROM live_interventions WHERE session_id = ? ORDER BY created_at ASC`
  );

  const sessions = sessionRows.map((sr) => {
    const session = JSON.parse(sr.payload_json) as ClassroomSession;
    const questions = (qStmt.all(session.id) as Array<{ payload_json: string }>).map(
      (qr) => JSON.parse(qr.payload_json) as DiagnosticQuestion
    );
    const participants = (pStmt.all(session.id) as Array<Record<string, unknown>>).map(
      (pr): ClassroomParticipant => ({
        id: String(pr.id),
        sessionId: String(pr.session_id),
        displayName: String(pr.display_name),
        ...(pr.student_user_id ? { studentUserId: String(pr.student_user_id) } : {}),
        ...(pr.rejoin_secret_hash ? { rejoinSecretHash: String(pr.rejoin_secret_hash) } : {}),
        joinedAt: String(pr.joined_at),
        lastSeenAt: String(pr.last_seen_at),
        isSynthetic: Boolean(pr.is_synthetic),
      })
    );
    const responses = (rStmt.all(session.id) as Array<Record<string, unknown>>).map(
      (rr): StudentResponse => ({
        id: String(rr.id),
        sessionId: String(rr.session_id),
        participantId: String(rr.participant_id),
        questionId: String(rr.question_id),
        questionVersion: Number(rr.question_version),
        attemptId: String(rr.attempt_id),
        selectedOptionId: String(rr.selected_option_id),
        isCorrect: Boolean(rr.is_correct),
        confidence: rr.confidence ? (String(rr.confidence) as StudentResponse['confidence']) : null,
        submittedAt: String(rr.submitted_at),
        durationMs: typeof rr.duration_ms === 'number' ? rr.duration_ms : null,
        misconceptionId: rr.misconception_id ? String(rr.misconception_id) : null,
        diagnosticStatus: String(rr.diagnostic_status) as StudentResponse['diagnosticStatus'],
        isVerification: Boolean(rr.is_verification),
        interventionId: rr.intervention_id ? String(rr.intervention_id) : null,
      })
    );
    const interventions = (iStmt.all(session.id) as Array<{ payload_json: string }>).map(
      (ir) => JSON.parse(ir.payload_json) as InterventionRecord
    );

    return {
      session,
      questions,
      participants,
      responses,
      interventions,
    };
  });

  const bankRows = sqliteDb.prepare(`SELECT payload_json FROM question_bank`).all() as Array<{
    payload_json: string;
  }>;
  const questionBank = bankRows.map((br) => JSON.parse(br.payload_json) as DiagnosticQuestion);

  return { sessions, questionBank };
}
