import express, { type Request, type Response, type Router } from 'express';
import { z } from 'zod';
import { canAccessAdminConsole } from '../src/lib/rbacPolicy.ts';
import type { StaffAccountPublic } from '../src/types/rbac.ts';
import {
  verifyParentSessionToken,
  verifyStudentAccountToken,
} from './academicStore.ts';
import {
  authenticateStaffWithPassword,
  authenticateWithPlatformPasscode,
  bulkCreateStaffByAdmin,
  bulkImportStudentsByAdmin,
  changeOwnStaffPassword,
  claimInitialPlatformAdmin,
  createInstitutionTenant,
  createOrUpdateStudentByAdmin,
  createStaffAccountByAdmin,
  deleteStaffAccountByAdmin,
  eraseStudentGdprByAdmin,
  exchangeGoogleStaffSession,
  exportInstitutionAuditCsvByAdmin,
  exportStudentGdprDataByAdmin,
  getAdminBootstrapStatus,
  getInstitutionalAnalyticsOverview,
  getInstitutionAdminWorkspace,
  issueParentAccessByAdmin,
  listAccessibleInstitutions,
  listPublicInstitutions,
  manageCourseCollaboratorByAdmin,
  reassignCourseByAdmin,
  resetStaffPasswordByAdmin,
  resetStudentPasswordByAdmin,
  setCourseArchivedByAdmin,
  updateInstitutionTenant,
  updateStaffAccountByAdmin,
  updateStudentProfileByAdmin,
  verifyStaffBearerToken,
} from './rbacStore.ts';
import {
  clearAuthSessionCookies,
  ensureCsrfCookie,
  getClientIp,
  parseCookies,
  SESSION_COOKIE_NAMES,
  setAuthSessionCookie,
} from './securityMiddleware.ts';

