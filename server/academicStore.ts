import crypto from 'node:crypto';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import {
  computeCourseAnalytics,
  roundDisplay,
  validateItemMappingAllocation,
} from '../src/lib/outcomeEngine.ts';
import { normalizeEmail } from '../src/lib/rbacPolicy.ts';
import type {
  AssessmentRubric,
  AuditLogEntry,
  CourseAnalyticsSnapshot,
  CourseAssessment,
  CourseEnrolment,
  CourseRecord,
  GradeImportAudit,
  GradeRevisionRecord,
  GradeValueStatus,
  RubricEvaluationRecord,
  StudentAssessmentGrade,
  StudentProfile,
} from '../src/types/academic.ts';
import type {
  AdminAuditEntry,
  CourseCollaborator,
  CourseCollaboratorRole,
  InstitutionRecord,
  ParentGuardianPublic,
  StaffAccountPublic,
} from '../src/types/rbac.ts';
import { sanitizeSpreadsheetAoA, validateZipArchiveSafety } from './cryptoVault.ts';
import {
  getLinkedLiveSessionsForCourse,
  setSessionCourseBinding,
  signAppToken,
  verifyAppToken,
} from './classroomStore.ts';
import {
  loadAcademicStateFromSqlite,
  syncAcademicStateToSqlite,
  withTransaction,
  type AcademicSqliteProjection,
  type ParentGuardianInternal,
} from './sqliteDb.ts';
import {
  checkAccountLockout,
  clearAccountAuthFailures,
  recordAccountAuthFailure,
} from './securityMiddleware.ts';

export const DEFAULT_INSTITUTION_ID = 'inst-default';

export type { ParentGuardianInternal };

/**
 * IdentityProvider abstraction ready for institutional OIDC/SAML/Google Workspace SSO.
 */
export interface AuthenticatedStudentIdentity {
  userId: string;
  studentId: string;
  institutionId: string;
  institutionName?: string;
  firstName: string;
  lastName: string;
  email?: string;
  gradeLevel?: string;
  homeroom?: string;
  mustChangePassword?: boolean;
  isSyntheticDemo: boolean;
  provider: 'university_identity' | 'google_sso';
}

export interface IdentityProvider {
  readonly providerId: string;
  readonly label: string;
  readonly isInstitutionalSsoActive: boolean;
  authenticateStudent(params: {
    institutionId: string;
    studentId: string;
    password: string;
  }): AuthenticatedStudentIdentity | null;
}

export interface StoredCredential {
  saltHex: string;
  hashHex: string;
}

export interface StaffAccountInternal extends Omit<StaffAccountPublic, 'institutionName'> {
  tokenVersion: number;
}

export interface BankExercise {
  id: string;
  courseId: string;
  title: string;
  text: string;
  maxMarks: number;
  estimatedMinutes: number;
  minutesAreEstimated: boolean;
  /** CLO -> marks attributable to that CLO (sums to <= maxMarks). */
  cloAllocations: Record<string, number>;
  chapterIds: string[];
  source: 'manual' | 'imported_from_assessment';
  sourceRef?: string; // `${assessmentId}:${itemId}` for imported exercises
  usedInAssessmentIds: string[];
  createdAt: string;
}

export interface AcademicStateFile extends AcademicSqliteProjection {
  courses: Record<string, CourseRecord>;
  studentsByUserId: Record<string, StudentProfile>;
  enrolments: CourseEnrolment[];
  assessments: Record<string, CourseAssessment>;
  grades: Record<string, StudentAssessmentGrade>; // key: `${assessmentId}::${studentUserId}`
  gradeRevisions: GradeRevisionRecord[];
  gradeImports: GradeImportAudit[];
  rubrics: Record<string, AssessmentRubric>;
  rubricEvaluations: Record<string, RubricEvaluationRecord>;
  auditLogs: AuditLogEntry[];
  exerciseBank: Record<string, BankExercise>;
  institutions: Record<string, InstitutionRecord>;
  staffAccounts: Record<string, StaffAccountInternal>;
  staffCredentials: Record<string, StoredCredential>;
  studentCredentials: Record<string, StoredCredential>;
  parentGuardians: Record<string, ParentGuardianInternal>;
  adminAuditLogs: AdminAuditEntry[];
}

export function hashPassword(password: string, saltHex?: string): StoredCredential {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return { saltHex: salt, hashHex: derived };
}

export function verifyPassword(password: string, cred: StoredCredential): boolean {
  const candidate = crypto.scryptSync(password, cred.saltHex, 32);
  const stored = Buffer.from(cred.hashHex, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

const academicState: AcademicStateFile = loadAcademicStateFromSqlite() as AcademicStateFile;

export function getAcademicStateInternal(): AcademicStateFile {
  return academicState;
}

export function persistAcademicState(): void {
  persistState(academicState);
}

function persistState(state: AcademicStateFile = academicState): void {
  syncAcademicStateToSqlite(state);
}

function getStudentCredentialStore(
  state: AcademicStateFile = academicState
): Record<string, StoredCredential> {
  if (!state.studentCredentials) {
    state.studentCredentials = {};
  }
  return state.studentCredentials;
}

function setStudentCredentialHash(
  state: AcademicStateFile,
  userId: string,
  password: string
): void {
  const creds = getStudentCredentialStore(state);
  creds[userId] = hashPassword(password);
}

export function appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
  const rec: AuditLogEntry = {
    ...entry,
    id: `audit-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
  };
  // Indexed per (course_id, timestamp) in SQLite WAL — NO cross-tenant 500-entry eviction!
  academicState.auditLogs.unshift(rec);
  persistState();
  return rec;
}

export function recordSecurityLockoutAudit(
  institutionId: string,
  targetLabel: string,
  summary: string
): void {
  if (!academicState.adminAuditLogs) academicState.adminAuditLogs = [];
  academicState.adminAuditLogs.unshift({
    id: `admaudit-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    institutionId: institutionId || DEFAULT_INSTITUTION_ID,
    actorId: 'system-security',
    actorName: 'Security Monitor',
    actorRole: 'system',
    action: 'security_lockout',
    targetLabel,
    summary,
    timestamp: new Date().toISOString(),
  });
  persistState();
}

export function isInstitutionActive(institutionId: string): boolean {
  const inst = academicState.institutions?.[institutionId];
  // Synthetic unit tests create courses without an institutions row; only block when explicitly suspended.
  return !inst || inst.status !== 'suspended';
}

export function isStudentAccountActive(student: StudentProfile | undefined | null): boolean {
  if (!student || student.anonymizedAt) return false;
  return (student.accountStatus ?? 'active') === 'active';
}

export function resolveInstitutionFilterId(
  institutionId?: string,
  institutionShortCode?: string
): string | null {
  if (institutionId && institutionId.trim()) {
    return institutionId.trim();
  }
  if (institutionShortCode && institutionShortCode.trim()) {
    const cleanCode = institutionShortCode.trim().toUpperCase();
    const match = Object.values(academicState.institutions || {}).find(
      (i) => i.shortCode.toUpperCase() === cleanCode
    );
    return match ? match.id : '__UNKNOWN_INSTITUTION__';
  }
  return null;
}

function buildStudentIdentity(
  student: StudentProfile,
  provider: 'university_identity' | 'google_sso' = 'university_identity'
): AuthenticatedStudentIdentity {
  const inst = academicState.institutions?.[student.institutionId];
  return {
    userId: student.userId,
    studentId: student.studentId,
    institutionId: student.institutionId,
    institutionName: inst?.name,
    firstName: student.firstName,
    lastName: student.lastName,
    email: student.email,
    gradeLevel: student.gradeLevel,
    homeroom: student.homeroom,
    mustChangePassword: Boolean(student.mustChangePassword),
    isSyntheticDemo: false,
    provider,
  };
}

function issueStudentToken(student: StudentProfile): string {
  return signAppToken(
    {
      role: 'student',
      sub: student.userId,
      institutionId: student.institutionId,
      tokenVersion: student.tokenVersion ?? 1,
      sessionId: `account:${student.institutionId}:${student.studentId}`,
    },
    43200
  );
}

// --- Identity Provider (University / School Student Identity) ---
export const universityIdentityProvider: IdentityProvider = {
  providerId: 'university_identity',
  label: 'Institutional Student Identity Provider',
  isInstitutionalSsoActive: true,
  authenticateStudent({ institutionId, studentId, password }) {
    const cleanSid = studentId.trim();
    const cleanInst = (institutionId || '').trim();
    const candidates = Object.values(academicState.studentsByUserId).filter(
      (s) => s.studentId === cleanSid && (!cleanInst || s.institutionId === cleanInst)
    );
    if (candidates.length !== 1) return null;
    const student = candidates[0];
    if (!isStudentAccountActive(student) || !isInstitutionActive(student.institutionId)) {
      return null;
    }
    const cred = getStudentCredentialStore()[student.userId];
    if (!cred || !verifyPassword(password, cred)) return null;
    return buildStudentIdentity(student, 'university_identity');
  },
};

export type StudentAuthAttemptResult =
  | { ok: true; token: string; identity: AuthenticatedStudentIdentity }
  | {
      ok: false;
      ambiguous?: boolean;
      status: number;
      code?: string;
      retryAfterSec?: number;
      error: string;
    };

export function authenticateStudentAccount(params: {
  institutionId?: string;
  institutionShortCode?: string;
  studentId: string;
  password: string;
}): StudentAuthAttemptResult {
  const cleanSid = params.studentId.trim();
  const instFilter = resolveInstitutionFilterId(params.institutionId, params.institutionShortCode);

  if (instFilter === '__UNKNOWN_INSTITUTION__') {
    return {
      ok: false,
      status: 404,
      error: 'Selected institution code was not found.',
    };
  }

  const allWithSid = Object.values(academicState.studentsByUserId).filter(
    (s) => s.studentId === cleanSid && (!instFilter || s.institutionId === instFilter)
  );

  if (!instFilter) {
    const activeTenantMatches = allWithSid.filter(
      (s) => isStudentAccountActive(s) && isInstitutionActive(s.institutionId)
    );
    if (activeTenantMatches.length > 1) {
      return {
        ok: false,
        ambiguous: true,
        status: 409,
        code: 'INSTITUTION_REQUIRED',
        error: 'Multiple institutions use this Student ID. Select your institution to sign in.',
      };
    }
  }

  const candidate =
    allWithSid.find((s) => isStudentAccountActive(s) && isInstitutionActive(s.institutionId)) ??
    allWithSid[0];

  const lockKey = `student:${candidate?.institutionId || instFilter || 'global'}:${cleanSid}`;
  const lockCheck = checkAccountLockout(lockKey);
  if (lockCheck.locked) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: lockCheck.retryAfterSec,
      error: 'Too many failed password attempts for this Student ID. Please wait 10 minutes before trying again.',
    };
  }

  if (!candidate) {
    recordAccountAuthFailure(lockKey);
    return {
      ok: false,
      status: 401,
      error: 'Invalid Student ID or password. Student IDs alone cannot authenticate accounts.',
    };
  }

  const cred = getStudentCredentialStore()[candidate.userId];
  if (!cred || !verifyPassword(params.password, cred)) {
    const fail = recordAccountAuthFailure(lockKey, () =>
      recordSecurityLockoutAudit(
        candidate.institutionId,
        `Student ID ${cleanSid}`,
        `Temporarily locked student account ${cleanSid} for 10 minutes after 8 failed password attempts.`
      )
    );
    if (fail.lockedNow) {
      return {
        ok: false,
        status: 429,
        retryAfterSec: fail.retryAfterSec,
        error: 'Account locked for 10 minutes after repeated failed sign-in attempts.',
      };
    }
    return {
      ok: false,
      status: 401,
      error: 'Invalid Student ID or password. Student IDs alone cannot authenticate accounts.',
    };
  }

  clearAccountAuthFailures(lockKey);

  if (!isInstitutionActive(candidate.institutionId)) {
    return {
      ok: false,
      status: 403,
      error: 'Access for your institution is currently suspended.',
    };
  }
  if (!isStudentAccountActive(candidate)) {
    return {
      ok: false,
      status: 403,
      error: `This student account is currently ${candidate.accountStatus || 'inactive'}.`,
    };
  }

  const identity = buildStudentIdentity(candidate, 'university_identity');
  return {
    ok: true,
    token: issueStudentToken(candidate),
    identity,
  };
}

export function authenticateStudentWithGoogle(params: {
  email?: string;
  emailVerified?: boolean;
  institutionId?: string;
  institutionShortCode?: string;
}): StudentAuthAttemptResult {
  if (!params.email || !params.emailVerified) {
    return { ok: false, status: 401, error: 'A verified Google email address is required.' };
  }
  const cleanEmail = normalizeEmail(params.email);
  const instFilter = resolveInstitutionFilterId(params.institutionId, params.institutionShortCode);
  if (instFilter === '__UNKNOWN_INSTITUTION__') {
    return { ok: false, status: 404, error: 'Selected institution was not found.' };
  }

  const matches = Object.values(academicState.studentsByUserId).filter((s) => {
    if (!s.email || normalizeEmail(s.email) !== cleanEmail) return false;
    if (instFilter && s.institutionId !== instFilter) return false;
    if (!isStudentAccountActive(s) || !isInstitutionActive(s.institutionId)) return false;
    const inst = academicState.institutions?.[s.institutionId];
    return inst?.ssoGoogleEnabled !== false;
  });

  if (!instFilter && matches.length > 1) {
    return {
      ok: false,
      ambiguous: true,
      status: 409,
      code: 'INSTITUTION_REQUIRED',
      error: 'Multiple institutions match this Google account. Select your institution to sign in.',
    };
  }

  if (matches.length === 0) {
    return {
      ok: false,
      status: 403,
      error:
        'No active student account matches this Google email, or Google SSO is disabled for your institution.',
    };
  }

  const student = matches[0];
  if (student.mustChangePassword) {
    student.mustChangePassword = false;
    persistState();
  }

  return {
    ok: true,
    token: issueStudentToken(student),
    identity: buildStudentIdentity(student, 'google_sso'),
  };
}

