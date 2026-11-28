import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCourseAnalytics,
  computeStudentAssessmentTotal,
  validateItemMappingAllocation,
} from './outcomeEngine';
import type {
  AssessmentRubric,
  CourseAssessment,
  CourseEnrolment,
  CourseRecord,
  RubricEvaluationRecord,
  StudentAssessmentGrade,
  StudentProfile,
} from '../types/academic';

function makeBaseCourse(): CourseRecord {
  const now = '2026-10-01T10:00:00.000Z';
  return {
    id: 'course-test-1',
    ownerId: 'prof-1',
    ownerName: 'Prof. Test',
    institutionId: 'inst-uls',
    institutionName: 'Université La Sagesse',
    faculty: 'FEBA',
    department: 'Management',
    programme: 'BBA Management',
    academicTerm: 'Fall 2026',
    academicYear: '2026-2027',
    courseCode: 'MGT 440',
    courseTitle: 'Entrepreneurship',
    section: 'A',
    academicLevel: 'Undergraduate',
    courseType: 'Lecture',
    credits: 3,
    teachingLanguage: 'English',
    prerequisites: 'MGT210',
    passingGrade: 'D (60-63)',
    description: 'Test course',
    objectives: [],
    totalWeeks: 15,
    currentWeek: 10,
    isDemonstrationCourse: true,
    syllabusVersions: [],
    activeSyllabusVersion: 1,
    clos: [
      {
        id: 'CLO1',
        code: 'CLO1',
        officialWording: 'Acquire a general knowledge of entrepreneurship',
        shortDescription: 'Entrepreneurship foundations',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3 },
      },
      {
        id: 'CLO2',
        code: 'CLO2',
        officialWording: 'Form a basic understanding of regulations pertaining starting a new business',
        shortDescription: 'Business regulations',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3 },
      },
      {
        id: 'CLO4',
        code: 'CLO4',
        officialWording: 'Develop an awareness of environmental management practices and life cycle analysis',
        shortDescription: 'Environmental practices',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3 },
      },
    ],
    outcomeGroups: [
      { id: 'COMMON_PLO', name: 'Common Bachelor PLOs', categoryLabel: 'PLO' },
      { id: 'MANAGEMENT_PLO', name: 'Management Concentration PLOs', categoryLabel: 'PLO' },
    ],
    programmeOutcomes: [
      {
        id: 'COMMON_PLO1',
        groupId: 'COMMON_PLO',
        displayCode: 'PLO1',
        officialWording: 'Analyze market functions and operations',
        shortDescription: 'Market analysis',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2 },
      },
      {
        id: 'MANAGEMENT_PLO1',
        groupId: 'MANAGEMENT_PLO',
        displayCode: 'PLO1',
        officialWording: 'Manage in different business environments',
        shortDescription: 'Managerial decision-making',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2 },
      },
    ],
    cloPloAlignments: [
      { cloId: 'CLO1', programmeOutcomeId: 'COMMON_PLO1', approved: true, source: 'syllabus_matrix' },
      { cloId: 'CLO2', programmeOutcomeId: 'MANAGEMENT_PLO1', approved: true, source: 'syllabus_matrix' },
    ],
    chapters: [
      {
        id: 'ch-1',
        chapterNumber: 'Chapter 1',
        title: 'Foundations',
        topics: [],
        startWeek: 1,
        endWeek: 2,
        teachingMethods: ['Interactive Lecture'],
        cloIds: ['CLO1'],
        status: 'completed',
      },
      {
        id: 'ch-4',
        chapterNumber: 'Chapter 4',
        title: 'Feasibility & Regulations',
        topics: [],
        startWeek: 5,
        endWeek: 6,
        teachingMethods: ['Case-Based Learning'],
        cloIds: ['CLO2', 'CLO4'],
        status: 'completed',
      },
    ],
    gradingWeights: [],
    gradingScale: [],
    attainmentPolicy: {
      version: 1,
      individualThresholdPercent: 70,
      individualThresholdSource: 'Professor-configured demonstration threshold (70%)',
      cohortTargetPercent: 75,
      aggregationMethod: 'points_weighted',
      assessmentWeightsByAssessmentId: {},
      absentHandling: 'exclude_from_attainment_report_participation',
      reassessmentPolicy: 'track_both_latest_and_cumulative',
      includeFormativeQuizzesInSummative: false,
      programmeAggregationConfigured: false,
      updatedAt: now,
    },
    linkedLiveSessionIds: [],
    interventions: [],
    createdAt: now,
    updatedAt: now,
  };
}

