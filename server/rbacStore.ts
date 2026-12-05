import crypto from 'node:crypto';
import {
  canAccessAdminConsole,
  canCreateStaffWithRole,
  canManageInstitutions,
  canManageInstitutionTenant,
  canMutateTargetStaff,
  canViewInstitutionAnalytics,
  generateReadableTempPassword,
  normalizeEmail,
  validateCourseReassignment,
  validatePasswordStrength,
} from '../src/lib/rbacPolicy.ts';
import type {
  GradeRevisionRecord,
  StudentAssessmentGrade,
} from '../src/types/academic.ts';
import type {
  AcademicTermStructure,
  AccountStatus,
  AdminAuditEntry,
  CourseCollaborator,
  CourseCollaboratorRole,
  InstitutionalAnalyticsOverview,
  InstitutionalCourseRollup,
  InstitutionalOutcomeRollup,
  InstitutionRecord,
  InstitutionType,
  ParentGuardianPublic,
  PublicInstitutionDirectoryItem,
  StaffAccountPublic,
  StaffRole,
  StudentLifecycleStatus,
} from '../src/types/rbac.ts';
import { escapeCsvCell } from './cryptoVault.ts';
import {
  appendAuditLog,
  DEFAULT_INSTITUTION_ID,
  getAcademicStateInternal,
  getCourseAnalytics,
  hashPassword,
  persistAcademicState,
  recordSecurityLockoutAudit,
  toPublicParentGuardian,
  verifyPassword,
  type ParentGuardianInternal,
  type StaffAccountInternal,
} from './academicStore.ts';
import {
  reassignCourseLiveSessions,
  reassignTeacherSessions,
  scrubStudentFromLiveClassrooms,
  signAppToken,
  verifyAppToken,
} from './classroomStore.ts';
import { withTransaction } from './sqliteDb.ts';
import {
  checkAccountLockout,
  clearAccountAuthFailures,
  recordAccountAuthFailure,
} from './securityMiddleware.ts';

function getConfiguredPlatformOwnerEmail(): string | null {
  const raw = process.env.PLATFORM_OWNER_EMAIL?.trim();
  return raw && raw.includes('@') ? normalizeEmail(raw) : null;
}

const DEV_LOCAL_BOOTSTRAP_TOKEN = crypto.randomBytes(16).toString('hex');
let devBootstrapTokenLogged = false;

function timingSafeCompareStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function ensureRbacCollections() {
  const state = getAcademicStateInternal();
  if (!state.institutions) state.institutions = {};
  if (!state.staffAccounts) state.staffAccounts = {};
  if (!state.staffCredentials) state.staffCredentials = {};
  if (!state.studentCredentials) state.studentCredentials = {};
  if (!state.parentGuardians) state.parentGuardians = {};
  if (!state.adminAuditLogs) state.adminAuditLogs = [];
  return {
    state,
    institutions: state.institutions,
    staffAccounts: state.staffAccounts,
    staffCredentials: state.staffCredentials,
    studentCredentials: state.studentCredentials,
    parentGuardians: state.parentGuardians,
    adminAuditLogs: state.adminAuditLogs,
  };
}

export function appendAdminAudit(
  entry: Omit<AdminAuditEntry, 'id' | 'timestamp'>
): AdminAuditEntry {
  const { adminAuditLogs } = ensureRbacCollections();
  const record: AdminAuditEntry = {
    ...entry,
    id: `admaudit-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
  };
  // Indexed by (institution_id, timestamp) in SQLite WAL — NO global 1000-entry eviction!
  adminAuditLogs.unshift(record);
  return record;
}

function ensureDefaultInstitution(params?: {
  name?: string;
  shortCode?: string;
  domain?: string;
  country?: string;
  academicYear?: string;
  institutionType?: InstitutionType;
  termStructure?: AcademicTermStructure;
}): InstitutionRecord {
  const { institutions } = ensureRbacCollections();
  const existingList = Object.values(institutions);
  if (existingList.length > 0 && !params?.name) {
    return existingList[0];
  }
  const now = new Date().toISOString();
  const id =
    existingList.length === 0
      ? DEFAULT_INSTITUTION_ID
      : `inst-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const instType: InstitutionType = params?.institutionType === 'school' ? 'school' : 'university';
  const inst: InstitutionRecord = {
    id,
    name: (params?.name || 'Primary University Tenant').trim(),
    shortCode: (params?.shortCode || 'UNI').trim().toUpperCase(),
    domain: (params?.domain || 'university.edu').trim().toLowerCase(),
    country: (params?.country || 'Lebanon').trim(),
    academicYear: (params?.academicYear || '2026–2027').trim(),
    institutionType: instType,
    termStructure:
      params?.termStructure || (instType === 'school' ? 'trimester_36w' : 'semester_15w'),
    minorPrivacyMode: instType === 'school',
    ssoGoogleEnabled: true,
    parentPortalEnabled: instType === 'school',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  institutions[id] = inst;
  return inst;
}

export function toPublicStaffAccount(staff: StaffAccountInternal): StaffAccountPublic {
  const { institutions } = ensureRbacCollections();
  const inst = institutions[staff.institutionId];
  return {
    id: staff.id,
    email: staff.email,
    fullName: staff.fullName,
    title: staff.title,
    department: staff.department,
    role: staff.role,
    institutionId: staff.institutionId,
    institutionName:
      inst?.name || (staff.role === 'platform_admin' ? 'ConceptLens Platform' : 'Institution'),
    institutionType: inst?.institutionType ?? staff.institutionType ?? 'university',
    status: staff.status,
    mustChangePassword: staff.mustChangePassword,
    createdAt: staff.createdAt,
    updatedAt: staff.updatedAt,
    lastLoginAt: staff.lastLoginAt ?? null,
  };
}

function issueStaffToken(staff: StaffAccountInternal): string {
  return signAppToken(
    {
      role: staff.role,
      sub: staff.id,
      institutionId: staff.institutionId,
      tokenVersion: staff.tokenVersion,
    },
    43200
  );
}

export function listPublicInstitutions(): PublicInstitutionDirectoryItem[] {
  const { institutions } = ensureRbacCollections();
  return Object.values(institutions)
    .filter((i) => i.status === 'active')
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((inst) => ({
      id: inst.id,
      name: inst.name,
      shortCode: inst.shortCode,
      institutionType: inst.institutionType ?? 'university',
      ssoGoogleEnabled: inst.ssoGoogleEnabled ?? true,
      parentPortalEnabled: inst.parentPortalEnabled ?? inst.institutionType === 'school',
    }));
}

export function getAdminBootstrapStatus(): {
  bootstrapRequired: boolean;
  requiresSetupToken: boolean;
  hasPlatformPasscodeEnv: boolean;
  hasPlatformAdminAccount: boolean;
} {
  const { staffAccounts } = ensureRbacCollections();
  const hasPlatformPasscodeEnv = Boolean(
    process.env.PLATFORM_ADMIN_PASSCODE && process.env.PLATFORM_ADMIN_PASSCODE.trim().length > 0
  );
  const hasBootstrapTokenEnv = Boolean(
    process.env.BOOTSTRAP_TOKEN && process.env.BOOTSTRAP_TOKEN.trim().length > 0
  );
  const hasPlatformAdminAccount = Object.values(staffAccounts).some(
    (s) => s.role === 'platform_admin'
  );
  return {
    bootstrapRequired: !hasPlatformPasscodeEnv && !hasPlatformAdminAccount,
    requiresSetupToken: Boolean(hasBootstrapTokenEnv || process.env.NODE_ENV === 'production'),
    hasPlatformPasscodeEnv,
    hasPlatformAdminAccount,
  };
}

export function isLoopbackAddress(ip: string | undefined | null): boolean {
  if (!ip) return false;
  const clean = ip.trim().toLowerCase();
  return (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '::ffff:127.0.0.1' ||
    clean === 'localhost'
  );
}

export function claimInitialPlatformAdmin(params: {
  fullName: string;
  email: string;
  password: string;
  institutionName: string;
  institutionShortCode?: string;
  institutionDomain?: string;
  country?: string;
  institutionType?: InstitutionType;
  termStructure?: AcademicTermStructure;
  setupToken?: string;
  clientIp?: string;
}):
  | { ok: true; token: string; identity: StaffAccountPublic; institution: InstitutionRecord }
  | { ok: false; status: number; error: string } {
  const boot = getAdminBootstrapStatus();
  if (!boot.bootstrapRequired) {
    return {
      ok: false,
      status: 403,
      error: 'Initial platform administrator setup has already been completed.',
    };
  }

  const configuredToken =
    process.env.BOOTSTRAP_TOKEN?.trim() || process.env.PLATFORM_ADMIN_PASSCODE?.trim() || '';
  const suppliedToken = (params.setupToken || '').trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd || configuredToken.length > 0) {
    if (!configuredToken) {
      return {
        ok: false,
        status: 403,
        error:
          'Initial bootstrap in production requires BOOTSTRAP_TOKEN to be configured on the server.',
      };
    }
    if (!suppliedToken || !timingSafeCompareStrings(suppliedToken, configuredToken)) {
      return {
        ok: false,
        status: 403,
        error: 'Invalid or missing setupToken for initial Platform Administrator bootstrap.',
      };
    }
  } else {
    // Non-production local development when BOOTSTRAP_TOKEN is unset: allow loopback or generated dev setupToken
    const loopback = isLoopbackAddress(params.clientIp);
    const tokenMatches =
      suppliedToken.length > 0 &&
      timingSafeCompareStrings(suppliedToken, DEV_LOCAL_BOOTSTRAP_TOKEN);
    if (!loopback && !tokenMatches) {
      if (!devBootstrapTokenLogged) {
        devBootstrapTokenLogged = true;
        console.warn(
          `[ConceptLens Security] Non-loopback bootstrap blocked. Provide setupToken: ${DEV_LOCAL_BOOTSTRAP_TOKEN}`
        );
      }
      return {
        ok: false,
        status: 403,
        error:
          'Initial setup from a non-loopback network address requires the server setupToken.',
      };
    }
  }

  const cleanEmail = normalizeEmail(params.email);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, status: 400, error: 'A valid administrator email address is required.' };
  }
  const pwCheck = validatePasswordStrength(params.password);
  if (!pwCheck.valid) {
    return { ok: false, status: 400, error: pwCheck.reason || 'Invalid password.' };
  }
  if (!params.fullName.trim() || !params.institutionName.trim()) {
    return {
      ok: false,
      status: 400,
      error: 'Administrator name and university/school name are required.',
    };
  }

  return withTransaction(() => {
    const { staffAccounts, staffCredentials } = ensureRbacCollections();
    const institution = ensureDefaultInstitution({
      name: params.institutionName,
      shortCode: params.institutionShortCode || params.institutionName.slice(0, 6),
      domain: params.institutionDomain || cleanEmail.split('@')[1] || 'university.edu',
      country: params.country || 'Lebanon',
      institutionType: params.institutionType,
      termStructure: params.termStructure,
    });

    const now = new Date().toISOString();
    const id = `staff-plat-${crypto.randomBytes(4).toString('hex')}`;
    const admin: StaffAccountInternal = {
      id,
      email: cleanEmail,
      fullName: params.fullName.trim(),
      title: 'Platform Owner',
      department: 'Platform Administration',
      role: 'platform_admin',
      institutionId: institution.id,
      status: 'active',
      mustChangePassword: false,
      tokenVersion: 1,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };

    staffAccounts[id] = admin;
    staffCredentials[id] = hashPassword(params.password);

    appendAdminAudit({
      institutionId: institution.id,
      actorId: id,
      actorName: admin.fullName,
      actorRole: 'platform_admin',
      action: 'platform_bootstrap',
      targetLabel: `${admin.email} · ${institution.name}`,
      summary: `Claimed initial Platform Administrator account and initialized tenant "${institution.name}".`,
    });

    persistAcademicState();
    return {
      ok: true as const,
      token: issueStaffToken(admin),
      identity: toPublicStaffAccount(admin),
      institution,
    };
  });
}