export function verifyStudentAccountToken(
  token: string | null | undefined
): AuthenticatedStudentIdentity | null {
  const payload = verifyAppToken(token);
  if (!payload || payload.role !== 'student' || !payload.sessionId?.startsWith('account:')) {
    return null;
  }
  const student = academicState.studentsByUserId[payload.sub];
  if (!student || !isStudentAccountActive(student) || !isInstitutionActive(student.institutionId)) {
    return null;
  }
  const expectedVer = student.tokenVersion ?? 1;
  if ((payload.tokenVersion ?? 1) !== expectedVer) return null;
  return buildStudentIdentity(student, 'university_identity');
}

export function changeStudentOwnPassword(params: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}):
  | { ok: true; token: string; identity: AuthenticatedStudentIdentity }
  | { ok: false; status?: number; error: string } {
  const student = academicState.studentsByUserId[params.userId];
  if (!student || !isStudentAccountActive(student) || !isInstitutionActive(student.institutionId)) {
    return { ok: false, status: 403, error: 'Student account not found or inactive.' };
  }
  const creds = getStudentCredentialStore();
  const existingCred = creds[student.userId];
  if (!existingCred || !verifyPassword(params.currentPassword, existingCred)) {
    return { ok: false, status: 401, error: 'Current password is incorrect.' };
  }
  if (
    params.newPassword.length < 8 ||
    !/[A-Za-z]/.test(params.newPassword) ||
    !/\d/.test(params.newPassword)
  ) {
    return {
      ok: false,
      status: 400,
      error: 'New password must be at least 8 characters and include letters and numbers.',
    };
  }
  if (params.currentPassword === params.newPassword) {
    return {
      ok: false,
      status: 400,
      error: 'Choose a new password different from your temporary password.',
    };
  }
  creds[student.userId] = hashPassword(params.newPassword);
  student.mustChangePassword = false;
  student.hasConfiguredPassword = true;
  student.tokenVersion = (student.tokenVersion ?? 1) + 1;
  persistState();

  return {
    ok: true,
    token: issueStudentToken(student),
    identity: buildStudentIdentity(student, 'university_identity'),
  };
}

// --- Parent / Guardian Read-Only Portal Authentication & Overview ---
export function toPublicParentGuardian(pg: ParentGuardianInternal): ParentGuardianPublic {
  const inst = academicState.institutions?.[pg.institutionId];
  return {
    id: pg.id,
    institutionId: pg.institutionId,
    institutionName: inst?.name || 'Institution',
    accessCodeId: pg.accessCodeId,
    fullName: pg.fullName,
    ...(pg.email ? { email: pg.email } : {}),
    relationship: pg.relationship,
    linkedStudentUserIds: [...(pg.linkedStudentUserIds || [])],
    status: pg.status,
    createdAt: pg.createdAt,
    lastLoginAt: pg.lastLoginAt ?? null,
  };
}

export function authenticateParentGuardian(params: {
  accessCodeId: string;
  passcode: string;
  institutionId?: string;
  institutionShortCode?: string;
}):
  | { ok: true; token: string; identity: ParentGuardianPublic }
  | {
      ok: false;
      ambiguous?: boolean;
      status: number;
      code?: string;
      retryAfterSec?: number;
      error: string;
    } {
  const cleanCode = params.accessCodeId.trim().toUpperCase();
  const instFilter = resolveInstitutionFilterId(params.institutionId, params.institutionShortCode);
  if (instFilter === '__UNKNOWN_INSTITUTION__') {
    return { ok: false, status: 404, error: 'Selected institution was not found.' };
  }

  const allGuardians = Object.values(academicState.parentGuardians || {}).filter(
    (pg) =>
      pg.accessCodeId.toUpperCase() === cleanCode &&
      (!instFilter || pg.institutionId === instFilter)
  );

  if (!instFilter) {
    const activeMatches = allGuardians.filter(
      (pg) => pg.status === 'active' && isInstitutionActive(pg.institutionId)
    );
    if (activeMatches.length > 1) {
      return {
        ok: false,
        ambiguous: true,
        status: 409,
        code: 'INSTITUTION_REQUIRED',
        error: 'Multiple institutions match this Parent Access Code. Select your school or institution.',
      };
    }
  }

  const candidate =
    allGuardians.find((pg) => pg.status === 'active' && isInstitutionActive(pg.institutionId)) ??
    allGuardians[0];

  const lockKey = `parent:${candidate?.institutionId || instFilter || 'global'}:${cleanCode}`;
  const lockCheck = checkAccountLockout(lockKey);
  if (lockCheck.locked) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: lockCheck.retryAfterSec,
      error: 'Too many failed passcode attempts. Please wait 10 minutes before trying again.',
    };
  }

  if (!candidate) {
    recordAccountAuthFailure(lockKey);
    return { ok: false, status: 401, error: 'Invalid Parent Access Code or passcode.' };
  }

  const validPw = verifyPassword(params.passcode, {
    saltHex: candidate.saltHex,
    hashHex: candidate.hashHex,
  });
  if (!validPw) {
    const fail = recordAccountAuthFailure(lockKey, () =>
      recordSecurityLockoutAudit(
        candidate.institutionId,
        `Parent Code ${cleanCode}`,
        `Locked Parent Portal code ${cleanCode} for 10 minutes after 8 failed passcode attempts.`
      )
    );
    if (fail.lockedNow) {
      return {
        ok: false,
        status: 429,
        retryAfterSec: fail.retryAfterSec,
        error: 'Parent access code temporarily locked for 10 minutes after repeated failed attempts.',
      };
    }
    return { ok: false, status: 401, error: 'Invalid Parent Access Code or passcode.' };
  }

  clearAccountAuthFailures(lockKey);

  const inst = academicState.institutions?.[candidate.institutionId];
  if (!isInstitutionActive(candidate.institutionId)) {
    return { ok: false, status: 403, error: 'Access for this institution is currently suspended.' };
  }
  if (inst && inst.parentPortalEnabled === false) {
    return {
      ok: false,
      status: 403,
      error: 'Parent / Guardian Portal access is currently disabled by your institution.',
    };
  }
  if (candidate.status !== 'active') {
    return { ok: false, status: 403, error: 'This parent access account has been suspended.' };
  }

  candidate.lastLoginAt = new Date().toISOString();
  persistState();

  const token = signAppToken(
    {
      role: 'parent',
      sub: candidate.id,
      institutionId: candidate.institutionId,
      tokenVersion: candidate.tokenVersion ?? 1,
    },
    43200
  );
  return {
    ok: true,
    token,
    identity: toPublicParentGuardian(candidate),
  };
}

export function verifyParentSessionToken(
  token: string | null | undefined
): ParentGuardianPublic | null {
  const payload = verifyAppToken(token);
  if (!payload || payload.role !== 'parent') return null;
  const pg = academicState.parentGuardians?.[payload.sub];
  if (!pg || pg.status !== 'active') return null;
  if ((payload.tokenVersion ?? 1) !== (pg.tokenVersion ?? 1)) return null;
  if (!isInstitutionActive(pg.institutionId)) return null;
  const inst = academicState.institutions?.[pg.institutionId];
  if (inst && inst.parentPortalEnabled === false) return null;
  return toPublicParentGuardian(pg);
}

export function getParentPortalOverview(parentId: string): {
  guardian: ParentGuardianPublic;
  children: Array<{
    student: {
      userId: string;
      studentId: string;
      firstName: string;
      lastName: string;
      gradeLevel?: string;
      homeroom?: string;
    };
    courses: ReturnType<typeof listEnrolledCoursesForStudent>;
    courseWorkspaces: Array<NonNullable<ReturnType<typeof getStudentCourseWorkspace>>>;
  }>;
} | null {
  const pg = academicState.parentGuardians?.[parentId];
  if (!pg || pg.status !== 'active' || !isInstitutionActive(pg.institutionId)) return null;
  const inst = academicState.institutions?.[pg.institutionId];
  if (inst && inst.parentPortalEnabled === false) return null;

  const children = (pg.linkedStudentUserIds || [])
    .map((uid) => academicState.studentsByUserId[uid])
    .filter(
      (stu): stu is StudentProfile =>
        Boolean(stu) && stu.institutionId === pg.institutionId && isStudentAccountActive(stu)
    )
    .map((stu) => {
      const courses = listEnrolledCoursesForStudent(stu.userId);
      const courseWorkspaces = courses
        .map((c) => (c ? getStudentCourseWorkspace(c.courseId, stu.userId) : null))
        .filter((w): w is NonNullable<typeof w> => Boolean(w));
      return {
        student: {
          userId: stu.userId,
          studentId: stu.studentId,
          firstName: stu.firstName,
          lastName: stu.lastName,
          ...(stu.gradeLevel ? { gradeLevel: stu.gradeLevel } : {}),
          ...(stu.homeroom ? { homeroom: stu.homeroom } : {}),
        },
        courses,
        courseWorkspaces,
      };
    });

  return {
    guardian: toPublicParentGuardian(pg),
    children,
  };
}

// --- Course Ownership, Co-Teacher & TA RBAC Helpers ---
export function canProfessorAccessCourse(course: CourseRecord, professorUid: string): boolean {
  return (
    course.ownerId === professorUid ||
    Boolean(course.collaborators?.some((c) => c.staffId === professorUid))
  );
}

export function canProfessorMutateCourse(course: CourseRecord, professorUid: string): boolean {
  if (course.archived) return false;
  return (
    course.ownerId === professorUid ||
    Boolean(course.collaborators?.some((c) => c.staffId === professorUid))
  );
}

export function addCourseCollaboratorByOwner(params: {
  courseId: string;
  ownerUid: string;
  ownerName: string;
  staffIdOrEmail: string;
  role: CourseCollaboratorRole;
}):
  | { ok: true; collaborators: CourseCollaborator[] }
  | { ok: false; status: number; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course) return { ok: false, status: 404, error: 'Course not found.' };
  if (course.ownerId !== params.ownerUid) {
    return {
      ok: false,
      status: 403,
      error: 'Only the primary course owner or IT Administrator can manage course collaborators.',
    };
  }
  const needle = params.staffIdOrEmail.trim();
  const target =
    academicState.staffAccounts?.[needle] ||
    Object.values(academicState.staffAccounts || {}).find(
      (s) => s.email === normalizeEmail(needle) && s.institutionId === course.institutionId
    );
  if (!target || target.institutionId !== course.institutionId || target.status !== 'active') {
    return {
      ok: false,
      status: 404,
      error: 'Active staff account was not found in this course’s institution.',
    };
  }
  if (target.id === course.ownerId) {
    return { ok: false, status: 400, error: 'You are already the primary owner of this course.' };
  }

  const now = new Date().toISOString();
  const existingList = [...(course.collaborators || [])].filter((c) => c.staffId !== target.id);
  existingList.push({
    staffId: target.id,
    fullName: target.fullName,
    email: target.email,
    role: params.role,
    addedAt: now,
  });
  course.collaborators = existingList;
  course.updatedAt = now;

  appendAuditLog({
    courseId: course.id,
    category: 'policy',
    actorUid: params.ownerUid,
    actorName: params.ownerName,
    summary: `Added ${target.fullName} (${params.role === 'co_teacher' ? 'Co-Teacher' : 'TA / Grader'}) as course collaborator.`,
  });
  persistState();
  return { ok: true, collaborators: existingList };
}

export function removeCourseCollaboratorByOwner(params: {
  courseId: string;
  ownerUid: string;
  ownerName: string;
  targetStaffId: string;
}):
  | { ok: true; collaborators: CourseCollaborator[] }
  | { ok: false; status: number; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course) return { ok: false, status: 404, error: 'Course not found.' };
  if (course.ownerId !== params.ownerUid) {
    return {
      ok: false,
      status: 403,
      error: 'Only the primary course owner or IT Administrator can remove collaborators.',
    };
  }
  const prevLen = course.collaborators?.length ?? 0;
  const next = (course.collaborators || []).filter((c) => c.staffId !== params.targetStaffId);
  if (next.length === prevLen) {
    return { ok: false, status: 404, error: 'Collaborator not found on this course.' };
  }
  course.collaborators = next;
  course.updatedAt = new Date().toISOString();

  appendAuditLog({
    courseId: course.id,
    category: 'policy',
    actorUid: params.ownerUid,
    actorName: params.ownerName,
    summary: `Removed collaborator (${params.targetStaffId}) from course.`,
  });
  persistState();
  return { ok: true, collaborators: next };
}

// --- Course Queries & Mutations ---
export function listCoursesForProfessor(professorUid: string): Array<{
  course: CourseRecord;
  activeStudentsCount: number;
  assessmentsCount: number;
  closBelowTargetCount: number;
  closMissingEvidenceCount: number;
  openInconsistenciesCount: number;
}> {
  const courses = Object.values(academicState.courses).filter(
    (c) => !c.archived && canProfessorAccessCourse(c, professorUid)
  );
  return courses.map((course) => {
    const snap = getCourseAnalytics(course.id, false);
    const openInc =
      course.syllabusVersions
        .find((v) => v.version === course.activeSyllabusVersion)
        ?.inconsistencies.filter((i) => !i.resolved).length ?? 0;
    return {
      course,
      activeStudentsCount: snap?.activeEnrolledCount ?? 0,
      assessmentsCount: Object.values(academicState.assessments).filter(
        (a) => a.courseId === course.id
      ).length,
      closBelowTargetCount:
        snap?.cloSummaries.filter((c) => c.statusCode === 'below_target').length ?? 0,
      closMissingEvidenceCount:
        snap?.cloSummaries.filter(
          (c) => c.statusCode === 'taught_not_assessed' || c.statusCode === 'evidence_incomplete'
        ).length ?? 0,
      openInconsistenciesCount: openInc,
    };
  });
}

