import type { AccountRole, AccountStatus, StaffRole } from '../types/rbac.ts';

export interface PolicyActor {
  id: string;
  role: AccountRole;
  institutionId: string;
  status: AccountStatus;
  mustChangePassword?: boolean;
}

export interface ReassignmentTargetProfessor {
  id: string;
  role: StaffRole;
  institutionId: string;
  status: AccountStatus;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function canAccessAdminConsole(actor: PolicyActor | null | undefined): boolean {
  if (!actor || actor.status !== 'active') return false;
  return (
    actor.role === 'platform_admin' ||
    actor.role === 'institution_admin' ||
    actor.role === 'academic_dean'
  );
}

export function canViewInstitutionAnalytics(
  actor: PolicyActor | null | undefined,
  targetInstitutionId: string
): boolean {
  if (!actor || actor.status !== 'active' || actor.mustChangePassword) return false;
  if (!targetInstitutionId.trim()) return false;
  if (actor.role === 'platform_admin') return true;
  if (actor.role === 'institution_admin' || actor.role === 'academic_dean') {
    return actor.institutionId === targetInstitutionId;
  }
  return false;
}

export function canManageInstitutions(actor: PolicyActor | null | undefined): boolean {
  if (!actor || actor.status !== 'active' || actor.mustChangePassword) return false;
  return actor.role === 'platform_admin';
}

export function canManageInstitutionTenant(
  actor: PolicyActor | null | undefined,
  targetInstitutionId: string
): boolean {
  if (!actor || actor.status !== 'active' || actor.mustChangePassword) return false;
  if (!targetInstitutionId.trim()) return false;
  if (actor.role === 'platform_admin') return true;
  if (actor.role === 'institution_admin') {
    return actor.institutionId === targetInstitutionId;
  }
  return false;
}

export function canCreateStaffWithRole(
  actor: PolicyActor | null | undefined,
  newRole: StaffRole,
  targetInstitutionId: string
): { allowed: boolean; reason?: string } {
  if (!actor || actor.status !== 'active') {
    return { allowed: false, reason: 'Active administrator authentication is required.' };
  }
  if (actor.mustChangePassword) {
    return { allowed: false, reason: 'Change your temporary password before managing accounts.' };
  }
  if (newRole === 'platform_admin') {
    if (actor.role !== 'platform_admin') {
      return { allowed: false, reason: 'Only a Platform Administrator can create platform admins.' };
    }
    return { allowed: true };
  }
  if (newRole === 'institution_admin') {
    if (
      actor.role !== 'platform_admin' &&
      !(actor.role === 'institution_admin' && actor.institutionId === targetInstitutionId)
    ) {
      return {
        allowed: false,
        reason: 'You can only provision IT administrators within your own institution.',
      };
    }
    return { allowed: true };
  }
  if (newRole === 'academic_dean') {
    if (!canManageInstitutionTenant(actor, targetInstitutionId)) {
      return {
        allowed: false,
        reason: 'Only an authorized IT administrator for this institution can provision academic deans or principals.',
      };
    }
    return { allowed: true };
  }
  if (newRole === 'professor') {
    if (!canManageInstitutionTenant(actor, targetInstitutionId)) {
      return {
        allowed: false,
        reason: 'Only an authorized IT administrator for this institution can provision professors.',
      };
    }
    return { allowed: true };
  }
  return { allowed: false, reason: 'Unsupported role.' };
}

export function canMutateTargetStaff(
  actor: PolicyActor | null | undefined,
  target: { id: string; role: StaffRole; institutionId: string },
  operation: 'update' | 'reset_password' | 'delete'
): { allowed: boolean; reason?: string } {
  if (!actor || actor.status !== 'active') {
    return { allowed: false, reason: 'Active administrator authentication is required.' };
  }
  if (actor.mustChangePassword) {
    return { allowed: false, reason: 'Change your temporary password before managing accounts.' };
  }
  if (operation === 'delete' && actor.id === target.id) {
    return { allowed: false, reason: 'You cannot delete your own active administrator account.' };
  }
  if (target.role === 'platform_admin' && actor.role !== 'platform_admin') {
    return { allowed: false, reason: 'Institution IT administrators cannot modify Platform Administrators.' };
  }
  if (actor.role === 'platform_admin') {
    return { allowed: true };
  }
  if (actor.role === 'institution_admin') {
    if (actor.institutionId !== target.institutionId) {
      return { allowed: false, reason: 'Cross-institution account access is forbidden.' };
    }
    if (operation === 'delete' && target.role !== 'professor' && target.role !== 'academic_dean') {
      return {
        allowed: false,
        reason: 'Institution IT administrators can delete faculty and dean accounts; contact Platform Admin to remove IT administrator seats.',
      };
    }
    return { allowed: true };
  }
  return { allowed: false, reason: 'Administrator privileges are required.' };
}

export function validateCourseReassignment(
  actor: PolicyActor | null | undefined,
  courseInstitutionId: string,
  newProfessor: ReassignmentTargetProfessor | null | undefined
): { valid: boolean; reason?: string } {
  if (!canManageInstitutionTenant(actor, courseInstitutionId)) {
    return { valid: false, reason: 'You do not have IT administrative authority for this course institution.' };
  }
  if (!newProfessor) {
    return { valid: false, reason: 'Target educator account was not found.' };
  }
  if (
    newProfessor.role !== 'professor' &&
    newProfessor.role !== 'academic_dean' &&
    newProfessor.role !== 'institution_admin'
  ) {
    return {
      valid: false,
      reason: 'Courses can only be assigned to active institutional faculty, dean, or administrator accounts.',
    };
  }
  if (newProfessor.status !== 'active') {
    return { valid: false, reason: 'Courses cannot be assigned to a suspended educator account.' };
  }
  if (newProfessor.institutionId !== courseInstitutionId) {
    return { valid: false, reason: 'Replacement educator must belong to the same institution as the course.' };
  }
  return { valid: true };
}

export function validatePasswordStrength(password: string): { valid: boolean; reason?: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return { valid: false, reason: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, reason: 'Password must not exceed 128 characters.' };
  }
  const hasLetter = /[A-Za-z]/.test(password);
  const hasDigit = /\d/.test(password);
  if (!hasLetter || !hasDigit) {
    return { valid: false, reason: 'Password must contain at least one letter and one number.' };
  }
  return { valid: true };
}

export function generateReadableTempPassword(): string {
  // Deterministic-format strong temporary credential helper for client UI convenience (12 chars)
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%';
  const pick = (pool: string, idx: number) => pool[idx % pool.length];
  const bytes = new Uint8Array(12);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return [
    pick(upper, bytes[0]),
    pick(lower, bytes[1]),
    pick(lower, bytes[2]),
    pick(lower, bytes[3]),
    '-',
    pick(upper, bytes[4]),
    pick(lower, bytes[5]),
    pick(digits, bytes[6]),
    pick(digits, bytes[7]),
    pick(symbols, bytes[8]),
    pick(upper, bytes[9]),
    pick(digits, bytes[10]),
  ].join('');
}
