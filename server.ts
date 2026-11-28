import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import firebaseConfig from './firebase-applet-config.json';
import onetOccupationsData from './src/data/onetOccupations.json';
import {
  OFFICIAL_INSTRUCTIONS,
  OFFICIAL_MINI_IP_ITEMS,
  OFFICIAL_RESPONSE_ANCHORS,
  ONET_MINI_IP_METADATA,
  RIASEC_DIMENSIONS,
} from './src/data/onetMiniIp';
import { DEMO_PRESETS } from './src/data/curatedQuestions';
import {
  matchOccupationsExploratory,
  scoreManualOfficialRiasec,
  scoreOfficialMiniIp,
} from './src/lib/careerScoring';
import { validateDiagnosticQuestion } from './src/lib/misconceptionEngine';
import {
  addOrUpdateSessionQuestion,
  attachSseClient,
  createDemoSessionForPreset,
  createSessionRecord,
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
  signAppToken,
  submitStudentResponse,
  transitionTeacherSession,
  verifyAppToken,
  verifyFirebaseIdToken,
} from './server/classroomStore';
import {
  generateAnonymizedClassInsights,
  generateCareerExplorationGuide,
  generateDiagnosticDistractors,
  generateInterventionFollowUp,
  generateStructuredAssessment,
} from './server/gemini';
import { createAcademicRouter } from './server/academicRoutes';
import type { DiagnosticQuestion, OnetOccupation } from './src/types/domain';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// --- Simple In-Memory Rate Limiter (protects AI & write routes) ---
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }
    bucket.count += 1;
    return next();
  };
}

// --- Caller Identity Extraction ---
interface TeacherAuthContext {
  uid: string;
  isDemo: boolean;
  displayName?: string;
}

async function resolveTeacherAuth(req: Request): Promise<TeacherAuthContext | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  // 1. Check demo-teacher HMAC token first (for interactive hackathon demo without Google Sign-In)
  const appPayload = verifyAppToken(token);
  if (appPayload && appPayload.role === 'demo_teacher') {
    return { uid: appPayload.sub, isDemo: true, displayName: 'Demo Educator' };
  }

  // 2. Verify Firebase Auth RS256 ID token against provisioned project
  const firebaseUser = await verifyFirebaseIdToken(token, firebaseConfig.projectId);
  if (firebaseUser) {
    return {
      uid: firebaseUser.uid,
      isDemo: false,
      displayName: firebaseUser.name || firebaseUser.email || 'Teacher',
    };
  }

  return null;
}