test('Section 74 controlled example: Test 1 CLO2 4/10 (40%), Test 2 CLO2 8/10 (80%), threshold 70%', () => {
  const course = makeBaseCourse();
  const students: Record<string, StudentProfile> = {
    'stu-1': {
      userId: 'stu-1',
      institutionId: 'inst-uls',
      studentId: '002026001',
      firstName: 'Nadia',
      lastName: 'Haddad',
      isSyntheticDemo: true,
    },
  };
  const enrolments: CourseEnrolment[] = [
    {
      id: 'enr-1',
      courseId: course.id,
      studentUserId: 'stu-1',
      studentId: '002026001',
      status: 'active',
      enrolledAt: '2026-09-01T00:00:00Z',
    },
  ];
  const assessments: CourseAssessment[] = [
    {
      id: 'test-1',
      courseId: course.id,
      version: 1,
      name: 'Test 1',
      type: 'test',
      academicWeek: 7,
      chapterIds: ['ch-1', 'ch-4'],
      intendedCloIds: ['CLO2'],
      maxMarks: 10,
      courseWeightPercent: null,
      status: 'graded',
      releaseStatus: 'published',
      isDemonstrationData: true,
      items: [
        {
          id: 't1-ex2',
          numberLabel: 'Exercise 2',
          title: 'Business Registration Regulations',
          description: 'Regulatory requirements',
          maxMarks: 10,
          chapterIds: ['ch-4'],
          outcomeMappings: [
            {
              id: 'm1',
              cloId: 'CLO2',
              allocatedMaxMarks: 10,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Directly assesses CLO2',
            },
          ],
        },
      ],
      alignmentAlerts: [],
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-10-01T00:00:00Z',
    },
    {
      id: 'test-2',
      courseId: course.id,
      version: 1,
      name: 'Test 2',
      type: 'test',
      academicWeek: 10,
      chapterIds: ['ch-4'],
      intendedCloIds: ['CLO2'],
      maxMarks: 10,
      courseWeightPercent: null,
      status: 'graded',
      releaseStatus: 'published',
      isDemonstrationData: true,
      items: [
        {
          id: 't2-ex1',
          numberLabel: 'Exercise 1',
          title: 'Legal Forms & Compliance Reassessment',
          description: 'Reassesses CLO2',
          maxMarks: 10,
          chapterIds: ['ch-4'],
          outcomeMappings: [
            {
              id: 'm2',
              cloId: 'CLO2',
              allocatedMaxMarks: 10,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Directly reassesses CLO2',
            },
          ],
        },
      ],
      alignmentAlerts: [],
      createdAt: '2026-10-20T00:00:00Z',
      updatedAt: '2026-10-20T00:00:00Z',
    },
  ];

  const grades: StudentAssessmentGrade[] = [
    {
      id: 'g1',
      courseId: course.id,
      assessmentId: 'test-1',
      assessmentVersion: 1,
      studentUserId: 'stu-1',
      studentId: '002026001',
      itemMarks: { 't1-ex2': { itemId: 't1-ex2', status: 'valid', earnedMarks: 4 } },
      updatedAt: '2026-10-05T00:00:00Z',
      updatedBy: 'prof-1',
    },
    {
      id: 'g2',
      courseId: course.id,
      assessmentId: 'test-2',
      assessmentVersion: 1,
      studentUserId: 'stu-1',
      studentId: '002026001',
      itemMarks: { 't2-ex1': { itemId: 't2-ex1', status: 'valid', earnedMarks: 8 } },
      updatedAt: '2026-10-25T00:00:00Z',
      updatedBy: 'prof-1',
    },
  ];

  const snap = computeCourseAnalytics({
    course,
    enrolments,
    studentsByUserId: students,
    assessments,
    grades,
  });

  const clo2 = snap.studentSummaries['stu-1'].cloMap['CLO2'];
  assert.equal(clo2.assessmentHistory.length, 2);
  assert.equal(clo2.assessmentHistory[0].percent, 40);
  assert.equal(clo2.assessmentHistory[1].percent, 80);
  assert.equal(clo2.cumulativePercent, 60);
  assert.equal(clo2.latestPercent, 80);
  assert.equal(clo2.improvementDeltaPoints, 40);
  assert.equal(clo2.meetsThresholdOnLatest, true);
  assert.equal(clo2.meetsThresholdOnCumulative, false);

  // CLO4 has no assessment evidence => must NOT report 0%
  const clo4 = snap.studentSummaries['stu-1'].cloMap['CLO4'];
  assert.equal(clo4.hasInsufficientEvidence, true);
  assert.equal(clo4.latestPercent, null);
  assert.equal(clo4.cumulativePercent, null);

  // Duplicate PLO1 identifiers across COMMON_PLO and MANAGEMENT_PLO stay distinct & non-fabricated
  assert.equal(snap.programmeOutcomeContributions.length, 2);
  assert.equal(snap.programmeOutcomeContributions[0].programmeOutcomeId, 'COMMON_PLO1');
  assert.equal(snap.programmeOutcomeContributions[1].programmeOutcomeId, 'MANAGEMENT_PLO1');
  assert.equal(snap.programmeOutcomeContributions[0].aggregationConfigured, false);
  assert.match(
    snap.programmeOutcomeContributions[0].statusBanner,
    /programme attainment methodology not configured/i
  );
});

