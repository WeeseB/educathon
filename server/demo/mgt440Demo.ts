import type {
  AssessmentRubric,
  CloPloAlignment,
  CourseAssessment,
  CourseEnrolment,
  CourseRecord,
  RubricEvaluationRecord,
  StudentAssessmentGrade,
  StudentProfile,
} from '../../src/types/academic';

export const MGT440_COURSE_ID = 'course-uls-mgt440-fall2026';
export const MGT440_INSTITUTION_ID = 'inst-uls';
export const DEMO_PROFESSOR_UID = 'prof-demo-uls';
export const DEMO_STUDENT_PASSWORD = 'demo-student-2026';
export const DEMO_PROFESSOR_EMAIL = 'prof.entrepreneurship@uls.demo';
export const DEMO_PROFESSOR_PASSWORD = 'demo-professor-2026';

const SEED_TIME = '2026-09-07T08:00:00.000Z';

/**
 * CLO-PLO matrix manually transcribed (tick marks checked against the source) from Page 4 of
 * MGT_440_SYLLABUS_fall_-2026_0d80d563.pdf (Université La Sagesse).
 * Notice COMMON_PLO1..6 and MANAGEMENT_PLO1..3 are preserved as strictly distinct entities.
 */
const MGT440_ALIGNMENTS: CloPloAlignment[] = [
  // CLO1: COMMON_PLO1, COMMON_PLO2, COMMON_PLO4, MANAGEMENT_PLO1
  ...['COMMON_PLO1', 'COMMON_PLO2', 'COMMON_PLO4', 'MANAGEMENT_PLO1'].map((po) => ({
    cloId: 'CLO1',
    programmeOutcomeId: po,
    approved: true,
    source: 'syllabus_matrix' as const,
  })),
  // CLO2: COMMON_PLO1, COMMON_PLO2, COMMON_PLO4, MANAGEMENT_PLO1, MANAGEMENT_PLO2
  ...['COMMON_PLO1', 'COMMON_PLO2', 'COMMON_PLO4', 'MANAGEMENT_PLO1', 'MANAGEMENT_PLO2'].map((po) => ({
    cloId: 'CLO2',
    programmeOutcomeId: po,
    approved: true,
    source: 'syllabus_matrix' as const,
  })),
  // CLO3: COMMON_PLO3, COMMON_PLO4, COMMON_PLO5, MANAGEMENT_PLO1, MANAGEMENT_PLO2
  ...['COMMON_PLO3', 'COMMON_PLO4', 'COMMON_PLO5', 'MANAGEMENT_PLO1', 'MANAGEMENT_PLO2'].map((po) => ({
    cloId: 'CLO3',
    programmeOutcomeId: po,
    approved: true,
    source: 'syllabus_matrix' as const,
  })),
  // CLO4: COMMON_PLO2, COMMON_PLO4, MANAGEMENT_PLO1
  ...['COMMON_PLO2', 'COMMON_PLO4', 'MANAGEMENT_PLO1'].map((po) => ({
    cloId: 'CLO4',
    programmeOutcomeId: po,
    approved: true,
    source: 'syllabus_matrix' as const,
  })),
  // CLO5: COMMON_PLO3, COMMON_PLO4, COMMON_PLO5, MANAGEMENT_PLO1, MANAGEMENT_PLO2
  ...['COMMON_PLO3', 'COMMON_PLO4', 'COMMON_PLO5', 'MANAGEMENT_PLO1', 'MANAGEMENT_PLO2'].map((po) => ({
    cloId: 'CLO5',
    programmeOutcomeId: po,
    approved: true,
    source: 'syllabus_matrix' as const,
  })),
  // CLO6: COMMON_PLO4, COMMON_PLO5, COMMON_PLO6, MANAGEMENT_PLO1, MANAGEMENT_PLO2, MANAGEMENT_PLO3
  ...['COMMON_PLO4', 'COMMON_PLO5', 'COMMON_PLO6', 'MANAGEMENT_PLO1', 'MANAGEMENT_PLO2', 'MANAGEMENT_PLO3'].map((po) => ({
    cloId: 'CLO6',
    programmeOutcomeId: po,
    approved: true,
    source: 'syllabus_matrix' as const,
  })),
  // CLO7: ALL 9 PLOs
  ...[
    'COMMON_PLO1',
    'COMMON_PLO2',
    'COMMON_PLO3',
    'COMMON_PLO4',
    'COMMON_PLO5',
    'COMMON_PLO6',
    'MANAGEMENT_PLO1',
    'MANAGEMENT_PLO2',
    'MANAGEMENT_PLO3',
  ].map((po) => ({
    cloId: 'CLO7',
    programmeOutcomeId: po,
    approved: true,
    source: 'syllabus_matrix' as const,
  })),
  // CLO8: ALL 9 PLOs
  ...[
    'COMMON_PLO1',
    'COMMON_PLO2',
    'COMMON_PLO3',
    'COMMON_PLO4',
    'COMMON_PLO5',
    'COMMON_PLO6',
    'MANAGEMENT_PLO1',
    'MANAGEMENT_PLO2',
    'MANAGEMENT_PLO3',
  ].map((po) => ({
    cloId: 'CLO8',
    programmeOutcomeId: po,
    approved: true,
    source: 'syllabus_matrix' as const,
  })),
];

