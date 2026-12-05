import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { validateDiagnosticQuestion } from './src/lib/misconceptionEngine.ts';
import {
  addOrUpdateSessionQuestion,
  attachSseClient,
  createSessionRecord,
  deleteFromQuestionBank,
  findSessionByCode,
  getPublicPresentationAnalytics,
  getPublicSessionState,
  getTeacherAnalytics,
  getTeacherSessionDetail,
  joinSessionParticipant,
  listQuestionBank,
  listTeacherSessions,
  registerInterventionRecord,
  reorderOrDeleteSessionQuestion,
  resetOrDeleteSession,
  saveToQuestionBank,
  submitStudentResponse,
  transitionTeacherSession,
  verifyAppToken,
  verifyFirebaseIdToken,
} from './server/classroomStore.ts';
import {
  generateAnonymizedClassInsights,
  generateDiagnosticDistractors,
  generateInterventionFollowUp,
  generateStructuredAssessment,
} from './server/gemini.ts';
import { createAcademicRouter } from './server/academicRoutes.ts';
import {
  canProfessorMutateCourse,
  getAcademicStateInternal,
  linkLiveSessionToCourse,
  verifyStudentAccountToken,
} from './server/academicStore.ts';
import { createAdminRouter } from './server/adminRoutes.ts';
import {
  resolveOrBootstrapGoogleStaff,
  verifyStaffBearerToken,
} from './server/rbacStore.ts';
import {
  csrfProtectionMiddleware,
  IS_PROD,
  isTrustedProxy,
  parseCookies,
  rateLimit,
  securityHeadersMiddleware,
  SESSION_COOKIE_NAMES,
} from './server/securityMiddleware.ts';
import type { DiagnosticQuestion } from './src/types/domain.ts';
import type { StaffAccountPublic } from './src/types/rbac.ts';

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
) as { projectId: string };

const PORT = Number(process.env.PORT || 3000);

// --- Caller Identity Extraction (Strict Server-Enforced RBAC via Bearer OR HttpOnly Cookie) ---
interface TeacherAuthContext {
  uid: string;
  displayName?: string;
  institutionId?: string;
  institutionName?: string;
}

async function verifyGoogleIdToken(idToken: string) {
  return verifyFirebaseIdToken(idToken, firebaseConfig.projectId);
}

async function resolveStaffIdentity(
  req: Request
): Promise<
  | { ok: true; identity: StaffAccountPublic }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.authorization;
  const bearerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  const cookieToken = parseCookies(req)[SESSION_COOKIE_NAMES.staff] || '';

  if (!bearerToken && !cookieToken) {
    return { ok: false, status: 401, error: 'Authentication required.' };
  }

  // 1. Check institutional staff HMAC token (Bearer header or HttpOnly cl_staff_session cookie)
  if (bearerToken) {
    const bearerIdentity = verifyStaffBearerToken(bearerToken);
    if (bearerIdentity) {
      return { ok: true, identity: bearerIdentity };
    }
  }
  if (cookieToken) {
    const cookieIdentity = verifyStaffBearerToken(cookieToken);
    if (cookieIdentity) {
      return { ok: true, identity: cookieIdentity };
    }
  }

  // 2. Check Firebase Google ID token if passed via Authorization: Bearer
  if (bearerToken) {
    const firebaseUser = await verifyGoogleIdToken(bearerToken);
    if (firebaseUser) {
      const resolved = resolveOrBootstrapGoogleStaff({
        email: firebaseUser.email,
        emailVerified: firebaseUser.emailVerified,
        displayName: firebaseUser.name || firebaseUser.email,
      });
      if (!resolved.ok) return resolved;
      return { ok: true, identity: resolved.identity };
    }
  }

  return { ok: false, status: 401, error: 'Invalid or expired session token.' };
}

async function resolveTeacherAuth(req: Request): Promise<TeacherAuthContext | null> {
  const resolved = await resolveStaffIdentity(req);
  if (!resolved.ok) return null;
  const { identity } = resolved;
  if (identity.mustChangePassword) return null;
  return {
    uid: identity.id,
    displayName: identity.fullName,
    institutionId: identity.institutionId,
    institutionName: identity.institutionName,
  };
}

