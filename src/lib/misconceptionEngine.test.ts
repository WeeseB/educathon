import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateClassroomAnalytics,
  classifyEvidenceState,
  evaluateSimpleArithmetic,
  normalizeMisconceptionId,
  validateDiagnosticQuestion,
} from './misconceptionEngine';
import type {
  ClassroomParticipant,
  DiagnosticQuestion,
  InterventionRecord,
  StudentResponse,
} from '../types/domain';

function makeQuestion(
  id: string,
  text: string,
  correctText: string,
  distractorText: string,
  isVerification = false
): DiagnosticQuestion {
  return {
    id,
    version: 1,
    ownerId: 'prof-1',
    subject: 'Mathematics',
    topic: 'Order of Operations',
    educationalLevel: 'Secondary school',
    learningObjective: 'Evaluate expressions using standard operator precedence',
    text,
    questionType: 'computational',
    difficulty: 'introductory',
    options: [
      {
        id: 'a',
        text: correctText,
        isCorrect: true,
        diagnosticStatus: 'correct',
        misconceptionId: null,
        reasoningPathway: 'Evaluates multiplication before addition.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
      {
        id: 'b',
        text: distractorText,
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
        reasoningPathway: 'Evaluates strictly left-to-right before multiplication.',
        diagnosticRelevance: 'high',
        suggestedIntervention: 'Highlight multiplication grouping before addition.',
      },
    ],
    correctOptionId: 'a',
    explanation: 'Multiplication takes precedence over addition.',
    targetedMisconceptionIds: ['MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT'],
    approved: true,
    sourceType: 'teacher',
    isVerification,
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
  };
}

test('normalizeMisconceptionId canonicalizes equivalent identifiers', () => {
  assert.equal(
    normalizeMisconceptionId('math.pemdas.left-to-right'),
    'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT'
  );
  assert.equal(
    normalizeMisconceptionId('  math.fractions.add denominators  '),
    'MATH.FRACTIONS.ADD_DENOMINATORS'
  );
  assert.equal(normalizeMisconceptionId(''), null);
});

test('evaluateSimpleArithmetic computes operator precedence deterministically', () => {
  assert.equal(evaluateSimpleArithmetic('8 + 4 × 2'), 16);
  assert.equal(evaluateSimpleArithmetic('6 + 3 * 4'), 18);
  assert.equal(evaluateSimpleArithmetic('(8 + 4) * 2'), 24);
  assert.equal(evaluateSimpleArithmetic('10 + 5 \\times 3'), 25);
  assert.equal(evaluateSimpleArithmetic('10 / 0'), null);
});

test('validateDiagnosticQuestion catches arithmetic mismatch and accepts valid questions', () => {
  const badMath = validateDiagnosticQuestion({
    text: 'What is 8 + 4 × 2?',
    correctOptionId: 'a',
    options: [
      { id: 'a', text: '24', isCorrect: true, misconceptionId: null, diagnosticStatus: 'correct' },
      { id: 'b', text: '16', isCorrect: false, misconceptionId: null, diagnosticStatus: 'non_diagnostic' },
    ],
  });
  assert.equal(badMath.valid, false);
  assert.ok(badMath.errors.some((e) => e.includes('evaluates to 16')));

  const goodMath = validateDiagnosticQuestion(makeQuestion('q1', 'What is 8 + 4 × 2?', '16', '24'));
  assert.equal(goodMath.valid, true);
});

test('classifyEvidenceState distinguishes preliminary, repeated, mixed, and improvement observed', () => {
  assert.equal(
    classifyEvidenceState({
      supportingDistinctQuestions: 0,
      correctRelevantQuestions: 0,
      verificationCorrectCount: 0,
      verificationSupportingCount: 0,
      ambiguousOrNonDiagnosticCount: 0,
      hadPreInterventionSupport: false,
    }),
    'insufficient_evidence'
  );
  assert.equal(
    classifyEvidenceState({
      supportingDistinctQuestions: 1,
      correctRelevantQuestions: 0,
      verificationCorrectCount: 0,
      verificationSupportingCount: 0,
      ambiguousOrNonDiagnosticCount: 0,
      hadPreInterventionSupport: true,
    }),
    'preliminary_indication'
  );
  assert.equal(
    classifyEvidenceState({
      supportingDistinctQuestions: 2,
      correctRelevantQuestions: 0,
      verificationCorrectCount: 0,
      verificationSupportingCount: 0,
      ambiguousOrNonDiagnosticCount: 0,
      hadPreInterventionSupport: true,
    }),
    'repeated_indication'
  );
  assert.equal(
    classifyEvidenceState({
      supportingDistinctQuestions: 1,
      correctRelevantQuestions: 1,
      verificationCorrectCount: 0,
      verificationSupportingCount: 0,
      ambiguousOrNonDiagnosticCount: 0,
      hadPreInterventionSupport: true,
    }),
    'mixed_evidence'
  );
  assert.equal(
    classifyEvidenceState({
      supportingDistinctQuestions: 2,
      correctRelevantQuestions: 0,
      verificationCorrectCount: 1,
      verificationSupportingCount: 0,
      ambiguousOrNonDiagnosticCount: 0,
      hadPreInterventionSupport: true,
    }),
    'improvement_observed'
  );
});

test('aggregateClassroomAnalytics deduplicates same-question responses and computes matched-cohort intervention delta', () => {
  const q1 = makeQuestion('q1', 'What is 8 + 4 × 2?', '16', '24', false);
  const q2 = makeQuestion('q2', 'What is 6 + 3 × 4?', '18', '36', false);
  const q3 = makeQuestion('q3', 'What is 10 + 2 × 5?', '20', '60', true);

  const participants: ClassroomParticipant[] = [
    { id: 'stu-1', sessionId: 's1', displayName: 'Nadia', joinedAt: '2026-12-01T09:00:00.000Z', lastSeenAt: '2026-12-01T09:10:00.000Z', isSynthetic: false },
    { id: 'stu-2', sessionId: 's1', displayName: 'Karim', joinedAt: '2026-12-01T09:00:00.000Z', lastSeenAt: '2026-12-01T09:10:00.000Z', isSynthetic: false },
    { id: 'stu-3', sessionId: 's1', displayName: 'Rami', joinedAt: '2026-12-01T09:00:00.000Z', lastSeenAt: '2026-12-01T09:05:00.000Z', isSynthetic: false },
  ];

  const makeResp = (
    id: string,
    participantId: string,
    questionId: string,
    attemptId: string,
    selectedOptionId: 'a' | 'b',
    confidence: StudentResponse['confidence'],
    isVerification: boolean,
    submittedAt: string
  ): StudentResponse => ({
    id,
    sessionId: 's1',
    participantId,
    questionId,
    questionVersion: 1,
    attemptId,
    selectedOptionId,
    isCorrect: selectedOptionId === 'a',
    diagnosticStatus: selectedOptionId === 'a' ? 'correct' : 'diagnostic',
    misconceptionId: selectedOptionId === 'a' ? null : 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
    confidence,
    durationMs: 12000,
    isVerification,
    submittedAt,
  });

  const responses: StudentResponse[] = [
    makeResp('r-dup', 'stu-1', 'q1', 'att-0', 'b', 'very_sure', false, '2026-12-01T09:01:00.000Z'),
    makeResp('r-1', 'stu-1', 'q1', 'att-1', 'b', 'very_sure', false, '2026-12-01T09:02:00.000Z'),
    makeResp('r-2', 'stu-1', 'q2', 'att-2', 'b', 'very_sure', false, '2026-12-01T09:04:00.000Z'),
    makeResp('r-3', 'stu-1', 'q3', 'att-3', 'a', 'very_sure', true, '2026-12-01T09:10:00.000Z'),
    makeResp('r-4', 'stu-2', 'q1', 'att-1', 'b', 'somewhat_sure', false, '2026-12-01T09:02:00.000Z'),
    makeResp('r-5', 'stu-2', 'q2', 'att-2', 'b', 'somewhat_sure', false, '2026-12-01T09:04:00.000Z'),
    makeResp('r-6', 'stu-2', 'q3', 'att-3', 'a', 'very_sure', true, '2026-12-01T09:10:00.000Z'),
    makeResp('r-7', 'stu-3', 'q1', 'att-1', 'b', 'not_sure', false, '2026-12-01T09:02:00.000Z'),
    makeResp('r-8', 'stu-3', 'q2', 'att-2', 'b', 'not_sure', false, '2026-12-01T09:04:00.000Z'),
  ];

  const interventions: InterventionRecord[] = [
    {
      id: 'iv-1',
      sessionId: 's1',
      misconceptionId: 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
      misconceptionTitle: 'Left-to-right evaluation',
      learningObjective: 'Evaluate expressions using standard operator precedence',
      teachingNote: 'Grouped multiplication visually using brackets.',
      baselineQuestionIds: ['q1', 'q2'],
      verificationQuestionId: 'q3',
      createdAt: '2026-12-01T09:08:00.000Z',
      completedAt: '2026-12-01T09:11:00.000Z',
    },
  ];

  const report = aggregateClassroomAnalytics({
    sessionId: 's1',
    datasetSource: 'live',
    questions: [q1, q2, q3],
    participants,
    responses,
    interventions,
  });

  assert.equal(report.totalParticipants, 3);
  // 3 on q1 + 3 on q2 + 2 on q3 = 8 unique (participant, question) responses
  assert.equal(report.totalResponses, 8);

  const stu1 = report.studentAnalytics.find((s) => s.participantId === 'stu-1')!;
  const opsMis1 = stu1.misconceptions.find(
    (m) => m.misconceptionId === 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT'
  )!;
  assert.equal(opsMis1.supportingDistinctQuestions, 2);
  assert.equal(opsMis1.verificationCorrectCount, 1);
  assert.equal(opsMis1.evidenceState, 'improvement_observed');

  const stu3 = report.studentAnalytics.find((s) => s.participantId === 'stu-3')!;
  const opsMis3 = stu3.misconceptions.find(
    (m) => m.misconceptionId === 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT'
  )!;
  assert.equal(opsMis3.evidenceState, 'repeated_indication');

  assert.equal(report.interventionComparisons.length, 1);
  const comp = report.interventionComparisons[0];
  assert.equal(comp.beforeTotalAnswered, 3);
  assert.equal(comp.afterTotalAnswered, 2);
  assert.equal(comp.matchedStudentCount, 2);
  assert.equal(comp.participationDelta, -1);
  assert.equal(comp.percentagePointChange, 100);
});
