import express, { type Request, type Response, type Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { ParentGuardianPublic } from '../src/types/rbac.ts';
import {
  analyzeExaminationWithGemini,
  extractRubricWithGemini,
  extractSyllabusWithGemini,
  generateCourseReportCommentaryWithGemini,
  suggestExamFromBankWithGemini,
} from './academicGemini.ts';
import {
  addBankExercise,
  addCourseCollaboratorByOwner,
  appendAuditLog,
  authenticateParentGuardian,
  authenticateStudentAccount,
  authenticateStudentWithGoogle,
  changeStudentOwnPassword,
  checkBankSelection,
  commitGradeImport,
  createCourseRecord,
  createOrUpdateAssessment,
  createTestFromBank,
  DEFAULT_INSTITUTION_ID,
  deleteBankExercise,
  deleteDraftAssessment,
  enrollSingleStudent,
  exportCourseReportXlsx,
  generateAssessmentGradeTemplateXlsx,
  generateRosterTemplateXlsx,
  getBankForAi,
  getCourseAnalytics,
  getFullCourseBundleForProfessor,
  getParentPortalOverview,
  getStudentCourseWorkspace,
  importExerciseBankFromAssessments,
  linkLiveSessionToCourse,
  listCoursesForProfessor,
  listEnrolledCoursesForStudent,
  listExerciseBank,
  previewGradeImport,
  previewRosterImport,
  removeCourseCollaboratorByOwner,
  saveGradesBatch,
  SaveRubricEvaluationSchema,
  SaveRubricInputSchema,
  saveRubric,
  saveRubricEvaluation,
  setAssessmentReleaseStatus,
  setCourseStudentPassword,
  suggestBankSelectionDeterministic,
  universityIdentityProvider,
  updateBankExercise,
  updateCourseRecord,
  updateEnrolmentStatus,
  verifyParentSessionToken,
  verifyStudentAccountToken,
  type AuthenticatedStudentIdentity,
} from './academicStore.ts';
import { withTransaction } from './sqliteDb.ts';
import {
  ensureCsrfCookie,
  parseCookies,
  SESSION_COOKIE_NAMES,
  setAuthSessionCookie,
} from './securityMiddleware.ts';

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/octet-stream',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB cap
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase();
    const okExt =
      ext.endsWith('.pdf') ||
      ext.endsWith('.docx') ||
      ext.endsWith('.xlsx') ||
      ext.endsWith('.xls') ||
      ext.endsWith('.csv') ||
      ext.endsWith('.txt');
    if (okExt || ALLOWED_DOC_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      const err = new Error('Unsupported file format. Upload PDF, DOCX, XLSX, CSV, or TXT.') as Error & {
        status: number;
      };
      err.status = 400;
      cb(err);
    }
  },
});

export interface AcademicRouterDeps {
  resolveTeacherAuth: (
    req: Request
  ) => Promise<{
    uid: string;
    displayName?: string;
    institutionId?: string;
    institutionName?: string;
  } | null>;
  verifyGoogleIdToken: (
    idToken: string
  ) => Promise<{ uid: string; email?: string; name?: string; emailVerified?: boolean } | null>;
  rateLimit: (
    keyPrefix: string,
    maxRequests: number,
    windowMs: number
  ) => express.RequestHandler;
}

function resolveErrorStatus(err: unknown): number {
  const status = (err as { status?: unknown })?.status;
  return typeof status === 'number' && status >= 400 && status < 600 ? status : 500;
}

