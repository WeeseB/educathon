import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
export const DEFAULT_INSTITUTION_ID = 'inst-default';
import { computeCourseAnalytics, roundDisplay, validateItemMappingAllocation } from '../src/lib/outcomeEngine.ts';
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
  InstitutionRecord,
  StaffAccountPublic,
} from '../src/types/rbac.ts';
import { signAppToken, verifyAppToken } from './classroomStore.ts';

/**
 * IdentityProvider abstraction ready for future institutional OIDC/SAML/Moodle OAuth
 * without storing, forwarding, or faking real Moodle credentials.
 */
export interface AuthenticatedStudentIdentity {
  userId: string;
  studentId: string;
  institutionId: string;
  firstName: string;
  lastName: string;
  email?: string;
  mustChangePassword?: boolean;
  isSyntheticDemo: boolean;
  provider: 'university_identity';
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

export interface AcademicStateFile {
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
  /** Professor-authored exercise bank, per course. */
  exerciseBank?: Record<string, BankExercise>;
  exerciseBankSeededCourseIds?: string[];
  /** Multi-tenant institutional RBAC state & salted scrypt password hashes */
  institutions?: Record<string, InstitutionRecord>;
  staffAccounts?: Record<string, StaffAccountInternal>;
  staffCredentials?: Record<string, StoredCredential>;
  studentCredentials?: Record<string, StoredCredential>;
  adminAuditLogs?: AdminAuditEntry[];
}

export interface BankExercise {
  id: string;
  courseId: string;
  title: string;
  text: string;
  maxMarks: number;
  estimatedMinutes: number;
  minutesAreEstimated: boolean;
  /** CLO → marks attributable to that CLO (sums to ≤ maxMarks). */
  cloAllocations: Record<string, number>;
  chapterIds: string[];
  source: 'manual' | 'imported_from_assessment';
  sourceRef?: string; // `${assessmentId}:${itemId}` for imported exercises
  usedInAssessmentIds: string[];
  createdAt: string;
}

// Stored under ./data (denied by the dev server) or ACADEMIC_STATE_PATH (e.g. a mounted volume).
const STATE_FILE_PATH = process.env.ACADEMIC_STATE_PATH
  ? path.resolve(process.env.ACADEMIC_STATE_PATH)
  : path.resolve(process.cwd(), 'data', 'academic-state.json');
fs.mkdirSync(path.dirname(STATE_FILE_PATH), { recursive: true });
const LEGACY_STATE_FILE_PATH = path.resolve(process.cwd(), '.conceptlens_academic_state.json');
if (!fs.existsSync(STATE_FILE_PATH) && fs.existsSync(LEGACY_STATE_FILE_PATH)) {
  fs.renameSync(LEGACY_STATE_FILE_PATH, STATE_FILE_PATH);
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

function getStudentCredentialStore(state: AcademicStateFile = academicState): Record<string, StoredCredential> {
  if (!state.studentCredentials) {
    state.studentCredentials = {};
  }
  return state.studentCredentials;
}

function setStudentCredentialHash(state: AcademicStateFile, userId: string, password: string): void {
  const creds = getStudentCredentialStore(state);
  creds[userId] = hashPassword(password);
}

function createInitialState(): AcademicStateFile {
  return {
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
    institutions: {},
    staffAccounts: {},
    staffCredentials: {},
    studentCredentials: {},
    adminAuditLogs: [],
  };
}

function stripLegacyDemoData(state: AcademicStateFile): boolean {
  let mutated = false;
  const demoCourseIds = new Set<string>();
  for (const [id, course] of Object.entries(state.courses || {})) {
    if (course.isDemonstrationCourse) {
      demoCourseIds.add(id);
      delete state.courses[id];
      mutated = true;
    }
  }
  const demoStudentUids = new Set<string>();
  for (const [uid, stu] of Object.entries(state.studentsByUserId || {})) {
    if (stu.isSyntheticDemo) {
      demoStudentUids.add(uid);
      delete state.studentsByUserId[uid];
      mutated = true;
    }
  }
  if (demoCourseIds.size > 0 || demoStudentUids.size > 0) {
    state.enrolments = (state.enrolments || []).filter(
      (e) => !demoCourseIds.has(e.courseId) && !demoStudentUids.has(e.studentUserId)
    );
    for (const [id, a] of Object.entries(state.assessments || {})) {
      if (demoCourseIds.has(a.courseId)) delete state.assessments[id];
    }
    for (const [key, g] of Object.entries(state.grades || {})) {
      if (demoCourseIds.has(g.courseId) || demoStudentUids.has(g.studentUserId)) {
        delete state.grades[key];
      }
    }
    for (const [id, r] of Object.entries(state.rubrics || {})) {
      if (demoCourseIds.has(r.courseId)) delete state.rubrics[id];
    }
    for (const [id, ev] of Object.entries(state.rubricEvaluations || {})) {
      if (demoCourseIds.has(ev.courseId)) delete state.rubricEvaluations[id];
    }
    state.gradeRevisions = (state.gradeRevisions || []).filter(
      (r) => !demoCourseIds.has(r.courseId)
    );
    state.gradeImports = (state.gradeImports || []).filter(
      (imp) => !demoCourseIds.has(imp.courseId)
    );
    state.auditLogs = (state.auditLogs || []).filter((l) => !demoCourseIds.has(l.courseId));
  }
  return mutated;
}

function loadOrInitializeState(): AcademicStateFile {
  try {
    if (fs.existsSync(STATE_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE_PATH, 'utf8')) as AcademicStateFile;
      if (parsed && parsed.courses && typeof parsed.courses === 'object') {
        const cleaned = stripLegacyDemoData(parsed);
        if (!parsed.institutions) parsed.institutions = {};
        if (!parsed.staffAccounts) parsed.staffAccounts = {};
        if (!parsed.staffCredentials) parsed.staffCredentials = {};
        if (!parsed.studentCredentials) parsed.studentCredentials = {};
        if (!parsed.adminAuditLogs) parsed.adminAuditLogs = [];
        for (const [uid, stu] of Object.entries(parsed.studentsByUserId || {})) {
          stu.hasConfiguredPassword = Boolean(parsed.studentCredentials[uid]);
          if (!stu.accountStatus) stu.accountStatus = 'active';
          if (typeof stu.tokenVersion !== 'number') stu.tokenVersion = 1;
        }
        if (cleaned) {
          persistState(parsed);
        }
        return parsed;
      }
    }
  } catch (err) {
    // Never silently discard real data: keep the unreadable file for recovery.
    const backup = `${STATE_FILE_PATH}.corrupt-${Date.now()}`;
    try {
      fs.renameSync(STATE_FILE_PATH, backup);
    } catch {
      /* ignore */
    }
    console.error(`Academic state file unreadable; preserved as ${backup}.`, err);
  }
  const fresh = createInitialState();
  persistState(fresh);
  return fresh;
}

const academicState: AcademicStateFile = loadOrInitializeState();

export function getAcademicStateInternal(): AcademicStateFile {
  return academicState;
}

export function persistAcademicState(): void {
  persistState(academicState);
}

function persistState(state: AcademicStateFile = academicState): void {
  // Atomic write (temp file + rename). Errors propagate so callers never report a false success.
  const tmp = `${STATE_FILE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
  fs.renameSync(tmp, STATE_FILE_PATH);
}

export function appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
  const rec: AuditLogEntry = {
    ...entry,
    id: `audit-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
  };
  academicState.auditLogs.unshift(rec);
  if (academicState.auditLogs.length > 500) {
    academicState.auditLogs.length = 500;
  }
  persistState();
  return rec;
}

