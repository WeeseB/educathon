export type EducationalLevel =
  | 'Primary school'
  | 'Middle school'
  | 'Secondary school'
  | 'University'
  | 'Vocational training'
  | 'Other';

export type QuestionType =
  | 'conceptual'
  | 'computational'
  | 'application'
  | 'mixed'
  | 'misconception_focused';

export type DifficultyLevel = 'introductory' | 'intermediate' | 'challenging';

export type QuestionSourceType = 'builtin' | 'teacher' | 'ai_generated';

export type DiagnosticStatus = 'correct' | 'diagnostic' | 'non_diagnostic';

export type SessionState =
  | 'CREATED'
  | 'LOBBY'
  | 'QUESTION_ACTIVE'
  | 'QUESTION_CLOSED'
  | 'RESULTS'
  | 'COMPLETED';

export type ConfidenceLevel = 'not_sure' | 'somewhat_sure' | 'very_sure';

export type EvidenceState =
  | 'insufficient_evidence'
  | 'preliminary_indication'
  | 'repeated_indication'
  | 'mixed_evidence'
  | 'improvement_observed'
  | 'further_assessment_recommended';

export interface AnswerOption {
  id: string;
  text: string;
  isCorrect: boolean;
  diagnosticStatus: DiagnosticStatus;
  misconceptionId: string | null;
  reasoningPathway: string;
  diagnosticRelevance: 'high' | 'moderate' | 'low' | 'none';
  suggestedIntervention: string;
}

export interface PublicAnswerOption {
  id: string;
  text: string;
}

export interface MisconceptionDefinition {
  id: string;
  subject: string;
  topic: string;
  learningObjective: string;
  title: string;
  description: string;
  exampleReasoningError: string;
  possibleIntervention: string;
  verificationStrategy: string;
}

