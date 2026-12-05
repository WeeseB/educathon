import express, { type Request, type Response, type Router } from 'express';
import { z } from 'zod';
import { canAccessAdminConsole } from '../src/lib/rbacPolicy.ts';
import type { StaffAccountPublic } from '../src/types/rbac.ts';
import {
  authenticateStaffWithPassword,
  authenticateWithPlatformPasscode,
  changeOwnStaffPassword,
  claimInitialPlatformAdmin,
  createInstitutionTenant,
  createOrUpdateStudentByAdmin,
  createStaffAccountByAdmin,
  deleteStaffAccountByAdmin,
  getAdminBootstrapStatus,
  getInstitutionAdminWorkspace,
  listAccessibleInstitutions,
  reassignCourseByAdmin,
  resetStaffPasswordByAdmin,
  resetStudentPasswordByAdmin,
  setInstitutionTenantStatus,
  setStudentStatusByAdmin,
  updateStaffAccountByAdmin,
} from './rbacStore.ts';

export interface AdminRouterDeps {
  resolveStaffIdentity: (req: Request) => Promise<
    | { ok: true; identity: StaffAccountPublic }
    | { ok: false; status: number; error: string }
  >;
  rateLimit: (
    keyPrefix: string,
    maxRequests: number,
    windowMs: number
  ) => express.RequestHandler;
}