// --- Identity Provider (University Student Identity — Abstracted for Institutional SSO/OIDC/SAML) ---
export const universityIdentityProvider: IdentityProvider = {
  providerId: 'university_identity',
  label: 'Institutional Student Identity Provider',
  isInstitutionalSsoActive: false,
  authenticateStudent({ institutionId, studentId, password }) {
    const cleanSid = studentId.trim();
    const cleanInst = (institutionId || '').trim();
    const student = Object.values(academicState.studentsByUserId).find(
      (s) => s.studentId === cleanSid && (!cleanInst || s.institutionId === cleanInst)
    );
    if (!student) return null;
    if (student.accountStatus === 'suspended') return null;
    const cred = getStudentCredentialStore()[student.userId];
    if (!cred || !verifyPassword(password, cred)) return null;
    return {
      userId: student.userId,
      studentId: student.studentId,
      institutionId: student.institutionId,
      firstName: student.firstName,
      lastName: student.lastName,
      email: student.email,
      mustChangePassword: Boolean(student.mustChangePassword),
      isSyntheticDemo: false,
      provider: 'university_identity',
    };
  },
};

export function authenticateStudentAccount(params: {
  institutionId?: string;
  studentId: string;
  password: string;
}): { token: string; identity: AuthenticatedStudentIdentity } | null {
  const identity = universityIdentityProvider.authenticateStudent({
    institutionId: params.institutionId || '',
    studentId: params.studentId,
    password: params.password,
  });
  if (!identity) return null;
  const student = academicState.studentsByUserId[identity.userId];
  const tokenVersion = student?.tokenVersion ?? 1;
  // Sign HMAC Bearer token scoped strictly to this student's internal userId and live tokenVersion
  const token = signAppToken(
    {
      role: 'student',
      sub: identity.userId,
      institutionId: identity.institutionId,
      tokenVersion,
      sessionId: `account:${identity.institutionId}:${identity.studentId}`,
    },
    43200
  );
  return { token, identity };
}

export function verifyStudentAccountToken(token: string | null | undefined): AuthenticatedStudentIdentity | null {
  const payload = verifyAppToken(token);
  if (!payload || payload.role !== 'student' || !payload.sessionId?.startsWith('account:')) {
    return null;
  }
  const student = academicState.studentsByUserId[payload.sub];
  if (!student || student.accountStatus === 'suspended') return null;
  const expectedVer = student.tokenVersion ?? 1;
  if ((payload.tokenVersion ?? 1) !== expectedVer) return null;
  return {
    userId: student.userId,
    studentId: student.studentId,
    institutionId: student.institutionId,
    firstName: student.firstName,
    lastName: student.lastName,
    email: student.email,
    mustChangePassword: Boolean(student.mustChangePassword),
    isSyntheticDemo: false,
    provider: 'university_identity',
  };
}