test('Unequal max marks, double-counting guard, zero vs missing, and withdrawn/absent denominators', () => {
  const course = makeBaseCourse();
  const students: Record<string, StudentProfile> = {
    'stu-a': { userId: 'stu-a', institutionId: 'inst-uls', studentId: '002026010', firstName: 'A', lastName: 'One', isSyntheticDemo: true },
    'stu-b': { userId: 'stu-b', institutionId: 'inst-uls', studentId: '002026011', firstName: 'B', lastName: 'Two', isSyntheticDemo: true },
    'stu-c': { userId: 'stu-c', institutionId: 'inst-uls', studentId: '002026012', firstName: 'C', lastName: 'Three', isSyntheticDemo: true },
    'stu-w': { userId: 'stu-w', institutionId: 'inst-uls', studentId: '002026013', firstName: 'W', lastName: 'Withdrawn', isSyntheticDemo: true },
  };
  const enrolments: CourseEnrolment[] = [
    { id: 'e1', courseId: course.id, studentUserId: 'stu-a', studentId: '002026010', status: 'active', enrolledAt: '2026-09-01Z' },
    { id: 'e2', courseId: course.id, studentUserId: 'stu-b', studentId: '002026011', status: 'active', enrolledAt: '2026-09-01Z' },
    { id: 'e3', courseId: course.id, studentUserId: 'stu-c', studentId: '002026012', status: 'active', enrolledAt: '2026-09-01Z' },
    { id: 'e4', courseId: course.id, studentUserId: 'stu-w', studentId: '002026013', status: 'withdrawn', enrolledAt: '2026-09-01Z' },
  ];

  const badItem = {
    id: 'bad',
    numberLabel: 'Ex Bad',
    title: 'Double counted',
    description: '',
    maxMarks: 10,
    chapterIds: [],
    outcomeMappings: [
      { id: 'x1', cloId: 'CLO1', allocatedMaxMarks: 6, measurementType: 'allocated_estimate' as const, approvalStatus: 'professor_approved' as const, rationale: '' },
      { id: 'x2', cloId: 'CLO2', allocatedMaxMarks: 6, measurementType: 'allocated_estimate' as const, approvalStatus: 'professor_approved' as const, rationale: '' },
    ],
  };
  assert.equal(validateItemMappingAllocation(badItem).valid, false);

  const assessment: CourseAssessment = {
    id: 'ass-1',
    courseId: course.id,
    version: 1,
    name: 'Test 1',
    type: 'test',
    academicWeek: 7,
    chapterIds: ['ch-1'],
    intendedCloIds: ['CLO1', 'CLO2'],
    maxMarks: 30,
    courseWeightPercent: null,
    status: 'graded',
    releaseStatus: 'published',
    isDemonstrationData: true,
    items: [
      {
        id: 'ex-1',
        numberLabel: 'Exercise 1',
        title: 'Foundations',
        description: '',
        maxMarks: 10,
        chapterIds: ['ch-1'],
        outcomeMappings: [
          { id: 'm1', cloId: 'CLO1', allocatedMaxMarks: 10, measurementType: 'direct', approvalStatus: 'professor_approved', rationale: '' },
        ],
      },
      {
        id: 'ex-2',
        numberLabel: 'Exercise 2',
        title: 'Mixed allocation',
        description: '',
        maxMarks: 20,
        chapterIds: ['ch-1', 'ch-4'],
        outcomeMappings: [
          { id: 'm2', cloId: 'CLO1', allocatedMaxMarks: 12, measurementType: 'allocated_estimate', approvalStatus: 'professor_approved', rationale: '' },
          { id: 'm3', cloId: 'CLO2', allocatedMaxMarks: 8, measurementType: 'allocated_estimate', approvalStatus: 'professor_approved', rationale: '' },
        ],
      },
    ],
    alignmentAlerts: [],
    createdAt: '2026-10-01Z',
    updatedAt: '2026-10-01Z',
  };

  const grades: StudentAssessmentGrade[] = [
    // stu-a: Ex1 10/10, Ex2 15/20 => CLO1 earned = 10 + 15*(12/20) = 19 out of 22 = 86.3636%
    {
      id: 'ga', courseId: course.id, assessmentId: 'ass-1', assessmentVersion: 1, studentUserId: 'stu-a', studentId: '002026010',
      itemMarks: {
        'ex-1': { itemId: 'ex-1', status: 'valid', earnedMarks: 10 },
        'ex-2': { itemId: 'ex-2', status: 'valid', earnedMarks: 15 },
      },
      updatedAt: '2026-10-05Z', updatedBy: 'prof-1',
    },
    // stu-b: explicit ZERO on Ex1 & Ex2 => 0%, counts as valid assessed student below threshold
    {
      id: 'gb', courseId: course.id, assessmentId: 'ass-1', assessmentVersion: 1, studentUserId: 'stu-b', studentId: '002026011',
      itemMarks: {
        'ex-1': { itemId: 'ex-1', status: 'zero', earnedMarks: 0 },
        'ex-2': { itemId: 'ex-2', status: 'zero', earnedMarks: 0 },
      },
      updatedAt: '2026-10-05Z', updatedBy: 'prof-1',
    },
    // stu-c: ABSENT => excluded from attainment denominator, counted in studentsAbsentCount
    {
      id: 'gc', courseId: course.id, assessmentId: 'ass-1', assessmentVersion: 1, studentUserId: 'stu-c', studentId: '002026012',
      itemMarks: {
        'ex-1': { itemId: 'ex-1', status: 'absent', earnedMarks: null },
        'ex-2': { itemId: 'ex-2', status: 'absent', earnedMarks: null },
      },
      updatedAt: '2026-10-05Z', updatedBy: 'prof-1',
    },
    // stu-w: WITHDRAWN => never distorts denominator
    {
      id: 'gw', courseId: course.id, assessmentId: 'ass-1', assessmentVersion: 1, studentUserId: 'stu-w', studentId: '002026013',
      itemMarks: {
        'ex-1': { itemId: 'ex-1', status: 'valid', earnedMarks: 10 },
      },
      updatedAt: '2026-10-05Z', updatedBy: 'prof-1',
    },
  ];

  const snap = computeCourseAnalytics({
    course,
    enrolments,
    studentsByUserId: students,
    assessments: [assessment],
    grades,
  });

  // Check student A allocated marks
  const stuAClo1 = snap.studentSummaries['stu-a'].cloMap['CLO1'];
  assert.ok(Math.abs((stuAClo1.latestPercent ?? 0) - (19 / 22) * 100) < 1e-6);
  assert.equal(stuAClo1.hasAllocatedEstimate, true);

  // Check student B explicit zero vs student C absent
  assert.equal(snap.studentSummaries['stu-b'].cloMap['CLO1'].latestPercent, 0);
  assert.equal(snap.studentSummaries['stu-c'].cloMap['CLO1'].hasInsufficientEvidence, true);
  assert.equal(computeStudentAssessmentTotal(assessment, grades[2], 'active').status, 'absent');
  assert.equal(computeStudentAssessmentTotal(assessment, grades[3], 'withdrawn').status, 'withdrawn');

  // Check cohort denominators for CLO1: 3 active enrolled, 1 withdrawn, 2 eligible assessed (stu-a passed, stu-b 0%), 1 absent => 50% cohort attainment
  const cohortClo1 = snap.cloSummaries.find((c) => c.cloId === 'CLO1')!;
  assert.equal(cohortClo1.totalEnrolledActive, 3);
  assert.equal(cohortClo1.withdrawnCount, 1);
  assert.equal(cohortClo1.eligibleAssessedCount, 2);
  assert.equal(cohortClo1.studentsAbsentCount, 1);
  assert.equal(cohortClo1.studentsMeetingLatestThreshold, 1);
  assert.equal(cohortClo1.latestCohortAttainmentPercent, 50);
  assert.equal(cohortClo1.statusCode, 'below_target');
});