export function createAcademicRouter(deps: AcademicRouterDeps): Router {
  const router = express.Router();

  function requireProfessor(
    handler: (
      req: Request,
      res: Response,
      prof: { uid: string; displayName: string; institutionId: string; institutionName: string }
    ) => Promise<void> | void
  ) {
    return async (req: Request, res: Response) => {
      try {
        const auth = await deps.resolveTeacherAuth(req);
        if (!auth) {
          res.status(401).json({
            error:
              'Professor authentication required. Sign in with your institutional credentials.',
          });
          return;
        }
        await handler(req, res, {
          uid: auth.uid,
          displayName: auth.displayName || 'Professor',
          institutionId: auth.institutionId || DEFAULT_INSTITUTION_ID,
          institutionName: auth.institutionName || 'University Institution',
        });
      } catch (err) {
        res
          .status(resolveErrorStatus(err))
          .json({ error: err instanceof Error ? err.message : 'Server error.' });
      }
    };
  }

  function requireStudent(
    handler: (
      req: Request,
      res: Response,
      student: AuthenticatedStudentIdentity
    ) => Promise<void> | void,
    options?: { allowMustChangePassword?: boolean }
  ) {
    return async (req: Request, res: Response) => {
      try {
        const header = req.headers.authorization;
        const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
        const cookieToken = parseCookies(req)[SESSION_COOKIE_NAMES.student] || null;
        const student = verifyStudentAccountToken(bearer || cookieToken);
        if (!student) {
          res.status(401).json({
            error: 'Student authentication required. Sign in with your Student ID and password.',
          });
          return;
        }
        if (student.mustChangePassword && !options?.allowMustChangePassword) {
          res.status(403).json({
            code: 'PASSWORD_CHANGE_REQUIRED',
            error: 'Please set a new personal password before accessing your courses.',
          });
          return;
        }
        await handler(req, res, student);
      } catch (err) {
        res
          .status(resolveErrorStatus(err))
          .json({ error: err instanceof Error ? err.message : 'Server error.' });
      }
    };
  }

  function requireParent(
    handler: (
      req: Request,
      res: Response,
      guardian: ParentGuardianPublic
    ) => Promise<void> | void
  ) {
    return async (req: Request, res: Response) => {
      try {
        const header = req.headers.authorization;
        const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
        const cookieToken = parseCookies(req)[SESSION_COOKIE_NAMES.parent] || null;
        const guardian = verifyParentSessionToken(bearer || cookieToken);
        if (!guardian) {
          res.status(401).json({
            error: 'Parent / Guardian authentication required. Sign in with your Access Code and passcode.',
          });
          return;
        }
        await handler(req, res, guardian);
      } catch (err) {
        res
          .status(resolveErrorStatus(err))
          .json({ error: err instanceof Error ? err.message : 'Server error.' });
      }
    };
  }

  // =========================================================================
  // 1. AUTHENTICATION (Multi-Tenant Student Identity, Google SSO & Parent Portal)
  // =========================================================================
  router.get('/auth/providers', (_req, res) => {
    res.json({
      studentIdentityProvider: {
        id: universityIdentityProvider.providerId,
        label: universityIdentityProvider.label,
        isInstitutionalSsoActive: universityIdentityProvider.isInstitutionalSsoActive,
        supportedFutureProviders: ['Google Workspace SSO', 'Institutional OIDC', 'SAML 2.0'],
      },
    });
  });

  router.post(
    '/auth/student/login',
    deps.rateLimit('auth_student', 40, 60_000),
    (req, res) => {
      const schema = z.object({
        studentId: z.string().trim().min(1).max(40),
        password: z.string().min(4).max(128),
        institutionId: z.string().trim().max(64).optional(),
        institutionShortCode: z.string().trim().max(24).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Student ID and password are both required.' });
        return;
      }
      const result = authenticateStudentAccount(parsed.data);
      if (!result.ok) {
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        res.status(result.status).json({
          ...(result.code ? { code: result.code } : {}),
          ...(result.ambiguous ? { ambiguous: true } : {}),
          error: result.error,
        });
        return;
      }
      setAuthSessionCookie(res, 'student', result.token);
      const csrfToken = ensureCsrfCookie(req, res);
      res.json({
        ok: true,
        token: result.token,
        identity: result.identity,
        csrfToken,
      });
    }
  );

  router.post(
    '/auth/student/google-session',
    deps.rateLimit('auth_student_google', 25, 60_000),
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
        const result = authenticateStudentWithGoogle({
          email: fbUser.email,
          emailVerified: fbUser.emailVerified,
          institutionId:
            typeof req.body?.institutionId === 'string' ? req.body.institutionId : undefined,
          institutionShortCode:
            typeof req.body?.institutionShortCode === 'string'
              ? req.body.institutionShortCode
              : undefined,
        });
        if (!result.ok) {
          res.status(result.status).json({
            ...(result.code ? { code: result.code } : {}),
            ...(result.ambiguous ? { ambiguous: true } : {}),
            error: result.error,
          });
          return;
        }
        setAuthSessionCookie(res, 'student', result.token);
        const csrfToken = ensureCsrfCookie(req, res);
        res.json({
          ok: true,
          token: result.token,
          identity: result.identity,
          csrfToken,
        });
      } catch (err) {
        res
          .status(resolveErrorStatus(err))
          .json({ error: err instanceof Error ? err.message : 'Student Google SSO error.' });
      }
    }
  );

  router.get(
    '/auth/student/me',
    requireStudent(
      (req, res, student) => {
        const csrfToken = ensureCsrfCookie(req, res);
        res.json({ identity: student, csrfToken });
      },
      { allowMustChangePassword: true }
    )
  );

  router.post(
    '/auth/student/change-password',
    deps.rateLimit('auth_student_pw', 20, 60_000),
    requireStudent(
      (req, res, student) => {
        const schema = z.object({
          currentPassword: z.string().min(1).max(128),
          newPassword: z.string().min(8).max(128),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Enter your current password and a strong new password.' });
          return;
        }
        const result = changeStudentOwnPassword({
          userId: student.userId,
          currentPassword: parsed.data.currentPassword,
          newPassword: parsed.data.newPassword,
        });
        if (!result.ok) {
          res.status(result.status ?? 400).json({ error: result.error });
          return;
        }
        setAuthSessionCookie(res, 'student', result.token);
        const csrfToken = ensureCsrfCookie(req, res);
        res.json({ ...result, csrfToken });
      },
      { allowMustChangePassword: true }
    )
  );

  router.post(
    '/auth/parent/login',
    deps.rateLimit('auth_parent', 30, 60_000),
    (req, res) => {
      const schema = z.object({
        accessCodeId: z.string().trim().min(3).max(32),
        passcode: z.string().min(1).max(128).optional(),
        password: z.string().min(1).max(128).optional(),
        institutionId: z.string().trim().max(64).optional(),
        institutionShortCode: z.string().trim().max(24).optional(),
      });
      const parsed = schema.safeParse(req.body);
      const passcode = parsed.success ? parsed.data.passcode || parsed.data.password : '';
      if (!parsed.success || !passcode) {
        res.status(400).json({ error: 'Parent Access Code and passcode are required.' });
        return;
      }
      const result = authenticateParentGuardian({
        accessCodeId: parsed.data.accessCodeId,
        passcode,
        institutionId: parsed.data.institutionId,
        institutionShortCode: parsed.data.institutionShortCode,
      });
      if (!result.ok) {
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        res.status(result.status).json({
          ...(result.code ? { code: result.code } : {}),
          ...(result.ambiguous ? { ambiguous: true } : {}),
          error: result.error,
        });
        return;
      }
      setAuthSessionCookie(res, 'parent', result.token);
      const csrfToken = ensureCsrfCookie(req, res);
      res.json({
        ok: true,
        token: result.token,
        identity: result.identity,
        csrfToken,
      });
    }
  );

  router.get(
    '/parent/overview',
    requireParent((_req, res, guardian) => {
      const overview = getParentPortalOverview(guardian.id);
      if (!overview) {
        res.status(403).json({
          error: 'Parent Portal access is unavailable or inactive for this institution.',
        });
        return;
      }
      res.json(overview);
    })
  );

  // =========================================================================
  // 2. PROFESSOR COURSE MANAGEMENT, COLLABORATORS & AI SYLLABUS EXTRACTION
  // =========================================================================
  router.get(
    '/academic/courses',
    requireProfessor((_req, res, prof) => {
      const courses = listCoursesForProfessor(prof.uid);
      res.json({ courses });
    })
  );

  router.post(
    '/academic/syllabus/extract',
    deps.rateLimit('ai_syllabus', 10, 60_000),
    upload.single('file'),
    requireProfessor(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Upload a syllabus file (PDF, DOCX, or TXT).' });
        return;
      }
      const draft = await extractSyllabusWithGemini({
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        buffer: req.file.buffer,
      });
      res.json({ draft, fileName: req.file.originalname, mimeType: req.file.mimetype });
    })
  );

  router.post(
    '/academic/courses',
    deps.rateLimit('create_course', 20, 60_000),
    requireProfessor((req, res, prof) => {
      const body = req.body;
      if (!body?.courseCode || !body?.courseTitle) {
        res.status(400).json({ error: 'Course code and course title are required.' });
        return;
      }
      const course = createCourseRecord({
        ownerId: prof.uid,
        ownerName: prof.displayName,
        courseInput: {
          institutionId: prof.institutionId,
          institutionName: String(body.institutionName || prof.institutionName).trim(),
          institutionType:
            body.institutionType === 'school' || body.institutionType === 'university'
              ? body.institutionType
              : undefined,
          gradeLevel: typeof body.gradeLevel === 'string' ? body.gradeLevel.trim() || undefined : undefined,
          faculty: String(body.faculty || '').trim(),
          department: String(body.department || '').trim(),
          programme: String(body.programme || '').trim(),
          academicTerm: String(body.academicTerm || 'Fall 2026').trim(),
          academicYear: String(body.academicYear || '2026–2027').trim(),
          courseCode: String(body.courseCode).trim(),
          courseTitle: String(body.courseTitle).trim(),
          section: String(body.section || 'Section 1').trim(),
          academicLevel: body.academicLevel || 'Undergraduate',
          courseType: String(body.courseType || 'Lecture').trim(),
          credits: typeof body.credits === 'number' ? body.credits : null,
          teachingLanguage: String(body.teachingLanguage || 'English').trim(),
          prerequisites: String(body.prerequisites || '').trim(),
          passingGrade: String(body.passingGrade || '').trim(),
          textbook: String(body.textbook || '').trim() || undefined,
          description: String(body.description || '').trim(),
          objectives: Array.isArray(body.objectives) ? body.objectives : [],
          totalWeeks: Number(body.totalWeeks) || 15,
          currentWeek: Number(body.currentWeek) || 1,
          semesterStartDate: body.semesterStartDate || null,
          isDemonstrationCourse: false,
          activeSyllabusVersion: 1,
          syllabusVersions: Array.isArray(body.syllabusVersions)
            ? body.syllabusVersions
            : [
                {
                  version: 1,
                  status: 'approved',
                  createdAt: new Date().toISOString(),
                  approvedAt: new Date().toISOString(),
                  approvedBy: prof.displayName,
                  sourceMethod:
                    body.sourceMethod === 'ai_syllabus_import' ? 'ai_syllabus_import' : 'manual',
                  inconsistencies: Array.isArray(body.inconsistencies) ? body.inconsistencies : [],
                  changeSummary: 'Initial professor-approved course syllabus.',
                },
              ],
          clos: Array.isArray(body.clos) ? body.clos : [],
          outcomeGroups: Array.isArray(body.outcomeGroups) ? body.outcomeGroups : [],
          programmeOutcomes: Array.isArray(body.programmeOutcomes) ? body.programmeOutcomes : [],
          cloPloAlignments: Array.isArray(body.cloPloAlignments) ? body.cloPloAlignments : [],
          chapters: Array.isArray(body.chapters) ? body.chapters : [],
          gradingWeights: Array.isArray(body.gradingWeights) ? body.gradingWeights : [],
          gradingScale: Array.isArray(body.gradingScale) ? body.gradingScale : [],
          attainmentPolicy: body.attainmentPolicy || {
            version: 1,
            individualThresholdPercent: 70,
            individualThresholdSource: 'Professor-configured threshold (70%)',
            cohortTargetPercent: 75,
            aggregationMethod: 'points_weighted',
            assessmentWeightsByAssessmentId: {},
            absentHandling: 'exclude_from_attainment_report_participation',
            reassessmentPolicy: 'track_both_latest_and_cumulative',
            includeFormativeQuizzesInSummative: false,
            programmeAggregationConfigured: false,
            updatedAt: new Date().toISOString(),
          },
        },
        initialAssessments: Array.isArray(body.initialAssessments) ? body.initialAssessments : [],
      });
      res.status(201).json({ course });
    })
  );

  router.get(
    '/academic/courses/:courseId',
    requireProfessor((req, res, prof) => {
      const bundle = getFullCourseBundleForProfessor(req.params.courseId, prof.uid);
      if (!bundle) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      res.json(bundle);
    })
  );

  router.patch(
    '/academic/courses/:courseId',
    requireProfessor((req, res, prof) => {
      const { patch, auditCategory, auditSummary } = req.body ?? {};
      const updated = updateCourseRecord(
        req.params.courseId,
        prof.uid,
        prof.displayName,
        patch ?? req.body,
        auditCategory || 'syllabus',
        auditSummary || 'Updated course syllabus or settings.'
      );
      if (!updated) {
        res.status(404).json({ error: 'Course not found or write access denied.' });
        return;
      }
      res.json({
        course: updated,
        analytics: getCourseAnalytics(updated.id, false),
      });
    })
  );

  router.post(
    '/academic/courses/:courseId/collaborators',
    deps.rateLimit('course_collab', 30, 60_000),
    requireProfessor((req, res, prof) => {
      const schema = z.object({
        staffId: z.string().trim().max(160).optional(),
        email: z.string().trim().max(160).optional(),
        role: z.enum(['co_teacher', 'ta_grader']).default('co_teacher'),
      });
      const parsed = schema.safeParse(req.body ?? {});
      const identifier = parsed.success ? parsed.data.staffId || parsed.data.email : '';
      if (!parsed.success || !identifier) {
        res.status(400).json({ error: 'Provide collaborator staffId or institutional email.' });
        return;
      }
      const result = addCourseCollaboratorByOwner({
        courseId: req.params.courseId,
        ownerUid: prof.uid,
        ownerName: prof.displayName,
        staffIdOrEmail: identifier,
        role: parsed.data.role,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    })
  );

  router.delete(
    '/academic/courses/:courseId/collaborators/:staffId',
    deps.rateLimit('course_collab', 30, 60_000),
    requireProfessor((req, res, prof) => {
      const result = removeCourseCollaboratorByOwner({
        courseId: req.params.courseId,
        ownerUid: prof.uid,
        ownerName: prof.displayName,
        targetStaffId: req.params.staffId,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/academic/courses/:courseId/live-sessions',
    requireProfessor((req, res, prof) => {
      const sessionId = String(req.body?.sessionId || '').trim();
      if (!sessionId) {
        res.status(400).json({ error: 'sessionId is required.' });
        return;
      }
      const ok = linkLiveSessionToCourse(req.params.courseId, prof.uid, sessionId);
      if (!ok) {
        res.status(404).json({ error: 'Course not found or write access denied.' });
        return;
      }
      res.json({ ok: true, sessionId });
    })
  );

  // =========================================================================
  // 3. STUDENT ROSTER MANAGEMENT & EXCEL IMPORT
  // =========================================================================
  router.get('/academic/templates/roster.xlsx', (_req, res) => {
    const buf = generateRosterTemplateXlsx();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="ConceptLens_Student_Roster_Template.xlsx"'
    );
    res.send(buf);
  });

  router.post(
    '/academic/courses/:courseId/students',
    requireProfessor((req, res, prof) => {
      const schema = z.object({
        studentId: z.string().trim().min(1).max(40),
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        email: z.string().trim().max(160).optional(),
        gradeLevel: z.string().trim().max(40).optional(),
        homeroom: z.string().trim().max(60).optional(),
        groupName: z.string().trim().max(80).optional(),
        initialPassword: z.string().trim().max(128).optional(),
        mustChangePassword: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Student ID, first name, and last name are required.' });
        return;
      }
      const result = enrollSingleStudent({
        courseId: req.params.courseId,
        professorUid: prof.uid,
        professorName: prof.displayName,
        ...parsed.data,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    })
  );

  router.post(
    '/academic/courses/:courseId/students/:studentUserId/reset-password',
    deps.rateLimit('prof_stu_pw', 30, 60_000),
    requireProfessor((req, res, prof) => {
      const schema = z.object({
        temporaryPassword: z.string().trim().min(8).max(128),
        mustChangePassword: z.boolean().optional().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Temporary password must be at least 8 characters and include letters and numbers.',
        });
        return;
      }
      const result = setCourseStudentPassword({
        courseId: req.params.courseId,
        professorUid: prof.uid,
        professorName: prof.displayName,
        studentUserId: req.params.studentUserId,
        temporaryPassword: parsed.data.temporaryPassword,
        mustChangePassword: parsed.data.mustChangePassword,
      });
      if (!result.ok) {
        res.status(result.status ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    })
  );

  router.patch(
    '/academic/courses/:courseId/enrolments/:enrolmentId',
    requireProfessor((req, res, prof) => {
      const status = req.body?.status;
      if (!['active', 'withdrawn', 'inactive'].includes(status)) {
        res.status(400).json({ error: 'Invalid enrolment status.' });
        return;
      }
      const updated = updateEnrolmentStatus({
        courseId: req.params.courseId,
        enrolmentId: req.params.enrolmentId,
        professorUid: prof.uid,
        status,
        groupName: req.body?.groupName,
      });
      if (!updated) {
        res.status(404).json({ error: 'Enrolment not found or access denied.' });
        return;
      }
      res.json({ enrolment: updated, analytics: getCourseAnalytics(req.params.courseId, false) });
    })
  );

  router.post(
    '/academic/courses/:courseId/students/import/preview',
    upload.single('file'),
    requireProfessor((req, res, prof) => {
      const bundle = getFullCourseBundleForProfessor(req.params.courseId, prof.uid);
      if (!bundle) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Upload an XLSX or CSV roster file.' });
        return;
      }
      const preview = previewRosterImport(req.params.courseId, req.file.buffer);
      res.json({ fileName: req.file.originalname, ...preview });
    })
  );

  router.post(
    '/academic/courses/:courseId/students/import/commit',
    requireProfessor((req, res, prof) => {
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      let imported = 0;
      withTransaction(() => {
        for (const r of rows) {
          if (r.status === 'valid') {
            const resOne = enrollSingleStudent({
              courseId: req.params.courseId,
              professorUid: prof.uid,
              professorName: prof.displayName,
              studentId: String(r.studentId),
              firstName: String(r.firstName),
              lastName: String(r.lastName),
              email: r.email,
              groupName: r.groupName,
            });
            if (resOne.ok) imported += 1;
          }
        }
      });
      res
        .status(201)
        .json({ imported, analytics: getCourseAnalytics(req.params.courseId, false) });
    })
  );

  // =========================================================================
  // 4. FORMAL PAPER ASSESSMENTS, AI EXAM ALIGNMENT & GRADEBOOK
  // =========================================================================
  router.post(
    '/academic/courses/:courseId/assessments',
    requireProfessor((req, res, prof) => {
      const result = createOrUpdateAssessment({
        courseId: req.params.courseId,
        professorUid: prof.uid,
        professorName: prof.displayName,
        assessment: req.body,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({
        assessment: result.assessment,
        analytics: getCourseAnalytics(req.params.courseId, false),
      });
    })
  );

  router.delete(
    '/academic/courses/:courseId/assessments/:assessmentId',
    requireProfessor((req, res, prof) => {
      const result = deleteDraftAssessment({
        courseId: req.params.courseId,
        assessmentId: req.params.assessmentId,
        professorUid: prof.uid,
        professorName: prof.displayName,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true, analytics: getCourseAnalytics(req.params.courseId, false) });
    })
  );

  router.post(
    '/academic/courses/:courseId/assessments/analyze-document',
    deps.rateLimit('ai_exam', 10, 60_000),
    upload.single('file'),
    requireProfessor(async (req, res, prof) => {
      const bundle = getFullCourseBundleForProfessor(req.params.courseId, prof.uid);
      if (!bundle) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      if (!req.file) {
        res
          .status(400)
          .json({ error: 'Upload a professor-authored examination (PDF, DOCX, or TXT).' });
        return;
      }
      const academicWeek = Number(req.body?.academicWeek) || bundle.course.currentWeek;
      const intendedCloIds =
        typeof req.body?.intendedCloIds === 'string' && req.body.intendedCloIds.trim()
          ? req.body.intendedCloIds.split(',').map((s: string) => s.trim())
          : bundle.course.clos.map((c) => c.id);

      const analysis = await analyzeExaminationWithGemini({
        doc: {
          fileName: req.file.originalname,
          mimeType: req.file.mimetype,
          buffer: req.file.buffer,
        },
        course: bundle.course,
        analytics: bundle.analytics,
        assessmentAcademicWeek: academicWeek,
        intendedCloIds,
      });

      res.json({
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        ...analysis,
      });
    })
  );

  router.post(
    '/academic/courses/:courseId/assessments/:assessmentId/grades',
    requireProfessor((req, res, prof) => {
      const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
      const result = saveGradesBatch({
        courseId: req.params.courseId,
        assessmentId: req.params.assessmentId,
        professorUid: prof.uid,
        professorName: prof.displayName,
        updates,
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ...result, analytics: getCourseAnalytics(req.params.courseId, false) });
    })
  );

  router.post(
    '/academic/courses/:courseId/assessments/:assessmentId/release',
    requireProfessor((req, res, prof) => {
      const releaseStatus = req.body?.releaseStatus === 'published' ? 'published' : 'draft';
      const updated = setAssessmentReleaseStatus({
        courseId: req.params.courseId,
        assessmentId: req.params.assessmentId,
        professorUid: prof.uid,
        professorName: prof.displayName,
        releaseStatus,
      });
      if (!updated) {
        res.status(404).json({ error: 'Assessment not found or access denied.' });
        return;
      }
      res.json({
        assessment: updated,
        analytics: getCourseAnalytics(req.params.courseId, false),
      });
    })
  );

  router.get(
    '/academic/courses/:courseId/assessments/:assessmentId/template.xlsx',
    requireProfessor((req, res, prof) => {
      const bundle = getFullCourseBundleForProfessor(req.params.courseId, prof.uid);
      if (!bundle) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      const buf = generateAssessmentGradeTemplateXlsx(
        req.params.courseId,
        req.params.assessmentId
      );
      if (!buf) {
        res.status(404).json({ error: 'Assessment not found.' });
        return;
      }
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="ConceptLens_Grades_${req.params.assessmentId}.xlsx"`
      );
      res.send(buf);
    })
  );

  router.post(
    '/academic/courses/:courseId/assessments/:assessmentId/grades/import/preview',
    upload.single('file'),
    requireProfessor((req, res, prof) => {
      const bundle = getFullCourseBundleForProfessor(req.params.courseId, prof.uid);
      if (!bundle) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Upload an XLSX or CSV gradebook file.' });
        return;
      }
      const preview = previewGradeImport({
        courseId: req.params.courseId,
        assessmentId: req.params.assessmentId,
        fileBuffer: req.file.buffer,
      });
      if (!preview) {
        res.status(404).json({ error: 'Assessment not found.' });
        return;
      }
      res.json({ fileName: req.file.originalname, ...preview });
    })
  );

  router.post(
    '/academic/courses/:courseId/assessments/:assessmentId/grades/import/commit',
    requireProfessor((req, res, prof) => {
      const result = commitGradeImport({
        courseId: req.params.courseId,
        assessmentId: req.params.assessmentId,
        professorUid: prof.uid,
        professorName: prof.displayName,
        fileName: String(req.body?.fileName || 'uploaded_grades.xlsx'),
        rows: Array.isArray(req.body?.rows) ? req.body.rows : [],
        allowOverwriteExisting: Boolean(req.body?.allowOverwriteExisting),
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({
        importAudit: result.importAudit,
        analytics: getCourseAnalytics(req.params.courseId, false),
      });
    })
  );

  // =========================================================================
  // 5. CONFIGURABLE PROJECT RUBRICS & RUBRIC AI EXTRACTION
  // =========================================================================
  router.post(
    '/academic/courses/:courseId/rubrics',
    requireProfessor((req, res, prof) => {
      const parsed = SaveRubricInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid rubric payload structure.' });
        return;
      }
      const saved = saveRubric({
        courseId: req.params.courseId,
        professorUid: prof.uid,
        professorName: prof.displayName,
        rubric: req.body,
      });
      if (!saved) {
        res.status(400).json({
          error:
            'Could not save rubric. Ensure the target assessment belongs to this course and every criterion has positive maximum marks before approval.',
        });
        return;
      }
      res
        .status(201)
        .json({ rubric: saved, analytics: getCourseAnalytics(req.params.courseId, false) });
    })
  );

  router.post(
    '/academic/courses/:courseId/rubrics/extract',
    deps.rateLimit('ai_rubric', 10, 60_000),
    upload.single('file'),
    requireProfessor(async (req, res, prof) => {
      const bundle = getFullCourseBundleForProfessor(req.params.courseId, prof.uid);
      if (!bundle) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Upload a rubric file (PDF, DOCX, XLSX, or TXT).' });
        return;
      }
      const assessmentId = String(req.body?.assessmentId || bundle.assessments[0]?.id || '');
      const rubric = await extractRubricWithGemini({
        doc: {
          fileName: req.file.originalname,
          mimeType: req.file.mimetype,
          buffer: req.file.buffer,
        },
        course: bundle.course,
        assessmentId,
      });
      res.json({ rubric });
    })
  );

  router.post(
    '/academic/courses/:courseId/rubrics/evaluations',
    requireProfessor((req, res, prof) => {
      const parsed = SaveRubricEvaluationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid rubric evaluation payload.' });
        return;
      }
      const saved = saveRubricEvaluation({
        courseId: req.params.courseId,
        professorUid: prof.uid,
        professorName: prof.displayName,
        evaluation: req.body,
      });
      if (!saved) {
        res.status(400).json({
          error:
            'Could not save rubric evaluation. Ensure criterion marks do not exceed criterion maximums.',
        });
        return;
      }
      res.status(201).json({
        evaluation: saved,
        analytics: getCourseAnalytics(req.params.courseId, false),
      });
    })
  );

  // =========================================================================
  // 6. COURSE ASSESSMENT REPORTS (AI GROUNDED COMMENTARY & EXCEL EXPORT)
  // =========================================================================
  router.post(
    '/academic/courses/:courseId/reports/commentary',
    deps.rateLimit('ai_report', 10, 60_000),
    requireProfessor(async (req, res, prof) => {
      const bundle = getFullCourseBundleForProfessor(req.params.courseId, prof.uid);
      if (!bundle) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      const commentary = await generateCourseReportCommentaryWithGemini({
        course: bundle.course,
        analytics: bundle.analytics,
      });
      appendAuditLog({
        courseId: bundle.course.id,
        category: 'report',
        actorUid: prof.uid,
        actorName: prof.displayName,
        summary:
          'Generated grounded AI commentary for Course Assessment Report (anonymized aggregate input).',
      });
      res.json({ commentary });
    })
  );

  router.get(
    '/academic/courses/:courseId/reports/export.xlsx',
    requireProfessor((req, res, prof) => {
      const bundle = getFullCourseBundleForProfessor(req.params.courseId, prof.uid);
      if (!bundle) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      const anonymized = req.query.anonymized !== 'false';
      const buf = exportCourseReportXlsx({
        courseId: req.params.courseId,
        anonymized,
      });
      if (!buf) {
        res.status(404).json({ error: 'Unable to export report.' });
        return;
      }
      appendAuditLog({
        courseId: bundle.course.id,
        category: 'report',
        actorUid: prof.uid,
        actorName: prof.displayName,
        summary: `Exported Excel Course Assessment Report (${anonymized ? 'Anonymized' : 'Internal Professor Copy'}).`,
      });
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="ConceptLens_${bundle.course.courseCode.replace(/[^A-Za-z0-9_-]/g, '_')}_Report_${anonymized ? 'Anonymized' : 'Internal'}.xlsx"`
      );
      res.send(buf);
    })
  );

  // =========================================================================
  // 6b. EXERCISE BANK & BANK-BASED TEST BUILDER
  // =========================================================================
  router.get(
    '/academic/courses/:courseId/exercise-bank',
    requireProfessor((req, res, prof) => {
      const list = listExerciseBank(req.params.courseId, prof.uid);
      if (!list) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      res.json({ exercises: list });
    })
  );

  router.post(
    '/academic/courses/:courseId/exercise-bank',
    requireProfessor((req, res, prof) => {
      const b = req.body ?? {};
      const result = addBankExercise({
        courseId: req.params.courseId,
        professorUid: prof.uid,
        title: String(b.title ?? ''),
        text: String(b.text ?? ''),
        maxMarks: Number(b.maxMarks),
        estimatedMinutes: Number(b.estimatedMinutes),
        cloAllocations:
          typeof b.cloAllocations === 'object' && b.cloAllocations ? b.cloAllocations : {},
        chapterIds: Array.isArray(b.chapterIds) ? b.chapterIds.map(String) : undefined,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ exercise: result.exercise });
    })
  );

  router.patch(
    '/academic/courses/:courseId/exercise-bank/:exerciseId',
    requireProfessor((req, res, prof) => {
      const b = req.body ?? {};
      const result = updateBankExercise({
        courseId: req.params.courseId,
        professorUid: prof.uid,
        exerciseId: req.params.exerciseId,
        patch: {
          ...(b.title !== undefined ? { title: String(b.title) } : {}),
          ...(b.text !== undefined ? { text: String(b.text) } : {}),
          ...(b.maxMarks !== undefined ? { maxMarks: Number(b.maxMarks) } : {}),
          ...(b.estimatedMinutes !== undefined
            ? { estimatedMinutes: Number(b.estimatedMinutes) }
            : {}),
          ...(typeof b.cloAllocations === 'object' && b.cloAllocations
            ? { cloAllocations: b.cloAllocations }
            : {}),
          ...(Array.isArray(b.chapterIds) ? { chapterIds: b.chapterIds.map(String) } : {}),
        },
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ exercise: result.exercise });
    })
  );

  router.post(
    '/academic/courses/:courseId/exercise-bank/import',
    requireProfessor((req, res, prof) => {
      const added = importExerciseBankFromAssessments(req.params.courseId, prof.uid);
      if (added === null) {
        res.status(403).json({
          error:
            'Only authorized course educators can import exercises (sign in with educator credentials).',
        });
        return;
      }
      res.json({ added });
    })
  );

  router.delete(
    '/academic/courses/:courseId/exercise-bank/:exerciseId',
    requireProfessor((req, res, prof) => {
      const ok = deleteBankExercise(req.params.courseId, prof.uid, req.params.exerciseId);
      if (!ok) {
        res.status(404).json({ error: 'Exercise not found or access denied.' });
        return;
      }
      res.json({ ok: true });
    })
  );

  router.post(
    '/academic/courses/:courseId/exercise-bank/check',
    requireProfessor((req, res, prof) => {
      const list = listExerciseBank(req.params.courseId, prof.uid);
      if (!list) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      const ids = Array.isArray(req.body?.exerciseIds) ? req.body.exerciseIds.map(String) : [];
      const clos = Array.isArray(req.body?.intendedCloIds)
        ? req.body.intendedCloIds.map(String)
        : [];
      res.json({
        check: checkBankSelection(
          req.params.courseId,
          ids,
          clos,
          Number(req.body?.timeLimitMinutes) || 0
        ),
      });
    })
  );

  router.post(
    '/academic/courses/:courseId/exercise-bank/suggest',
    deps.rateLimit('ai_bank', 15, 60_000),
    requireProfessor(async (req, res, prof) => {
      const list = listExerciseBank(req.params.courseId, prof.uid);
      if (!list) {
        res.status(404).json({ error: 'Course not found or access denied.' });
        return;
      }
      const clos: string[] = Array.isArray(req.body?.intendedCloIds)
        ? req.body.intendedCloIds.map(String)
        : [];
      const timeLimit = Number(req.body?.timeLimitMinutes);
      const targetMarks = req.body?.targetMarks ? Number(req.body.targetMarks) : null;
      if (!clos.length || !(timeLimit > 0)) {
        res.status(400).json({ error: 'Choose at least one learning outcome and a time limit.' });
        return;
      }
      let aiNote = '';
      try {
        const ai = await suggestExamFromBankWithGemini({
          bank: getBankForAi(req.params.courseId),
          intendedCloIds: clos,
          timeLimitMinutes: timeLimit,
          targetMarks,
        });
        const check = checkBankSelection(req.params.courseId, ai.exerciseIds, clos, timeLimit);
        if (check.valid) {
          res.json({ source: 'ai', rationale: ai.rationale, check });
          return;
        }
        const problems = [
          check.missingCloIds.length ? `it missed ${check.missingCloIds.join(', ')}` : '',
          !check.withinTimeLimit ? `it needed ${check.totalMinutes} min (limit ${timeLimit})` : '',
        ].filter(Boolean);
        aiNote = `The AI proposal was rejected because ${problems.join(' and ') || 'it was empty'}.`;
      } catch (err) {
        aiNote = `AI unavailable (${err instanceof Error ? err.message.slice(0, 120) : 'error'}).`;
      }
      const fallback = suggestBankSelectionDeterministic(
        req.params.courseId,
        clos,
        timeLimit,
        targetMarks
      );
      res.json({
        source: 'deterministic',
        rationale: fallback.valid
          ? `${aiNote} The built-in selector found a combination that covers every intended outcome within ${timeLimit} minutes, preferring exercises not used before.`
          : `${aiNote} No combination of bank exercises covers all intended outcomes within ${timeLimit} minutes. Increase the time limit, remove an outcome, or add shorter exercises to the bank.`,
        check: fallback,
      });
    })
  );

  router.post(
    '/academic/courses/:courseId/exercise-bank/create-test',
    requireProfessor((req, res, prof) => {
      const b = req.body ?? {};
      const result = createTestFromBank({
        courseId: req.params.courseId,
        professorUid: prof.uid,
        professorName: prof.displayName,
        name: String(b.name ?? ''),
        academicWeek: Number(b.academicWeek),
        exerciseIds: Array.isArray(b.exerciseIds) ? b.exerciseIds.map(String) : [],
        intendedCloIds: Array.isArray(b.intendedCloIds) ? b.intendedCloIds.map(String) : [],
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ assessment: result.assessment });
    })
  );

  // =========================================================================
  // 7. STRICTLY ISOLATED STUDENT PORTAL ENDPOINTS
  // =========================================================================
  router.get(
    '/student/courses',
    requireStudent((_req, res, student) => {
      const courses = listEnrolledCoursesForStudent(student.userId);
      res.json({ student, courses });
    })
  );

  router.get(
    '/student/courses/:courseId',
    requireStudent((req, res, student) => {
      const workspace = getStudentCourseWorkspace(req.params.courseId, student.userId);
      if (!workspace) {
        res.status(404).json({
          error: 'Course not found or you are not actively enrolled in this course.',
        });
        return;
      }
      res.json(workspace);
    })
  );

  return router;
}
