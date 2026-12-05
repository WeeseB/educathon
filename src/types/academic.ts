export type UserRole =
  | 'platform_admin'
  | 'institution_admin'
  | 'academic_dean'
  | 'professor'
  | 'student'
  | 'parent';

export type AcademicLevel =
  | 'Primary school'
  | 'Middle school'
  | 'Secondary school'
  | 'Undergraduate'
  | 'Graduate'
  | 'Vocational training'
  | 'Other';

export type ChapterStatus = 'not_started' | 'in_progress' | 'completed';

export type EnrolmentStatus = 'active' | 'withdrawn' | 'inactive';

export type AssessmentType =
  | 'test'
  | 'quiz'
  | 'midterm'
  | 'final_exam'
  | 'assignment'
  | 'homework'
  | 'classwork'
  | 'case_study'
  | 'lab'
  | 'practical'
  | 'project'
  | 'presentation'
  | 'oral'
  | 'other';

export type AssessmentStatus = 'draft' | 'scheduled' | 'completed' | 'graded';

export type GradeReleaseStatus = 'draft' | 'published';

export type GradeValueStatus =
  | 'valid'
  | 'zero'
  | 'absent'
  | 'exempt'
  | 'not_graded'
  | 'withdrawn';

export type MappingApprovalStatus = 'ai_suggested' | 'professor_approved' | 'rejected';

export type MappingMeasurementType = 'direct' | 'allocated_estimate';

export type AggregationMethod = 'points_weighted' | 'assessment_weighted';

export type AbsentHandlingPolicy = 'exclude_from_attainment_report_participation' | 'count_as_zero';

export type ReassessmentPolicy = 'track_both_latest_and_cumulative' | 'latest_supersedes_concern';

export type CloStatusCode =
  | 'upcoming'
  | 'teaching_not_recorded'
  | 'taught_not_assessed'
  | 'evidence_incomplete'
  | 'below_target'
  | 'target_met_latest'
  | 'cumulative_target_met'
  | 'improvement_observed';

export interface SourceProvenance {
  sourceType: 'syllabus_document' | 'professor_manual' | 'ai_suggested' | 'exam_document' | 'rubric_document';
  pageNumber?: number | null;
  sectionRef?: string;
  excerpt?: string;
}

export interface SyllabusInconsistency {
  id: string;
  severity: 'conflict' | 'missing' | 'ambiguous';
  category: 'schedule' | 'assessment' | 'grading_weights' | 'outcomes' | 'metadata';
  summary: string;
  details: string;
  sourceRef?: string;
  resolved: boolean;
  professorResolutionNote?: string;
}

export interface CourseLearningOutcome {
  id: string; // Stable internal ID e.g., "CLO1"
  code: string; // Displayed identifier e.g., "CLO1"
  officialWording: string; // Exact verbatim syllabus wording — never overwritten by AI paraphrases
  shortDescription: string; // Concise dashboard display label
  provenance: SourceProvenance;
}

export interface OutcomeGroup {
  id: string; // e.g., "COMMON_BACHELOR_PLO", "MANAGEMENT_CONCENTRATION_PLO"
  name: string;
  categoryLabel: 'PLO' | 'SO' | 'Custom';
  description?: string;
}

export interface ProgrammeOutcome {
  id: string; // Globally distinct internal ID e.g., "COMMON_PLO1", "MANAGEMENT_PLO1"
  groupId: string;
  displayCode: string; // e.g., "PLO1" (can repeat across distinct groups)
  officialWording: string; // Verbatim syllabus text
  shortDescription: string;
  provenance: SourceProvenance;
}

export interface CloPloAlignment {
  cloId: string;
  programmeOutcomeId: string;
  approved: boolean;
  source: 'syllabus_matrix' | 'professor_manual' | 'ai_suggested';
  notes?: string;
  /** CL-22: whether the mapping is printed in the source document or inferred by AI. */
  evidence?: MappingEvidence;
  /** CL-22: where in the source the mapping appears, e.g. "p.4 alignment matrix". */
  sourceRef?: string;
}

