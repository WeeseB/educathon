import crypto from 'crypto';
import {
  canAccessAdminConsole,
  canCreateStaffWithRole,
  canManageInstitutions,
  canManageInstitutionTenant,
  canMutateTargetStaff,
  normalizeEmail,
  validateCourseReassignment,
  validatePasswordStrength,
} from '../src/lib/rbacPolicy.ts';
import type {
  AccountStatus,
  AdminAuditEntry,
  InstitutionRecord,
  StaffAccountPublic,
  StaffRole,
} from '../src/types/rbac.ts';
import {
  appendAuditLog,
  DEFAULT_INSTITUTION_ID,
  getAcademicStateInternal,
  hashPassword,
  persistAcademicState,
  verifyPassword,
  type StaffAccountInternal,
} from './academicStore.ts';
import { reassignTeacherSessions, signAppToken, verifyAppToken } from './classroomStore.ts';

export const PLATFORM_OWNER_GOOGLE_EMAIL = 'wissam.j.boustany@gmail.com';

function ensureRbacCollections() {
  const state = getAcademicStateInternal();
  if (!state.institutions) state.institutions = {};
  if (!state.staffAccounts) state.staffAccounts = {};
  if (!state.staffCredentials) state.staffCredentials = {};
  if (!state.studentCredentials) state.studentCredentials = {};
  if (!state.adminAuditLogs) state.adminAuditLogs = [];
  return {
    state,
    institutions: state.institutions,
    staffAccounts: state.staffAccounts,
    staffCredentials: state.staffCredentials,
    studentCredentials: state.studentCredentials,
    adminAuditLogs: state.adminAuditLogs,
  };
}