export function getCourseAnalytics(
  courseId: string,
  publishedOnly = false
): (CourseAnalyticsSnapshot & { draftAssessmentSummaries?: CourseAnalyticsSnapshot['assessmentSummaries'] }) | null {
  const course = academicState.courses[courseId];
  if (!course) return null;
  const enrolments = academicState.enrolments.filter((e) => e.courseId === courseId);
  const assessments = Object.values(academicState.assessments).filter((a) => a.courseId === courseId);
  const grades = Object.values(academicState.grades).filter((g) => g.courseId === courseId);
  const rubrics = Object.values(academicState.rubrics).filter((r) => r.courseId === courseId);
  const rubricEvaluations = Object.values(academicState.rubricEvaluations).filter(
    (ev) => ev.courseId === courseId
  );

  const input = {
    course,
    enrolments,
    studentsByUserId: academicState.studentsByUserId,
    assessments,
    grades,
    rubrics,
    rubricEvaluations,
  };
  const published = computeCourseAnalytics({ ...input, publishedOnly: true });
  if (publishedOnly) return published;

  // Professor view: Gradebook retains per-student draft assessment scores, while official
  // CLO/PLO attainment AND official assessmentSummaries use PUBLISHED assessments only!
  const all = computeCourseAnalytics({ ...input, publishedOnly: false });
  const studentSummaries = Object.fromEntries(
    Object.entries(all.studentSummaries).map(([uid, s]) => [
      uid,
      { ...s, cloMap: published.studentSummaries[uid]?.cloMap ?? s.cloMap },
    ])
  ) as typeof all.studentSummaries;
  return {
    ...all,
    cloSummaries: published.cloSummaries,
    programmeOutcomeContributions: published.programmeOutcomeContributions,
    assessmentSummaries: published.assessmentSummaries,
    draftAssessmentSummaries: all.assessmentSummaries.filter(
      (s) => s.releaseStatus !== 'published'
    ),
    studentSummaries,
  };
}

export function getFullCourseBundleForProfessor(courseId: string, professorUid: string) {
  const course = academicState.courses[courseId];
  if (!course || !canProfessorAccessCourse(course, professorUid)) return null;

  const enrolments = academicState.enrolments.filter((e) => e.courseId === courseId);
  const students = enrolments
    .map((e) => academicState.studentsByUserId[e.studentUserId])
    .filter((s): s is StudentProfile => Boolean(s));
  const assessments = Object.values(academicState.assessments)
    .filter((a) => a.courseId === courseId)
    .sort((a, b) => a.academicWeek - b.academicWeek);
  const grades = Object.values(academicState.grades).filter((g) => g.courseId === courseId);
  const rubrics = Object.values(academicState.rubrics).filter((r) => r.courseId === courseId);
  const rubricEvaluations = Object.values(academicState.rubricEvaluations).filter(
    (ev) => ev.courseId === courseId
  );
  const gradeImports = academicState.gradeImports.filter((i) => i.courseId === courseId);
  const gradeRevisions = academicState.gradeRevisions
    .filter((r) => r.courseId === courseId)
    .slice(0, 100);
  const auditLogs = academicState.auditLogs
    .filter((l) => l.courseId === courseId)
    .slice(0, 100);
  const analytics = getCourseAnalytics(courseId, false)!;
  const linkedLiveSessions = getLinkedLiveSessionsForCourse(
    course.id,
    course.linkedLiveSessionIds || []
  );

  return {
    course,
    enrolments,
    students,
    assessments,
    grades,
    rubrics,
    rubricEvaluations,
    gradeImports,
    gradeRevisions,
    revisions: gradeRevisions,
    linkedLiveSessions,
    auditLogs,
    analytics,
  };
}

export function createCourseRecord(params: {
  ownerId: string;
  ownerName: string;
  courseInput: Omit<
    CourseRecord,
    'id' | 'ownerId' | 'ownerName' | 'createdAt' | 'updatedAt' | 'linkedLiveSessionIds' | 'interventions'
  >;
  initialAssessments?: Array<{
    name: string;
    type: CourseAssessment['type'];
    academicWeek: number;
    intendedCloIds: string[];
    courseWeightPercent: number | null;
    notes?: string;
  }>;
}): CourseRecord {
  const now = new Date().toISOString();
  const courseId = `course-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const inst = academicState.institutions?.[params.courseInput.institutionId];
  const course: CourseRecord = {
    ...params.courseInput,
    id: courseId,
    ownerId: params.ownerId,
    ownerName: params.ownerName,
    institutionType: params.courseInput.institutionType ?? inst?.institutionType ?? 'university',
    collaborators: params.courseInput.collaborators ?? [],
    archived: false,
    objectives: params.courseInput.objectives ?? [],
    syllabusVersions: params.courseInput.syllabusVersions ?? [],
    activeSyllabusVersion: params.courseInput.activeSyllabusVersion ?? 1,
    clos: params.courseInput.clos ?? [],
    outcomeGroups: params.courseInput.outcomeGroups ?? [],
    programmeOutcomes: params.courseInput.programmeOutcomes ?? [],
    cloPloAlignments: params.courseInput.cloPloAlignments ?? [],
    chapters: params.courseInput.chapters ?? [],
    gradingWeights: params.courseInput.gradingWeights ?? [],
    gradingScale: params.courseInput.gradingScale ?? [],
    attainmentPolicy: params.courseInput.attainmentPolicy ?? {
      version: 1,
      individualThresholdPercent: 70,
      individualThresholdSource: 'Configured threshold (70%)',
      cohortTargetPercent: 75,
      aggregationMethod: 'points_weighted',
      assessmentWeightsByAssessmentId: {},
      absentHandling: 'exclude_from_attainment_report_participation',
      reassessmentPolicy: 'track_both_latest_and_cumulative',
      includeFormativeQuizzesInSummative: false,
      programmeAggregationConfigured: false,
      updatedAt: now,
    },
    linkedLiveSessionIds: [],
    interventions: [],
    createdAt: now,
    updatedAt: now,
  };

  withTransaction(() => {
    academicState.courses[courseId] = course;

    if (params.initialAssessments && params.initialAssessments.length > 0) {
      params.initialAssessments.forEach((a, idx) => {
        const aid = `ass-${Date.now()}-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`;
        academicState.assessments[aid] = {
          id: aid,
          courseId,
          version: 1,
          name: a.name,
          type: a.type,
          academicWeek: a.academicWeek,
          isScheduledVisibleToStudents: true,
          chapterIds: [],
          intendedCloIds: a.intendedCloIds,
          maxMarks: null,
          courseWeightPercent: a.courseWeightPercent,
          status: 'scheduled',
          releaseStatus: 'draft',
          isDemonstrationData: false,
          items: [],
          alignmentAlerts: [],
          notes: a.notes,
          createdAt: now,
          updatedAt: now,
        };
      });
    }

    appendAuditLog({
      courseId,
      category: 'syllabus',
      actorUid: params.ownerId,
      actorName: params.ownerName,
      summary: `Created course ${course.courseCode} — ${course.courseTitle} (${course.academicTerm}).`,
    });
  });

  return course;
}

export function updateCourseRecord(
  courseId: string,
  professorUid: string,
  professorName: string,
  patch: Partial<CourseRecord>,
  auditCategory: AuditLogEntry['category'] = 'syllabus',
  auditSummary = 'Updated course configuration.'
): CourseRecord | null {
  const existing = academicState.courses[courseId];
  if (!existing || !canProfessorMutateCourse(existing, professorUid)) return null;

  // Strictly lock tenant & ownership fields against mutation via PATCH
  const updated: CourseRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    ownerId: existing.ownerId,
    ownerName: existing.ownerName,
    institutionId: existing.institutionId,
    collaborators: existing.collaborators ?? [],
    archived: existing.archived ?? false,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  };

  withTransaction(() => {
    academicState.courses[courseId] = updated;
    appendAuditLog({
      courseId,
      category: auditCategory,
      actorUid: professorUid,
      actorName: professorName,
      summary: auditSummary,
    });
  });

  return updated;
}

// --- Student Roster Management & Excel Import ---
export function enrollSingleStudent(params: {
  courseId: string;
  professorUid: string;
  professorName: string;
  studentId: string;
  firstName: string;
  lastName: string;
  email?: string;
  gradeLevel?: string;
  homeroom?: string;
  groupName?: string;
  initialPassword?: string;
  mustChangePassword?: boolean;
}): { ok: true; student: StudentProfile; enrolment: CourseEnrolment } | { ok: false; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) {
    return { ok: false, error: 'Course not found or access denied.' };
  }
  const cleanSid = params.studentId.trim();
  if (!cleanSid) return { ok: false, error: 'Student ID is required.' };

  const cleanInitialPw = params.initialPassword?.trim() || '';
  if (cleanInitialPw.length > 0) {
    if (cleanInitialPw.length < 8 || !/[A-Za-z]/.test(cleanInitialPw) || !/\d/.test(cleanInitialPw)) {
      return {
        ok: false,
        error: 'Initial student password must be at least 8 characters with letters and numbers.',
      };
    }
  }

  // Strictly match student within the SAME institution tenant only
  let student = Object.values(academicState.studentsByUserId).find(
    (s) => s.institutionId === course.institutionId && s.studentId === cleanSid
  );

  if (student && student.institutionId !== course.institutionId) {
    return { ok: false, error: 'Cross-institution student enrolment is forbidden.' };
  }

  if (student) {
    const dup = academicState.enrolments.find(
      (e) => e.courseId === course.id && e.studentUserId === student!.userId
    );
    if (dup) {
      return {
        ok: false,
        error: `Student ID ${cleanSid} is already enrolled in ${course.courseCode}.`,
      };
    }
  }

  return withTransaction(() => {
    const creds = getStudentCredentialStore(academicState);
    if (!student) {
      const userId = `stu-${course.institutionId.replace(/[^a-zA-Z0-9]/g, '')}-${cleanSid.replace(/[^a-zA-Z0-9]/g, '')}-${crypto.randomBytes(2).toString('hex')}`;
      student = {
        userId,
        institutionId: course.institutionId,
        studentId: cleanSid,
        firstName: params.firstName.trim(),
        lastName: params.lastName.trim(),
        email: params.email?.trim() || undefined,
        gradeLevel: params.gradeLevel?.trim() || course.gradeLevel || undefined,
        homeroom: params.homeroom?.trim() || undefined,
        accountStatus: 'active',
        mustChangePassword: Boolean(cleanInitialPw ? (params.mustChangePassword ?? true) : false),
        tokenVersion: 1,
        hasConfiguredPassword: Boolean(cleanInitialPw),
        isSyntheticDemo: false,
      };
      academicState.studentsByUserId[userId] = student;
      if (cleanInitialPw) {
        setStudentCredentialHash(academicState, userId, cleanInitialPw);
      }
    } else if (
      cleanInitialPw &&
      student.institutionId === course.institutionId &&
      !student.hasConfiguredPassword &&
      !creds[student.userId]
    ) {
      // Only allow setting an initial password if the student does NOT yet have a configured password!
      setStudentCredentialHash(academicState, student.userId, cleanInitialPw);
      student.hasConfiguredPassword = true;
      student.mustChangePassword = params.mustChangePassword ?? true;
      student.tokenVersion = (student.tokenVersion ?? 1) + 1;
    }

    const enrolment: CourseEnrolment = {
      id: `enr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      courseId: course.id,
      studentUserId: student.userId,
      studentId: student.studentId,
      status: 'active',
      enrolledAt: new Date().toISOString(),
      groupName: params.groupName?.trim() || undefined,
    };
    academicState.enrolments.push(enrolment);
    persistState();
    return { ok: true as const, student, enrolment };
  });
}

export function setCourseStudentPassword(params: {
  courseId: string;
  professorUid: string;
  professorName: string;
  studentUserId: string;
  temporaryPassword: string;
  mustChangePassword?: boolean;
}):
  | { ok: true; student: StudentProfile }
  | { ok: false; status?: number; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) {
    return { ok: false, status: 404, error: 'Course not found or access denied.' };
  }
  const enrolled = academicState.enrolments.some(
    (e) => e.courseId === course.id && e.studentUserId === params.studentUserId
  );
  if (!enrolled) {
    return { ok: false, status: 404, error: 'Student is not enrolled in this course.' };
  }
  const student = academicState.studentsByUserId[params.studentUserId];
  if (!student || student.institutionId !== course.institutionId) {
    return { ok: false, status: 404, error: 'Student record not found in this institution.' };
  }

  // Prevent a course professor from hijacking an existing multi-course student's configured password
  const creds = getStudentCredentialStore(academicState);
  if (student.hasConfiguredPassword || Boolean(creds[student.userId])) {
    return {
      ok: false,
      status: 403,
      error:
        'This student already has a configured institutional password. Password resets for existing multi-course accounts must be performed through the /admin IT Console.',
    };
  }

  const pw = params.temporaryPassword.trim();
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    return {
      ok: false,
      status: 400,
      error: 'Temporary password must be at least 8 characters and include letters and numbers.',
    };
  }
  setStudentCredentialHash(academicState, student.userId, pw);
  student.hasConfiguredPassword = true;
  student.mustChangePassword = params.mustChangePassword ?? true;
  student.tokenVersion = (student.tokenVersion ?? 1) + 1;
  persistState();
  return { ok: true, student };
}

export function updateEnrolmentStatus(params: {
  courseId: string;
  enrolmentId: string;
  professorUid: string;
  status: CourseEnrolment['status'];
  groupName?: string;
}): CourseEnrolment | null {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) return null;
  const enrol = academicState.enrolments.find(
    (e) => e.id === params.enrolmentId && e.courseId === params.courseId
  );
  if (!enrol) return null;
  enrol.status = params.status;
  enrol.withdrawnAt = params.status === 'withdrawn' ? new Date().toISOString() : null;
  if (params.groupName !== undefined) {
    enrol.groupName = params.groupName.trim() || undefined;
  }
  persistState();
  return enrol;
}