export interface ChapterItem {
  id: string;
  chapterNumber: string; // e.g., "Chapter 1", "Chapters 4 & 5"
  title: string;
  topics: string[];
  startWeek: number;
  endWeek: number;
  teachingMethods: string[];
  cloIds: string[];
  status: ChapterStatus;
  completedAt?: string | null;
  notes?: string;
  /** CL-22: provenance per linked CLO id (key = cloId). */
  cloLinkEvidence?: Record<string, MappingEvidence>;
}

export interface GradingWeightItem {
  id: string;
  label: string;
  weightPercent: number | null; // null if syllabus did not state weight
  linkedAssessmentIds: string[];
  notes?: string;
  isAmbiguous?: boolean;
}

export interface GradingScaleBand {
  letter: string;
  minPercent: number;
  maxPercent: number;
  gpaPoints?: number;
}

export interface SyllabusDocumentRef {
  id: string;
  fileName: string;
  mimeType: string;
  uploadedAt: string;
  uploadedBy: string;
  publicDemoAssetUrl?: string; // Only for explicitly authorized public reference syllabus (e.g., MGT 440 demo PDF)
  isPrivate: boolean;
  extractedTextPreview?: string;
}

export interface SyllabusVersion {
  version: number;
  status: 'draft_review' | 'approved';
  createdAt: string;
  approvedAt?: string | null;
  approvedBy?: string | null;
  sourceMethod: 'ai_syllabus_import' | 'manual';
  documentRef?: SyllabusDocumentRef | null;
  inconsistencies: SyllabusInconsistency[];
  changeSummary: string;
}

export interface AttainmentPolicy {
  version: number;
  individualThresholdPercent: number | null; // null => descriptive only, no official attainment claim
  individualThresholdSource: string;
  cohortTargetPercent: number | null; // e.g. 75% of assessed students meet individualThresholdPercent
  aggregationMethod: AggregationMethod;
  assessmentWeightsByAssessmentId: Record<string, number>;
  absentHandling: AbsentHandlingPolicy;
  reassessmentPolicy: ReassessmentPolicy;
  includeFormativeQuizzesInSummative: boolean; // Default false!
  programmeAggregationConfigured: boolean; // Default false — honest non-fabrication
  programmeAggregationFormulaNote?: string;
  updatedAt: string;
}

export interface StudentProfile {
  userId: string; // Stable internal unique user ID
  institutionId: string;
  studentId: string; // String preserving leading zeros e.g. "002026001"
  firstName: string;
  lastName: string;
  email?: string;
  gradeLevel?: string;
  homeroom?: string;
  guardianName?: string;
  guardianEmail?: string;
  hasParentPortalAccess?: boolean;
  accountStatus?: 'active' | 'suspended' | 'graduated' | 'archived';
  mustChangePassword?: boolean;
  tokenVersion?: number;
  hasConfiguredPassword?: boolean;
  anonymizedAt?: string | null;
  isSyntheticDemo: boolean;
  demoArchetype?: 'improving' | 'persistent_gap' | 'insufficient_evidence' | 'consistently_strong' | 'standard' | 'withdrawn';
}

export interface CourseEnrolment {
  id: string;
  courseId: string;
  studentUserId: string;
  studentId: string; // String university/school ID
  status: EnrolmentStatus;
  enrolledAt: string;
  withdrawnAt?: string | null;
  groupName?: string; // For group projects
}

export interface AssessmentItemOutcomeMapping {
  id: string;
  cloId: string;
  directProgrammeOutcomeIds?: string[];
  allocatedMaxMarks: number; // Must sum <= item.maxMarks to prevent double counting
  measurementType: MappingMeasurementType;
  approvalStatus: MappingApprovalStatus;
  rationale: string;
  approvedAt?: string | null;
}

export interface AssessmentItem {
  id: string; // Stable internal ID (never relies solely on spreadsheet header string)
  numberLabel: string; // Preserves original numbering: "Exercise 1", "Question 1a", etc.
  parentNumberLabel?: string | null;
  title: string;
  description: string;
  maxMarks: number | null; // null if missing in uploaded exam document — professor must confirm
  chapterIds: string[];
  cognitiveDemand?: 'Recall' | 'Comprehension' | 'Application' | 'Analysis' | 'Evaluation' | 'Synthesis' | string;
  outcomeMappings: AssessmentItemOutcomeMapping[];
}