function appendAdminAudit(entry: Omit<AdminAuditEntry, 'id' | 'timestamp'>): AdminAuditEntry {
  const { adminAuditLogs } = ensureRbacCollections();
  const record: AdminAuditEntry = {
    ...entry,
    id: `admaudit-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
  };
  adminAuditLogs.unshift(record);
  if (adminAuditLogs.length > 1000) {
    adminAuditLogs.length = 1000;
  }
  return record;
}

function ensureDefaultInstitution(params?: {
  name?: string;
  shortCode?: string;
  domain?: string;
  country?: string;
  academicYear?: string;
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
  const inst: InstitutionRecord = {
    id,
    name: (params?.name || 'Primary University Tenant').trim(),
    shortCode: (params?.shortCode || 'UNI').trim().toUpperCase(),
    domain: (params?.domain || 'university.edu').trim().toLowerCase(),
    country: (params?.country || 'Lebanon').trim(),
    academicYear: (params?.academicYear || '2026–2027').trim(),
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
    institutionName: inst?.name || (staff.role === 'platform_admin' ? 'ConceptLens Platform' : 'Institution'),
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

export function getAdminBootstrapStatus(): {
  bootstrapRequired: boolean;
  hasPlatformPasscodeEnv: boolean;
  hasPlatformAdminAccount: boolean;
} {
  const { staffAccounts } = ensureRbacCollections();
  const hasPlatformPasscodeEnv = Boolean(
    process.env.PLATFORM_ADMIN_PASSCODE && process.env.PLATFORM_ADMIN_PASSCODE.trim().length > 0
  );
  const hasPlatformAdminAccount = Object.values(staffAccounts).some(
    (s) => s.role === 'platform_admin'
  );
  return {
    bootstrapRequired: !hasPlatformPasscodeEnv && !hasPlatformAdminAccount,
    hasPlatformPasscodeEnv,
    hasPlatformAdminAccount,
  };
}

export function claimInitialPlatformAdmin(params: {
  fullName: string;
  email: string;
  password: string;
  institutionName: string;
  institutionShortCode?: string;
  institutionDomain?: string;
  country?: string;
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

  const cleanEmail = normalizeEmail(params.email);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, status: 400, error: 'A valid administrator email address is required.' };
  }
  const pwCheck = validatePasswordStrength(params.password);
  if (!pwCheck.valid) {
    return { ok: false, status: 400, error: pwCheck.reason || 'Invalid password.' };
  }
  if (!params.fullName.trim() || !params.institutionName.trim()) {
    return { ok: false, status: 400, error: 'Administrator name and university/school name are required.' };
  }

  const { staffAccounts, staffCredentials } = ensureRbacCollections();
  const institution = ensureDefaultInstitution({
    name: params.institutionName,
    shortCode: params.institutionShortCode || params.institutionName.slice(0, 6),
    domain: params.institutionDomain || cleanEmail.split('@')[1] || 'university.edu',
    country: params.country || 'Lebanon',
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
    ok: true,
    token: issueStaffToken(admin),
    identity: toPublicStaffAccount(admin),
    institution,
  };
}

export function authenticateWithPlatformPasscode(params: {
  passcode: string;
  email?: string;
  fullName?: string;
}):
  | { ok: true; token: string; identity: StaffAccountPublic }
  | { ok: false; status: number; error: string } {
  const configured = process.env.PLATFORM_ADMIN_PASSCODE?.trim();
  if (!configured) {
    return {
      ok: false,
      status: 400,
      error: 'Server passcode sign-in is not enabled.',
    };
  }
  const digestA = crypto.createHash('sha256').update(params.passcode || '').digest();
  const digestB = crypto.createHash('sha256').update(configured).digest();
  if (!crypto.timingSafeEqual(digestA, digestB)) {
    return { ok: false, status: 401, error: 'Invalid Platform Administrator passcode.' };
  }

  const { staffAccounts } = ensureRbacCollections();
  const inst = ensureDefaultInstitution();
  let admin = Object.values(staffAccounts).find((s) => s.role === 'platform_admin');
  const now = new Date().toISOString();

  if (!admin) {
    const id = `staff-plat-${crypto.randomBytes(4).toString('hex')}`;
    admin = {
      id,
      email: normalizeEmail(params.email || PLATFORM_OWNER_GOOGLE_EMAIL),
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
  } else {
    admin.status = 'active';
    admin.mustChangePassword = false;
    admin.lastLoginAt = now;
    admin.updatedAt = now;
  }

  persistAcademicState();
  return {
    ok: true,
    token: issueStaffToken(admin),
    identity: toPublicStaffAccount(admin),
  };
}

export function authenticateStaffWithPassword(params: {
  email: string;
  password: string;
}):
  | { ok: true; token: string; identity: StaffAccountPublic }
  | { ok: false; status: number; error: string } {
  const cleanEmail = normalizeEmail(params.email);
  const { institutions, staffAccounts, staffCredentials } = ensureRbacCollections();

  const staff = Object.values(staffAccounts).find((s) => s.email === cleanEmail);
  if (!staff) {
    return { ok: false, status: 401, error: 'Invalid institutional email or password.' };
  }
  const cred = staffCredentials[staff.id];
  if (!cred || !verifyPassword(params.password, cred)) {
    return { ok: false, status: 401, error: 'Invalid institutional email or password.' };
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
  | { ok: true; identity: StaffAccountPublic }
  | { ok: false; status: number; error: string } {
  if (!params.email || !params.emailVerified) {
    return { ok: false, status: 401, error: 'A verified Google email is required.' };
  }
  const cleanEmail = normalizeEmail(params.email);
  const { institutions, staffAccounts } = ensureRbacCollections();

  let staff = Object.values(staffAccounts).find((s) => s.email === cleanEmail);
  if (!staff) {
    if (cleanEmail === PLATFORM_OWNER_GOOGLE_EMAIL) {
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
        summary: 'Provisioned Platform Administrator via verified owner Google account.',
      });
      persistAcademicState();
    } else {
      return {
        ok: false,
        status: 403,
        error:
          'No active professor or IT administrator account exists for this Google address. Faculty accounts are provisioned exclusively by your institution IT department.',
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
  }

  return { ok: true, identity: toPublicStaffAccount(staff) };
}

export function verifyStaffBearerToken(token: string | null | undefined): StaffAccountPublic | null {
  const payload = verifyAppToken(token);
  if (
    !payload ||
    (payload.role !== 'platform_admin' &&
      payload.role !== 'institution_admin' &&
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
  const { staffAccounts, staffCredentials } = ensureRbacCollections();
  const staff = staffAccounts[params.staffId];
  if (!staff || staff.status !== 'active') {
    return { ok: false, status: 403, error: 'Account not found or inactive.' };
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
  professorCount: number;
  courseCount: number;
  studentCount: number;
}> {
  if (!canAccessAdminConsole(actor)) return [];
  const { state, institutions, staffAccounts } = ensureRbacCollections();
  if (Object.keys(institutions).length === 0) {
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
        professorCount: staffInInst.filter((s) => s.role === 'professor').length,
        courseCount: Object.values(state.courses).filter(
          (c) => c.institutionId === institution.id
        ).length,
        studentCount: Object.values(state.studentsByUserId).filter(
          (stu) => stu.institutionId === institution.id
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
  const now = new Date().toISOString();
  const id = `inst-${cleanCode.toLowerCase().replace(/[^a-z0-9]/g, '')}-${crypto.randomBytes(2).toString('hex')}`;
  const inst: InstitutionRecord = {
    id,
    name: cleanName,
    shortCode: cleanCode,
    domain: cleanDomain,
    country: (input.country || 'Lebanon').trim(),
    academicYear: (input.academicYear || '2026–2027').trim(),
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
    summary: `Provisioned institution tenant "${inst.name}" (${inst.domain}).`,
  });
  persistAcademicState();
  return { ok: true, institution: inst };
}

export function setInstitutionTenantStatus(
  actor: StaffAccountPublic,
  institutionId: string,
  status: 'active' | 'suspended'
): { ok: true; institution: InstitutionRecord } | { ok: false; status: number; error: string } {
  if (!canManageInstitutions(actor)) {
    return { ok: false, status: 403, error: 'Only a Platform Administrator can change tenant status.' };
  }
  const { institutions } = ensureRbacCollections();
  const inst = institutions[institutionId];
  if (!inst) {
    return { ok: false, status: 404, error: 'Institution not found.' };
  }
  inst.status = status;
  inst.updatedAt = new Date().toISOString();
  appendAdminAudit({
    institutionId: inst.id,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'institution_status_changed',
    targetLabel: inst.name,
    summary: `Changed institution "${inst.name}" status to ${status}.`,
  });
  persistAcademicState();
  return { ok: true, institution: inst };
}

// =========================================================================
// INSTITUTION IT ADMIN CONSOLE WORKSPACE QUERIES & MUTATIONS
// =========================================================================
export function getInstitutionAdminWorkspace(
  actor: StaffAccountPublic,
  institutionId: string
):
  | {
      ok: true;
      institution: InstitutionRecord;
      staff: Array<StaffAccountPublic & { ownedCoursesCount: number }>;
      courses: Array<{
        id: string;
        courseCode: string;
        courseTitle: string;
        academicTerm: string;
        section: string;
        department: string;
        ownerId: string;
        ownerName: string;
        ownerStatus: 'active' | 'suspended' | 'unassigned';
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
        accountStatus: 'active' | 'suspended';
        hasConfiguredPassword: boolean;
        mustChangePassword: boolean;
        enrolledCoursesCount: number;
      }>;
      auditLogs: AdminAuditEntry[];
    }
  | { ok: false; status: number; error: string } {
  if (!canManageInstitutionTenant(actor, institutionId)) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: You do not have IT administrative access to this institution.',
    };
  }
  const { state, institutions, staffAccounts, studentCredentials, adminAuditLogs } =
    ensureRbacCollections();
  const institution = institutions[institutionId];
  if (!institution) {
    return { ok: false, status: 404, error: 'Institution not found.' };
  }

  const instCourses = Object.values(state.courses).filter((c) => c.institutionId === institutionId);

  const staff = Object.values(staffAccounts)
    .filter((s) => s.institutionId === institutionId && s.role !== 'platform_admin')
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map((s) => ({
      ...toPublicStaffAccount(s),
      ownedCoursesCount: instCourses.filter((c) => c.ownerId === s.id).length,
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
        ownerId: c.ownerId,
        ownerName: owner ? owner.fullName : c.ownerName,
        ownerStatus,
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
      lastName: stu.lastName,
      email: stu.email,
      accountStatus: stu.accountStatus ?? 'active',
      hasConfiguredPassword: Boolean(studentCredentials[stu.userId]),
      mustChangePassword: Boolean(stu.mustChangePassword),
      enrolledCoursesCount: state.enrolments.filter(
        (e) => e.studentUserId === stu.userId && e.status === 'active'
      ).length,
    }));

  const auditLogs = adminAuditLogs
    .filter((l) => l.institutionId === institutionId || actor.role === 'platform_admin')
    .filter((l) => l.institutionId === institutionId)
    .slice(0, 150);

  return {
    ok: true,
    institution,
    staff,
    courses,
    students,
    auditLogs,
  };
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
  const prefix = input.role === 'institution_admin' ? 'staff-it' : 'staff-prof';
  const id = `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
  const created: StaffAccountInternal = {
    id,
    email: cleanEmail,
    fullName: input.fullName.trim(),
    title: (
      input.title ||
      (input.role === 'institution_admin' ? 'IT Administrator' : 'Professor')
    ).trim(),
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
    summary: `Provisioned ${created.role === 'institution_admin' ? 'Institution IT Admin' : 'Professor'} account for ${created.fullName} (${created.email}).`,
  });

  persistAcademicState();
  return { ok: true, account: toPublicStaffAccount(created) };
}

