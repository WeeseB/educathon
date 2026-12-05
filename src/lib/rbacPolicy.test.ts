import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessAdminConsole,
  canCreateStaffWithRole,
  canManageInstitutions,
  canManageInstitutionTenant,
  canMutateTargetStaff,
  canViewInstitutionAnalytics,
  validateCourseReassignment,
  validatePasswordStrength,
  type PolicyActor,
} from './rbacPolicy';

const platformAdmin: PolicyActor = {
  id: 'staff-plat-1',
  role: 'platform_admin',
  institutionId: 'inst-uls',
  status: 'active',
  mustChangePassword: false,
};

const ulsItAdmin: PolicyActor = {
  id: 'staff-it-uls',
  role: 'institution_admin',
  institutionId: 'inst-uls',
  status: 'active',
  mustChangePassword: false,
};

const ulsAcademicDean: PolicyActor = {
  id: 'staff-dean-uls',
  role: 'academic_dean',
  institutionId: 'inst-uls',
  status: 'active',
  mustChangePassword: false,
};

const aubItAdmin: PolicyActor = {
  id: 'staff-it-aub',
  role: 'institution_admin',
  institutionId: 'inst-aub',
  status: 'active',
  mustChangePassword: false,
};

const professorActor: PolicyActor = {
  id: 'staff-prof-1',
  role: 'professor',
  institutionId: 'inst-uls',
  status: 'active',
  mustChangePassword: false,
};

const studentActor: PolicyActor = {
  id: 'stu-1',
  role: 'student',
  institutionId: 'inst-uls',
  status: 'active',
};

const parentActor: PolicyActor = {
  id: 'par-1',
  role: 'parent',
  institutionId: 'inst-uls',
  status: 'active',
};

test('professors, students, and parents are strictly blocked from the Admin Console while deans and admins enter', () => {
  assert.equal(canAccessAdminConsole(professorActor), false);
  assert.equal(canAccessAdminConsole(studentActor), false);
  assert.equal(canAccessAdminConsole(parentActor), false);
  assert.equal(canAccessAdminConsole(null), false);
  assert.equal(canAccessAdminConsole(ulsAcademicDean), true);
  assert.equal(canAccessAdminConsole(ulsItAdmin), true);
  assert.equal(canAccessAdminConsole(platformAdmin), true);
});

test('academic deans have read-only institutional analytics oversight without IT account mutation powers', () => {
  assert.equal(canViewInstitutionAnalytics(ulsAcademicDean, 'inst-uls'), true);
  assert.equal(canViewInstitutionAnalytics(ulsAcademicDean, 'inst-aub'), false);
  assert.equal(canViewInstitutionAnalytics(ulsItAdmin, 'inst-uls'), true);
  assert.equal(canViewInstitutionAnalytics(platformAdmin, 'inst-aub'), true);
  assert.equal(canViewInstitutionAnalytics(professorActor, 'inst-uls'), false);

  // Deans cannot mutate tenants, create staff, reset passwords, or reassign courses
  assert.equal(canManageInstitutions(ulsAcademicDean), false);
  assert.equal(canManageInstitutionTenant(ulsAcademicDean, 'inst-uls'), false);
  assert.equal(canCreateStaffWithRole(ulsAcademicDean, 'professor', 'inst-uls').allowed, false);
  assert.equal(
    canMutateTargetStaff(
      ulsAcademicDean,
      { id: 'staff-prof-1', role: 'professor', institutionId: 'inst-uls' },
      'update'
    ).allowed,
    false
  );
  assert.equal(
    validateCourseReassignment(ulsAcademicDean, 'inst-uls', {
      id: 'staff-prof-2',
      role: 'professor',
      institutionId: 'inst-uls',
      status: 'active',
    }).valid,
    false
  );
});

test('suspended admins and deans immediately lose console and tenant management access', () => {
  const suspendedIt: PolicyActor = { ...ulsItAdmin, status: 'suspended' };
  const suspendedDean: PolicyActor = { ...ulsAcademicDean, status: 'suspended' };
  assert.equal(canAccessAdminConsole(suspendedIt), false);
  assert.equal(canAccessAdminConsole(suspendedDean), false);
  assert.equal(canManageInstitutionTenant(suspendedIt, 'inst-uls'), false);
  assert.equal(canViewInstitutionAnalytics(suspendedDean, 'inst-uls'), false);
});

test('admins with mustChangePassword cannot mutate accounts or view analytics until password is updated', () => {
  const pendingPwIt: PolicyActor = { ...ulsItAdmin, mustChangePassword: true };
  assert.equal(canAccessAdminConsole(pendingPwIt), true); // Allowed to reach password-change gate
  assert.equal(canManageInstitutionTenant(pendingPwIt, 'inst-uls'), false);
  assert.equal(canViewInstitutionAnalytics(pendingPwIt, 'inst-uls'), false);
  assert.equal(canCreateStaffWithRole(pendingPwIt, 'professor', 'inst-uls').allowed, false);
});

