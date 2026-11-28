import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateClassroomAnalytics,
  classifyEvidenceState,
  evaluateSimpleArithmetic,
  normalizeMisconceptionId,
  validateDiagnosticQuestion,
} from './misconceptionEngine';
import { BUILTIN_QUESTIONS, buildSyntheticDemoDataset } from '../data/curatedQuestions';
import type { StudentResponse } from '../types/domain';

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

test('validateDiagnosticQuestion catches arithmetic mismatch and duplicate options', () => {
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

  const goodMath = validateDiagnosticQuestion(BUILTIN_QUESTIONS[0]);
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
  const mathQuestions = BUILTIN_QUESTIONS.filter((q) => q.topic === 'Order of Operations');
  const demo = buildSyntheticDemoDataset('demo-1');

  // Inject a duplicate submission for syn-stu-1 on Q1 to ensure deduplication prevents double-counting
  const dupResponse: StudentResponse = {
    ...demo.responses[0],
    id: 'dup-attempt',
    attemptId: 'att0',
    submittedAt: '2026-11-28T09:12:00.000Z',
  };

  const report = aggregateClassroomAnalytics({
    sessionId: 'demo-1',
    datasetSource: 'synthetic_demo',
    questions: mathQuestions,
    participants: demo.participants,
    responses: [dupResponse, ...demo.responses],
    interventions: demo.interventions,
  });

  assert.equal(report.totalParticipants, 16);
  // 16 on Q1 + 16 on Q2 + 15 on Q3 = 47 unique (participant, question) responses
  assert.equal(report.totalResponses, 47);

  const stu1 = report.studentAnalytics.find((s) => s.participantId === 'syn-stu-1')!;
  const opsMis = stu1.misconceptions.find(
    (m) => m.misconceptionId === 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT'
  )!;
  assert.equal(opsMis.supportingDistinctQuestions, 2);
  assert.equal(opsMis.verificationCorrectCount, 1);
  assert.equal(opsMis.evidenceState, 'improvement_observed');

  const stu4 = report.studentAnalytics.find((s) => s.participantId === 'syn-stu-4')!;
  const opsMis4 = stu4.misconceptions.find(
    (m) => m.misconceptionId === 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT'
  )!;
  assert.equal(opsMis4.evidenceState, 'repeated_indication');

  // Matched cohort comparison: 15 of 16 students completed both baseline and verification
  assert.equal(report.interventionComparisons.length, 1);
  const comp = report.interventionComparisons[0];
  assert.equal(comp.beforeTotalAnswered, 16);
  assert.equal(comp.afterTotalAnswered, 15);
  assert.equal(comp.matchedStudentCount, 15);
  assert.equal(comp.participationDelta, -1);
  assert.ok((comp.percentagePointChange ?? 0) > 50);
});