export function authenticateWithPlatformPasscode(params: {
  passcode: string;
  email?: string;
  fullName?: string;
}):
  | { ok: true; token: string; identity: StaffAccountPublic }
  | { ok: false; status: number; retryAfterSec?: number; error: string } {
  const configured = process.env.PLATFORM_ADMIN_PASSCODE?.trim();
  if (!configured) {
    return {
      ok: false,
      status: 400,
      error: 'Server passcode sign-in is not enabled.',
    };
  }

  const lockKey = 'staff:__platform_passcode__';
  const lockCheck = checkAccountLockout(lockKey);
  if (lockCheck.locked) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: lockCheck.retryAfterSec,
      error: 'Too many failed passcode attempts. Try again in 10 minutes.',
    };
  }

  if (!timingSafeCompareStrings(params.passcode || '', configured)) {
    const fail = recordAccountAuthFailure(lockKey, () =>
      recordSecurityLockoutAudit(
        DEFAULT_INSTITUTION_ID,
        'Platform Passcode Endpoint',
        'Temporarily locked platform passcode sign-in for 10 minutes after 8 failed attempts.'
      )
    );
    if (fail.lockedNow) {
      return {
        ok: false,
        status: 429,
        retryAfterSec: fail.retryAfterSec,
        error: 'Platform passcode sign-in locked for 10 minutes after repeated failed attempts.',
      };
    }
    return { ok: false, status: 401, error: 'Invalid Platform Administrator passcode.' };
  }

  clearAccountAuthFailures(lockKey);

  return withTransaction(() => {
    const { staffAccounts } = ensureRbacCollections();
    const inst = ensureDefaultInstitution();
    const requestedEmail = params.email ? normalizeEmail(params.email) : null;
    const allPlatAdmins = Object.values(staffAccounts).filter((s) => s.role === 'platform_admin');

    let admin = requestedEmail
      ? allPlatAdmins.find((s) => s.email === requestedEmail)
      : allPlatAdmins.find((s) => s.status === 'active') ?? allPlatAdmins[0];

    const now = new Date().toISOString();

    if (!admin) {
      const id = `staff-plat-${crypto.randomBytes(4).toString('hex')}`;
      const fallbackEmail =
        requestedEmail || getConfiguredPlatformOwnerEmail() || 'platform-admin@conceptlens.local';
      admin = {
        id,
        email: fallbackEmail,
        fullName: (params.fullName || 'Platform Administrator').trim(),
        title: 'Platform Owner',
        department: 'Platform Administration',
        role: 'platform_admin',
        institutionId: inst.id,
        status: 'active',
        mustChangePassword: false,
        tokenVersion: 1,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };
      staffAccounts[id] = admin;
      appendAdminAudit({
        institutionId: inst.id,
        actorId: id,
        actorName: admin.fullName,
        actorRole: 'platform_admin',
        action: 'platform_bootstrap',
        targetLabel: admin.email,
        summary: 'Initialized Platform Administrator via server PLATFORM_ADMIN_PASSCODE.',
      });
    } else {
      const wasSuspended = admin.status === 'suspended';
      admin.status = 'active';
      admin.mustChangePassword = false;
      admin.lastLoginAt = now;
      admin.updatedAt = now;
      if (wasSuspended) {
        admin.tokenVersion += 1;
        appendAdminAudit({
          institutionId: admin.institutionId || inst.id,
          actorId: admin.id,
          actorName: admin.fullName,
          actorRole: 'platform_admin',
          action: 'staff_status_changed',
          targetLabel: `${admin.fullName} (${admin.email})`,
          summary: `Emergency server PLATFORM_ADMIN_PASSCODE sign-in reactivated previously suspended Platform Administrator "${admin.email}".`,
        });
      }
    }

    persistAcademicState();
    return {
      ok: true as const,
      token: issueStaffToken(admin),
      identity: toPublicStaffAccount(admin),
    };
  });
}