test('institution IT admins are strictly isolated to their own university tenant', () => {
  assert.equal(canManageInstitutions(ulsItAdmin), false);
  assert.equal(canManageInstitutions(platformAdmin), true);

  assert.equal(canManageInstitutionTenant(ulsItAdmin, 'inst-uls'), true);
  assert.equal(canManageInstitutionTenant(ulsItAdmin, 'inst-aub'), false);

  assert.equal(canCreateStaffWithRole(ulsItAdmin, 'professor', 'inst-uls').allowed, true);
  assert.equal(canCreateStaffWithRole(ulsItAdmin, 'academic_dean', 'inst-uls').allowed, true);
  assert.equal(canCreateStaffWithRole(ulsItAdmin, 'academic_dean', 'inst-aub').allowed, false);
  assert.equal(canCreateStaffWithRole(ulsItAdmin, 'professor', 'inst-aub').allowed, false);
  assert.equal(canCreateStaffWithRole(ulsItAdmin, 'platform_admin', 'inst-uls').allowed, false);

  // Cross-tenant deletion or password reset must fail
  assert.equal(
    canMutateTargetStaff(
      aubItAdmin,
      { id: 'staff-prof-1', role: 'professor', institutionId: 'inst-uls' },
      'delete'
    ).allowed,
    false
  );

  // Same-tenant professor and dean deletion succeeds for IT admin
  assert.equal(
    canMutateTargetStaff(
      ulsItAdmin,
      { id: 'staff-prof-1', role: 'professor', institutionId: 'inst-uls' },
      'delete'
    ).allowed,
    true
  );
  assert.equal(
    canMutateTargetStaff(
      ulsItAdmin,
      { id: 'staff-dean-uls', role: 'academic_dean', institutionId: 'inst-uls' },
      'delete'
    ).allowed,
    true
  );

  // Self-deletion is blocked
  assert.equal(
    canMutateTargetStaff(
      ulsItAdmin,
      { id: ulsItAdmin.id, role: 'institution_admin', institutionId: 'inst-uls' },
      'delete'
    ).allowed,
    false
  );
});

test('course reassignment enforces active educator/dean/admin in the same institution', () => {
  assert.equal(
    validateCourseReassignment(ulsItAdmin, 'inst-uls', {
      id: 'staff-prof-2',
      role: 'professor',
      institutionId: 'inst-uls',
      status: 'active',
    }).valid,
    true
  );

  // Teaching dean/chair or principal/admin in same institution can also own classes
  assert.equal(
    validateCourseReassignment(ulsItAdmin, 'inst-uls', {
      id: 'staff-dean-uls',
      role: 'academic_dean',
      institutionId: 'inst-uls',
      status: 'active',
    }).valid,
    true
  );
  assert.equal(
    validateCourseReassignment(ulsItAdmin, 'inst-uls', {
      id: 'staff-it-uls',
      role: 'institution_admin',
      institutionId: 'inst-uls',
      status: 'active',
    }).valid,
    true
  );

  // Cannot reassign to a platform_admin directly
  assert.equal(
    validateCourseReassignment(ulsItAdmin, 'inst-uls', {
      id: 'staff-plat-1',
      role: 'platform_admin',
      institutionId: 'inst-uls',
      status: 'active',
    }).valid,
    false
  );

  // Cannot reassign to a professor at a different university
  assert.equal(
    validateCourseReassignment(ulsItAdmin, 'inst-uls', {
      id: 'staff-prof-aub',
      role: 'professor',
      institutionId: 'inst-aub',
      status: 'active',
    }).valid,
    false
  );

  // Cannot reassign to a suspended professor
  assert.equal(
    validateCourseReassignment(ulsItAdmin, 'inst-uls', {
      id: 'staff-prof-suspended',
      role: 'professor',
      institutionId: 'inst-uls',
      status: 'suspended',
    }).valid,
    false
  );

  // Professor cannot reassign courses via admin policy
  assert.equal(
    validateCourseReassignment(professorActor, 'inst-uls', {
      id: 'staff-prof-2',
      role: 'professor',
      institutionId: 'inst-uls',
      status: 'active',
    }).valid,
    false
  );
});

test('password strength validation enforces minimum length and alphanumeric mix', () => {
  assert.equal(validatePasswordStrength('short1').valid, false);
  assert.equal(validatePasswordStrength('onlylettersab').valid, false);
  assert.equal(validatePasswordStrength('1234567890').valid, false);
  assert.equal(validatePasswordStrength('Faculty2026!').valid, true);
});
