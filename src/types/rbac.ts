export type StaffRole = 'platform_admin' | 'institution_admin' | 'professor';
export type AccountRole = StaffRole | 'student';
export type AccountStatus = 'active' | 'suspended';

export interface InstitutionRecord {
  id: string;
  name: string;
  shortCode: string;
  domain: string;
  country: string;
  academicYear: string;
  status: 'active' | 'suspended';
  createdAt: string;
  updatedAt: string;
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
  status: AccountStatus;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
}

export interface AdminAuditEntry {
  id: string;
  institutionId: string;
  actorId: string;
  actorName: string;
  actorRole: StaffRole;
  action:
    | 'platform_bootstrap'
    | 'institution_created'
    | 'institution_status_changed'
    | 'staff_created'
    | 'staff_updated'
    | 'staff_status_changed'
    | 'staff_password_reset'
    | 'staff_deleted'
    | 'course_reassigned'
    | 'student_created'
    | 'student_password_reset'
    | 'student_status_changed';
  targetLabel: string;
  summary: string;
  timestamp: string;
}