export function createMgt440DemoSeed(ownerId: string = DEMO_PROFESSOR_UID, ownerName = 'Dr. Samira Khoury (Demo Professor)'): {
  course: CourseRecord;
  students: StudentProfile[];
  enrolments: CourseEnrolment[];
  assessments: CourseAssessment[];
  grades: StudentAssessmentGrade[];
  rubrics: AssessmentRubric[];
  rubricEvaluations: RubricEvaluationRecord[];
} {
  const course: CourseRecord = {
    id: MGT440_COURSE_ID,
    ownerId,
    ownerName,
    institutionId: MGT440_INSTITUTION_ID,
    institutionName: 'Université La Sagesse',
    faculty: 'Faculty of Economics and Business Administration',
    department: 'Department of Management',
    programme: "Bachelor's in Business Administration and Finance Program — Management Concentration",
    academicTerm: 'Fall 2026',
    academicYear: '', // Not stated in the syllabus (only "fall -2026" is given)
    courseCode: 'MGT 440',
    courseTitle: 'Entrepreneurship',
    section: 'Section 1',
    academicLevel: 'Undergraduate',
    courseType: 'Lecture',
    credits: 3,
    teachingLanguage: 'English',
    prerequisites: 'MGT210, MKT 210, MGT 220',
    passingGrade: 'D (60–63)',
    textbook: 'Scarborough M. N. (2019), Essentials of Entrepreneurship and Small Business Management, 10th ed., Pearson',
    description:
      'This course focuses on how job creation is produced by establishing new ventures and small to medium-sized businesses. It provides knowledge, understanding, and skills for creating, organizing, and managing new ventures as independent entities or within corporate structures. This class addresses the unique entrepreneurial experience of conceiving, evaluating, creating, managing, and potentially selling a business. The goal is to provide a solid background with practical application of important concepts applicable to entrepreneurial environment. In addition to creative aspects, key business areas of finance, accounting, marketing, and management will be addressed from an entrepreneurial perspective. The course relies on classroom discussion, participation, case analysis, the creation and building a business plan to develop a comprehensive strategy for launching and managing a business',
    // The syllabus has a combined "Course Description and Objectives" section and no separate objectives list.
    objectives: [],
    totalWeeks: 15,
    currentWeek: 10,
    semesterStartDate: '2026-09-07',
    isDemonstrationCourse: true,
    demoDisclaimer:
      'Course syllabus structure is a manual reference transcription of the official Université La Sagesse MGT 440 Fall 2026 syllabus; CLOs, PLOs, course description and schedule titles/topics follow the source wording, and source inconsistencies are flagged unresolved. All 24 enrolled students, assessment items, marks, and rubrics are clearly labelled synthetic demonstration records.',
    activeSyllabusVersion: 1,
    syllabusVersions: [
      {
        version: 1,
        status: 'approved',
        createdAt: SEED_TIME,
        approvedAt: SEED_TIME,
        approvedBy: ownerName,
        sourceMethod: 'manual',
        documentRef: {
          id: 'doc-mgt440-syllabus-fall2026',
          fileName: 'MGT 440 SYLLABUS fall -2026.pdf',
          mimeType: 'application/pdf',
          uploadedAt: SEED_TIME,
          uploadedBy: ownerName,
          isPrivate: false,
        },
        inconsistencies: [
          {
            id: 'inc-test1-week',
            severity: 'conflict',
            category: 'schedule',
            summary: 'Test 1 week conflict: Week 7 in Weekly Schedule vs Week 5 in Key Dates',
            details:
              'Pages 5–6 (Weekly Schedule) list TEST 1 (Covering Chapters 1, 3, 4 & 5) in Week 7, while Page 8 (Key Dates) lists Test 1 in Week 5. ConceptLens does not silently resolve this; professor confirmation is required.',
            sourceRef: 'Syllabus pp. 5–6 & p. 8',
            resolved: false,
          },
          {
            id: 'inc-test2-ch9',
            severity: 'conflict',
            category: 'assessment',
            summary: 'Test 2 includes Chapter 9 while Chapter 9 is scheduled in Weeks 10–11',
            details:
              'Page 6 lists TEST 2 in Week 10 covering Chapters 6, 7, 8 & 9, whereas Chapter 9 (Building a powerful Bootstrap marketing plan) is listed in the Weeks 10–11 teaching block.',
            sourceRef: 'Syllabus p. 6',
            resolved: false,
          },
          {
            id: 'inc-final-weight',
            severity: 'missing',
            category: 'grading_weights',
            summary: 'Final Exam mentioned in Week 15 without separate weight; Test 1 & Test 2 share combined 50%',
            details:
              'Page 7 mentions "FINAL Exam (Chapters 7, 8, 9, 11, 12, & 13) / FINAL PROJECT" in Week 15, while Page 8 assigns 10% Attendance & Participation, 50% Tests 1 & 2 / cases (no 25%/25% split stated), and 40% Final Project. ConceptLens does not fabricate an unstated split or Final Exam weight.',
            sourceRef: 'Syllabus pp. 7–8',
            resolved: false,
          },
          {
            id: 'inc-wk7-9-clo-range',
            severity: 'ambiguous',
            category: 'outcomes',
            summary: 'Weeks 7–9 Matching CLOs "CLO2 – CLO5 / CLO6 – CLO7": range or pair notation unclear',
            details:
              'Page 6 (Weekly Content, Weeks 7, 8 & 9, Chapters 6, 7, 8) lists Matching CLOs as "CLO2 – CLO5" and "CLO6 – CLO7". Read as ranges this is CLO2, CLO3, CLO4, CLO5, CLO6, CLO7; read as pairs it is CLO2, CLO5, CLO6, CLO7. The demonstration uses the pair reading {CLO2, CLO5, CLO6, CLO7} pending professor confirmation.',
            sourceRef: 'Syllabus p. 6',
            resolved: false,
          },
          {
            id: 'inc-project-presentation-week',
            severity: 'conflict',
            category: 'schedule',
            summary: 'Project Presentation week conflict: Week 14 in Weekly Schedule vs Weeks 14, 15 in Key Dates',
            details:
              'Page 7 (Weekly Content) lists "Project Presentation: Assignments/Case studies" in Week 14 only (Week 15 is "FINAL Exam (Chapters 7, 8, 9, 11, 12, & 13) / FINAL PROJECT"), while Page 8 (Key Dates) lists Project Presentation in "Week 14, 15". ConceptLens does not silently resolve this; professor confirmation is required.',
            sourceRef: 'Syllabus p. 7 & p. 8',
            resolved: false,
          },
          {
            id: 'inc-final-exam-ch6',
            severity: 'ambiguous',
            category: 'assessment',
            summary: 'Final Exam chapter list (7, 8, 9, 11, 12 & 13) omits Chapter 6',
            details:
              'Page 7 lists "FINAL Exam (Chapters 7, 8, 9, 11, 12, & 13)", which omits Chapter 6 (Forms of business ownership, taught in Weeks 7–9 together with Chapters 7 & 8 on Page 6) and Chapters 1, 3, 4 & 5. It is not stated whether the omission of Chapter 6 is intentional.',
            sourceRef: 'Syllabus pp. 6–7',
            resolved: false,
          },
        ],
        changeSummary:
          'Manual reference transcription of the official MGT 440 syllabus for demonstration; not an AI import.',
      },
    ],
    clos: [
      {
        id: 'CLO1',
        code: 'CLO1',
        officialWording: 'Acquire a general knowledge of entrepreneurship',
        shortDescription: 'General knowledge of entrepreneurship',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3, sectionRef: 'Course Learning Outcomes' },
      },
      {
        id: 'CLO2',
        code: 'CLO2',
        officialWording: 'Form a basic understanding of regulations pertaining starting a new business',
        shortDescription: 'Business startup regulations',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3, sectionRef: 'Course Learning Outcomes' },
      },
      {
        id: 'CLO3',
        code: 'CLO3',
        officialWording: 'Understand the concept of value creation, resource management and calculated risk taking',
        shortDescription: 'Value creation, resources & risk-taking',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3, sectionRef: 'Course Learning Outcomes' },
      },
      {
        id: 'CLO4',
        code: 'CLO4',
        officialWording: 'Develop an awareness of environmental management practices and life cycle analysis',
        shortDescription: 'Environmental management & life cycle analysis',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3, sectionRef: 'Course Learning Outcomes' },
      },
      {
        id: 'CLO5',
        code: 'CLO5',
        officialWording: 'Evaluate a business plan using relevant management theory',
        shortDescription: 'Business plan evaluation',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3, sectionRef: 'Course Learning Outcomes' },
      },
      {
        id: 'CLO6',
        code: 'CLO6',
        officialWording: 'Make a project for starting a business',
        shortDescription: 'Business creation project',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3, sectionRef: 'Course Learning Outcomes' },
      },
      {
        id: 'CLO7',
        code: 'CLO7',
        officialWording: 'Be able to find business models on their own and to critically assess and apply these models to fit various situations',
        shortDescription: 'Assess & apply business models',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3, sectionRef: 'Course Learning Outcomes' },
      },
      {
        id: 'CLO8',
        code: 'CLO8',
        officialWording: 'To possess a well-grounded understanding of essential entrepreneurial business principles.',
        shortDescription: 'Essential entrepreneurial principles',
        provenance: { sourceType: 'syllabus_document', pageNumber: 3, sectionRef: 'Course Learning Outcomes' },
      },
    ],
    outcomeGroups: [
      {
        id: 'COMMON_BACHELOR_PLO',
        name: 'Common Bachelor Programme PLOs',
        categoryLabel: 'PLO',
        description: 'Faculty of Economics and Business Administration common undergraduate programme learning outcomes (PLO1–PLO6).',
      },
      {
        id: 'MANAGEMENT_CONCENTRATION_PLO',
        name: 'Management Concentration PLOs',
        categoryLabel: 'PLO',
        description: 'Department of Management concentration-specific programme learning outcomes (PLO1–PLO3). Kept strictly separate from Common PLO1–PLO3.',
      },
    ],
    programmeOutcomes: [
      {
        id: 'COMMON_PLO1',
        groupId: 'COMMON_BACHELOR_PLO',
        displayCode: 'PLO1',
        officialWording: 'Analyze market functions and operations (goods and services, labor and financial markets)',
        shortDescription: 'Market functions & operations',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2, sectionRef: 'Common PLOs' },
      },
      {
        id: 'COMMON_PLO2',
        groupId: 'COMMON_BACHELOR_PLO',
        displayCode: 'PLO2',
        officialWording: 'Evaluate accounting and financial sustainability of organizations/enterprises/firms',
        shortDescription: 'Accounting & financial sustainability',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2, sectionRef: 'Common PLOs' },
      },
      {
        id: 'COMMON_PLO3',
        groupId: 'COMMON_BACHELOR_PLO',
        displayCode: 'PLO3',
        officialWording: 'Elaborate operational and strategic development plans',
        shortDescription: 'Operational & strategic plans',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2, sectionRef: 'Common PLOs' },
      },
      {
        id: 'COMMON_PLO4',
        groupId: 'COMMON_BACHELOR_PLO',
        displayCode: 'PLO4',
        officialWording: 'Develop and apply entrepreneurial skills, critical thinking and transformational leadership necessary to innovate and drive business growth',
        shortDescription: 'Entrepreneurial skills & leadership',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2, sectionRef: 'Common PLOs' },
      },
      {
        id: 'COMMON_PLO5',
        groupId: 'COMMON_BACHELOR_PLO',
        displayCode: 'PLO5',
        officialWording: 'Apply customer-centric management practices while integrating a corporate social responsibility approach to create sustainable business solutions',
        shortDescription: 'Customer-centric & CSR management',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2, sectionRef: 'Common PLOs' },
      },
      {
        id: 'COMMON_PLO6',
        groupId: 'COMMON_BACHELOR_PLO',
        displayCode: 'PLO6',
        officialWording: 'Demonstrate effective communication, technological proficiency and ethical professional behavior',
        shortDescription: 'Communication, tech & ethics',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2, sectionRef: 'Common PLOs' },
      },
      {
        id: 'MANAGEMENT_PLO1',
        groupId: 'MANAGEMENT_CONCENTRATION_PLO',
        displayCode: 'PLO1',
        officialWording: 'Manage in different business environments, integrate managerial decision-making processes to enhance organizational performance and adapt to changing market conditions.',
        shortDescription: 'Adaptive managerial decision-making',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2, sectionRef: 'Management Concentration PLOs' },
      },
      {
        id: 'MANAGEMENT_PLO2',
        groupId: 'MANAGEMENT_CONCENTRATION_PLO',
        displayCode: 'PLO2',
        officialWording: 'Compare and illustrate the differences between classical management and leadership approaches.',
        shortDescription: 'Classical management vs leadership',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2, sectionRef: 'Management Concentration PLOs' },
      },
      {
        id: 'MANAGEMENT_PLO3',
        groupId: 'MANAGEMENT_CONCENTRATION_PLO',
        displayCode: 'PLO3',
        officialWording: 'Lead diverse teams, elaborate and apply strategies to prevent and resolve management problems.',
        shortDescription: 'Team leadership & problem resolution',
        provenance: { sourceType: 'syllabus_document', pageNumber: 2, sectionRef: 'Management Concentration PLOs' },
      },
    ],
    cloPloAlignments: MGT440_ALIGNMENTS,
    chapters: [
      {
        id: 'ch-1',
        chapterNumber: 'Chapter 1',
        title: 'The Foundations of Entrepreneurship.',
        topics: [
          'The world of the entrepreneur',
          'What is an entrepreneur?',
          'The benefits of entrepreneurship',
          'The Potential drawbacks of entrepreneurship',
        ],
        startWeek: 1,
        endWeek: 2,
        teachingMethods: ['Interactive Lecture', 'Inquiry Guided Learning'],
        cloIds: ['CLO1'],
        status: 'completed',
        completedAt: '2026-09-18T12:00:00.000Z',
      },
      {
        id: 'ch-3',
        chapterNumber: 'Chapter 3',
        title: 'Creativity and Innovation: Keys to Entrepreneurial Success',
        topics: [
          'Creativity, innovation and entrepreneurship',
          'Creative thinking',
          'How to enhance creativity?',
          'The creative process',
          'Techniques for improving the creative process',
        ],
        startWeek: 3,
        endWeek: 4,
        teachingMethods: ['Interactive Lecture', 'Role Plays and Simulations'],
        cloIds: ['CLO1'],
        status: 'completed',
        completedAt: '2026-10-02T12:00:00.000Z',
      },
      {
        id: 'ch-4-5',
        chapterNumber: 'Chapters 4 & 5',
        title: 'Conducting a Feasibility analysis and Designing a Business Model / Crafting a Business plan and building a solid strategic plan',
        topics: [
          'Building a competitive advantage',
          'The strategic management process',
          'Conducting a feasibility analysis',
          'Why develop a business plan',
          'The elements of a business plan',
          'What lenders and investors look for in a business plan',
        ],
        startWeek: 5,
        endWeek: 6,
        teachingMethods: ['Case-Based Learning', 'Interactive Lecture'],
        cloIds: ['CLO2', 'CLO3', 'CLO4', 'CLO5'],
        status: 'completed',
        completedAt: '2026-10-16T12:00:00.000Z',
      },
      {
        id: 'ch-6-7-8',
        chapterNumber: 'Chapters 6, 7 & 8',
        title: 'Forms of business ownership, buying an existing business, & Franchising and the Entrepreneur',
        topics: [
          'The sole proprietorship',
          'The partnership',
          'Corporations',
          'Other forms of ownership',
          'Understand the advantages and disadvantages of buying an existing business.',
          'Define the steps involved in the right way to buy a business.',
          'Describe the methods of evaluating existing businesses.',
          'Understand how the negotiation process works and identify the factors that affect it.',
          'Types of franchising',
          'The benefits of buying a franchise',
          'The drawbacks of buying a franchise',
        ],
        startWeek: 7,
        endWeek: 9,
        teachingMethods: ['Lecture', 'Directed Discussion', 'Case-Based Learning'],
        cloIds: ['CLO2', 'CLO5', 'CLO6', 'CLO7'],
        notes:
          'Syllabus p. 6 lists "CLO2 – CLO5 / CLO6 – CLO7"; interpreted here as CLO2, CLO5, CLO6, CLO7 pending resolution of inconsistency inc-wk7-9-clo-range.',
        status: 'completed',
        completedAt: '2026-11-06T12:00:00.000Z',
      },
      {
        id: 'ch-9-11',
        chapterNumber: 'Chapters 9 & 11',
        title: 'Building a powerful Boostrap marketing plan / Pricing and Credit Strategies', // "Boostrap" spelled as in the source
        topics: [
          'Building a guerrilla marketing plan',
          'Pinpointing the target market',
          'Determining customer needs and wants through market research',
          'Three potent forces: image, competition, and value',
          'Pricing strategies and tactics',
          'The impact of credit on pricing',
        ],
        startWeek: 10,
        endWeek: 11,
        teachingMethods: ['Lecture & Directed Discussion', 'Problem-based Learning'],
        cloIds: ['CLO7', 'CLO8'],
        status: 'in_progress',
      },
      {
        id: 'ch-12-13',
        chapterNumber: 'Chapters 12 & 13',
        title: 'Creating a Successful Financial Plan & Managing Cash Flow',
        topics: [
          'Describe how to prepare the basic financial statements and use them to manage a small business.',
          'Create projected (pro forma) financial statements.',
          'Understand the basic financial statements',
          "Explain the importance of cash management to a small company's success.",
          'Differentiate between cash and profits.',
          'Describe the five steps in creating a cash budget.',
          'Describe the fundamental principles involved in managing the "big three" of cash management: accounts receivable, accounts payable, and inventory.',
          'Explain the techniques for avoiding a cash crunch in a small company.',
        ],
        startWeek: 12,
        endWeek: 13,
        teachingMethods: ['Lecture & Directed Discussion', 'Problem-based Learning'],
        cloIds: ['CLO7', 'CLO8'],
        status: 'not_started',
      },
      {
        id: 'ch-14-proj',
        chapterNumber: 'Week 14',
        title: 'Project Presentation: Assignments/Case studies',
        topics: [],
        startWeek: 14,
        endWeek: 14,
        teachingMethods: [],
        cloIds: [],
        status: 'not_started',
        notes:
          'Syllabus p. 7 lists this Week 14 row with no chapter, topics, teaching method or Matching CLOs. Key Dates (p. 8) list Project Presentation in Weeks 14, 15 — see inconsistency inc-project-presentation-week.',
      },
    ],
    gradingWeights: [
      {
        id: 'gw-att',
        label: 'Attendance and Participation',
        weightPercent: 10,
        linkedAssessmentIds: [],
      },
      {
        id: 'gw-tests',
        label: 'Tests 1 and 2 / Cases (combined weight — individual split not stated in syllabus)',
        weightPercent: 50,
        linkedAssessmentIds: ['mgt440-test1', 'mgt440-test2'],
        isAmbiguous: true,
        notes: 'Syllabus page 8 lists 50% combined without specifying a 25%/25% split.',
      },
      {
        id: 'gw-proj',
        label: 'Final Project',
        weightPercent: 40,
        linkedAssessmentIds: ['mgt440-final-project'],
      },
      {
        id: 'gw-final-exam',
        label: 'Final Examination (listed in Week 15 schedule; no weight assigned in grading table)',
        weightPercent: null,
        linkedAssessmentIds: [],
        isAmbiguous: true,
        notes: 'Requires professor confirmation against official department grading policy.',
      },
    ],
    gradingScale: [
      { letter: 'A+', minPercent: 94, maxPercent: 100, gpaPoints: 4.0 },
      { letter: 'A', minPercent: 90, maxPercent: 93, gpaPoints: 3.8 },
      { letter: 'A-', minPercent: 87, maxPercent: 89, gpaPoints: 3.7 },
      { letter: 'B+', minPercent: 84, maxPercent: 86, gpaPoints: 3.3 },
      { letter: 'B', minPercent: 80, maxPercent: 83, gpaPoints: 3.0 },
      { letter: 'B-', minPercent: 77, maxPercent: 79, gpaPoints: 2.7 },
      { letter: 'C+', minPercent: 74, maxPercent: 76, gpaPoints: 2.3 },
      { letter: 'C', minPercent: 70, maxPercent: 73, gpaPoints: 2.0 },
      { letter: 'C-', minPercent: 67, maxPercent: 69, gpaPoints: 1.7 },
      { letter: 'D+', minPercent: 64, maxPercent: 66, gpaPoints: 1.3 },
      { letter: 'D', minPercent: 60, maxPercent: 63, gpaPoints: 1.0 },
      { letter: 'F', minPercent: 0, maxPercent: 59, gpaPoints: 0.0 },
    ],
    attainmentPolicy: {
      version: 1,
      individualThresholdPercent: 70,
      individualThresholdSource:
        'Professor-configured demonstration threshold (70%). Intentionally distinct from course passing grade D (60–63).',
      cohortTargetPercent: 75,
      aggregationMethod: 'points_weighted',
      assessmentWeightsByAssessmentId: {},
      absentHandling: 'exclude_from_attainment_report_participation',
      reassessmentPolicy: 'track_both_latest_and_cumulative',
      includeFormativeQuizzesInSummative: false,
      programmeAggregationConfigured: false,
      programmeAggregationFormulaNote: undefined,
      updatedAt: SEED_TIME,
    },
    linkedLiveSessionIds: [],
    interventions: [
      {
        id: 'int-mgt440-clo2',
        courseId: MGT440_COURSE_ID,
        cloIds: ['CLO2'],
        academicWeek: 8,
        date: '2026-10-28',
        description:
          '[Synthetic demonstration record] Conducted 20-minute regulatory comparison workshop contrasting Lebanese/commercial sole proprietorship, SARL, and SAL registration steps and liability obligations after Test 1 revealed widespread gaps on CLO2.',
        followUpAssessmentId: 'mgt440-test2',
        recordedBy: ownerName,
      },
    ],
    createdAt: SEED_TIME,
    updatedAt: '2026-11-12T10:00:00.000Z',
  };

  // 24 clearly labelled synthetic students (23 active + 1 withdrawn), preserving leading zeros in Student IDs
  const rosterSpec: Array<{
    studentId: string;
    firstName: string;
    lastName: string;
    archetype: StudentProfile['demoArchetype'];
    groupName: string;
    t1: [number | 'absent', number | 'absent', number | 'absent', number | 'absent']; // Ex1(10 CLO1), Ex2(10 CLO2), Ex3(15 CLO3), Ex4(15 CLO5)
    t2: [number | 'absent' | 'not_graded', number | 'absent' | 'not_graded', number | 'absent' | 'not_graded', number | 'absent' | 'not_graded']; // Ex1(10 CLO2), Ex2(15 CLO5), Ex3(15 CLO7), Ex4(10 CLO6)
  }> = [
    // 4 Named Demonstration Login Archetypes
    { studentId: '002026001', firstName: 'Nadia', lastName: 'Haddad', archetype: 'improving', groupName: 'Team Cedar', t1: [8, 4, 11, 11], t2: [8, 12, 13, 8] }, // Exact Section 74: CLO2 4/10 -> 8/10 (+40 pp!)
    { studentId: '002026002', firstName: 'Karim', lastName: 'Mansour', archetype: 'persistent_gap', groupName: 'Team Cedar', t1: [7, 4, 8, 8], t2: [5, 8, 9, 6] }, // Persistent gap on CLO2 & CLO5
    { studentId: '002026003', firstName: 'Rami', lastName: 'Khoury', archetype: 'insufficient_evidence', groupName: 'Team Levant', t1: ['absent', 'absent', 'absent', 'absent'], t2: [7, 11, 'not_graded', 'not_graded'] }, // Absent Test 1, partial Test 2
    { studentId: '002026004', firstName: 'Maya', lastName: 'Nassar', archetype: 'consistently_strong', groupName: 'Team Levant', t1: [9.5, 9, 14, 14], t2: [9.5, 14, 14, 9.5] }, // Consistently strong across CLOs

    // Additional 19 active synthetic students creating realistic cohort distributions:
    // CLO1 strong (~86% meet 70%), CLO2 weak in Test 1 (~36%) -> strong improvement in Test 2 (~82% meet 70%!),
    // CLO3 meeting (~82%), CLO4 missing assessment evidence (0 items), CLO5 borderline (~68% below 75% target), CLO7 strong (~81%)
    { studentId: '002026005', firstName: 'Tarek', lastName: 'Fares', archetype: 'standard', groupName: 'Team Cedar', t1: [8.5, 5, 12, 11], t2: [8.5, 11.5, 12, 8] },
    { studentId: '002026006', firstName: 'Lina', lastName: 'Chahine', archetype: 'standard', groupName: 'Team Cedar', t1: [9, 6, 13, 12], t2: [9, 12.5, 13, 8.5] },
    { studentId: '002026007', firstName: 'Omar', lastName: 'Ghanem', archetype: 'standard', groupName: 'Team Levant', t1: [7.5, 4.5, 11, 9.5], t2: [7.5, 10, 11, 7.5] },
    { studentId: '002026008', firstName: 'Sara', lastName: 'Salameh', archetype: 'standard', groupName: 'Team Levant', t1: [8, 7.5, 12.5, 12], t2: [8.5, 12, 12.5, 8] },
    { studentId: '002026009', firstName: 'Jad', lastName: 'Abou Jaoude', archetype: 'standard', groupName: 'Team Horizon', t1: [6.5, 5, 10, 9], t2: [7.5, 9.5, 10.5, 7] },
    { studentId: '002026010', firstName: 'Yara', lastName: 'Sarkis', archetype: 'standard', groupName: 'Team Horizon', t1: [9, 8, 13.5, 13], t2: [9, 13.5, 13.5, 9] },
    { studentId: '002026011', firstName: 'Elie', lastName: 'Karam', archetype: 'standard', groupName: 'Team Horizon', t1: [7, 5.5, 11.5, 10], t2: [8, 11, 11.5, 7.5] },
    { studentId: '002026012', firstName: 'Dina', lastName: 'Bitar', archetype: 'standard', groupName: 'Team Horizon', t1: [8.5, 6, 12, 11], t2: [8.5, 11, 12, 8] },
    { studentId: '002026013', firstName: 'Fadi', lastName: 'Harb', archetype: 'standard', groupName: 'Team Atlas', t1: [6, 3.5, 9, 8.5], t2: [6, 9, 9.5, 6.5] },
    { studentId: '002026014', firstName: 'Celine', lastName: 'Aoun', archetype: 'standard', groupName: 'Team Atlas', t1: [9, 7, 13, 12.5], t2: [9, 13, 13.5, 8.5] },
    { studentId: '002026015', firstName: 'Walid', lastName: 'Zein', archetype: 'standard', groupName: 'Team Atlas', t1: [7.5, 5, 11, 10], t2: [7.5, 10.5, 11, 7] },
    { studentId: '002026016', firstName: 'Rania', lastName: 'Maalouf', archetype: 'standard', groupName: 'Team Atlas', t1: [8, 7, 12, 11.5], t2: [8, 12, 12.5, 8.5] },
    { studentId: '002026017', firstName: 'Sami', lastName: 'Tannous', archetype: 'standard', groupName: 'Team Phoenicia', t1: [7, 4, 10.5, 9.5], t2: [7.5, 10, 11, 7.5] },
    { studentId: '002026018', firstName: 'Nour', lastName: 'Hachem', archetype: 'standard', groupName: 'Team Phoenicia', t1: [8.5, 7.5, 13, 12], t2: [8.5, 12.5, 13, 8.5] },
    { studentId: '002026019', firstName: 'Ziad', lastName: 'Rizk', archetype: 'standard', groupName: 'Team Phoenicia', t1: [5.5, 4, 9.5, 8], t2: [6.5, 9, 10, 6.5] },
    { studentId: '002026020', firstName: 'Hala', lastName: 'Farhat', archetype: 'standard', groupName: 'Team Phoenicia', t1: [8, 6.5, 12, 11], t2: [8.5, 11.5, 12, 8] },
    { studentId: '002026021', firstName: 'Georges', lastName: 'Matar', archetype: 'standard', groupName: 'Team Summit', t1: [7.5, 5, 11, 10], t2: [7.5, 10.5, 11.5, 7.5] },
    { studentId: '002026022', firstName: 'Clara', lastName: 'Saad', archetype: 'standard', groupName: 'Team Summit', t1: [9, 8.5, 14, 13.5], t2: [9.5, 14, 14, 9] },
    { studentId: '002026023', firstName: 'Bilal', lastName: 'Darwich', archetype: 'standard', groupName: 'Team Summit', t1: [7, 5, 11, 9.5], t2: [8, 10, 11, 7] },
    // 1 Withdrawn Student (tests denominator integrity!)
    { studentId: '002026024', firstName: 'Marc', lastName: 'Kfoury', archetype: 'withdrawn', groupName: 'Team Summit', t1: [4, 2, 5, 5], t2: ['absent', 'absent', 'absent', 'absent'] },
  ];

  const students: StudentProfile[] = rosterSpec.map((s) => ({
    userId: `stu-uls-${s.studentId}`,
    institutionId: MGT440_INSTITUTION_ID,
    studentId: s.studentId,
    firstName: s.firstName,
    lastName: s.lastName,
    email: `${s.firstName.toLowerCase()}.${s.lastName.toLowerCase().replace(/\s+/g, '')}@students.uls.demo`,
    isSyntheticDemo: true,
    demoArchetype: s.archetype,
  }));

  const enrolments: CourseEnrolment[] = rosterSpec.map((s) => ({
    id: `enr-mgt440-${s.studentId}`,
    courseId: MGT440_COURSE_ID,
    studentUserId: `stu-uls-${s.studentId}`,
    studentId: s.studentId,
    status: s.archetype === 'withdrawn' ? 'withdrawn' : 'active',
    enrolledAt: SEED_TIME,
    withdrawnAt: s.archetype === 'withdrawn' ? '2026-10-25T09:00:00.000Z' : null,
    groupName: s.groupName,
  }));

  const assessments: CourseAssessment[] = [
    {
      id: 'mgt440-test1',
      courseId: MGT440_COURSE_ID,
      version: 1,
      name: 'Test 1 (Demonstration Sample — Chapters 1, 3, 4 & 5)',
      type: 'test',
      academicWeek: 7,
      plannedDate: '2026-10-21',
      actualDate: '2026-10-21',
      chapterIds: ['ch-1', 'ch-3', 'ch-4-5'],
      intendedCloIds: ['CLO1', 'CLO2', 'CLO3', 'CLO4', 'CLO5'],
      maxMarks: 50,
      courseWeightPercent: null, // Syllabus gives 50% combined for Tests 1 & 2 / cases — never fabricate 25%
      status: 'graded',
      releaseStatus: 'published',
      publishedAt: '2026-10-26T14:00:00.000Z',
      isDemonstrationData: true,
      demoLabel: 'Synthetic demonstration paper examination structure & marks',
      notes:
        'Demonstration assumption: Week 7 (Weekly Schedule, p. 6) chosen over Week 5 (Key Dates, p. 8) pending resolution of inconsistency inc-test1-week.',
      sourceDocument: {
        id: 'exam-doc-t1',
        fileName: 'MGT440_Test1_Demo_Sample.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-10-18T11:00:00.000Z',
        isPrivate: true,
        isDemonstrationSample: true,
      },
      items: [
        {
          id: 't1-ex1',
          numberLabel: 'Exercise 1',
          title: 'Entrepreneurial Foundations & Innovation Process',
          description: 'Compare opportunity recognition and creative barriers in early-stage ventures (Ch. 1 & 3).',
          maxMarks: 10,
          chapterIds: ['ch-1', 'ch-3'],
          cognitiveDemand: 'Comprehension',
          outcomeMappings: [
            {
              id: 'map-t1-1',
              cloId: 'CLO1',
              directProgrammeOutcomeIds: ['COMMON_PLO4'],
              allocatedMaxMarks: 10,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Directly assesses foundational entrepreneurship and creativity concepts (CLO1).',
              approvedAt: '2026-10-19T09:00:00.000Z',
            },
          ],
        },
        {
          id: 't1-ex2',
          numberLabel: 'Exercise 2',
          title: 'Startup Licensing & Regulatory Compliance Case',
          description: 'Identify mandatory registration, commercial licensing, and tax compliance steps for a new retail startup.',
          maxMarks: 10,
          chapterIds: ['ch-4-5'],
          cognitiveDemand: 'Application',
          outcomeMappings: [
            {
              id: 'map-t1-2',
              cloId: 'CLO2',
              allocatedMaxMarks: 10,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Directly evaluates understanding of regulations pertaining to starting a new business (CLO2).',
              approvedAt: '2026-10-19T09:00:00.000Z',
            },
          ],
        },
        {
          id: 't1-ex3',
          numberLabel: 'Exercise 3',
          title: 'Feasibility Analysis, Value Creation & Risk Trade-offs',
          description: 'Analyze resource allocation and calculated risk in a feasibility case study (Ch. 4).',
          maxMarks: 15,
          chapterIds: ['ch-4-5'],
          cognitiveDemand: 'Analysis',
          outcomeMappings: [
            {
              id: 'map-t1-3',
              cloId: 'CLO3',
              allocatedMaxMarks: 15,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Directly evaluates value creation, resource management, and calculated risk-taking (CLO3).',
              approvedAt: '2026-10-19T09:00:00.000Z',
            },
          ],
        },
        {
          id: 't1-ex4',
          numberLabel: 'Exercise 4',
          title: 'Strategic Business Plan Critique',
          description: 'Critically evaluate an early-stage business plan using strategic management theory (Ch. 5).',
          maxMarks: 15,
          chapterIds: ['ch-4-5'],
          cognitiveDemand: 'Evaluation',
          outcomeMappings: [
            {
              id: 'map-t1-4',
              cloId: 'CLO5',
              allocatedMaxMarks: 15,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Directly evaluates business plan critique using management theory (CLO5).',
              approvedAt: '2026-10-19T09:00:00.000Z',
            },
          ],
        },
      ],
      alignmentAlerts: [
        {
          id: 'alert-t1-clo4',
          severity: 'gap',
          cloId: 'CLO4',
          title: 'CLO4 scheduled before Test 1 has no approved assessment item',
          reasoning:
            'Chapters 4 & 5 (Weeks 5–6) are mapped to CLO4 (environmental management practices and life cycle analysis), but no exercise in Test 1 assesses CLO4.',
          recommendation:
            'Consider assessing CLO4 in a suitable future assignment, case study, or sustainability criterion in the Final Project Rubric.',
          status: 'open',
        },
      ],
      createdAt: '2026-10-18T11:00:00.000Z',
      updatedAt: '2026-10-26T14:00:00.000Z',
    },
    {
      id: 'mgt440-test2',
      courseId: MGT440_COURSE_ID,
      version: 1,
      name: 'Test 2 (Demonstration Sample — Chapters 6, 7 & 8 + CLO2 Reassessment)',
      type: 'test',
      academicWeek: 10,
      plannedDate: '2026-11-11',
      actualDate: '2026-11-11',
      chapterIds: ['ch-6-7-8'],
      intendedCloIds: ['CLO2', 'CLO5', 'CLO6', 'CLO7'],
      maxMarks: 50,
      courseWeightPercent: null,
      status: 'graded',
      releaseStatus: 'published',
      publishedAt: '2026-11-16T15:00:00.000Z',
      isDemonstrationData: true,
      demoLabel: 'Synthetic demonstration paper examination showing CLO2 reassessment improvement',
      notes:
        'Demonstration assumption: Chapter 9 omitted (syllabus p. 6 says Test 2 covers Chapters 6, 7, 8 & 9, but Chapter 9 is taught in Weeks 10–11) pending resolution of inconsistency inc-test2-ch9.',
      sourceDocument: {
        id: 'exam-doc-t2',
        fileName: 'MGT440_Test2_Demo_Sample.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-11-08T10:00:00.000Z',
        isPrivate: true,
        isDemonstrationSample: true,
      },
      items: [
        {
          id: 't2-ex1',
          numberLabel: 'Exercise 1',
          title: 'Forms of Business Ownership & Regulatory Obligations (CLO2 Reassessment)',
          description: 'Compare legal liability, incorporation regulations, and tax registration across sole proprietorship, partnership, and corporation (Ch. 6).',
          maxMarks: 10,
          chapterIds: ['ch-6-7-8'],
          cognitiveDemand: 'Application',
          outcomeMappings: [
            {
              id: 'map-t2-1',
              cloId: 'CLO2',
              allocatedMaxMarks: 10,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Comparable reassessment of business startup and ownership regulations (CLO2) following Week 8 workshop.',
              approvedAt: '2026-11-09T09:00:00.000Z',
            },
          ],
        },
        {
          id: 't2-ex2',
          numberLabel: 'Exercise 2',
          title: 'Buying an Existing Business — Due Diligence Plan Evaluation',
          description: 'Evaluate an acquisition proposal and identify strategic & operational risks using management theory (Ch. 7).',
          maxMarks: 15,
          chapterIds: ['ch-6-7-8'],
          cognitiveDemand: 'Evaluation',
          outcomeMappings: [
            {
              id: 'map-t2-2',
              cloId: 'CLO5',
              allocatedMaxMarks: 15,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Reassesses business plan evaluation in an acquisition context (CLO5).',
              approvedAt: '2026-11-09T09:00:00.000Z',
            },
          ],
        },
        {
          id: 't2-ex3',
          numberLabel: 'Exercise 3',
          title: 'Franchising Model Critical Assessment',
          description: 'Critically compare franchise vs independent business models for regional expansion (Ch. 8).',
          maxMarks: 15,
          chapterIds: ['ch-6-7-8'],
          cognitiveDemand: 'Analysis',
          outcomeMappings: [
            {
              id: 'map-t2-3',
              cloId: 'CLO7',
              allocatedMaxMarks: 15,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Assesses finding, critically evaluating, and applying business models (CLO7).',
              approvedAt: '2026-11-09T09:00:00.000Z',
            },
          ],
        },
        {
          id: 't2-ex4',
          numberLabel: 'Exercise 4',
          title: 'Venture Concept Scope Brief',
          description: 'Outline operational milestones and launch prerequisites for a proposed venture.',
          maxMarks: 10,
          chapterIds: ['ch-6-7-8'],
          cognitiveDemand: 'Synthesis',
          outcomeMappings: [
            {
              id: 'map-t2-4',
              cloId: 'CLO6',
              allocatedMaxMarks: 10,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Provides preliminary written evidence toward CLO6; full practical evidence expected via Final Project Rubric.',
              approvedAt: '2026-11-09T09:00:00.000Z',
            },
          ],
        },
      ],
      alignmentAlerts: [
        {
          id: 'alert-t2-clo4',
          severity: 'gap',
          cloId: 'CLO4',
          title: 'CLO4 still has no approved assessment evidence',
          reasoning:
            'CLO4 (environmental management practices and life cycle analysis) was taught in Chapters 4 & 5 and remains unassessed after Test 1 and Test 2.',
          recommendation:
            'Include a dedicated environmental & life-cycle analysis criterion in the Final Project Rubric or a focused short case assignment.',
          status: 'open',
        },
        {
          id: 'alert-t2-clo6',
          severity: 'info',
          cloId: 'CLO6',
          title: 'CLO6 requires practical project evidence beyond written examination',
          reasoning:
            'CLO6 asks students to "Make a project for starting a business". Exercise 4 provides partial planning evidence only.',
          recommendation:
            'Use the Final Business Creation Project Rubric (Week 14–15) as the primary summative evidence for CLO6.',
          status: 'accepted',
        },
      ],
      createdAt: '2026-11-08T10:00:00.000Z',
      updatedAt: '2026-11-16T15:00:00.000Z',
    },
    {
      id: 'mgt440-final-project',
      courseId: MGT440_COURSE_ID,
      version: 1,
      name: 'Final Entrepreneurship Project & Business Plan Presentation (Illustrative Demo)',
      type: 'project',
      academicWeek: 14,
      plannedDate: '2026-12-10',
      actualDate: null,
      chapterIds: ['ch-14-proj'],
      intendedCloIds: ['CLO4', 'CLO5', 'CLO6', 'CLO7', 'CLO8'],
      maxMarks: 100,
      courseWeightPercent: 40,
      status: 'scheduled',
      releaseStatus: 'draft', // Kept in draft until Week 14 grading is completed and published
      isDemonstrationData: true,
      demoLabel: 'Illustrative demonstration project rubric — NOT an official FIBAA or ABET accreditation grid',
      notes:
        'Demonstration assumption: Week 14 chosen (Weekly Schedule, p. 7) over Weeks 14, 15 (Key Dates, p. 8) pending resolution of inconsistency inc-project-presentation-week. Intended CLOs are a demonstration choice; the syllabus Week 14 row lists no Matching CLOs.',
      items: [],
      alignmentAlerts: [],
      rubricId: 'rubric-mgt440-project',
      createdAt: SEED_TIME,
      updatedAt: '2026-11-10T09:00:00.000Z',
    },
  ];

  // Build StudentAssessmentGrade records for Test 1 & Test 2
  const grades: StudentAssessmentGrade[] = [];
  for (const s of rosterSpec) {
    const uid = `stu-uls-${s.studentId}`;
    const t1ItemIds = ['t1-ex1', 't1-ex2', 't1-ex3', 't1-ex4'];
    const t1Marks: StudentAssessmentGrade['itemMarks'] = {};
    t1ItemIds.forEach((itemId, idx) => {
      const val = s.t1[idx];
      if (val === 'absent') {
        t1Marks[itemId] = { itemId, status: 'absent', earnedMarks: null };
      } else if (val === 0) {
        t1Marks[itemId] = { itemId, status: 'zero', earnedMarks: 0 };
      } else {
        t1Marks[itemId] = { itemId, status: 'valid', earnedMarks: val };
      }
    });
    grades.push({
      id: `grade-t1-${s.studentId}`,
      courseId: MGT440_COURSE_ID,
      assessmentId: 'mgt440-test1',
      assessmentVersion: 1,
      studentUserId: uid,
      studentId: s.studentId,
      itemMarks: t1Marks,
      overallComment:
        s.studentId === '002026001'
          ? 'Strong foundations in Exercise 1; revisit commercial licensing and legal forms from Chapter 4/6.'
          : s.studentId === '002026002'
            ? 'Review startup regulatory requirements and strategic plan alignment before Test 2.'
            : undefined,
      updatedAt: '2026-10-25T16:00:00.000Z',
      updatedBy: ownerId,
    });

    const t2ItemIds = ['t2-ex1', 't2-ex2', 't2-ex3', 't2-ex4'];
    const t2Marks: StudentAssessmentGrade['itemMarks'] = {};
    t2ItemIds.forEach((itemId, idx) => {
      const val = s.t2[idx];
      if (val === 'absent') {
        t2Marks[itemId] = { itemId, status: 'absent', earnedMarks: null };
      } else if (val === 'not_graded') {
        t2Marks[itemId] = { itemId, status: 'not_graded', earnedMarks: null };
      } else if (val === 0) {
        t2Marks[itemId] = { itemId, status: 'zero', earnedMarks: 0 };
      } else {
        t2Marks[itemId] = { itemId, status: 'valid', earnedMarks: val };
      }
    });
    grades.push({
      id: `grade-t2-${s.studentId}`,
      courseId: MGT440_COURSE_ID,
      assessmentId: 'mgt440-test2',
      assessmentVersion: 1,
      studentUserId: uid,
      studentId: s.studentId,
      itemMarks: t2Marks,
      overallComment:
        s.studentId === '002026001'
          ? 'Clear improvement on business startup regulations (Exercise 1: 8/10 vs 4/10 in Test 1).'
          : s.studentId === '002026003'
            ? 'Exercises 3 and 4 awaiting makeup verification.'
            : undefined,
      updatedAt: '2026-11-15T16:00:00.000Z',
      updatedBy: ownerId,
    });
  }

  const rubrics: AssessmentRubric[] = [
    {
      id: 'rubric-mgt440-project',
      courseId: MGT440_COURSE_ID,
      assessmentId: 'mgt440-final-project',
      name: 'Illustrative Entrepreneurship Venture Plan Rubric (Demonstration Grid)',
      version: 1,
      scoringMode: 'performance_level',
      isGroupProject: true,
      supportsIndividualContribution: true,
      frameworkLabel: 'Illustrative Business Plan Grid (Not an official FIBAA/ABET rubric)',
      isIllustrativeDemo: true,
      approvalStatus: 'approved',
      calculationMethodology:
        'Sum of 4 weighted criteria (100 marks total). Group project rubric marks are recorded separately from individual contribution evaluations so group scores are never assumed to represent equal individual attainment.',
      criteria: [
        {
          id: 'crit-venture-design',
          name: 'Venture Creation Blueprint & Feasibility',
          description: 'Completeness, operational realism, and market feasibility of the proposed startup project.',
          maxMarks: 30,
          weightPercent: 30,
          cloIds: ['CLO6'],
          programmeOutcomeIds: ['COMMON_PLO4', 'MANAGEMENT_PLO3'],
          levels: [
            { id: 'lvl-1-1', label: 'Unsatisfactory', minMarks: 0, maxMarks: 14, descriptor: 'Incomplete venture concept lacking feasibility evidence.' },
            { id: 'lvl-1-2', label: 'Developing', minMarks: 15, maxMarks: 20, descriptor: 'Basic venture idea with partial market and operational analysis.' },
            { id: 'lvl-1-3', label: 'Satisfactory', minMarks: 21, maxMarks: 25, descriptor: 'Coherent business creation plan with realistic operational steps.' },
            { id: 'lvl-1-4', label: 'Excellent', minMarks: 26, maxMarks: 30, descriptor: 'Comprehensive, investment-ready venture blueprint grounded in market evidence.' },
          ],
        },
        {
          id: 'crit-business-model',
          name: 'Business Model Critical Assessment & Strategy',
          description: 'Critical selection, adaptation, and strategic defense of the venture business model.',
          maxMarks: 25,
          weightPercent: 25,
          cloIds: ['CLO7'],
          programmeOutcomeIds: ['COMMON_PLO3', 'MANAGEMENT_PLO1'],
          levels: [
            { id: 'lvl-2-1', label: 'Unsatisfactory', minMarks: 0, maxMarks: 11, descriptor: 'Unclear revenue logic or unexamined model assumptions.' },
            { id: 'lvl-2-2', label: 'Developing', minMarks: 12, maxMarks: 16, descriptor: 'Describes a standard model with limited critical evaluation.' },
            { id: 'lvl-2-3', label: 'Satisfactory', minMarks: 17, maxMarks: 21, descriptor: 'Well-adapted model with clear value proposition and revenue mechanics.' },
            { id: 'lvl-2-4', label: 'Excellent', minMarks: 22, maxMarks: 25, descriptor: 'Rigorous comparative critique and scenario-tested business model.' },
          ],
        },
        {
          id: 'crit-financial-principles',
          name: 'Financial Plan, Cash Flow & Entrepreneurial Principles',
          description: 'Soundness of pro forma projections, cash-flow management, and pricing strategy.',
          maxMarks: 25,
          weightPercent: 25,
          cloIds: ['CLO8'],
          programmeOutcomeIds: ['COMMON_PLO2'],
          levels: [
            { id: 'lvl-3-1', label: 'Unsatisfactory', minMarks: 0, maxMarks: 11, descriptor: 'Missing or mathematically inconsistent financial projections.' },
            { id: 'lvl-3-2', label: 'Developing', minMarks: 12, maxMarks: 16, descriptor: 'Basic financial tables with incomplete cash-flow assumptions.' },
            { id: 'lvl-3-3', label: 'Satisfactory', minMarks: 17, maxMarks: 21, descriptor: 'Consistent pro forma statements, pricing rationale, and cash-flow plan.' },
            { id: 'lvl-3-4', label: 'Excellent', minMarks: 22, maxMarks: 25, descriptor: 'Thorough financial sustainability analysis with sensitivity and break-even rigor.' },
          ],
        },
        {
          id: 'crit-environmental',
          name: 'Environmental Management & Life Cycle Awareness',
          description: 'Integration of environmental practices, waste/resource lifecycle analysis, and CSR.',
          maxMarks: 20,
          weightPercent: 20,
          cloIds: ['CLO4'],
          programmeOutcomeIds: ['COMMON_PLO5'],
          levels: [
            { id: 'lvl-4-1', label: 'Unsatisfactory', minMarks: 0, maxMarks: 9, descriptor: 'Environmental and lifecycle impacts are not addressed.' },
            { id: 'lvl-4-2', label: 'Developing', minMarks: 10, maxMarks: 13, descriptor: 'General sustainability statements without concrete lifecycle analysis.' },
            { id: 'lvl-4-3', label: 'Satisfactory', minMarks: 14, maxMarks: 16, descriptor: 'Identifies key lifecycle impacts and practical environmental safeguards.' },
            { id: 'lvl-4-4', label: 'Excellent', minMarks: 17, maxMarks: 20, descriptor: 'Actionable environmental management and lifecycle mitigation embedded in operations.' },
          ],
        },
      ],
      createdAt: SEED_TIME,
      updatedAt: '2026-11-10T09:00:00.000Z',
    },
  ];

  // Seed one draft group evaluation for Team Cedar so professors can inspect the rubric grading grid immediately
  const rubricEvaluations: RubricEvaluationRecord[] = [
    {
      id: 'rub-eval-team-cedar',
      rubricId: 'rubric-mgt440-project',
      assessmentId: 'mgt440-final-project',
      courseId: MGT440_COURSE_ID,
      targetType: 'group',
      groupName: 'Team Cedar',
      groupMemberUserIds: [
        'stu-uls-002026001',
        'stu-uls-002026002',
        'stu-uls-002026005',
        'stu-uls-002026006',
      ],
      groupScoreSeparateNote:
        'Draft milestone rubric evaluation for Team Cedar. Individual contribution scores are tracked separately and Final Project remains unpublished.',
      individualContributionMarks: {
        'stu-uls-002026001': 92,
        'stu-uls-002026002': 74,
        'stu-uls-002026005': 85,
        'stu-uls-002026006': 88,
      },
      criterionScores: {
        'crit-venture-design': { criterionId: 'crit-venture-design', selectedLevelId: 'lvl-1-3', awardedMarks: 24, comment: 'Clear customer discovery and realistic local launch plan.' },
        'crit-business-model': { criterionId: 'crit-business-model', selectedLevelId: 'lvl-2-3', awardedMarks: 20, comment: 'Strong subscription vs transaction revenue comparison.' },
        'crit-financial-principles': { criterionId: 'crit-financial-principles', selectedLevelId: 'lvl-3-3', awardedMarks: 19, comment: 'Cash flow sensitivity well explained.' },
        'crit-environmental': { criterionId: 'crit-environmental', selectedLevelId: 'lvl-4-3', awardedMarks: 15, comment: 'Packaging lifecycle impact identified.' },
      },
      overallComment: 'Draft milestone evaluation — Final Project release pending Week 14 presentations.',
      evaluatedBy: ownerId,
      updatedAt: '2026-11-12T10:00:00.000Z',
    },
  ];

  return {
    course,
    students,
    enrolments,
    assessments,
    grades,
    rubrics,
    rubricEvaluations,
  };
}
