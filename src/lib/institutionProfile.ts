import type { AcademicLevel, AssessmentType } from '../types/academic.ts';
import type { AcademicTermStructure, InstitutionType } from '../types/rbac.ts';

export interface InstitutionTerminology {
  institutionType: InstitutionType;
  educatorSingular: string;
  educatorPlural: string;
  educatorPortalTitle: string;
  courseSingular: string;
  coursePlural: string;
  courseCodePlaceholder: string;
  courseTitlePlaceholder: string;
  sectionPlaceholder: string;
  syllabusLabel: string;
  outcomeSingular: string;
  outcomePlural: string;
  outcomeCodePrefix: string;
  programmeOutcomeLabel: string;
  programmeOutcomeShort: string;
  facultyOrDivisionLabel: string;
  departmentOrSubjectLabel: string;
  termPlaceholder: string;
  defaultTotalWeeks: number;
  defaultAcademicLevel: AcademicLevel;
  studentIdLabel: string;
  leadershipRoleLabel: string;
  showCreditsField: boolean;
  showGradeLevelField: boolean;
  studentFriendlyOutcomeLabel: string;
}

export function getInstitutionTerminology(
  type: InstitutionType | undefined | null,
  termStructure?: AcademicTermStructure
): InstitutionTerminology {
  if (type === 'school') {
    const weeks = termStructure === 'semester_15w' ? 18 : 36;
    return {
      institutionType: 'school',
      educatorSingular: 'Teacher',
      educatorPlural: 'Teachers & Educators',
      educatorPortalTitle: 'Educator Classroom & Curriculum Portal',
      courseSingular: 'Class',
      coursePlural: 'Classes',
      courseCodePlaceholder: 'MATH-8B',
      courseTitlePlaceholder: 'Grade 8 Mathematics',
      sectionPlaceholder: 'Homeroom 8B',
      syllabusLabel: 'Curriculum Plan',
      outcomeSingular: 'Learning Objective',
      outcomePlural: 'Learning Objectives',
      outcomeCodePrefix: 'OBJ',
      programmeOutcomeLabel: 'Competency Standards',
      programmeOutcomeShort: 'Standard',
      facultyOrDivisionLabel: 'School Division (Primary / Middle / High)',
      departmentOrSubjectLabel: 'Subject Area',
      termPlaceholder: termStructure === 'quarter_36w' ? 'Quarter 1 (2026–2027)' : 'Trimester 1 (2026–2027)',
      defaultTotalWeeks: weeks,
      defaultAcademicLevel: 'Secondary school',
      studentIdLabel: 'Student Roll / School ID',
      leadershipRoleLabel: 'Principal / Curriculum Coordinator',
      showCreditsField: false,
      showGradeLevelField: true,
      studentFriendlyOutcomeLabel: 'Skills & Learning Goals',
    };
  }

  return {
    institutionType: 'university',
    educatorSingular: 'Professor',
    educatorPlural: 'Faculty & Professors',
    educatorPortalTitle: 'Professor & Educator Portal',
    courseSingular: 'Course',
    coursePlural: 'Courses',
    courseCodePlaceholder: 'MGT 440',
    courseTitlePlaceholder: 'Entrepreneurship',
    sectionPlaceholder: 'Section A',
    syllabusLabel: 'Course Syllabus',
    outcomeSingular: 'Course Learning Outcome (CLO)',
    outcomePlural: 'Course Learning Outcomes (CLOs)',
    outcomeCodePrefix: 'CLO',
    programmeOutcomeLabel: 'Programme / Student Outcomes (PLO / SO)',
    programmeOutcomeShort: 'PLO / SO',
    facultyOrDivisionLabel: 'Faculty / School',
    departmentOrSubjectLabel: 'Department',
    termPlaceholder: 'Fall 2026',
    defaultTotalWeeks: 15,
    defaultAcademicLevel: 'Undergraduate',
    studentIdLabel: 'Student ID',
    leadershipRoleLabel: 'Dean / Department Chair',
    showCreditsField: true,
    showGradeLevelField: false,
    studentFriendlyOutcomeLabel: 'Learning Outcomes',
  };
}

export const ASSESSMENT_TYPE_OPTIONS: Array<{
  value: AssessmentType;
  label: string;
  recommendedFor: 'both' | 'university' | 'school';
}> = [
  { value: 'test', label: 'Test', recommendedFor: 'both' },
  { value: 'quiz', label: 'Quiz / Short Check', recommendedFor: 'both' },
  { value: 'midterm', label: 'Midterm Exam', recommendedFor: 'university' },
  { value: 'final_exam', label: 'Final Exam', recommendedFor: 'both' },
  { value: 'homework', label: 'Homework', recommendedFor: 'school' },
  { value: 'classwork', label: 'Classwork / Worksheet', recommendedFor: 'school' },
  { value: 'assignment', label: 'Written Assignment', recommendedFor: 'both' },
  { value: 'project', label: 'Project', recommendedFor: 'both' },
  { value: 'lab', label: 'Lab / Experiment', recommendedFor: 'both' },
  { value: 'practical', label: 'Practical Assessment', recommendedFor: 'school' },
  { value: 'case_study', label: 'Case Study', recommendedFor: 'university' },
  { value: 'presentation', label: 'Presentation', recommendedFor: 'both' },
  { value: 'oral', label: 'Oral Assessment', recommendedFor: 'school' },
  { value: 'other', label: 'Other', recommendedFor: 'both' },
];
