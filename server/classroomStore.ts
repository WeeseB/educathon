import crypto from 'node:crypto';
import type { Response as ExpressResponse } from 'express';
import {
  aggregateClassroomAnalytics,
  getMisconceptionMetadata,
  normalizeMisconceptionId,
} from '../src/lib/misconceptionEngine.ts';
import {
  applySessionTransition,
  validateResponseSubmissionWindow,
} from '../src/lib/classroomStateMachine.ts';
import type {
  ClassroomAnalyticsReport,
  ClassroomParticipant,
  ClassroomSession,
  ConfidenceLevel,
  DiagnosticQuestion,
  EducationalLevel,
  InterventionRecord,
  PublicQuestion,
  PublicSessionState,
  ReleasedQuestionSummary,
  SessionState,
  StudentResponse,
} from '../src/types/domain.ts';
import type { AccountRole } from '../src/types/rbac.ts';
import { getSessionSecret } from './cryptoVault.ts';
import {
  dbDeleteLiveSession,
  dbDeleteQuestionBankItem,
  dbReplaceSessionQuestions,
  dbResetLiveSessionChildren,
  dbSaveLiveIntervention,
  dbSaveLiveParticipant,
  dbSaveLiveResponse,
  dbSaveLiveSession,
  dbSaveQuestionBankItem,
  dbScrubLiveParticipantByStudentUserId,
  loadClassroomStateFromSqlite,
  withTransaction,
} from './sqliteDb.ts';

export interface SignedTokenPayload {
  role: AccountRole;
  sub: string; // participantId, student userId, parent id, or staff account ID
  sessionId?: string;
  institutionId?: string;
  tokenVersion?: number;
  iat: number;
  exp: number;
}

export function signAppToken(
  payload: Omit<SignedTokenPayload, 'iat' | 'exp'>,
  ttlSec = 43200
): string {
  const secret = getSessionSecret();
  const now = Math.floor(Date.now() / 1000);
  const full: SignedTokenPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSec,
  };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyAppToken(token: string | undefined | null): SignedTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const secret = getSessionSecret();
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SignedTokenPayload;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

// --- Firebase ID Token Verification (RS256 via Google Public Certs, zero IAM required) ---
let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public signing certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/);
  const maxAgeMs = match ? Math.min(Number(match[1]) * 1000, 3600_000) : 1800_000;
  cachedCerts = { certs, expiresAt: Date.now() + maxAgeMs };
  return certs;
}

export async function verifyFirebaseIdToken(
  token: string,
  expectedProjectId: string
): Promise<{ uid: string; email?: string; name?: string; emailVerified?: boolean } | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      name?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.sub || !payload.exp || payload.exp < now) return null;
    if (payload.aud !== expectedProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) return null;

    const certs = await getFirebasePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const valid = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: payload.email,
      name: payload.name,
      emailVerified: payload.email_verified,
    };
  } catch {
    return null;
  }
}

// --- Authoritative Classroom Runtime Store (Synced Transactionally with SQLite WAL) ---

interface SessionRuntime {
  session: ClassroomSession;
  questions: DiagnosticQuestion[];
  participants: Map<string, ClassroomParticipant>;
  responses: Map<string, StudentResponse>; // keyed by deterministic response ID
  interventions: InterventionRecord[];
  sseClients: Set<ExpressResponse>;
}

const sessionsById = new Map<string, SessionRuntime>();
const sessionIdByCode = new Map<string, string>();
const questionBankStore = new Map<string, DiagnosticQuestion>();

function hydrateFromSqlite(): void {
  const loaded = loadClassroomStateFromSqlite();
  for (const item of loaded.sessions) {
    sessionsById.set(item.session.id, {
      session: item.session,
      questions: item.questions,
      participants: new Map(item.participants.map((p) => [p.id, p])),
      responses: new Map(item.responses.map((r) => [r.id, r])),
      interventions: item.interventions,
      sseClients: new Set(),
    });
    sessionIdByCode.set(item.session.code.toUpperCase(), item.session.id);
  }
  for (const q of loaded.questionBank) {
    questionBankStore.set(q.id, q);
  }
}

hydrateFromSqlite();

function generateShortCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += chars[bytes[i] % chars.length];
    }
    if (!sessionIdByCode.has(code)) return code;
  }
  return `CL${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

function buildPublicQuestion(
  session: ClassroomSession,
  questions: DiagnosticQuestion[]
): PublicQuestion | null {
  if (!session.activeQuestionId) return null;
  const idx = questions.findIndex((q) => q.id === session.activeQuestionId);
  if (idx === -1) return null;
  const q = questions[idx];
  return {
    id: q.id,
    version: q.version,
    subject: q.subject,
    topic: q.topic,
    learningObjective: q.learningObjective,
    text: q.text,
    options: q.options.map((o) => ({ id: o.id, text: o.text })), // Strictly stripped of isCorrect & misconceptionId!
    questionIndex: idx + 1,
    totalQuestions: questions.length,
    isVerification: q.isVerification,
  };
}

function buildReleasedSummary(runtime: SessionRuntime): ReleasedQuestionSummary | null {
  const { session, questions, responses } = runtime;
  if (!session.resultsReleased || !session.activeQuestionId) return null;
  const q = questions.find((item) => item.id === session.activeQuestionId);
  if (!q) return null;

  const qResponses = Array.from(responses.values()).filter(
    (r) => r.questionId === q.id && r.questionVersion === q.version
  );
  const optionCounts: Record<string, number> = {};
  for (const opt of q.options) {
    optionCounts[opt.id] = 0;
  }
  for (const r of qResponses) {
    optionCounts[r.selectedOptionId] = (optionCounts[r.selectedOptionId] ?? 0) + 1;
  }

  const totalResponses = qResponses.length;
  const diagnosticInsights = q.options.map((opt) => {
    const count = optionCounts[opt.id] ?? 0;
    const percentage = totalResponses > 0 ? Math.round((count / totalResponses) * 100) : 0;
    const meta = opt.misconceptionId ? getMisconceptionMetadata(opt.misconceptionId, questions) : null;
    return {
      optionId: opt.id,
      optionText: opt.text,
      count,
      percentage,
      isCorrect: opt.isCorrect,
      diagnosticStatus: opt.diagnosticStatus,
      misconceptionId: opt.misconceptionId,
      misconceptionTitle: meta?.title ?? null,
      reasoningPathway: opt.reasoningPathway,
    };
  });

  return {
    questionId: q.id,
    questionVersion: q.version,
    correctOptionId: q.correctOptionId,
    explanation: q.explanation,
    totalResponses,
    optionCounts,
    diagnosticInsights,
  };
}

export function getPublicSessionState(sessionId: string): PublicSessionState | null {
  const runtime = sessionsById.get(sessionId);
  if (!runtime) return null;
  const { session, questions, participants, responses } = runtime;

  const activeQuestion =
    session.state === 'QUESTION_ACTIVE' ||
    session.state === 'QUESTION_CLOSED' ||
    session.state === 'RESULTS'
      ? buildPublicQuestion(session, questions)
      : null;

  const activeResponseCount = session.activeQuestionId
    ? Array.from(responses.values()).filter(
        (r) =>
          r.questionId === session.activeQuestionId &&
          r.questionVersion === (session.activeQuestionVersion ?? 1) &&
          r.attemptId === session.activeAttemptId
      ).length
    : 0;

  return {
    sessionId: session.id,
    code: session.code,
    title: session.title,
    subject: session.subject,
    topic: session.topic,
    educationalLevel: session.educationalLevel,
    courseId: session.courseId ?? null,
    requireAuthenticatedJoin: Boolean(session.requireAuthenticatedJoin),
    state: session.state,
    stateRevision: session.stateRevision,
    confidenceEnabled: session.confidenceEnabled,
    resultsReleased: session.resultsReleased,
    participantCount: participants.size,
    activeResponseCount,
    activeQuestion,
    releasedSummary: buildReleasedSummary(runtime),
    questionCount: questions.length,
    isDemo: session.isDemo,
    updatedAt: session.updatedAt,
  };
}

function broadcastSessionUpdate(sessionId: string): void {
  const runtime = sessionsById.get(sessionId);
  if (!runtime) return;
  const pub = getPublicSessionState(sessionId);
  if (!pub) return;
  const payload = `data: ${JSON.stringify({ type: 'state_update', state: pub })}\n\n`;
  for (const res of runtime.sseClients) {
    try {
      res.write(payload);
    } catch {
      runtime.sseClients.delete(res);
    }
  }
}

export function attachSseClient(sessionId: string, res: ExpressResponse): boolean {
  const runtime = sessionsById.get(sessionId);
  if (!runtime) return false;
  runtime.sseClients.add(res);
  const pub = getPublicSessionState(sessionId);
  if (pub) {
    res.write(`data: ${JSON.stringify({ type: 'state_update', state: pub })}\n\n`);
  }
  res.on('close', () => {
    runtime.sseClients.delete(res);
  });
  return true;
}

export function createSessionRecord(input: {
  ownerId: string;
  ownerName?: string;
  institutionId?: string;
  courseId?: string | null;
  requireAuthenticatedJoin?: boolean;
  title: string;
  subject: string;
  topic: string;
  educationalLevel: EducationalLevel;
  className?: string;
  learningObjectives?: string[];
  confidenceEnabled?: boolean;
  questionIds?: string[];
  isDemo?: boolean;
  forcedCode?: string;
  forcedId?: string;
}): { session: ClassroomSession; questions: DiagnosticQuestion[] } {
  const id = input.forcedId ?? `sess-${crypto.randomBytes(6).toString('hex')}`;
  const code = input.forcedCode ?? generateShortCode();
  const now = new Date().toISOString();

  // Strictly copy ONLY questions owned by this educator or builtin questions
  const resolvedQuestions: DiagnosticQuestion[] = [];
  for (const qId of input.questionIds ?? []) {
    const q = questionBankStore.get(qId);
    if (q && (q.ownerId === input.ownerId || q.sourceType === 'builtin')) {
      resolvedQuestions.push({
        ...q,
        sessionId: id,
        ownerId: input.ownerId,
        institutionId: input.institutionId,
        courseId: input.courseId ?? null,
      });
    }
  }

  const session: ClassroomSession = {
    id,
    code,
    ownerId: input.ownerId,
    ownerName: input.ownerName,
    institutionId: input.institutionId,
    courseId: input.courseId ?? null,
    requireAuthenticatedJoin: Boolean(input.requireAuthenticatedJoin),
    title: input.title.trim(),
    subject: input.subject.trim(),
    topic: input.topic.trim(),
    educationalLevel: input.educationalLevel,
    className: (input.className ?? '').trim(),
    learningObjectives: (input.learningObjectives ?? [])
      .filter((o) => o.trim().length > 0)
      .slice(0, 10),
    confidenceEnabled: input.confidenceEnabled ?? true,
    state: 'LOBBY',
    activeQuestionId: null,
    activeQuestionVersion: null,
    activeAttemptId: 'att-0',
    stateRevision: 1,
    publishedAt: null,
    closedAt: null,
    resultsReleased: false,
    questionIds: resolvedQuestions.map((q) => q.id),
    isDemo: Boolean(input.isDemo),
    createdAt: now,
    updatedAt: now,
  };

  withTransaction(() => {
    dbSaveLiveSession(session);
    dbReplaceSessionQuestions(id, resolvedQuestions);
  });

  sessionsById.set(id, {
    session,
    questions: resolvedQuestions,
    participants: new Map(),
    responses: new Map(),
    interventions: [],
    sseClients: new Set(),
  });
  sessionIdByCode.set(code.toUpperCase(), id);

  return { session, questions: resolvedQuestions };
}

export function listTeacherSessions(ownerId: string): Array<
  ClassroomSession & { participantCount: number; responseCount: number; questionCount: number }
> {
  const result: Array<
    ClassroomSession & { participantCount: number; responseCount: number; questionCount: number }
  > = [];
  for (const rt of sessionsById.values()) {
    if (rt.session.ownerId === ownerId) {
      result.push({
        ...rt.session,
        participantCount: rt.participants.size,
        responseCount: rt.responses.size,
        questionCount: rt.questions.length,
      });
    }
  }
  return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getLinkedLiveSessionsForCourse(
  courseId: string,
  linkedIds: string[]
): Array<{
  id: string;
  code: string;
  title: string;
  subject: string;
  topic: string;
  state: SessionState;
  requireAuthenticatedJoin: boolean;
  participantCount: number;
  responseCount: number;
  questionCount: number;
  createdAt: string;
  updatedAt: string;
}> {
  const wanted = new Set(linkedIds || []);
  const out: Array<{
    id: string;
    code: string;
    title: string;
    subject: string;
    topic: string;
    state: SessionState;
    requireAuthenticatedJoin: boolean;
    participantCount: number;
    responseCount: number;
    questionCount: number;
    createdAt: string;
    updatedAt: string;
  }> = [];

  for (const rt of sessionsById.values()) {
    if (wanted.has(rt.session.id) || rt.session.courseId === courseId) {
      out.push({
        id: rt.session.id,
        code: rt.session.code,
        title: rt.session.title,
        subject: rt.session.subject,
        topic: rt.session.topic,
        state: rt.session.state,
        requireAuthenticatedJoin: Boolean(rt.session.requireAuthenticatedJoin),
        participantCount: rt.participants.size,
        responseCount: rt.responses.size,
        questionCount: rt.questions.length,
        createdAt: rt.session.createdAt,
        updatedAt: rt.session.updatedAt,
      });
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getTeacherSessionDetail(
  sessionId: string,
  ownerId: string
): {
  session: ClassroomSession;
  questions: DiagnosticQuestion[];
  participants: ClassroomParticipant[];
  interventions: InterventionRecord[];
  publicState: PublicSessionState;
} | null {
  const rt = sessionsById.get(sessionId);
  if (!rt || rt.session.ownerId !== ownerId) return null;
  const publicState = getPublicSessionState(sessionId)!;
  return {
    session: rt.session,
    questions: rt.questions,
    participants: Array.from(rt.participants.values()).sort((a, b) =>
      a.joinedAt.localeCompare(b.joinedAt)
    ),
    interventions: rt.interventions,
    publicState,
  };
}

export function findSessionByCode(
  code: string
): { sessionId: string; publicState: PublicSessionState } | null {
  const clean = code.trim().toUpperCase();
  const sessionId = sessionIdByCode.get(clean);
  if (!sessionId) return null;
  const publicState = getPublicSessionState(sessionId);
  if (!publicState) return null;
  return { sessionId, publicState };
}

export function joinSessionParticipant(input: {
  code: string;
  displayName?: string;
  existingParticipantId?: string;
  rejoinToken?: string | null;
  authenticatedStudent?: {
    userId: string;
    firstName: string;
    lastName: string;
    institutionId: string;
  } | null;
}):
  | {
      ok: true;
      sessionId: string;
      participant: ClassroomParticipant;
      studentToken: string;
      rejoinToken: string;
      publicState: PublicSessionState;
      submittedQuestionKeys: string[];
    }
  | { ok: false; status: number; code?: string; error: string } {
  const cleanCode = input.code.trim().toUpperCase();
  const sessionId = sessionIdByCode.get(cleanCode);
  if (!sessionId) {
    return {
      ok: false,
      status: 404,
      error: `No classroom found with code "${cleanCode}". Double-check the 6-character code from your teacher.`,
    };
  }
  const rt = sessionsById.get(sessionId);
  if (!rt) {
    return { ok: false, status: 404, error: 'Classroom session is no longer available.' };
  }
  if (rt.session.state === 'COMPLETED') {
    return {
      ok: false,
      status: 410,
      error: 'This classroom session has already ended and is no longer accepting new participants.',
    };
  }

  // Enforce authenticated student session when required by the teacher
  if (rt.session.requireAuthenticatedJoin) {
    if (!input.authenticatedStudent) {
      return {
        ok: false,
        status: 401,
        code: 'STUDENT_AUTH_REQUIRED',
        error: 'This classroom requires signing in with your Student Portal account before joining.',
      };
    }
    if (
      rt.session.institutionId &&
      input.authenticatedStudent.institutionId !== rt.session.institutionId
    ) {
      return {
        ok: false,
        status: 403,
        error: 'Your student account belongs to a different institution than this classroom.',
      };
    }
  }

  const now = new Date().toISOString();

  // Secure participant rejoin: strictly require a valid signed rejoinToken matching existingParticipantId & sessionId
  if (input.existingParticipantId) {
    if (!input.rejoinToken) {
      return {
        ok: false,
        status: 401,
        error: 'Valid signed rejoinToken is required to resume an existing classroom participant.',
      };
    }
    const verifiedRejoin = verifyAppToken(input.rejoinToken);
    if (
      !verifiedRejoin ||
      verifiedRejoin.role !== 'student' ||
      verifiedRejoin.sessionId !== sessionId ||
      verifiedRejoin.sub !== input.existingParticipantId
    ) {
      return {
        ok: false,
        status: 403,
        error: 'Invalid or expired rejoinToken for this classroom participant.',
      };
    }

    if (rt.participants.has(input.existingParticipantId)) {
      const existing = rt.participants.get(input.existingParticipantId)!;
      existing.lastSeenAt = now;
      dbSaveLiveParticipant(existing);
      const studentToken = signAppToken({ role: 'student', sub: existing.id, sessionId });
      const submittedQuestionKeys = Array.from(rt.responses.values())
        .filter((r) => r.participantId === existing.id)
        .map((r) => `${r.questionId}_v${r.questionVersion}_${r.attemptId}`);

      return {
        ok: true,
        sessionId,
        participant: { ...existing, rejoinSecretHash: undefined },
        studentToken,
        rejoinToken: studentToken,
        publicState: getPublicSessionState(sessionId)!,
        submittedQuestionKeys,
      };
    }
  }

  // If authenticated student already has a participant in this session, resume it cleanly without duplication
  if (input.authenticatedStudent) {
    const existingByStudent = Array.from(rt.participants.values()).find(
      (p) => p.studentUserId === input.authenticatedStudent!.userId
    );
    if (existingByStudent) {
      existingByStudent.lastSeenAt = now;
      dbSaveLiveParticipant(existingByStudent);
      const studentToken = signAppToken({ role: 'student', sub: existingByStudent.id, sessionId });
      const submittedQuestionKeys = Array.from(rt.responses.values())
        .filter((r) => r.participantId === existingByStudent.id)
        .map((r) => `${r.questionId}_v${r.questionVersion}_${r.attemptId}`);
      return {
        ok: true,
        sessionId,
        participant: { ...existingByStudent, rejoinSecretHash: undefined },
        studentToken,
        rejoinToken: studentToken,
        publicState: getPublicSessionState(sessionId)!,
        submittedQuestionKeys,
      };
    }
  }

  // Generate friendly alias if empty, and disambiguate duplicate display names gracefully
  const aliases = ['Explorer', 'Learner', 'Thinker', 'Navigator', 'Curiosity', 'Scholar', 'Seeker'];
  let baseName = (input.displayName ?? '').trim().slice(0, 40);
  if (!baseName && input.authenticatedStudent) {
    baseName = `${input.authenticatedStudent.firstName} ${input.authenticatedStudent.lastName}`
      .trim()
      .slice(0, 40);
  }
  if (!baseName) {
    baseName = `${aliases[rt.participants.size % aliases.length]} ${rt.participants.size + 1}`;
  }

  const existingNames = new Set(
    Array.from(rt.participants.values()).map((p) => p.displayName.toLowerCase())
  );
  let uniqueName = baseName;
  let suffix = 2;
  while (existingNames.has(uniqueName.toLowerCase())) {
    uniqueName = `${baseName} (${suffix++})`;
  }

  const participantId = `stu-${crypto.randomBytes(6).toString('hex')}`;
  const studentToken = signAppToken({ role: 'student', sub: participantId, sessionId });
  const rejoinSecretHash = crypto.createHash('sha256').update(studentToken).digest('hex');

  const participant: ClassroomParticipant = {
    id: participantId,
    sessionId,
    displayName: uniqueName,
    ...(input.authenticatedStudent ? { studentUserId: input.authenticatedStudent.userId } : {}),
    rejoinSecretHash,
    joinedAt: now,
    lastSeenAt: now,
    isSynthetic: false,
  };
  rt.participants.set(participant.id, participant);
  dbSaveLiveParticipant(participant);
  broadcastSessionUpdate(sessionId);

  return {
    ok: true,
    sessionId,
    participant: { ...participant, rejoinSecretHash: undefined },
    studentToken,
    rejoinToken: studentToken,
    publicState: getPublicSessionState(sessionId)!,
    submittedQuestionKeys: [],
  };
}

export function transitionTeacherSession(input: {
  sessionId: string;
  ownerId: string;
  targetState: SessionState;
  questionId?: string;
}):
  | { ok: true; session: ClassroomSession; publicState: PublicSessionState }
  | { ok: false; status: number; error: string } {
  const rt = sessionsById.get(input.sessionId);
  if (!rt) return { ok: false, status: 404, error: 'Session not found.' };
  if (rt.session.ownerId !== input.ownerId) {
    return { ok: false, status: 403, error: 'You do not have permission to control this classroom.' };
  }

  let qVersion: number | null = rt.session.activeQuestionVersion;
  if (input.targetState === 'QUESTION_ACTIVE') {
    const qId = input.questionId ?? rt.session.activeQuestionId;
    const q = rt.questions.find((item) => item.id === qId);
    if (!q) {
      return { ok: false, status: 400, error: 'Selected question is not in this session.' };
    }
    if (!q.approved) {
      return {
        ok: false,
        status: 400,
        error: 'Questions must be reviewed and approved by the teacher before publication.',
      };
    }
    qVersion = q.version;
  }

  const result = applySessionTransition(rt.session, {
    targetState: input.targetState,
    questionId: input.questionId,
    questionVersion: qVersion,
  });

  if (!result.ok) {
    return { ok: false, status: 409, error: result.error };
  }

  rt.session = result.nextSession;
  dbSaveLiveSession(rt.session);
  broadcastSessionUpdate(input.sessionId);

  return {
    ok: true,
    session: rt.session,
    publicState: getPublicSessionState(input.sessionId)!,
  };
}

export function submitStudentResponse(input: {
  sessionId: string;
  participantId: string;
  questionId: string;
  questionVersion: number;
  selectedOptionId: string;
  confidence?: ConfidenceLevel | null;
  clientStateRevision?: number;
  durationMs?: number | null;
}):
  | {
      ok: true;
      responseReceipt: {
        responseId: string;
        questionId: string;
        questionVersion: number;
        attemptId: string;
        submittedAt: string;
        alreadySubmitted: boolean;
      };
    }
  | { ok: false; status: number; code: string; error: string } {
  const rt = sessionsById.get(input.sessionId);
  if (!rt) {
    return { ok: false, status: 404, code: 'SESSION_NOT_FOUND', error: 'Classroom session not found.' };
  }

  const participant = rt.participants.get(input.participantId);
  if (!participant) {
    return {
      ok: false,
      status: 403,
      code: 'NOT_A_MEMBER',
      error: 'Participant membership could not be verified for this classroom.',
    };
  }

  const windowCheck = validateResponseSubmissionWindow({
    session: rt.session,
    questionId: input.questionId,
    questionVersion: input.questionVersion,
    clientStateRevision: input.clientStateRevision,
  });
  if (!windowCheck.ok) {
    return { ok: false, status: 409, code: windowCheck.code, error: windowCheck.message };
  }

  const question = rt.questions.find(
    (q) => q.id === input.questionId && q.version === input.questionVersion
  );
  if (!question) {
    return { ok: false, status: 404, code: 'QUESTION_NOT_FOUND', error: 'Active question not found.' };
  }

  const option = question.options.find((o) => o.id === input.selectedOptionId);
  if (!option) {
    return { ok: false, status: 400, code: 'INVALID_OPTION', error: 'Selected answer choice is invalid.' };
  }

  const attemptId = rt.session.activeAttemptId;
  const deterministicId = `${participant.id}_${question.id}_v${question.version}_${attemptId}`;

  // Atomic idempotency check: prevent duplicate submissions for the same student & attempt
  const existing = rt.responses.get(deterministicId);
  if (existing) {
    return {
      ok: true,
      responseReceipt: {
        responseId: existing.id,
        questionId: existing.questionId,
        questionVersion: existing.questionVersion,
        attemptId: existing.attemptId,
        submittedAt: existing.submittedAt,
        alreadySubmitted: true,
      },
    };
  }

  const now = new Date().toISOString();
  participant.lastSeenAt = now;

  // Correctness & diagnostic misconception computed EXCLUSIVELY on the server
  const record: StudentResponse = {
    id: deterministicId,
    sessionId: input.sessionId,
    participantId: participant.id,
    questionId: question.id,
    questionVersion: question.version,
    attemptId,
    selectedOptionId: option.id,
    isCorrect: option.isCorrect,
    confidence: rt.session.confidenceEnabled ? (input.confidence ?? null) : null,
    submittedAt: now,
    durationMs:
      typeof input.durationMs === 'number' && input.durationMs >= 0
        ? Math.min(input.durationMs, 3600000)
        : null,
    misconceptionId: option.isCorrect ? null : normalizeMisconceptionId(option.misconceptionId),
    diagnosticStatus: option.diagnosticStatus,
    isVerification: Boolean(question.isVerification),
    interventionId: question.interventionId ?? null,
  };

  withTransaction(() => {
    dbSaveLiveParticipant(participant);
    dbSaveLiveResponse(record);
  });

  rt.responses.set(deterministicId, record);
  broadcastSessionUpdate(input.sessionId);

  return {
    ok: true,
    responseReceipt: {
      responseId: record.id,
      questionId: record.questionId,
      questionVersion: record.questionVersion,
      attemptId: record.attemptId,
      submittedAt: record.submittedAt,
      alreadySubmitted: false,
    },
  };
}

export function addOrUpdateSessionQuestion(input: {
  sessionId: string;
  ownerId: string;
  question: DiagnosticQuestion;
}):
  | { ok: true; question: DiagnosticQuestion; questions: DiagnosticQuestion[] }
  | { ok: false; status: number; error: string } {
  const rt = sessionsById.get(input.sessionId);
  if (!rt) return { ok: false, status: 404, error: 'Session not found.' };
  if (rt.session.ownerId !== input.ownerId) {
    return { ok: false, status: 403, error: 'Unauthorized session modification.' };
  }

  const existingIdx = rt.questions.findIndex((q) => q.id === input.question.id);
  const now = new Date().toISOString();

  if (existingIdx >= 0) {
    const prev = rt.questions[existingIdx];
    const hasHistoricalResponses = Array.from(rt.responses.values()).some(
      (r) => r.questionId === prev.id && r.questionVersion === prev.version
    );
    const nextVersion = hasHistoricalResponses ? prev.version + 1 : prev.version;
    const updated: DiagnosticQuestion = {
      ...input.question,
      sessionId: input.sessionId,
      ownerId: input.ownerId,
      version: nextVersion,
      updatedAt: now,
    };
    rt.questions[existingIdx] = updated;
    rt.session.updatedAt = now;
    withTransaction(() => {
      dbSaveLiveSession(rt.session);
      dbReplaceSessionQuestions(input.sessionId, rt.questions);
    });
    return { ok: true, question: updated, questions: rt.questions };
  }

  const created: DiagnosticQuestion = {
    ...input.question,
    sessionId: input.sessionId,
    ownerId: input.ownerId,
    createdAt: input.question.createdAt || now,
    updatedAt: now,
  };
  rt.questions.push(created);
  rt.session.questionIds = rt.questions.map((q) => q.id);
  rt.session.updatedAt = now;
  withTransaction(() => {
    dbSaveLiveSession(rt.session);
    dbReplaceSessionQuestions(input.sessionId, rt.questions);
  });
  broadcastSessionUpdate(input.sessionId);
  return { ok: true, question: created, questions: rt.questions };
}

export function reorderOrDeleteSessionQuestion(input: {
  sessionId: string;
  ownerId: string;
  action: 'delete' | 'reorder';
  questionId?: string;
  orderedIds?: string[];
}): { ok: true; questions: DiagnosticQuestion[] } | { ok: false; status: number; error: string } {
  const rt = sessionsById.get(input.sessionId);
  if (!rt) return { ok: false, status: 404, error: 'Session not found.' };
  if (rt.session.ownerId !== input.ownerId) {
    return { ok: false, status: 403, error: 'Unauthorized.' };
  }

  if (input.action === 'delete' && input.questionId) {
    rt.questions = rt.questions.filter((q) => q.id !== input.questionId);
  } else if (input.action === 'reorder' && Array.isArray(input.orderedIds)) {
    const byId = new Map(rt.questions.map((q) => [q.id, q]));
    const next: DiagnosticQuestion[] = [];
    for (const id of input.orderedIds) {
      const q = byId.get(id);
      if (q) next.push(q);
    }
    for (const q of rt.questions) {
      if (!next.includes(q)) next.push(q);
    }
    rt.questions = next;
  }

  rt.session.questionIds = rt.questions.map((q) => q.id);
  rt.session.updatedAt = new Date().toISOString();
  withTransaction(() => {
    dbSaveLiveSession(rt.session);
    dbReplaceSessionQuestions(input.sessionId, rt.questions);
  });
  broadcastSessionUpdate(input.sessionId);
  return { ok: true, questions: rt.questions };
}

export function registerInterventionRecord(input: {
  sessionId: string;
  ownerId: string;
  misconceptionId: string;
  misconceptionTitle: string;
  learningObjective: string;
  teachingNote: string;
  verificationQuestion: DiagnosticQuestion;
}):
  | { ok: true; intervention: InterventionRecord; question: DiagnosticQuestion }
  | { ok: false; status: number; error: string } {
  const rt = sessionsById.get(input.sessionId);
  if (!rt) return { ok: false, status: 404, error: 'Session not found.' };
  if (rt.session.ownerId !== input.ownerId) {
    return { ok: false, status: 403, error: 'Unauthorized.' };
  }

  const normMid = normalizeMisconceptionId(input.misconceptionId) ?? input.misconceptionId;
  const baselineQuestionIds = rt.questions
    .filter(
      (q) =>
        !q.isVerification &&
        (q.targetedMisconceptionIds.some((id) => normalizeMisconceptionId(id) === normMid) ||
          q.options.some((o) => normalizeMisconceptionId(o.misconceptionId) === normMid))
    )
    .map((q) => q.id);

  const interventionId = `int-${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();
  const verifyQ: DiagnosticQuestion = {
    ...input.verificationQuestion,
    sessionId: input.sessionId,
    ownerId: input.ownerId,
    isVerification: true,
    interventionId,
    updatedAt: now,
  };

  rt.questions.push(verifyQ);
  rt.session.questionIds = rt.questions.map((q) => q.id);

  const intervention: InterventionRecord = {
    id: interventionId,
    sessionId: input.sessionId,
    misconceptionId: normMid,
    misconceptionTitle: input.misconceptionTitle,
    learningObjective: input.learningObjective,
    teachingNote: input.teachingNote,
    baselineQuestionIds,
    verificationQuestionId: verifyQ.id,
    createdAt: now,
    completedAt: null,
  };
  rt.interventions.push(intervention);
  rt.session.updatedAt = now;

  withTransaction(() => {
    dbSaveLiveSession(rt.session);
    dbReplaceSessionQuestions(input.sessionId, rt.questions);
    dbSaveLiveIntervention(intervention);
  });

  broadcastSessionUpdate(input.sessionId);
  return { ok: true, intervention, question: verifyQ };
}

