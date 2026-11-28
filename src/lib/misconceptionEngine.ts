import { BUILTIN_MISCONCEPTIONS } from '../data/curatedQuestions';
import type {
  ClassroomAnalyticsReport,
  ClassroomParticipant,
  ClassMisconceptionSummary,
  DiagnosticQuestion,
  EvidenceProvenanceItem,
  EvidenceState,
  InterventionComparison,
  InterventionRecord,
  MisconceptionDefinition,
  StudentAnalyticsRecord,
  StudentMisconceptionEvidence,
  StudentResponse,
} from '../types/domain';

/**
 * Normalizes a misconception identifier to a stable canonical format:
 * SUBJECT.TOPIC.SPECIFIC_PATTERN (uppercase ASCII letters, digits, underscores, dots).
 */
export function normalizeMisconceptionId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[\s\-/]+/g, '_')
    .replace(/[^A-Z0-9._]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/_{2,}/g, '_')
    .replace(/^\.|\.$/g, '');
  if (!cleaned || cleaned.length < 3) return null;

  // Canonical aliases so equivalent identifiers map to one stable ID
  const aliases: Record<string, string> = {
    'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT_EVALUATION': 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
    'MATH.PEMDAS.LEFT_TO_RIGHT': 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
    'MATH.FRACTIONS.ADD_ACROSS': 'MATH.FRACTIONS.ADD_DENOMINATORS',
    'MATH.FRACTIONS.ADDING_DENOMINATORS': 'MATH.FRACTIONS.ADD_DENOMINATORS',
    'PHYSICS.NEWTONS_FIRST_LAW.MOTION_REQUIRES_FORCE':
      'PHYSICS.NEWTONIAN_MECHANICS.MOTION_REQUIRES_NET_FORCE',
    'CHEMISTRY.MASS_CONSERVATION.GAS_WEIGHTLESS':
      'CHEMISTRY.CONSERVATION_OF_MASS.GAS_HAS_NO_MASS',
  };

  return aliases[cleaned] ?? cleaned;
}

/**
 * Deterministic safe recursive-descent arithmetic parser for validating simple arithmetic expressions
 * (supports +, -, *, ×, /, ÷, parentheses, decimals, unary minus). Never uses eval().
 */