export function createAdminRouter(deps: AdminRouterDeps): Router {
  const router = express.Router();

  function requireStaffAllowPasswordChange(
    handler: (req: Request, res: Response, staff: StaffAccountPublic) => Promise<void> | void
  ) {
    return async (req: Request, res: Response) => {
      try {
        const resolved = await deps.resolveStaffIdentity(req);
        if (!resolved.ok) {
          res.status(resolved.status).json({ error: resolved.error });
          return;
        }
        await handler(req, res, resolved.identity);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error.' });
      }
    };
  }

  function requireAdminConsole(
    handler: (req: Request, res: Response, admin: StaffAccountPublic) => Promise<void> | void
  ) {
    return async (req: Request, res: Response) => {
      try {
        const resolved = await deps.resolveStaffIdentity(req);
        if (!resolved.ok) {
          res.status(resolved.status).json({ error: resolved.error });
          return;
        }
        const identity = resolved.identity;
        if (!canAccessAdminConsole(identity)) {
          res.status(403).json({
            error:
              'Forbidden: Only Institution IT Administrators and Platform Administrators can access the IT Console.',
          });
          return;
        }
        if (identity.mustChangePassword) {
          res.status(403).json({
            code: 'PASSWORD_CHANGE_REQUIRED',
            error: 'Change your temporary password before performing administrative actions.',
          });
          return;
        }
        await handler(req, res, identity);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error.' });
      }
    };
  }

  // =========================================================================
  // 1. STAFF & ADMIN AUTHENTICATION + FIRST-RUN BOOTSTRAP
  // =========================================================================
  router.get('/admin/bootstrap-status', (_req, res) => {
    res.json(getAdminBootstrapStatus());
  });

  router.post(
    '/admin/bootstrap',
    deps.rateLimit('admin_bootstrap', 10, 60_000),
    (req, res) => {
      const schema = z.object({
        fullName: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(160),
        password: z.string().min(8).max(128),
        institutionName: z.string().trim().min(2).max(160),
        institutionShortCode: z.string().trim().max(20).optional(),
        institutionDomain: z.string().trim().max(120).optional(),
        country: z.string().trim().max(80).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Enter valid administrator details, strong password, and institution name.',
        });
        return;
      }
      const result = claimInitialPlatformAdmin(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    }
  );

  router.post(
    '/auth/staff/login',
    deps.rateLimit('auth_staff', 30, 60_000),
    (req, res) => {
      const schema = z.object({
        email: z.string().trim().email().max(160),
        password: z.string().min(1).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Institutional email and password are required.' });
        return;
      }
      const result = authenticateStaffWithPassword(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  router.post(
    '/auth/staff/passcode-login',
    deps.rateLimit('auth_passcode', 15, 60_000),
    (req, res) => {
      const schema = z.object({
        passcode: z.string().min(1).max(256),
        email: z.string().trim().email().max(160).optional(),
        fullName: z.string().trim().max(120).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter the server Platform Administrator passcode.' });
        return;
      }
      const result = authenticateWithPlatformPasscode(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  router.get(
    '/auth/staff/me',
    requireStaffAllowPasswordChange((_req, res, identity) => {
      res.json({ identity });
    })
  );

  router.post(
    '/auth/staff/change-password',
    deps.rateLimit('auth_staff_pw', 20, 60_000),
    requireStaffAllowPasswordChange((req, res, identity) => {
      const schema = z.object({
        currentPassword: z.string().min(1).max(128),
        newPassword: z.string().min(8).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide your current password and a strong new password.' });
        return;
      }
      const result = changeOwnStaffPassword({
        staffId: identity.id,
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  // =========================================================================
  // 2. PLATFORM TENANT MANAGEMENT (/api/admin/institutions)
  // =========================================================================
  router.get(
    '/admin/institutions',
    requireAdminConsole((_req, res, admin) => {
      const institutions = listAccessibleInstitutions(admin);
      res.json({ institutions });
    })
  );

  router.post(
    '/admin/institutions',
    deps.rateLimit('admin_write', 30, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        name: z.string().trim().min(2).max(160),
        shortCode: z.string().trim().min(2).max(20),
        domain: z.string().trim().min(3).max(120),
        country: z.string().trim().min(2).max(80).default('Lebanon'),
        academicYear: z.string().trim().min(4).max(40).default('2026–2027'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Institution name, short code, and domain are required.' });
        return;
      }
      const result = createInstitutionTenant(admin, parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    })
  );

  router.patch(
    '/admin/institutions/:institutionId',
    deps.rateLimit('admin_write', 30, 60_000),
    requireAdminConsole((req, res, admin) => {
      const status = req.body?.status;
      if (status !== 'active' && status !== 'suspended') {
        res.status(400).json({ error: 'Status must be active or suspended.' });
        return;
      }
      const result = setInstitutionTenantStatus(admin, req.params.institutionId, status);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  // =========================================================================
  // 3. INSTITUTION IT ADMIN CONSOLE (FACULTY, COURSES, STUDENTS, AUDIT)
  // =========================================================================
  router.get(
    '/admin/institutions/:institutionId/workspace',
    requireAdminConsole((req, res, admin) => {
      const result = getInstitutionAdminWorkspace(admin, req.params.institutionId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/admin/institutions/:institutionId/staff',
    deps.rateLimit('admin_write', 40, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        role: z.enum(['institution_admin', 'professor']),
        fullName: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(160),
        title: z.string().trim().max(80).optional(),
        department: z.string().trim().max(120).optional(),
        temporaryPassword: z.string().min(8).max(128),
        mustChangePassword: z.boolean().optional().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Full name, valid institutional email, and strong temporary password are required.',
        });
        return;
      }
      const result = createStaffAccountByAdmin(admin, {
        institutionId: req.params.institutionId,
        ...parsed.data,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    })
  );

  router.patch(
    '/admin/staff/:staffId',
    deps.rateLimit('admin_write', 40, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        fullName: z.string().trim().min(2).max(120).optional(),
        title: z.string().trim().max(80).optional(),
        department: z.string().trim().max(120).optional(),
        status: z.enum(['active', 'suspended']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid staff update payload.' });
        return;
      }
      const result = updateStaffAccountByAdmin(admin, req.params.staffId, parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/admin/staff/:staffId/reset-password',
    deps.rateLimit('admin_write', 30, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        temporaryPassword: z.string().min(8).max(128),
        mustChangePassword: z.boolean().optional().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter a temporary password of at least 8 characters.' });
        return;
      }
      const result = resetStaffPasswordByAdmin(
        admin,
        req.params.staffId,
        parsed.data.temporaryPassword,
        parsed.data.mustChangePassword
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.delete(
    '/admin/staff/:staffId',
    deps.rateLimit('admin_write', 30, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        reassignCoursesToProfessorId: z.string().trim().max(128).nullable().optional(),
        allowUnassignedCourses: z.boolean().optional().default(false),
      });
      const parsed = schema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid deletion parameters.' });
        return;
      }
      const result = deleteStaffAccountByAdmin(admin, req.params.staffId, parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/admin/courses/:courseId/reassign',
    deps.rateLimit('admin_write', 30, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        newProfessorId: z.string().trim().min(1).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Target professor ID is required.' });
        return;
      }
      const result = reassignCourseByAdmin(admin, req.params.courseId, parsed.data.newProfessorId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/admin/institutions/:institutionId/students',
    deps.rateLimit('admin_write', 60, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        studentId: z.string().trim().min(1).max(40),
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        email: z.string().trim().max(160).optional(),
        temporaryPassword: z.string().min(8).max(128),
        mustChangePassword: z.boolean().optional().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Student ID, first name, last name, and temporary password (8+ chars) are required.',
        });
        return;
      }
      const result = createOrUpdateStudentByAdmin(admin, req.params.institutionId, parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    })
  );

  router.post(
    '/admin/institutions/:institutionId/students/:studentUserId/reset-password',
    deps.rateLimit('admin_write', 40, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        temporaryPassword: z.string().min(8).max(128),
        mustChangePassword: z.boolean().optional().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Temporary password must be at least 8 characters.' });
        return;
      }
      const result = resetStudentPasswordByAdmin(
        admin,
        req.params.institutionId,
        req.params.studentUserId,
        parsed.data.temporaryPassword,
        parsed.data.mustChangePassword
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.patch(
    '/admin/institutions/:institutionId/students/:studentUserId',
    deps.rateLimit('admin_write', 40, 60_000),
    requireAdminConsole((req, res, admin) => {
      const status = req.body?.accountStatus;
      if (status !== 'active' && status !== 'suspended') {
        res.status(400).json({ error: 'accountStatus must be active or suspended.' });
        return;
      }
      const result = setStudentStatusByAdmin(
        admin,
        req.params.institutionId,
        req.params.studentUserId,
        status
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  return router;
}