function resolveHttpErrorStatus(err: unknown): number {
  const status = (err as { status?: unknown })?.status;
  return typeof status === 'number' && status >= 400 && status < 600 ? status : 500;
}

function requireTeacher(
  handler: (req: Request, res: Response, teacher: TeacherAuthContext) => Promise<void> | void
) {
  return async (req: Request, res: Response) => {
    try {
      const teacher = await resolveTeacherAuth(req);
      if (!teacher) {
        res.status(401).json({
          error:
            'Educator authentication required. Sign in with your institutional credentials.',
        });
        return;
      }
      await handler(req, res, teacher);
    } catch (err) {
      const status = resolveHttpErrorStatus(err);
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(status).json({ error: message });
    }
  };
}

// --- Zod Request Validation Schemas ---
const CreateSessionSchema = z.object({
  title: z.string().trim().min(2).max(160),
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(1).max(120),
  educationalLevel: z.enum([
    'Primary school',
    'Middle school',
    'Secondary school',
    'University',
    'Vocational training',
    'Other',
  ]),
  className: z.string().trim().max(80).optional().default(''),
  courseId: z.string().trim().max(128).nullable().optional(),
  requireAuthenticatedJoin: z.boolean().optional().default(false),
  learningObjectives: z.array(z.string().trim().max(240)).max(10).optional().default([]),
  confidenceEnabled: z.boolean().optional().default(true),
  questionIds: z.array(z.string().max(128)).max(50).optional().default([]),
});

const JoinSessionSchema = z.object({
  code: z.string().trim().min(4).max(12),
  displayName: z.string().trim().max(40).optional(),
  existingParticipantId: z.string().max(128).optional(),
  rejoinToken: z.string().max(1024).optional(),
  studentToken: z.string().max(1024).optional(),
  studentAccountToken: z.string().max(1024).optional(),
});

const SubmitResponseSchema = z.object({
  questionId: z.string().min(1).max(128),
  questionVersion: z.number().int().min(1).max(1000),
  selectedOptionId: z.string().min(1).max(64),
  confidence: z.enum(['not_sure', 'somewhat_sure', 'very_sure']).nullable().optional(),
  clientStateRevision: z.number().int().min(1).optional(),
  durationMs: z.number().min(0).max(3600000).nullable().optional(),
});

const StateTransitionSchema = z.object({
  targetState: z.enum(['LOBBY', 'QUESTION_ACTIVE', 'QUESTION_CLOSED', 'RESULTS', 'COMPLETED']),
  questionId: z.string().max(128).optional(),
});

const QuestionOptionSchema = z.object({
  id: z.string().min(1).max(64),
  text: z.string().trim().min(1).max(280),
  isCorrect: z.boolean(),
  diagnosticStatus: z.enum(['correct', 'diagnostic', 'non_diagnostic']),
  misconceptionId: z.string().max(128).nullable(),
  reasoningPathway: z.string().max(500).default(''),
  diagnosticRelevance: z.enum(['high', 'moderate', 'low', 'none']).default('none'),
  suggestedIntervention: z.string().max(500).default(''),
});