export function authenticateStaffWithPassword(params: {
  email: string;
  password: string;
}):
  | { ok: true; token: string; identity: StaffAccountPublic }
  | { ok: false; status: number; retryAfterSec?: number; error: string } {
  const cleanEmail = normalizeEmail(params.email);
  const lockKey = `staff:${cleanEmail}`;
  const lockCheck = checkAccountLockout(lockKey);
  if (lockCheck.locked) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: lockCheck.retryAfterSec,
      error: 'Too many failed password attempts for this account. Try again in 10 minutes.',
    };
  }

  const { institutions, staffAccounts, staffCredentials } = ensureRbacCollections();
  const staff = Object.values(staffAccounts).find((s) => s.email === cleanEmail);
  if (!staff) {
    recordAccountAuthFailure(lockKey);
    return { ok: false, status: 401, error: 'Invalid institutional email or password.' };
  }
  const cred = staffCredentials[staff.id];
  if (!cred || !verifyPassword(params.password, cred)) {
    const fail = recordAccountAuthFailure(lockKey, () =>
      recordSecurityLockoutAudit(
        staff.institutionId,
        `${staff.fullName} (${staff.email})`,
        `Temporarily locked staff account ${staff.email} for 10 minutes after 8 failed password attempts.`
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
    return { ok: false, status: 401, error: 'Invalid institutional email or password.' };
  }

  clearAccountAuthFailures(lockKey);

  if (staff.status !== 'active') {
    return {
      ok: false,
      status: 403,
      error: 'This account has been suspended by your institution IT department.',
    };
  }
  if (staff.role !== 'platform_admin') {
    const inst = institutions[staff.institutionId];
    if (inst && inst.status === 'suspended') {
      return {
        ok: false,
        status: 403,
        error: 'Access for this institution is currently suspended.',
      };
    }
  }

  staff.lastLoginAt = new Date().toISOString();
  persistAcademicState();
  return {
    ok: true,
    token: issueStaffToken(staff),
    identity: toPublicStaffAccount(staff),
  };
}

export function resolveOrBootstrapGoogleStaff(params: {
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
}):
  | { ok: true; staffInternal: StaffAccountInternal; identity: StaffAccountPublic }
  | { ok: false; status: number; error: string } {
  if (!params.email || !params.emailVerified) {
    return { ok: false, status: 401, error: 'A verified Google email is required.' };
  }
  const cleanEmail = normalizeEmail(params.email);
  const { institutions, staffAccounts } = ensureRbacCollections();
  const configuredOwnerEmail = getConfiguredPlatformOwnerEmail();

  let staff = Object.values(staffAccounts).find((s) => s.email === cleanEmail);
  if (!staff) {
    if (configuredOwnerEmail && cleanEmail === configuredOwnerEmail) {
      const inst = ensureDefaultInstitution();
      const now = new Date().toISOString();
      const id = `staff-plat-${crypto.randomBytes(4).toString('hex')}`;
      staff = {
        id,
        email: cleanEmail,
        fullName: (params.displayName || 'Platform Administrator').trim(),
        title: 'Platform Owner',
        department: 'Platform Administration',
        role: 'platform_admin',
        institutionId: inst.id,
        status: 'active',
        mustChangePassword: false,
        tokenVersion: 1,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };
      staffAccounts[id] = staff;
      appendAdminAudit({
        institutionId: inst.id,
        actorId: id,
        actorName: staff.fullName,
        actorRole: 'platform_admin',
        action: 'platform_bootstrap',
        targetLabel: cleanEmail,
        summary: 'Provisioned Platform Administrator via configured PLATFORM_OWNER_EMAIL Google account.',
      });
      persistAcademicState();
    } else {
      return {
        ok: false,
        status: 403,
        error:
          'No active educator or administrator account exists for this Google address. Staff accounts are provisioned exclusively by your institution IT department.',
      };
    }
  }

  if (staff.status !== 'active') {
    return {
      ok: false,
      status: 403,
      error: 'This account has been suspended by your institution IT department.',
    };
  }
  if (staff.role !== 'platform_admin') {
    const inst = institutions[staff.institutionId];
    if (inst && inst.status === 'suspended') {
      return {
        ok: false,
        status: 403,
        error: 'Access for this institution is currently suspended.',
      };
    }
    if (inst && inst.ssoGoogleEnabled === false) {
      return {
        ok: false,
        status: 403,
        error: 'Google SSO is disabled for your institution. Sign in with your institutional password.',
      };
    }
  }

  return { ok: true, staffInternal: staff, identity: toPublicStaffAccount(staff) };
}

export function exchangeGoogleStaffSession(params: {
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
}):
  | { ok: true; token: string; identity: StaffAccountPublic }
  | { ok: false; status: number; error: string } {
  const resolved = resolveOrBootstrapGoogleStaff(params);
  if (!resolved.ok) return resolved;

  const staff = resolved.staffInternal;
  const now = new Date().toISOString();
  if (staff.mustChangePassword) {
    staff.mustChangePassword = false;
  }
  staff.lastLoginAt = now;
  staff.updatedAt = now;
  persistAcademicState();

  return {
    ok: true,
    token: issueStaffToken(staff),
    identity: toPublicStaffAccount(staff),
  };
}

export function verifyStaffBearerToken(
  token: string | null | undefined
): StaffAccountPublic | null {
  const payload = verifyAppToken(token);
  if (
    !payload ||
    (payload.role !== 'platform_admin' &&
      payload.role !== 'institution_admin' &&
      payload.role !== 'academic_dean' &&
      payload.role !== 'professor')
  ) {
    return null;
  }
  const { institutions, staffAccounts } = ensureRbacCollections();
  const staff = staffAccounts[payload.sub];
  if (!staff || staff.status !== 'active') return null;
  if ((payload.tokenVersion ?? 0) !== staff.tokenVersion) return null;
  if (staff.role !== 'platform_admin') {
    const inst = institutions[staff.institutionId];
    if (inst && inst.status === 'suspended') return null;
  }
  return toPublicStaffAccount(staff);
}

export function changeOwnStaffPassword(params: {
  staffId: string;
  currentPassword: string;
  newPassword: string;
}):
  | { ok: true; token: string; identity: StaffAccountPublic }
  | { ok: false; status: number; error: string } {
  const { institutions, staffAccounts, staffCredentials } = ensureRbacCollections();
  const staff = staffAccounts[params.staffId];
  if (!staff || staff.status !== 'active') {
    return { ok: false, status: 403, error: 'Account not found or inactive.' };
  }
  if (staff.role !== 'platform_admin') {
    const inst = institutions[staff.institutionId];
    if (inst && inst.status === 'suspended') {
      return { ok: false, status: 403, error: 'Institution access is currently suspended.' };
    }
  }
  const existingCred = staffCredentials[staff.id];
  if (!existingCred || !verifyPassword(params.currentPassword, existingCred)) {
    return { ok: false, status: 401, error: 'Current password is incorrect.' };
  }
  const pwCheck = validatePasswordStrength(params.newPassword);
  if (!pwCheck.valid) {
    return { ok: false, status: 400, error: pwCheck.reason || 'Invalid new password.' };
  }
  if (params.currentPassword === params.newPassword) {
    return {
      ok: false,
      status: 400,
      error: 'Choose a personal password different from your temporary password.',
    };
  }

  staffCredentials[staff.id] = hashPassword(params.newPassword);
  staff.mustChangePassword = false;
  staff.tokenVersion += 1;
  staff.updatedAt = new Date().toISOString();
  persistAcademicState();

  return {
    ok: true,
    token: issueStaffToken(staff),
    identity: toPublicStaffAccount(staff),
  };
}

// =========================================================================
// INSTITUTION & TENANT MANAGEMENT
// =========================================================================
export function listAccessibleInstitutions(actor: StaffAccountPublic): Array<{
  institution: InstitutionRecord;
  itAdminCount: number;
  deanCount: number;
  professorCount: number;
  courseCount: number;
  studentCount: number;
}> {
  if (!canAccessAdminConsole(actor)) return [];
  const { state, institutions, staffAccounts } = ensureRbacCollections();
  if (Object.keys(institutions).length === 0 && actor.role === 'platform_admin') {
    ensureDefaultInstitution();
    persistAcademicState();
  }

  const list =
    actor.role === 'platform_admin'
      ? Object.values(institutions)
      : Object.values(institutions).filter((i) => i.id === actor.institutionId);

  return list
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((institution) => {
      const staffInInst = Object.values(staffAccounts).filter(
        (s) => s.institutionId === institution.id
      );
      return {
        institution,
        itAdminCount: staffInInst.filter((s) => s.role === 'institution_admin').length,
        deanCount: staffInInst.filter((s) => s.role === 'academic_dean').length,
        professorCount: staffInInst.filter((s) => s.role === 'professor').length,
        courseCount: Object.values(state.courses).filter(
          (c) => c.institutionId === institution.id && !c.archived
        ).length,
        studentCount: Object.values(state.studentsByUserId).filter(
          (stu) => stu.institutionId === institution.id && !stu.anonymizedAt
        ).length,
      };
    });
}

export function createInstitutionTenant(
  actor: StaffAccountPublic,
  input: {
    name: string;
    shortCode: string;
    domain: string;
    country: string;
    academicYear: string;
    institutionType?: InstitutionType;
    termStructure?: AcademicTermStructure;
    minorPrivacyMode?: boolean;
    ssoGoogleEnabled?: boolean;
    parentPortalEnabled?: boolean;
  }
): { ok: true; institution: InstitutionRecord } | { ok: false; status: number; error: string } {
  if (!canManageInstitutions(actor)) {
    return {
      ok: false,
      status: 403,
      error: 'Only a Platform Administrator can provision new university or school tenants.',
    };
  }
  const { institutions } = ensureRbacCollections();
  const cleanName = input.name.trim();
  const cleanCode = input.shortCode.trim().toUpperCase();
  const cleanDomain = input.domain.trim().toLowerCase();
  if (!cleanName || !cleanCode || !cleanDomain) {
    return {
      ok: false,
      status: 400,
      error: 'Institution name, short code, and domain are required.',
    };
  }
  const dupCode = Object.values(institutions).find(
    (i) => i.shortCode.toUpperCase() === cleanCode
  );
  if (dupCode) {
    return {
      ok: false,
      status: 409,
      error: `Institution short code "${cleanCode}" is already in use.`,
    };
  }

  const instType: InstitutionType = input.institutionType === 'school' ? 'school' : 'university';
  const now = new Date().toISOString();
  const id = `inst-${cleanCode.toLowerCase().replace(/[^a-z0-9]/g, '')}-${crypto.randomBytes(2).toString('hex')}`;
  const inst: InstitutionRecord = {
    id,
    name: cleanName,
    shortCode: cleanCode,
    domain: cleanDomain,
    country: (input.country || 'Lebanon').trim(),
    academicYear: (input.academicYear || '2026–2027').trim(),
    institutionType: instType,
    termStructure:
      input.termStructure || (instType === 'school' ? 'trimester_36w' : 'semester_15w'),
    minorPrivacyMode: input.minorPrivacyMode ?? instType === 'school',
    ssoGoogleEnabled: input.ssoGoogleEnabled ?? true,
    parentPortalEnabled: input.parentPortalEnabled ?? instType === 'school',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  institutions[id] = inst;
  appendAdminAudit({
    institutionId: id,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'institution_created',
    targetLabel: `${inst.name} (${inst.shortCode})`,
    summary: `Provisioned ${instType} tenant "${inst.name}" (${inst.domain}).`,
  });
  persistAcademicState();
  return { ok: true, institution: inst };
}

export function updateInstitutionTenant(
  actor: StaffAccountPublic,
  institutionId: string,
  patch: {
    name?: string;
    shortCode?: string;
    domain?: string;
    country?: string;
    academicYear?: string;
    institutionType?: InstitutionType;
    termStructure?: AcademicTermStructure;
    minorPrivacyMode?: boolean;
    ssoGoogleEnabled?: boolean;
    parentPortalEnabled?: boolean;
    status?: 'active' | 'suspended';
  }
): { ok: true; institution: InstitutionRecord } | { ok: false; status: number; error: string } {
  if (patch.status !== undefined && !canManageInstitutions(actor)) {
    return {
      ok: false,
      status: 403,
      error: 'Only a Platform Administrator can change tenant active or suspended status.',
    };
  }
  if (!canManageInstitutionTenant(actor, institutionId)) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: You do not have administrative authority for this institution.',
    };
  }

  const { state, institutions } = ensureRbacCollections();
  const inst = institutions[institutionId];
  if (!inst) {
    return { ok: false, status: 404, error: 'Institution not found.' };
  }

  if (patch.shortCode !== undefined) {
    const cleanCode = patch.shortCode.trim().toUpperCase();
    if (!cleanCode) return { ok: false, status: 400, error: 'Short code cannot be empty.' };
    const dup = Object.values(institutions).find(
      (i) => i.id !== inst.id && i.shortCode.toUpperCase() === cleanCode
    );
    if (dup) {
      return { ok: false, status: 409, error: `Short code "${cleanCode}" is already used.` };
    }
    inst.shortCode = cleanCode;
  }

  const prevStatus = inst.status;
  if (patch.name && patch.name.trim()) {
    inst.name = patch.name.trim();
    for (const c of Object.values(state.courses)) {
      if (c.institutionId === inst.id) {
        c.institutionName = inst.name;
      }
    }
  }
  if (patch.domain && patch.domain.trim()) inst.domain = patch.domain.trim().toLowerCase();
  if (patch.country && patch.country.trim()) inst.country = patch.country.trim();
  if (patch.academicYear && patch.academicYear.trim()) inst.academicYear = patch.academicYear.trim();
  if (patch.institutionType === 'university' || patch.institutionType === 'school') {
    inst.institutionType = patch.institutionType;
    for (const c of Object.values(state.courses)) {
      if (c.institutionId === inst.id) {
        c.institutionType = patch.institutionType;
      }
    }
  }
  if (
    patch.termStructure === 'semester_15w' ||
    patch.termStructure === 'trimester_36w' ||
    patch.termStructure === 'quarter_36w'
  ) {
    inst.termStructure = patch.termStructure;
  }
  if (typeof patch.minorPrivacyMode === 'boolean') inst.minorPrivacyMode = patch.minorPrivacyMode;
  if (typeof patch.ssoGoogleEnabled === 'boolean') inst.ssoGoogleEnabled = patch.ssoGoogleEnabled;
  if (typeof patch.parentPortalEnabled === 'boolean') {
    inst.parentPortalEnabled = patch.parentPortalEnabled;
  }
  if (patch.status === 'active' || patch.status === 'suspended') {
    inst.status = patch.status;
  }
  inst.updatedAt = new Date().toISOString();

  appendAdminAudit({
    institutionId: inst.id,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action:
      patch.status && patch.status !== prevStatus
        ? 'institution_status_changed'
        : 'institution_updated',
    targetLabel: `${inst.name} (${inst.shortCode})`,
    summary:
      patch.status && patch.status !== prevStatus
        ? `Changed institution "${inst.name}" status to ${inst.status}.`
        : `Updated institution profile settings for "${inst.name}".`,
  });
  persistAcademicState();
  return { ok: true, institution: inst };
}

export function setInstitutionTenantStatus(
  actor: StaffAccountPublic,
  institutionId: string,
  status: 'active' | 'suspended'
): { ok: true; institution: InstitutionRecord } | { ok: false; status: number; error: string } {
  return updateInstitutionTenant(actor, institutionId, { status });
}