export function changeStudentOwnPassword(params: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}): { ok: true; token: string; identity: AuthenticatedStudentIdentity } | { ok: false; error: string } {
  const student = academicState.studentsByUserId[params.userId];
  if (!student || student.accountStatus === 'suspended') {
    return { ok: false, error: 'Student account not found or suspended.' };
  }
  const creds = getStudentCredentialStore();
  const existingCred = creds[student.userId];
  if (!existingCred || !verifyPassword(params.currentPassword, existingCred)) {
    return { ok: false, error: 'Current password is incorrect.' };
  }
  if (params.newPassword.length < 8 || !/[A-Za-z]/.test(params.newPassword) || !/\d/.test(params.newPassword)) {
    return { ok: false, error: 'New password must be at least 8 characters and include letters and numbers.' };
  }
  if (params.currentPassword === params.newPassword) {
    return { ok: false, error: 'Choose a new password different from your temporary password.' };
  }
  creds[student.userId] = hashPassword(params.newPassword);
  student.mustChangePassword = false;
  student.hasConfiguredPassword = true;
  student.tokenVersion = (student.tokenVersion ?? 1) + 1;
  persistState();

  const identity: AuthenticatedStudentIdentity = {
    userId: student.userId,
    studentId: student.studentId,
    institutionId: student.institutionId,
    firstName: student.firstName,
    lastName: student.lastName,
    email: student.email,
    mustChangePassword: false,
    isSyntheticDemo: false,
    provider: 'university_identity',
  };
  const token = signAppToken(
    {
      role: 'student',
      sub: student.userId,
      institutionId: student.institutionId,
      tokenVersion: student.tokenVersion,
      sessionId: `account:${student.institutionId}:${student.studentId}`,
    },
    43200
  );
  return { ok: true, token, identity };
}

// --- RBAC Helper ---
export function canProfessorAccessCourse(course: CourseRecord, professorUid: string): boolean {
  return course.ownerId === professorUid;
}