export function updateStaffAccountByAdmin(
  actor: StaffAccountPublic,
  targetStaffId: string,
  patch: {
    fullName?: string;
    title?: string;
    department?: string;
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

  const prevStatus = target.status;
  if (patch.fullName && patch.fullName.trim()) {
    target.fullName = patch.fullName.trim();
    for (const c of Object.values(state.courses)) {
      if (c.ownerId === target.id) {
        c.ownerName = target.fullName;
      }
    }
  }
  if (patch.title !== undefined) target.title = patch.title.trim();
  if (patch.department !== undefined) target.department = patch.department.trim();
  if (patch.status && (patch.status === 'active' || patch.status === 'suspended')) {
    target.status = patch.status;
    if (patch.status !== prevStatus) {
      target.tokenVersion += 1; // Immediately revoke active sessions when suspended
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
  target.tokenVersion += 1; // Revoke all previous sessions immediately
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
): { ok: true; courseId: string; newOwnerName: string } | { ok: false; status: number; error: string } {
  const { state, staffAccounts } = ensureRbacCollections();
  const course = state.courses[courseId];
  if (!course) {
    return { ok: false, status: 404, error: 'Course not found.' };
  }
  const targetProf = staffAccounts[newProfessorId];
  const check = validateCourseReassignment(actor, course.institutionId, targetProf);
  if (!check.valid || !targetProf) {
    return { ok: false, status: 400, error: check.reason || 'Invalid replacement professor.' };
  }

  const prevOwnerName = course.ownerName;
  course.ownerId = targetProf.id;
  course.ownerName = targetProf.fullName;
  course.updatedAt = new Date().toISOString();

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
    summary: `Reassigned ${course.courseCode} from ${prevOwnerName} to ${targetProf.fullName} (${targetProf.email}).`,
  });

  persistAcademicState();
  return { ok: true, courseId: course.id, newOwnerName: targetProf.fullName };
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
        return { ok: false, status: 400, error: 'Choose a different active replacement professor.' };
      }
      for (const course of ownedCourses) {
        const check = validateCourseReassignment(actor, course.institutionId, replacement);
        if (!check.valid) {
          return { ok: false, status: 400, error: check.reason || 'Cannot reassign course.' };
        }
      }
      const now = new Date().toISOString();
      for (const course of ownedCourses) {
        course.ownerId = replacement.id;
        course.ownerName = replacement.fullName;
        course.updatedAt = now;
        reassignedCoursesCount += 1;
        appendAuditLog({
          courseId: course.id,
          category: 'policy',
          actorUid: actor.id,
          actorName: `${actor.fullName} (IT Admin)`,
          summary: `Transferred course ownership from departing faculty ${target.fullName} to ${replacement.fullName}.`,
        });
      }
      reassignTeacherSessions(target.id, replacement.id, replacement.fullName);
    } else if (options?.allowUnassignedCourses) {
      const now = new Date().toISOString();
      for (const course of ownedCourses) {
        course.ownerId = 'unassigned';
        course.ownerName = 'Unassigned (IT Custody)';
        course.updatedAt = now;
        unassignedCoursesCount += 1;
      }
    } else {
      return {
        ok: false,
        status: 400,
        error: `${target.fullName} currently owns ${ownedCourses.length} course(s). Choose a replacement professor to transfer them or confirm placing them in unassigned IT custody.`,
      };
    }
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
  return { ok: true, reassignedCoursesCount, unassignedCoursesCount };
}