export function getTeacherAnalytics(
  sessionId: string,
  ownerId: string
): ClassroomAnalyticsReport | null {
  const rt = sessionsById.get(sessionId);
  if (!rt || rt.session.ownerId !== ownerId) return null;

  return aggregateClassroomAnalytics({
    sessionId,
    datasetSource: 'live',
    questions: rt.questions,
    participants: Array.from(rt.participants.values()).map((p) => ({
      ...p,
      rejoinSecretHash: undefined,
    })),
    responses: Array.from(rt.responses.values()),
    interventions: rt.interventions,
  });
}

export function resetOrDeleteSession(input: {
  sessionId: string;
  ownerId: string;
  action: 'reset' | 'delete';
}): { ok: true } | { ok: false; status: number; error: string } {
  const rt = sessionsById.get(input.sessionId);
  if (!rt) return { ok: false, status: 404, error: 'Session not found.' };
  if (rt.session.ownerId !== input.ownerId) {
    return { ok: false, status: 403, error: 'Unauthorized.' };
  }

  if (input.action === 'delete') {
    dbDeleteLiveSession(input.sessionId);
    sessionIdByCode.delete(rt.session.code.toUpperCase());
    for (const res of rt.sseClients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    sessionsById.delete(input.sessionId);
    return { ok: true };
  }

  const now = new Date().toISOString();
  rt.participants.clear();
  rt.responses.clear();
  rt.interventions = [];
  rt.session = {
    ...rt.session,
    state: 'LOBBY',
    activeQuestionId: null,
    activeQuestionVersion: null,
    activeAttemptId: 'att-0',
    stateRevision: rt.session.stateRevision + 1,
    publishedAt: null,
    closedAt: null,
    resultsReleased: false,
    updatedAt: now,
  };
  dbResetLiveSessionChildren(rt.session);
  broadcastSessionUpdate(input.sessionId);
  return { ok: true };
}

export function listQuestionBank(ownerId?: string): DiagnosticQuestion[] {
  const all = Array.from(questionBankStore.values());
  return all.filter((q) => q.sourceType === 'builtin' || (Boolean(ownerId) && q.ownerId === ownerId));
}

export function saveToQuestionBank(
  ownerId: string,
  question: DiagnosticQuestion,
  institutionId?: string
):
  | { ok: true; question: DiagnosticQuestion }
  | { ok: false; status: number; error: string } {
  const now = new Date().toISOString();
  let resolvedId = question.id || `q-bank-${crypto.randomBytes(5).toString('hex')}`;
  const existing = questionBankStore.get(resolvedId);

  if (existing) {
    if (existing.sourceType === 'builtin') {
      // Never overwrite builtin items; create a teacher-owned copy
      resolvedId = `q-bank-${crypto.randomBytes(5).toString('hex')}`;
    } else if (existing.ownerId !== ownerId) {
      return {
        ok: false,
        status: 403,
        error: 'Forbidden: You cannot overwrite another educator’s question bank item.',
      };
    }
  }

  const saved: DiagnosticQuestion = {
    ...question,
    id: resolvedId,
    ownerId,
    institutionId: institutionId ?? existing?.institutionId ?? question.institutionId,
    sourceType: question.sourceType === 'builtin' ? 'teacher' : question.sourceType,
    updatedAt: now,
    createdAt: existing?.createdAt || question.createdAt || now,
  };
  questionBankStore.set(saved.id, saved);
  dbSaveQuestionBankItem(saved);
  return { ok: true, question: saved };
}

export function deleteFromQuestionBank(
  ownerId: string,
  questionId: string
): { ok: true } | { ok: false; status: number; error: string } {
  const existing = questionBankStore.get(questionId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Question not found in bank.' };
  }
  if (existing.sourceType === 'builtin' || existing.ownerId !== ownerId) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: You can only delete your own question bank items.',
    };
  }
  questionBankStore.delete(questionId);
  dbDeleteQuestionBankItem(questionId);
  return { ok: true };
}