export interface AdminRouterDeps {
  resolveStaffIdentity: (req: Request) => Promise<
    | { ok: true; identity: StaffAccountPublic }
    | { ok: false; status: number; error: string }
  >;
  verifyGoogleIdToken: (
    idToken: string
  ) => Promise<{ uid: string; email?: string; name?: string; emailVerified?: boolean } | null>;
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
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 500;
        res.status(status).json({ error: err instanceof Error ? err.message : 'Server error.' });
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
              'Forbidden: Only Platform Administrators, Institution IT Administrators, and Academic Deans can access the Admin Console.',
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
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 500;
        res.status(status).json({ error: err instanceof Error ? err.message : 'Server error.' });
      }
    };
  }

  // =========================================================================
  // 0. PUBLIC INSTITUTION DIRECTORY & UNIFIED SESSION / LOGOUT
  // =========================================================================
  router.get('/public/institutions', (_req, res) => {
    res.json({ institutions: listPublicInstitutions() });
  });

  router.get('/auth/session', async (req, res) => {
    const csrfToken = ensureCsrfCookie(req, res);
    const cookies = parseCookies(req);
    const authHeader = req.headers.authorization;
    const bearer =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : null;

    let staffIdentity: StaffAccountPublic | null = verifyStaffBearerToken(
      cookies[SESSION_COOKIE_NAMES.staff] || bearer
    );
    if (!staffIdentity && bearer) {
      const resolved = await deps.resolveStaffIdentity(req);
      if (resolved.ok) staffIdentity = resolved.identity;
    }

    const studentIdentity = verifyStudentAccountToken(
      cookies[SESSION_COOKIE_NAMES.student] || bearer
    );
    const parentIdentity = verifyParentSessionToken(
      cookies[SESSION_COOKIE_NAMES.parent] || bearer
    );

    res.json({
      staffIdentity,
      studentIdentity,
      parentIdentity,
      csrfToken,
    });
  });

  router.post('/auth/logout', (req, res) => {
    const rawScope = req.body?.scope;
    const scope: 'all' | 'staff' | 'student' | 'parent' =
      rawScope === 'staff' || rawScope === 'student' || rawScope === 'parent'
        ? rawScope
        : 'all';
    clearAuthSessionCookies(res, scope);
    res.json({ ok: true, scope });
  });

  // =========================================================================
  // 1. STAFF & ADMIN AUTHENTICATION + HARDENED FIRST-RUN BOOTSTRAP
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
        institutionType: z.enum(['university', 'school']).optional(),
        termStructure: z.enum(['semester_15w', 'trimester_36w', 'quarter_36w']).optional(),
        setupToken: z.string().trim().max(256).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Enter valid administrator details, strong password, and institution name.',
        });
        return;
      }
      const headerToken =
        typeof req.headers['x-setup-token'] === 'string'
          ? req.headers['x-setup-token'].trim()
          : undefined;

      const result = claimInitialPlatformAdmin({
        ...parsed.data,
        setupToken: parsed.data.setupToken || headerToken,
        clientIp: getClientIp(req),
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      setAuthSessionCookie(res, 'staff', result.token);
      const csrfToken = ensureCsrfCookie(req, res);
      res.status(201).json({ ...result, csrfToken });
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
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        res.status(result.status).json({ error: result.error });
        return;
      }
      setAuthSessionCookie(res, 'staff', result.token);
      const csrfToken = ensureCsrfCookie(req, res);
      res.json({ ...result, csrfToken });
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
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        res.status(result.status).json({ error: result.error });
        return;
      }
      setAuthSessionCookie(res, 'staff', result.token);
      const csrfToken = ensureCsrfCookie(req, res);
      res.json({ ...result, csrfToken });
    }
  );

  router.post(
    '/auth/staff/google-session',
    deps.rateLimit('auth_staff_google', 25, 60_000),
    async (req, res) => {
      try {
        const authHeader = req.headers.authorization;
        const headerToken =
          typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
            ? authHeader.slice(7).trim()
            : '';
        const bodyToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
        const idToken = bodyToken || headerToken;
        if (!idToken) {
          res.status(400).json({ error: 'Firebase Google ID token is required.' });
          return;
        }
        const fbUser = await deps.verifyGoogleIdToken(idToken);
        if (!fbUser) {
          res.status(401).json({ error: 'Invalid or expired Google sign-in token.' });
          return;
        }
        const exchanged = exchangeGoogleStaffSession({
          email: fbUser.email,
          emailVerified: fbUser.emailVerified,
          displayName: fbUser.name || fbUser.email,
        });
        if (!exchanged.ok) {
          res.status(exchanged.status).json({ error: exchanged.error });
          return;
        }
        setAuthSessionCookie(res, 'staff', exchanged.token);
        const csrfToken = ensureCsrfCookie(req, res);
        res.json({ ...exchanged, csrfToken });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Google SSO error.' });
      }
    }
  );

  router.get(
    '/auth/staff/me',
    requireStaffAllowPasswordChange((req, res, identity) => {
      const csrfToken = ensureCsrfCookie(req, res);
      res.json({ identity, csrfToken });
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
        res
          .status(400)
          .json({ error: 'Provide your current password and a strong new password.' });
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
      setAuthSessionCookie(res, 'staff', result.token);
      const csrfToken = ensureCsrfCookie(req, res);
      res.json({ ...result, csrfToken });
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
        institutionType: z.enum(['university', 'school']).optional(),
        termStructure: z.enum(['semester_15w', 'trimester_36w', 'quarter_36w']).optional(),
        minorPrivacyMode: z.boolean().optional(),
        ssoGoogleEnabled: z.boolean().optional(),
        parentPortalEnabled: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: 'Institution name, short code, and domain are required.' });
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
      const schema = z.object({
        name: z.string().trim().min(2).max(160).optional(),
        shortCode: z.string().trim().min(2).max(20).optional(),
        domain: z.string().trim().min(3).max(120).optional(),
        country: z.string().trim().min(2).max(80).optional(),
        academicYear: z.string().trim().min(4).max(40).optional(),
        institutionType: z.enum(['university', 'school']).optional(),
        termStructure: z.enum(['semester_15w', 'trimester_36w', 'quarter_36w']).optional(),
        minorPrivacyMode: z.boolean().optional(),
        ssoGoogleEnabled: z.boolean().optional(),
        parentPortalEnabled: z.boolean().optional(),
        status: z.enum(['active', 'suspended']).optional(),
      });
      const parsed = schema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid institution settings payload.' });
        return;
      }
      const result = updateInstitutionTenant(admin, req.params.institutionId, parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  // =========================================================================
  // 3. INSTITUTION WORKSPACE, ANALYTICS & AUDIT CSV EXPORT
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

  router.get(
    '/admin/institutions/:institutionId/analytics',
    requireAdminConsole((req, res, admin) => {
      const result = getInstitutionalAnalyticsOverview(admin, req.params.institutionId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ analytics: result.analytics });
    })
  );

  router.get(
    '/admin/institutions/:institutionId/audit-export.csv',
    requireAdminConsole((req, res, admin) => {
      const result = exportInstitutionAuditCsvByAdmin(admin, req.params.institutionId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="ConceptLens_Audit_${result.shortCode}.csv"`
      );
      res.send(result.csv);
    })
  );

  // =========================================================================
  // 4. STAFF & BULK STAFF PROVISIONING
  // =========================================================================
  router.post(
    '/admin/institutions/:institutionId/staff',
    deps.rateLimit('admin_write', 40, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        role: z.enum(['platform_admin', 'institution_admin', 'academic_dean', 'professor']),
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
          error:
            'Full name, valid institutional email, and strong temporary password are required.',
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

  router.post(
    '/admin/institutions/:institutionId/staff/bulk',
    deps.rateLimit('admin_bulk', 15, 60_000),
    requireAdminConsole((req, res, admin) => {
      const rowSchema = z.object({
        role: z.enum(['institution_admin', 'academic_dean', 'professor']).optional(),
        fullName: z.string().trim().max(120),
        email: z.string().trim().max(160),
        title: z.string().trim().max(80).optional(),
        department: z.string().trim().max(120).optional(),
        temporaryPassword: z.string().max(128).optional(),
      });
      const schema = z.object({
        staff: z.array(rowSchema).min(1).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a non-empty staff array (up to 500 rows).' });
        return;
      }
      const result = bulkCreateStaffByAdmin(
        admin,
        req.params.institutionId,
        parsed.data.staff
      );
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
        role: z.enum(['institution_admin', 'academic_dean', 'professor']).optional(),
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
        res
          .status(400)
          .json({ error: 'Enter a temporary password of at least 8 characters.' });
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

  // =========================================================================
  // 5. COURSE CONTINUITY, COLLABORATORS & ARCHIVE
  // =========================================================================
  router.post(
    '/admin/courses/:courseId/reassign',
    deps.rateLimit('admin_write', 30, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        newProfessorId: z.string().trim().min(1).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Target educator ID is required.' });
        return;
      }
      const result = reassignCourseByAdmin(
        admin,
        req.params.courseId,
        parsed.data.newProfessorId
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/admin/courses/:courseId/collaborators',
    deps.rateLimit('admin_write', 40, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        staffId: z.string().trim().max(160).optional(),
        email: z.string().trim().max(160).optional(),
        role: z.enum(['co_teacher', 'ta_grader']).default('co_teacher'),
      });
      const parsed = schema.safeParse(req.body ?? {});
      const identifier = parsed.success ? parsed.data.staffId || parsed.data.email : '';
      if (!parsed.success || !identifier) {
        res.status(400).json({ error: 'staffId or email is required.' });
        return;
      }
      const result = manageCourseCollaboratorByAdmin(
        admin,
        req.params.courseId,
        'add',
        identifier,
        parsed.data.role
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    })
  );

  router.delete(
    '/admin/courses/:courseId/collaborators/:staffId',
    deps.rateLimit('admin_write', 40, 60_000),
    requireAdminConsole((req, res, admin) => {
      const result = manageCourseCollaboratorByAdmin(
        admin,
        req.params.courseId,
        'remove',
        req.params.staffId
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.patch(
    '/admin/courses/:courseId/archive',
    deps.rateLimit('admin_write', 30, 60_000),
    requireAdminConsole((req, res, admin) => {
      const archived = req.body?.archived !== false;
      const result = setCourseArchivedByAdmin(admin, req.params.courseId, archived);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  // =========================================================================
  // 6. STUDENT DIRECTORY, BULK PROVISIONING, LIFECYCLE, GDPR & PARENT ACCESS
  // =========================================================================
  router.post(
    '/admin/institutions/:institutionId/students',
    deps.rateLimit('admin_write', 60, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        studentId: z.string().trim().min(1).max(40),
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        email: z.string().trim().max(160).optional(),
        gradeLevel: z.string().trim().max(40).optional(),
        homeroom: z.string().trim().max(60).optional(),
        guardianName: z.string().trim().max(120).optional(),
        guardianEmail: z.string().trim().max(160).optional(),
        temporaryPassword: z.string().min(8).max(128),
        mustChangePassword: z.boolean().optional().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            'Student ID, first name, last name, and temporary password (8+ chars) are required.',
        });
        return;
      }
      const result = createOrUpdateStudentByAdmin(
        admin,
        req.params.institutionId,
        parsed.data
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    })
  );

  router.post(
    '/admin/institutions/:institutionId/students/bulk',
    deps.rateLimit('admin_bulk', 15, 60_000),
    requireAdminConsole((req, res, admin) => {
      const rowSchema = z.object({
        studentId: z.string().max(40),
        firstName: z.string().max(80),
        lastName: z.string().max(80),
        email: z.string().max(160).optional(),
        gradeLevel: z.string().max(40).optional(),
        homeroom: z.string().max(60).optional(),
        guardianName: z.string().max(120).optional(),
        guardianEmail: z.string().max(160).optional(),
        temporaryPassword: z.string().max(128).optional(),
        courseId: z.string().max(128).optional(),
        groupName: z.string().max(80).optional(),
      });
      const schema = z.object({
        students: z.array(rowSchema).min(1).max(1000),
        courseId: z.string().max(128).optional(),
        generatePasswords: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a non-empty students array (up to 1,000 rows).' });
        return;
      }
      const result = bulkImportStudentsByAdmin(
        admin,
        req.params.institutionId,
        parsed.data.students,
        {
          courseId: parsed.data.courseId,
          generatePasswords: parsed.data.generatePasswords,
        }
      );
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

  const studentProfilePatchSchema = z.object({
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    studentId: z.string().trim().min(1).max(40).optional(),
    email: z.string().trim().max(160).nullable().optional(),
    gradeLevel: z.string().trim().max(40).nullable().optional(),
    homeroom: z.string().trim().max(60).nullable().optional(),
    guardianName: z.string().trim().max(120).nullable().optional(),
    guardianEmail: z.string().trim().max(160).nullable().optional(),
    accountStatus: z.enum(['active', 'suspended', 'graduated', 'archived']).optional(),
  });

  router.patch(
    '/admin/institutions/:institutionId/students/:studentUserId',
    deps.rateLimit('admin_write', 40, 60_000),
    requireAdminConsole((req, res, admin) => {
      const parsed = studentProfilePatchSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid student profile or lifecycle update.' });
        return;
      }
      const result = updateStudentProfileByAdmin(
        admin,
        req.params.studentUserId,
        parsed.data,
        req.params.institutionId
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.patch(
    '/admin/students/:userId',
    deps.rateLimit('admin_write', 40, 60_000),
    requireAdminConsole((req, res, admin) => {
      const parsed = studentProfilePatchSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid student profile update payload.' });
        return;
      }
      const result = updateStudentProfileByAdmin(admin, req.params.userId, parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.get(
    '/admin/students/:userId/export-gdpr',
    deps.rateLimit('admin_gdpr', 20, 60_000),
    requireAdminConsole((req, res, admin) => {
      const result = exportStudentGdprDataByAdmin(admin, req.params.userId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="ConceptLens_GDPR_Export_${req.params.userId}.json"`
      );
      res.json(result.exportPackage);
    })
  );

  router.delete(
    '/admin/students/:userId/gdpr-erase',
    deps.rateLimit('admin_gdpr', 20, 60_000),
    requireAdminConsole((req, res, admin) => {
      const result = eraseStudentGdprByAdmin(admin, req.params.userId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/admin/students/:userId/parent-access',
    deps.rateLimit('admin_write', 30, 60_000),
    requireAdminConsole((req, res, admin) => {
      const schema = z.object({
        fullName: z.string().trim().max(120).optional(),
        email: z.string().trim().max(160).optional(),
        relationship: z.string().trim().max(60).optional(),
        temporaryPasscode: z.string().min(8).max(128).optional(),
        accessCodeId: z.string().trim().max(24).optional(),
      });
      const parsed = schema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid parent access provisioning parameters.' });
        return;
      }
      const result = issueParentAccessByAdmin(admin, req.params.userId, parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    })
  );

  return router;
}