export interface DiagnosticQuestion {
  id: string;
  version: number;
  sessionId?: string | null;
  ownerId: string;
  institutionId?: string;
  courseId?: string | null;
  subject: string;
  topic: string;
  educationalLevel: EducationalLevel;
  learningObjective: string;
  text: string;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
  options: AnswerOption[];
  correctOptionId: string;
  explanation: string;
  targetedMisconceptionIds: string[];
  approved: boolean;
  sourceType: QuestionSourceType;
  isVerification?: boolean;
  interventionId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicQuestion {
  id: string;
  version: number;
  subject: string;
  topic: string;
  learningObjective: string;
  text: string;
  options: PublicAnswerOption[];
  questionIndex: number;
  totalQuestions: number;
  isVerification?: boolean;
}

export interface ReleasedQuestionSummary {
  questionId: string;
  questionVersion: number;
  correctOptionId: string;
  explanation: string;
  totalResponses: number;
  optionCounts: Record<string, number>;
  diagnosticInsights: Array<{
    optionId: string;
    optionText: string;
    count: number;
    percentage: number;
    isCorrect: boolean;
    diagnosticStatus: DiagnosticStatus;
    misconceptionId: string | null;
    misconceptionTitle: string | null;
    reasoningPathway: string;
  }>;
}

export interface ClassroomParticipant {
  id: string;
  sessionId: string;
  displayName: string;
  studentUserId?: string | null;
  rejoinSecretHash?: string;
  joinedAt: string;
  lastSeenAt: string;
  isSynthetic?: boolean;
}

export interface StudentResponse {
  id: string;
  sessionId: string;
  participantId: string;
  questionId: string;
  questionVersion: number;
  attemptId: string;
  selectedOptionId: string;
  isCorrect: boolean;
  confidence: ConfidenceLevel | null;
  submittedAt: string;
  durationMs: number | null;
  misconceptionId: string | null;
  diagnosticStatus: DiagnosticStatus;
  isVerification?: boolean;
  interventionId?: string | null;
}

export interface InterventionRecord {
  id: string;
  sessionId: string;
  misconceptionId: string;
  misconceptionTitle: string;
  learningObjective: string;
  teachingNote: string;
  baselineQuestionIds: string[];
  verificationQuestionId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface ClassroomSession {
  id: string;
  code: string;
  ownerId: string;
  ownerName?: string;
  institutionId?: string;
  courseId?: string | null;
  requireAuthenticatedJoin?: boolean;
  title: string;
  subject: string;
  topic: string;
  educationalLevel: EducationalLevel;
  className: string;
  learningObjectives: string[];
  confidenceEnabled: boolean;
  state: SessionState;
  activeQuestionId: string | null;
  activeQuestionVersion: number | null;
  activeAttemptId: string;
  stateRevision: number;
  publishedAt: string | null;
  closedAt: string | null;
  resultsReleased: boolean;
  questionIds: string[];
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicSessionState {
  sessionId: string;
  code: string;
  title: string;
  subject: string;
  topic: string;
  educationalLevel: EducationalLevel;
  courseId?: string | null;
  requireAuthenticatedJoin?: boolean;
  state: SessionState;
  stateRevision: number;
  confidenceEnabled: boolean;
  resultsReleased: boolean;
  participantCount: number;
  activeResponseCount: number;
  activeQuestion: PublicQuestion | null;
  releasedSummary: ReleasedQuestionSummary | null;
  questionCount: number;
  isDemo: boolean;
  updatedAt: string;
}

export interface EvidenceProvenanceItem {
  responseId: string;
  questionId: string;
  questionText: string;
  selectedOptionText: string;
  correctOptionText: string;
  isCorrect: boolean;
  matchedMisconception: boolean;
  confidence: ConfidenceLevel | null;
  isVerification: boolean;
  submittedAt: string;
}

export interface StudentMisconceptionEvidence {
  misconceptionId: string;
  misconceptionTitle: string;
  description: string;
  learningObjective: string;
  evidenceState: EvidenceState;
  supportingDistinctQuestions: number;
  correctRelevantQuestions: number;
  verificationCorrectCount: number;
  verificationSupportingCount: number;
  ambiguousOrNonDiagnosticCount: number;
  unansweredRelevantCount: number;
  highConfidenceSupportingCount: number;
  recommendedIntervention: string;
  provenance: EvidenceProvenanceItem[];
}

export interface StudentAnalyticsRecord {
  participantId: string;
  displayName: string;
  isSynthetic?: boolean;
  answeredCount: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  accuracyPercent: number | null;
  confidenceBreakdown: {
    correctHigh: number;
    correctLow: number;
    incorrectHigh: number;
    incorrectLow: number;
    unspecified: number;
  };
  accuracyByObjective: Array<{
    learningObjective: string;
    answered: number;
    correct: number;
    accuracyPercent: number;
  }>;
  misconceptions: StudentMisconceptionEvidence[];
}

export interface ClassMisconceptionSummary {
  misconceptionId: string;
  title: string;
  description: string;
  learningObjective: string;
  recommendedIntervention: string;
  studentsAssessed: number;
  studentsWithSupportingEvidence: number;
  studentsWithPreliminaryIndication: number;
  studentsWithRepeatedIndication: number;
  studentsWithMixedEvidence: number;
  studentsWithImprovementObserved: number;
  highConfidenceErrorCount: number;
}

export interface InterventionComparison {
  interventionId: string;
  misconceptionId: string;
  misconceptionTitle: string;
  teachingNote: string;
  beforeTotalAnswered: number;
  beforeTotalCorrect: number;
  afterTotalAnswered: number;
  afterTotalCorrect: number;
  matchedStudentCount: number;
  matchedBeforeCorrect: number;
  matchedAfterCorrect: number;
  matchedBeforePercent: number | null;
  matchedAfterPercent: number | null;
  percentagePointChange: number | null;
  participationDelta: number;
  studentDeltas: Array<{
    participantId: string;
    displayName: string;
    beforeCorrect: boolean;
    afterCorrect: boolean;
    improved: boolean;
  }>;
}

export interface ClassroomAnalyticsReport {
  sessionId: string;
  datasetSource: 'live' | 'synthetic_demo';
  totalParticipants: number;
  totalQuestions: number;
  totalResponses: number;
  participationRatePercent: number;
  overallAccuracyPercent: number | null;
  learningObjectivesAssessed: string[];
  questionAnalytics: Array<{
    question: DiagnosticQuestion;
    totalResponses: number;
    unansweredCount: number;
    correctCount: number;
    accuracyPercent: number | null;
    optionBreakdown: Array<{
      option: AnswerOption;
      count: number;
      percentage: number;
    }>;
  }>;
  topicAccuracy: Array<{
    topic: string;
    learningObjective: string;
    answered: number;
    correct: number;
    accuracyPercent: number;
  }>;
  misconceptionSummaries: ClassMisconceptionSummary[];
  studentAnalytics: StudentAnalyticsRecord[];
  interventionComparisons: InterventionComparison[];
}

export interface AiLearningInsight {
  observation: string;
  supportingEvidence: string[];
  possibleInterpretation: string;
  recommendedIntervention: string;
  verificationStrategy: string;
  priorityObjectives: string[];
  suggestedExercises: string[];
  evidenceSufficient: boolean;
}

// --- Career Orientation (O*NET Mini-IP & RIASEC) ---

export type RiasecDimension = 'R' | 'I' | 'A' | 'S' | 'E' | 'C';

export interface MiniIpItem {
  index: number; // 1 to 30
  dimension: RiasecDimension;
  text: string;
}

export interface RiasecScores {
  R: number;
  I: number;
  A: number;
  S: number;
  E: number;
  C: number;
}

export interface RiasecProfileResult {
  scores: RiasecScores;
  maxPossiblePerDimension: number;
  rankedGroups: Array<{
    rank: number;
    score: number;
    dimensions: RiasecDimension[];
  }>;
  leadingDimensions: RiasecDimension[];
  hasTopTie: boolean;
  isLowDifferentiation: boolean;
  spread: number;
  instrumentVersion: string;
  scoringConvention: string;
  sourceMode: 'onet_mini_ip_2016' | 'onet_web_services' | 'manual_official_scores';
  completedAt: string;
  isExampleProfile?: boolean;
}

export interface OnetOccupation {
  code: string;
  title: string;
  description: string;
  riasec: RiasecScores;
  jobZone: number;
  tasks: string[];
  skills: string[];
  knowledge: string[];
  relatedCodes: string[];
}

export interface OccupationMatchResult {
  occupation: OnetOccupation;
  similarityScore: number; // transparent cosine similarity for ordering, not displayed as a fabricated percentage
  matchBand: 'Strong interest alignment' | 'Good interest alignment' | 'Exploratory match';
  sharedDimensions: RiasecDimension[];
  matchingMethod: 'onet_web_services' | 'conceptlens_exploratory_matching';
}

export interface AiCareerGuideResult {
  overview: string;
  interestActivityConnections: string[];
  usefulSubjects: string[];
  beginnerProjects: string[];
  explorationActivities: string[];
  counsellorQuestions: string[];
  actionPlanSteps: Array<{
    step: string;
    detail: string;
  }>;
  disclaimer: string;
}