// =========================================================================
// INSTITUTION WORKSPACE & CROSS-COURSE ANALYTICS OVERVIEW
// =========================================================================
export function getInstitutionAdminWorkspace(
  actor: StaffAccountPublic,
  institutionId: string
):
  | {
      ok: true;
      readOnly: boolean;
      institution: InstitutionRecord;
      staff: Array<StaffAccountPublic & { ownedCoursesCount: number }>;
      courses: Array<{
        id: string;
        courseCode: string;
        courseTitle: string;
        academicTerm: string;
        section: string;
        department: string;
        gradeLevel?: string;
        archived: boolean;
        ownerId: string;
        ownerName: string;
        ownerStatus: 'active' | 'suspended' | 'unassigned';
        collaborators: CourseCollaborator[];
        activeStudentsCount: number;
        assessmentsCount: number;
        updatedAt: string;
      }>;
      students: Array<{
        userId: string;
        studentId: string;
        firstName: string;
        lastName: string;
        email?: string;
        gradeLevel?: string;
        homeroom?: string;
        guardianName?: string;
        guardianEmail?: string;
        hasParentPortalAccess: boolean;
        accountStatus: StudentLifecycleStatus;
        anonymizedAt?: string | null;
        hasConfiguredPassword: boolean;
        mustChangePassword: boolean;
        enrolledCoursesCount: number;
      }>;
      parentGuardians: ParentGuardianPublic[];
      auditLogs: AdminAuditEntry[];
    }
  | { ok: false; status: number; error: string } {
  if (!canViewInstitutionAnalytics(actor, institutionId)) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: You do not have administrative or dean oversight access to this institution.',
    };
  }
  const {
    state,
    institutions,
    staffAccounts,
    studentCredentials,
    parentGuardians,
    adminAuditLogs,
  } = ensureRbacCollections();
  const institution = institutions[institutionId];
  if (!institution) {
    return { ok: false, status: 404, error: 'Institution not found.' };
  }

  const isReadOnlyDean = !canManageInstitutionTenant(actor, institutionId);
  const redactMinorPiiForDean = Boolean(isReadOnlyDean && institution.minorPrivacyMode);

  const instCourses = Object.values(state.courses).filter((c) => c.institutionId === institutionId);

  const staff = Object.values(staffAccounts)
    .filter((s) => s.institutionId === institutionId && s.role !== 'platform_admin')
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map((s) => ({
      ...toPublicStaffAccount(s),
      ownedCoursesCount: instCourses.filter((c) => c.ownerId === s.id && !c.archived).length,
    }));

  const courses = instCourses
    .sort((a, b) => a.courseCode.localeCompare(b.courseCode))
    .map((c) => {
      const owner = staffAccounts[c.ownerId];
      const ownerStatus: 'active' | 'suspended' | 'unassigned' = !owner
        ? 'unassigned'
        : owner.status === 'suspended'
          ? 'suspended'
          : 'active';
      const activeStudentsCount = state.enrolments.filter(
        (e) => e.courseId === c.id && e.status === 'active'
      ).length;
      const assessmentsCount = Object.values(state.assessments).filter(
        (a) => a.courseId === c.id
      ).length;
      return {
        id: c.id,
        courseCode: c.courseCode,
        courseTitle: c.courseTitle,
        academicTerm: c.academicTerm,
        section: c.section,
        department: c.department,
        ...(c.gradeLevel ? { gradeLevel: c.gradeLevel } : {}),
        archived: Boolean(c.archived),
        ownerId: c.ownerId,
        ownerName: owner ? owner.fullName : c.ownerName,
        ownerStatus,
        collaborators: c.collaborators ?? [],
        activeStudentsCount,
        assessmentsCount,
        updatedAt: c.updatedAt,
      };
    });

  const students = Object.values(state.studentsByUserId)
    .filter((stu) => stu.institutionId === institutionId)
    .sort((a, b) => a.studentId.localeCompare(b.studentId))
    .map((stu) => ({
      userId: stu.userId,
      studentId: stu.studentId,
      firstName: stu.firstName,
      lastName: redactMinorPiiForDean ? `${stu.lastName.slice(0, 1)}.` : stu.lastName,
      email: redactMinorPiiForDean ? undefined : stu.email,
      gradeLevel: stu.gradeLevel,
      homeroom: stu.homeroom,
      guardianName: redactMinorPiiForDean ? undefined : stu.guardianName,
      guardianEmail: redactMinorPiiForDean ? undefined : stu.guardianEmail,
      hasParentPortalAccess: Boolean(stu.hasParentPortalAccess),
      accountStatus: (stu.accountStatus ?? 'active') as StudentLifecycleStatus,
      anonymizedAt: stu.anonymizedAt ?? null,
      hasConfiguredPassword: Boolean(studentCredentials[stu.userId]),
      mustChangePassword: Boolean(stu.mustChangePassword),
      enrolledCoursesCount: state.enrolments.filter(
        (e) => e.studentUserId === stu.userId && e.status === 'active'
      ).length,
    }));

  const guardians = isReadOnlyDean
    ? []
    : Object.values(parentGuardians)
        .filter((pg) => pg.institutionId === institutionId)
        .map(toPublicParentGuardian);

  const auditLogs = adminAuditLogs
    .filter((l) => l.institutionId === institutionId)
    .slice(0, 200);

  return {
    ok: true,
    readOnly: isReadOnlyDean,
    institution,
    staff,
    courses,
    students,
    parentGuardians: guardians,
    auditLogs,
  };
}

export function getInstitutionalAnalyticsOverview(
  actor: StaffAccountPublic,
  institutionId: string
):
  | { ok: true; analytics: InstitutionalAnalyticsOverview }
  | { ok: false; status: number; error: string } {
  if (!canViewInstitutionAnalytics(actor, institutionId)) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: You do not have permission to view analytics for this institution.',
    };
  }
  const { state, institutions, staffAccounts } = ensureRbacCollections();
  const institution = institutions[institutionId];
  if (!institution) {
    return { ok: false, status: 404, error: 'Institution not found.' };
  }

  const instCourses = Object.values(state.courses).filter(
    (c) => c.institutionId === institutionId && !c.archived
  );

  let coursesWithApprovedSyllabus = 0;
  let coursesWithAlignedAssessments = 0;
  let coursesWithPublishedGrades = 0;

  const courseRollups: InstitutionalCourseRollup[] = [];
  const ploRollupMap = new Map<
    string,
    {
      displayCode: string;
      groupName: string;
      officialWording: string;
      courseIds: Set<string>;
      assessedClosCount: number;
      attainmentValues: number[];
    }
  >();

  for (const c of instCourses) {
    const syllabusApproved = (c.syllabusVersions || []).some(
      (v) => v.version === c.activeSyllabusVersion && v.status === 'approved'
    );
    if (syllabusApproved) coursesWithApprovedSyllabus += 1;

    const cAssessments = Object.values(state.assessments).filter((a) => a.courseId === c.id);
    const hasAlignedItem = cAssessments.some((a) =>
      a.items.some((it) =>
        it.outcomeMappings.some((m) => m.approvalStatus === 'professor_approved')
      )
    );
    if (hasAlignedItem) coursesWithAlignedAssessments += 1;

    const pubCount = cAssessments.filter((a) => a.releaseStatus === 'published').length;
    const draftCount = cAssessments.length - pubCount;
    if (pubCount > 0) coursesWithPublishedGrades += 1;

    const snap = getCourseAnalytics(c.id, true);
    const cloList = snap?.cloSummaries ?? [];
    const assessedClos = cloList.filter((cs) => cs.eligibleAssessedCount > 0);
    const closMeetingTarget = cloList.filter(
      (cs) => cs.statusCode === 'target_met_latest' || cs.statusCode === 'cumulative_target_met'
    ).length;
    const closBelowTarget = cloList.filter((cs) => cs.statusCode === 'below_target').length;

    const cloPercents = assessedClos
      .map((cs) => cs.latestCohortAttainmentPercent ?? cs.averageLatestScorePercent)
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
    const avgCloPercent =
      cloPercents.length > 0
        ? Math.round((cloPercents.reduce((s, v) => s + v, 0) / cloPercents.length) * 10) / 10
        : null;

    const owner = staffAccounts[c.ownerId];
    courseRollups.push({
      courseId: c.id,
      courseCode: c.courseCode,
      courseTitle: c.courseTitle,
      section: c.section,
      academicTerm: c.academicTerm,
      ...(c.gradeLevel ? { gradeLevel: c.gradeLevel } : {}),
      ownerId: c.ownerId,
      ownerName: owner ? owner.fullName : c.ownerName,
      collaboratorCount: c.collaborators?.length ?? 0,
      activeStudents: snap?.activeEnrolledCount ?? 0,
      totalClos: c.clos.length,
      assessedClos: assessedClos.length,
      closMeetingTarget,
      closBelowTarget,
      publishedAssessmentsCount: pubCount,
      draftAssessmentsCount: draftCount,
      averageLatestCloPercent: avgCloPercent,
      syllabusApproved,
    });

    for (const po of snap?.programmeOutcomeContributions ?? []) {
      const key = `${po.groupName.trim().toLowerCase()}::${po.displayCode.trim().toUpperCase()}`;
      let agg = ploRollupMap.get(key);
      if (!agg) {
        agg = {
          displayCode: po.displayCode,
          groupName: po.groupName,
          officialWording: po.officialWording,
          courseIds: new Set(),
          assessedClosCount: 0,
          attainmentValues: [],
        };
        ploRollupMap.set(key, agg);
      }
      if (po.linkedCloIds.length > 0) {
        agg.courseIds.add(c.id);
      }
      agg.assessedClosCount += po.assessedLinkedCloCount;
      for (const lcs of po.linkedCloSummaries) {
        if (
          typeof lcs.latestCohortAttainmentPercent === 'number' &&
          Number.isFinite(lcs.latestCohortAttainmentPercent)
        ) {
          agg.attainmentValues.push(lcs.latestCohortAttainmentPercent);
        }
      }
    }
  }

  courseRollups.sort((a, b) => a.courseCode.localeCompare(b.courseCode));

  const programmeOutcomeRollups: InstitutionalOutcomeRollup[] = Array.from(ploRollupMap.values())
    .map((entry) => ({
      displayCode: entry.displayCode,
      groupName: entry.groupName,
      officialWording: entry.officialWording,
      contributingCoursesCount: entry.courseIds.size,
      assessedClosCount: entry.assessedClosCount,
      averageCohortAttainmentPercent:
        entry.attainmentValues.length > 0
          ? Math.round(
              (entry.attainmentValues.reduce((s, v) => s + v, 0) / entry.attainmentValues.length) *
                10
            ) / 10
          : null,
    }))
    .sort(
      (a, b) =>
        a.groupName.localeCompare(b.groupName) || a.displayCode.localeCompare(b.displayCode)
    );

  const totalActiveStudents = Object.values(state.studentsByUserId).filter(
    (s) =>
      s.institutionId === institutionId &&
      !s.anonymizedAt &&
      (s.accountStatus ?? 'active') === 'active'
  ).length;

  return {
    ok: true,
    analytics: {
      institution,
      totalCourses: instCourses.length,
      coursesWithApprovedSyllabus,
      coursesWithAlignedAssessments,
      coursesWithPublishedGrades,
      totalActiveStudents,
      courseRollups,
      programmeOutcomeRollups,
    },
  };
}

// =========================================================================
// STAFF ACCOUNT PROVISIONING & BULK IMPORT
// =========================================================================
function defaultTitleForRole(role: StaffRole, instType?: InstitutionType): string {
  if (role === 'platform_admin') return 'Platform Administrator';
  if (role === 'institution_admin') return 'IT Administrator';
  if (role === 'academic_dean') {
    return instType === 'school' ? 'Principal / Curriculum Coordinator' : 'Academic Dean';
  }
  return instType === 'school' ? 'Teacher' : 'Professor';
}