export function generateRosterTemplateXlsx(): Buffer {
  const rows = sanitizeSpreadsheetAoA([
    ['Student_ID', 'First_Name', 'Last_Name', 'Institutional_Email', 'Project_Group'],
    ['002026101', 'Maya', 'Haddad', 'maya.haddad@university.edu', 'Team Alpha'],
    ['002026102', 'Rami', 'Mansour', 'rami.mansour@university.edu', 'Team Alpha'],
  ]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 16 }, { wch: 18 }, { wch: 18 }, { wch: 30 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Student_Roster');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export interface RosterImportPreviewRow {
  rowNumber: number;
  studentId: string;
  firstName: string;
  lastName: string;
  email?: string;
  groupName?: string;
  status: 'valid' | 'duplicate_in_file' | 'already_enrolled' | 'error';
  issue?: string;
}

export function previewRosterImport(
  courseId: string,
  fileBuffer: Buffer
): {
  rows: RosterImportPreviewRow[];
  validCount: number;
  errorCount: number;
  duplicateCount: number;
} {
  validateZipArchiveSafety(fileBuffer);
  const wb = XLSX.read(fileBuffer, { type: 'buffer', raw: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const existingIds = new Set(
    academicState.enrolments.filter((e) => e.courseId === courseId).map((e) => e.studentId)
  );
  const seenInFile = new Set<string>();
  const rows: RosterImportPreviewRow[] = [];

  rawRows.forEach((r, idx) => {
    const getField = (candidates: string[]) => {
      for (const key of Object.keys(r)) {
        const norm = key.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (candidates.includes(norm)) return String(r[key] ?? '').trim();
      }
      return '';
    };

    const studentId = getField(['studentid', 'id', 'universityid', 'matricule', 'schoolid', 'rollno']);
    const firstName = getField(['firstname', 'first', 'givenname']);
    const lastName = getField(['lastname', 'last', 'surname', 'familyname']);
    const email = getField(['institutionalemail', 'email']);
    const groupName = getField(['projectgroup', 'group', 'team']);

    if (!studentId) {
      rows.push({
        rowNumber: idx + 2,
        studentId,
        firstName,
        lastName,
        email,
        groupName,
        status: 'error',
        issue: 'Missing Student_ID',
      });
      return;
    }
    if (!firstName || !lastName) {
      rows.push({
        rowNumber: idx + 2,
        studentId,
        firstName,
        lastName,
        email,
        groupName,
        status: 'error',
        issue: 'Missing first name or last name',
      });
      return;
    }
    if (seenInFile.has(studentId)) {
      rows.push({
        rowNumber: idx + 2,
        studentId,
        firstName,
        lastName,
        email,
        groupName,
        status: 'duplicate_in_file',
        issue: `Duplicate Student_ID "${studentId}" in uploaded spreadsheet`,
      });
      return;
    }
    seenInFile.add(studentId);
    if (existingIds.has(studentId)) {
      rows.push({
        rowNumber: idx + 2,
        studentId,
        firstName,
        lastName,
        email,
        groupName,
        status: 'already_enrolled',
        issue: 'Already enrolled in this course',
      });
      return;
    }

    rows.push({
      rowNumber: idx + 2,
      studentId,
      firstName,
      lastName,
      email: email || undefined,
      groupName: groupName || undefined,
      status: 'valid',
    });
  });

  return {
    rows,
    validCount: rows.filter((r) => r.status === 'valid').length,
    errorCount: rows.filter((r) => r.status === 'error').length,
    duplicateCount: rows.filter(
      (r) => r.status === 'duplicate_in_file' || r.status === 'already_enrolled'
    ).length,
  };
}

// --- Assessment & Gradebook Management ---
export function createOrUpdateAssessment(params: {
  courseId: string;
  professorUid: string;
  professorName: string;
  assessment: Partial<CourseAssessment> & { id?: string; name: string };
}): { ok: true; assessment: CourseAssessment } | { ok: false; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) {
    return { ok: false, error: 'Course not found or access denied.' };
  }

  for (const item of params.assessment.items ?? []) {
    const check = validateItemMappingAllocation(item);
    if (!check.valid) {
      return { ok: false, error: check.error || 'Invalid outcome mark allocation.' };
    }
  }

  const now = new Date().toISOString();
  const existing = params.assessment.id
    ? academicState.assessments[params.assessment.id]
    : undefined;
  if (params.assessment.id && (!existing || existing.courseId !== course.id)) {
    return { ok: false, error: 'Assessment not found in this course.' };
  }

  const sanitizedPatch = { ...params.assessment };
  delete sanitizedPatch.releaseStatus;
  delete sanitizedPatch.publishedAt;

  const items = sanitizedPatch.items ?? existing?.items ?? [];
  const computedMax = items.reduce((s, i) => s + (i.maxMarks ?? 0), 0);
  const nextMaxMarks =
    computedMax > 0 ? computedMax : (sanitizedPatch.maxMarks ?? existing?.maxMarks ?? null);

  let nextVersion = existing ? existing.version : 1;
  let nextSnapshots = existing?.versionSnapshots;

  if (existing) {
    const itemsChanged =
      sanitizedPatch.items !== undefined &&
      JSON.stringify(sanitizedPatch.items) !== JSON.stringify(existing.items);
    const maxChanged = nextMaxMarks !== existing.maxMarks;

    if (itemsChanged || maxChanged) {
      const hasExistingGrades = Object.values(academicState.grades).some(
        (g) => g.assessmentId === existing.id && g.assessmentVersion === existing.version
      );
      if (hasExistingGrades) {
        nextSnapshots = {
          ...(existing.versionSnapshots || {}),
          [existing.version]: {
            version: existing.version,
            items: structuredClone(existing.items),
            maxMarks: existing.maxMarks,
            savedAt: now,
          },
        };
      }
      nextVersion = existing.version + 1;
    }
  }

  const saved: CourseAssessment = existing
    ? {
        ...existing,
        ...sanitizedPatch,
        id: existing.id,
        courseId: existing.courseId,
        version: nextVersion,
        ...(nextSnapshots ? { versionSnapshots: nextSnapshots } : {}),
        maxMarks: nextMaxMarks,
        updatedAt: now,
      }
    : {
        id: `ass-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        courseId: course.id,
        version: 1,
        name: sanitizedPatch.name.trim(),
        type: sanitizedPatch.type ?? 'test',
        academicWeek: sanitizedPatch.academicWeek ?? course.currentWeek,
        plannedDate: sanitizedPatch.plannedDate ?? null,
        actualDate: sanitizedPatch.actualDate ?? null,
        isScheduledVisibleToStudents: sanitizedPatch.isScheduledVisibleToStudents ?? false,
        chapterIds: sanitizedPatch.chapterIds ?? [],
        intendedCloIds: sanitizedPatch.intendedCloIds ?? [],
        maxMarks: nextMaxMarks,
        courseWeightPercent: sanitizedPatch.courseWeightPercent ?? null,
        status: sanitizedPatch.status ?? 'draft',
        releaseStatus: 'draft',
        isDemonstrationData: Boolean(sanitizedPatch.isDemonstrationData),
        sourceDocument: sanitizedPatch.sourceDocument ?? null,
        items,
        alignmentAlerts: sanitizedPatch.alignmentAlerts ?? [],
        rubricId: sanitizedPatch.rubricId ?? null,
        notes: sanitizedPatch.notes,
        createdAt: now,
        updatedAt: now,
      };

  withTransaction(() => {
    academicState.assessments[saved.id] = saved;
    appendAuditLog({
      courseId: course.id,
      category: 'assessment_mapping',
      actorUid: params.professorUid,
      actorName: params.professorName,
      summary: `${existing ? 'Updated' : 'Created'} assessment "${saved.name}" (v${saved.version}).`,
    });
  });

  return { ok: true, assessment: saved };
}

export function deleteDraftAssessment(params: {
  courseId: string;
  assessmentId: string;
  professorUid: string;
  professorName: string;
}): { ok: true } | { ok: false; status: number; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) {
    return { ok: false, status: 404, error: 'Course not found or access denied.' };
  }
  const assessment = academicState.assessments[params.assessmentId];
  if (!assessment || assessment.courseId !== course.id) {
    return { ok: false, status: 404, error: 'Assessment not found in this course.' };
  }
  if (assessment.releaseStatus === 'published') {
    return {
      ok: false,
      status: 400,
      error: 'Published assessments cannot be deleted while live to students. Return grades to draft status first.',
    };
  }

  withTransaction(() => {
    delete academicState.assessments[params.assessmentId];
    for (const [k, g] of Object.entries(academicState.grades)) {
      if (g.assessmentId === params.assessmentId) {
        delete academicState.grades[k];
      }
    }
    for (const [rid, r] of Object.entries(academicState.rubrics)) {
      if (r.assessmentId === params.assessmentId) {
        delete academicState.rubrics[rid];
      }
    }
    for (const [eid, ev] of Object.entries(academicState.rubricEvaluations)) {
      if (ev.assessmentId === params.assessmentId) {
        delete academicState.rubricEvaluations[eid];
      }
    }
    for (const ex of Object.values(bankStore())) {
      if (ex.courseId === course.id && ex.usedInAssessmentIds.includes(params.assessmentId)) {
        ex.usedInAssessmentIds = ex.usedInAssessmentIds.filter((id) => id !== params.assessmentId);
      }
    }
    for (const gw of course.gradingWeights || []) {
      gw.linkedAssessmentIds = (gw.linkedAssessmentIds || []).filter(
        (id) => id !== params.assessmentId
      );
    }

    appendAuditLog({
      courseId: course.id,
      category: 'assessment_mapping',
      actorUid: params.professorUid,
      actorName: params.professorName,
      summary: `Deleted draft assessment "${assessment.name}".`,
    });
  });

  return { ok: true };
}

export function saveGradesBatch(params: {
  courseId: string;
  assessmentId: string;
  professorUid: string;
  professorName: string;
  updates: Array<{
    studentUserId: string;
    itemMarks: Record<
      string,
      { status: GradeValueStatus; earnedMarks: number | null; comment?: string }
    >;
    overallComment?: string;
  }>;
  reason?: string;
}): { ok: true; updatedCount: number; revisionsLogged: number } | { ok: false; error: string } {
  const course = academicState.courses[params.courseId];
  const assessment = academicState.assessments[params.assessmentId];
  if (
    !course ||
    !assessment ||
    assessment.courseId !== course.id ||
    !canProfessorMutateCourse(course, params.professorUid)
  ) {
    return { ok: false, error: 'Assessment not found or access denied.' };
  }

  const itemById = new Map(assessment.items.map((i) => [i.id, i]));
  const VALID_STATUSES = new Set<string>([
    'valid',
    'zero',
    'absent',
    'exempt',
    'not_graded',
    'withdrawn',
  ]);

  // Pre-validate the ENTIRE batch before mutating any state (zero partial commits)
  for (const upd of params.updates) {
    for (const [itemId, m] of Object.entries(upd.itemMarks || {})) {
      const item = itemById.get(itemId);
      if (!item) continue;
      if (!VALID_STATUSES.has(m.status)) {
        return { ok: false, error: `Invalid mark status "${m.status}". No grades were saved.` };
      }
      if (
        m.status === 'valid' &&
        (typeof m.earnedMarks !== 'number' ||
          !Number.isFinite(m.earnedMarks) ||
          m.earnedMarks < 0 ||
          (item.maxMarks !== null && m.earnedMarks > item.maxMarks))
      ) {
        return {
          ok: false,
          error: `Invalid mark (${m.earnedMarks}) on ${item.numberLabel}. Maximum is ${item.maxMarks}. No grades were saved.`,
        };
      }
    }
  }

  const now = new Date().toISOString();
  let revisionsLogged = 0;

  withTransaction(() => {
    for (const upd of params.updates) {
      const enrol = academicState.enrolments.find(
        (e) => e.courseId === course.id && e.studentUserId === upd.studentUserId
      );
      if (!enrol) continue;

      const key = `${assessment.id}::${upd.studentUserId}`;
      const existing = academicState.grades[key];
      const nextItemMarks: StudentAssessmentGrade['itemMarks'] = { ...(existing?.itemMarks ?? {}) };

      for (const [itemId, incomingMark] of Object.entries(upd.itemMarks || {})) {
        const item = itemById.get(itemId);
        if (!item) continue;

        const normalizedMark = {
          itemId,
          status: incomingMark.status,
          earnedMarks:
            incomingMark.status === 'zero'
              ? 0
              : incomingMark.status === 'valid'
                ? incomingMark.earnedMarks
                : null,
          comment: incomingMark.comment,
        };

        const prev = existing?.itemMarks[itemId];
        if (
          !prev ||
          prev.status !== normalizedMark.status ||
          prev.earnedMarks !== normalizedMark.earnedMarks
        ) {
          academicState.gradeRevisions.unshift({
            id: `rev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            courseId: course.id,
            assessmentId: assessment.id,
            studentUserId: upd.studentUserId,
            itemId,
            previousStatus: prev?.status ?? null,
            previousMarks: prev?.earnedMarks ?? null,
            newStatus: normalizedMark.status,
            newMarks: normalizedMark.earnedMarks,
            reason: params.reason,
            changedBy: params.professorName,
            changedAt: now,
          });
          revisionsLogged += 1;
        }

        nextItemMarks[itemId] = normalizedMark;
      }

      academicState.grades[key] = {
        id: existing?.id ?? `grade-${assessment.id}-${enrol.studentId}`,
        courseId: course.id,
        assessmentId: assessment.id,
        assessmentVersion: assessment.version,
        studentUserId: upd.studentUserId,
        studentId: enrol.studentId,
        itemMarks: nextItemMarks,
        overallComment:
          upd.overallComment !== undefined ? upd.overallComment : existing?.overallComment,
        updatedAt: now,
        updatedBy: params.professorUid,
      };
    }

    if (assessment.status === 'draft' || assessment.status === 'scheduled') {
      assessment.status = 'graded';
      assessment.updatedAt = now;
    }

    appendAuditLog({
      courseId: course.id,
      category: 'grade_change',
      actorUid: params.professorUid,
      actorName: params.professorName,
      summary: `Saved exercise-level grades for "${assessment.name}" (${revisionsLogged} mark revisions logged).`,
    });
  });

  return { ok: true, updatedCount: params.updates.length, revisionsLogged };
}

export function setAssessmentReleaseStatus(params: {
  courseId: string;
  assessmentId: string;
  professorUid: string;
  professorName: string;
  releaseStatus: 'draft' | 'published';
}): CourseAssessment | null {
  const course = academicState.courses[params.courseId];
  const assessment = academicState.assessments[params.assessmentId];
  if (
    !course ||
    !assessment ||
    assessment.courseId !== course.id ||
    !canProfessorMutateCourse(course, params.professorUid)
  ) {
    return null;
  }
  const now = new Date().toISOString();
  withTransaction(() => {
    assessment.releaseStatus = params.releaseStatus;
    assessment.publishedAt = params.releaseStatus === 'published' ? now : null;
    assessment.updatedAt = now;
    appendAuditLog({
      courseId: course.id,
      category: 'grade_publish',
      actorUid: params.professorUid,
      actorName: params.professorName,
      summary:
        params.releaseStatus === 'published'
          ? `Published grades for "${assessment.name}" to enrolled students.`
          : `Returned "${assessment.name}" grades to private draft status.`,
    });
  });
  return assessment;
}