export function canProfessorMutateCourse(course: CourseRecord, professorUid: string): boolean {
  return course.ownerId === professorUid;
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
  const courses = Object.values(academicState.courses).filter((c) =>
    canProfessorAccessCourse(c, professorUid)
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
      assessmentsCount: Object.values(academicState.assessments).filter((a) => a.courseId === course.id).length,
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
): CourseAnalyticsSnapshot | null {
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

  // Professor view: draft assessments keep their own gradebook statistics, but official
  // CLO / PLO attainment is computed from PUBLISHED evidence only (drafts must not show "target met").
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
    .slice(0, 60);
  const auditLogs = academicState.auditLogs
    .filter((l) => l.courseId === courseId)
    .slice(0, 60);
  const analytics = getCourseAnalytics(courseId, false)!;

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
  const course: CourseRecord = {
    ...params.courseInput,
    id: courseId,
    ownerId: params.ownerId,
    ownerName: params.ownerName,
    linkedLiveSessionIds: [],
    interventions: [],
    createdAt: now,
    updatedAt: now,
  };

  academicState.courses[courseId] = course;

  if (params.initialAssessments && params.initialAssessments.length > 0) {
    params.initialAssessments.forEach((a, idx) => {
      const aid = `ass-${Date.now()}-${idx + 1}`;
      academicState.assessments[aid] = {
        id: aid,
        courseId,
        version: 1,
        name: a.name,
        type: a.type,
        academicWeek: a.academicWeek,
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
  persistState();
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

  const updated: CourseRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    ownerId: existing.ownerId,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  };
  academicState.courses[courseId] = updated;
  appendAuditLog({
    courseId,
    category: auditCategory,
    actorUid: professorUid,
    actorName: professorName,
    summary: auditSummary,
  });
  persistState();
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

  if (params.initialPassword && params.initialPassword.trim().length > 0) {
    const pw = params.initialPassword.trim();
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
      return {
        ok: false,
        error: 'Initial student password must be at least 8 characters with letters and numbers.',
      };
    }
  }

  // Reuse consistent student identity across courses in the same institution
  let student = Object.values(academicState.studentsByUserId).find(
    (s) => s.institutionId === course.institutionId && s.studentId === cleanSid
  );
  if (!student) {
    const userId = `stu-${course.institutionId.replace(/[^a-zA-Z0-9]/g, '')}-${cleanSid.replace(/[^a-zA-Z0-9]/g, '')}-${crypto.randomBytes(2).toString('hex')}`;
    student = {
      userId,
      institutionId: course.institutionId,
      studentId: cleanSid, // Preserved as string (including leading zeros)
      firstName: params.firstName.trim(),
      lastName: params.lastName.trim(),
      email: params.email?.trim() || undefined,
      accountStatus: 'active',
      mustChangePassword: Boolean(params.initialPassword ? (params.mustChangePassword ?? true) : false),
      tokenVersion: 1,
      hasConfiguredPassword: Boolean(params.initialPassword && params.initialPassword.trim()),
      isSyntheticDemo: false,
    };
    academicState.studentsByUserId[userId] = student;
    if (params.initialPassword && params.initialPassword.trim()) {
      setStudentCredentialHash(academicState, userId, params.initialPassword.trim());
    }
  } else if (params.initialPassword && params.initialPassword.trim()) {
    setStudentCredentialHash(academicState, student.userId, params.initialPassword.trim());
    student.hasConfiguredPassword = true;
    student.mustChangePassword = params.mustChangePassword ?? true;
    student.tokenVersion = (student.tokenVersion ?? 1) + 1;
  }

  const dup = academicState.enrolments.find(
    (e) => e.courseId === course.id && e.studentUserId === student!.userId
  );
  if (dup) {
    return { ok: false, error: `Student ID ${cleanSid} is already enrolled in ${course.courseCode}.` };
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
  return { ok: true, student, enrolment };
}

export function setCourseStudentPassword(params: {
  courseId: string;
  professorUid: string;
  professorName: string;
  studentUserId: string;
  temporaryPassword: string;
  mustChangePassword?: boolean;
}): { ok: true; student: StudentProfile } | { ok: false; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) {
    return { ok: false, error: 'Course not found or access denied.' };
  }
  const enrolled = academicState.enrolments.some(
    (e) => e.courseId === course.id && e.studentUserId === params.studentUserId
  );
  if (!enrolled) {
    return { ok: false, error: 'Student is not enrolled in this course.' };
  }
  const student = academicState.studentsByUserId[params.studentUserId];
  if (!student) {
    return { ok: false, error: 'Student record not found.' };
  }
  const pw = params.temporaryPassword.trim();
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    return {
      ok: false,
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
  const ws = XLSX.utils.aoa_to_sheet([
    ['Student_ID', 'First_Name', 'Last_Name', 'Institutional_Email', 'Project_Group'],
    ['002026101', 'Maya', 'Haddad', 'maya.haddad@university.edu', 'Team Alpha'],
    ['002026102', 'Rami', 'Mansour', 'rami.mansour@university.edu', 'Team Alpha'],
  ]);
  // Force text format on Student_ID column to preserve leading zeros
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

export function previewRosterImport(courseId: string, fileBuffer: Buffer): {
  rows: RosterImportPreviewRow[];
  validCount: number;
  errorCount: number;
  duplicateCount: number;
} {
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

    const studentId = getField(['studentid', 'id', 'universityid', 'matricule']);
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

  // Validate item outcome allocations to prevent double counting
  for (const item of params.assessment.items ?? []) {
    const check = validateItemMappingAllocation(item);
    if (!check.valid) {
      return { ok: false, error: check.error || 'Invalid outcome mark allocation.' };
    }
  }

  const now = new Date().toISOString();
  const existing = params.assessment.id ? academicState.assessments[params.assessment.id] : undefined;
  if (params.assessment.id && (!existing || existing.courseId !== course.id)) {
    return { ok: false, error: 'Assessment not found in this course.' };
  }
  // Publication state may only change through the audited release endpoint.
  delete (params.assessment as Partial<CourseAssessment>).releaseStatus;
  delete (params.assessment as Partial<CourseAssessment>).publishedAt;

  const items = params.assessment.items ?? existing?.items ?? [];
  const computedMax = items.reduce((s, i) => s + (i.maxMarks ?? 0), 0);

  const saved: CourseAssessment = existing
    ? {
        ...existing,
        ...params.assessment,
        id: existing.id,
        courseId: existing.courseId,
        version: existing.version + (params.assessment.items ? 1 : 0),
        maxMarks: computedMax > 0 ? computedMax : (params.assessment.maxMarks ?? existing.maxMarks),
        updatedAt: now,
      }
    : {
        id: `ass-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        courseId: course.id,
        version: 1,
        name: params.assessment.name.trim(),
        type: params.assessment.type ?? 'test',
        academicWeek: params.assessment.academicWeek ?? course.currentWeek,
        plannedDate: params.assessment.plannedDate ?? null,
        actualDate: params.assessment.actualDate ?? null,
        chapterIds: params.assessment.chapterIds ?? [],
        intendedCloIds: params.assessment.intendedCloIds ?? [],
        maxMarks: computedMax > 0 ? computedMax : (params.assessment.maxMarks ?? null),
        courseWeightPercent: params.assessment.courseWeightPercent ?? null,
        status: params.assessment.status ?? 'draft',
        releaseStatus: 'draft',
        isDemonstrationData: Boolean(params.assessment.isDemonstrationData),
        sourceDocument: params.assessment.sourceDocument ?? null,
        items,
        alignmentAlerts: params.assessment.alignmentAlerts ?? [],
        rubricId: params.assessment.rubricId ?? null,
        notes: params.assessment.notes,
        createdAt: now,
        updatedAt: now,
      };

  academicState.assessments[saved.id] = saved;
  appendAuditLog({
    courseId: course.id,
    category: 'assessment_mapping',
    actorUid: params.professorUid,
    actorName: params.professorName,
    summary: `${existing ? 'Updated' : 'Created'} assessment "${saved.name}" (v${saved.version}).`,
  });
  persistState();
  return { ok: true, assessment: saved };
}

export function saveGradesBatch(params: {
  courseId: string;
  assessmentId: string;
  professorUid: string;
  professorName: string;
  updates: Array<{
    studentUserId: string;
    itemMarks: Record<string, { status: GradeValueStatus; earnedMarks: number | null; comment?: string }>;
    overallComment?: string;
  }>;
  reason?: string;
}): { ok: true; updatedCount: number; revisionsLogged: number } | { ok: false; error: string } {
  const course = academicState.courses[params.courseId];
  const assessment = academicState.assessments[params.assessmentId];
  if (!course || !assessment || assessment.courseId !== course.id || !canProfessorMutateCourse(course, params.professorUid)) {
    return { ok: false, error: 'Assessment not found or access denied.' };
  }

  const itemById = new Map(assessment.items.map((i) => [i.id, i]));
  const now = new Date().toISOString();
  let revisionsLogged = 0;

  // Validate the WHOLE batch before applying anything (no partial commits).
  const VALID_STATUSES = new Set<string>(['valid', 'zero', 'absent', 'exempt', 'not_graded', 'withdrawn']);
  for (const upd of params.updates) {
    for (const [itemId, m] of Object.entries(upd.itemMarks || {})) {
      const item = itemById.get(itemId);
      if (!item) continue;
      if (!VALID_STATUSES.has(m.status)) {
        return { ok: false, error: `Invalid mark status "${m.status}". No grades were saved.` };
      }
      if (
        m.status === 'valid' &&
        (typeof m.earnedMarks !== 'number' || !Number.isFinite(m.earnedMarks) || m.earnedMarks < 0 ||
          (item.maxMarks !== null && m.earnedMarks > item.maxMarks))
      ) {
        return {
          ok: false,
          error: `Invalid mark (${m.earnedMarks}) on ${item.numberLabel}. Maximum is ${item.maxMarks}. No grades were saved.`,
        };
      }
    }
  }

  for (const upd of params.updates) {
    const enrol = academicState.enrolments.find(
      (e) => e.courseId === course.id && e.studentUserId === upd.studentUserId
    );
    if (!enrol) continue;

    const key = `${assessment.id}::${upd.studentUserId}`;
    const existing = academicState.grades[key];
    const nextItemMarks: StudentAssessmentGrade['itemMarks'] = { ...(existing?.itemMarks ?? {}) };

    for (const [itemId, incomingMark] of Object.entries(upd.itemMarks)) {
      const item = itemById.get(itemId);
      if (!item) continue;
      if (
        incomingMark.status === 'valid' &&
        (typeof incomingMark.earnedMarks !== 'number' ||
          !Number.isFinite(incomingMark.earnedMarks) ||
          incomingMark.earnedMarks < 0 ||
          (item.maxMarks !== null && incomingMark.earnedMarks > item.maxMarks))
      ) {
        return {
          ok: false,
          error: `Invalid mark (${incomingMark.earnedMarks}) on ${item.numberLabel} for student ${enrol.studentId}. Maximum is ${item.maxMarks}.`,
        };
      }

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
      if (!prev || prev.status !== normalizedMark.status || prev.earnedMarks !== normalizedMark.earnedMarks) {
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
  persistState();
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
  if (!course || !assessment || assessment.courseId !== course.id || !canProfessorMutateCourse(course, params.professorUid)) {
    return null;
  }
  const now = new Date().toISOString();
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
  persistState();
  return assessment;
}

// --- Excel Gradebook Template, Preview, Commit & Export ---
export function generateAssessmentGradeTemplateXlsx(courseId: string, assessmentId: string): Buffer | null {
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

  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws['!cols'] = [{ wch: 15 }, { wch: 24 }, ...assessment.items.map(() => ({ wch: 22 })), { wch: 10 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Grades');

  const metaSheet = XLSX.utils.aoa_to_sheet([
    ['Item_ID', 'Number_Label', 'Title', 'Max_Marks', 'Assessment_ID', 'Assessment_Version'],
    ...assessment.items.map((it) => [
      it.id,
      it.numberLabel,
      it.title,
      it.maxMarks ?? '',
      assessment.id,
      assessment.version,
    ]),
  ]);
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
  matchedColumns: Array<{ columnHeader: string; itemId: string; itemLabel: string; maxMarks: number | null }>;
  unmatchedColumns: string[];
  rows: GradeImportPreviewRow[];
  missingEnrolledStudents: Array<{ studentId: string; fullName: string }>;
  hasOverwriteConflicts: boolean;
} | null {
  const assessment = academicState.assessments[params.assessmentId];
  if (!assessment || assessment.courseId !== params.courseId) return null;

  const wb = XLSX.read(params.fileBuffer, { type: 'buffer', raw: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const headers = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];

  const matchedColumns: Array<{ columnHeader: string; itemId: string; itemLabel: string; maxMarks: number | null }> = [];
  const unmatchedColumns: string[] = [];
  let studentIdCol = '';
  let totalCol = '';

  for (const h of headers) {
    const norm = h.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (['studentid', 'id', 'universityid', 'matricule'].includes(norm)) {
      studentIdCol = h;
      continue;
    }
    if (['studentname', 'name', 'fullname'].includes(norm)) {
      continue;
    }
    if (['total', 'totalmarks', 'score'].includes(norm)) {
      totalCol = h;
      continue;
    }

    // Match by stable [itemId] token first, then by exact numberLabel
    const bracketMatch = h.match(/\[([^\]]+)\]/);
    const byId = bracketMatch ? assessment.items.find((it) => it.id === bracketMatch[1]) : undefined;
    const byLabel =
      byId ||
      assessment.items.find((it) => {
        const cleanIt = it.numberLabel.toLowerCase().replace(/[^a-z0-9]/g, '');
        return norm === cleanIt || norm.startsWith(cleanIt);
      });

    if (byLabel) {
      matchedColumns.push({
        columnHeader: h,
        itemId: byLabel.id,
        itemLabel: byLabel.numberLabel,
        maxMarks: byLabel.maxMarks,
      });
    } else {
      unmatchedColumns.push(h);
    }
  }

  const courseEnrolments = academicState.enrolments.filter((e) => e.courseId === params.courseId);
  const enrolBySid = new Map(courseEnrolments.map((e) => [e.studentId, e]));
  const seenSids = new Set<string>();
  const rows: GradeImportPreviewRow[] = [];
  let hasOverwriteConflicts = false;

  rawRows.forEach((rawRow, idx) => {
    const sid = studentIdCol ? String(rawRow[studentIdCol] ?? '').trim() : '';
    const enrol = enrolBySid.get(sid);
    const stu = enrol ? academicState.studentsByUserId[enrol.studentUserId] : undefined;
    const issues: string[] = [];
    const parsedMarks: Record<string, { status: GradeValueStatus; earnedMarks: number | null }> = {};

    if (!sid) {
      issues.push('Missing Student_ID');
    } else if (seenSids.has(sid)) {
      issues.push(`Duplicate row for Student_ID ${sid}`);
    } else if (!enrol) {
      issues.push(`Unknown Student_ID "${sid}" — not enrolled in this course`);
    }
    if (sid) seenSids.add(sid);

    let calcSum = 0;
    let anyNum = false;
    let invalidCell = false;

    for (const col of matchedColumns) {
      const rawVal = String(rawRow[col.columnHeader] ?? '').trim();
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

    const suppliedRaw = totalCol ? String(rawRow[totalCol] ?? '').trim() : '';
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
    else if (issues.some((x) => x.startsWith('Duplicate'))) status = 'duplicate_row';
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
    matchedColumns,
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

  const eligibleRows = params.rows.filter(
    (r) => r.studentUserId && (r.status === 'valid' || (r.status === 'warning_overwrite' && params.allowOverwriteExisting))
  );
  if (eligibleRows.length === 0) {
    return {
      ok: false,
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
  return { ok: true, importAudit: audit };
}

// --- Rubric Management ---
export function saveRubric(params: {
  courseId: string;
  professorUid: string;
  professorName: string;
  rubric: AssessmentRubric;
}): AssessmentRubric | null {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) return null;
  const prevRubric = academicState.rubrics[params.rubric.id];
  const targetAss = academicState.assessments[params.rubric.assessmentId];
  if ((prevRubric && prevRubric.courseId !== course.id) || !targetAss || targetAss.courseId !== course.id) return null;
  const saved: AssessmentRubric = {
    ...params.rubric,
    courseId: course.id,
    updatedAt: new Date().toISOString(),
  };
  academicState.rubrics[saved.id] = saved;
  const ass = academicState.assessments[saved.assessmentId];
  if (ass) {
    ass.rubricId = saved.id;
  }
  appendAuditLog({
    courseId: course.id,
    category: 'rubric',
    actorUid: params.professorUid,
    actorName: params.professorName,
    summary: `Saved rubric "${saved.name}" (${saved.approvalStatus}).`,
  });
  persistState();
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
  const prevEval = academicState.rubricEvaluations[params.evaluation.id];
  const evalAss = academicState.assessments[params.evaluation.assessmentId];
  if ((prevEval && prevEval.courseId !== course.id) || !evalAss || evalAss.courseId !== course.id) return null;
  const saved: RubricEvaluationRecord = {
    ...params.evaluation,
    courseId: course.id,
    evaluatedBy: params.professorName,
    updatedAt: new Date().toISOString(),
  };
  academicState.rubricEvaluations[saved.id] = saved;
  appendAuditLog({
    courseId: course.id,
    category: 'rubric',
    actorUid: params.professorUid,
    actorName: params.professorName,
    summary: `Updated rubric evaluation (${saved.targetType === 'group' ? saved.groupName : saved.studentUserId}).`,
  });
  persistState();
  return saved;
}

// --- Link Live Diagnostic Session to Course ---
export function linkLiveSessionToCourse(courseId: string, professorUid: string, sessionId: string): boolean {
  const course = academicState.courses[courseId];
  if (!course || !canProfessorMutateCourse(course, professorUid)) return false;
  if (!course.linkedLiveSessionIds.includes(sessionId)) {
    course.linkedLiveSessionIds.push(sessionId);
    persistState();
  }
  return true;
}

// --- Report Excel Export (Supports Anonymized / Aggregate-Only Mode) ---
export function exportCourseReportXlsx(params: {
  courseId: string;
  anonymized: boolean;
}): Buffer | null {
  const course = academicState.courses[params.courseId];
  const analytics = getCourseAnalytics(params.courseId, true);
  if (!course || !analytics) return null;

  const wb = XLSX.utils.book_new();

  // Sheet 1: Course Overview & Policy
  const overviewSheet = XLSX.utils.aoa_to_sheet([
    ['ConceptLens — Course Assessment Report'],
    ['Generated At', analytics.computedAt],
    ['Course', `${course.courseCode} — ${course.courseTitle}`],
    ['Institution', `${course.institutionName} / ${course.faculty} / ${course.department}`],
    ['Term', `${course.academicTerm} (${course.academicYear})`],
    ['Professor', course.ownerName],
    ['Active Enrolled Students', analytics.activeEnrolledCount],
    ['Withdrawn Students (excluded from attainment)', analytics.withdrawnCount],
    ['Individual Achievement Threshold', course.attainmentPolicy.individualThresholdPercent !== null ? `${course.attainmentPolicy.individualThresholdPercent}%` : 'Not configured'],
    ['Cohort Attainment Target', course.attainmentPolicy.cohortTargetPercent !== null ? `${course.attainmentPolicy.cohortTargetPercent}%` : 'Not configured'],
    ['Aggregation Methodology', course.attainmentPolicy.aggregationMethod],
    ['Programme Outcome Formula', course.attainmentPolicy.programmeAggregationConfigured ? 'Configured' : 'Not configured — course contribution only'],
    ['Privacy Mode', params.anonymized ? 'Anonymized / Aggregate-Only' : 'Authorized Professor Internal Export'],
  ]);
  XLSX.utils.book_append_sheet(wb, overviewSheet, 'Course_Overview');

  // Sheet 2: CLO Attainment
  const cloSheet = XLSX.utils.aoa_to_sheet([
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
  ]);
  XLSX.utils.book_append_sheet(wb, cloSheet, 'CLO_Attainment');

  // Sheet 3: SO/PLO Course Contribution
  const ploSheet = XLSX.utils.aoa_to_sheet([
    ['Internal_ID', 'Group', 'Display_Code', 'Official_Wording', 'Linked_CLOs', 'Assessed_Linked_CLOs', 'Methodology_Status'],
    ...analytics.programmeOutcomeContributions.map((p) => [
      p.programmeOutcomeId,
      p.groupName,
      p.displayCode,
      p.officialWording,
      p.linkedCloIds.join(', '),
      p.assessedLinkedCloCount,
      p.statusBanner,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, ploSheet, 'PLO_Contribution');

  // Sheet 4: Student Outcome Matrix (strictly anonymized if requested)
  const stuRows = Object.values(analytics.studentSummaries)
    .filter((s) => s.enrolmentStatus === 'active')
    .map((s, idx) => [
      params.anonymized ? `Student_${String(idx + 1).padStart(3, '0')}` : s.studentId,
      ...(params.anonymized ? [] : [s.fullName]),
      ...course.clos.map((c) => {
        const sc = s.cloMap[c.id];
        return sc && sc.latestPercent !== null ? `${roundDisplay(sc.latestPercent)}%` : 'Insufficient evidence';
      }),
    ]);

  const stuHeader = [
    params.anonymized ? 'Anonymized_Student' : 'Student_ID',
    ...(params.anonymized ? [] : ['Student_Name']),
    ...course.clos.map((c) => `${c.code} (Latest)`),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([stuHeader, ...stuRows]), 'Student_CLO_Matrix');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

// --- Strictly Isolated Student-Facing Queries (ZERO draft grades, ZERO peer data, ZERO private exams) ---
export function listEnrolledCoursesForStudent(studentUserId: string) {
  const studentEnrolments = academicState.enrolments.filter(
    (e) => e.studentUserId === studentUserId && e.status === 'active'
  );
  return studentEnrolments
    .map((enrol) => {
      const course = academicState.courses[enrol.courseId];
      if (!course) return null;
      // STRICTLY publishedOnly = true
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

  // STRICTLY publishedOnly = true — students NEVER see draft assessments or unpublished grades
  const publishedAnalytics = getCourseAnalytics(courseId, true);
  const mySummary = publishedAnalytics?.studentSummaries[studentUserId];
  if (!mySummary) return null;

  const publishedAssessments = Object.values(academicState.assessments)
    .filter((a) => a.courseId === courseId && a.releaseStatus === 'published')
    .sort((a, b) => a.academicWeek - b.academicWeek);

  const myPublishedResults = publishedAssessments.map((a) => {
    const grade = academicState.grades[`${a.id}::${studentUserId}`];
    const score = mySummary.assessmentScores.find((s) => s.assessmentId === a.id);
    return {
      assessmentId: a.id,
      name: a.name,
      type: a.type,
      academicWeek: a.academicWeek,
      actualDate: a.actualDate,
      publishedAt: a.publishedAt,
      earnedMarks: score?.earnedMarks ?? null,
      maxMarks: score?.maxMarks ?? a.maxMarks ?? 0,
      percent: score?.percent ?? null,
      status: score?.status ?? 'not_graded',
      overallComment: grade?.overallComment || null,
      // Expose ONLY exercise labels/maxMarks/student's own marks & linked CLOs — NEVER private exam file URLs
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

  // Publicly scheduled upcoming assessments (titles & weeks only — zero draft marks or private files)
  const upcomingSchedule = Object.values(academicState.assessments)
    .filter((a) => a.courseId === courseId && a.academicWeek >= course.currentWeek)
    .map((a) => ({
      assessmentId: a.id,
      name: a.name,
      type: a.type,
      academicWeek: a.academicWeek,
      plannedDate: a.plannedDate,
    }));

  // Constructive Learning Gaps (strictly grounded in released results; NEVER fabricates misconceptions from low exam marks)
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
        type: c.hasInsufficientEvidence ? ('insufficient_evidence' as const) : ('below_threshold' as const),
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
// Exercise Bank (professor-authored) & bank-based test assembly
// =========================================================================
function bankStore(): Record<string, BankExercise> {
  if (!academicState.exerciseBank) academicState.exerciseBank = {};
  return academicState.exerciseBank;
}

function importAssessmentItemsIntoBank(courseId: string): number {
  const bank = bankStore();
  const existingRefs = new Set(
    Object.values(bank)
      .filter((b) => b.courseId === courseId && b.sourceRef)
      .map((b) => b.sourceRef)
  );
  let added = 0;
  const now = new Date().toISOString();
  for (const a of Object.values(academicState.assessments).filter((x) => x.courseId === courseId)) {
    for (const it of a.items) {
      const ref = `${a.id}:${it.id}`;
      if (!it.maxMarks || it.maxMarks <= 0) continue;
      const cloAllocations: Record<string, number> = {};
      for (const m of it.outcomeMappings) {
        if (m.approvalStatus !== 'rejected' && m.allocatedMaxMarks > 0) {
          cloAllocations[m.cloId] = (cloAllocations[m.cloId] ?? 0) + m.allocatedMaxMarks;
        }
      }
      if (existingRefs.has(ref)) {
        // Refresh CLO links for previously imported exercises that had none (e.g. mappings approved later).
        const prev = Object.values(bank).find((b) => b.courseId === courseId && b.sourceRef === ref);
        if (prev && Object.keys(prev.cloAllocations).length === 0 && Object.keys(cloAllocations).length > 0) {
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

export function listExerciseBank(courseId: string, professorUid: string): BankExercise[] | null {
  const course = academicState.courses[courseId];
  if (!course || !canProfessorAccessCourse(course, professorUid)) return null;
  if (!academicState.exerciseBankSeededCourseIds) academicState.exerciseBankSeededCourseIds = [];
  const seeded = academicState.exerciseBankSeededCourseIds;
  if (!seeded.includes(courseId) && canProfessorMutateCourse(course, professorUid)) {
    importAssessmentItemsIntoBank(courseId);
    seeded.push(courseId);
    persistState();
  }
  return Object.values(bankStore())
    .filter((b) => b.courseId === courseId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.title.localeCompare(b.title));
}

export function importExerciseBankFromAssessments(courseId: string, professorUid: string): number | null {
  const course = academicState.courses[courseId];
  if (!course || !canProfessorMutateCourse(course, professorUid)) return null;
  const added = importAssessmentItemsIntoBank(courseId);
  persistState();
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
}): { ok: true; exercise: BankExercise } | { ok: false; error: string } {
  const course = academicState.courses[params.courseId];
  if (!course || !canProfessorMutateCourse(course, params.professorUid)) {
    return { ok: false, error: 'Course not found or access denied (sign in as the course professor).' };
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
    if (!(n > 0) || !Number.isFinite(n)) return { ok: false, error: `Marks for ${clo} must be positive.` };
    alloc[clo] = n;
    sum += n;
  }
  if (Object.keys(alloc).length === 0) return { ok: false, error: 'Map the exercise to at least one CLO.' };
  if (sum > params.maxMarks + 1e-9) return { ok: false, error: 'CLO marks cannot exceed the exercise maximum.' };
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
    chapterIds: [],
    source: 'manual',
    usedInAssessmentIds: [],
    createdAt: new Date().toISOString(),
  };
  bankStore()[id] = ex;
  persistState();
  return { ok: true, exercise: ex };
}

export function deleteBankExercise(courseId: string, professorUid: string, exerciseId: string): boolean {
  const course = academicState.courses[courseId];
  const ex = bankStore()[exerciseId];
  if (!course || !ex || ex.courseId !== courseId || !canProfessorMutateCourse(course, professorUid)) return false;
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
 * Deterministic selector: exact search (small banks) for the combination that covers every intended CLO
 * within the time limit, preferring unused exercises and shorter tests; then fills towards target marks.
 */
export function suggestBankSelectionDeterministic(
  courseId: string,
  intendedCloIds: string[],
  timeLimitMinutes: number,
  targetMarks?: number | null
): BankSelectionCheck {
  const pool = Object.values(bankStore()).filter((b) => b.courseId === courseId);
  const relevant = pool
    .filter((b) => Object.keys(b.cloAllocations).some((c) => intendedCloIds.includes(c)))
    .sort((x, y) => x.estimatedMinutes - y.estimatedMinutes)
    .slice(0, 20);
  const n = relevant.length;
  let best: { mask: number; used: number; minutes: number; count: number } | null = null;
  for (let mask = 1; mask < 1 << n; mask++) {
    let minutes = 0;
    let used = 0;
    let count = 0;
    const covered = new Set<string>();
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const b = relevant[i];
      minutes += b.estimatedMinutes;
      if (minutes > timeLimitMinutes) break;
      if (b.usedInAssessmentIds.length) used += 1;
      count += 1;
      for (const c of Object.keys(b.cloAllocations)) covered.add(c);
    }
    if (minutes > timeLimitMinutes || !intendedCloIds.every((c) => covered.has(c))) continue;
    if (
      !best ||
      used < best.used ||
      (used === best.used && (count < best.count || (count === best.count && minutes < best.minutes)))
    ) {
      best = { mask, used, minutes, count };
    }
  }
  const chosen: BankExercise[] = best ? relevant.filter((_, i) => best!.mask & (1 << i)) : [];
  if (best && targetMarks && targetMarks > 0) {
    let marks = chosen.reduce((s, b) => s + b.maxMarks, 0);
    let minutes = best.minutes;
    const extras = pool
      .filter((x) => !chosen.includes(x) && Object.keys(x.cloAllocations).length > 0)
      .sort((x, y) => x.usedInAssessmentIds.length - y.usedInAssessmentIds.length || y.maxMarks - x.maxMarks);
    for (const b of extras) {
      if (marks >= targetMarks) break;
      if (minutes + b.estimatedMinutes <= timeLimitMinutes && marks + b.maxMarks <= targetMarks) {
        chosen.push(b);
        minutes += b.estimatedMinutes;
        marks += b.maxMarks;
      }
    }
  }
  return checkBankSelection(courseId, chosen.map((b) => b.id), intendedCloIds, timeLimitMinutes);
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
    return { ok: false, error: 'Course not found or access denied (sign in as the course professor).' };
  }
  const bank = bankStore();
  const picked = params.exerciseIds
    .map((id) => bank[id])
    .filter((b): b is BankExercise => Boolean(b && b.courseId === course.id));
  if (!picked.length) return { ok: false, error: 'Select at least one exercise from the bank.' };
  const now = new Date().toISOString();
  const items = picked.map((b, idx) => ({
    id: `item-${crypto.randomBytes(4).toString('hex')}`,
    numberLabel: `Exercise ${idx + 1}`,
    title: b.title.replace(/^Exercise\s+\S+\s+—\s+/i, ''),
    description: b.text,
    maxMarks: b.maxMarks,
    chapterIds: b.chapterIds,
    outcomeMappings: Object.entries(b.cloAllocations).map(([cloId, marks]) => ({
      id: `map-${crypto.randomBytes(4).toString('hex')}`,
      cloId,
      allocatedMaxMarks: marks,
      measurementType: 'direct' as const,
      approvalStatus: 'professor_approved' as const,
      rationale: 'Professor-authored exercise bank mapping.',
      approvedAt: now,
    })),
  }));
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
  for (const b of picked) b.usedInAssessmentIds.push(result.assessment.id);
  persistState();
  return result;
}