export function createStaffAccountByAdmin(
  actor: StaffAccountPublic,
  input: {
    institutionId: string;
    role: StaffRole;
    fullName: string;
    email: string;
    title?: string;
    department?: string;
    temporaryPassword: string;
    mustChangePassword?: boolean;
  }
): { ok: true; account: StaffAccountPublic } | { ok: false; status: number; error: string } {
  const perm = canCreateStaffWithRole(actor, input.role, input.institutionId);
  if (!perm.allowed) {
    return { ok: false, status: 403, error: perm.reason || 'Forbidden.' };
  }

  const { institutions, staffAccounts, staffCredentials } = ensureRbacCollections();
  const inst = institutions[input.institutionId];
  if (!inst) {
    return { ok: false, status: 404, error: 'Target institution does not exist.' };
  }

  const cleanEmail = normalizeEmail(input.email);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, status: 400, error: 'A valid institutional email address is required.' };
  }
  const duplicate = Object.values(staffAccounts).find((s) => s.email === cleanEmail);
  if (duplicate) {
    return {
      ok: false,
      status: 409,
      error: `An account with email "${cleanEmail}" already exists.`,
    };
  }

  const pwCheck = validatePasswordStrength(input.temporaryPassword);
  if (!pwCheck.valid) {
    return { ok: false, status: 400, error: pwCheck.reason || 'Weak temporary password.' };
  }

  const now = new Date().toISOString();
  const prefix =
    input.role === 'institution_admin'
      ? 'staff-it'
      : input.role === 'academic_dean'
        ? 'staff-dean'
        : input.role === 'platform_admin'
          ? 'staff-plat'
          : 'staff-prof';
  const id = `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
  const created: StaffAccountInternal = {
    id,
    email: cleanEmail,
    fullName: input.fullName.trim(),
    title: (input.title || defaultTitleForRole(input.role, inst.institutionType)).trim(),
    department: (input.department || '').trim(),
    role: input.role,
    institutionId: inst.id,
    status: 'active',
    mustChangePassword: input.mustChangePassword ?? true,
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  };

  staffAccounts[id] = created;
  staffCredentials[id] = hashPassword(input.temporaryPassword);

  appendAdminAudit({
    institutionId: inst.id,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'staff_created',
    targetLabel: `${created.fullName} (${created.email})`,
    summary: `Provisioned ${created.role} account for ${created.fullName} (${created.email}).`,
  });

  persistAcademicState();
  return { ok: true, account: toPublicStaffAccount(created) };
}

export function bulkCreateStaffByAdmin(
  actor: StaffAccountPublic,
  institutionId: string,
  rows: Array<{
    role?: StaffRole;
    fullName: string;
    email: string;
    title?: string;
    department?: string;
    temporaryPassword?: string;
  }>
):
  | {
      ok: true;
      created: Array<{ staff: StaffAccountPublic; temporaryPassword: string }>;
      skipped: Array<{ email: string; reason: string }>;
    }
  | { ok: false; status: number; error: string } {
  if (!canManageInstitutionTenant(actor, institutionId)) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: Only IT Administrators can bulk provision staff accounts.',
    };
  }
  const { institutions, staffAccounts, staffCredentials } = ensureRbacCollections();
  const inst = institutions[institutionId];
  if (!inst) {
    return { ok: false, status: 404, error: 'Target institution does not exist.' };
  }

  return withTransaction(() => {
    const created: Array<{ staff: StaffAccountPublic; temporaryPassword: string }> = [];
    const skipped: Array<{ email: string; reason: string }> = [];
    const now = new Date().toISOString();

    for (const row of rows) {
      const cleanEmail = normalizeEmail(row.email || '');
      const fullName = String(row.fullName || '').trim();
      const role: StaffRole = row.role || 'professor';

      if (!cleanEmail || !cleanEmail.includes('@')) {
        skipped.push({ email: row.email || '(missing)', reason: 'Invalid email address.' });
        continue;
      }
      if (!fullName) {
        skipped.push({ email: cleanEmail, reason: 'Missing full name.' });
        continue;
      }
      const perm = canCreateStaffWithRole(actor, role, institutionId);
      if (!perm.allowed) {
        skipped.push({ email: cleanEmail, reason: perm.reason || 'Role not permitted.' });
        continue;
      }
      if (Object.values(staffAccounts).some((s) => s.email === cleanEmail)) {
        skipped.push({ email: cleanEmail, reason: 'Account already exists.' });
        continue;
      }

      const tempPw = row.temporaryPassword?.trim() || generateReadableTempPassword();
      const pwCheck = validatePasswordStrength(tempPw);
      if (!pwCheck.valid) {
        skipped.push({ email: cleanEmail, reason: pwCheck.reason || 'Weak temporary password.' });
        continue;
      }

      const prefix =
        role === 'institution_admin'
          ? 'staff-it'
          : role === 'academic_dean'
            ? 'staff-dean'
            : 'staff-prof';
      const id = `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
      const acc: StaffAccountInternal = {
        id,
        email: cleanEmail,
        fullName,
        title: (row.title || defaultTitleForRole(role, inst.institutionType)).trim(),
        department: (row.department || '').trim(),
        role,
        institutionId: inst.id,
        status: 'active',
        mustChangePassword: true,
        tokenVersion: 1,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: null,
      };
      staffAccounts[id] = acc;
      staffCredentials[id] = hashPassword(tempPw);
      created.push({ staff: toPublicStaffAccount(acc), temporaryPassword: tempPw });
    }

    if (created.length > 0) {
      appendAdminAudit({
        institutionId: inst.id,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'staff_bulk_imported',
        targetLabel: `${created.length} staff account(s)`,
        summary: `Bulk provisioned ${created.length} staff account(s) (${skipped.length} skipped).`,
      });
      persistAcademicState();
    }

    return { ok: true as const, created, skipped };
  });
}

export function updateStaffAccountByAdmin(
  actor: StaffAccountPublic,
  targetStaffId: string,
  patch: {
    fullName?: string;
    title?: string;
    department?: string;
    role?: StaffRole;
    status?: AccountStatus;
  }
): { ok: true; account: StaffAccountPublic } | { ok: false; status: number; error: string } {
  const { state, staffAccounts } = ensureRbacCollections();
  const target = staffAccounts[targetStaffId];
  if (!target) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  const perm = canMutateTargetStaff(actor, target, 'update');
  if (!perm.allowed) {
    return { ok: false, status: 403, error: perm.reason || 'Forbidden.' };
  }
  if (patch.status === 'suspended' && actor.id === target.id) {
    return { ok: false, status: 400, error: 'You cannot suspend your own active account.' };
  }
  if (patch.role && patch.role !== target.role) {
    const rolePerm = canCreateStaffWithRole(actor, patch.role, target.institutionId);
    if (!rolePerm.allowed) {
      return { ok: false, status: 403, error: rolePerm.reason || 'Role change forbidden.' };
    }
    if (actor.id === target.id) {
      return { ok: false, status: 400, error: 'You cannot demote your own active account.' };
    }
    target.role = patch.role;
    target.tokenVersion += 1;
  }

  const prevStatus = target.status;
  if (patch.fullName && patch.fullName.trim()) {
    target.fullName = patch.fullName.trim();
    for (const c of Object.values(state.courses)) {
      if (c.ownerId === target.id) {
        c.ownerName = target.fullName;
      }
      if (c.collaborators) {
        for (const col of c.collaborators) {
          if (col.staffId === target.id) col.fullName = target.fullName;
        }
      }
    }
  }
  if (patch.title !== undefined) target.title = patch.title.trim();
  if (patch.department !== undefined) target.department = patch.department.trim();
  if (patch.status && (patch.status === 'active' || patch.status === 'suspended')) {
    target.status = patch.status;
    if (patch.status !== prevStatus) {
      target.tokenVersion += 1;
    }
  }
  target.updatedAt = new Date().toISOString();

  appendAdminAudit({
    institutionId: target.institutionId,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: patch.status && patch.status !== prevStatus ? 'staff_status_changed' : 'staff_updated',
    targetLabel: `${target.fullName} (${target.email})`,
    summary:
      patch.status && patch.status !== prevStatus
        ? `Changed account status for ${target.fullName} (${target.email}) to ${target.status}.`
        : `Updated profile details for ${target.fullName} (${target.email}).`,
  });

  persistAcademicState();
  return { ok: true, account: toPublicStaffAccount(target) };
}

export function resetStaffPasswordByAdmin(
  actor: StaffAccountPublic,
  targetStaffId: string,
  temporaryPassword: string,
  mustChangePassword = true
): { ok: true; account: StaffAccountPublic } | { ok: false; status: number; error: string } {
  const { staffAccounts, staffCredentials } = ensureRbacCollections();
  const target = staffAccounts[targetStaffId];
  if (!target) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  const perm = canMutateTargetStaff(actor, target, 'reset_password');
  if (!perm.allowed) {
    return { ok: false, status: 403, error: perm.reason || 'Forbidden.' };
  }
  const pwCheck = validatePasswordStrength(temporaryPassword);
  if (!pwCheck.valid) {
    return { ok: false, status: 400, error: pwCheck.reason || 'Weak temporary password.' };
  }

  staffCredentials[target.id] = hashPassword(temporaryPassword);
  target.mustChangePassword = mustChangePassword;
  target.tokenVersion += 1;
  target.updatedAt = new Date().toISOString();

  appendAdminAudit({
    institutionId: target.institutionId,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'staff_password_reset',
    targetLabel: `${target.fullName} (${target.email})`,
    summary: `Issued new temporary password for ${target.fullName} (${target.email}) and revoked prior sessions.`,
  });

  persistAcademicState();
  return { ok: true, account: toPublicStaffAccount(target) };
}

export function reassignCourseByAdmin(
  actor: StaffAccountPublic,
  courseId: string,
  newProfessorId: string
):
  | { ok: true; courseId: string; newOwnerName: string; reassignedSessionsCount: number }
  | { ok: false; status: number; error: string } {
  const { state, staffAccounts } = ensureRbacCollections();
  const course = state.courses[courseId];
  if (!course) {
    return { ok: false, status: 404, error: 'Course not found.' };
  }
  const targetProf = staffAccounts[newProfessorId];
  const check = validateCourseReassignment(actor, course.institutionId, targetProf);
  if (!check.valid || !targetProf) {
    return { ok: false, status: 400, error: check.reason || 'Invalid replacement educator.' };
  }

  return withTransaction(() => {
    const prevOwnerName = course.ownerName;
    course.ownerId = targetProf.id;
    course.ownerName = targetProf.fullName;
    if (course.collaborators) {
      course.collaborators = course.collaborators.filter((c) => c.staffId !== targetProf.id);
    }
    course.updatedAt = new Date().toISOString();

    // Also reassign all linked live classroom sessions in classroomStore!
    const reassignedSessionsCount = reassignCourseLiveSessions(
      course.id,
      course.linkedLiveSessionIds || [],
      targetProf.id,
      targetProf.fullName
    );

    appendAuditLog({
      courseId: course.id,
      category: 'policy',
      actorUid: actor.id,
      actorName: `${actor.fullName} (IT Admin)`,
      summary: `Reassigned course ownership from ${prevOwnerName} to ${targetProf.fullName}.`,
    });

    appendAdminAudit({
      institutionId: course.institutionId,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'course_reassigned',
      targetLabel: `${course.courseCode} — ${course.courseTitle}`,
      summary: `Reassigned ${course.courseCode} (and ${reassignedSessionsCount} linked live session(s)) from ${prevOwnerName} to ${targetProf.fullName} (${targetProf.email}).`,
    });

    persistAcademicState();
    return {
      ok: true as const,
      courseId: course.id,
      newOwnerName: targetProf.fullName,
      reassignedSessionsCount,
    };
  });
}