export interface AlignmentAlert {
  id: string;
  severity: 'info' | 'attention' | 'gap';
  cloId?: string;
  title: string;
  reasoning: string;
  recommendation: string;
  status: 'open' | 'accepted' | 'dismissed' | 'deferred_later';
  /** CL-23: true when the alert text was produced by AI (not by a deterministic engine). */
  aiGenerated?: boolean;
}

export interface AssessmentDocumentRef {
  id: string;
  fileName: string;
  mimeType: string;
  uploadedAt: string;
  isPrivate: boolean; // Always true for formal exams
  isDemonstrationSample: boolean;
}

export interface AssessmentVersionSnapshot {
  version: number;
  items: AssessmentItem[];
  maxMarks: number | null;
  savedAt: string;
}

export interface CourseAssessment {
  id: string;
  courseId: string;
  version: number;
  versionSnapshots?: Record<number, AssessmentVersionSnapshot>;
  name: string;
  type: AssessmentType;
  academicWeek: number;
  plannedDate?: string | null;
  actualDate?: string | null;
  isScheduledVisibleToStudents?: boolean;
  chapterIds: string[];
  intendedCloIds: string[];
  maxMarks: number | null; // Sum of items or configured max
  courseWeightPercent: number | null; // null if not explicitly defined by syllabus
  status: AssessmentStatus;
  releaseStatus: GradeReleaseStatus;
  publishedAt?: string | null;
  isDemonstrationData: boolean;
  demoLabel?: string;
  sourceDocument?: AssessmentDocumentRef | null;
  items: AssessmentItem[];
  alignmentAlerts: AlignmentAlert[];
  rubricId?: string | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentItemMark {
  itemId: string;
  status: GradeValueStatus;
  earnedMarks: number | null; // null when absent/exempt/not_graded/withdrawn; 0 when status === 'zero'
  comment?: string;
}

export interface StudentAssessmentGrade {
  id: string;
  courseId: string;
  assessmentId: string;
  assessmentVersion: number;
  studentUserId: string;
  studentId: string;
  itemMarks: Record<string, StudentItemMark>;
  overallComment?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface GradeRevisionRecord {
  id: string;
  courseId: string;
  assessmentId: string;
  studentUserId: string;
  itemId: string;
  previousStatus: GradeValueStatus | null;
  previousMarks: number | null;
  newStatus: GradeValueStatus;
  newMarks: number | null;
  reason?: string;
  changedBy: string;
  changedAt: string;
}

export interface GradeImportAudit {
  id: string;
  courseId: string;
  assessmentId: string;
  assessmentVersion: number;
  fileName: string;
  importedBy: string;
  importedAt: string;
  recordsImported: number;
  overwrittenCells: number;
  summary: string;
}

export interface RubricPerformanceLevel {
  id: string;
  label: string; // Institution-specific e.g. Unsatisfactory / Developing / Satisfactory / Excellent
  minMarks: number;
  maxMarks: number;
  descriptor: string;
}

export interface RubricCriterion {
  id: string;
  name: string;
  description: string;
  maxMarks: number;
  weightPercent?: number | null;
  cloIds: string[];
  programmeOutcomeIds: string[];
  levels: RubricPerformanceLevel[];
}

export interface AssessmentRubric {
  id: string;
  courseId: string;
  assessmentId: string;
  name: string;
  version: number;
  scoringMode: 'numeric' | 'performance_level';
  isGroupProject: boolean;
  supportsIndividualContribution: boolean;
  frameworkLabel?: string; // e.g., "Illustrative Business Plan Rubric" or institution-provided label
  isIllustrativeDemo: boolean;
  approvalStatus: 'draft' | 'approved';
  calculationMethodology: string;
  sourceFileName?: string | null;
  criteria: RubricCriterion[];
  createdAt: string;
  updatedAt: string;
  /** CL-21: warnings raised during AI extraction (e.g. missing maximum marks). */
  extractionWarnings?: string[];
}

export interface RubricCriterionScore {
  criterionId: string;
  selectedLevelId?: string | null;
  awardedMarks: number | null;
  comment?: string;
}

export interface RubricEvaluationRecord {
  id: string;
  rubricId: string;
  assessmentId: string;
  courseId: string;
  targetType: 'individual' | 'group';
  studentUserId?: string | null;
  groupName?: string | null;
  groupMemberUserIds?: string[];
  groupScoreSeparateNote?: string;
  individualContributionMarks?: Record<string, number | null>; // Distinct individual adjustment/contribution per member
  criterionScores: Record<string, RubricCriterionScore>;
  overallComment?: string;
  evaluatedBy: string;
  updatedAt: string;
}

export interface ProfessorInterventionLog {
  id: string;
  courseId: string;
  cloIds: string[];
  academicWeek: number;
  date: string;
  description: string;
  followUpAssessmentId?: string | null;
  recordedBy: string;
}

export interface AuditLogEntry {
  id: string;
  courseId: string;
  category: 'syllabus' | 'assessment_mapping' | 'grade_change' | 'grade_publish' | 'policy' | 'report' | 'rubric';
  actorUid: string;
  actorName: string;
  summary: string;
  timestamp: string;
}

export interface CourseRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  collaborators?: Array<{
    staffId: string;
    fullName: string;
    email: string;
    role: 'co_teacher' | 'ta_grader';
    addedAt: string;
  }>;
  institutionId: string;
  institutionName: string;
  institutionType?: 'university' | 'school';
  gradeLevel?: string;
  archived?: boolean;
  faculty: string;
  department: string;
  programme: string;
  academicTerm: string; // e.g., "Fall 2026" or "Trimester 1"
  academicYear: string; // e.g., "2026–2027"
  courseCode: string; // e.g., "MGT 440" or "MATH-8B"
  courseTitle: string; // e.g., "Entrepreneurship" or "Grade 8 Mathematics"
  section: string;
  academicLevel: AcademicLevel;
  courseType: string; // e.g., "Lecture" or "Homeroom Class"
  credits: number | null;
  teachingLanguage: string;
  prerequisites: string;
  passingGrade: string; // e.g., "D (60–63)" or "60%"
  textbook?: string;
  description: string;
  objectives: string[];
  totalWeeks: number;
  currentWeek: number;
  semesterStartDate?: string | null;
  isDemonstrationCourse: boolean;
  demoDisclaimer?: string;
  syllabusVersions: SyllabusVersion[];
  activeSyllabusVersion: number;
  clos: CourseLearningOutcome[];
  outcomeGroups: OutcomeGroup[];
  programmeOutcomes: ProgrammeOutcome[];
  cloPloAlignments: CloPloAlignment[];
  chapters: ChapterItem[];
  gradingWeights: GradingWeightItem[];
  gradingScale: GradingScaleBand[];
  attainmentPolicy: AttainmentPolicy;
  linkedLiveSessionIds: string[];
  interventions: ProfessorInterventionLog[];
  createdAt: string;
  updatedAt: string;
}

// --- Deterministic Calculation Output Types ---

export interface EvidenceContribution {
  assessmentId: string;
  assessmentName: string;
  assessmentDate: string | null;
  academicWeek: number;
  assessmentVersion: number;
  itemId: string;
  itemLabel: string;
  earnedMarks: number;
  maxMarks: number;
  measurementType: MappingMeasurementType;
  isGroupEvidence: boolean;
  groupNote?: string;
}

export interface AssessmentCloScore {
  assessmentId: string;
  assessmentName: string;
  academicWeek: number;
  assessmentDate: string | null;
  earnedMarks: number;
  maxMarks: number;
  percent: number;
  hasAllocatedEstimate: boolean;
  hasGroupEvidence: boolean;
  contributions: EvidenceContribution[];
}

export interface StudentCloSummary {
  cloId: string;
  cloCode: string;
  shortDescription: string;
  officialWording: string;
  assessmentHistory: AssessmentCloScore[];
  totalEarnedMarks: number;
  totalMaxMarks: number;
  cumulativePercent: number | null;
  latestPercent: number | null;
  latestAssessmentName: string | null;
  improvementDeltaPoints: number | null; // latest - earliest or latest - previous
  previousPercent: number | null;
  meetsThresholdOnLatest: boolean | null;
  meetsThresholdOnCumulative: boolean | null;
  hasInsufficientEvidence: boolean;
  hasAllocatedEstimate: boolean;
  hasGroupEvidence: boolean;
  statusLabel: string;
  interpretationNote: string;
}

export interface CohortCloSummary {
  cloId: string;
  cloCode: string;
  shortDescription: string;
  officialWording: string;
  relevantChapterIds: string[];
  linkedProgrammeOutcomeIds: string[];
  plannedInSyllabus: boolean;
  teachingCoverageStatus: 'completed' | 'in_progress' | 'not_recorded' | 'upcoming';
  teachingCompletedChaptersCount: number;
  teachingTotalChaptersCount: number;
  assessmentCoverageCount: number; // Number of approved assessment items mapped
  reassessed: boolean;
  totalEnrolledActive: number;
  withdrawnCount: number;
  eligibleAssessedCount: number;
  studentsWithValidEvidence: number;
  studentsWithoutEvidence: number;
  studentsAbsentCount: number;
  studentsMeetingLatestThreshold: number;
  studentsBelowLatestThreshold: number;
  studentsMeetingCumulativeThreshold: number;
  latestCohortAttainmentPercent: number | null;
  cumulativeCohortAttainmentPercent: number | null;
  averageLatestScorePercent: number | null;
  averageCumulativeScorePercent: number | null;
  cohortTargetPercent: number | null;
  individualThresholdPercent: number | null;
  statusCode: CloStatusCode;
  statusLabel: string;
  assessmentTrend: Array<{
    assessmentId: string;
    assessmentName: string;
    academicWeek: number;
    assessedStudents: number;
    averagePercent: number;
    attainmentPercent: number | null;
  }>;
  evidenceItems: Array<{
    assessmentId: string;
    assessmentName: string;
    itemId: string;
    itemLabel: string;
    allocatedMaxMarks: number;
    measurementType: MappingMeasurementType;
  }>;
}

export interface ProgrammeOutcomeContribution {
  programmeOutcomeId: string;
  groupId: string;
  groupName: string;
  displayCode: string;
  officialWording: string;
  shortDescription: string;
  linkedCloIds: string[];
  assessedLinkedCloCount: number;
  directEvidenceItemCount: number;
  aggregationConfigured: boolean;
  statusBanner: string;
  linkedCloSummaries: Array<{
    cloId: string;
    cloCode: string;
    shortDescription: string;
    latestCohortAttainmentPercent: number | null;
    cumulativeCohortAttainmentPercent: number | null;
    statusLabel: string;
  }>;
}

export interface CourseAnalyticsSnapshot {
  courseId: string;
  computedAt: string;
  policyVersion: number;
  totalEnrolledAll: number;
  activeEnrolledCount: number;
  withdrawnCount: number;
  inactiveCount: number;
  scheduledChaptersByCurrentWeek: number;
  completedChaptersByCurrentWeek: number;
  totalChapters: number;
  completedChaptersTotal: number;
  cloSummaries: CohortCloSummary[];
  programmeOutcomeContributions: ProgrammeOutcomeContribution[];
  studentSummaries: Record<
    string,
    {
      studentUserId: string;
      studentId: string;
      fullName: string;
      enrolmentStatus: EnrolmentStatus;
      cloMap: Record<string, StudentCloSummary>;
      assessmentScores: Array<{
        assessmentId: string;
        assessmentName: string;
        academicWeek: number;
        releaseStatus: GradeReleaseStatus;
        earnedMarks: number | null;
        maxMarks: number;
        percent: number | null;
        status: 'graded' | 'partial' | 'absent' | 'exempt' | 'not_graded' | 'withdrawn';
      }>;
    }
  >;
  assessmentSummaries: Array<{
    assessmentId: string;
    name: string;
    type: AssessmentType;
    academicWeek: number;
    releaseStatus: GradeReleaseStatus;
    maxMarks: number;
    assessedStudents: number;
    absentStudents: number;
    averagePercent: number | null;
    medianPercent: number | null;
    distributionBuckets: Array<{ label: string; count: number }>;
  }>;
}

/** CL-22: provenance of an outcome mapping. */
export type MappingEvidence = 'source_explicit' | 'ai_inferred';