export function setSessionCourseBinding(
  sessionId: string,
  ownerId: string,
  courseId: string,
  institutionId?: string
): boolean {
  const rt = sessionsById.get(sessionId);
  if (!rt || rt.session.ownerId !== ownerId) return false;
  rt.session = {
    ...rt.session,
    courseId,
    ...(institutionId ? { institutionId } : {}),
    updatedAt: new Date().toISOString(),
  };
  dbSaveLiveSession(rt.session);
  broadcastSessionUpdate(sessionId);
  return true;
}

export function reassignCourseLiveSessions(
  courseId: string,
  linkedIds: string[],
  newOwnerId: string,
  newOwnerName: string
): number {
  const wanted = new Set(linkedIds || []);
  let transferred = 0;
  const now = new Date().toISOString();

  withTransaction(() => {
    for (const rt of sessionsById.values()) {
      if (wanted.has(rt.session.id) || rt.session.courseId === courseId) {
        rt.session = {
          ...rt.session,
          ownerId: newOwnerId,
          ownerName: newOwnerName,
          courseId: rt.session.courseId ?? courseId,
          updatedAt: now,
        };
        rt.questions = rt.questions.map((q) => ({ ...q, ownerId: newOwnerId }));
        dbSaveLiveSession(rt.session);
        dbReplaceSessionQuestions(rt.session.id, rt.questions);
        transferred += 1;
      }
    }
  });

  return transferred;
}