export function manageCourseCollaboratorByAdmin(
  actor: StaffAccountPublic,
  courseId: string,
  action: 'add' | 'remove',
  targetStaffIdOrEmail: string,
  role: CourseCollaboratorRole = 'co_teacher'
):
  | { ok: true; collaborators: CourseCollaborator[] }
  | { ok: false; status: number; error: string } {
  const { state, staffAccounts } = ensureRbacCollections();
  const course = state.courses[courseId];
  if (!course) return { ok: false, status: 404, error: 'Course not found.' };
  if (!canManageInstitutionTenant(actor, course.institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }

  const now = new Date().toISOString();
  if (action === 'remove') {
    course.collaborators = (course.collaborators || []).filter(
      (c) => c.staffId !== targetStaffIdOrEmail
    );
    course.updatedAt = now;
    appendAdminAudit({
      institutionId: course.institutionId,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'course_collaborator_updated',
      targetLabel: `${course.courseCode} — ${course.courseTitle}`,
      summary: `Removed collaborator (${targetStaffIdOrEmail}) from ${course.courseCode}.`,
    });
    persistAcademicState();
    return { ok: true, collaborators: course.collaborators };
  }

  const needle = targetStaffIdOrEmail.trim();
  const target =
    staffAccounts[needle] ||
    Object.values(staffAccounts).find(
      (s) => s.email === normalizeEmail(needle) && s.institutionId === course.institutionId
    );
  if (!target || target.institutionId !== course.institutionId || target.status !== 'active') {
    return {
      ok: false,
      status: 404,
      error: 'Active staff account was not found in this institution.',
    };
  }
  if (target.id === course.ownerId) {
    return {
      ok: false,
      status: 400,
      error: `${target.fullName} is already the primary course owner.`,
    };
  }

  const next = [...(course.collaborators || [])].filter((c) => c.staffId !== target.id);
  next.push({
    staffId: target.id,
    fullName: target.fullName,
    email: target.email,
    role,
    addedAt: now,
  });
  course.collaborators = next;
  course.updatedAt = now;

  appendAdminAudit({
    institutionId: course.institutionId,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'course_collaborator_updated',
    targetLabel: `${course.courseCode} — ${course.courseTitle}`,
    summary: `Added ${target.fullName} (${role}) as collaborator on ${course.courseCode}.`,
  });
  persistAcademicState();
  return { ok: true, collaborators: next };
}

export function setCourseArchivedByAdmin(
  actor: StaffAccountPublic,
  courseId: string,
  archived: boolean
): { ok: true; course: typeof getAcademicStateInternal extends () => infer S ? S extends { courses: Record<string, infer C> } ? C : never : never } | { ok: false; status: number; error: string } {
  const { state } = ensureRbacCollections();
  const course = state.courses[courseId];
  if (!course) return { ok: false, status: 404, error: 'Course not found.' };
  if (!canManageInstitutionTenant(actor, course.institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }
  course.archived = archived;
  course.updatedAt = new Date().toISOString();

  appendAdminAudit({
    institutionId: course.institutionId,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'course_archived',
    targetLabel: `${course.courseCode} — ${course.courseTitle}`,
    summary: `${archived ? 'Archived' : 'Unarchived'} course ${course.courseCode}.`,
  });
  persistAcademicState();
  return { ok: true, course };
}

export function deleteStaffAccountByAdmin(
  actor: StaffAccountPublic,
  targetStaffId: string,
  options?: {
    reassignCoursesToProfessorId?: string | null;
    allowUnassignedCourses?: boolean;
  }
):
  | { ok: true; reassignedCoursesCount: number; unassignedCoursesCount: number }
  | { ok: false; status: number; error: string } {
  const { state, staffAccounts, staffCredentials } = ensureRbacCollections();
  const target = staffAccounts[targetStaffId];
  if (!target) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  const perm = canMutateTargetStaff(actor, target, 'delete');
  if (!perm.allowed) {
    return { ok: false, status: 403, error: perm.reason || 'Forbidden.' };
  }

  const ownedCourses = Object.values(state.courses).filter((c) => c.ownerId === target.id);
  let reassignedCoursesCount = 0;
  let unassignedCoursesCount = 0;

  if (ownedCourses.length > 0) {
    if (options?.reassignCoursesToProfessorId) {
      const replacement = staffAccounts[options.reassignCoursesToProfessorId];
      if (!replacement || replacement.id === target.id) {
        return {
          ok: false,
          status: 400,
          error: 'Choose a different active replacement educator.',
        };
      }
      for (const course of ownedCourses) {
        const check = validateCourseReassignment(actor, course.institutionId, replacement);
        if (!check.valid) {
          return { ok: false, status: 400, error: check.reason || 'Cannot reassign course.' };
        }
      }
    } else if (!options?.allowUnassignedCourses) {
      return {
        ok: false,
        status: 400,
        error: `${target.fullName} currently owns ${ownedCourses.length} course(s). Choose a replacement educator to transfer them or confirm placing them in unassigned IT custody.`,
      };
    }
  }

  return withTransaction(() => {
    const now = new Date().toISOString();

    // Remove departing staff from all course collaborator lists
    for (const c of Object.values(state.courses)) {
      if (c.collaborators?.some((col) => col.staffId === target.id)) {
        c.collaborators = c.collaborators.filter((col) => col.staffId !== target.id);
        c.updatedAt = now;
      }
    }

    if (ownedCourses.length > 0 && options?.reassignCoursesToProfessorId) {
      const replacement = staffAccounts[options.reassignCoursesToProfessorId]!;
      for (const course of ownedCourses) {
        course.ownerId = replacement.id;
        course.ownerName = replacement.fullName;
        course.collaborators = (course.collaborators || []).filter(
          (col) => col.staffId !== replacement.id
        );
        course.updatedAt = now;
        reassignedCoursesCount += 1;
        reassignCourseLiveSessions(
          course.id,
          course.linkedLiveSessionIds || [],
          replacement.id,
          replacement.fullName
        );
        appendAuditLog({
          courseId: course.id,
          category: 'policy',
          actorUid: actor.id,
          actorName: `${actor.fullName} (IT Admin)`,
          summary: `Transferred course ownership from departing faculty ${target.fullName} to ${replacement.fullName}.`,
        });
      }
      reassignTeacherSessions(target.id, replacement.id, replacement.fullName);
    } else {
      for (const course of ownedCourses) {
        course.ownerId = 'unassigned';
        course.ownerName = 'Unassigned (IT Custody)';
        course.updatedAt = now;
        unassignedCoursesCount += 1;
        reassignCourseLiveSessions(
          course.id,
          course.linkedLiveSessionIds || [],
          'unassigned',
          'Unassigned (IT Custody)'
        );
      }
      reassignTeacherSessions(target.id, 'unassigned', 'Unassigned (IT Custody)');
    }

    delete staffAccounts[target.id];
    delete staffCredentials[target.id];

    appendAdminAudit({
      institutionId: target.institutionId,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'staff_deleted',
      targetLabel: `${target.fullName} (${target.email})`,
      summary: `Deleted ${target.role} account ${target.fullName} (${target.email}). Reassigned ${reassignedCoursesCount} course(s); unassigned ${unassignedCoursesCount} course(s).`,
    });

    persistAcademicState();
    return { ok: true as const, reassignedCoursesCount, unassignedCoursesCount };
  });
}

// =========================================================================
// STUDENT DIRECTORY, BULK PROVISIONING, LIFECYCLE, GDPR & PARENT ACCESS
// =========================================================================
export function createOrUpdateStudentByAdmin(
  actor: StaffAccountPublic,
  institutionId: string,
  input: {
    studentId: string;
    firstName: string;
    lastName: string;
    email?: string;
    gradeLevel?: string;
    homeroom?: string;
    guardianName?: string;
    guardianEmail?: string;
    temporaryPassword: string;
    mustChangePassword?: boolean;
  }
): { ok: true; userId: string; studentId: string } | { ok: false; status: number; error: string } {
  if (!canManageInstitutionTenant(actor, institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }
  const pwCheck = validatePasswordStrength(input.temporaryPassword);
  if (!pwCheck.valid) {
    return { ok: false, status: 400, error: pwCheck.reason || 'Invalid temporary password.' };
  }
  const cleanSid = input.studentId.trim();
  if (!cleanSid || !input.firstName.trim() || !input.lastName.trim()) {
    return {
      ok: false,
      status: 400,
      error: 'Student ID, first name, and last name are required.',
    };
  }

  return withTransaction(() => {
    const { state, studentCredentials } = ensureRbacCollections();
    let stu = Object.values(state.studentsByUserId).find(
      (s) => s.institutionId === institutionId && s.studentId === cleanSid
    );

    if (!stu) {
      const userId = `stu-${institutionId.replace(/[^a-zA-Z0-9]/g, '')}-${cleanSid.replace(/[^a-zA-Z0-9]/g, '')}-${crypto.randomBytes(2).toString('hex')}`;
      stu = {
        userId,
        institutionId,
        studentId: cleanSid,
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        email: input.email?.trim() || undefined,
        gradeLevel: input.gradeLevel?.trim() || undefined,
        homeroom: input.homeroom?.trim() || undefined,
        guardianName: input.guardianName?.trim() || undefined,
        guardianEmail: input.guardianEmail?.trim() || undefined,
        accountStatus: 'active',
        mustChangePassword: input.mustChangePassword ?? true,
        tokenVersion: 1,
        hasConfiguredPassword: true,
        isSyntheticDemo: false,
      };
      state.studentsByUserId[userId] = stu;
    } else {
      stu.firstName = input.firstName.trim();
      stu.lastName = input.lastName.trim();
      if (input.email !== undefined) stu.email = input.email.trim() || undefined;
      if (input.gradeLevel !== undefined) stu.gradeLevel = input.gradeLevel.trim() || undefined;
      if (input.homeroom !== undefined) stu.homeroom = input.homeroom.trim() || undefined;
      if (input.guardianName !== undefined) stu.guardianName = input.guardianName.trim() || undefined;
      if (input.guardianEmail !== undefined) {
        stu.guardianEmail = input.guardianEmail.trim() || undefined;
      }
      stu.accountStatus = 'active';
      stu.anonymizedAt = null;
      stu.mustChangePassword = input.mustChangePassword ?? true;
      stu.hasConfiguredPassword = true;
      stu.tokenVersion = (stu.tokenVersion ?? 1) + 1;
    }

    studentCredentials[stu.userId] = hashPassword(input.temporaryPassword);

    appendAdminAudit({
      institutionId,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'student_created',
      targetLabel: `${stu.firstName} ${stu.lastName} (${stu.studentId})`,
      summary: `Provisioned student portal credentials for ${stu.firstName} ${stu.lastName} (ID ${stu.studentId}).`,
    });

    persistAcademicState();
    return { ok: true as const, userId: stu.userId, studentId: stu.studentId };
  });
}

export function bulkImportStudentsByAdmin(
  actor: StaffAccountPublic,
  institutionId: string,
  rows: Array<{
    studentId: string;
    firstName: string;
    lastName: string;
    email?: string;
    gradeLevel?: string;
    homeroom?: string;
    guardianName?: string;
    guardianEmail?: string;
    temporaryPassword?: string;
    courseId?: string;
    groupName?: string;
  }>,
  options?: { courseId?: string; generatePasswords?: boolean }
):
  | {
      ok: true;
      provisioned: Array<{
        userId: string;
        studentId: string;
        fullName: string;
        temporaryPassword?: string;
      }>;
      errors: Array<{ row: number; reason: string }>;
    }
  | { ok: false; status: number; error: string } {
  if (!canManageInstitutionTenant(actor, institutionId)) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: Only IT Administrators can bulk import students.',
    };
  }
  const { state, institutions, studentCredentials } = ensureRbacCollections();
  if (!institutions[institutionId]) {
    return { ok: false, status: 404, error: 'Institution not found.' };
  }

  return withTransaction(() => {
    const provisioned: Array<{
      userId: string;
      studentId: string;
      fullName: string;
      temporaryPassword?: string;
    }> = [];
    const errors: Array<{ row: number; reason: string }> = [];
    const shouldGeneratePw = options?.generatePasswords ?? true;
    const seenSids = new Set<string>();

    rows.forEach((r, idx) => {
      const rowNum = idx + 1;
      const cleanSid = String(r.studentId ?? '').trim();
      const firstName = String(r.firstName ?? '').trim();
      const lastName = String(r.lastName ?? '').trim();

      if (!cleanSid || !firstName || !lastName) {
        errors.push({ row: rowNum, reason: 'Missing studentId, firstName, or lastName.' });
        return;
      }
      if (seenSids.has(cleanSid)) {
        errors.push({ row: rowNum, reason: `Duplicate Student ID "${cleanSid}" in batch.` });
        return;
      }
      seenSids.add(cleanSid);

      let stu = Object.values(state.studentsByUserId).find(
        (s) => s.institutionId === institutionId && s.studentId === cleanSid
      );
      let issuedPw: string | undefined;

      if (!stu) {
        const userId = `stu-${institutionId.replace(/[^a-zA-Z0-9]/g, '')}-${cleanSid.replace(/[^a-zA-Z0-9]/g, '')}-${crypto.randomBytes(2).toString('hex')}`;
        const rawPw = r.temporaryPassword?.trim() || (shouldGeneratePw ? generateReadableTempPassword() : '');
        if (rawPw) {
          const pwCheck = validatePasswordStrength(rawPw);
          if (!pwCheck.valid) {
            errors.push({ row: rowNum, reason: pwCheck.reason || 'Weak temporary password.' });
            return;
          }
          issuedPw = rawPw;
        }
        stu = {
          userId,
          institutionId,
          studentId: cleanSid,
          firstName,
          lastName,
          email: r.email?.trim() || undefined,
          gradeLevel: r.gradeLevel?.trim() || undefined,
          homeroom: r.homeroom?.trim() || undefined,
          guardianName: r.guardianName?.trim() || undefined,
          guardianEmail: r.guardianEmail?.trim() || undefined,
          accountStatus: 'active',
          mustChangePassword: Boolean(issuedPw),
          tokenVersion: 1,
          hasConfiguredPassword: Boolean(issuedPw),
          isSyntheticDemo: false,
        };
        state.studentsByUserId[userId] = stu;
        if (issuedPw) {
          studentCredentials[userId] = hashPassword(issuedPw);
        }
      } else {
        stu.firstName = firstName;
        stu.lastName = lastName;
        if (r.email !== undefined && r.email.trim()) stu.email = r.email.trim();
        if (r.gradeLevel !== undefined && r.gradeLevel.trim()) stu.gradeLevel = r.gradeLevel.trim();
        if (r.homeroom !== undefined && r.homeroom.trim()) stu.homeroom = r.homeroom.trim();
        if (r.guardianName !== undefined && r.guardianName.trim()) {
          stu.guardianName = r.guardianName.trim();
        }
        if (r.guardianEmail !== undefined && r.guardianEmail.trim()) {
          stu.guardianEmail = r.guardianEmail.trim();
        }
        // Only provision initial password if student has no configured password yet
        if (!stu.hasConfiguredPassword && !studentCredentials[stu.userId]) {
          const rawPw =
            r.temporaryPassword?.trim() || (shouldGeneratePw ? generateReadableTempPassword() : '');
          if (rawPw && validatePasswordStrength(rawPw).valid) {
            issuedPw = rawPw;
            studentCredentials[stu.userId] = hashPassword(issuedPw);
            stu.hasConfiguredPassword = true;
            stu.mustChangePassword = true;
            stu.tokenVersion = (stu.tokenVersion ?? 1) + 1;
          }
        }
      }

      const targetCourseId = (r.courseId || options?.courseId || '').trim();
      if (targetCourseId) {
        const course = state.courses[targetCourseId];
        if (course && course.institutionId === institutionId) {
          const alreadyEnrolled = state.enrolments.some(
            (e) => e.courseId === course.id && e.studentUserId === stu!.userId
          );
          if (!alreadyEnrolled) {
            state.enrolments.push({
              id: `enr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
              courseId: course.id,
              studentUserId: stu.userId,
              studentId: stu.studentId,
              status: 'active',
              enrolledAt: new Date().toISOString(),
              groupName: r.groupName?.trim() || undefined,
            });
          }
        }
      }

      provisioned.push({
        userId: stu.userId,
        studentId: stu.studentId,
        fullName: `${stu.firstName} ${stu.lastName}`,
        ...(issuedPw ? { temporaryPassword: issuedPw } : {}),
      });
    });

    if (provisioned.length > 0) {
      appendAdminAudit({
        institutionId,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'student_bulk_imported',
        targetLabel: `${provisioned.length} student(s)`,
        summary: `Bulk provisioned/updated ${provisioned.length} student(s) (${errors.length} row error(s)).`,
      });
      persistAcademicState();
    }

    return { ok: true as const, provisioned, errors };
  });
}

export function updateStudentProfileByAdmin(
  actor: StaffAccountPublic,
  studentUserId: string,
  patch: {
    firstName?: string;
    lastName?: string;
    studentId?: string;
    email?: string | null;
    gradeLevel?: string | null;
    homeroom?: string | null;
    guardianName?: string | null;
    guardianEmail?: string | null;
    accountStatus?: StudentLifecycleStatus;
  },
  expectedInstitutionId?: string
): { ok: true; student: typeof getAcademicStateInternal extends () => infer S ? S extends { studentsByUserId: Record<string, infer P> } ? P : never : never } | { ok: false; status: number; error: string } {
  const { state } = ensureRbacCollections();
  const stu = state.studentsByUserId[studentUserId];
  if (!stu || (expectedInstitutionId && stu.institutionId !== expectedInstitutionId)) {
    return { ok: false, status: 404, error: 'Student not found.' };
  }
  if (!canManageInstitutionTenant(actor, stu.institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }

  return withTransaction(() => {
    if (patch.studentId !== undefined) {
      const nextSid = patch.studentId.trim();
      if (!nextSid) {
        return { ok: false as const, status: 400, error: 'Student ID cannot be empty.' };
      }
      if (nextSid !== stu.studentId) {
        const collision = Object.values(state.studentsByUserId).some(
          (other) =>
            other.userId !== stu.userId &&
            other.institutionId === stu.institutionId &&
            other.studentId === nextSid
        );
        if (collision) {
          return {
            ok: false as const,
            status: 409,
            error: `Another student in this institution already uses ID "${nextSid}".`,
          };
        }
        stu.studentId = nextSid;
        for (const e of state.enrolments) {
          if (e.studentUserId === stu.userId) e.studentId = nextSid;
        }
        for (const g of Object.values(state.grades)) {
          if (g.studentUserId === stu.userId) g.studentId = nextSid;
        }
      }
    }

    if (patch.firstName !== undefined && patch.firstName.trim()) {
      stu.firstName = patch.firstName.trim();
    }
    if (patch.lastName !== undefined && patch.lastName.trim()) {
      stu.lastName = patch.lastName.trim();
    }
    if (patch.email !== undefined) {
      stu.email = patch.email?.trim() || undefined;
    }
    if (patch.gradeLevel !== undefined) {
      stu.gradeLevel = patch.gradeLevel?.trim() || undefined;
    }
    if (patch.homeroom !== undefined) {
      stu.homeroom = patch.homeroom?.trim() || undefined;
    }
    if (patch.guardianName !== undefined) {
      stu.guardianName = patch.guardianName?.trim() || undefined;
    }
    if (patch.guardianEmail !== undefined) {
      stu.guardianEmail = patch.guardianEmail?.trim() || undefined;
    }

    const prevStatus = stu.accountStatus ?? 'active';
    if (patch.accountStatus !== undefined) {
      stu.accountStatus = patch.accountStatus;
      if (patch.accountStatus !== 'active' || patch.accountStatus !== prevStatus) {
        stu.tokenVersion = (stu.tokenVersion ?? 1) + 1;
      }
    } else if ((stu.accountStatus ?? 'active') !== 'active') {
      stu.tokenVersion = (stu.tokenVersion ?? 1) + 1;
    }

    const statusChanged = patch.accountStatus !== undefined && patch.accountStatus !== prevStatus;
    appendAdminAudit({
      institutionId: stu.institutionId,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: statusChanged ? 'student_status_changed' : 'student_updated',
      targetLabel: `${stu.firstName} ${stu.lastName} (${stu.studentId})`,
      summary: statusChanged
        ? `Changed student lifecycle status for ${stu.firstName} ${stu.lastName} (${stu.studentId}) to ${stu.accountStatus}.`
        : `Updated student profile details for ${stu.firstName} ${stu.lastName} (${stu.studentId}).`,
    });

    persistAcademicState();
    return { ok: true as const, student: stu };
  });
}

export function resetStudentPasswordByAdmin(
  actor: StaffAccountPublic,
  institutionId: string,
  studentUserId: string,
  temporaryPassword: string,
  mustChangePassword = true
): { ok: true } | { ok: false; status: number; error: string } {
  if (!canManageInstitutionTenant(actor, institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }
  const pwCheck = validatePasswordStrength(temporaryPassword);
  if (!pwCheck.valid) {
    return { ok: false, status: 400, error: pwCheck.reason || 'Invalid temporary password.' };
  }
  const { state, studentCredentials } = ensureRbacCollections();
  const stu = state.studentsByUserId[studentUserId];
  if (!stu || stu.institutionId !== institutionId) {
    return { ok: false, status: 404, error: 'Student not found in this institution.' };
  }

  studentCredentials[stu.userId] = hashPassword(temporaryPassword);
  stu.hasConfiguredPassword = true;
  stu.mustChangePassword = mustChangePassword;
  stu.tokenVersion = (stu.tokenVersion ?? 1) + 1;

  appendAdminAudit({
    institutionId,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'student_password_reset',
    targetLabel: `${stu.firstName} ${stu.lastName} (${stu.studentId})`,
    summary: `Reset student portal password for ${stu.firstName} ${stu.lastName} (ID ${stu.studentId}).`,
  });

  persistAcademicState();
  return { ok: true };
}

export function setStudentStatusByAdmin(
  actor: StaffAccountPublic,
  institutionId: string,
  studentUserId: string,
  accountStatus: StudentLifecycleStatus
): { ok: true } | { ok: false; status: number; error: string } {
  const res = updateStudentProfileByAdmin(
    actor,
    studentUserId,
    { accountStatus },
    institutionId
  );
  if (!res.ok) return res;
  return { ok: true };
}

export function exportStudentGdprDataByAdmin(
  actor: StaffAccountPublic,
  studentUserId: string
):
  | {
      ok: true;
      exportPackage: {
        schemaVersion: string;
        exportedAt: string;
        institution: { id: string; name: string; shortCode: string } | null;
        profile: Record<string, unknown>;
        enrolments: Array<Record<string, unknown>>;
        grades: StudentAssessmentGrade[];
        gradeRevisions: GradeRevisionRecord[];
        rubricEvaluations: Array<Record<string, unknown>>;
      };
    }
  | { ok: false; status: number; error: string } {
  const { state, institutions } = ensureRbacCollections();
  const stu = state.studentsByUserId[studentUserId];
  if (!stu) return { ok: false, status: 404, error: 'Student not found.' };
  if (!canManageInstitutionTenant(actor, stu.institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }

  const inst = institutions[stu.institutionId];
  const enrolments = state.enrolments
    .filter((e) => e.studentUserId === studentUserId)
    .map((e) => {
      const c = state.courses[e.courseId];
      return {
        ...e,
        courseCode: c?.courseCode,
        courseTitle: c?.courseTitle,
        academicTerm: c?.academicTerm,
      };
    });

  const grades = Object.values(state.grades).filter((g) => g.studentUserId === studentUserId);
  const gradeRevisions = state.gradeRevisions.filter((r) => r.studentUserId === studentUserId);

  // Strip peer group members' userIds & contribution marks to prevent peer PII disclosure
  const rubricEvaluations = Object.values(state.rubricEvaluations)
    .filter(
      (ev) =>
        ev.studentUserId === studentUserId ||
        Boolean(ev.groupMemberUserIds?.includes(studentUserId))
    )
    .map((ev) => ({
      id: ev.id,
      rubricId: ev.rubricId,
      assessmentId: ev.assessmentId,
      courseId: ev.courseId,
      targetType: ev.targetType,
      groupName: ev.groupName ?? null,
      myIndividualContributionMark: ev.individualContributionMarks?.[studentUserId] ?? null,
      criterionScores: ev.criterionScores,
      overallComment: ev.overallComment ?? null,
      evaluatedBy: ev.evaluatedBy,
      updatedAt: ev.updatedAt,
    }));

  appendAdminAudit({
    institutionId: stu.institutionId,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'student_data_exported',
    targetLabel: `${stu.firstName} ${stu.lastName} (${stu.studentId})`,
    summary: `Exported GDPR Art. 20 data portability archive for student ID ${stu.studentId}.`,
  });
  persistAcademicState();

  return {
    ok: true,
    exportPackage: {
      schemaVersion: 'conceptlens-gdpr-portability-v1',
      exportedAt: new Date().toISOString(),
      institution: inst
        ? { id: inst.id, name: inst.name, shortCode: inst.shortCode }
        : null,
      profile: { ...stu },
      enrolments,
      grades,
      gradeRevisions,
      rubricEvaluations,
    },
  };
}

export function eraseStudentGdprByAdmin(
  actor: StaffAccountPublic,
  studentUserId: string
):
  | { ok: true; userId: string; anonymizedAt: string }
  | { ok: false; status: number; error: string } {
  const { state, studentCredentials, parentGuardians } = ensureRbacCollections();
  const stu = state.studentsByUserId[studentUserId];
  if (!stu) return { ok: false, status: 404, error: 'Student not found.' };
  if (!canManageInstitutionTenant(actor, stu.institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }

  const now = new Date().toISOString();

  return withTransaction(() => {
    // 1. Delete student password credentials
    delete studentCredentials[studentUserId];

    // 2. Remove parent/guardian links (and delete guardian accounts that have no remaining linked children)
    for (const [pgId, pg] of Object.entries(parentGuardians)) {
      if (pg.linkedStudentUserIds.includes(studentUserId)) {
        pg.linkedStudentUserIds = pg.linkedStudentUserIds.filter((id) => id !== studentUserId);
        pg.tokenVersion = (pg.tokenVersion ?? 1) + 1;
        if (pg.linkedStudentUserIds.length === 0) {
          delete parentGuardians[pgId];
        }
      }
    }

    // 3. Scrub StudentProfile PII while preserving statistical non-PII record structure
    stu.firstName = 'Redacted';
    stu.lastName = 'Student';
    stu.email = undefined;
    stu.guardianName = undefined;
    stu.guardianEmail = undefined;
    stu.hasParentPortalAccess = false;
    stu.hasConfiguredPassword = false;
    stu.mustChangePassword = false;
    stu.accountStatus = 'archived';
    stu.anonymizedAt = now;
    stu.tokenVersion = (stu.tokenVersion ?? 1) + 1;

    // 4. Scrub free-text PII comments on grades, revisions, and rubric evaluations
    for (const g of Object.values(state.grades)) {
      if (g.studentUserId === studentUserId) {
        g.overallComment = undefined;
        for (const m of Object.values(g.itemMarks || {})) {
          delete m.comment;
        }
      }
    }
    for (const rev of state.gradeRevisions) {
      if (rev.studentUserId === studentUserId) {
        rev.reason = undefined;
      }
    }
    for (const ev of Object.values(state.rubricEvaluations)) {
      if (ev.studentUserId === studentUserId) {
        ev.overallComment = undefined;
        for (const cs of Object.values(ev.criterionScores || {})) {
          delete cs.comment;
        }
      } else if (ev.groupMemberUserIds?.includes(studentUserId)) {
        ev.groupScoreSeparateNote = undefined;
      }
    }

    // 5. Scrub live classroom display name if linked
    scrubStudentFromLiveClassrooms(studentUserId);

    // 6. Record non-PII GDPR erasure audit log
    appendAdminAudit({
      institutionId: stu.institutionId,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'student_erased_gdpr',
      targetLabel: `Anonymized Record (${studentUserId})`,
      summary: `Executed GDPR Art. 17 right-to-erasure anonymization, revoked credentials, unlinked guardians, and scrubbed free-text comments.`,
    });

    persistAcademicState();
    return { ok: true as const, userId: studentUserId, anonymizedAt: now };
  });
}

function generateParentAccessCode(existingCodes: Set<string>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 30; attempt++) {
    const bytes = crypto.randomBytes(6);
    let suffix = '';
    for (let i = 0; i < 6; i++) suffix += chars[bytes[i] % chars.length];
    const code = `PAR-${suffix}`;
    if (!existingCodes.has(code)) return code;
  }
  return `PAR-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export function issueParentAccessByAdmin(
  actor: StaffAccountPublic,
  studentUserId: string,
  input?: {
    fullName?: string;
    email?: string;
    relationship?: string;
    temporaryPasscode?: string;
    accessCodeId?: string;
  }
):
  | { ok: true; guardian: ParentGuardianPublic; temporaryPasscode: string }
  | { ok: false; status: number; error: string } {
  const { state, institutions, parentGuardians } = ensureRbacCollections();
  const stu = state.studentsByUserId[studentUserId];
  if (!stu || stu.anonymizedAt) {
    return { ok: false, status: 404, error: 'Active student record not found.' };
  }
  if (!canManageInstitutionTenant(actor, stu.institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }

  const temporaryPasscode =
    input?.temporaryPasscode?.trim() || generateReadableTempPassword();
  const pwCheck = validatePasswordStrength(temporaryPasscode);
  if (!pwCheck.valid) {
    return { ok: false, status: 400, error: pwCheck.reason || 'Weak temporary passcode.' };
  }

  return withTransaction(() => {
    const inst = institutions[stu.institutionId];
    if (inst) {
      inst.parentPortalEnabled = true;
    }

    const existingGuardian = Object.values(parentGuardians).find(
      (pg) =>
        pg.institutionId === stu.institutionId &&
        ((input?.accessCodeId &&
          pg.accessCodeId.toUpperCase() === input.accessCodeId.trim().toUpperCase()) ||
          pg.linkedStudentUserIds.includes(studentUserId))
    );

    const hashed = hashPassword(temporaryPasscode);
    const now = new Date().toISOString();
    let guardian: ParentGuardianInternal;

    if (existingGuardian) {
      guardian = existingGuardian;
      if (input?.fullName?.trim()) guardian.fullName = input.fullName.trim();
      if (input?.email !== undefined) guardian.email = input.email.trim() || undefined;
      if (input?.relationship?.trim()) guardian.relationship = input.relationship.trim();
      if (!guardian.linkedStudentUserIds.includes(studentUserId)) {
        guardian.linkedStudentUserIds.push(studentUserId);
      }
      guardian.status = 'active';
      guardian.saltHex = hashed.saltHex;
      guardian.hashHex = hashed.hashHex;
      guardian.tokenVersion = (guardian.tokenVersion ?? 1) + 1;
    } else {
      const usedCodes = new Set(
        Object.values(parentGuardians)
          .filter((pg) => pg.institutionId === stu.institutionId)
          .map((pg) => pg.accessCodeId.toUpperCase())
      );
      const code = input?.accessCodeId?.trim().toUpperCase() || generateParentAccessCode(usedCodes);
      if (usedCodes.has(code)) {
        throw new Error(`Parent access code ${code} already exists.`);
      }
      const id = `par-${crypto.randomBytes(5).toString('hex')}`;
      guardian = {
        id,
        institutionId: stu.institutionId,
        accessCodeId: code,
        fullName: (input?.fullName || stu.guardianName || `Guardian of ${stu.firstName}`).trim(),
        email: (input?.email ?? stu.guardianEmail)?.trim() || undefined,
        relationship: (input?.relationship || 'Parent / Guardian').trim(),
        linkedStudentUserIds: [studentUserId],
        status: 'active',
        tokenVersion: 1,
        saltHex: hashed.saltHex,
        hashHex: hashed.hashHex,
        createdAt: now,
        lastLoginAt: null,
      };
      parentGuardians[id] = guardian;
    }

    stu.hasParentPortalAccess = true;
    if (guardian.fullName && !stu.guardianName) stu.guardianName = guardian.fullName;
    if (guardian.email && !stu.guardianEmail) stu.guardianEmail = guardian.email;

    appendAdminAudit({
      institutionId: stu.institutionId,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'parent_access_issued',
      targetLabel: `${guardian.accessCodeId} -> ${stu.firstName} ${stu.lastName} (${stu.studentId})`,
      summary: `Issued read-only Parent Portal credentials (${guardian.accessCodeId}) linked to student ${stu.studentId}.`,
    });

    persistAcademicState();
    return {
      ok: true as const,
      guardian: toPublicParentGuardian(guardian),
      temporaryPasscode,
    };
  });
}

export function exportInstitutionAuditCsvByAdmin(
  actor: StaffAccountPublic,
  institutionId: string
):
  | { ok: true; csv: string; shortCode: string }
  | { ok: false; status: number; error: string } {
  if (!canViewInstitutionAnalytics(actor, institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }
  const { institutions, adminAuditLogs } = ensureRbacCollections();
  const inst = institutions[institutionId];
  if (!inst) return { ok: false, status: 404, error: 'Institution not found.' };

  const logs = adminAuditLogs.filter((l) => l.institutionId === institutionId);
  const header = [
    'Timestamp',
    'Action',
    'Actor_Name',
    'Actor_Role',
    'Actor_ID',
    'Target',
    'Summary',
  ];
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...logs.map((l) =>
      [
        l.timestamp,
        l.action,
        l.actorName,
        l.actorRole,
        l.actorId,
        l.targetLabel,
        l.summary,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  return {
    ok: true,
    csv: `\uFEFF${lines.join('\r\n')}\r\n`,
    shortCode: inst.shortCode,
  };
}