const DiagnosticQuestionSchema = z.object({
  id: z.string().min(1).max(128),
  version: z.number().int().min(1).max(1000).default(1),
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(1).max(120),
  educationalLevel: z.enum([
    'Primary school',
    'Middle school',
    'Secondary school',
    'University',
    'Vocational training',
    'Other',
  ]),
  learningObjective: z.string().trim().min(1).max(240),
  text: z.string().trim().min(5).max(1200),
  questionType: z.enum([
    'conceptual',
    'computational',
    'application',
    'mixed',
    'misconception_focused',
  ]),
  difficulty: z.enum(['introductory', 'intermediate', 'challenging']),
  options: z.array(QuestionOptionSchema).min(2).max(6),
  correctOptionId: z.string().min(1).max(64),
  explanation: z.string().max(1200).default(''),
  targetedMisconceptionIds: z.array(z.string().max(128)).max(10).default([]),
  approved: z.boolean(),
  sourceType: z.enum(['builtin', 'teacher', 'ai_generated']),
  isVerification: z.boolean().optional(),
  interventionId: z.string().max(128).nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export async function createConceptLensApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', isTrustedProxy() ? 1 : false);

  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '1mb' }));
  app.use(csrfProtectionMiddleware);

  // --- Health & Metadata ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'ConceptLens',
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  });

  // --- Multi-Tenant Institutional RBAC, Staff Login & IT Admin Console Routes ---
  app.use(
    '/api',
    createAdminRouter({
      resolveStaffIdentity,
      verifyGoogleIdToken,
      rateLimit,
    })
  );

  // --- Course-Centric Academic Intelligence, Auth, Excel & Student/Parent Portal Routes ---
  app.use(
    '/api',
    createAcademicRouter({
      resolveTeacherAuth,
      verifyGoogleIdToken,
      rateLimit,
    })
  );

  // --- Teacher Session Management ---
  app.get(
    '/api/sessions',
    requireTeacher((_req, res, teacher) => {
      const sessions = listTeacherSessions(teacher.uid);
      res.json({ sessions });
    })
  );

  app.post(
    '/api/sessions',
    rateLimit('sessions', 40, 60_000),
    requireTeacher((req, res, teacher) => {
      const parsed = CreateSessionSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: 'Invalid session parameters.', details: parsed.error.flatten() });
        return;
      }

      const rawCourseId = parsed.data.courseId?.trim() || null;
      if (rawCourseId) {
        const course = getAcademicStateInternal().courses[rawCourseId];
        if (!course || !canProfessorMutateCourse(course, teacher.uid)) {
          res.status(403).json({
            error: 'Cannot link live session: course not found or write access denied.',
          });
          return;
        }
      }

      const created = createSessionRecord({
        ownerId: teacher.uid,
        ownerName: teacher.displayName,
        institutionId: teacher.institutionId,
        courseId: rawCourseId,
        requireAuthenticatedJoin: parsed.data.requireAuthenticatedJoin,
        title: parsed.data.title,
        subject: parsed.data.subject,
        topic: parsed.data.topic,
        educationalLevel: parsed.data.educationalLevel,
        className: parsed.data.className,
        learningObjectives: parsed.data.learningObjectives,
        confidenceEnabled: parsed.data.confidenceEnabled,
        questionIds: parsed.data.questionIds,
      });

      if (rawCourseId) {
        linkLiveSessionToCourse(rawCourseId, teacher.uid, created.session.id);
      }

      res.status(201).json({
        session: created.session,
        questions: created.questions,
        publicState: getPublicSessionState(created.session.id),
      });
    })
  );

  app.get(
    '/api/sessions/:sessionId',
    requireTeacher((req, res, teacher) => {
      const detail = getTeacherSessionDetail(req.params.sessionId, teacher.uid);
      if (!detail) {
        res.status(404).json({ error: 'Classroom session not found or access denied.' });
        return;
      }
      res.json(detail);
    })
  );

  app.post(
    '/api/sessions/:sessionId/state',
    requireTeacher((req, res, teacher) => {
      const parsed = StateTransitionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid state transition request.' });
        return;
      }
      const result = transitionTeacherSession({
        sessionId: req.params.sessionId,
        ownerId: teacher.uid,
        targetState: parsed.data.targetState,
        questionId: parsed.data.questionId,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ session: result.session, publicState: result.publicState });
    })
  );

  app.post(
    '/api/sessions/:sessionId/questions',
    requireTeacher((req, res, teacher) => {
      const parsed = DiagnosticQuestionSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: 'Invalid question structure.', details: parsed.error.flatten() });
        return;
      }
      const validation = validateDiagnosticQuestion(parsed.data);
      if (!validation.valid) {
        res.status(400).json({ error: validation.errors.join(' '), validation });
        return;
      }
      const now = new Date().toISOString();
      const question: DiagnosticQuestion = {
        ...parsed.data,
        ownerId: teacher.uid,
        institutionId: teacher.institutionId,
        createdAt: parsed.data.createdAt ?? now,
        updatedAt: now,
      };
      const result = addOrUpdateSessionQuestion({
        sessionId: req.params.sessionId,
        ownerId: teacher.uid,
        question,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ question: result.question, questions: result.questions });
    })
  );

  app.patch(
    '/api/sessions/:sessionId/questions',
    requireTeacher((req, res, teacher) => {
      const action = req.body?.action;
      if (action !== 'delete' && action !== 'reorder') {
        res.status(400).json({ error: 'Invalid question queue action.' });
        return;
      }
      const result = reorderOrDeleteSessionQuestion({
        sessionId: req.params.sessionId,
        ownerId: teacher.uid,
        action,
        questionId: typeof req.body?.questionId === 'string' ? req.body.questionId : undefined,
        orderedIds: Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : undefined,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ questions: result.questions });
    })
  );

  app.get(
    '/api/sessions/:sessionId/analytics',
    requireTeacher((req, res, teacher) => {
      const report = getTeacherAnalytics(req.params.sessionId, teacher.uid);
      if (!report) {
        res.status(404).json({ error: 'Classroom analytics not found or access denied.' });
        return;
      }
      res.json({ report });
    })
  );

  app.post(
    '/api/sessions/:sessionId/interventions',
    requireTeacher((req, res, teacher) => {
      const schema = z.object({
        misconceptionId: z.string().min(3).max(128),
        misconceptionTitle: z.string().min(2).max(160),
        learningObjective: z.string().min(2).max(240),
        teachingNote: z.string().min(2).max(1000),
        verificationQuestion: DiagnosticQuestionSchema,
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: 'Invalid intervention payload.', details: parsed.error.flatten() });
        return;
      }
      const now = new Date().toISOString();
      const result = registerInterventionRecord({
        sessionId: req.params.sessionId,
        ownerId: teacher.uid,
        misconceptionId: parsed.data.misconceptionId,
        misconceptionTitle: parsed.data.misconceptionTitle,
        learningObjective: parsed.data.learningObjective,
        teachingNote: parsed.data.teachingNote,
        verificationQuestion: {
          ...parsed.data.verificationQuestion,
          ownerId: teacher.uid,
          institutionId: teacher.institutionId,
          createdAt: parsed.data.verificationQuestion.createdAt ?? now,
          updatedAt: now,
        },
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ intervention: result.intervention, question: result.question });
    })
  );

  app.delete(
    '/api/sessions/:sessionId',
    requireTeacher((req, res, teacher) => {
      const action = req.query.reset === 'true' ? 'reset' : 'delete';
      const result = resetOrDeleteSession({
        sessionId: req.params.sessionId,
        ownerId: teacher.uid,
        action,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true, action });
    })
  );

  // --- Reusable Question Bank (Tenant & Owner Scoped) ---
  app.get('/api/question-bank', async (req, res) => {
    const teacher = await resolveTeacherAuth(req);
    const questions = listQuestionBank(teacher?.uid);
    res.json({ questions });
  });

  app.post(
    '/api/question-bank',
    requireTeacher((req, res, teacher) => {
      const parsed = DiagnosticQuestionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid question.', details: parsed.error.flatten() });
        return;
      }
      const validation = validateDiagnosticQuestion(parsed.data);
      if (!validation.valid) {
        res.status(400).json({ error: validation.errors.join(' ') });
        return;
      }
      const now = new Date().toISOString();
      const result = saveToQuestionBank(
        teacher.uid,
        {
          ...parsed.data,
          ownerId: teacher.uid,
          institutionId: teacher.institutionId,
          createdAt: parsed.data.createdAt ?? now,
          updatedAt: now,
        },
        teacher.institutionId
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ question: result.question });
    })
  );

  app.delete(
    '/api/question-bank/:questionId',
    requireTeacher((req, res, teacher) => {
      const result = deleteFromQuestionBank(teacher.uid, req.params.questionId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    })
  );

  app.post('/api/questions/validate', (req, res) => {
    const parsed = DiagnosticQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ valid: false, errors: ['Question fields are incomplete or malformed.'] });
      return;
    }
    const validation = validateDiagnosticQuestion(parsed.data);
    res.json(validation);
  });

  // --- Student Join, Public State, SSE Live Stream, & Response Submission ---
  app.get('/api/public/sessions/code/:code', (req, res) => {
    const found = findSessionByCode(req.params.code);
    if (!found) {
      res.status(404).json({ error: 'No classroom found with that code.' });
      return;
    }
    res.json(found);
  });

  app.post('/api/sessions/join', rateLimit('join', 120, 60_000), (req, res) => {
    const parsed = JoinSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid 4–12 character session code.' });
      return;
    }

    const authHeader = req.headers.authorization;
    const bearer =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : null;
    const studentSessionCookie = parseCookies(req)[SESSION_COOKIE_NAMES.student] || null;
    const authenticatedStudent = verifyStudentAccountToken(
      parsed.data.studentAccountToken || studentSessionCookie || bearer
    );

    const rejoinToken =
      parsed.data.rejoinToken || parsed.data.studentToken || bearer || null;

    const result = joinSessionParticipant({
      code: parsed.data.code,
      displayName: parsed.data.displayName,
      existingParticipantId: parsed.data.existingParticipantId,
      rejoinToken,
      authenticatedStudent,
    });
    if (!result.ok) {
      res.status(result.status).json({
        ...(result.code ? { code: result.code } : {}),
        error: result.error,
      });
      return;
    }
    res.json(result);
  });

  app.get('/api/sessions/:sessionId/public', (req, res) => {
    const pub = getPublicSessionState(req.params.sessionId);
    if (!pub) {
      res.status(404).json({ error: 'Classroom session not found.' });
      return;
    }
    res.json({ publicState: pub });
  });

  app.get('/api/sessions/:sessionId/presentation', (req, res) => {
    const data = getPublicPresentationAnalytics(req.params.sessionId);
    if (!data) {
      res.status(404).json({ error: 'Classroom session not found.' });
      return;
    }
    res.json(data);
  });

  app.get('/api/sessions/:sessionId/stream', (req, res) => {
    const sessionId = req.params.sessionId;
    if (!getPublicSessionState(sessionId)) {
      res.status(404).json({ error: 'Classroom session not found.' });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const heartbeat = setInterval(() => {
      try {
        res.write(': keep-alive\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 20_000);

    res.on('close', () => clearInterval(heartbeat));
    attachSseClient(sessionId, res);
  });

  app.post('/api/sessions/:sessionId/responses', rateLimit('submit', 120, 60_000), (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const payload = verifyAppToken(token);
    if (!payload || payload.role !== 'student' || payload.sessionId !== req.params.sessionId) {
      res.status(401).json({ error: 'Valid student classroom membership token is required.' });
      return;
    }

    const parsed = SubmitResponseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid response submission payload.' });
      return;
    }

    const result = submitStudentResponse({
      sessionId: req.params.sessionId,
      participantId: payload.sub,
      ...parsed.data,
    });
    if (!result.ok) {
      res.status(result.status).json({ code: result.code, error: result.error });
      return;
    }
    res.status(201).json(result.responseReceipt);
  });

  // --- Server-Side Gemini AI Endpoints (Teacher-Authenticated & Rate-Limited) ---
  app.post(
    '/api/ai/distractors',
    rateLimit('ai_teacher', 20, 60_000),
    requireTeacher(async (req, res) => {
      const schema = z.object({
        questionText: z.string().trim().min(5).max(1200),
        correctAnswer: z.string().trim().min(1).max(280),
        subject: z.string().trim().min(1).max(80),
        topic: z.string().trim().min(1).max(120),
        educationalLevel: z.enum([
          'Primary school',
          'Middle school',
          'Secondary school',
          'University',
          'Vocational training',
          'Other',
        ]),
        learningObjective: z.string().max(240).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide question text, correct answer, subject, and topic.' });
        return;
      }
      const result = await generateDiagnosticDistractors(parsed.data);
      res.json(result);
    })
  );

  app.post(
    '/api/ai/assessment',
    rateLimit('ai_teacher', 12, 60_000),
    requireTeacher(async (req, res, teacher) => {
      const schema = z.object({
        subject: z.string().trim().min(1).max(80),
        topic: z.string().trim().min(1).max(120),
        educationalLevel: z.enum([
          'Primary school',
          'Middle school',
          'Secondary school',
          'University',
          'Vocational training',
          'Other',
        ]),
        count: z.number().int().min(1).max(5).default(3),
        difficulty: z.enum(['introductory', 'intermediate', 'challenging']).default('intermediate'),
        questionType: z
          .enum(['conceptual', 'computational', 'application', 'mixed', 'misconception_focused'])
          .default('misconception_focused'),
        learningObjectives: z.string().max(600).optional(),
        teachingMaterial: z.string().max(3000).optional(),
        targetConcepts: z.string().max(400).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid assessment generation parameters.' });
        return;
      }
      const questions = await generateStructuredAssessment({
        ownerId: teacher.uid,
        ...parsed.data,
      });
      res.json({ questions });
    })
  );

  app.post(
    '/api/ai/intervention',
    rateLimit('ai_teacher', 15, 60_000),
    requireTeacher(async (req, res, teacher) => {
      const schema = z.object({
        sessionId: z.string().min(1).max(128),
        misconceptionId: z.string().min(3).max(128),
        misconceptionTitle: z.string().min(2).max(160),
        learningObjective: z.string().min(2).max(240),
        evidenceSummaryText: z.string().max(800),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid intervention generation parameters.' });
        return;
      }
      const detail = getTeacherSessionDetail(parsed.data.sessionId, teacher.uid);
      if (!detail) {
        res.status(404).json({ error: 'Session not found or access denied.' });
        return;
      }
      const result = await generateInterventionFollowUp({
        ownerId: teacher.uid,
        subject: detail.session.subject,
        topic: detail.session.topic,
        educationalLevel: detail.session.educationalLevel,
        misconceptionId: parsed.data.misconceptionId,
        misconceptionTitle: parsed.data.misconceptionTitle,
        learningObjective: parsed.data.learningObjective,
        existingQuestionTexts: detail.questions.map((q) => q.text),
        evidenceSummaryText: parsed.data.evidenceSummaryText,
      });
      res.json(result);
    })
  );

  app.post(
    '/api/ai/insights',
    rateLimit('ai_teacher', 15, 60_000),
    requireTeacher(async (req, res, teacher) => {
      const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
      const detail = getTeacherSessionDetail(sessionId, teacher.uid);
      const report = getTeacherAnalytics(sessionId, teacher.uid);
      if (!detail || !report) {
        res.status(404).json({ error: 'Session analytics not found or access denied.' });
        return;
      }
      const insight = await generateAnonymizedClassInsights({
        subject: detail.session.subject,
        topic: detail.session.topic,
        totalParticipants: report.totalParticipants,
        totalResponses: report.totalResponses,
        overallAccuracyPercent: report.overallAccuracyPercent,
        misconceptionMetrics: report.misconceptionSummaries.map((m) => ({
          misconceptionId: m.misconceptionId,
          title: m.title,
          studentsAssessed: m.studentsAssessed,
          studentsWithSupportingEvidence: m.studentsWithSupportingEvidence,
          studentsWithRepeatedIndication: m.studentsWithRepeatedIndication,
          studentsWithMixedEvidence: m.studentsWithMixedEvidence,
          studentsWithImprovementObserved: m.studentsWithImprovementObserved,
        })),
      });
      res.json({ insight });
    })
  );

  // --- Sanitized API Error Handler (Multer upload limits, JSON parse errors, etc.) ---
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Uploaded file exceeds the 10 MB maximum size limit.' });
        return;
      }
      res.status(400).json({ error: `File upload error: ${err.message}` });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    const status = resolveHttpErrorStatus(err);
    res
      .status(status)
      .json({ error: err instanceof Error ? err.message : 'Unexpected server error.' });
  });

  // --- Vite Dev Middleware / Production Static Hosting ---
  if (!IS_PROD && process.env.CONCEPTLENS_DISABLE_VITE !== 'true') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        fs: {
          deny: [
            '.env',
            '.env.*',
            '*.{crt,pem,key,sqlite,sqlite-wal,sqlite-shm}',
            '**/.vault-secrets.json',
            '**/.git/**',
            '**/data/**',
            '**/server/**',
            '**/server.ts',
            '**/.conceptlens_academic_state.json*',
            '**/verification/**',
          ],
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  return app;
}

async function startServer() {
  const app = await createConceptLensApp();
  const host = process.env.HOST || '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(`ConceptLens server listening on http://${host}:${PORT}`);
  });
}

if (process.env.CONCEPTLENS_SKIP_LISTEN !== 'true') {
  startServer().catch((err) => {
    console.error('Failed to start ConceptLens server:', err);
    process.exit(1);
  });
}