export function reassignTeacherSessions(
  oldOwnerId: string,
  newOwnerId: string,
  newOwnerName: string
): number {
  let transferred = 0;
  const now = new Date().toISOString();

  withTransaction(() => {
    for (const rt of sessionsById.values()) {
      if (rt.session.ownerId === oldOwnerId) {
        rt.session = {
          ...rt.session,
          ownerId: newOwnerId,
          ownerName: newOwnerName,
          updatedAt: now,
        };
        rt.questions = rt.questions.map((q) =>
          q.ownerId === oldOwnerId ? { ...q, ownerId: newOwnerId } : q
        );
        dbSaveLiveSession(rt.session);
        dbReplaceSessionQuestions(rt.session.id, rt.questions);
        transferred += 1;
      }
    }
    for (const [id, q] of questionBankStore.entries()) {
      if (q.ownerId === oldOwnerId) {
        const updated = { ...q, ownerId: newOwnerId, updatedAt: now };
        questionBankStore.set(id, updated);
        dbSaveQuestionBankItem(updated);
      }
    }
  });

  return transferred;
}

export function scrubStudentFromLiveClassrooms(studentUserId: string): void {
  for (const rt of sessionsById.values()) {
    for (const p of rt.participants.values()) {
      if (p.studentUserId === studentUserId) {
        p.displayName = 'Redacted Student';
      }
    }
  }
  dbScrubLiveParticipantByStudentUserId(studentUserId);
}