test('Group project rubric evidence flags group nature & publishedOnly hides draft grades from students', () => {
  const course = makeBaseCourse();
  const students: Record<string, StudentProfile> = {
    'stu-1': { userId: 'stu-1', institutionId: 'inst-uls', studentId: '002026001', firstName: 'Nadia', lastName: 'Haddad', isSyntheticDemo: true },
  };
  const enrolments: CourseEnrolment[] = [
    { id: 'e1', courseId: course.id, studentUserId: 'stu-1', studentId: '002026001', status: 'active', enrolledAt: '2026-09-01Z', groupName: 'Team Cedar' },
  ];
  const draftProject: CourseAssessment = {
    id: 'proj-1',
    courseId: course.id,
    version: 1,
    name: 'Final Project',
    type: 'project',
    academicWeek: 14,
    chapterIds: ['ch-4'],
    intendedCloIds: ['CLO4'],
    maxMarks: 20,
    courseWeightPercent: 40,
    status: 'graded',
    releaseStatus: 'draft',
    isDemonstrationData: true,
    items: [],
    alignmentAlerts: [],
    rubricId: 'rub-1',
    createdAt: '2026-11-01Z',
    updatedAt: '2026-11-01Z',
  };
  const rubric: AssessmentRubric = {
    id: 'rub-1',
    courseId: course.id,
    assessmentId: 'proj-1',
    name: 'Illustrative Project Rubric',
    version: 1,
    scoringMode: 'performance_level',
    isGroupProject: true,
    supportsIndividualContribution: true,
    isIllustrativeDemo: true,
    approvalStatus: 'approved',
    calculationMethodology: 'Sum of criteria',
    criteria: [
      {
        id: 'crit-1',
        name: 'Sustainability & Life Cycle',
        description: 'Environmental awareness',
        maxMarks: 20,
        cloIds: ['CLO4'],
        programmeOutcomeIds: [],
        levels: [],
      },
    ],
    createdAt: '2026-11-01Z',
    updatedAt: '2026-11-01Z',
  };
  const evals: RubricEvaluationRecord[] = [
    {
      id: 'ev-1',
      rubricId: 'rub-1',
      assessmentId: 'proj-1',
      courseId: course.id,
      targetType: 'group',
      groupName: 'Team Cedar',
      groupMemberUserIds: ['stu-1'],
      individualContributionMarks: { 'stu-1': 90 },
      criterionScores: { 'crit-1': { criterionId: 'crit-1', awardedMarks: 16 } },
      evaluatedBy: 'prof-1',
      updatedAt: '2026-11-15Z',
    },
  ];

  // Professor sees draft rubric evidence with explicit group evidence flag
  const profSnap = computeCourseAnalytics({
    course,
    enrolments,
    studentsByUserId: students,
    assessments: [draftProject],
    grades: [],
    rubrics: [rubric],
    rubricEvaluations: evals,
    publishedOnly: false,
  });
  assert.equal(profSnap.studentSummaries['stu-1'].cloMap['CLO4'].latestPercent, 80);
  assert.equal(profSnap.studentSummaries['stu-1'].cloMap['CLO4'].hasGroupEvidence, true);

  // Student view (publishedOnly: true) MUST NOT see unreleased draft grades
  const studentSnap = computeCourseAnalytics({
    course,
    enrolments,
    studentsByUserId: students,
    assessments: [draftProject],
    grades: [],
    rubrics: [rubric],
    rubricEvaluations: evals,
    publishedOnly: true,
  });
  assert.equal(studentSnap.studentSummaries['stu-1'].cloMap['CLO4'].hasInsufficientEvidence, true);
  assert.equal(studentSnap.studentSummaries['stu-1'].assessmentScores.length, 0);
});