function requireTeacher(
  handler: (req: Request, res: Response, teacher: TeacherAuthContext) => Promise<void> | void
) {
  return async (req: Request, res: Response) => {
    try {
      const teacher = await resolveTeacherAuth(req);
      if (!teacher) {
        res.status(401).json({
          error: 'Teacher authentication required. Sign in with Google or launch Interactive Demo mode.',
        });
        return;
      }
      await handler(req, res, teacher);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(500).json({ error: message });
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
  learningObjectives: z.array(z.string().trim().max(240)).max(10).optional().default([]),
  confidenceEnabled: z.boolean().optional().default(true),
  questionIds: z.array(z.string().max(128)).max(50).optional().default([]),
});

const JoinSessionSchema = z.object({
  code: z.string().trim().min(4).max(12),
  displayName: z.string().trim().max(40).optional(),
  existingParticipantId: z.string().max(128).optional(),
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // --- Health & Metadata ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'ConceptLens',
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
      onetDatabaseVersion: onetOccupationsData.databaseVersion,
      onetOccupationCount: onetOccupationsData.count,
    });
  });

  // --- Course-Centric Academic Intelligence, Auth, Excel & Student Portal Routes ---
  app.use('/api', createAcademicRouter({ resolveTeacherAuth, rateLimit }));

  // --- Demo Teacher Bootstrap (Scoped ephemeral demo owner token + preset launch) ---
  app.post('/api/demo/bootstrap', rateLimit('demo', 30, 60_000), (req, res) => {
    const presetId = typeof req.body?.presetId === 'string' ? req.body.presetId : DEMO_PRESETS[0].id;
    const existingTeacher = req.headers.authorization?.startsWith('Bearer ')
      ? verifyAppToken(req.headers.authorization.slice(7).trim())
      : null;

    const demoTeacherId =
      existingTeacher?.role === 'demo_teacher'
        ? existingTeacher.sub
        : `demo-teacher-${crypto.randomBytes(6).toString('hex')}`;
    const demoToken = signAppToken({ role: 'demo_teacher', sub: demoTeacherId }, 43200);

    const created = createDemoSessionForPreset(demoTeacherId, presetId);
    res.status(201).json({
      demoTeacherId,
      demoToken,
      session: created.session,
      questions: created.questions,
      publicState: getPublicSessionState(created.session.id),
    });
  });

  app.get('/api/demo/presets', (_req, res) => {
    res.json({ presets: DEMO_PRESETS });
  });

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
        res.status(400).json({ error: 'Invalid session parameters.', details: parsed.error.flatten() });
        return;
      }
      const created = createSessionRecord({
        ownerId: teacher.uid,
        ownerName: teacher.displayName,
        ...parsed.data,
      });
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
        res.status(400).json({ error: 'Invalid question structure.', details: parsed.error.flatten() });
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
      const mode = req.query.mode === 'synthetic_demo' ? 'synthetic_demo' : 'live';
      const report = getTeacherAnalytics(req.params.sessionId, teacher.uid, mode);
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
        res.status(400).json({ error: 'Invalid intervention payload.', details: parsed.error.flatten() });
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
      const action = req.query.reset === 'true' ? 'reset_demo' : 'delete';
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

  // --- Reusable Question Bank ---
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
      const saved = saveToQuestionBank(teacher.uid, {
        ...parsed.data,
        ownerId: teacher.uid,
        createdAt: parsed.data.createdAt ?? now,
        updatedAt: now,
      });
      res.status(201).json({ question: saved });
    })
  );

  app.post('/api/questions/validate', (req, res) => {
    const parsed = DiagnosticQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ valid: false, errors: ['Question fields are incomplete or malformed.'] });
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
    const result = joinSessionParticipant(parsed.data);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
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
      const mode = req.body?.mode === 'synthetic_demo' ? 'synthetic_demo' : 'live';
      const detail = getTeacherSessionDetail(sessionId, teacher.uid);
      const report = getTeacherAnalytics(sessionId, teacher.uid, mode);
      if (!detail || !report) {
        res.status(404).json({ error: 'Session analytics not found or access denied.' });
        return;
      }
      // Strictly anonymized aggregate summary sent to Gemini — ZERO student names or PII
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

  // --- Career Orientation (Official O*NET Mini-IP 2016 & O*NET 31.0 Database) ---
  app.get('/api/careers/questionnaire', (_req, res) => {
    res.json({
      metadata: ONET_MINI_IP_METADATA,
      instructions: OFFICIAL_INSTRUCTIONS,
      responseAnchors: OFFICIAL_RESPONSE_ANCHORS,
      // Do NOT expose RIASEC dimension during questionnaire administration; server scores deterministically
      items: OFFICIAL_MINI_IP_ITEMS.map(({ index, text }) => ({ index, text })),
    });
  });

  app.post('/api/careers/score', rateLimit('careers_score', 60, 60_000), (req, res) => {
    try {
      if (req.body?.mode === 'manual_official_scores') {
        const schema = z.object({
          mode: z.literal('manual_official_scores'),
          maxPossiblePerDimension: z.number().min(10).max(100).default(40),
          scores: z.object({
            R: z.number().min(0).max(100),
            I: z.number().min(0).max(100),
            A: z.number().min(0).max(100),
            S: z.number().min(0).max(100),
            E: z.number().min(0).max(100),
            C: z.number().min(0).max(100),
          }),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Enter valid numeric RIASEC scores.' });
          return;
        }
        const profile = scoreManualOfficialRiasec(
          parsed.data.scores,
          parsed.data.maxPossiblePerDimension
        );
        const matches = matchOccupationsExploratory(
          profile,
          onetOccupationsData.occupations as OnetOccupation[],
          18
        );
        res.json({ profile, matches });
        return;
      }

      const answersRaw = req.body?.answers;
      if (!answersRaw || typeof answersRaw !== 'object') {
        res.status(400).json({ error: 'All 30 Mini-IP item answers are required.' });
        return;
      }
      const answers: Record<number, number> = {};
      for (const [k, v] of Object.entries(answersRaw)) {
        answers[Number(k)] = Number(v);
      }
      const profile = scoreOfficialMiniIp(answers);
      const matches = matchOccupationsExploratory(
        profile,
        onetOccupationsData.occupations as OnetOccupation[],
        18
      );
      res.json({ profile, matches });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to score questionnaire.',
      });
    }
  });

  app.get('/api/careers/occupations', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const dim = typeof req.query.dimension === 'string' ? req.query.dimension.toUpperCase() : '';
    const jobZone = req.query.jobZone ? Number(req.query.jobZone) : null;

    let items = onetOccupationsData.occupations as OnetOccupation[];
    if (q) {
      items = items.filter(
        (o) =>
          o.title.toLowerCase().includes(q) ||
          o.description.toLowerCase().includes(q) ||
          o.code.toLowerCase().includes(q)
      );
    }
    if (['R', 'I', 'A', 'S', 'E', 'C'].includes(dim)) {
      items = items.filter((o) => {
        const sorted = (Object.entries(o.riasec) as Array<[string, number]>).sort(
          (a, b) => b[1] - a[1]
        );
        return sorted[0][0] === dim || sorted[1][0] === dim;
      });
    }
    if (jobZone && jobZone >= 1 && jobZone <= 5) {
      items = items.filter((o) => o.jobZone === jobZone);
    }

    res.json({
      databaseVersion: onetOccupationsData.databaseVersion,
      license: onetOccupationsData.license,
      scaleNote: onetOccupationsData.scaleNote,
      jobZones: onetOccupationsData.jobZones,
      riasecDimensions: RIASEC_DIMENSIONS,
      count: items.length,
      occupations: items,
    });
  });

  app.get('/api/careers/occupations/:code', (req, res) => {
    const occ = (onetOccupationsData.occupations as OnetOccupation[]).find(
      (o) => o.code === req.params.code
    );
    if (!occ) {
      res.status(404).json({ error: 'Occupation not found in O*NET 31.0 catalog.' });
      return;
    }
    const related = (onetOccupationsData.occupations as OnetOccupation[]).filter((o) =>
      occ.relatedCodes.includes(o.code)
    );
    res.json({
      occupation: occ,
      relatedOccupations: related,
      jobZoneDetail:
        (onetOccupationsData.jobZones as Record<string, unknown>)[String(occ.jobZone)] ?? null,
    });
  });

  app.post('/api/ai/career-guide', rateLimit('ai_career', 8, 60_000), async (req, res) => {
    try {
      const schema = z.object({
        scores: z.object({
          R: z.number().min(0).max(100),
          I: z.number().min(0).max(100),
          A: z.number().min(0).max(100),
          S: z.number().min(0).max(100),
          E: z.number().min(0).max(100),
          C: z.number().min(0).max(100),
        }),
        maxPossiblePerDimension: z.number().min(10).max(100).default(20),
        leadingDimensions: z.array(z.string().max(30)).min(1).max(6),
        matchedOccupationCodes: z.array(z.string().max(20)).min(1).max(10),
        optionalStudentQuestion: z.string().max(300).optional(),
        optionalEducationPreference: z.string().max(120).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid career guide request.' });
        return;
      }

      const matchedOccupations = (onetOccupationsData.occupations as OnetOccupation[]).filter((o) =>
        parsed.data.matchedOccupationCodes.includes(o.code)
      );
      if (matchedOccupations.length === 0) {
        res.status(400).json({ error: 'No valid official O*NET occupations were provided.' });
        return;
      }

      const guide = await generateCareerExplorationGuide({
        scores: parsed.data.scores,
        maxPossiblePerDimension: parsed.data.maxPossiblePerDimension,
        leadingDimensions: parsed.data.leadingDimensions,
        matchedOccupations: matchedOccupations.map((o) => ({
          code: o.code,
          title: o.title,
          description: o.description,
          jobZone: o.jobZone,
        })),
        optionalStudentQuestion: parsed.data.optionalStudentQuestion,
        optionalEducationPreference: parsed.data.optionalEducationPreference,
      });
      res.json({ guide });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to generate AI career exploration guide.',
      });
    }
  });

  // --- Vite Dev Middleware / Production Static Hosting ---
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Never serve data files, server code or internal assets from the dev server.
        fs: { deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**', '**/data/**', '**/server/**', '**/server.ts', '**/.conceptlens_academic_state.json', '**/verification/**'] },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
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

  app.listen(PORT, process.env.HOST || (IS_PROD ? '0.0.0.0' : '127.0.0.1'), () => {
    console.log(`ConceptLens server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ConceptLens server:', err);
  process.exit(1);
});