export function getPublicPresentationAnalytics(sessionId: string): {
  publicState: PublicSessionState;
  aggregateMisconceptions: Array<{
    misconceptionId: string;
    title: string;
    studentsAssessed: number;
    studentsWithSupportingEvidence: number;
    studentsWithRepeatedIndication: number;
  }>;
  interventionSummaries: Array<{
    misconceptionTitle: string;
    matchedStudentCount: number;
    matchedBeforePercent: number | null;
    matchedAfterPercent: number | null;
    percentagePointChange: number | null;
  }>;
} | null {
  const rt = sessionsById.get(sessionId);
  if (!rt) return null;
  const publicState = getPublicSessionState(sessionId)!;

  // Strictly gate misconception summaries until results are released or session is in RESULTS / COMPLETED!
  const canExposeResults =
    rt.session.resultsReleased === true ||
    rt.session.state === 'RESULTS' ||
    rt.session.state === 'COMPLETED';

  if (!canExposeResults) {
    return {
      publicState,
      aggregateMisconceptions: [],
      interventionSummaries: [],
    };
  }

  const report = aggregateClassroomAnalytics({
    sessionId,
    datasetSource: 'live',
    questions: rt.questions,
    participants: Array.from(rt.participants.values()),
    responses: Array.from(rt.responses.values()),
    interventions: rt.interventions,
  });

  return {
    publicState,
    aggregateMisconceptions: report.misconceptionSummaries.map((m) => ({
      misconceptionId: m.misconceptionId,
      title: m.title,
      studentsAssessed: m.studentsAssessed,
      studentsWithSupportingEvidence: m.studentsWithSupportingEvidence,
      studentsWithRepeatedIndication: m.studentsWithRepeatedIndication,
    })),
    interventionSummaries: report.interventionComparisons.map((iv) => ({
      misconceptionTitle: iv.misconceptionTitle,
      matchedStudentCount: iv.matchedStudentCount,
      matchedBeforePercent: iv.matchedBeforePercent,
      matchedAfterPercent: iv.matchedAfterPercent,
      percentagePointChange: iv.percentagePointChange,
    })),
  };
}