export function evaluateSimpleArithmetic(expression: string): number | null {
  const normalized = expression
    .replace(/\\times|×/g, '*')
    .replace(/\\div|÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  if (!normalized || !/^[0-9+\-*/().]+$/.test(normalized)) {
    return null;
  }

  let pos = 0;

  const parseExpression = (): number => {
    let left = parseTerm();
    while (pos < normalized.length && (normalized[pos] === '+' || normalized[pos] === '-')) {
      const op = normalized[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (pos < normalized.length && (normalized[pos] === '*' || normalized[pos] === '/')) {
      const op = normalized[pos++];
      const right = parseFactor();
      if (op === '/' && right === 0) {
        throw new Error('Division by zero');
      }
      left = op === '*' ? left * right : left / right;
    }
    return left;
  };

  const parseFactor = (): number => {
    if (normalized[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (normalized[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (normalized[pos] === '(') {
      pos++;
      const val = parseExpression();
      if (normalized[pos] !== ')') {
        throw new Error('Unmatched parenthesis');
      }
      pos++;
      return val;
    }
    const start = pos;
    while (pos < normalized.length && /[0-9.]/.test(normalized[pos])) {
      pos++;
    }
    if (start === pos) {
      throw new Error('Expected number');
    }
    const num = Number(normalized.slice(start, pos));
    if (!Number.isFinite(num)) {
      throw new Error('Invalid number');
    }
    return num;
  };

  try {
    const result = parseExpression();
    if (pos !== normalized.length || !Number.isFinite(result)) {
      return null;
    }
    return Math.round(result * 1e9) / 1e9;
  } catch {
    return null;
  }
}

/**
 * Validates a diagnostic question structure deterministically before teacher review/save.
 */
export function validateDiagnosticQuestion(question: {
  text: string;
  options: Array<{ id: string; text: string; isCorrect: boolean; misconceptionId: string | null; diagnosticStatus: string }>;
  correctOptionId: string;
}): { valid: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!question.text || question.text.trim().length < 5) {
    errors.push('Question text must be at least 5 characters.');
  }
  if (!Array.isArray(question.options) || question.options.length < 2) {
    errors.push('At least two answer options are required.');
    return { valid: false, errors, warnings };
  }

  const ids = new Set<string>();
  const texts = new Set<string>();
  let correctCount = 0;

  for (const opt of question.options) {
    if (!opt.id || ids.has(opt.id)) {
      errors.push(`Duplicate or missing option ID: "${opt.id}".`);
    }
    ids.add(opt.id);

    const normText = opt.text.trim().toLowerCase();
    if (!normText) {
      errors.push(`Option "${opt.id}" has empty text.`);
    } else if (texts.has(normText)) {
      errors.push(`Duplicate answer text detected: "${opt.text}".`);
    }
    texts.add(normText);

    if (opt.isCorrect) {
      correctCount++;
    }
    if (opt.diagnosticStatus === 'diagnostic' && !normalizeMisconceptionId(opt.misconceptionId)) {
      warnings.push(`Diagnostic option "${opt.text}" is missing a normalized misconception ID.`);
    }
  }

  if (correctCount !== 1) {
    errors.push(`Question must have exactly 1 correct answer (found ${correctCount}).`);
  }
  if (!ids.has(question.correctOptionId)) {
    errors.push('correctOptionId does not match any option ID.');
  } else {
    const matched = question.options.find((o) => o.id === question.correctOptionId);
    if (matched && !matched.isCorrect) {
      errors.push('Option referenced by correctOptionId is not marked isCorrect.');
    }
  }

  // Deterministic arithmetic check when question contains a plain numeric expression like "8 + 4 × 2"
  const exprMatch = question.text.match(/(\d+(?:\.\d+)?\s*(?:[+\-*/×÷]|\\times|\\div)\s*\d+(?:\.\d+)?(?:\s*(?:[+\-*/×÷]|\\times|\\div)\s*\d+(?:\.\d+)?)*)/);
  if (exprMatch) {
    const expected = evaluateSimpleArithmetic(exprMatch[1]);
    const correctOpt = question.options.find((o) => o.id === question.correctOptionId);
    if (expected !== null && correctOpt) {
      const numericAnswer = Number(correctOpt.text.replace(/[$,\s]/g, ''));
      if (Number.isFinite(numericAnswer) && Math.abs(numericAnswer - expected) > 1e-6) {
        errors.push(
          `Deterministic arithmetic check failed: expression "${exprMatch[1].trim()}" evaluates to ${expected}, but the marked correct answer is "${correctOpt.text}".`
        );
      }
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Deterministic evidence state classification heuristics.
 * Never labels a student as definitively holding a misconception from a single answer.
 */
export function classifyEvidenceState(params: {
  supportingDistinctQuestions: number;
  correctRelevantQuestions: number;
  verificationCorrectCount: number;
  verificationSupportingCount: number;
  ambiguousOrNonDiagnosticCount: number;
  hadPreInterventionSupport: boolean;
}): EvidenceState {
  const {
    supportingDistinctQuestions,
    correctRelevantQuestions,
    verificationCorrectCount,
    verificationSupportingCount,
    ambiguousOrNonDiagnosticCount,
    hadPreInterventionSupport,
  } = params;

  const totalInterpretable = supportingDistinctQuestions + correctRelevantQuestions;

  if (totalInterpretable === 0 && ambiguousOrNonDiagnosticCount === 0) {
    return 'insufficient_evidence';
  }

  // Improvement observed: earlier responses supported misconception AND post-intervention verification was answered correctly without fresh verification support
  if (hadPreInterventionSupport && verificationCorrectCount >= 1 && verificationSupportingCount === 0) {
    return 'improvement_observed';
  }

  if (supportingDistinctQuestions === 0) {
    // Only non-diagnostic incorrect answers or only correct answers (no misconception evidence)
    if (ambiguousOrNonDiagnosticCount > 0 && correctRelevantQuestions === 0) {
      return 'further_assessment_recommended';
    }
    return 'insufficient_evidence';
  }

  // Both supporting and contradictory (correct) evidence across baseline items
  if (supportingDistinctQuestions >= 1 && correctRelevantQuestions >= 1) {
    return 'mixed_evidence';
  }

  if (supportingDistinctQuestions >= 2) {
    return 'repeated_indication';
  }

  if (supportingDistinctQuestions === 1) {
    return 'preliminary_indication';
  }

  return 'further_assessment_recommended';
}

export function getMisconceptionMetadata(
  misconceptionId: string,
  questions: DiagnosticQuestion[],
  customCatalog: Record<string, MisconceptionDefinition> = {}
): MisconceptionDefinition {
  const normId = normalizeMisconceptionId(misconceptionId) ?? misconceptionId;
  if (customCatalog[normId]) return customCatalog[normId];
  if (BUILTIN_MISCONCEPTIONS[normId]) return BUILTIN_MISCONCEPTIONS[normId];

  // Derive clean metadata from the first question option referencing this misconception
  for (const q of questions) {
    const opt = q.options.find((o) => normalizeMisconceptionId(o.misconceptionId) === normId);
    if (opt) {
      const readableTitle = normId
        .split('.')
        .slice(-1)[0]
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/^\w/, (c) => c.toUpperCase());
      return {
        id: normId,
        subject: q.subject,
        topic: q.topic,
        learningObjective: q.learningObjective,
        title: readableTitle,
        description: opt.reasoningPathway || `Reasoning pattern associated with ${normId}.`,
        exampleReasoningError: opt.reasoningPathway || '',
        possibleIntervention:
          opt.suggestedIntervention ||
          `Revisit "${q.learningObjective}" using concrete counterexamples and administer a fresh verification item.`,
        verificationStrategy: `Administer a parallel question testing "${q.learningObjective}" with fresh examples.`,
      };
    }
  }

  return {
    id: normId,
    subject: 'General',
    topic: 'General',
    learningObjective: 'Conceptual understanding',
    title: normId,
    description: `Observed diagnostic pattern (${normId}).`,
    exampleReasoningError: '',
    possibleIntervention: 'Revisit the underlying concept and administer a targeted verification question.',
    verificationStrategy: 'Administer a parallel follow-up question.',
  };
}

/**
 * Deduplicates responses so multiple attempts on the same (participantId, questionId)
 * never count as independent evidence. Keeps the latest submitted response per question.
 */
function deduplicateResponsesByQuestion(responses: StudentResponse[]): StudentResponse[] {
  const latestByKey = new Map<string, StudentResponse>();
  for (const r of responses) {
    const key = `${r.participantId}::${r.questionId}`;
    const prev = latestByKey.get(key);
    if (!prev || r.submittedAt >= prev.submittedAt) {
      latestByKey.set(key, r);
    }
  }
  return Array.from(latestByKey.values());
}

export function aggregateClassroomAnalytics(params: {
  sessionId: string;
  datasetSource: 'live' | 'synthetic_demo';
  questions: DiagnosticQuestion[];
  participants: ClassroomParticipant[];
  responses: StudentResponse[];
  interventions: InterventionRecord[];
  customMisconceptions?: Record<string, MisconceptionDefinition>;
}): ClassroomAnalyticsReport {
  const {
    sessionId,
    datasetSource,
    questions,
    participants,
    responses,
    interventions,
    customMisconceptions = {},
  } = params;

  const dedupedResponses = deduplicateResponsesByQuestion(responses);
  const questionMap = new Map(questions.map((q) => [q.id, q]));
  const participantMap = new Map(participants.map((p) => [p.id, p]));

  // Collect all misconception IDs targeted across session questions or observed in responses
  const allMisconceptionIds = new Set<string>();
  for (const q of questions) {
    for (const mid of q.targetedMisconceptionIds) {
      const norm = normalizeMisconceptionId(mid);
      if (norm) allMisconceptionIds.add(norm);
    }
    for (const opt of q.options) {
      const norm = normalizeMisconceptionId(opt.misconceptionId);
      if (norm) allMisconceptionIds.add(norm);
    }
  }
  for (const r of dedupedResponses) {
    const norm = normalizeMisconceptionId(r.misconceptionId);
    if (norm) allMisconceptionIds.add(norm);
  }

  // Question-level analytics
  const questionAnalytics = questions.map((q) => {
    const qResponses = dedupedResponses.filter((r) => r.questionId === q.id);
    const totalResponses = qResponses.length;
    const correctCount = qResponses.filter((r) => r.isCorrect).length;
    const unansweredCount = Math.max(0, participants.length - totalResponses);

    const optionBreakdown = q.options.map((opt) => {
      const count = qResponses.filter((r) => r.selectedOptionId === opt.id).length;
      const percentage = totalResponses > 0 ? Math.round((count / totalResponses) * 100) : 0;
      return { option: opt, count, percentage };
    });

    return {
      question: q,
      totalResponses,
      unansweredCount,
      correctCount,
      accuracyPercent: totalResponses > 0 ? Math.round((correctCount / totalResponses) * 100) : null,
      optionBreakdown,
    };
  });

  // Topic & Learning Objective accuracy
  const topicBuckets = new Map<
    string,
    { topic: string; learningObjective: string; answered: number; correct: number }
  >();
  for (const r of dedupedResponses) {
    const q = questionMap.get(r.questionId);
    if (!q) continue;
    const key = `${q.topic}::${q.learningObjective}`;
    const bucket = topicBuckets.get(key) ?? {
      topic: q.topic,
      learningObjective: q.learningObjective,
      answered: 0,
      correct: 0,
    };
    bucket.answered += 1;
    if (r.isCorrect) bucket.correct += 1;
    topicBuckets.set(key, bucket);
  }

  const topicAccuracy = Array.from(topicBuckets.values()).map((b) => ({
    ...b,
    accuracyPercent: b.answered > 0 ? Math.round((b.correct / b.answered) * 100) : 0,
  }));

  // Per-student deterministic evidence aggregation
  const studentAnalytics: StudentAnalyticsRecord[] = participants.map((p) => {
    const pResponses = dedupedResponses.filter((r) => r.participantId === p.id);
    const answeredCount = pResponses.length;
    const correctCount = pResponses.filter((r) => r.isCorrect).length;
    const incorrectCount = answeredCount - correctCount;
    const unansweredCount = Math.max(0, questions.length - answeredCount);

    const confidenceBreakdown = {
      correctHigh: 0,
      correctLow: 0,
      incorrectHigh: 0,
      incorrectLow: 0,
      unspecified: 0,
    };

    const objMap = new Map<string, { answered: number; correct: number }>();

    for (const r of pResponses) {
      const q = questionMap.get(r.questionId);
      if (q) {
        const prev = objMap.get(q.learningObjective) ?? { answered: 0, correct: 0 };
        prev.answered += 1;
        if (r.isCorrect) prev.correct += 1;
        objMap.set(q.learningObjective, prev);
      }

      if (!r.confidence) {
        confidenceBreakdown.unspecified += 1;
      } else if (r.isCorrect) {
        if (r.confidence === 'very_sure') confidenceBreakdown.correctHigh += 1;
        else confidenceBreakdown.correctLow += 1;
      } else {
        if (r.confidence === 'very_sure') confidenceBreakdown.incorrectHigh += 1;
        else confidenceBreakdown.incorrectLow += 1;
      }
    }

    const misconceptions: StudentMisconceptionEvidence[] = [];

    for (const mid of allMisconceptionIds) {
      const relevantQuestions = questions.filter(
        (q) =>
          q.targetedMisconceptionIds.some((id) => normalizeMisconceptionId(id) === mid) ||
          q.options.some((o) => normalizeMisconceptionId(o.misconceptionId) === mid)
      );

      let supportingDistinctQuestions = 0;
      let correctRelevantQuestions = 0;
      let verificationCorrectCount = 0;
      let verificationSupportingCount = 0;
      let ambiguousOrNonDiagnosticCount = 0;
      let unansweredRelevantCount = 0;
      let highConfidenceSupportingCount = 0;
      let hadPreInterventionSupport = false;
      const provenance: EvidenceProvenanceItem[] = [];

      for (const q of relevantQuestions) {
        const resp = pResponses.find((r) => r.questionId === q.id);
        if (!resp) {
          unansweredRelevantCount += 1;
          continue;
        }
        const selectedOpt = q.options.find((o) => o.id === resp.selectedOptionId);
        const correctOpt = q.options.find((o) => o.id === q.correctOptionId);
        const respMid = normalizeMisconceptionId(resp.misconceptionId);
        const isVerification = Boolean(resp.isVerification || q.isVerification);
        const matchedMisconception = !resp.isCorrect && respMid === mid;

        if (matchedMisconception) {
          if (isVerification) {
            verificationSupportingCount += 1;
          } else {
            supportingDistinctQuestions += 1;
            hadPreInterventionSupport = true;
          }
          if (resp.confidence === 'very_sure') {
            highConfidenceSupportingCount += 1;
          }
        } else if (resp.isCorrect) {
          if (isVerification) {
            verificationCorrectCount += 1;
          } else {
            correctRelevantQuestions += 1;
          }
        } else {
          ambiguousOrNonDiagnosticCount += 1;
        }

        provenance.push({
          responseId: resp.id,
          questionId: q.id,
          questionText: q.text,
          selectedOptionText: selectedOpt?.text ?? resp.selectedOptionId,
          correctOptionText: correctOpt?.text ?? q.correctOptionId,
          isCorrect: resp.isCorrect,
          matchedMisconception,
          confidence: resp.confidence,
          isVerification,
          submittedAt: resp.submittedAt,
        });
      }

      const meta = getMisconceptionMetadata(mid, questions, customMisconceptions);
      const evidenceState = classifyEvidenceState({
        supportingDistinctQuestions,
        correctRelevantQuestions,
        verificationCorrectCount,
        verificationSupportingCount,
        ambiguousOrNonDiagnosticCount,
        hadPreInterventionSupport,
      });

      misconceptions.push({
        misconceptionId: mid,
        misconceptionTitle: meta.title,
        description: meta.description,
        learningObjective: meta.learningObjective,
        evidenceState,
        supportingDistinctQuestions,
        correctRelevantQuestions,
        verificationCorrectCount,
        verificationSupportingCount,
        ambiguousOrNonDiagnosticCount,
        unansweredRelevantCount,
        highConfidenceSupportingCount,
        recommendedIntervention: meta.possibleIntervention,
        provenance,
      });
    }

    return {
      participantId: p.id,
      displayName: p.displayName,
      isSynthetic: p.isSynthetic,
      answeredCount,
      correctCount,
      incorrectCount,
      unansweredCount,
      accuracyPercent: answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : null,
      confidenceBreakdown,
      accuracyByObjective: Array.from(objMap.entries()).map(([learningObjective, stats]) => ({
        learningObjective,
        answered: stats.answered,
        correct: stats.correct,
        accuracyPercent: stats.answered > 0 ? Math.round((stats.correct / stats.answered) * 100) : 0,
      })),
      misconceptions,
    };
  });

  // Class-level misconception summaries (with explicit denominators!)
  const misconceptionSummaries: ClassMisconceptionSummary[] = Array.from(allMisconceptionIds)
    .map((mid) => {
      const meta = getMisconceptionMetadata(mid, questions, customMisconceptions);
      let studentsAssessed = 0;
      let studentsWithSupportingEvidence = 0;
      let studentsWithPreliminaryIndication = 0;
      let studentsWithRepeatedIndication = 0;
      let studentsWithMixedEvidence = 0;
      let studentsWithImprovementObserved = 0;
      let highConfidenceErrorCount = 0;

      for (const stu of studentAnalytics) {
        const m = stu.misconceptions.find((item) => item.misconceptionId === mid);
        if (!m) continue;
        if (m.provenance.length > 0) {
          studentsAssessed += 1;
        }
        if (m.supportingDistinctQuestions > 0) {
          studentsWithSupportingEvidence += 1;
        }
        if (m.evidenceState === 'preliminary_indication') studentsWithPreliminaryIndication += 1;
        if (m.evidenceState === 'repeated_indication') studentsWithRepeatedIndication += 1;
        if (m.evidenceState === 'mixed_evidence') studentsWithMixedEvidence += 1;
        if (m.evidenceState === 'improvement_observed') studentsWithImprovementObserved += 1;
        highConfidenceErrorCount += m.highConfidenceSupportingCount;
      }

      return {
        misconceptionId: mid,
        title: meta.title,
        description: meta.description,
        learningObjective: meta.learningObjective,
        recommendedIntervention: meta.possibleIntervention,
        studentsAssessed,
        studentsWithSupportingEvidence,
        studentsWithPreliminaryIndication,
        studentsWithRepeatedIndication,
        studentsWithMixedEvidence,
        studentsWithImprovementObserved,
        highConfidenceErrorCount,
      };
    })
    .sort(
      (a, b) =>
        b.studentsWithRepeatedIndication * 3 +
        b.studentsWithSupportingEvidence -
        (a.studentsWithRepeatedIndication * 3 + a.studentsWithSupportingEvidence)
    );

  // Before-and-after intervention comparisons using matched cohort + explicit participation delta
  const interventionComparisons: InterventionComparison[] = interventions
    .filter((iv) => Boolean(iv.verificationQuestionId))
    .map((iv) => {
      const baselineIds = new Set(iv.baselineQuestionIds);
      const verifyQId = iv.verificationQuestionId!;

      // Determine each student's baseline performance (latest baseline question answered before intervention)
      const beforeByStudent = new Map<string, boolean>();
      for (const r of dedupedResponses) {
        if (baselineIds.has(r.questionId)) {
          // If student answered multiple baseline questions for this concept, require all baseline answers correct to count as baseline-correct
          const prev = beforeByStudent.get(r.participantId);
          beforeByStudent.set(r.participantId, prev === undefined ? r.isCorrect : prev && r.isCorrect);
        }
      }

      const afterByStudent = new Map<string, boolean>();
      for (const r of dedupedResponses) {
        if (r.questionId === verifyQId) {
          afterByStudent.set(r.participantId, r.isCorrect);
        }
      }

      const beforeTotalAnswered = beforeByStudent.size;
      const beforeTotalCorrect = Array.from(beforeByStudent.values()).filter(Boolean).length;
      const afterTotalAnswered = afterByStudent.size;
      const afterTotalCorrect = Array.from(afterByStudent.values()).filter(Boolean).length;

      const studentDeltas: InterventionComparison['studentDeltas'] = [];
      let matchedBeforeCorrect = 0;
      let matchedAfterCorrect = 0;

      for (const [participantId, beforeCorrect] of beforeByStudent.entries()) {
        if (!afterByStudent.has(participantId)) continue;
        const afterCorrect = afterByStudent.get(participantId)!;
        if (beforeCorrect) matchedBeforeCorrect += 1;
        if (afterCorrect) matchedAfterCorrect += 1;
        studentDeltas.push({
          participantId,
          displayName: participantMap.get(participantId)?.displayName ?? participantId,
          beforeCorrect,
          afterCorrect,
          improved: !beforeCorrect && afterCorrect,
        });
      }

      const matchedStudentCount = studentDeltas.length;
      const matchedBeforePercent =
        matchedStudentCount > 0 ? Math.round((matchedBeforeCorrect / matchedStudentCount) * 100) : null;
      const matchedAfterPercent =
        matchedStudentCount > 0 ? Math.round((matchedAfterCorrect / matchedStudentCount) * 100) : null;
      const percentagePointChange =
        matchedBeforePercent !== null && matchedAfterPercent !== null
          ? matchedAfterPercent - matchedBeforePercent
          : null;

      return {
        interventionId: iv.id,
        misconceptionId: iv.misconceptionId,
        misconceptionTitle: iv.misconceptionTitle,
        teachingNote: iv.teachingNote,
        beforeTotalAnswered,
        beforeTotalCorrect,
        afterTotalAnswered,
        afterTotalCorrect,
        matchedStudentCount,
        matchedBeforeCorrect,
        matchedAfterCorrect,
        matchedBeforePercent,
        matchedAfterPercent,
        percentagePointChange,
        participationDelta: afterTotalAnswered - beforeTotalAnswered,
        studentDeltas,
      };
    });

  const totalPossibleResponses = participants.length * questions.length;
  const totalResponses = dedupedResponses.length;
  const totalCorrect = dedupedResponses.filter((r) => r.isCorrect).length;
  const learningObjectivesAssessed = Array.from(new Set(questions.map((q) => q.learningObjective)));

  return {
    sessionId,
    datasetSource,
    totalParticipants: participants.length,
    totalQuestions: questions.length,
    totalResponses,
    participationRatePercent:
      totalPossibleResponses > 0 ? Math.round((totalResponses / totalPossibleResponses) * 100) : 0,
    overallAccuracyPercent: totalResponses > 0 ? Math.round((totalCorrect / totalResponses) * 100) : null,
    learningObjectivesAssessed,
    questionAnalytics,
    topicAccuracy,
    misconceptionSummaries,
    studentAnalytics,
    interventionComparisons,
  };
}
