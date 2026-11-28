import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySessionTransition,
  canTransitionState,
  validateResponseSubmissionWindow,
} from './classroomStateMachine';
import type { ClassroomSession } from '../types/domain';

function makeSession(overrides: Partial<ClassroomSession> = {}): ClassroomSession {
  return {
    id: 'sess-1',
    code: 'MATH42',
    ownerId: 'teacher-1',
    title: 'Test Session',
    subject: 'Mathematics',
    topic: 'Order of Operations',
    educationalLevel: 'Middle school',
    className: 'Grade 7A',
    learningObjectives: ['Apply precedence'],
    confidenceEnabled: true,
    state: 'CREATED',
    activeQuestionId: null,
    activeQuestionVersion: null,
    activeAttemptId: 'att-0',
    stateRevision: 1,
    publishedAt: null,
    closedAt: null,
    resultsReleased: false,
    questionIds: ['q-1'],
    isDemo: false,
    createdAt: '2026-11-28T09:00:00.000Z',
    updatedAt: '2026-11-28T09:00:00.000Z',
    ...overrides,
  };
}

test('classroom state machine enforces legal transitions and increments revision', () => {
  assert.equal(canTransitionState('CREATED', 'LOBBY'), true);
  assert.equal(canTransitionState('CREATED', 'RESULTS'), false);
  assert.equal(canTransitionState('COMPLETED', 'LOBBY'), false);

  const s0 = makeSession();
  const r1 = applySessionTransition(s0, { targetState: 'LOBBY' });
  assert.equal(r1.ok, true);
  if (!r1.ok) return;
  assert.equal(r1.nextSession.state, 'LOBBY');
  assert.equal(r1.nextSession.stateRevision, 2);

  const r2 = applySessionTransition(r1.nextSession, {
    targetState: 'QUESTION_ACTIVE',
    questionId: 'q-1',
    questionVersion: 1,
  });
  assert.equal(r2.ok, true);
  if (!r2.ok) return;
  assert.equal(r2.nextSession.state, 'QUESTION_ACTIVE');
  assert.equal(r2.nextSession.activeQuestionId, 'q-1');
  assert.equal(r2.nextSession.stateRevision, 3);

  const illegal = applySessionTransition(r2.nextSession, { targetState: 'RESULTS' });
  assert.equal(illegal.ok, false);
});

test('validateResponseSubmissionWindow rejects stale revisions and closed questions', () => {
  const active = makeSession({
    state: 'QUESTION_ACTIVE',
    activeQuestionId: 'q-1',
    activeQuestionVersion: 1,
    stateRevision: 5,
  });

  assert.equal(
    validateResponseSubmissionWindow({
      session: active,
      questionId: 'q-1',
      questionVersion: 1,
      clientStateRevision: 5,
    }).ok,
    true
  );

  const stale = validateResponseSubmissionWindow({
    session: active,
    questionId: 'q-1',
    questionVersion: 1,
    clientStateRevision: 4,
  });
  assert.equal(stale.ok, false);

  const closed = makeSession({ state: 'QUESTION_CLOSED', activeQuestionId: 'q-1', activeQuestionVersion: 1 });
  assert.equal(
    validateResponseSubmissionWindow({ session: closed, questionId: 'q-1', questionVersion: 1 }).ok,
    false
  );
});
