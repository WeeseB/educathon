import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessAdminConsole,
  canCreateStaffWithRole,
  canManageInstitutions,
  canManageInstitutionTenant,
  canMutateTargetStaff,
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

test('professors and students are strictly blocked from the IT Admin Console', () => {
  assert.equal(canAccessAdminConsole(professorActor), false);
  assert.equal(canAccessAdminConsole(studentActor), false);
  assert.equal(canAccessAdminConsole(null), false);
  assert.equal(canAccessAdminConsole(ulsItAdmin), true);
  assert.equal(canAccessAdminConsole(platformAdmin), true);
});

test('suspended admins immediately lose console and tenant management access', () => {
  const suspendedIt: PolicyActor = { ...ulsItAdmin, status: 'suspended' };
  assert.equal(canAccessAdminConsole(suspendedIt), false);
  assert.equal(canManageInstitutionTenant(suspendedIt, 'inst-uls'), false);
});

test('admins with mustChangePassword cannot mutate accounts until password is updated', () => {
  const pendingPwIt: PolicyActor = { ...ulsItAdmin, mustChangePassword: true };
  assert.equal(canAccessAdminConsole(pendingPwIt), true); // Allowed to reach password-change gate
  assert.equal(canManageInstitutionTenant(pendingPwIt, 'inst-uls'), false);
  assert.equal(canCreateStaffWithRole(pendingPwIt, 'professor', 'inst-uls').allowed, false);
});

test('institution IT admins are strictly isolated to their own university tenant', () => {
  assert.equal(canManageInstitutions(ulsItAdmin), false);
  assert.equal(canManageInstitutions(platformAdmin), true);

  assert.equal(canManageInstitutionTenant(ulsItAdmin, 'inst-uls'), true);
  assert.equal(canManageInstitutionTenant(ulsItAdmin, 'inst-aub'), false);

  assert.equal(canCreateStaffWithRole(ulsItAdmin, 'professor', 'inst-uls').allowed, true);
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

  // Same-tenant professor deletion succeeds for IT admin
  assert.equal(
    canMutateTargetStaff(
      ulsItAdmin,
      { id: 'staff-prof-1', role: 'professor', institutionId: 'inst-uls' },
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

test('course reassignment enforces active professor in the same institution', () => {
  assert.equal(
    validateCourseReassignment(ulsItAdmin, 'inst-uls', {
      id: 'staff-prof-2',
      role: 'professor',
      institutionId: 'inst-uls',
      status: 'active',
    }).valid,
    true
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
