import type { ClassroomSession, SessionState } from '../types/domain.ts';

const ALLOWED_TRANSITIONS: Record<SessionState, SessionState[]> = {
  CREATED: ['LOBBY', 'COMPLETED'],
  LOBBY: ['QUESTION_ACTIVE', 'COMPLETED'],
  QUESTION_ACTIVE: ['QUESTION_CLOSED', 'COMPLETED'],
  QUESTION_CLOSED: ['RESULTS', 'QUESTION_ACTIVE', 'COMPLETED'],
  RESULTS: ['QUESTION_ACTIVE', 'LOBBY', 'COMPLETED'],
  COMPLETED: [],
};

export function canTransitionState(from: SessionState, to: SessionState): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export interface StateTransitionCommand {
  targetState: SessionState;
  questionId?: string | null;
  questionVersion?: number | null;
  newAttemptId?: string | null;
  nowIso?: string;
}

export function applySessionTransition(
  session: ClassroomSession,
  command: StateTransitionCommand
): { ok: true; nextSession: ClassroomSession } | { ok: false; error: string } {
  const { targetState, questionId, questionVersion, newAttemptId, nowIso = new Date().toISOString() } = command;

  if (session.state === 'COMPLETED') {
    return { ok: false, error: 'Completed sessions cannot transition to another state.' };
  }

  if (!canTransitionState(session.state, targetState)) {
    return {
      ok: false,
      error: `Invalid state transition from ${session.state} to ${targetState}.`,
    };
  }

  if (targetState === 'QUESTION_ACTIVE') {
    const qId = questionId ?? session.activeQuestionId;
    if (!qId) {
      return { ok: false, error: 'Publishing a question requires a valid questionId.' };
    }
    return {
      ok: true,
      nextSession: {
        ...session,
        state: 'QUESTION_ACTIVE',
        activeQuestionId: qId,
        activeQuestionVersion: questionVersion ?? session.activeQuestionVersion ?? 1,
        activeAttemptId: newAttemptId ?? `att-${session.stateRevision + 1}`,
        stateRevision: session.stateRevision + 1,
        publishedAt: nowIso,
        closedAt: null,
        resultsReleased: false,
        updatedAt: nowIso,
      },
    };
  }

  if (targetState === 'QUESTION_CLOSED') {
    return {
      ok: true,
      nextSession: {
        ...session,
        state: 'QUESTION_CLOSED',
        stateRevision: session.stateRevision + 1,
        closedAt: nowIso,
        resultsReleased: false,
        updatedAt: nowIso,
      },
    };
  }

  if (targetState === 'RESULTS') {
    return {
      ok: true,
      nextSession: {
        ...session,
        state: 'RESULTS',
        stateRevision: session.stateRevision + 1,
        resultsReleased: true,
        updatedAt: nowIso,
      },
    };
  }

  if (targetState === 'LOBBY') {
    return {
      ok: true,
      nextSession: {
        ...session,
        state: 'LOBBY',
        stateRevision: session.stateRevision + 1,
        resultsReleased: false,
        updatedAt: nowIso,
      },
    };
  }

  // COMPLETED
  return {
    ok: true,
    nextSession: {
      ...session,
      state: 'COMPLETED',
      stateRevision: session.stateRevision + 1,
      closedAt: session.closedAt ?? nowIso,
      updatedAt: nowIso,
    },
  };
}

/**
 * Prevents stale clients from submitting answers to closed, completed, or superseded questions.
 */
export function validateResponseSubmissionWindow(params: {
  session: ClassroomSession;
  questionId: string;
  questionVersion: number;
  clientStateRevision?: number;
}): { ok: true } | { ok: false; code: string; message: string } {
  const { session, questionId, questionVersion, clientStateRevision } = params;

  if (session.state === 'COMPLETED') {
    return { ok: false, code: 'SESSION_COMPLETED', message: 'This classroom session has ended.' };
  }
  if (session.state !== 'QUESTION_ACTIVE') {
    return {
      ok: false,
      code: 'QUESTION_NOT_ACTIVE',
      message: 'This question is no longer accepting submissions.',
    };
  }
  if (session.activeQuestionId !== questionId || (session.activeQuestionVersion ?? 1) !== questionVersion) {
    return {
      ok: false,
      code: 'SUPERSEDED_QUESTION',
      message: 'The active classroom question has moved on. Refreshing your view.',
    };
  }
  if (
    typeof clientStateRevision === 'number' &&
    clientStateRevision !== session.stateRevision
  ) {
    return {
      ok: false,
      code: 'STALE_REVISION',
      message: 'Your view was out of sync with the classroom state. Please review the current question.',
    };
  }

  return { ok: true };
}
