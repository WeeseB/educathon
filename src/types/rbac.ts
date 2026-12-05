export type InstitutionType = 'university' | 'school';

export type AcademicTermStructure = 'semester_15w' | 'trimester_36w' | 'quarter_36w';

export type StaffRole =
  | 'platform_admin'
  | 'institution_admin'
  | 'academic_dean'
  | 'professor';

export type AccountRole = StaffRole | 'student' | 'parent';

export type AccountStatus = 'active' | 'suspended';

export type StudentLifecycleStatus = 'active' | 'suspended' | 'graduated' | 'archived';

export type CourseCollaboratorRole = 'co_teacher' | 'ta_grader';

export interface CourseCollaborator {
  staffId: string;
  fullName: string;
  email: string;
  role: CourseCollaboratorRole;
  addedAt: string;
}

export interface InstitutionRecord {
  id: string;
  name: string;
  shortCode: string;
  domain: string;
  country: string;
  academicYear: string;
  institutionType?: InstitutionType;
  termStructure?: AcademicTermStructure;
  minorPrivacyMode?: boolean;
  ssoGoogleEnabled?: boolean;
  parentPortalEnabled?: boolean;
  status: 'active' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

export interface PublicInstitutionDirectoryItem {
  id: string;
  name: string;
  shortCode: string;
  institutionType: InstitutionType;
  ssoGoogleEnabled: boolean;
  parentPortalEnabled: boolean;
}

export interface StaffAccountPublic {
  id: string;
  email: string;
  fullName: string;
  title: string;
  department: string;
  role: StaffRole;
  institutionId: string;
  institutionName: string;
  institutionType?: InstitutionType;
  status: AccountStatus;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
}

export interface ParentGuardianPublic {
  id: string;
  institutionId: string;
  institutionName: string;
  accessCodeId: string;
  fullName: string;
  email?: string;
  relationship: string;
  linkedStudentUserIds: string[];
  status: AccountStatus;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface InstitutionalCourseRollup {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  section: string;
  academicTerm: string;
  gradeLevel?: string;
  ownerId: string;
  ownerName: string;
  collaboratorCount: number;
  activeStudents: number;
  totalClos: number;
  assessedClos: number;
  closMeetingTarget: number;
  closBelowTarget: number;
  publishedAssessmentsCount: number;
  draftAssessmentsCount: number;
  averageLatestCloPercent: number | null;
  syllabusApproved: boolean;
}

export interface InstitutionalOutcomeRollup {
  displayCode: string;
  groupName: string;
  officialWording: string;
  contributingCoursesCount: number;
  assessedClosCount: number;
  averageCohortAttainmentPercent: number | null;
}

export interface InstitutionalAnalyticsOverview {
  institution: InstitutionRecord;
  totalCourses: number;
  coursesWithApprovedSyllabus: number;
  coursesWithAlignedAssessments: number;
  coursesWithPublishedGrades: number;
  totalActiveStudents: number;
  courseRollups: InstitutionalCourseRollup[];
  programmeOutcomeRollups: InstitutionalOutcomeRollup[];
}

export interface AdminAuditEntry {
  id: string;
  institutionId: string;
  actorId: string;
  actorName: string;
  actorRole: StaffRole | 'system';
  action:
    | 'platform_bootstrap'
    | 'institution_created'
    | 'institution_updated'
    | 'institution_status_changed'
    | 'staff_created'
    | 'staff_bulk_imported'
    | 'staff_updated'
    | 'staff_status_changed'
    | 'staff_password_reset'
    | 'staff_deleted'
    | 'course_reassigned'
    | 'course_collaborator_updated'
    | 'course_archived'
    | 'student_created'
    | 'student_bulk_imported'
    | 'student_updated'
    | 'student_password_reset'
    | 'student_status_changed'
    | 'student_data_exported'
    | 'student_erased_gdpr'
    | 'parent_access_issued'
    | 'security_lockout';
  targetLabel: string;
  summary: string;
  timestamp: string;
}