// --- Excel Gradebook Template, Preview, Commit & Export ---
export function generateAssessmentGradeTemplateXlsx(
  courseId: string,
  assessmentId: string
): Buffer | null {
  const course = academicState.courses[courseId];
  const assessment = academicState.assessments[assessmentId];
  if (!course || !assessment || assessment.courseId !== courseId) return null;

  const enrolments = academicState.enrolments.filter(
    (e) => e.courseId === courseId && e.status === 'active'
  );

  const header = [
    'Student_ID',
    'Student_Name',
    ...assessment.items.map((it) => `${it.numberLabel} (/${it.maxMarks ?? '?'}) [${it.id}]`),
    'Total',
  ];

  const rows = enrolments.map((e) => {
    const stu = academicState.studentsByUserId[e.studentUserId];
    const existingGrade = academicState.grades[`${assessmentId}::${e.studentUserId}`];
    const marks = assessment.items.map((it) => {
      const m = existingGrade?.itemMarks[it.id];
      if (!m || m.status === 'not_graded') return '';
      if (m.status === 'absent') return 'ABSENT';
      if (m.status === 'exempt') return 'EXEMPT';
      if (m.status === 'zero') return 0;
      return m.earnedMarks ?? '';
    });
    const numericSum = marks.reduce<number>(
      (acc, val) => (typeof val === 'number' ? acc + val : acc),
      0
    );
    return [
      e.studentId,
      stu ? `${stu.firstName} ${stu.lastName}` : e.studentId,
      ...marks,
      marks.some((v) => typeof v === 'number') ? numericSum : '',
    ];
  });

  const ws = XLSX.utils.aoa_to_sheet(sanitizeSpreadsheetAoA([header, ...rows]));
  ws['!cols'] = [
    { wch: 15 },
    { wch: 24 },
    ...assessment.items.map(() => ({ wch: 22 })),
    { wch: 10 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Grades');

  const metaSheet = XLSX.utils.aoa_to_sheet(
    sanitizeSpreadsheetAoA([
      ['Item_ID', 'Number_Label', 'Title', 'Max_Marks', 'Assessment_ID', 'Assessment_Version'],
      ...assessment.items.map((it) => [
        it.id,
        it.numberLabel,
        it.title,
        it.maxMarks ?? '',
        assessment.id,
        assessment.version,
      ]),
    ])
  );
  XLSX.utils.book_append_sheet(wb, metaSheet, 'Item_Metadata');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export interface GradeImportPreviewRow {
  rowNumber: number;
  studentId: string;
  studentUserId: string | null;
  studentName: string;
  parsedMarks: Record<string, { status: GradeValueStatus; earnedMarks: number | null }>;
  calculatedTotal: number | null;
  suppliedTotal: number | null;
  totalMismatch: boolean;
  wouldOverwriteExisting: boolean;
  status: 'valid' | 'warning_overwrite' | 'unknown_student' | 'duplicate_row' | 'invalid';
  issues: string[];
}

export function previewGradeImport(params: {
  courseId: string;
  assessmentId: string;
  fileBuffer: Buffer;
}): {
  matchedColumns: Array<{
    columnHeader: string;
    itemId: string;
    itemLabel: string;
    maxMarks: number | null;
  }>;
  unmatchedColumns: string[];
  rows: GradeImportPreviewRow[];
  missingEnrolledStudents: Array<{ studentId: string; fullName: string }>;
  hasOverwriteConflicts: boolean;
} | null {
  const assessment = academicState.assessments[params.assessmentId];
  if (!assessment || assessment.courseId !== params.courseId) return null;

  validateZipArchiveSafety(params.fileBuffer);
  const wb = XLSX.read(params.fileBuffer, { type: 'buffer', raw: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  const rawHeaderRow = matrix.length > 0 && Array.isArray(matrix[0]) ? matrix[0] : [];
  const dataRows = matrix
    .slice(1)
    .filter((row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== ''));

  const matchedColumnsWithIndex: Array<{
    colIndex: number;
    columnHeader: string;
    itemId: string;
    itemLabel: string;
    maxMarks: number | null;
  }> = [];
  const unmatchedColumns: string[] = [];
  let studentIdColIdx = -1;
  let totalColIdx = -1;

  rawHeaderRow.forEach((rawHeader, colIdx) => {
    const h = String(rawHeader ?? '').trim();
    if (!h) return;
    const norm = h.toLowerCase().replace(/[^a-z0-9]/g, '');

    if (['studentid', 'id', 'universityid', 'matricule', 'schoolid'].includes(norm)) {
      if (studentIdColIdx === -1) studentIdColIdx = colIdx;
      return;
    }
    if (['studentname', 'name', 'fullname'].includes(norm)) {
      return;
    }
    if (['total', 'totalmarks', 'score'].includes(norm)) {
      if (totalColIdx === -1) totalColIdx = colIdx;
      return;
    }

    // Match strictly by [itemId] token OR exact normalized numberLabel / numberLabel + title (NEVER startsWith!)
    const bracketMatch = h.match(/\[([^\]]+)\]/);
    const byId = bracketMatch
      ? assessment.items.find((it) => it.id === bracketMatch[1].trim())
      : undefined;

    const strippedHeader = h
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\([^)]*\)/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    const matchedItem =
      byId ||
      assessment.items.find((it) => {
        const cleanLabel = it.numberLabel.toLowerCase().replace(/[^a-z0-9]/g, '');
        const cleanLabelAndTitle = `${it.numberLabel}${it.title || ''}`
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');
        return (
          strippedHeader.length > 0 &&
          (strippedHeader === cleanLabel || strippedHeader === cleanLabelAndTitle)
        );
      });

    if (matchedItem) {
      matchedColumnsWithIndex.push({
        colIndex: colIdx,
        columnHeader: h,
        itemId: matchedItem.id,
        itemLabel: matchedItem.numberLabel,
        maxMarks: matchedItem.maxMarks,
      });
    } else {
      unmatchedColumns.push(h);
    }
  });

  // Detect duplicate exercise column headers mapping to the same itemId
  const itemHeaderCount = new Map<string, number>();
  for (const col of matchedColumnsWithIndex) {
    itemHeaderCount.set(col.itemId, (itemHeaderCount.get(col.itemId) ?? 0) + 1);
  }
  const hasDuplicateExerciseHeaders = Array.from(itemHeaderCount.values()).some((cnt) => cnt > 1);

  const courseEnrolments = academicState.enrolments.filter((e) => e.courseId === params.courseId);
  const enrolBySid = new Map(courseEnrolments.map((e) => [e.studentId, e]));
  const seenSids = new Set<string>();
  const rows: GradeImportPreviewRow[] = [];
  let hasOverwriteConflicts = false;

  dataRows.forEach((rawRow, idx) => {
    const sid = studentIdColIdx >= 0 ? String(rawRow[studentIdColIdx] ?? '').trim() : '';
    const enrol = enrolBySid.get(sid);
    const stu = enrol ? academicState.studentsByUserId[enrol.studentUserId] : undefined;
    const issues: string[] = [];
    const parsedMarks: Record<string, { status: GradeValueStatus; earnedMarks: number | null }> = {};

    if (hasDuplicateExerciseHeaders) {
      issues.push('Duplicate exercise column header in spreadsheet.');
    }

    let isDuplicateStudentRow = false;
    if (!sid) {
      issues.push('Missing Student_ID');
    } else if (seenSids.has(sid)) {
      isDuplicateStudentRow = true;
      issues.push(`Duplicate row for Student_ID ${sid}`);
    } else if (!enrol) {
      issues.push(`Unknown Student_ID "${sid}" — not enrolled in this course`);
    }
    if (sid) seenSids.add(sid);

    let calcSum = 0;
    let anyNum = false;
    let invalidCell = hasDuplicateExerciseHeaders;

    for (const col of matchedColumnsWithIndex) {
      const rawVal = String(rawRow[col.colIndex] ?? '').trim();
      const upper = rawVal.toUpperCase();
      if (rawVal === '' || upper === 'NG' || upper === 'NOT_GRADED') {
        parsedMarks[col.itemId] = { status: 'not_graded', earnedMarks: null };
      } else if (upper === 'ABS' || upper === 'ABSENT') {
        parsedMarks[col.itemId] = { status: 'absent', earnedMarks: null };
      } else if (upper === 'EX' || upper === 'EXEMPT') {
        parsedMarks[col.itemId] = { status: 'exempt', earnedMarks: null };
      } else {
        const num = Number(rawVal);
        if (!Number.isFinite(num) || num < 0) {
          invalidCell = true;
          issues.push(`${col.itemLabel}: invalid mark "${rawVal}"`);
        } else if (col.maxMarks !== null && num > col.maxMarks) {
          invalidCell = true;
          issues.push(`${col.itemLabel}: ${num} exceeds maximum (${col.maxMarks})`);
        } else if (num === 0) {
          parsedMarks[col.itemId] = { status: 'zero', earnedMarks: 0 };
          anyNum = true;
        } else {
          parsedMarks[col.itemId] = { status: 'valid', earnedMarks: num };
          calcSum += num;
          anyNum = true;
        }
      }
    }

    const suppliedRaw = totalColIdx >= 0 ? String(rawRow[totalColIdx] ?? '').trim() : '';
    const suppliedTotal =
      suppliedRaw !== '' && Number.isFinite(Number(suppliedRaw)) ? Number(suppliedRaw) : null;
    const calculatedTotal = anyNum ? calcSum : null;
    const totalMismatch =
      suppliedTotal !== null &&
      calculatedTotal !== null &&
      Math.abs(suppliedTotal - calculatedTotal) > 0.05;
    if (totalMismatch) {
      issues.push(
        `Supplied Total (${suppliedTotal}) differs from recalculated sum (${calculatedTotal}). ConceptLens uses recalculated exercise marks.`
      );
    }

    const existingGrade = enrol
      ? academicState.grades[`${params.assessmentId}::${enrol.studentUserId}`]
      : undefined;
    let wouldOverwriteExisting = false;
    if (existingGrade) {
      for (const [itemId, nextM] of Object.entries(parsedMarks)) {
        const prev = existingGrade.itemMarks[itemId];
        if (
          prev &&
          prev.status !== 'not_graded' &&
          (prev.status !== nextM.status || prev.earnedMarks !== nextM.earnedMarks)
        ) {
          wouldOverwriteExisting = true;
        }
      }
    }
    if (wouldOverwriteExisting) hasOverwriteConflicts = true;

    let status: GradeImportPreviewRow['status'] = 'valid';
    if (!sid || invalidCell) status = 'invalid';
    else if (isDuplicateStudentRow) status = 'duplicate_row';
    else if (!enrol) status = 'unknown_student';
    else if (wouldOverwriteExisting) status = 'warning_overwrite';

    rows.push({
      rowNumber: idx + 2,
      studentId: sid,
      studentUserId: enrol?.studentUserId ?? null,
      studentName: stu ? `${stu.firstName} ${stu.lastName}` : sid || '(Unknown)',
      parsedMarks,
      calculatedTotal,
      suppliedTotal,
      totalMismatch,
      wouldOverwriteExisting,
      status,
      issues,
    });
  });

  const missingEnrolledStudents = courseEnrolments
    .filter((e) => e.status === 'active' && !seenSids.has(e.studentId))
    .map((e) => {
      const s = academicState.studentsByUserId[e.studentUserId];
      return {
        studentId: e.studentId,
        fullName: s ? `${s.firstName} ${s.lastName}` : e.studentId,
      };
    });

  return {
    matchedColumns: matchedColumnsWithIndex.map(
      ({ columnHeader, itemId, itemLabel, maxMarks }) => ({
        columnHeader,
        itemId,
        itemLabel,
        maxMarks,
      })
    ),
    unmatchedColumns,
    rows,
    missingEnrolledStudents,
    hasOverwriteConflicts,
  };
}

export function commitGradeImport(params: {
  courseId: string;
  assessmentId: string;
  professorUid: string;
  professorName: string;
  fileName: string;
  rows: GradeImportPreviewRow[];
  allowOverwriteExisting: boolean;
}): { ok: true; importAudit: GradeImportAudit } | { ok: false; error: string } {
  const assessment = academicState.assessments[params.assessmentId];
  if (!assessment || assessment.courseId !== params.courseId) {
    return { ok: false, error: 'Assessment not found.' };
  }

  return withTransaction(() => {
    if (!params.allowOverwriteExisting) {
      // Re-verify live grades in state to prevent stale preview payloads from overwriting newly saved grades!
      for (const r of params.rows) {
        if (!r.studentUserId || (r.status !== 'valid' && r.status !== 'warning_overwrite')) {
          continue;
        }
        if (r.status === 'warning_overwrite') {
          return {
            ok: false as const,
            error: 'Existing grades would be overwritten. Confirm overwrite permission before committing.',
          };
        }
        const liveGrade = academicState.grades[`${params.assessmentId}::${r.studentUserId}`];
        if (liveGrade) {
          const hasExistingGradedMark = Object.values(liveGrade.itemMarks || {}).some(
            (m) =>
              m.status === 'valid' ||
              m.status === 'zero' ||
              m.status === 'absent' ||
              m.status === 'exempt'
          );
          if (hasExistingGradedMark) {
            return {
              ok: false as const,
              error:
                'Existing grades were modified since preview. Re-run preview or confirm overwrite.',
            };
          }
        }
      }
    }

    const eligibleRows = params.rows.filter(
      (r) =>
        r.studentUserId &&
        (r.status === 'valid' || (r.status === 'warning_overwrite' && params.allowOverwriteExisting))
    );
    if (eligibleRows.length === 0) {
      return {
        ok: false as const,
        error: params.allowOverwriteExisting
          ? 'No valid student rows available to import.'
          : 'Existing grades would be overwritten. Confirm overwrite permission before committing.',
      };
    }

    const result = saveGradesBatch({
      courseId: params.courseId,
      assessmentId: params.assessmentId,
      professorUid: params.professorUid,
      professorName: params.professorName,
      updates: eligibleRows.map((r) => ({
        studentUserId: r.studentUserId!,
        itemMarks: r.parsedMarks,
      })),
      reason: `Excel/CSV import from ${params.fileName}`,
    });

    if (!result.ok) return result;

    const audit: GradeImportAudit = {
      id: `imp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      courseId: params.courseId,
      assessmentId: params.assessmentId,
      assessmentVersion: assessment.version,
      fileName: params.fileName,
      importedBy: params.professorName,
      importedAt: new Date().toISOString(),
      recordsImported: eligibleRows.length,
      overwrittenCells: result.revisionsLogged,
      summary: `Imported ${eligibleRows.length} student rows (${result.revisionsLogged} updated exercise marks).`,
    };
    academicState.gradeImports.unshift(audit);
    persistState();
    return { ok: true as const, importAudit: audit };
  });
}

// --- Zod-Validated Rubric & Rubric Evaluation Management ---
const RubricPerformanceLevelSchema = z.object({
  id: z.string().min(1).max(128),
  label: z.string().trim().min(1).max(120),
  minMarks: z.number().min(0).max(10000),
  maxMarks: z.number().min(0).max(10000),
  descriptor: z.string().max(1200).default(''),
});

const RubricCriterionSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(1200).default(''),
  maxMarks: z.number().min(0).max(10000),
  weightPercent: z.number().min(0).max(100).nullable().optional(),
  cloIds: z.array(z.string().max(128)).default([]),
  programmeOutcomeIds: z.array(z.string().max(128)).default([]),
  levels: z.array(RubricPerformanceLevelSchema).max(20).default([]),
});

export const SaveRubricInputSchema = z.object({
  id: z.string().min(1).max(128),
  assessmentId: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(200),
  version: z.number().int().min(1).max(1000).default(1),
  scoringMode: z.enum(['numeric', 'performance_level']).default('performance_level'),
  isGroupProject: z.boolean().default(false),
  supportsIndividualContribution: z.boolean().default(false),
  frameworkLabel: z.string().max(200).optional(),
  isIllustrativeDemo: z.boolean().default(false),
  approvalStatus: z.enum(['draft', 'approved']).default('draft'),
  calculationMethodology: z.string().max(400).default('Sum of criterion marks'),
  sourceFileName: z.string().max(240).nullable().optional(),
  criteria: z.array(RubricCriterionSchema).min(1).max(50),
  createdAt: z.string().optional(),
  extractionWarnings: z.array(z.string().max(400)).optional(),
});

export const SaveRubricEvaluationSchema = z.object({
  id: z.string().min(1).max(128),
  rubricId: z.string().min(1).max(128),
  assessmentId: z.string().min(1).max(128),
  targetType: z.enum(['individual', 'group']),
  studentUserId: z.string().max(128).nullable().optional(),
  groupName: z.string().max(120).nullable().optional(),
  groupMemberUserIds: z.array(z.string().max(128)).max(100).optional(),
  groupScoreSeparateNote: z.string().max(1000).optional(),
  individualContributionMarks: z
    .record(z.string(), z.number().min(-1000).max(10000).nullable())
    .optional(),
  criterionScores: z.record(
    z.string(),
    z.object({
      criterionId: z.string().min(1).max(128),
      selectedLevelId: z.string().max(128).nullable().optional(),
      awardedMarks: z.number().min(0).max(10000).nullable(),
      comment: z.string().max(1000).optional(),
    })
  ),
  overallComment: z.string().max(2000).optional(),
});

export function saveRubric(params: {
  courseId: string;
  professorUid: string;
  professorName: string;
  rubric: AssessmentRubric;
}): AssessmentRubric | null {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) return null;

  const validated = SaveRubricInputSchema.safeParse(params.rubric);
  if (!validated.success) return null;
  const rData = validated.data;

  // Approved rubrics must have positive maxMarks on every criterion
  if (rData.approvalStatus === 'approved' && rData.criteria.some((c) => c.maxMarks <= 0)) {
    return null;
  }

  const prevRubric = academicState.rubrics[rData.id];
  const targetAss = academicState.assessments[rData.assessmentId];
  if ((prevRubric && prevRubric.courseId !== course.id) || !targetAss || targetAss.courseId !== course.id) {
    return null;
  }

  const now = new Date().toISOString();
  const saved: AssessmentRubric = {
    ...rData,
    courseId: course.id,
    createdAt: prevRubric?.createdAt || rData.createdAt || now,
    updatedAt: now,
  };

  withTransaction(() => {
    academicState.rubrics[saved.id] = saved;
    targetAss.rubricId = saved.id;
    appendAuditLog({
      courseId: course.id,
      category: 'rubric',
      actorUid: params.professorUid,
      actorName: params.professorName,
      summary: `Saved rubric "${saved.name}" (${saved.approvalStatus}).`,
    });
  });

  return saved;
}

export function saveRubricEvaluation(params: {
  courseId: string;
  professorUid: string;
  professorName: string;
  evaluation: RubricEvaluationRecord;
}): RubricEvaluationRecord | null {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) return null;

  const validated = SaveRubricEvaluationSchema.safeParse(params.evaluation);
  if (!validated.success) return null;
  const evData = validated.data;

  const prevEval = academicState.rubricEvaluations[evData.id];
  const evalAss = academicState.assessments[evData.assessmentId];
  const rubric = academicState.rubrics[evData.rubricId];
  if (
    (prevEval && prevEval.courseId !== course.id) ||
    !evalAss ||
    evalAss.courseId !== course.id ||
    !rubric ||
    rubric.courseId !== course.id
  ) {
    return null;
  }

  // Enforce criterion maxMarks upper bounds
  const critMaxById = new Map(rubric.criteria.map((c) => [c.id, c.maxMarks]));
  for (const [critId, score] of Object.entries(evData.criterionScores)) {
    const maxAllowed = critMaxById.get(critId);
    if (maxAllowed !== undefined && score.awardedMarks !== null && score.awardedMarks > maxAllowed) {
      return null;
    }
  }

  const saved: RubricEvaluationRecord = {
    ...evData,
    courseId: course.id,
    evaluatedBy: params.professorName,
    updatedAt: new Date().toISOString(),
  };

  withTransaction(() => {
    academicState.rubricEvaluations[saved.id] = saved;
    appendAuditLog({
      courseId: course.id,
      category: 'rubric',
      actorUid: params.professorUid,
      actorName: params.professorName,
      summary: `Updated rubric evaluation (${saved.targetType === 'group' ? saved.groupName : saved.studentUserId}).`,
    });
  });

  return saved;
}

// --- Link Live Diagnostic Session to Course ---
export function linkLiveSessionToCourse(
  courseId: string,
  professorUid: string,
  sessionId: string
): boolean {
  const course = academicState.courses[courseId];
  if (!course || !canProfessorMutateCourse(course, professorUid)) return false;
  setSessionCourseBinding(sessionId, course.ownerId, courseId, course.institutionId);
  setSessionCourseBinding(sessionId, professorUid, courseId, course.institutionId);
  if (!course.linkedLiveSessionIds.includes(sessionId)) {
    course.linkedLiveSessionIds.push(sessionId);
    persistState();
  }
  return true;
}

// --- Report Excel Export (Sanitized against Formula Injection; Supports Anonymized Mode) ---
export function exportCourseReportXlsx(params: {
  courseId: string;
  anonymized: boolean;
}): Buffer | null {
  const course = academicState.courses[params.courseId];
  const analytics = getCourseAnalytics(params.courseId, true);
  if (!course || !analytics) return null;

  const wb = XLSX.utils.book_new();

  const overviewSheet = XLSX.utils.aoa_to_sheet(
    sanitizeSpreadsheetAoA([
      ['ConceptLens — Course Assessment Report'],
      ['Generated At', analytics.computedAt],
      ['Course', `${course.courseCode} — ${course.courseTitle}`],
      ['Institution', `${course.institutionName} / ${course.faculty} / ${course.department}`],
      ['Term', `${course.academicTerm} (${course.academicYear})`],
      ['Professor', course.ownerName],
      ['Active Enrolled Students', analytics.activeEnrolledCount],
      ['Withdrawn Students (excluded from attainment)', analytics.withdrawnCount],
      [
        'Individual Achievement Threshold',
        course.attainmentPolicy.individualThresholdPercent !== null
          ? `${course.attainmentPolicy.individualThresholdPercent}%`
          : 'Not configured',
      ],
      [
        'Cohort Attainment Target',
        course.attainmentPolicy.cohortTargetPercent !== null
          ? `${course.attainmentPolicy.cohortTargetPercent}%`
          : 'Not configured',
      ],
      ['Aggregation Methodology', course.attainmentPolicy.aggregationMethod],
      [
        'Programme Outcome Formula',
        course.attainmentPolicy.programmeAggregationConfigured
          ? 'Configured'
          : 'Not configured — course contribution only',
      ],
      [
        'Privacy Mode',
        params.anonymized ? 'Anonymized / Aggregate-Only' : 'Authorized Professor Internal Export',
      ],
    ])
  );
  XLSX.utils.book_append_sheet(wb, overviewSheet, 'Course_Overview');

  const cloSheet = XLSX.utils.aoa_to_sheet(
    sanitizeSpreadsheetAoA([
      [
        'CLO',
        'Short Description',
        'Official Wording',
        'Teaching Coverage',
        'Approved Assessment Items',
        'Eligible Assessed',
        'Absent',
        'Meeting Latest Threshold',
        'Latest Cohort Attainment (%)',
        'Cumulative Cohort Attainment (%)',
        'Target (%)',
        'Status',
      ],
      ...analytics.cloSummaries.map((c) => [
        c.cloCode,
        c.shortDescription,
        c.officialWording,
        `${c.teachingCompletedChaptersCount}/${c.teachingTotalChaptersCount} (${c.teachingCoverageStatus})`,
        c.assessmentCoverageCount,
        c.eligibleAssessedCount,
        c.studentsAbsentCount,
        c.studentsMeetingLatestThreshold,
        roundDisplay(c.latestCohortAttainmentPercent) ?? 'N/A',
        roundDisplay(c.cumulativeCohortAttainmentPercent) ?? 'N/A',
        c.cohortTargetPercent ?? 'N/A',
        c.statusLabel,
      ]),
    ])
  );
  XLSX.utils.book_append_sheet(wb, cloSheet, 'CLO_Attainment');

  const ploSheet = XLSX.utils.aoa_to_sheet(
    sanitizeSpreadsheetAoA([
      [
        'Internal_ID',
        'Group',
        'Display_Code',
        'Official_Wording',
        'Linked_CLOs',
        'Assessed_Linked_CLOs',
        'Methodology_Status',
      ],
      ...analytics.programmeOutcomeContributions.map((p) => [
        p.programmeOutcomeId,
        p.groupName,
        p.displayCode,
        p.officialWording,
        p.linkedCloIds.join(', '),
        p.assessedLinkedCloCount,
        p.statusBanner,
      ]),
    ])
  );
  XLSX.utils.book_append_sheet(wb, ploSheet, 'PLO_Contribution');

  const stuRows = Object.values(analytics.studentSummaries)
    .filter((s) => s.enrolmentStatus === 'active')
    .map((s, idx) => [
      params.anonymized ? `Student_${String(idx + 1).padStart(3, '0')}` : s.studentId,
      ...(params.anonymized ? [] : [s.fullName]),
      ...course.clos.map((c) => {
        const sc = s.cloMap[c.id];
        return sc && sc.latestPercent !== null
          ? `${roundDisplay(sc.latestPercent)}%`
          : 'Insufficient evidence';
      }),
    ]);

  const stuHeader = [
    params.anonymized ? 'Anonymized_Student' : 'Student_ID',
    ...(params.anonymized ? [] : ['Student_Name']),
    ...course.clos.map((c) => `${c.code} (Latest)`),
  ];
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(sanitizeSpreadsheetAoA([stuHeader, ...stuRows])),
    'Student_CLO_Matrix'
  );

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

// --- Strictly Isolated Student-Facing Queries ---
export function listEnrolledCoursesForStudent(studentUserId: string) {
  const studentEnrolments = academicState.enrolments.filter(
    (e) => e.studentUserId === studentUserId && e.status === 'active'
  );
  return studentEnrolments
    .map((enrol) => {
      const course = academicState.courses[enrol.courseId];
      if (!course || course.archived) return null;
      const snap = getCourseAnalytics(course.id, true);
      const mySummary = snap?.studentSummaries[studentUserId];
      if (!mySummary) return null;

      const cloList = Object.values(mySummary.cloMap);
      const metLatest = cloList.filter((c) => c.meetsThresholdOnLatest === true).length;
      const belowLatest = cloList.filter((c) => c.meetsThresholdOnLatest === false).length;
      const improved = cloList.filter(
        (c) => c.improvementDeltaPoints !== null && c.improvementDeltaPoints >= 10
      ).length;
      const latestReleased =
        mySummary.assessmentScores.length > 0
          ? mySummary.assessmentScores[mySummary.assessmentScores.length - 1]
          : null;

      return {
        courseId: course.id,
        courseCode: course.courseCode,
        courseTitle: course.courseTitle,
        institutionName: course.institutionName,
        institutionType: course.institutionType ?? 'university',
        gradeLevel: course.gradeLevel,
        academicTerm: course.academicTerm,
        professorName: course.ownerName,
        currentWeek: course.currentWeek,
        totalWeeks: course.totalWeeks,
        isDemonstrationCourse: course.isDemonstrationCourse,
        latestReleasedAssessment: latestReleased,
        closMetLatestCount: metLatest,
        closBelowThresholdCount: belowLatest,
        closImprovedCount: improved,
        totalClosCount: course.clos.length,
      };
    })
    .filter(Boolean);
}

export function getStudentCourseWorkspace(courseId: string, studentUserId: string) {
  const enrol = academicState.enrolments.find(
    (e) => e.courseId === courseId && e.studentUserId === studentUserId && e.status === 'active'
  );
  const course = academicState.courses[courseId];
  if (!enrol || !course) return null;

  const publishedAnalytics = getCourseAnalytics(courseId, true);
  const mySummary = publishedAnalytics?.studentSummaries[studentUserId];
  if (!mySummary) return null;

  const publishedAssessments = Object.values(academicState.assessments)
    .filter((a) => a.courseId === courseId && a.releaseStatus === 'published')
    .sort((a, b) => a.academicWeek - b.academicWeek);

  const courseRubrics = Object.values(academicState.rubrics).filter(
    (r) => r.courseId === courseId && r.approvalStatus === 'approved'
  );
  const courseRubricEvals = Object.values(academicState.rubricEvaluations).filter(
    (ev) => ev.courseId === courseId
  );

  const myPublishedResults = publishedAssessments.map((a) => {
    const grade = academicState.grades[`${a.id}::${studentUserId}`];
    const score = mySummary.assessmentScores.find((s) => s.assessmentId === a.id);

    const approvedRubric = courseRubrics.find((r) => r.assessmentId === a.id);
    const matchingRubricEval = approvedRubric
      ? courseRubricEvals.find(
          (ev) =>
            ev.assessmentId === a.id &&
            ev.rubricId === approvedRubric.id &&
            ((ev.targetType === 'individual' && ev.studentUserId === studentUserId) ||
              (ev.targetType === 'group' &&
                (ev.groupMemberUserIds?.includes(studentUserId) ||
                  (Boolean(enrol.groupName) && ev.groupName === enrol.groupName))))
        )
      : undefined;

    const rubricResult =
      approvedRubric && matchingRubricEval
        ? {
            rubricId: approvedRubric.id,
            rubricName: approvedRubric.name,
            targetType: matchingRubricEval.targetType,
            groupName:
              matchingRubricEval.targetType === 'group'
                ? (matchingRubricEval.groupName ?? enrol.groupName ?? null)
                : null,
            individualContributionMark:
              matchingRubricEval.individualContributionMarks?.[studentUserId] ?? null,
            overallComment: matchingRubricEval.overallComment || null,
            criteria: approvedRubric.criteria.map((crit) => {
              const cs = matchingRubricEval.criterionScores[crit.id];
              const level = cs?.selectedLevelId
                ? crit.levels.find((l) => l.id === cs.selectedLevelId)
                : undefined;
              return {
                criterionId: crit.id,
                name: crit.name,
                maxMarks: crit.maxMarks,
                awardedMarks: cs?.awardedMarks ?? null,
                selectedLevelLabel: level?.label ?? null,
                comment: cs?.comment || null,
                cloIds: crit.cloIds,
              };
            }),
          }
        : null;

    const rubricSum = rubricResult
      ? rubricResult.criteria.reduce((s, c) => s + (c.awardedMarks ?? 0), 0) +
        (rubricResult.individualContributionMark ?? 0)
      : null;
    const rubricMax = rubricResult
      ? rubricResult.criteria.reduce((s, c) => s + c.maxMarks, 0)
      : null;

    const effectiveEarned = score?.earnedMarks ?? (rubricResult ? rubricSum : null);
    const effectiveMax =
      score && score.maxMarks > 0
        ? score.maxMarks
        : rubricMax && rubricMax > 0
          ? rubricMax
          : (a.maxMarks ?? 0);
    const effectivePercent =
      score?.percent ??
      (effectiveEarned !== null && effectiveMax > 0
        ? (effectiveEarned / effectiveMax) * 100
        : null);

    return {
      assessmentId: a.id,
      name: a.name,
      type: a.type,
      academicWeek: a.academicWeek,
      actualDate: a.actualDate,
      publishedAt: a.publishedAt,
      earnedMarks: effectiveEarned,
      maxMarks: effectiveMax,
      percent: effectivePercent,
      status: score?.status && score.status !== 'not_graded' ? score.status : rubricResult ? 'graded' : 'not_graded',
      overallComment: grade?.overallComment || matchingRubricEval?.overallComment || null,
      rubricEvaluation: rubricResult,
      items: a.items.map((it) => {
        const m = grade?.itemMarks[it.id];
        return {
          itemId: it.id,
          numberLabel: it.numberLabel,
          title: it.title,
          maxMarks: it.maxMarks,
          status: m?.status ?? 'not_graded',
          earnedMarks: m?.earnedMarks ?? null,
          comment: m?.comment || null,
          cloIds: it.outcomeMappings
            .filter((om) => om.approvalStatus === 'professor_approved')
            .map((om) => om.cloId),
        };
      }),
    };
  });

  // Never leak private status === 'draft' assessments in student schedule!
  const upcomingSchedule = Object.values(academicState.assessments)
    .filter(
      (a) =>
        a.courseId === courseId &&
        a.academicWeek >= course.currentWeek &&
        (a.releaseStatus === 'published' ||
          a.isScheduledVisibleToStudents === true ||
          a.status === 'scheduled')
    )
    .sort((a, b) => a.academicWeek - b.academicWeek)
    .map((a) => ({
      assessmentId: a.id,
      name: a.name,
      type: a.type,
      academicWeek: a.academicWeek,
      plannedDate: a.plannedDate,
    }));

  const learningGaps = Object.values(mySummary.cloMap)
    .filter((c) => c.meetsThresholdOnLatest === false || c.hasInsufficientEvidence)
    .map((c) => {
      const chapters = course.chapters
        .filter((ch) => ch.cloIds.includes(c.cloId))
        .map((ch) => ({
          id: ch.id,
          chapterNumber: ch.chapterNumber,
          title: ch.title,
          weeks: `Weeks ${ch.startWeek}–${ch.endWeek}`,
        }));
      return {
        cloId: c.cloId,
        cloCode: c.cloCode,
        shortDescription: c.shortDescription,
        officialWording: c.officialWording,
        type: c.hasInsufficientEvidence
          ? ('insufficient_evidence' as const)
          : ('below_threshold' as const),
        latestPercent: c.latestPercent,
        cumulativePercent: c.cumulativePercent,
        improvementDeltaPoints: c.improvementDeltaPoints,
        constructiveMessage: c.hasInsufficientEvidence
          ? 'No released assessment evidence has been recorded for this outcome yet. This does not indicate poor performance.'
          : `Your released results (${roundDisplay(c.latestPercent)}%) are currently below the course threshold (${course.attainmentPolicy.individualThresholdPercent}%). Revisiting the associated chapters and exercises may help strengthen this area. Note: paper examination marks indicate a performance gap, not a confirmed cognitive misconception.`,
        chapters,
        assessmentHistory: c.assessmentHistory,
      };
    });

  return {
    course: {
      id: course.id,
      courseCode: course.courseCode,
      courseTitle: course.courseTitle,
      institutionName: course.institutionName,
      institutionType: course.institutionType ?? 'university',
      gradeLevel: course.gradeLevel,
      faculty: course.faculty,
      department: course.department,
      academicTerm: course.academicTerm,
      ownerName: course.ownerName,
      currentWeek: course.currentWeek,
      totalWeeks: course.totalWeeks,
      credits: course.credits,
      textbook: course.textbook,
      isDemonstrationCourse: course.isDemonstrationCourse,
      demoDisclaimer: course.demoDisclaimer,
      individualThresholdPercent: course.attainmentPolicy.individualThresholdPercent,
      individualThresholdSource: course.attainmentPolicy.individualThresholdSource,
      aggregationMethod: course.attainmentPolicy.aggregationMethod,
      chapters: course.chapters.map((ch) => ({
        id: ch.id,
        chapterNumber: ch.chapterNumber,
        title: ch.title,
        startWeek: ch.startWeek,
        endWeek: ch.endWeek,
        cloIds: ch.cloIds,
        status: ch.status,
      })),
    },
    student: {
      studentId: enrol.studentId,
      fullName: mySummary.fullName,
      groupName: enrol.groupName ?? null,
    },
    myResults: myPublishedResults,
    myOutcomes: Object.values(mySummary.cloMap),
    learningGaps,
    upcomingSchedule,
  };
}

// =========================================================================
// Exercise Bank (Professor-Authored) & Bank-Based Test Assembly
// =========================================================================
function bankStore(): Record<string, BankExercise> {
  if (!academicState.exerciseBank) academicState.exerciseBank = {};
  return academicState.exerciseBank;
}

function importAssessmentItemsIntoBank(courseId: string): number {
  const bank = bankStore();
  const existingByRef = new Map<string, BankExercise>();
  for (const b of Object.values(bank)) {
    if (b.courseId === courseId && b.sourceRef) {
      existingByRef.set(b.sourceRef, b);
    }
  }

  let added = 0;
  const now = new Date().toISOString();
  for (const a of Object.values(academicState.assessments).filter((x) => x.courseId === courseId)) {
    for (const it of a.items) {
      const ref = `${a.id}:${it.id}`;
      if (!it.maxMarks || it.maxMarks <= 0) continue;

      // Strictly import ONLY professor_approved outcome mappings!
      const cloAllocations: Record<string, number> = {};
      for (const m of it.outcomeMappings) {
        if (m.approvalStatus === 'professor_approved' && m.allocatedMaxMarks > 0) {
          cloAllocations[m.cloId] = (cloAllocations[m.cloId] ?? 0) + m.allocatedMaxMarks;
        }
      }
      if (Object.keys(cloAllocations).length === 0) {
        continue;
      }

      const prev = existingByRef.get(ref);
      if (prev) {
        if (JSON.stringify(prev.cloAllocations) !== JSON.stringify(cloAllocations)) {
          prev.cloAllocations = cloAllocations;
          added += 1;
        }
        continue;
      }

      const id = `bank-${crypto.randomBytes(5).toString('hex')}`;
      bank[id] = {
        id,
        courseId,
        title: `${it.numberLabel} — ${it.title}`.slice(0, 200),
        text: it.description || it.title,
        maxMarks: it.maxMarks,
        estimatedMinutes: Math.max(5, Math.round(it.maxMarks * 1.5)),
        minutesAreEstimated: true,
        cloAllocations,
        chapterIds: it.chapterIds ?? [],
        source: 'imported_from_assessment',
        sourceRef: ref,
        usedInAssessmentIds: [a.id],
        createdAt: now,
      };
      added += 1;
    }
  }
  return added;
}

/**
 * Pure read-only query (NEVER mutates state on GET).
 */
export function listExerciseBank(courseId: string, professorUid: string): BankExercise[] | null {
  const course = academicState.courses[courseId];
  if (!course || !canProfessorAccessCourse(course, professorUid)) return null;
  return Object.values(bankStore())
    .filter((b) => b.courseId === courseId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.title.localeCompare(b.title));
}

export function importExerciseBankFromAssessments(
  courseId: string,
  professorUid: string
): number | null {
  const course = academicState.courses[courseId];
  if (!course || !canProfessorMutateCourse(course, professorUid)) return null;
  const added = importAssessmentItemsIntoBank(courseId);
  if (added > 0) {
    persistState();
  }
  return added;
}

export function addBankExercise(params: {
  courseId: string;
  professorUid: string;
  title: string;
  text: string;
  maxMarks: number;
  estimatedMinutes: number;
  cloAllocations: Record<string, number>;
  chapterIds?: string[];
}): { ok: true; exercise: BankExercise } | { ok: false; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) {
    return {
      ok: false,
      error: 'Course not found or access denied (sign in as the course professor).',
    };
  }
  const title = String(params.title || '').trim();
  if (!title) return { ok: false, error: 'Exercise title is required.' };
  if (!(params.maxMarks > 0) || !Number.isFinite(params.maxMarks)) {
    return { ok: false, error: 'Max marks must be a positive number.' };
  }
  if (!(params.estimatedMinutes > 0) || !Number.isFinite(params.estimatedMinutes)) {
    return { ok: false, error: 'Time must be a positive number of minutes.' };
  }
  const validClo = new Set(course.clos.map((c) => c.id));
  const alloc: Record<string, number> = {};
  let sum = 0;
  for (const [clo, marks] of Object.entries(params.cloAllocations || {})) {
    if (!validClo.has(clo)) return { ok: false, error: `Unknown CLO ${clo}.` };
    const n = Number(marks);
    if (!(n > 0) || !Number.isFinite(n)) {
      return { ok: false, error: `Marks for ${clo} must be positive.` };
    }
    alloc[clo] = n;
    sum += n;
  }
  if (Object.keys(alloc).length === 0) {
    return { ok: false, error: 'Map the exercise to at least one CLO.' };
  }
  if (sum > params.maxMarks + 1e-9) {
    return { ok: false, error: 'CLO marks cannot exceed the exercise maximum.' };
  }
  const validChapterIds = new Set(course.chapters.map((c) => c.id));
  const id = `bank-${crypto.randomBytes(5).toString('hex')}`;
  const ex: BankExercise = {
    id,
    courseId: course.id,
    title: title.slice(0, 200),
    text: String(params.text || '').trim().slice(0, 4000),
    maxMarks: params.maxMarks,
    estimatedMinutes: Math.round(params.estimatedMinutes),
    minutesAreEstimated: false,
    cloAllocations: alloc,
    chapterIds: (params.chapterIds || []).filter((cid) => validChapterIds.has(cid)),
    source: 'manual',
    usedInAssessmentIds: [],
    createdAt: new Date().toISOString(),
  };
  bankStore()[id] = ex;
  persistState();
  return { ok: true, exercise: ex };
}

export function updateBankExercise(params: {
  courseId: string;
  professorUid: string;
  exerciseId: string;
  patch: {
    title?: string;
    text?: string;
    maxMarks?: number;
    estimatedMinutes?: number;
    cloAllocations?: Record<string, number>;
    chapterIds?: string[];
  };
}): { ok: true; exercise: BankExercise } | { ok: false; status: number; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) {
    return { ok: false, status: 403, error: 'Course not found or write access denied.' };
  }
  const ex = bankStore()[params.exerciseId];
  if (!ex || ex.courseId !== course.id) {
    return { ok: false, status: 404, error: 'Exercise not found in this course bank.' };
  }

  const nextTitle =
    params.patch.title !== undefined ? params.patch.title.trim() : ex.title;
  if (!nextTitle) {
    return { ok: false, status: 400, error: 'Exercise title cannot be empty.' };
  }

  const nextMaxMarks =
    params.patch.maxMarks !== undefined ? Number(params.patch.maxMarks) : ex.maxMarks;
  if (!(nextMaxMarks > 0) || !Number.isFinite(nextMaxMarks)) {
    return { ok: false, status: 400, error: 'Max marks must be a positive number.' };
  }

  const nextMinutes =
    params.patch.estimatedMinutes !== undefined
      ? Math.round(Number(params.patch.estimatedMinutes))
      : ex.estimatedMinutes;
  if (!(nextMinutes > 0) || !Number.isFinite(nextMinutes)) {
    return { ok: false, status: 400, error: 'Estimated minutes must be positive.' };
  }

  const rawAlloc = params.patch.cloAllocations ?? ex.cloAllocations;
  const validClo = new Set(course.clos.map((c) => c.id));
  const nextAlloc: Record<string, number> = {};
  let sum = 0;
  for (const [clo, marks] of Object.entries(rawAlloc)) {
    if (!validClo.has(clo)) {
      return { ok: false, status: 400, error: `Unknown CLO ${clo}.` };
    }
    const n = Number(marks);
    if (!(n > 0) || !Number.isFinite(n)) {
      return { ok: false, status: 400, error: `Marks for ${clo} must be positive.` };
    }
    nextAlloc[clo] = n;
    sum += n;
  }
  if (Object.keys(nextAlloc).length === 0) {
    return { ok: false, status: 400, error: 'Map the exercise to at least one CLO.' };
  }
  if (sum > nextMaxMarks + 1e-9) {
    return { ok: false, status: 400, error: 'CLO marks cannot exceed the exercise maximum.' };
  }

  const validChapterIds = new Set(course.chapters.map((c) => c.id));
  ex.title = nextTitle.slice(0, 200);
  if (params.patch.text !== undefined) {
    ex.text = String(params.patch.text).trim().slice(0, 4000);
  }
  ex.maxMarks = nextMaxMarks;
  if (params.patch.estimatedMinutes !== undefined) {
    ex.minutesAreEstimated = false;
  }
  ex.estimatedMinutes = nextMinutes;
  ex.cloAllocations = nextAlloc;
  if (params.patch.chapterIds !== undefined) {
    ex.chapterIds = params.patch.chapterIds.filter((cid) => validChapterIds.has(cid));
  }

  persistState();
  return { ok: true, exercise: ex };
}

export function deleteBankExercise(
  courseId: string,
  professorUid: string,
  exerciseId: string
): boolean {
  const course = academicState.courses[courseId];
  const ex = bankStore()[exerciseId];
  if (!course || !ex || ex.courseId !== courseId || !canProfessorMutateCourse(course, professorUid)) {
    return false;
  }
  delete bankStore()[exerciseId];
  persistState();
  return true;
}

export interface BankSelectionCheck {
  exerciseIds: string[];
  totalMarks: number;
  totalMinutes: number;
  coveredCloIds: string[];
  missingCloIds: string[];
  withinTimeLimit: boolean;
  previouslyUsedCount: number;
  valid: boolean;
}

export function checkBankSelection(
  courseId: string,
  exerciseIds: string[],
  intendedCloIds: string[],
  timeLimitMinutes: number
): BankSelectionCheck {
  const bank = bankStore();
  const picked = [...new Set(exerciseIds)]
    .map((id) => bank[id])
    .filter((b): b is BankExercise => Boolean(b && b.courseId === courseId));
  const covered = new Set<string>();
  for (const b of picked) for (const c of Object.keys(b.cloAllocations)) covered.add(c);
  const totalMarks = picked.reduce((s, b) => s + b.maxMarks, 0);
  const totalMinutes = picked.reduce((s, b) => s + b.estimatedMinutes, 0);
  const missing = intendedCloIds.filter((c) => !covered.has(c));
  const withinTimeLimit = totalMinutes <= timeLimitMinutes;
  return {
    exerciseIds: picked.map((b) => b.id),
    totalMarks,
    totalMinutes,
    coveredCloIds: intendedCloIds.filter((c) => covered.has(c)),
    missingCloIds: missing,
    withinTimeLimit,
    previouslyUsedCount: picked.filter((b) => b.usedInAssessmentIds.length > 0).length,
    valid: picked.length > 0 && missing.length === 0 && withinTimeLimit,
  };
}

export function getBankForAi(courseId: string): Array<{
  id: string;
  title: string;
  maxMarks: number;
  minutes: number;
  cloIds: string[];
  previouslyUsed: boolean;
}> {
  return Object.values(bankStore())
    .filter((b) => b.courseId === courseId)
    .map((b) => ({
      id: b.id,
      title: b.title,
      maxMarks: b.maxMarks,
      minutes: b.estimatedMinutes,
      cloIds: Object.keys(b.cloAllocations),
      previouslyUsed: b.usedInAssessmentIds.length > 0,
    }));
}

/**
 * Deterministic selector: per-CLO stratified candidate selection (never drops the only exercise
 * for a rare CLO past index 20!) + pruned branch-and-bound search covering all intended CLOs
 * within timeLimitMinutes while optimizing targetMarks and preferring unused exercises.
 */
export function suggestBankSelectionDeterministic(
  courseId: string,
  intendedCloIds: string[],
  timeLimitMinutes: number,
  targetMarks?: number | null
): BankSelectionCheck {
  const uniqueClos = [...new Set(intendedCloIds)];
  const pool = Object.values(bankStore()).filter(
    (b) => b.courseId === courseId && b.estimatedMinutes <= timeLimitMinutes
  );

  // Stratified candidate pool: guarantee top exercises for EVERY intended CLO enter the search pool
  const compareCandidate = (x: BankExercise, y: BankExercise) => {
    const xUsed = x.usedInAssessmentIds.length > 0 ? 1 : 0;
    const yUsed = y.usedInAssessmentIds.length > 0 ? 1 : 0;
    if (xUsed !== yUsed) return xUsed - yUsed;
    const xCloCount = uniqueClos.filter((c) => c in x.cloAllocations).length;
    const yCloCount = uniqueClos.filter((c) => c in y.cloAllocations).length;
    if (xCloCount !== yCloCount) return yCloCount - xCloCount;
    return x.estimatedMinutes - y.estimatedMinutes;
  };

  const selectedPoolMap = new Map<string, BankExercise>();
  const perCloQuota = Math.max(3, Math.floor(22 / Math.max(1, uniqueClos.length)));

  for (const cloId of uniqueClos) {
    const forClo = pool.filter((b) => cloId in b.cloAllocations).sort(compareCandidate);
    for (const b of forClo.slice(0, perCloQuota)) {
      if (selectedPoolMap.size < 24) {
        selectedPoolMap.set(b.id, b);
      }
    }
  }

  const remainingRelevant = pool
    .filter(
      (b) =>
        !selectedPoolMap.has(b.id) &&
        Object.keys(b.cloAllocations).some((c) => uniqueClos.includes(c))
    )
    .sort(compareCandidate);
  for (const b of remainingRelevant) {
    if (selectedPoolMap.size >= 22) break;
    selectedPoolMap.set(b.id, b);
  }

  const relevant = Array.from(selectedPoolMap.values());
  const n = relevant.length;
  const hasTargetMarks = typeof targetMarks === 'number' && Number.isFinite(targetMarks) && targetMarks > 0;

  // Map up to 30 intended CLOs to bitmask (or fallback Set for >30 CLOs)
  const cloBitByIndex = new Map<string, number>();
  uniqueClos.slice(0, 30).forEach((c, idx) => cloBitByIndex.set(c, 1 << idx));
  const fullMask = uniqueClos.length <= 30 ? (1 << uniqueClos.length) - 1 : 0;

  const exMasks = relevant.map((b) => {
    let m = 0;
    for (const c of Object.keys(b.cloAllocations)) {
      const bit = cloBitByIndex.get(c);
      if (bit) m |= bit;
    }
    return m;
  });

  const suffixMasks = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    suffixMasks[i] = suffixMasks[i + 1] | exMasks[i];
  }

  interface CandidateSolution {
    indices: number[];
    used: number;
    minutes: number;
    marks: number;
    overTarget: number;
    targetDiff: number;
  }

  let best: CandidateSolution | null = null;

  function isBetter(cand: CandidateSolution, cur: CandidateSolution): boolean {
    if (hasTargetMarks) {
      // Strongly prefer not exceeding targetMarks, then prefer unused, then closest to targetMarks, then shorter time
      if ((cand.overTarget === 0) !== (cur.overTarget === 0)) {
        return cand.overTarget === 0;
      }
      if (cand.overTarget !== cur.overTarget) return cand.overTarget < cur.overTarget;
      if (cand.used !== cur.used) return cand.used < cur.used;
      if (cand.targetDiff !== cur.targetDiff) return cand.targetDiff < cur.targetDiff;
      return cand.minutes < cur.minutes;
    }
    if (cand.used !== cur.used) return cand.used < cur.used;
    if (cand.indices.length !== cur.indices.length) {
      return cand.indices.length < cur.indices.length;
    }
    return cand.minutes < cur.minutes;
  }

  const currentIndices: number[] = [];

  function dfs(idx: number, covMask: number, minutes: number, marks: number, used: number): void {
    if (minutes > timeLimitMinutes) return;
    if (uniqueClos.length <= 30 && (covMask | suffixMasks[idx]) !== fullMask) return;

    const allCovered =
      uniqueClos.length <= 30
        ? covMask === fullMask
        : uniqueClos.every((c) => currentIndices.some((i) => c in relevant[i].cloAllocations));

    if (allCovered && currentIndices.length > 0) {
      const overTarget = hasTargetMarks ? Math.max(0, marks - targetMarks!) : 0;
      const targetDiff = hasTargetMarks ? Math.abs(targetMarks! - marks) : 0;
      const cand: CandidateSolution = {
        indices: [...currentIndices],
        used,
        minutes,
        marks,
        overTarget,
        targetDiff,
      };
      if (!best || isBetter(cand, best)) {
        best = cand;
      }
      if (!hasTargetMarks || marks >= targetMarks!) {
        // Adding more exercises would only increase used/count/minutes/overTarget
        return;
      }
    }

    if (idx >= n) return;

    // Branch 1: include relevant[idx]
    const b = relevant[idx];
    currentIndices.push(idx);
    dfs(
      idx + 1,
      covMask | exMasks[idx],
      minutes + b.estimatedMinutes,
      marks + b.maxMarks,
      used + (b.usedInAssessmentIds.length > 0 ? 1 : 0)
    );
    currentIndices.pop();

    // Branch 2: exclude relevant[idx]
    dfs(idx + 1, covMask, minutes, marks, used);
  }

  if (n > 0 && uniqueClos.length > 0) {
    dfs(0, 0, 0, 0, 0);
  }

  let chosen: BankExercise[] = best
    ? (best as CandidateSolution).indices.map((i) => relevant[i])
    : [];

  // If no single subset covered ALL intended CLOs within timeLimitMinutes, greedily cover as many missing CLOs as fit
  if (!best && pool.length > 0) {
    const greedy: BankExercise[] = [];
    const covered = new Set<string>();
    let remMinutes = timeLimitMinutes;
    while (true) {
      const missingNow = uniqueClos.filter((c) => !covered.has(c));
      if (missingNow.length === 0) break;
      const candidates = pool
        .filter((b) => !greedy.includes(b) && b.estimatedMinutes <= remMinutes)
        .map((b) => ({
          ex: b,
          newClos: missingNow.filter((c) => c in b.cloAllocations).length,
        }))
        .filter((x) => x.newClos > 0)
        .sort(
          (a, b) =>
            b.newClos - a.newClos ||
            a.ex.usedInAssessmentIds.length - b.ex.usedInAssessmentIds.length ||
            a.ex.estimatedMinutes - b.ex.estimatedMinutes
        );
      if (candidates.length === 0) break;
      const pick = candidates[0].ex;
      greedy.push(pick);
      remMinutes -= pick.estimatedMinutes;
      for (const c of Object.keys(pick.cloAllocations)) covered.add(c);
    }
    chosen = greedy;
  }

  // Fill towards targetMarks if space & marks remain
  if (chosen.length > 0 && hasTargetMarks) {
    let marks = chosen.reduce((s, b) => s + b.maxMarks, 0);
    let minutes = chosen.reduce((s, b) => s + b.estimatedMinutes, 0);
    const chosenIds = new Set(chosen.map((b) => b.id));
    const extras = pool
      .filter((x) => !chosenIds.has(x.id) && Object.keys(x.cloAllocations).length > 0)
      .sort(
        (x, y) =>
          (x.usedInAssessmentIds.length > 0 ? 1 : 0) - (y.usedInAssessmentIds.length > 0 ? 1 : 0) ||
          Math.abs(targetMarks! - (marks + x.maxMarks)) - Math.abs(targetMarks! - (marks + y.maxMarks)) ||
          x.estimatedMinutes - y.estimatedMinutes
      );
    for (const b of extras) {
      if (marks >= targetMarks!) break;
      if (minutes + b.estimatedMinutes <= timeLimitMinutes && marks + b.maxMarks <= targetMarks!) {
        chosen.push(b);
        chosenIds.add(b.id);
        minutes += b.estimatedMinutes;
        marks += b.maxMarks;
      }
    }
  }

  return checkBankSelection(
    courseId,
    chosen.map((b) => b.id),
    uniqueClos,
    timeLimitMinutes
  );
}

export function createTestFromBank(params: {
  courseId: string;
  professorUid: string;
  professorName: string;
  name: string;
  academicWeek: number;
  exerciseIds: string[];
  intendedCloIds: string[];
}): { ok: true; assessment: CourseAssessment } | { ok: false; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) {
    return {
      ok: false,
      error: 'Course not found or access denied (sign in as the course professor).',
    };
  }
  const bank = bankStore();
  const picked = [...new Set(params.exerciseIds)]
    .map((id) => bank[id])
    .filter((b): b is BankExercise => Boolean(b && b.courseId === course.id));
  if (!picked.length) return { ok: false, error: 'Select at least one exercise from the bank.' };

  const now = new Date().toISOString();
  const items = picked.map((b, idx) => {
    const cloEntries = Object.entries(b.cloAllocations);
    const measurementType =
      cloEntries.length > 1 ? ('allocated_estimate' as const) : ('direct' as const);
    return {
      id: `item-${crypto.randomBytes(4).toString('hex')}`,
      numberLabel: `Exercise ${idx + 1}`,
      title: b.title.replace(/^Exercise\s+\S+\s+—\s+/i, ''),
      description: b.text,
      maxMarks: b.maxMarks,
      chapterIds: b.chapterIds,
      outcomeMappings: cloEntries.map(([cloId, marks]) => ({
        id: `map-${crypto.randomBytes(4).toString('hex')}`,
        cloId,
        allocatedMaxMarks: marks,
        measurementType,
        approvalStatus: 'professor_approved' as const,
        rationale: 'Professor-authored exercise bank mapping.',
        approvedAt: now,
      })),
    };
  });

  return withTransaction(() => {
    const result = createOrUpdateAssessment({
      courseId: course.id,
      professorUid: params.professorUid,
      professorName: params.professorName,
      assessment: {
        name: String(params.name || 'New test from exercise bank').trim().slice(0, 160),
        type: 'test',
        academicWeek: Number(params.academicWeek) || course.currentWeek,
        intendedCloIds: params.intendedCloIds,
        chapterIds: [...new Set(picked.flatMap((b) => b.chapterIds))],
        items,
      },
    });
    if (!result.ok) return result;
    for (const b of picked) {
      if (!b.usedInAssessmentIds.includes(result.assessment.id)) {
        b.usedInAssessmentIds.push(result.assessment.id);
      }
    }
    persistState();
    return result;
  });
}