// =========================================================================
// INSTITUTION STUDENT DIRECTORY & CREDENTIAL MANAGEMENT (IT ADMIN)
// =========================================================================
export function createOrUpdateStudentByAdmin(
  actor: StaffAccountPublic,
  institutionId: string,
  input: {
    studentId: string;
    firstName: string;
    lastName: string;
    email?: string;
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
    return { ok: false, status: 400, error: 'Student ID, first name, and last name are required.' };
  }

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
    stu.accountStatus = 'active';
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
  return { ok: true, userId: stu.userId, studentId: stu.studentId };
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
  accountStatus: 'active' | 'suspended'
): { ok: true } | { ok: false; status: number; error: string } {
  if (!canManageInstitutionTenant(actor, institutionId)) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }
  const { state } = ensureRbacCollections();
  const stu = state.studentsByUserId[studentUserId];
  if (!stu || stu.institutionId !== institutionId) {
    return { ok: false, status: 404, error: 'Student not found in this institution.' };
  }
  stu.accountStatus = accountStatus;
  stu.tokenVersion = (stu.tokenVersion ?? 1) + 1;

  appendAdminAudit({
    institutionId,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'student_status_changed',
    targetLabel: `${stu.firstName} ${stu.lastName} (${stu.studentId})`,
    summary: `Changed student portal status for ${stu.firstName} ${stu.lastName} (ID ${stu.studentId}) to ${accountStatus}.`,
  });

  persistAcademicState();
  return { ok: true };
}
